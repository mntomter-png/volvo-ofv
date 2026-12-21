import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const nextConfig = readFileSync(path.join(root, "next.config.ts"), "utf8");

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.replace(/^[^\d]+/, "");
  const parts = cleaned.split(".").map((part) => Number.parseInt(part, 10));
  const major = parts[0];
  const minor = parts[1];
  const patch = parts[2];
  assert.ok(
    Number.isFinite(major) && Number.isFinite(minor) && Number.isFinite(patch),
    `ugyldig versjon: ${raw}`,
  );
  return [major as number, minor as number, patch as number];
}

function isAtLeast(
  raw: string | undefined,
  min: [number, number, number],
): boolean {
  assert.ok(raw, "mangler versjon");
  const [major, minor, patch] = parseSemver(raw);
  if (major !== min[0]) return major > min[0];
  if (minor !== min[1]) return minor > min[1];
  return patch >= min[2];
}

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

describe("Next.js 15.x security release pin", () => {
  it("requires 15.5.31 or newer", () => {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    assert.ok(
      isAtLeast(pkg.dependencies.next, [15, 5, 31]),
      `next ${pkg.dependencies.next} er under 15.5.31`,
    );
    assert.ok(
      isAtLeast(pkg.devDependencies["eslint-config-next"], [15, 5, 31]),
      `eslint-config-next ${pkg.devDependencies["eslint-config-next"]} er under 15.5.31`,
    );
  });
});
