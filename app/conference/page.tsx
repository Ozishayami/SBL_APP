import { redirect } from "next/navigation";

// The old /conference hub now lives in the event programme screen.
export default function ConferenceRedirect() {
  redirect("/events/annual-conference");
}
