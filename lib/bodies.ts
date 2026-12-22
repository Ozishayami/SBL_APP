/**
 * The NBA bodies whose events the app carries. Organisers create and edit them
 * (Control room → Bodies); until they first do, the built-in list is used.
 * Ids are stored on events, so an id never changes once a body exists.
 */
export type Director = { name: string; role: string; photo?: string }; // photo: stored image id
/** `tagline` is the line under the name; `about` is the longer text below it. */
export type Body = { id: string; short: string; name: string; tagline?: string; about: string; image?: string; directors?: Director[] };
export const BUILT_IN_BODIES: Body[] = [
  { id: "nba", short: "NBA", name: "NBA National", tagline: "The Annual General Conference and other national events.",
    about: "The Nigerian Bar Association is the professional body for lawyers in Nigeria, with its beginnings in 1933. From its earliest years it has worked to protect the honour and independence of the Bar and the public’s right of access to the courts.\n\nIt carries out its work through branches across the country, professional sections, institutes and forums. Its Annual General Conference brings lawyers together each year for sessions on the law, the profession and national issues." },
  { id: "sbl", short: "SBL", name: "Section on Business Law", tagline: "Corporate, commercial and financial law.",
    about: "The Section on Business Law was set up in 2004, with George Etomi as its pioneer chairman, to support the professional development of Nigeria’s commercial lawyers and raise the standard of business law practice.\n\nIt works through committees that each focus on a sector of the economy. Its main event is the Annual Business Law Conference, which held its 20th edition in 2026." },
  { id: "slp", short: "SLP", name: "Section on Legal Practice", tagline: "Litigation, advisory work and running a practice.",
    about: "The Section on Legal Practice is one of the NBA’s first two sections, created alongside the Section on Business Law. It is a home for lawyers interested in how law is practised, and it promotes the exchange of information among them.\n\nIt does much of its work through committees and holds an annual conference. The 2026 conference looked at evolving trends in Nigerian legal practice and what they mean from a global perspective." },
  { id: "spidel", short: "SPIDEL", name: "Section on Public Interest and Development Law", tagline: "Human rights, justice and development.",
    about: "The Section on Public Interest and Development Law is the NBA’s third section. It uses the law to advance human rights, social justice and sustainable development, and aims to make public interest law a fundamental part of national life.\n\nIts committees cover areas such as public interest litigation, development, and research and policy. Their work touches on constitutional rights, access to justice, the rule of law, accountability and the environment." },
  { id: "ylf", short: "YLF", name: "Young Lawyers’ Forum", tagline: "For lawyers in their early years at the Bar.",
    about: "The Young Lawyers’ Forum was established in 2006, during Olisa Agbakoba SAN’s time as NBA president. It serves lawyers in their first seven years after call to the Nigerian Bar.\n\nThe forum looks after young lawyers’ welfare, takes up the concerns they raise and supports their growth through mentorship, training and continuing legal education. NBA branches have their own young lawyers’ forums too, and there is a national summit." },
  { id: "women", short: "Women", name: "Women Forum", tagline: "Events and conversations led by women at the Bar.",
    about: "The NBA Women Forum was inaugurated in September 2019, with Prof. Oluyemisi Bamgbose SAN as its first chairperson. It promotes the rights of women lawyers and addresses the issues that affect them in the profession.\n\nIts activities include seminars, workshops, mentorship and empowerment programmes, and work with other organisations to help women lawyers advance and lead." },
  { id: "icle", short: "ICLE", name: "Institute of Continuing Legal Education", tagline: "Courses and continuing professional development.",
    about: "The Institute of Continuing Legal Education leads the NBA’s work on continuing professional development. It accredits training providers and approves courses that earn lawyers CPD points.\n\nIn August 2025 it accredited 50 NBA branches to train lawyers, bringing courses closer to where they practise. Lawyers can also earn points at free trainings." },
  { id: "branches", short: "Branches", name: "NBA Branches", tagline: "Law weeks and events held by branches across Nigeria.",
    about: "NBA branches are where most lawyers meet the Bar locally. They are spread across Nigeria, and new ones have been created in recent years as the profession has grown.\n\nMany branches hold a yearly law week, with lectures and panel sessions alongside legal clinics, community outreach and social events. Some are also accredited to run continuing legal education." },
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
