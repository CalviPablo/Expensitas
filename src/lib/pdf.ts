import pdf from "pdf-parse";
import type { ExtractedPdfPage } from "@/lib/types";

export type ExtractedPdfText = {
  text: string;
  pages: ExtractedPdfPage[];
  pageCount: number;
  charCountPerPage: number[];
  extractionPreviewPerPage: string[];
};

export async function extractTextFromPdf(file: File) {
  const buffer = Buffer.from(await file.arrayBuffer());
  return extractTextFromPdfBuffer(buffer);
}

export async function extractTextFromPdfBuffer(buffer: Buffer) {
  const extracted = await extractTextWithPagesFromPdfBuffer(buffer);
  return extracted.text;
}

export async function extractTextWithPagesFromPdfBuffer(buffer: Buffer): Promise<ExtractedPdfText> {
  const pages: ExtractedPdfPage[] = [];
  let pageNumber = 0;
  const data = await pdf(buffer, {
    pagerender: async (pageData) => {
      pageNumber += 1;
      const textContent = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      const text = normalizeExtractedText(
        textContent.items
          .map((item: { str?: string }) => item.str || "")
          .join(" "),
      );

      pages.push({
        pageNumber,
        text,
        charCount: text.length,
        preview: text.slice(0, 500),
      });

      return text;
    },
  });

  const normalizedPages = pages.length
    ? pages
    : [
        {
          pageNumber: 1,
          text: normalizeExtractedText(data.text),
          charCount: normalizeExtractedText(data.text).length,
          preview: normalizeExtractedText(data.text).slice(0, 500),
        },
      ];
  const text = normalizeExtractedText(normalizedPages.map((page) => page.text).join("\n\n"));

  return {
    text,
    pages: normalizedPages,
    pageCount: normalizedPages.length,
    charCountPerPage: normalizedPages.map((page) => page.charCount),
    extractionPreviewPerPage: normalizedPages.map((page) => page.preview),
  };
}

async function legacyExtractTextFromPdfBuffer(buffer: Buffer) {
  const data = await pdf(buffer);
  return normalizeExtractedText(data.text);
}

void legacyExtractTextFromPdfBuffer;

function normalizeExtractedText(text: string) {
  return text
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
