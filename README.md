# NBA-SBL App

A dedicated single-organization NBA Section on Business Law digital events experience.

## Current state
**UI design phase (branch `claude/sbl-ui-design`):** mobile-first conference companion screens (light and dark, following the device) built on a shared design system. All events, speakers, recordings and transcripts are **sample content** (`lib/data.ts`). Audio playback is simulated unless `NEXT_PUBLIC_CONFERENCE_AUDIO_URL` is set for a live session. Later work packages added Mux, Deepgram and an Appwrite database; see the sections below.

### Screens
| Route | Screen |
| --- | --- |
| `/signin` | Member sign-in (username + password) |
| `/` | Home — live-now rings, continue listening, calendar strip, latest activities |
| `/listen/[id]` | Full-screen audio player (live session id or recording id), with slides view |
| `/listen/[id]/transcript` | Live / recorded transcript reader with search and follow-along |
| `/events/[slug]` | Event and programme — day tabs, track filters, timeline agenda, speakers |
| `/recordings` | Recordings library |
| `/profile` | Attendee profile, conference pass, privacy & networking settings |
| `/sessions/[id]/qa` | Session Q&A — ask, upvote, now answering (open without sign-in) |
| `/play/[quizId]` | Live quiz on the phone |
| `/organiser/...` | Control room for staff (organiser accounts): its own desktop-first layout with Overview, Events, Audio & recordings, Quizzes and Accounts. Staff are operators, not attendees: `/`, `/profile` and onboarding send them to the control room, and they can't be speakers. Contents: events (drafts, details, venue, dates, sessions, updates, sponsors, documents), members, speaker names, Q&A moderation, quiz host screen |
| `/onboarding` | Member profile set-up (name, title, firm, practice areas, year of call, city, contact); `?edit=1` edits it later |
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

A push to `main` deploys to production. Each commit gets one Vercel status per branch pushed, so a “success” can belong to the branch preview: confirm production by loading a file or page that is new in the release.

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

The web-first starter allows immediate Vercel preview testing. A dedicated mobile application may follow later; the backend database is Appwrite.

**Disclaimer:** Independent product prototype, not an official NBA-SBL service.

## Live audio with Mux

Flow: venue sound desk → encoder (OBS, vMix or a hardware encoder, RTMPS) → Mux live stream → signed-in members listen in the app (HLS). Mux records each broadcast; the app links the recording to the session that was on air and transcribes it with Deepgram (speakers detected).

**Playback is members-only.** The stream and recordings use Mux *signed* playback: the app hands signed-in members a token that expires within 6 hours, so a copied link stops working.

Setup (once):
1. Vercel → Environment Variables (server only): `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET` (a Mux access token with **Mux Video** and **System** read + write), `MUX_WEBHOOK_SECRET`. Redeploy.
2. Mux → Settings → Webhooks → `https://<domain>/api/mux/webhook`; copy its signing secret into `MUX_WEBHOOK_SECRET`.
3. In the app: **Organiser → Live audio → Set up live stream**. This creates an audio-only stream with signed playback and a signing key, stored in the Appwrite `app_settings` table.
4. Put the server URL and stream key shown there into the encoder.

During the event: in **Organiser → Live audio**, choose the session that is **on air**; change it when the next session starts. Members see that session as live. When the encoder stops, Mux finishes the recording, the webhook stores it under the on-air session, and once Mux's audio file is ready it's transcribed automatically (a few minutes). Organisers can relink, rename, hide or re-transcribe recordings there, and pull in any the webhook missed ("Check Mux for recordings").

**Uploading a recording** (no live stream needed): Organiser → event → Programme → a session → **Recording** → Upload recording (audio or video, any size Mux accepts). The browser sends the file straight to Mux (`POST /api/admin/recordings {action:"upload"}` returns a one-off upload URL), so it never passes through Vercel. The recording is linked to that session, transcribed with speaker detection as soon as Mux's audio file is ready (the organiser pages move it along even without the webhook), then **Name the speakers**. Needs `MUX_TOKEN_ID` / `MUX_TOKEN_SECRET` and `DEEPGRAM_API_KEY`.

Routes: `GET /api/live/status` (broadcast state, on-air session, signed stream URL), `GET /api/recordings` and `GET /api/recordings/<id>/transcript` (members), `/api/admin/live` and `/api/admin/recordings` (organisers), `POST /api/mux/webhook` (signature-verified).

Not yet: live captions during the broadcast need the live worker (`scripts/live-transcribe.mts`) running next to the encoder and a way to publish its output to the app.

