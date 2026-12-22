/**
 * Programme data (events, sessions, speakers) and SAMPLE content.
 *
 * `events`, `sessions` and `speakers` are live bindings: they start as the
 * sample programme below and are replaced by the organisers' real programme
 * (Appwrite) via setProgramme() — on the server by loadProgramme(), in the
 * browser by <ProgrammeProvider>. The sample shows only until the first real
 * event is created. Recordings, activity and transcripts here remain samples.
 */
import { BODIES, BUILT_IN_BODIES, setBodies, type Body } from "./bodies";
import type { Segment } from "./transcript/model";

export type DeliveryMethod = "native" | "external";
export type ExternalPlatform = "zoom" | "meet" | "other";
export type SessionStatus = "live" | "upcoming" | "ended";
export type EventKind = "conference" | "webinar";

export type Speaker = {
  id: string;
  name: string;
  initials: string;
  role: string;
  organization: string;
  bio: string;
  hue: number;
  linkedin?: string;
  /** Headshot URL (event-only speakers). */
  photo?: string;
  /** Added by staff for one event only; not a member account. */
  guest?: boolean;
};

/** A slide: sample slides are text; uploaded decks are page images (`image`). */
export type Slide = { id: string; title: string; body: string; highlights: string[]; image?: string; w?: number; h?: number };

export type Session = {
  id: string;
  eventSlug: string;
  title: string;
  topic: string;
  day: number;
  start: string;
  end: string;
  room: string;
  track: "Plenary" | "Panel" | "Workshop" | "Break" | "Webinar";
  status: SessionStatus;
  delivery: DeliveryMethod;
  platform?: ExternalPlatform;
  meetingUrl?: string;
  speakerIds: string[];
  /** Per-session role label for each speaker, e.g. "Moderator". */
  speakerRoles?: Record<string, string>;
  slides: Slide[];
  recordingId?: string;
  /** Longer abstract shown on the session (organisers). */
  description?: string;
  /** Areas of law it covers (PRACTICE_AREAS), for browsing by topic. */
  areas?: string[];
};

export type SblEvent = {
  slug: string;
  /** NBA body that runs it (lib/bodies.ts). Missing = SBL (older events). */
  body?: string;
  /** Branch name, when `body` is "branches". */
  branch?: string;
  kind: EventKind;
  title: string;
  shortTitle: string;
  monogram: string;
  hue: number;
  dateLabel: string;
  /** `iso` (YYYY-MM-DD) is the real date; `date` is the short label shown in tabs. */
  days: { day: number; label: string; date: string; iso?: string }[];
  venue: string;
  description: string;
  status: SessionStatus;
  // ---- Managed by organisers (real events only; all optional) ----
  /** Draft events are only visible to organisers. Missing = published (older events). */
  published?: boolean;
  address?: string;
  mapUrl?: string;
  registrationUrl?: string;
  cpdPoints?: number;
  contactEmail?: string;
  contactPhone?: string;
  rooms?: string[];
  sponsors?: Sponsor[];
  resources?: Resource[];
  announcements?: Announcement[];
  /** Banner image id (served at /api/slides/<banner>); covers use a crop of it. */
  banner?: string;
  /** Speakers and panellists who aren't members, added for this event only. */
  guests?: Guest[];
};

/** An event-only speaker. `photo` is a stored image id (served at /api/slides/<photo>). */
export type Guest = { id: string; name: string; title: string; organization: string; bio: string; linkedin?: string; photo?: string };

export type Sponsor = { name: string; tier: string; url?: string };
export type Resource = { title: string; url: string; kind?: string };
export type Announcement = { id: string; title: string; body?: string; url?: string; at: number; pinned?: boolean };

export type Recording = {
  id: string;
  sessionId: string;
  title: string;
  eventSlug: string;
  durationSec: number;
  progressSec: number;
  dateLabel: string;
  hasTranscript: boolean;
  attendeesOnly: boolean;
};

