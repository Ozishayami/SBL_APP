import { describe, expect, it } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { audioRenditionReady, signPlayback, verifyMuxSignature } from "../lib/mux";
import { packSegments, unpackSegments, type Segment } from "../lib/transcript/model";
import { createHmac } from "node:crypto";

describe("signed playback token", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pemB64 = Buffer.from(privateKey.export({ type: "pkcs1", format: "pem" })).toString("base64");
  it("is a valid RS256 JWT for the playback id", () => {
    const t = signPlayback("PLAYBACK123", "KEY1", pemB64);
    const [h, p, s] = t.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toMatchObject({ alg: "RS256", kid: "KEY1" });
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(payload).toMatchObject({ sub: "PLAYBACK123", aud: "v" });
    expect(payload.exp * 1000).toBeGreaterThan(Date.now() + 3 * 3600 * 1000 - 1000);
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });
  it("is stable within a window, so the player doesn't reconnect on every poll", () => {
    const base = Date.UTC(2026, 11, 20, 9, 0, 0);
    expect(signPlayback("X", "K", pemB64, base)).toBe(signPlayback("X", "K", pemB64, base + 60 * 60 * 1000));
    expect(signPlayback("X", "K", pemB64, base)).not.toBe(signPlayback("X", "K", pemB64, base + 3 * 3600 * 1000));
  });
});

describe("Mux webhook signature", () => {
  it("accepts a valid signature and rejects others", () => {
    const body = '{"type":"video.asset.ready"}', t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", "sek").update(`${t}.${body}`).digest("hex");
    expect(verifyMuxSignature(body, `t=${t},v1=${v1}`, "sek")).toBe(true);
    expect(verifyMuxSignature(body + " ", `t=${t},v1=${v1}`, "sek")).toBe(false);
    expect(verifyMuxSignature(body, `t=${t - 1000},v1=${v1}`, "sek")).toBe(false);
  });
});

describe("audio rendition readiness", () => {
  it("handles both static rendition shapes", () => {
    expect(audioRenditionReady({ id: "a", status: "ready", created_at: "0", static_renditions: { status: "ready", files: [{ name: "audio.m4a", status: "ready" }] } })).toBe(true);
    expect(audioRenditionReady({ id: "a", status: "ready", created_at: "0", static_renditions: [{ name: "audio.m4a", status: "ready" }] })).toBe(true);
    expect(audioRenditionReady({ id: "a", status: "ready", created_at: "0", static_renditions: [{ name: "audio.m4a", status: "preparing" }] })).toBe(false);
    expect(audioRenditionReady({ id: "a", status: "ready", created_at: "0" })).toBe(false);
  });
});

describe("packed transcript storage", () => {
  const segs: Segment[] = [
    { id: "a", speaker: 0, start: 1.52, end: 2.24, final: true, words: [{ text: "Yes.", start: 1.52, end: 2.24, speaker: 0, confidence: 0.9 }] },
    { id: "b", speaker: 1, start: 3.68, end: 5.36, final: true, words: [{ text: "Hello,", start: 3.68, end: 4.1, speaker: 1 }, { text: "everyone", start: 4.2, end: 5.36, speaker: 1 }] },
  ];
  it("round-trips text, times (to 10 ms) and speakers", () => {
    const back = unpackSegments(packSegments(segs));
    expect(back.map(s => s.speaker)).toEqual([0, 1]);
    expect(back[1].words.map(w => w.text)).toEqual(["Hello,", "everyone"]);
    expect(back[1].start).toBeCloseTo(3.68); expect(back[1].end).toBeCloseTo(5.36);
  });
  it("is smaller than plain JSON", () => {
    expect(packSegments(segs).length).toBeLessThan(JSON.stringify(segs).length / 2);
  });
});
