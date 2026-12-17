import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { countdownText, unsoldReason } from "@/lib/maison/countdown-text";
import { formatWhen } from "@/lib/maison/format";
import { MAX_CENTS, parseMoney } from "@/lib/maison/money";
import { safeRedirect } from "@/lib/maison/search";
import { sniff, validateUpload } from "@/lib/maison/media.server";
import { canonicalOrigin } from "@/lib/maison/origin.server";
// @ts-expect-error JS helper
import { bodyGuard, securityHeaders } from "../../scripts/security-headers.mjs";
import { crossSiteBlocked } from "@/lib/auth/fetch-metadata";

describe("money (AUC-08, AUC-05, DB-05)", () => {
  it("parses dollars strictly", () => {
    expect(parseMoney("1130")).toEqual({ ok: true, cents: 113000 });
    expect(parseMoney("1130.5")).toEqual({ ok: true, cents: 113050 });
    expect(parseMoney("1,130.25")).toMatchObject({ ok: true, cents: 113025 });
    for (const bad of [
      "1e3",
      "1130.005",
      "-1",
      "abc",
      "",
      "0x10",
      "Infinity",
      String(MAX_CENTS / 100 + 1),
    ]) {
      expect(parseMoney(bad).ok, bad).toBe(false);
    }
  });
});

describe("redirects (SEC-03)", () => {
  it("only allows same-origin paths", () => {
    expect(safeRedirect("/lots/a?b=1")).toBe("/lots/a?b=1");
    for (const bad of [
      "/\\evil.example/phish",
      "//evil.example",
      "https://evil.example",
      "/\tevil",
      "evil",
      "/%5Cevil.example",
    ]) {
      const out = safeRedirect(bad);
      expect(out === "/" || out.startsWith("/%5C"), bad).toBe(true);
    }
  });
});

describe("server clock (AUC-11) and labels (FE-05)", () => {
  const lot = { start: "2026-01-01T00:00:00Z", end: "2026-01-01T01:00:00Z", phase: "live" };
  it("uses the supplied server time, not the device clock", () => {
    const server = Date.parse("2026-01-01T00:30:00Z");
    expect(countdownText(lot, server)).toBe("Closes in 0h 30m 0s");
    expect(countdownText(lot, server + 3_600_000)).toBe("Closed");
  });
  it("names the real reason a lot is unsold", () => {
    expect(unsoldReason(0, null)).toMatch(/no bids/);
    expect(unsoldReason(3, false)).toMatch(/reserve/);
    expect(unsoldReason(3, true)).toMatch(/payment/);
  });
});

describe("hydration-stable dates (FE-01)", () => {
  it("formats in UTC with a label regardless of the process zone", () => {
    expect(formatWhen("2026-11-07T08:05:00Z")).toBe("Nov 7, 2026, 08:05 UTC");
  });
});

describe("upload validation by magic bytes (SEC-09, FE-09)", () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(64);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    new DataView(b.buffer).setUint32(16, w);
    new DataView(b.buffer).setUint32(20, h);
    return b;
  };
  const meta = {
    expectKind: "image" as const,
    license: null,
    credit: null,
    sourceUrl: null,
    exactScan: false,
    provenance: "owner_upload" as const,
  };
  it("accepts a real PNG and reads its size", () => {
    expect(sniff(png(1200, 1600))).toMatchObject({ mime: "image/png", width: 1200, height: 1600 });
    expect(validateUpload(png(1200, 1600), meta).ok).toBe(true);
  });
  it("rejects HTML, executables, wrong kinds and tiny images", () => {
    expect(
      validateUpload(new TextEncoder().encode("<html><script>alert(1)</script>"), meta),
    ).toMatchObject({ ok: false, status: 415 });
    expect(validateUpload(new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), meta)).toMatchObject({
      ok: false,
      status: 415,
    });
    expect(validateUpload(png(100, 100), meta)).toMatchObject({ ok: false, status: 422 });
    expect(validateUpload(png(1200, 1600), { ...meta, expectKind: "model" })).toMatchObject({
      ok: false,
    });
    expect(validateUpload(new Uint8Array(4_000_001), meta)).toMatchObject({
      ok: false,
      status: 413,
    });
  });
});

describe("canonical origin (SEC-04 / H1)", () => {
  it("comes from configuration only", () => {
    process.env.PUBLIC_ORIGIN = "https://goharon.example";
    expect(canonicalOrigin()).toBe("https://goharon.example");
  });
});

describe("headers and body limits (SEC-07, PERF-03)", () => {
  it("sets CSP, frame, sniffing and referrer policies", () => {
    const h = securityHeaders({ FRAME_ANCESTORS: "'none'" });
    expect(h["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(h["content-security-policy"]).toMatch(/object-src 'none'/);
    expect(h["content-security-policy"]).toMatch(/frame-ancestors 'none'/);
    expect(h["content-security-policy"]).toMatch(/frame-src https:\/\/www\.youtube-nocookie\.com/);
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBeTruthy();
    expect(h["permissions-policy"]).toBeTruthy();
  });
  it("rejects oversized server-function bodies", () => {
    const H = (n: number) => new Headers({ "content-length": String(n) });
    expect(bodyGuard("POST", "/_serverFn/x", H(30_000_000))).toBe(413);
    expect(bodyGuard("POST", "/_serverFn/x", H(2_000))).toBe(0);
    expect(bodyGuard("GET", "/_serverFn/x", H(30_000_000))).toBe(0);
  });
  it("uses a nonce instead of unsafe-inline when one is passed", () => {
    const h = securityHeaders({ FRAME_ANCESTORS: "'self'", VITE_GROK_EXTENSIONS: "0" }, "abc+def=");
    expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-abc\+def=' /);
    expect(h["content-security-policy"]).not.toMatch(/unsafe-inline' https:\/\/www\.youtube/);
  });
});

describe("fetch metadata (SEC sibling)", () => {
  const base = {
    method: "POST",
    secFetchSite: null as string | null,
    secFetchMode: null as string | null,
    secFetchDest: null as string | null,
    origin: null as string | null,
    referer: null as string | null,
    host: "goharon.grok.me",
    cookie: null as string | null,
  };
  it("allows a browser same-origin call and a cookieless client", () => {
    expect(crossSiteBlocked({ ...base, secFetchSite: "same-origin" })).toBe(false);
    expect(crossSiteBlocked({ ...base, cookie: null })).toBe(false);
  });
  it("blocks a cookie mutation that has neither fetch metadata nor a matching origin", () => {
    expect(crossSiteBlocked({ ...base, cookie: "session_token=1", origin: "https://evil.example" })).toBe(true);
    expect(
      crossSiteBlocked({ ...base, cookie: "session_token=1", origin: "https://goharon.grok.me" }),
    ).toBe(false);
  });
  it("still blocks a scripted cross-site request", () => {
    expect(crossSiteBlocked({ ...base, secFetchSite: "cross-site", secFetchMode: "cors" })).toBe(true);
  });
});

describe("admin bootstrap (C1)", () => {
  it("does not ship a desk password or promote an existing account", () => {
    const src = readFileSync(new URL("../../src/lib/maison/seed.server.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/goharon\.team\.2026/);
    expect(src).not.toMatch(/ensureDeskAdmin/);
    expect(src).not.toMatch(/do update set role = 'admin'/);
  });
});
