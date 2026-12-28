import test from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "../src/lib/app/safe-next";

test("safeNext keeps paths inside the product", () => {
  assert.equal(safeNext("/app"), "/app");
  assert.equal(safeNext("/app/r/abc?tab=history#signers"), "/app/r/abc?tab=history#signers");
  assert.equal(safeNext("/invite/tok-123"), "/invite/tok-123");
});

test("safeNext refuses anything that could leave the site", () => {
  for (const bad of [
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\\/evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/\r\n/evil.com",
    "javascript:alert(1)",
    "",
    "app",
    undefined,
    null,
    42,
    ["/app"],
  ]) {
    assert.equal(safeNext(bad), "/app", JSON.stringify(bad));
  }
  assert.equal(safeNext("/\\evil.com", "/signin"), "/signin");
});

test("safeNext's result never resolves to another origin", () => {
  const origin = "https://app.knowledge-lock.com";
  for (const input of ["/app", "/\\evil.com", "/%5Cevil.com", "/%2F%2Fevil.com", "/./\\evil.com", "/..//evil.com"]) {
    assert.equal(new URL(safeNext(input), origin).origin, origin, input);
  }
});
