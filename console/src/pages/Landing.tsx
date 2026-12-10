// Public landing page (/), as a native React page — no iframe. It embeds the design team's approved
// reference page (TAP-website.zip / index.html): its exact markup and stylesheet, with the demo script
// (nav darkening, mobile menu, typing Playground, security accordion) plus a robust IntersectionObserver
// reveal that replaces the reference's scroll-timeline so sections can't stay hidden. The Red Hat /
// JetBrains fonts are already loaded by the app. Lazy-loaded from App, so this large page isn't in the
// console bundle. Links point at the SPA routes; the stylesheet is scoped to this page's lifetime.

import { useEffect } from "react";

import bodyHtml from "../landing/body.html?raw";
import styles from "../landing/styles.css?raw";

export function Landing() {
  useEffect(() => {
    document.title = "TAP, TMC Agent Platform | Sovereign AI in Pakistan";
    // Loaded as a same-origin file (not inline) so it satisfies the strict script-src 'self' CSP.
    const el = document.createElement("script");
    el.src = "/landing/landing.js";
    document.body.appendChild(el);
    return () => {
      el.remove();
    };
  }, []);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
    </>
  );
}

export default Landing;