## Transcription and subtitles with Deepgram (WP04)

All transcript code goes through a provider-independent model (`lib/transcript/model.ts`): words with timings and speaker index, grouped into segments, sent live as JSON Lines events (`insert` / `update` / `delete` / `end`). Deepgram is one adapter (`lib/transcript/deepgram.ts`); another provider only needs a new adapter.

- **Recordings:** transcribed on the server when Mux's audio is ready and read only inside the app. There is no export: only event links can be shared. Members can copy or highlight up to 250 words at a time, and an account can open 20 different transcripts an hour and 60 a day (`lib/reading-limit.ts`). Mux recordings are set to generate an `audio.m4a` file for this (`audioRenditionUrl`).
- **Live:** `npm run transcribe:live -- --input <source> --out transcript.jsonl` runs at the venue next to the encoder. ffmpeg reads the sound-desk input (or a file/stream), Deepgram streams back results, and the script writes JSONL events (an offline tool).
- **Live captions in the app:** an organiser opens **Organiser → session → Captions** on a laptop at the venue (sound-desk feed or a microphone near the speakers) and presses Start. The browser gets a 60-second Deepgram token from `/api/admin/captions/token`, streams the audio straight to Deepgram, and posts the results to `/api/sessions/{id}/captions` (stored in `live_captions`). Members' player and transcript screens poll every 1.5 s, so captions appear about 1–2 s after the words are spoken. It reconnects by itself if the connection drops; **Clear captions** removes a sound check.
- **Key role:** browser tokens need a Deepgram key with the **Member** role or higher. A Default-role key gets 403 "Insufficient permissions" and the Captions page says so.
- **Transcript screen:** reads the same model; live captions show draft words in italics until final; search; tap a word to seek.
- **Tests:** `npm test` (includes a real Deepgram response as a fixture).

Vercel env (server only): `DEEPGRAM_API_KEY`.

Verified: pre-recorded transcription and the protected route against the real Deepgram API. **Not yet verified:** the live worker against Deepgram's streaming API (the development sandbox blocks WebSockets), speaker separation on real panel audio (Deepgram did not separate two synthetic test voices), and Mux's audio rendition. Live captions are not yet tested against Deepgram's streaming API: the current key is refused browser tokens (see Key role). Sessions without captions or a recording still show sample transcript text, labelled as a sample.

### Speaker names (organiser correction)

Deepgram only tells voices apart ("speaker 0, 1, 2"). Organisers name them at `/organiser` → a session → **Speakers**:
- **Detected voices:** assign each voice to a presenter or type a name (e.g. "Audience member"). Two voices assigned to the same person merge into one.
- **Transcript:** fix a single passage that was attributed to the wrong voice.
- Saving needs an organiser sign-in. Attendee transcript screens pick up changes within ~10 s while live.
- Unnamed voices show as "Speaker N · Unconfirmed"; names are never guessed from presenter order.

API: `GET /api/sessions/:id/speakers` (public), `PUT /api/sessions/:id/speakers` (organiser). Logic in `lib/transcript/labels.ts`.

Storage: Appwrite table `speaker_labels` (see **Database** below). Without Appwrite configured, labels live in server memory (local development only). The organiser screen labels the sample transcript until real transcripts are stored.

## Highlights and bookmarks

Participants select any passage in a transcript and tap **Highlight**. Highlights show in yellow; tap one to remove it. They are listed under **Profile → Bookmarks**, grouped by session, with search, notes, delete with undo, **Play** (opens the player at that moment) and **In transcript** (scrolls to the passage).

