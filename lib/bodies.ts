/**
 * The NBA bodies whose events the app carries. Organisers create and edit them
 * (Control room → Bodies); until they first do, the built-in list is used.
 * Ids are stored on events, so an id never changes once a body exists.
 */
export type Director = { name: string; role: string; photo?: string }; // photo: stored image id
export type Body = { id: string; short: string; name: string; about: string; image?: string; directors?: Director[] };
export const BUILT_IN_BODIES: Body[] = [
  { id: "nba", short: "NBA", name: "NBA National", about: "The Annual General Conference and other national events." },
  { id: "sbl", short: "SBL", name: "Section on Business Law", about: "Corporate, commercial and financial law." },
  { id: "slp", short: "SLP", name: "Section on Legal Practice", about: "Litigation, advisory work and running a practice." },
  { id: "spidel", short: "SPIDEL", name: "Section on Public Interest and Development Law", about: "Human rights, justice and development." },
  { id: "ylf", short: "YLF", name: "Young Lawyers’ Forum", about: "For lawyers in their early years at the Bar." },
  { id: "women", short: "Women", name: "Women Forum", about: "Events and conversations led by women at the Bar." },
  { id: "icle", short: "ICLE", name: "Institute of Continuing Legal Education", about: "Courses and continuing professional development." },
  { id: "branches", short: "Branches", name: "NBA Branches", about: "Law weeks and events held by branches across Nigeria." },
];
export const DEFAULT_BODY = "sbl"; // events saved before bodies existed were all SBL's

/** The current list; replaced by setBodies() when the programme loads. */
export let BODIES: Body[] = BUILT_IN_BODIES;
export function setBodies(list: Body[] | undefined) { BODIES = list?.length ? list : BUILT_IN_BODIES; }
export const getBody = (id: string | undefined) => BODIES.find(b => b.id === id);

/** Address of a body's profile image, if it has one. */
export const bodyImage = (b: Body) => b.image ? `/api/slides/${b.image}` : b.id === "sbl" ? "/brand/sbl-mark.png" : undefined;

type Owned = { body?: string; branch?: string };
export const bodyOf = (e: Owned): Body => getBody(e.body) ?? getBody(DEFAULT_BODY) ?? BUILT_IN_BODIES.find(b => b.id === DEFAULT_BODY)!;
/** Short label for an event's owner: "SLP", or "Lagos Branch". */
export const ownerLabel = (e: Owned) => bodyOf(e).id === "branches" && e.branch ? `${e.branch} Branch` : bodyOf(e).short;
