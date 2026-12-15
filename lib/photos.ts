// Photos chosen in the browser, made ready to send to the server.

/** Long edge the model reads photos at; bigger only costs upload time. */
const PHOTO_EDGE = 1568;

/**
 * A phone photo scaled down to the size the model reads and re-encoded as
 * JPEG, so uploads stay small. Falls back to the original file when the
 * browser can't decode it.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}
