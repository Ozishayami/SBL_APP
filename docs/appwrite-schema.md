# Appwrite schema

Project **NBA SBL App** (Appwrite Cloud, region `fra`), database id `sbl`.
Every table: no table permissions, row security off. Only the server API key (`rows.read`, `rows.write`, `files.read`, `files.write`) can read or write.
Timestamps ending `_ms` are Unix milliseconds (`bigint`).

| Table | Row id | Columns | Indexes |
| --- | --- | --- | --- |
| `members` | `h` + sha256("member", username)[0:32] | `username` varchar 40 (lowercase), `name` varchar 120, `role` varchar 16 (member/organiser), `password_hash` varchar 255 (scrypt), `active` bool, `created_at` bigint ms, `session_version` int (bumped to sign a member out everywhere), `profile` longtext (JSON `{title, organization, bio, practiceAreas[], yearOfCall, city, email, phone, linkedin, following[] (NBA body ids), followSince, noticesSeenMs, completedMs}`; title/organization/bio shown when the member speaks, email/phone to organisers only) | **unique** `username` |
| `events` | event slug | `data` longtext (JSON of the event, including `published`, dates, venue, rooms, sponsors, resources, announcements, `banner` (image id) and `guests`: event-only speakers whose headshots live in the `slides` bucket), `sort` bigint | |
| `sessions` | `<slug>-<4 hex>` | `event_slug` varchar 64, `data` longtext (JSON of the session: times, room, status, `speakerIds` = member ids, `speakerRoles`), `sort` bigint | key `event_slug` |
| `slide_decks` | session id | `name` varchar 200, `pages` longtext (JSON `[{f, w, h}]`, f = file id in bucket `slides`), `live` bool (organiser go-live), `uploaded_by` varchar 64, `updated_ms` | |
| `live_captions` | `h` + sha256("cap", session, segment)[0:32] | `session_id` varchar 64, `data` longtext (JSON segment: words with timings, speaker, final flag), `updated_ms` bigint, `deleted` bool | key `session_id, updated_ms` |
| `quizzes` | `q` + 10 hex | `session_id` varchar 64, `data` longtext (JSON `{title, questions: [{text, options, correct, seconds}]}`; never sent to phones), `updated_ms` | |
| `app_settings` | setting key (`mux`, `on_air`, `attendance` = each event's join code, rules and venue location (server only), a hash per event for its delegate list, `notices` = when each event, recording and transcript first became visible, `bodies` = the NBA bodies with their one line, about, profile image id and directors, `display_<session id>`, or a hash per account for transcripts opened in the last day) | `value` longtext (JSON), `updated_ms` | |
| `recordings` | `h` + sha256("mux-asset", asset id)[0:32] | `asset_id` varchar 80, `session_id` varchar 64 (null = not linked), `title` varchar 200, `playback_id` varchar 80, `status` varchar 16, `duration` double, `created_ms`, `audio_ready` bool, `transcript_status` varchar 16 (none/pending/ready/failed), `transcript_error` varchar 300, `hidden` bool | **unique** `asset_id` |
| `recording_transcripts` | recording row id | `segments` longtext (packed JSON, see `packSegments`), `updated_ms` | |
| `speaker_labels` | session id | `labels` longtext (JSON `{speakers, segments}`), `updated_at` datetime | |
| `polls` | `p` + 10 hex | `session_id` varchar 64, `data` longtext (JSON `{question, options, state (draft/open/closed), showResults, openedMs}`), `updated_ms` bigint | key `session_id` |
| `attendees` | `h` + sha256("att", event, member id)[0:32] | `event_slug` varchar 64, `member_id` varchar 64, `name` varchar 120, `call_number` varchar 20 (null = none), `listed` bool (on the delegate list), `joined_ms` bigint, `via` varchar 16 (code/door/staff), `moves` longtext (JSON `[{t, d: in/out, by}]`; never a position), `seen_ms` bigint | key `event_slug`; key `event_slug, call_number`; key `member_id` |
| `activity` | `h` + sha256("act", event, member id)[0:32] | `event_slug` varchar 64, `member_id` varchar 64, `data` longtext (JSON per session: seconds live, seconds live away from the venue, seconds of recording, slides viewed), `updated_ms` bigint | key `event_slug`; key `member_id` |
| `poll_votes` | `h` + sha256("poll", poll, member id)[0:32] | `poll_id` varchar 64, `session_id` varchar 64, `voter` varchar 64 (member row id), `option` int, `at_ms` bigint | key `poll_id` |
| `qa_settings` | session id | `open` bool | |
| `qa_questions` | question id (`q_…`) | `session_id` varchar 64, `text` varchar 280, `name` varchar 40 (null = anonymous), `device_id` varchar 64, `status` enum approved (live)/answered/hidden (removed); the enum still lists an unused `pending`, `pinned` bool, `created_ms`, `answered_ms` (nullable) | key `session_id` |
| `qa_votes` | `h` + sha256(question, device)[0:32] | `question_id` varchar 40, `session_id` varchar 64, `device_id` varchar 64 | key `session_id` |
| `quiz_games` | quiz id | `phase` enum lobby/question/reveal/leaderboard/final, `idx` int, `started_ms`, `ends_ms` | |
| `quiz_players` | `h` + sha256(quiz, device)[0:32] | `quiz_id` varchar 64, `device_id` varchar 64, `nickname` varchar 20, `nickname_lc` varchar 20, `joined_ms` | key `quiz_id`; **unique** (`quiz_id`, `nickname_lc`) |
| `quiz_answers` | `h` + sha256(quiz, device, idx)[0:32] | `quiz_id` varchar 64, `device_id` varchar 64, `idx` int, `option` int, `points` int, `correct` bool, `at_ms` | key `quiz_id` |

Deterministic row ids make "one vote per device", "one player per device" and "one answer per question" database guarantees: a second write fails with 409.

To recreate in another Appwrite project, create the tables above (console or CLI), the private storage bucket `slides` (no permissions; webp/jpg/jpeg/png, 8 MB max), then an API key with `rows.read`, `rows.write`, `files.read` and `files.write`.

Until the `events` table has a row, members see the sample programme.
