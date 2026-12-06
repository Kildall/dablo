import { describe, expect, test } from "vitest";

import {
  pickerFrameRate,
  pickerQualityLabel,
  pickerThumbnail,
} from "./screenSharePicker";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("screen share picker: thumbnails", () => {
  test("a PNG data URL from the desktop app is shown", () => {
    expect(pickerThumbnail({ thumbnail: PNG })).toBe(PNG);
  });

  test("a source without a thumbnail falls back to the icon", () => {
    expect(pickerThumbnail({})).toBeUndefined();
  });

  test("an empty image or a non-image URL is not drawn", () => {
    expect(
      pickerThumbnail({ thumbnail: "data:image/png;base64," }),
    ).toBeUndefined();
    expect(
      pickerThumbnail({ thumbnail: "https://example.invalid/a.png" }),
    ).toBeUndefined();
    expect(
      pickerThumbnail({ thumbnail: "data:text/html;base64,PGI+" }),
    ).toBeUndefined();
    expect(
      pickerThumbnail({ thumbnail: 5 as unknown as string }),
    ).toBeUndefined();
  });
});

describe("screen share picker: frame rate", () => {
  test("motion qualities are labelled with the picked frame rate", () => {
    expect(
      pickerQualityLabel({ name: "high", fullName: "1080p 30FPS" }, "60"),
    ).toBe("1080p 60FPS");
    expect(pickerQualityLabel({ name: "uhd", fullName: "4K 15FPS" }, 30)).toBe(
      "4K 30FPS",
    );
  });

  test('"text" keeps its own frame rate', () => {
    expect(
      pickerQualityLabel({ name: "text", fullName: "Source 5FPS" }, "60"),
    ).toBe("Source 5FPS");
  });

  test("every frame rate of the quality tiers can be stored", () => {
    // ScreenShareFrameRates of the voice store
    for (const frameRate of [15, 30, 60]) {
      expect(pickerFrameRate(String(frameRate), 30)).toBe(frameRate);
    }
  });

  test("anything else keeps the saved frame rate", () => {
    expect(pickerFrameRate("24", 15)).toBe(15);
    expect(pickerFrameRate(undefined, 60)).toBe(60);
    expect(pickerFrameRate("", 30)).toBe(30);
  });
});
