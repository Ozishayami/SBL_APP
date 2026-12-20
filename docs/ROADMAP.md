# Roadmap

What is still to build. Items marked *sample* in the app today are placeholders, not production features.

## Next up
- **Speaker slides** — organisers add a member to a session as speaker/panelist; the speaker uploads a PDF or PowerPoint and controls it from their phone; organisers decide when the slides go live (on the venue screen and members' phones). Needs real session data (below).
- **Real event data** — programme, sessions, speakers and slides managed by organisers (or imported), replacing the sample data in `lib/data.ts`.
- **Security upgrade** — Next.js to a patched release (`npm audit`: next critical, postcss and sharp high; these predate the app's features).
- **Mux go-live** — set Vercel `MUX_TOKEN_ID` / `MUX_TOKEN_SECRET`, add the webhook and `MUX_WEBHOOK_SECRET`, then Organiser → Live audio → Set up.

## Sessions
- Live captions during sessions (stream audio to Deepgram, publish the text as it arrives).
- Quiz authoring (organisers write quizzes instead of the sample ones).
- Live polls (single question, results on the venue screen).
- Shareable highlight audio clips.

## AI
- AI session summaries — key points, decisions, notable quotes per session, generated after transcription.
- Search across all transcripts, jumping to the moment in the audio.

## Members
- SBL member database integration (sign in with the SBL website account; replaces the username/password accounts).
- Native app (wrap the web app for iOS and Android).
- Real push notifications (session starting, slides live, quiz open).
- Bookmarks sync across devices (stored per member, not per device).
- CPD certificates (attendance from listening time / check-in).
- Check-in QR on the member's pass.
- Member networking / connect requests.

## Done
Appwrite storage · open Q&A with upvotes · quizzes · light/dark theme · transcripts with speaker labels · sign-in and organiser Members page · Mux live audio and recordings · venue screen (slides, Q&A, quiz, holding) with phone remote and members following the presenter's slide.
