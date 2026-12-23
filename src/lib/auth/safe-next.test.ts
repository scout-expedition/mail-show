import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  describe("when the value is a same-origin path", () => {
    it.each([
      "/",
      "/graph",
      "/inspection/letters?group=a&letter=b",
      "/graph#node-1",
      "/auth/set-password?x=1#y",
      "/sign-in?next=https://evil.com",
      "/a//b",
    ])("should return %j unchanged", (value) => {
      expect(safeNext(value)).toBe(value);
    });

    it("should normalise dot segments", () => {
      expect(safeNext("/a/../graph")).toBe("/graph");
    });

    it("should keep percent-encoded separators encoded", () => {
      expect(safeNext("/%2F%2Fevil.com")).toBe("/%2F%2Fevil.com");
      expect(safeNext("/%09/evil.com")).toBe("/%09/evil.com");
    });
  });

  describe("when the value could leave the origin", () => {
    it.each([
      "https://evil.com",
      "HTTPS://evil.com/graph",
      "https:evil.com",
      "javascript:alert(1)",
      "data:text/html,x",
      "//evil.com",
      "///evil.com",
      "//user@evil.com/graph",
      "/\\evil.com",
      "\\\\evil.com",
      "\\/evil.com",
      "/\\/evil.com",
      "//safe-next.invalid@evil.com",
      "/.//evil.com",
      "/..//evil.com",
      "/%2e//evil.com",
      "/a/..//evil.com",
      "/.\\/evil.com",
      "//[",
    ])("should reject %j", (value) => {
      expect(safeNext(value)).toBe("/");
    });
  });

  describe("when the value contains control characters", () => {
    it.each([
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "/\r\n/evil.com",
      "\t//evil.com",
      "/graph\n",
      "/graph\u0000",
      "/graph\u007f",
      "/graph\u0085",
    ])("should reject %j", (value) => {
      expect(safeNext(value)).toBe("/");
    });
  });

  describe("when the value is not a rooted path", () => {
    it.each([null, undefined, 42, {}, ["/graph"], "", "graph", " /graph", "?a=1"])(
      "should reject %j",
      (value) => {
        expect(safeNext(value)).toBe("/");
      }
    );
  });

  it("should return the supplied fallback on rejection", () => {
    expect(safeNext("//evil.com", "/auth/set-password")).toBe(
      "/auth/set-password"
    );
    expect(safeNext("/graph", "/auth/set-password")).toBe("/graph");
  });
});
