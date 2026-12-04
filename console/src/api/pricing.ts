import { useQuery } from "@tanstack/react-query";

import { api } from "./client";

export interface PricingPackage {
  id: string;
  name: string;
  price: string;
  price_paisa: number;
  credit: string;
  bonus_credit_paisa: number;
  validity_days: number | null;
}

export interface PricingModel {
  id: string;
  name: string;
  params: string;
  kind: string;
  input_per_million: number;
  output_per_million: number;
}

export interface Pricing {
  packages: PricingPackage[];
  models: PricingModel[];
}

/** Public pricing for the landing page: no auth needed, so anonymous visitors can see prices before signup. */
export function usePricing() {
  return useQuery({ queryKey: ["pricing"], queryFn: () => api<Pricing>("GET", "/pricing") });
}
