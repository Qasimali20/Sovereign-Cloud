// The four prepaid packages shown on the pricing page and in the sign-up package box.
// Figures are indicative and tax-inclusive (16% sales tax); Finance to confirm before launch.
// All estimates assume one chat request on Qwen3.6 35B = 2,000 input + 500 output tokens = Rs 0.195
// (Rs 55 input / Rs 170 output per million tokens).

export interface Package {
  id: string;
  name: string;
  blurb: string;
  /** What the customer pays, in rupees. */
  pay: number;
  /** Credit they receive, in rupees (pay + bonus). */
  credit: number;
  /** Bonus percentage on top of pay (0 = no bonus). */
  bonusPct: number;
  recommended?: boolean;
}

export const PACKAGES: Package[] = [
  { id: "starter", name: "Starter", blurb: "For pilots and testing", pay: 5000, credit: 5000, bonusPct: 0 },
  { id: "growth", name: "Growth", blurb: "For a first app in production", pay: 10000, credit: 10500, bonusPct: 5, recommended: true },
  { id: "business", name: "Business", blurb: "For several teams or products", pay: 25000, credit: 27000, bonusPct: 8 },
  { id: "scale", name: "Scale", blurb: "For high-volume workloads", pay: 50000, credit: 55000, bonusPct: 10 },
];

/** One chat request on Qwen3.6 35B, in rupees (2,000 input + 500 output tokens). */
export const COST_PER_REQUEST = 0.195;

export function findPackage(id: string | null | undefined): Package | undefined {
  if (!id) return undefined;
  return PACKAGES.find((p) => p.id === id.toLowerCase());
}
