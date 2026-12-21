import { redirect } from "next/navigation";

/** Events live on the organiser dashboard now. */
export default function ProgrammeAdmin() { redirect("/organiser/events"); }
