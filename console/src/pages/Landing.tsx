// Public landing page (/). We serve the design team's approved page exactly as delivered
// (TAP-website.zip / index.html) from /landing/index.html, rendered in an iframe so it keeps
// its own document context — its CSS, fonts, scroll-driven reveal animations and demo script
// all behave identically to opening the reference file directly, with no interference from the
// app's theme/CSS reset. Keeping it as a React route preserves the signed-in redirect at "/".
// Only the sign in / sign up / pricing links were repointed to the SPA routes (target="_top").

import { useEffect } from "react";

export function Landing() {
  useEffect(() => {
    document.title = "TAP, TMC Agent Platform | Sovereign AI in Pakistan";
  }, []);
  return (
    <iframe
      src="/landing/index.html"
      title="TAP, TMC Agent Platform"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", border: 0 }}
    />
  );
}
