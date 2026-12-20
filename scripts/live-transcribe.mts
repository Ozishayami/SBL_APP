/**
 * Live transcription worker (runs at the venue, next to the broadcast encoder).
 *
 *   DEEPGRAM_API_KEY=... npx tsx scripts/live-transcribe.mts --input <source> [--out transcript.jsonl] [--offset 0]
 *
 * <source> is anything ffmpeg can read: an audio file (played back in real time),
 * an RTMP/HLS URL, or a sound-card input such as
 *   macOS:   -f avfoundation -i ":0"      →  --input ":0" --format avfoundation
 *   Windows: -f dshow -i audio="Line In"  →  --input 'audio=Line In' --format dshow
 *
 * Audio is decoded to 16 kHz mono PCM, streamed to Deepgram, and every result is
 * written as provider-independent JSONL transcript events (stdout and --out).
 * Requires ffmpeg on PATH. Publishing events to the app (Supabase Realtime) is a
 * later work package; for now the JSONL file is the output.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import WebSocket from "ws";
import { DeepgramLiveMapper, deepgramLiveUrl } from "../lib/transcript/deepgram";
import type { TranscriptEvent } from "../lib/transcript/model";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);

const key = process.env.DEEPGRAM_API_KEY;
const input = args.get("input");
if (!key || !input) {
  console.error("Usage: DEEPGRAM_API_KEY=... npx tsx scripts/live-transcribe.mts --input <source> [--format <ffmpeg -f>] [--out file.jsonl] [--offset seconds]");
  process.exit(1);
}

const out = args.get("out") ? createWriteStream(args.get("out")!) : null;
const mapper = new DeepgramLiveMapper(Number(args.get("offset") ?? 0));
const emit = (e: TranscriptEvent) => { const line = JSON.stringify(e); console.log(line); out?.write(line + "\n"); };

async function proxyAgent() {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy) return undefined;
  const { HttpsProxyAgent } = await import("https-proxy-agent");
  return new HttpsProxyAgent(proxy);
}

const isFile = !/^(rtmp|rtmps|https?|srt):/.test(input) && !args.get("format");
const ffArgs = [
  "-loglevel", "error",
  ...(isFile ? ["-re"] : []),            // play files back at real-time speed
  ...(args.get("format") ? ["-f", args.get("format")!] : []),
  "-i", input,
  "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1",
];

const ws = new WebSocket(deepgramLiveUrl(), { headers: { Authorization: `Token ${key}` }, agent: await proxyAgent() });
let keepAlive: NodeJS.Timeout | undefined;

ws.on("open", () => {
  console.error("[live] connected to Deepgram, starting audio");
  const ff = spawn("ffmpeg", ffArgs, { stdio: ["ignore", "pipe", "inherit"] });
  ff.stdout.on("data", (chunk: Buffer) => { if (ws.readyState === WebSocket.OPEN) ws.send(chunk); });
  ff.on("close", code => {
    console.error(`[live] audio ended (ffmpeg ${code})`);
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "CloseStream" }));
  });
  keepAlive = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: "KeepAlive" })), 8000);
});

let lastEnd = 0;
ws.on("message", data => {
  const msg = JSON.parse(data.toString());
  for (const e of mapper.handle(msg)) {
    if (e.op !== "delete") lastEnd = Math.max(lastEnd, e.segment.end);
    emit(e);
  }
});

ws.on("close", (code, reason) => {
  clearInterval(keepAlive);
  emit({ op: "end", at: lastEnd });
  console.error(`[live] closed ${code} ${reason}`);
  out?.end();
});
ws.on("error", err => { console.error("[live] error:", err.message); process.exitCode = 1; });
