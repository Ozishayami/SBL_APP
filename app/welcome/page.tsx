"use client";

import { useRouter } from "next/navigation";
import { useMe } from "@/components/auth";
import { Tour } from "@/components/onboarding";

/** App tour: offered at the end of onboarding and replayable from Profile. */
export default function WelcomePage() {
  const me = useMe();
  const router = useRouter();
  if (!me) return <main className="page"><p className="empty">{me === null ? "Sign in to see the tour." : "Loading…"}</p></main>;
  const done = () => {
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
  };
  return <Tour me={me} onDone={done} />;
}