- A highlight is anchored by time (first and last word), not screen position, so it survives transcript corrections. Selections snap to whole words; overlapping highlights merge.
- Logic: `lib/bookmarks.ts` (tested in `tests/bookmarks.test.ts`). Storage hook: `components/bookmarks.tsx`.
- **Storage is this device only (localStorage)** until attendee sign-in exists; then the same records sync to the participant's account in Appwrite. Clearing browser data deletes them.
- Highlighting live captions works on final text only (draft words can't be selected).

## Q&A and live quizzes

**Q&A** (`/sessions/{id}/qa`, from the player's Q&A button or the programme's live card): attendees ask questions (anonymously by default, or with a name), upvote others' questions (one upvote each, tap again to take it back; there is no downvote), and sort by Top or New. A question is public the moment it is asked; there is no review first. The pinned question shows at the top as **Now answering**.

Organisers manage questions at `/organiser/sessions/{id}/qa`: **Remove** (hides it from everyone; can be restored), **Answer now** (pins it; one at a time), mark answered, reopen. Switch: accepting questions on/off.

**Live quizzes** are timed multiple-choice games for the room:

- **Host screen** (`/organiser/quiz/{quizId}`, for the projector): join link and players arriving, question with countdown and answer count, reveal with the answer split, leaderboard, final podium. The organiser drives it: Start, Reveal, Leaderboard, Next, End, Reset.
- **Players** (`/play/{quizId}`, or the "Live quiz" banner in the player): pick a nickname, answer on the phone, see correct/incorrect and points, rank, and the top 5.
- Scoring: 500–1000 points for a correct answer (faster earns more), 0 for wrong. Answers are timed by the server, not the phone. The correct answer is never sent to phones before the reveal. Unanswered questions reveal automatically when time runs out.
- The option colours and shapes are this app's own; it doesn't use another quiz product's branding.

How it works and limits:

- No sign-in. Each browser gets an anonymous random ID (localStorage) used to count one vote per question, one answer per question and "your" questions. Clearing browser data makes a new ID.
- Phones poll the app every 1–3 s (no WebSockets needed). The server caches reads for under a second, so a full room costs roughly one database read per second per server instance.
- Organiser actions need an organiser sign-in.
- Stored in Appwrite (see **Database** below); in server memory when Appwrite isn't configured, which is fine locally but not on Vercel.
- **Live polls:** Organiser → session → **Polls**. Write a question with 2–6 options (Yes/No and agree-scale shortcuts), open it (one open poll per session), close it. Signed-in members vote on the session's player screen and can change their vote while it's open; they see results after voting unless the organiser hides them. The venue screen has a **Poll** mode (key 4) with live bars and a QR code. Tables `polls` and `poll_votes`.
- **Writing quizzes:** Organiser → Quizzes → New quiz. Title, the session it belongs to, 1–50 questions with 2–4 answers each, the correct answer and a timer (10–60 s). Members listening to that session see a "Live quiz" card. Quizzes are stored in the `quizzes` table; phones only ever receive the title and question count until a question is shown, and the correct answer only after the reveal.
- The **sample** quiz (`lib/interact/sample-quizzes.ts`) only appears while the sample programme is showing.
- Logic: `lib/interact/qa.ts`, `lib/interact/quiz.ts` (tested in `tests/interact.test.ts`). APIs under `app/api/sessions/[id]/qa` and `app/api/quiz/[quizId]`.

## Member onboarding

After a member's first sign-in on a device, a short tour covers the programme, live audio, transcripts and captions, slides, bookmarks, Q&A and quizzes, plus a step for members listed as speakers. Swipe, use Next/Back or the arrow keys; Skip or Escape closes it. It's remembered per member on that device (localStorage `sbl_tour_v1:<member id>`), and Profile → App tour (`/welcome`) replays it. It never appears on sign-in, open Q&A, the venue screen or quiz screens. Code: `components/onboarding.tsx`.

## Sign-in and access

Until the SBL member database is integrated, members sign in with a username and password.

- **Members** (registered SBL members): the whole app.
- **Organisers**: the whole app plus the organiser dashboard (`/organiser`): members, Q&A moderation, speaker names, quiz hosting.

### Events (organiser backend)

`/organiser` lists events with their state (Draft / Published / Happening now / Ended). Each event opens a console at `/organiser/programme/{slug}` with tabs:

- **Overview**: publish/unpublish, counts, event status, live sessions, a set-up checklist.
- **Programme**: sessions by day, quick Upcoming/Live/Ended switch, links to Q&A, slides, screen and captions.
- **Details**: title, type, colour, about, dates (real calendar dates), venue, address, map link, halls/rooms, registration link, CPD points, contact email and phone.
- **Attendance**: the event's join code and QR, the entrance screen, the delegate list, venue location, who is in the building now, each person's arrival and departure, and use per session (listeners, online, slides, replays, questions, votes). Download record gives a CSV.
- **Updates**: announcements (optional link, pin). Members see them on the event page, home and notifications.
- **Sponsors & docs**: sponsors by tier, document links.

New events start as **drafts**: only organisers see them until published. Members get Register and Add to calendar (.ics) buttons when a registration link and dates are set. Updates, documents and contacts are only sent to signed-in members.
- **Everyone else**: a session's Q&A link (`/sessions/<id>/qa`), to ask and upvote without signing in, and joining an event with its code (`/join`). Every other page redirects to `/signin`.

### Joining and attendance

- `/join?c=<code>`: a new delegate gives a name, a password and (optionally) a call number, and gets a member account they sign in to with the call number. Signed-in members are just added. A call number alone never signs anyone in. Organisers can limit joining to their delegate list (name and call number must both match).
- Checking in is separate from joining: the entrance screen's QR changes every 30 seconds and works for 10 minutes; phones can also check in by location if the organisers set the venue's point; staff can check anyone in or out. Check-in works on the event's own days (Nigeria time), and everyone counts as out at midnight.
- The phone's position is compared with the venue on the server and dropped. Only in/out times are stored.
- Phones report real listening and slides viewed every 3 minutes (`lib/usage.ts` → `/api/activity`). Deleting an event or an account deletes its records.

How it works: `middleware.ts` checks a signed, httpOnly session cookie (`lib/auth/session.ts`, HMAC-SHA256 with `SESSION_SECRET`). Accounts live in the Appwrite `members` table with scrypt password hashes (`lib/auth/members.ts`). Every 10 minutes the middleware re-checks the account, so suspending a member, deleting them, or resetting their password signs them out within 10 minutes. Sign-in is throttled to 10 failed attempts per username and IP per 15 minutes (per server instance).

New members are asked to set up their profile on first sign-in (`/onboarding`; `GET/PUT /api/me`). Email and phone are shown to organisers only.

Accounts are managed in **Organiser → Members** (add, reset password, make organiser, suspend, delete; generated passwords are shown once). The first organiser is created with `node scripts/add-member.mjs <username> "<Full name>" organiser` (needs `APPWRITE_PROJECT_ID` and `APPWRITE_API_KEY`).

Vercel env (server only): `SESSION_SECRET` (long random value). Without it, a key derived from `APPWRITE_API_KEY` is used.

## Database (Appwrite)

Appwrite Cloud project **NBA SBL App** (Frankfurt), database `sbl`. Full schema: `docs/appwrite-schema.md`.

- Only the app's server talks to Appwrite, with an API key limited to `rows.read`, `rows.write`, `files.read` and `files.write` (slide images). Tables have no public permissions, so phones can't read the database directly (this keeps quiz answers secret until the reveal and device ids private).
- Votes, quiz players and answers are one row each with a deterministic id, so two phones writing at the same moment can't overwrite each other, and a second vote or answer is rejected by the database. Quiz scores are computed from the answers, never stored as totals.
- Tested against the live project: full Q&A and two-player quiz in the browser, data kept across a server restart, and simultaneous duplicate answers or votes from one phone rejected (one accepted, the rest refused).
- Server env vars: `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY`, optional `APPWRITE_ENDPOINT` (default Frankfurt) and `APPWRITE_DATABASE_ID` (default `sbl`).

## Installing the app

The site is an installable web app (`app/manifest.ts`, icons in `public/icons`, `public/sw.js`). The service worker only shows `offline.html` when there's no connection; it caches no member content.
- **Android / Chrome / Edge:** menu → *Install app* (or the install prompt in the address bar).
- **iPhone / iPad (Safari):** Share → *Add to Home Screen*.

## Android app (Capacitor)

`android/` is a native shell around the deployed site (`server.url` in `capacitor.config.ts`, now `https://sblapp-alpha.vercel.app`). The site needs its server for sign-in and data, so it isn't bundled: **deploying the site updates the app**, and the app itself only needs rebuilding when something in `android/`, `mobile/` or `capacitor.config.ts` changes. `mobile/www/index.html` is the page shown when the site can't be reached.

What the shell adds (the site uses it through `lib/native.ts`):
- Audio keeps playing with the phone locked, with a notification and Pause button (`PlaybackService.java`).
- "Add to calendar" opens the phone's calendar; Share and the subtitles download use the share sheet.
- Back button, splash screen, icons, and links to other sites open outside the app.

Live captions at the venue are not supported in the app (it doesn't ask for the microphone): use a laptop browser.

**Build.** Needs JDK 21 and the Android SDK (Android Studio installs both). Then:

```
npm ci
npm run android:apk    # android/app/build/outputs/apk/debug/app-debug.apk
npm run android:open   # or open it in Android Studio
```

To test against another deployment: `CAP_SERVER_URL=https://<preview>.vercel.app npm run android:apk`.

**Changing the address.** Update `capacitor.config.ts` and the "Try again" link in `mobile/www/index.html`, then rebuild and release. Do this before publishing if the app will move to its own domain.

**Google Play.** In Android Studio: Build → Generate Signed App Bundle. Keep the signing key safe and out of git (`*.jks` and `*.keystore` are ignored). Raise `versionCode` in `android/app/build.gradle` for every upload. The app id `org.nbasbl.app` can't be changed after the first release.
