# Appwrite schema

Project **NBA SBL App** (Appwrite Cloud, region `fra`), database id `sbl`.
Every table: no table permissions, row security off. Only the server API key (`rows.read`, `rows.write`) can read or write.
Timestamps ending `_ms` are Unix milliseconds (`bigint`).

| Table | Row id | Columns | Indexes |
| --- | --- | --- | --- |
| `members` | `h` + sha256("member", username)[0:32] | `username` varchar 40 (lowercase), `name` varchar 120, `role` varchar 16 (member/organiser), `password_hash` varchar 255 (scrypt), `active` bool, `created_at` bigint ms, `session_version` int (bumped to sign a member out everywhere) | **unique** `username` |
| `speaker_labels` | session id | `labels` longtext (JSON `{speakers, segments}`), `updated_at` datetime | |
| `qa_settings` | session id | `open` bool | |
| `qa_questions` | question id (`q_…`) | `session_id` varchar 64, `text` varchar 280, `name` varchar 40 (null = anonymous), `device_id` varchar 64, `status` enum approved (live)/answered/hidden (removed); the enum still lists an unused `pending`, `pinned` bool, `created_ms`, `answered_ms` (nullable) | key `session_id` |
| `qa_votes` | `h` + sha256(question, device)[0:32] | `question_id` varchar 40, `session_id` varchar 64, `device_id` varchar 64 | key `session_id` |
| `quiz_games` | quiz id | `phase` enum lobby/question/reveal/leaderboard/final, `idx` int, `started_ms`, `ends_ms` | |
| `quiz_players` | `h` + sha256(quiz, device)[0:32] | `quiz_id` varchar 64, `device_id` varchar 64, `nickname` varchar 20, `nickname_lc` varchar 20, `joined_ms` | key `quiz_id`; **unique** (`quiz_id`, `nickname_lc`) |
| `quiz_answers` | `h` + sha256(quiz, device, idx)[0:32] | `quiz_id` varchar 64, `device_id` varchar 64, `idx` int, `option` int, `points` int, `correct` bool, `at_ms` | key `quiz_id` |

Deterministic row ids make "one vote per device", "one player per device" and "one answer per question" database guarantees: a second write fails with 409.

To recreate in another Appwrite project, create the tables above (console or CLI), then an API key with `rows.read` and `rows.write`.
