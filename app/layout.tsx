import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { PlayerProvider } from "@/components/player";
import { AppShell } from "@/components/app-shell";
import { ProgrammeProvider } from "@/components/programme";
import { Onboarding } from "@/components/onboarding";
import { RegisterServiceWorker } from "@/components/pwa";
import { forViewer, loadProgramme, publicProgramme } from "@/lib/programme-store";
import { COOKIE, verifySession } from "@/lib/auth/session";
import { SAMPLE_PROGRAMME } from "@/lib/data";
import { cookies } from "next/headers";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "NBA-SBL Conference",
  description: "Live sessions, recordings, transcripts and programmes for NBA Section on Business Law events.",
  applicationName: "NBA-SBL",
  appleWebApp: { capable: true, title: "NBA-SBL", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/favicon-48.png", sizes: "48x48" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0b10" }], width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await verifySession((await cookies()).get(COOKIE)?.value);
  const signedIn = Boolean(session);
  const full = await loadProgramme().catch(e => { console.error("programme", e); return SAMPLE_PROGRAMME; });
  const visible = forViewer(full, session?.r === "organiser");
  const programme = signedIn ? visible : publicProgramme(visible);
  return <html lang="en" className={inter.variable}>
    <body>
      <ProgrammeProvider initial={programme} signedIn={signedIn}>
        <PlayerProvider>
          <AppShell>{children}</AppShell>
          <Onboarding signedIn={signedIn} />
          <RegisterServiceWorker />
        </PlayerProvider>
      </ProgrammeProvider>
    </body>
  </html>;
}
