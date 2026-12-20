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

## Live audio on Vercel

In Vercel Project Settings → Environment Variables, add `NEXT_PUBLIC_CONFERENCE_AUDIO_URL` (a public, browser-playable HTTPS MP3/AAC stream) and redeploy. Live sessions in the player then play that stream instead of the simulated clock. Never put a private token in this URL.
