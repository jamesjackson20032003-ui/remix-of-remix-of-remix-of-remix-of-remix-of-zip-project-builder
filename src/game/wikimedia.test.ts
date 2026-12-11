import { describe, expect, it } from "vitest";
import { directWikimediaUrl, wikimediaMd5 } from "./wikimedia";

describe("direct Wikimedia flag URLs", () => {
  it("matches Wikimedia's UTF-8 filename hashing", () => {
    expect(wikimediaMd5("Flag_of_Spain_(1938–1945).svg")).toBe("2ce95883d9e0b678541490920be6da5d");
  });

  it("uses the CORS-enabled upload host and preserves the encoded filename", () => {
    expect(directWikimediaUrl("https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Spain_%281938%E2%80%931945%29.svg")).toBe("https://upload.wikimedia.org/wikipedia/commons/2/2c/Flag_of_Spain_%281938%E2%80%931945%29.svg");
    expect(directWikimediaUrl("https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_the_Republic_of_China.svg")).toBe("https://upload.wikimedia.org/wikipedia/commons/7/72/Flag_of_the_Republic_of_China.svg");
  });

  it("leaves bundled and other hosted flags unchanged", () => {
    expect(directWikimediaUrl("data:image/svg+xml,%3Csvg/%3E")).toBe("data:image/svg+xml,%3Csvg/%3E");
    expect(directWikimediaUrl("https://flagcdn.com/es.svg")).toBe("https://flagcdn.com/es.svg");
  });
});
