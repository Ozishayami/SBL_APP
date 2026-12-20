"use client";

import { useEffect, useState } from "react";

/** QR code as inline SVG (dark modules on white, so it scans on any screen). */
export function Qr({ value, size = 220, label }: { value: string; size?: number; label?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    import("qrcode").then(QR => QR.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0c1230", light: "#ffffff" } }))
      .then(s => { if (live) setSvg(s); }).catch(() => {});
    return () => { live = false; };
  }, [value]);
  return <span className="qr" style={{ width: size, height: size }} role="img" aria-label={label ?? `QR code for ${value}`}
    dangerouslySetInnerHTML={{ __html: svg }} />;
}
