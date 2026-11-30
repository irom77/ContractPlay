import { toJpeg } from "html-to-image";

const MAX_DATA_URL_CHARS = 700 * 1024;

/** Captures just the visible table; screenshot failures leave a text-only report possible. */
export async function captureTableScreenshot(): Promise<string | undefined> {
  const table = document.querySelector<HTMLElement>(".game-layout");
  if (!table) return undefined;
  const pixelRatio = Math.min(1.5, window.devicePixelRatio || 1);
  for (const options of [{ quality: 0.65, pixelRatio }, { quality: 0.45, pixelRatio: Math.min(1, pixelRatio) }]) {
    try {
      const image = await toJpeg(table, { ...options, backgroundColor: "#0c3029" });
      if (image.length <= MAX_DATA_URL_CHARS) return image;
    } catch {
      // A cross-origin image or unsupported browser renderer should not block a text-only report.
      return undefined;
    }
  }
  return undefined;
}
