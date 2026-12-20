import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { PlayerProvider } from "@/components/player";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "NBA-SBL Conference",
  description: "Live sessions, recordings, transcripts and programmes for NBA Section on Business Law events.",
};

export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0b10" }], width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={inter.variable}>
    <body>
      <PlayerProvider>
        <AppShell>{children}</AppShell>
      </PlayerProvider>
    </body>
  </html>;
}
