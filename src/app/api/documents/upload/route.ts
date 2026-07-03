import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { sha256Hex } from "@/lib/hash";
import { extractTextWithPagesFromPdfBuffer } from "@/lib/pdf";
import { STORAGE_BUCKET } from "@/lib/constants";
import { hasSupabaseConfig } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uploadDocumentSchema } from "@/lib/validations/upload-document";
import type { DocumentStatus, ExtractedPdfPage } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!hasSupabaseConfig()) {
    return NextResponse.json(
      { error: "Falta configurar Supabase en las variables de entorno." },
      { status: 500 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Tenes que iniciar sesion." }, { status: 401 });
  }

  const formData = await request.formData();
  const parsedBody = uploadDocumentSchema.safeParse({
    file: formData.get("file"),
  });

  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message || "Subi un archivo PDF valido." },
      { status: 400 },
    );
  }

  const { file } = parsedBody.data;
  const fileBuffer = Buffer.from(await file.arrayBuffer());
  const fileHash = sha256Hex(fileBuffer);
  const documentId = randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = `${user.id}/${documentId}/${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (uploadError) {
    console.error("[uploadDocument] Storage upload failed:", {
      bucket: STORAGE_BUCKET,
      filePath,
      message: uploadError.message,
    });

    return NextResponse.json(
      { error: "No se pudo guardar el PDF. Verifica permisos del bucket o intenta nuevamente." },
      { status: 500 },
    );
  }

  let rawText: string | null = null;
  let rawTextPages: ExtractedPdfPage[] | null = null;
  let pageCount: number | null = null;
  let charCountPerPage: number[] | null = null;
  let extractionPreviewPerPage: string[] | null = null;
  let status: DocumentStatus = "extracted";
  let errorMessage: string | null = null;

  const { error: insertError } = await supabase.from("expense_documents").insert({
    id: documentId,
    user_id: user.id,
    file_path: filePath,
    original_filename: file.name,
    file_hash: fileHash,
    status: "uploaded",
  });

  if (insertError) {
    console.error("[uploadDocument] Database insert failed:", {
      documentId,
      userId: user.id,
      code: insertError.code,
      message: insertError.message,
      details: insertError.details,
      hint: insertError.hint,
    });

    const { error: cleanupError } = await supabase.storage.from(STORAGE_BUCKET).remove([filePath]);

    if (cleanupError) {
      console.warn("[uploadDocument] Failed to remove uploaded PDF after DB error:", {
        documentId,
        filePath,
        message: cleanupError.message,
      });
    }

    return NextResponse.json(
      {
        error:
          "No se pudo registrar el documento. Verifica permisos de base de datos o intenta nuevamente.",
      },
      { status: 500 },
    );
  }

  const { error: extractingError } = await supabase
    .from("expense_documents")
    .update({ status: "extracting", error_message: null })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (extractingError) {
    console.error("[uploadDocument] Failed to mark document as extracting:", {
      documentId,
      userId: user.id,
      message: extractingError.message,
    });

    return NextResponse.json(
      { error: "No se pudo iniciar la extraccion de texto del PDF." },
      { status: 500 },
    );
  }

  try {
    const extraction = await extractTextWithPagesFromPdfBuffer(fileBuffer);
    rawText = extraction.text;
    rawTextPages = extraction.pages;
    pageCount = extraction.pageCount;
    charCountPerPage = extraction.charCountPerPage;
    extractionPreviewPerPage = extraction.extractionPreviewPerPage;

    if (!rawText || rawText.length < 20) {
      status = "needs_review";
      errorMessage =
        "El PDF no tiene texto suficiente. Puede ser escaneado o tener un formato no soportado todavia.";
    }
  } catch (error) {
    status = "needs_review";
    errorMessage = error instanceof Error ? error.message : "No se pudo extraer texto del PDF.";
    console.warn("[uploadDocument] PDF text extraction failed:", {
      documentId,
      fileName: file.name,
      message: errorMessage,
    });
  }

  const { error: updateError } = await supabase
    .from("expense_documents")
    .update({
      raw_text: rawText,
      raw_text_pages: rawTextPages,
      page_count: pageCount,
      char_count_per_page: charCountPerPage,
      extraction_preview_per_page: extractionPreviewPerPage,
      status,
      error_message: errorMessage,
    })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (updateError) {
    console.error("[uploadDocument] Database update failed after extraction:", {
      documentId,
      userId: user.id,
      code: updateError.code,
      message: updateError.message,
      details: updateError.details,
      hint: updateError.hint,
    });

    return NextResponse.json(
      {
        error: "No se pudo guardar el texto extraido. Intenta nuevamente.",
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ id: documentId, status });
}
