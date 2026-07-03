import { z } from "zod";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const uploadDocumentSchema = z.object({
  file: z
    .custom<File>((value) => value instanceof File, "Subi un archivo PDF.")
    .refine((file) => file.type === "application/pdf", "El archivo debe ser PDF.")
    .refine((file) => file.size > 0, "El PDF esta vacio.")
    .refine((file) => file.size <= MAX_UPLOAD_BYTES, "El PDF no puede superar 10 MB."),
});