export type TranscriptWord = { w: string; t: number };
export type TranscriptParagraph = { speakerId: string; start: number; words: TranscriptWord[] };

const SAMPLE_SPEAKERS_LIST: Speaker[] = [
  { id: "sp-1", name: "Speaker One", initials: "S1", role: "Keynote speaker", organization: "Organisation to be confirmed", hue: 222, bio: "Official biography will appear here once supplied by the NBA-SBL programme team. This profile is placeholder content." },
  { id: "sp-2", name: "Speaker Two", initials: "S2", role: "Panel moderator", organization: "Organisation to be confirmed", hue: 210, bio: "Moderator biography, credentials and professional links will appear here. Placeholder content." },
  { id: "sp-3", name: "Speaker Three", initials: "S3", role: "Panellist", organization: "Organisation to be confirmed", hue: 32, bio: "Panellist biography and professional background will appear here. Placeholder content." },
  { id: "sp-4", name: "Speaker Four", initials: "S4", role: "Workshop lead", organization: "Organisation to be confirmed", hue: 280, bio: "Workshop lead biography will appear here. Placeholder content." },
  { id: "sp-5", name: "Speaker Five", initials: "S5", role: "Webinar host", organization: "Organisation to be confirmed", hue: 0, bio: "Webinar host biography will appear here. Placeholder content." },
];

const SAMPLE_EVENTS: SblEvent[] = [
  {
    slug: "annual-conference",
    kind: "conference",
    title: "SBL Annual Business Law Conference",
    shortTitle: "Annual Conference",
    monogram: "AC",
    hue: 226,
    dateLabel: "20 – 22 Dec",
    days: [
      { day: 1, label: "Day 1", date: "Sun 20" },
      { day: 2, label: "Day 2", date: "Mon 21" },
      { day: 3, label: "Day 3", date: "Tue 22" },
    ],
    venue: "Venue to be announced",
    description: "Sample flagship conference used to design the programme, live audio and transcript experience.",
    status: "live",
  },
  {
    slug: "fintech-webinar",
    kind: "webinar",
    title: "Fintech Regulation Webinar",
    shortTitle: "Fintech Webinar",
    monogram: "FW",
    hue: 210,
    dateLabel: "20 Dec",
    days: [{ day: 1, label: "Session", date: "Sun 20" }],
    venue: "Online · Zoom",
    description: "Sample external webinar hosted on Zoom. The app lists it and opens the meeting link.",
    status: "live",
  },
  {
    slug: "capital-markets-clinic",
    kind: "webinar",
    title: "Capital Markets Clinic",
    shortTitle: "Capital Markets",
    monogram: "CM",
    hue: 240,
    dateLabel: "8 Jan",
    days: [{ day: 1, label: "Session", date: "Thu 8" }],
    venue: "Online · Google Meet",
    description: "Sample external webinar hosted on Google Meet.",
    status: "upcoming",
  },
  {
    slug: "young-lawyers-forum",
    body: "ylf",
    kind: "conference",
    title: "Young Business Lawyers Forum",
    shortTitle: "Young Lawyers",
    monogram: "YL",
    hue: 198,
    dateLabel: "14 Jan",
    days: [{ day: 1, label: "Day 1", date: "Wed 14" }],
    venue: "Venue to be announced",
    description: "Sample one-day forum.",
    status: "upcoming",
  },
];

const deck = (prefix: string, title: string): Slide[] => [
  { id: `${prefix}-1`, title, body: "Sample slide — official presentation materials will replace this.", highlights: ["Overview", "Key questions", "Discussion"] },
  { id: `${prefix}-2`, title: "Key considerations", body: "Illustrative content only.", highlights: ["Regulation", "Practice", "Opportunity"] },
  { id: `${prefix}-3`, title: "Questions & discussion", body: "Submit questions from the session screen.", highlights: ["Q&A", "Next steps"] },
];

