"use client";

import { useRouter } from "next/navigation";
import { useMe } from "@/components/auth";
import { Tour } from "@/components/onboarding";

/** App tour, replayable from Profile. */
export default function WelcomePage() {
  const me = useMe();
  const router = useRouter();
  if (!me) return <main className="page"><p className="empty">{me === null ? "Sign in to see the tour." : "Loading…"}</p></main>;
  return <Tour me={me} onDone={() => router.push("/")} />;
}
