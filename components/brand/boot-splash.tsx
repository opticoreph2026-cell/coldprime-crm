"use client";

import { useEffect, useState } from "react";

const MIN_DISPLAY_MS = 220;
const FADE_DURATION_MS = 240;
const SAFETY_TIMEOUT_MS = 2400;

/**
 * Critical inline CSS guarantees the pre-hydrated boot splash renders immediately
 * on hard refresh before Tailwind globals.css or JS hydration completes.
 */
const BOOT_SPLASH_CSS = `
#cp-boot-splash {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: radial-gradient(circle at 50% 35%, #ffffff 0%, #eef2ff 50%, #f7f8fa 100%);
  opacity: 1;
  transition: opacity ${FADE_DURATION_MS}ms ease-out;
}
#cp-boot-splash[data-fading="true"] {
  opacity: 0;
  pointer-events: none;
}
#cp-boot-splash .cp-boot-mark {
  width: 76px;
  height: 76px;
  padding: 3px;
  border-radius: 9999px;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(30, 58, 138, 0.14);
  object-fit: contain;
  animation: cp-boot-pulse 1.8s ease-in-out infinite;
}
#cp-boot-splash .cp-boot-title {
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #111827;
  text-align: center;
}
#cp-boot-splash .cp-boot-tag {
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #1e3a8a;
  text-align: center;
}
@keyframes cp-boot-pulse {
  0%, 100% { transform: scale(0.96); opacity: 0.9; }
  50% { transform: scale(1.03); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  #cp-boot-splash {
    transition: none;
  }
  #cp-boot-splash .cp-boot-mark {
    animation: none;
  }
}
`;

export function BootSplash() {
  const [fading, setFading] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const minDelay = reduced ? 0 : MIN_DISPLAY_MS;
    const fadeDelay = reduced ? 0 : FADE_DURATION_MS;

    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, minDelay);

    const removeTimer = window.setTimeout(() => {
      setRemoved(true);
    }, minDelay + fadeDelay);

    const safetyTimer = window.setTimeout(() => {
      setRemoved(true);
    }, SAFETY_TIMEOUT_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
      window.clearTimeout(safetyTimer);
    };
  }, []);

  if (removed) return null;

  return (
    <div
      id="cp-boot-splash"
      data-fading={fading ? "true" : "false"}
      role="status"
      aria-live="polite"
      aria-label="Loading Coldprime CRM"
    >
      <style dangerouslySetInnerHTML={{ __html: BOOT_SPLASH_CSS }} />
      <noscript>
        <style>{`#cp-boot-splash{display:none!important}`}</style>
      </noscript>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/coldprime-logo.png"
        alt=""
        width={76}
        height={76}
        decoding="async"
        fetchPriority="high"
        className="cp-boot-mark"
      />
      <div>
        <div className="cp-boot-title">
          COLDPRIME <span style={{ color: "#0176d3" }}>CRM</span>
        </div>
        <div className="cp-boot-tag">Engineered HVAC &amp; Indoor Air Quality Solutions</div>
      </div>
    </div>
  );
}