const SAMPLE_SESSIONS: Session[] = [
  { id: "opening", eventSlug: "annual-conference", areas: ["Corporate & Commercial"], title: "Opening plenary", topic: "Welcome and the future of business law", day: 1, start: "09:00", end: "09:45", room: "Main auditorium", track: "Plenary", status: "ended", delivery: "native", speakerIds: ["sp-1"], slides: deck("opening", "Opening plenary"), recordingId: "rec-opening" },
  { id: "innovation", eventSlug: "annual-conference", areas: ["Technology & Data Protection"], title: "Business law & innovation", topic: "Emerging ideas in a changing commercial landscape", day: 1, start: "10:00", end: "11:00", room: "Main auditorium", track: "Panel", status: "live", delivery: "native", speakerIds: ["sp-2", "sp-3"], slides: deck("innovation", "Business law & innovation") },
  { id: "break-1", eventSlug: "annual-conference", title: "Networking break", topic: "Meet colleagues and reconnect", day: 1, start: "11:00", end: "11:30", room: "Networking lounge", track: "Break", status: "upcoming", delivery: "native", speakerIds: [], slides: [] },
  { id: "disputes", eventSlug: "annual-conference", areas: ["Arbitration & ADR", "Dispute Resolution"], title: "Commercial disputes workshop", topic: "Practical approaches to arbitration and ADR", day: 1, start: "11:30", end: "12:30", room: "Hall B", track: "Workshop", status: "upcoming", delivery: "native", speakerIds: ["sp-4"], slides: deck("disputes", "Commercial disputes") },
  { id: "day2-keynote", eventSlug: "annual-conference", title: "Day 2 keynote", topic: "Cross-border transactions", day: 2, start: "09:00", end: "10:00", room: "Main auditorium", track: "Plenary", status: "upcoming", delivery: "native", speakerIds: ["sp-1"], slides: [] },
  { id: "day2-panel", eventSlug: "annual-conference", areas: ["Corporate & Commercial", "Mergers & Acquisitions"], title: "Corporate governance panel", topic: "Boards, compliance and accountability", day: 2, start: "10:15", end: "11:30", room: "Main auditorium", track: "Panel", status: "upcoming", delivery: "native", speakerIds: ["sp-2", "sp-4"], slides: [] },
  { id: "day3-close", eventSlug: "annual-conference", title: "Closing plenary", topic: "Reflections and outlook", day: 3, start: "15:00", end: "16:00", room: "Main auditorium", track: "Plenary", status: "upcoming", delivery: "native", speakerIds: ["sp-1", "sp-3"], slides: [] },
  { id: "fintech", eventSlug: "fintech-webinar", areas: ["Banking & Finance", "Technology & Data Protection"], title: "Fintech regulation update", topic: "Licensing, payments and digital assets", day: 1, start: "10:30", end: "12:00", room: "Zoom", track: "Webinar", status: "live", delivery: "external", platform: "zoom", meetingUrl: "https://zoom.us/", speakerIds: ["sp-5"], slides: [] },
  { id: "capital", eventSlug: "capital-markets-clinic", title: "Capital markets clinic", topic: "Listings and disclosure", day: 1, start: "14:00", end: "15:30", room: "Google Meet", track: "Webinar", status: "upcoming", delivery: "external", platform: "meet", meetingUrl: "https://meet.google.com/", speakerIds: ["sp-3"], slides: [] },
  { id: "ylf-open", eventSlug: "young-lawyers-forum", title: "Building a business law practice", topic: "Career paths for young lawyers", day: 1, start: "10:00", end: "11:00", room: "Main hall", track: "Plenary", status: "upcoming", delivery: "native", speakerIds: ["sp-4"], slides: [] },
];

/** What phones know about a quiz. Questions and answers stay on the server. */
export type QuizSummary = { id: string; sessionId: string; title: string; count: number };
const SAMPLE_QUIZ_SUMMARIES: QuizSummary[] = [{ id: "warmup", sessionId: "innovation", title: "Business law warm-up", count: 5 }];

