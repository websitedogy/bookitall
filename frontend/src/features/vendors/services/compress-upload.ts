"use client";

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.78;
const COMPRESS_THRESHOLD_BYTES = 450 * 1024;

/**
 * Compresses large image files (such as modern mobile camera photos) down to a
 * web-friendly JPEG so multi-file vendor registration uploads do not fail with
 * HTTP 413 or Multer size limits. PDFs and already-small images are returned as-is.
 */
export async function compressUploadFile(file: File): Promise<File> {
  if (typeof window === "undefined") return file;
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size <= COMPRESS_THRESHOLD_BYTES) {
    return file;
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not load image"));
        el.src = objectUrl;
      });

      const longest = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
      const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
      );
      if (!blob || blob.size >= file.size) return file;

      const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
      return new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: file.lastModified,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

export function uploadErrorMessage(status: number, fallback: string) {
  if (status === 413) {
    return "Uploaded photos are too large. Please select smaller photos and try again.";
  }
  return fallback;
}
