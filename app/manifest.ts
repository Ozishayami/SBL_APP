import type { MetadataRoute } from "next";

/** Web app manifest: lets members (and staff) install the app from the browser. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "NBA-SBL Conference",
    short_name: "NBA-SBL",
    description: "Live sessions, recordings, transcripts and programmes for NBA Section on Business Law events.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#1a2b6d",
    categories: ["education", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