export type Programme = { events: SblEvent[]; sessions: Session[]; speakers: Speaker[]; quizzes: QuizSummary[]; bodies: Body[]; sample: boolean; v: string };
export const SAMPLE_PROGRAMME: Programme = { events: SAMPLE_EVENTS, sessions: SAMPLE_SESSIONS, speakers: SAMPLE_SPEAKERS_LIST, quizzes: SAMPLE_QUIZ_SUMMARIES, bodies: BUILT_IN_BODIES, sample: true, v: "sample" };

export let events: SblEvent[] = SAMPLE_EVENTS;
export let sessions: Session[] = SAMPLE_SESSIONS;
export let speakers: Speaker[] = SAMPLE_SPEAKERS_LIST;
export let quizzes: QuizSummary[] = SAMPLE_QUIZ_SUMMARIES;
/** True while the sample programme is showing (no real events yet). */
export let isSampleProgramme = true;
export let programmeVersion = "sample";

export function setProgramme(p: Programme) {
  events = p.events; sessions = p.sessions; speakers = p.speakers; quizzes = p.quizzes ?? [];
  isSampleProgramme = p.sample; programmeVersion = p.v;
  setBodies(p.bodies);
  recordings = p.sample ? SAMPLE_RECORDINGS : [];
  activities = p.sample ? SAMPLE_ACTIVITIES : announcementFeed(p.events);
}
/** Organiser announcements across events, newest first (pinned first). */
export function announcementFeed(evs: SblEvent[]): Activity[] {
  return evs.flatMap(e => (e.announcements ?? []).map(a => ({
    id: a.id, eventSlug: e.slug, kind: "announcement" as const, label: a.pinned ? "Pinned" : "Announcement",
    title: a.title, body: a.body, url: a.url, at: a.at, ago: agoLabel(a.at), unread: false, pinned: Boolean(a.pinned),
  }))).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at).slice(0, 30).map(({ pinned: _p, ...a }) => a);
}
export const currentProgramme = (): Programme => ({ events, sessions, speakers, quizzes, bodies: BODIES, sample: isSampleProgramme, v: programmeVersion });
/** Where an external session is held, for labels. */
export const platformName = (s: Pick<Session, "platform">) => s.platform === "zoom" ? "Zoom" : s.platform === "meet" ? "Google Meet" : "External link";
export const getQuizSummary = (id: string) => quizzes.find(q => q.id === id);
/** The quiz for a session (the most recently created if there are several). */
export const quizForSession = (sessionId: string) => [...quizzes].reverse().find(q => q.sessionId === sessionId);

const SAMPLE_RECORDINGS: Recording[] = [
  { id: "rec-opening", sessionId: "opening", title: "Opening plenary", eventSlug: "annual-conference", durationSec: 2580, progressSec: 1210, dateLabel: "Today", hasTranscript: true, attendeesOnly: true },
  { id: "rec-arbitration", sessionId: "disputes", title: "Arbitration in practice (2025)", eventSlug: "annual-conference", durationSec: 3420, progressSec: 0, dateLabel: "12 Nov", hasTranscript: true, attendeesOnly: true },
  { id: "rec-data", sessionId: "fintech", title: "Data protection for businesses", eventSlug: "fintech-webinar", durationSec: 4105, progressSec: 3020, dateLabel: "28 Oct", hasTranscript: true, attendeesOnly: true },
  { id: "rec-ma", sessionId: "day2-panel", title: "M&A trends roundtable", eventSlug: "annual-conference", durationSec: 2960, progressSec: 0, dateLabel: "3 Oct", hasTranscript: false, attendeesOnly: true },
];

export type Activity = { id: string; eventSlug: string; kind: "recording" | "announcement" | "slides" | "transcript"; label: string; title: string; ago: string; unread: boolean; at?: number; body?: string; url?: string };

