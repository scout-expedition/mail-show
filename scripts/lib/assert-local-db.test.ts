import { describe, expect, it } from "vitest";
import { assertLocalDb } from "./assert-local-db";

const REMOTE = "postgresql://postgres:hunter2@db.example.com:5432/postgres";

function messageFrom(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected a throw");
}

describe("assertLocalDb", () => {
  it.each([
    ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "127.0.0.1"],
    ["postgres://postgres@localhost/postgres", "localhost"],
    ["postgres://postgres@LOCALHOST/postgres", "localhost"],
    ["postgres://postgres@[::1]:5432/postgres", "[::1]"],
    ["postgres://localhost/postgres?sslmode=disable", "localhost"],
  ])("should accept %s", (url, host) => {
    expect(assertLocalDb(url)).toBe(host);
  });

  it.each([
    REMOTE,
    "postgres://u:p@localhost.example.com/db",
    "postgres://u:p@127.0.0.1.example.com/db",
    "postgres://localhost:p@db.example.com/db",
    "postgres://u:p@0.0.0.0/db",
  ])("should refuse the remote host in %s", (url) => {
    expect(() => assertLocalDb(url)).toThrow(/non-local/);
  });

  describe("when the driver could read a different host than URL does", () => {
    const urls = [
      "postgres://u:p@localhost/db?host=db.example.com",
      "postgres://u:p@localhost/db?sslmode=require&HOST=db.example.com",
      "postgres://u:p@localhost/db?hostaddr=203.0.113.1",
      "postgres://u:p@localhost/db?%68ost=db.example.com",
      "postgres://u:p@localhost,db.example.com/db",
      "postgres://u:p@db.example.com,x@localhost/db",
      "postgres://u:p@db.example.com%2Cx@localhost/db",
      "postgres://localhost#@db.example.com,x/db",
      "postgres:///db",
    ];

    it.each(urls)("should refuse %s", (url) => {
      expect(() => assertLocalDb(url)).toThrow();
    });

    it.each(urls)("should refuse %s even with allowRemote", (url) => {
      expect(() => assertLocalDb(url, { allowRemote: true })).toThrow();
    });
  });

  it.each(["", "not a url", "https://localhost/db", "postgres://u:p@local\thost/db"])(
    "should refuse the malformed value %j",
    (url) => {
      expect(() => assertLocalDb(url)).toThrow(/valid postgres/);
    }
  );

  it("should return the remote host when allowRemote is set", () => {
    expect(assertLocalDb(REMOTE, { allowRemote: true })).toBe("db.example.com");
  });

  it("should never put credentials in the error message", () => {
    for (const url of [
      REMOTE,
      "postgres://u:hunter2@[bad/db",
      "postgres://u:hunter2@localhost,b/db",
      "postgres://u:hunter2@localhost/db?host=x",
    ]) {
      expect(messageFrom(() => assertLocalDb(url))).not.toContain("hunter2");
    }
  });
});
