# NBA-SBL App

A dedicated single-organization NBA Section on Business Law digital events experience.

## Current state
**UI design phase (branch `claude/sbl-ui-design`):** dark-first, mobile-first conference companion screens built on a shared design system. All events, speakers, recordings and transcripts are **sample content** (`lib/data.ts`). Audio playback is simulated unless `NEXT_PUBLIC_CONFERENCE_AUDIO_URL` is set for a live session. No authentication, Supabase, Mux or transcription provider is connected yet.

### Screens
| Route | Screen |
| --- | --- |
| `/` | Home — live-now rings, continue listening, calendar strip, latest activities |
| `/listen/[id]` | Full-screen audio player (live session id or recording id), with slides view |
| `/listen/[id]/transcript` | Live / recorded transcript reader with search and follow-along |
| `/events/[slug]` | Event and programme — day tabs, track filters, timeline agenda, speakers |
| `/recordings` | Recordings library |
| `/profile` | Attendee profile, conference pass, privacy & networking settings |
| `/explore`, `/calendar`, `/notifications`, `/speakers/[id]` | Supporting screens |

Native audio sessions and external webinars (Zoom / Google Meet) share one event model (`delivery: "native" | "external"`). Screenshots are in `docs/screens/`.

### Code layout
- `app/globals.css` — design tokens and all component styles
- `components/` — app shell (bottom nav + mini player), player state, icons, UI primitives
- `lib/data.ts` — typed sample data, including a word-timed transcript shape for the future JSONL pipeline

## Vercel (recommended for testing)
1. Import `Ozishayami/SBL_APP` into Vercel using **Add New → Project**.
2. Select **Next.js** framework preset; set **Root Directory** to repository root (`./`).
3. Test the `feat/vercel-foundation` branch from the Vercel preview deployment or its pull request.
4. Use defaults: `npm install`, `npm run build`. No environment variables are required for this prototype.
5. Merge to `main` only after reviewing the preview.

## Local setup
```bash
npm install
npm run dev
```
Visit http://localhost:3000.

## Architecture
- `app/`: Next.js App Router pages and CSS
- `lib/events.ts`: temporary strongly typed sample event catalogue
- `docs/ROADMAP.md`: backend and mobile development plan
- `.env.example`: placeholders for future backend settings

The web-first starter allows immediate Vercel preview testing. A dedicated Expo mobile application and Supabase backend will be added in later work packages.

**Disclaimer:** Independent product prototype, not an official NBA-SBL service.

## Live audio with Mux (WP02)

Flow: venue sound desk → encoder/laptop (RTMP) → Mux live stream → app plays HLS. Mux records each broadcast automatically.

**Status:** code is in place but untested against a running broadcast. Mux refuses to create live streams on the **free plan**, so live streaming must be enabled on the Mux account first.

Setup:
1. Enable live streaming on the Mux account (paid plan / payment method).
2. Create the stream once: `MUX_TOKEN_ID=… MUX_TOKEN_SECRET=… node scripts/create-live-stream.mjs` and note the printed `MUX_LIVE_STREAM_ID`. The script requests an audio-only stream (`audio_only`); check the printed value confirms it.
3. Encoder: RTMP server `rtmps://global-live.mux.com:443/app`, stream key from the Mux dashboard (Live Streams → the stream). Keep the key private; it is never sent to the app.
4. Vercel → Environment Variables (server only): `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_LIVE_STREAM_ID`.
5. Mux → Settings → Webhooks → `https://<domain>/api/mux/webhook`; put the signing secret in `MUX_WEBHOOK_SECRET`.

Routes: `GET /api/live/status` (broadcast state read from Mux, not the schedule), `GET /api/recordings` (recordings Mux made from the stream), `POST /api/mux/webhook` (signature-verified; refreshes cached Mux data).

The player plays the Mux stream while the encoder is live (native HLS on iPhone, `hls.js` elsewhere) and shows **Off air** when the stream is configured but idle. With no stream configured it falls back to `NEXT_PUBLIC_CONFERENCE_AUDIO_URL`, then to simulated preview playback.

Not yet: playback is public; attendee-only signed playback is WP05. Recording metadata is read from Mux, not stored in Supabase yet.
