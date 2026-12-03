import "server-only";
import { Jimp } from "jimp";
import decodeHeic from "heic-decode";

export function isHeic(mime: string, name: string) {
  return /hei[cf]/i.test(mime) || /\.hei[cf]$/i.test(name);
}

/**
 * Versión liviana en JPEG (máx. 1600 px) de cualquier foto, incluidas las HEIC del iPhone.
 * Devuelve null si no la puede abrir: el item se guarda igual y se clasifica con la nota.
 */
export async function makeJpegPreview(buffer: Buffer, mime: string, name: string): Promise<Buffer | null> {
  try {
    const image = isHeic(mime, name)
      ? Jimp.fromBitmap(await decodeHeic({ buffer }))
      : await Jimp.fromBuffer(buffer); // aplica la rotación guardada en la foto (EXIF)
    image.scaleToFit({ w: 1600, h: 1600 });
    return await image.getBuffer("image/jpeg", { quality: 82 });
  } catch (e) {
    console.error("preview error", e);
    return null;
  }
}
