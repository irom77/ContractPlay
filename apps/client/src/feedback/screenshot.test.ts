// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toJpeg } from "html-to-image";
import { captureTableScreenshot } from "./screenshot.js";

vi.mock("html-to-image", () => ({ toJpeg: vi.fn() }));
const jpeg = vi.mocked(toJpeg);

beforeEach(() => {
  document.body.innerHTML = '<main class="game-layout"><div>Bridge table</div></main>';
  jpeg.mockReset();
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });
});

describe("table screenshot capture", () => {
  it("captures the table as a JPEG at no more than 1.5 pixels per CSS pixel", async () => {
    jpeg.mockResolvedValue("data:image/jpeg;base64,Zm9v");
    const captured = await captureTableScreenshot();
    expect(captured?.length).toBe("data:image/jpeg;base64,Zm9v".length);
    expect(captured?.endsWith("Zm9v")).toBe(true);
    expect(jpeg).toHaveBeenCalledWith(document.querySelector(".game-layout"), expect.objectContaining({ quality: 0.65, pixelRatio: 1.5 }));
  });

  it("retries with a smaller image when the first capture exceeds the attachment limit", async () => {
    jpeg.mockResolvedValueOnce(`data:image/jpeg;base64,${"A".repeat(700 * 1024 + 4)}`)
      .mockResolvedValueOnce("data:image/jpeg;base64,Zm9v");
    const captured = await captureTableScreenshot();
    expect(captured?.length).toBe("data:image/jpeg;base64,Zm9v".length);
    expect(captured?.endsWith("Zm9v")).toBe(true);
    expect(jpeg).toHaveBeenCalledTimes(2);
  });

  it("returns no image when the renderer is unavailable", async () => {
    jpeg.mockRejectedValue(new Error("renderer unavailable"));
    await expect(captureTableScreenshot()).resolves.toBeUndefined();
  });
});
