// Public pricing page (/pricing). Served as the design team's approved reference page
// (TAP-website.zip / pricing.html) from /landing/pricing.html, rendered in an iframe so it
// keeps its own document context and matches the reference exactly. Sign in / sign up / home
// links were repointed to the SPA routes (target="_top").

export function Pricing() {
  return (
    <iframe
      src="/landing/pricing.html"
      title="TAP pricing"
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", border: 0 }}
    />
  );
}
