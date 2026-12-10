// Public landing page (/). This is the design team's approved page from TAP-website.zip (index.html),
// embedded verbatim so it matches the reference exactly. Only the links were repointed from the mockup's
// *.html files to the SPA routes, and the two logo paths to the served assets. The small demo script
// (nav darkening, mobile menu, typing Playground, scroll reveal, security accordion) runs once on mount.
// Fonts (Red Hat Text/Display, JetBrains Mono) are already loaded globally by the app.

import { useEffect } from "react";

import bodyHtml from "../landing/body.html?raw";
import demoScript from "../landing/demo.js?raw";
import styles from "../landing/styles.css?raw";

export function Landing() {
  useEffect(() => {
    const el = document.createElement("script");
    el.textContent = demoScript;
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
