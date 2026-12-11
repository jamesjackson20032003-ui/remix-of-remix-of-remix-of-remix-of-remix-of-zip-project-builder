import { describe, expect, it } from "vitest";
import { isFlagImage } from "./flagImage";

describe("embedded flag image safety", () => {
  it("accepts embedded raster images", () => {
    for (const type of ["png", "jpeg", "webp", "gif"]) expect(isFlagImage(`data:image/${type};base64,YWJj`)).toBe(true);
  });
  it("rejects external URLs and executable or malformed image data", () => {
    for (const src of ["https://example.com/image.png", "javascript:alert(1)", "data:image/svg+xml;base64,YWJj", 'data:image/png;base64,YWJj" onload="alert(1)', "data:image/png;base64,"]) expect(isFlagImage(src)).toBe(false);
  });
});