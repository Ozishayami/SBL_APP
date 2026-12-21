# Roadmap

What is still to build. Items marked *sample* in the app today are placeholders, not production features.

## Next up
- **Captions go-live** — put a Deepgram key with the Member role (or higher) in Vercel `DEEPGRAM_API_KEY`, then test with the venue laptop on real room audio.
- **Security upgrade** — Next.js to a patched release (`npm audit`: next critical, postcss and sharp high; these predate the app's features).
- **Mux go-live** — set Vercel `MUX_TOKEN_ID` / `MUX_TOKEN_SECRET`, add the webhook and `MUX_WEBHOOK_SECRET`, then Organiser → Live audio → Set up.

## Sessions
- Shareable highlight audio clips.

## AI
- AI session summaries — key points, decisions, notable quotes per session, generated after transcription.
- Search across all transcripts, jumping to the moment in the audio.

## Members
- SBL member database integration (sign in with the SBL website account; replaces the username/password accounts).
- Store apps: wrap the installable web app for the App Store and Google Play (the web app already installs from the browser).
- Real push notifications (session starting, slides live, quiz open).
- Bookmarks sync across devices (stored per member, not per device).
- CPD certificates (attendance from listening time / check-in).
- Check-in QR on the member's pass.
- Member networking / connect requests.

## Done
Appwrite storage · open Q&A with upvotes · quizzes · light/dark theme · transcripts with speaker labels · sign-in and organiser Members page · Mux live audio and recordings · venue screen (slides, Q&A, quiz, holding) with phone remote and members following the presenter's slide · real programme managed by organisers (events, sessions, member speakers with profiles) · speaker slides: PDF upload, presented from the speaker's phone, organiser go-live · live captions from a venue laptop (Deepgram streaming) · quiz authoring by organisers · member onboarding tour (Profile → App tour) · member profile onboarding · glass floating controls · organiser event console (drafts, details, venue, updates, sponsors, documents, calendar export) · recording upload per session (direct to Mux, auto-transcribed) · live polls (phones and venue screen) · staff control room separate from the member app · installable web app (manifest, icons, offline page) · event-only speakers (no account; headshot, title, bio, LinkedIn), usable in session line-ups and when naming transcript voices · event banners (covers use a crop; brand navy otherwise) · profile pictures for members, and headshots set by staff.
