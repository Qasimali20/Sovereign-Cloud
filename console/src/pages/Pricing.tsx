// Public pricing page (/pricing), as a native React page — no iframe. Embeds the design team's approved
// reference page (TAP-website.zip / pricing.html): its exact markup, stylesheet and interactive script
// (usage slider / estimate), plus the same robust IntersectionObserver reveal as the landing. Lazy-loaded
// from App. Links point at the SPA routes.

import { useEffect } from "react";

import bodyHtml from "../pricingpage/body.html?raw";
import styles from "../pricingpage/styles.css?raw";

export function Pricing() {
  useEffect(() => {
    document.title = "Pricing | TAP";
    // Loaded as a same-origin file (not inline) so it satisfies the strict script-src 'self' CSP.
    const el = document.createElement("script");
    el.src = "/landing/pricing.js";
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

export default Pricing;
