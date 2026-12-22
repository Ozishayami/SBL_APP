import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android app: a native shell around the deployed site. The site needs its server (sign-in,
 * API routes), so it can't be bundled into the app; deploying the site updates the app too.
 */
const config: CapacitorConfig = {
  appId: "org.nbasbl.app", // permanent once the app is on Google Play
  appName: "NBA-SBL",
  webDir: "mobile/www", // only the "can't reach" page
  server: {
    // CAP_SERVER_URL points a test build at a preview deployment: CAP_SERVER_URL=https://… npm run android:sync
    url: process.env.CAP_SERVER_URL || "https://sblapp-alpha.vercel.app",
    errorPath: "index.html", // its "Try again" link also names the site: change both together
  },
};

export default config;
