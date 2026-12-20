// One-time organiser script: creates the conference's audio-only Mux live stream.
// Usage: MUX_TOKEN_ID=... MUX_TOKEN_SECRET=... node scripts/create-live-stream.mjs [name]
// Requires a Mux plan that includes live streaming (the free plan does not).
// Prints the live stream id (→ MUX_LIVE_STREAM_ID in Vercel). The stream key is a
// secret for the encoder only: copy it from the Mux dashboard, never into the app.
const { MUX_TOKEN_ID, MUX_TOKEN_SECRET } = process.env;
if (!MUX_TOKEN_ID || !MUX_TOKEN_SECRET) { console.error("Set MUX_TOKEN_ID and MUX_TOKEN_SECRET"); process.exit(1); }
const name = process.argv[2] || "nba-sbl-main-hall";
const res = await fetch("https://api.mux.com/video/v1/live-streams", {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${MUX_TOKEN_ID}:${MUX_TOKEN_SECRET}`).toString("base64") },
  body: JSON.stringify({ playback_policy: ["public"], new_asset_settings: { playback_policy: ["public"], static_renditions: [{ resolution: "audio-only" }] }, audio_only: true, reconnect_window: 60, passthrough: name }),
});
const json = await res.json();
if (!res.ok) { console.error(`Mux ${res.status}:`, JSON.stringify(json)); process.exit(1); }
const s = json.data;
console.log("Live stream created.");
console.log("MUX_LIVE_STREAM_ID =", s.id);
console.log("Playback ID        =", s.playback_ids?.[0]?.id);
console.log("audio_only         =", s.audio_only);
console.log("RTMP server        = rtmps://global-live.mux.com:443/app");
console.log("Stream key         = (see Mux dashboard → Live Streams → this stream)");
