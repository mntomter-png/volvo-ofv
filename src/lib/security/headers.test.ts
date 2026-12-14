import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const nextConfig = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../next.config.ts"),
  "utf8",
);

describe("next.config security headers", () => {
  it("sets HSTS, frame deny and nosniff", () => {
    assert.match(nextConfig, /key: "X-Frame-Options",\s*value: "DENY"/);
    assert.match(nextConfig, /key: "X-Content-Type-Options",\s*value: "nosniff"/);
    assert.match(
      nextConfig,
      /key: "Strict-Transport-Security",\s*value: "max-age=63072000; includeSubDomains; preload"/,
    );
  });

  it("keeps the image optimizer off", () => {
    assert.match(nextConfig, /images:\s*\{\s*unoptimized:\s*true\s*\}/);
  });
});