/** "35m", "2h", "3d" from a timestamp. */
export const agoLabel = (at: number, now = Date.now()) => { const m = Math.max(0, Math.round((now - at) / 60000)); return m < 1 ? "now" : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

const SAMPLE_ACTIVITIES: Activity[] = [
  { id: "a1", eventSlug: "annual-conference", kind: "recording", label: "Recording", title: "Opening plenary is now available to attendees", ago: "35m", unread: true },
  { id: "a2", eventSlug: "annual-conference", kind: "slides", label: "Slides", title: "Business law & innovation — presentation slides published", ago: "1h", unread: true },
  { id: "a3", eventSlug: "fintech-webinar", kind: "announcement", label: "Announcement", title: "Webinar has started on Zoom — tap to join", ago: "2h", unread: false },
  { id: "a4", eventSlug: "annual-conference", kind: "transcript", label: "Transcript", title: "Opening plenary transcript and subtitles are ready", ago: "3h", unread: false },
  { id: "a5", eventSlug: "capital-markets-clinic", kind: "announcement", label: "Announcement", title: "Registration open for the Capital Markets Clinic", ago: "2d", unread: false },
];

/** Sample transcript in the paragraph/word shape the live pipeline will emit. */
const para = (speakerId: string, start: number, text: string): TranscriptParagraph => {
  const words = text.split(" ");
  const span = Math.max(words.length * 0.38, 1);
  return { speakerId, start, words: words.map((w, i) => ({ w, t: start + (i / words.length) * span })) };
};

export const sampleTranscript: TranscriptParagraph[] = [
  para("sp-2", 0, "Good morning everyone, and welcome to this panel on business law and innovation. This is sample transcript text used to design the reading experience."),
  para("sp-3", 14, "Thank you. The pace of change in commercial practice means our advisory work increasingly starts before the regulation is written. Clients want clarity on new business models now."),
  para("sp-2", 30, "That raises a practical question for practitioners. How do we advise responsibly when the framework is still developing?"),
  para("sp-3", 41, "We focus on principles. Disclosure, consumer protection and sound governance remain constant even where specific rules are still emerging."),
  para("sp-2", 55, "Let us open the floor. Attendees can submit questions from the session screen in the app, and we will take them in turn."),
  para("sp-3", 66, "One trend worth highlighting is cross-border structuring, where regulatory alignment across markets matters as much as the transaction documents."),
];

/** Sample transcript in the provider-independent model; speaker index i = session.speakerIds[i]. */
const SAMPLE_SPEAKERS = ["sp-2", "sp-3"];
export const sampleSegments: Segment[] = sampleTranscript.map((p, i) => ({
  id: `sample-${i}`,
  speaker: SAMPLE_SPEAKERS.indexOf(p.speakerId),
  start: p.start,
  end: p.words[p.words.length - 1].t + 0.35,
  final: true,
  words: p.words.map(w => ({ text: w.w, start: w.t, end: w.t + 0.35, speaker: SAMPLE_SPEAKERS.indexOf(p.speakerId) })),
}));
export const SAMPLE_LOOP = 80;

/** Sample recordings / activity only accompany the sample programme. */
export let recordings: Recording[] = SAMPLE_RECORDINGS;
export let activities: Activity[] = SAMPLE_ACTIVITIES;

export const getEvent = (slug: string) => events.find(e => e.slug === slug);
export const getSession = (id: string) => sessions.find(s => s.id === id);
export const getSpeaker = (id: string) => speakers.find(s => s.id === id);
export const getRecording = (id: string) => recordings.find(r => r.id === id);
export const sessionsFor = (slug: string) => sessions.filter(s => s.eventSlug === slug);
export const speakersFor = (s: Session) => s.speakerIds.map(getSpeaker).filter((x): x is Speaker => Boolean(x));
export const liveSessions = () => sessions.filter(s => s.status === "live");

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};
