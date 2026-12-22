import { redirect } from "next/navigation";
import { getEvent } from "@/lib/data";
import { loadProgramme } from "@/lib/programme-store";

// The old /conference hub now lives in the event programme screen (sample programme only).
export default async function ConferenceRedirect() {
  await loadProgramme();
  redirect(getEvent("annual-conference") ? "/events/annual-conference" : "/explore");
}
