// Billing journey (prepaid top-ups): account activation, balance, standard and custom orders, payment
// proofs. Mirrors backend/app/api/billing.py. Money crosses the wire as whole paisa, with a pre-formatted
// "Rs …" string alongside for display.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, uploadFiles } from "./client";

export interface PayInstructions {
  bank_account_title: string;
  bank_name: string;
  bank_branch: string;
  bank_account_number: string;
  bank_iban: string;
  pay_order_payee: string;
  office_address: string;
  /** Business values an operator still has to set; the payment page warns while non-empty. */
  unconfigured: string[];
}

export interface BillingSummary {
  customer_id: string | null;
  activation_status: "registered" | "activated" | string;
  balance_paisa: number;
  balance: string;
  /** Low-balance severity for the balance vs the customer's threshold. */
  alert_level: AlertLevel;
  /** How many of this customer's orders are awaiting payment review. */
  orders_under_review: number;
  /** When the free trial runs out, while unspent trial credit remains; null otherwise. Epoch seconds. */
  trial_expires_at: number | null;
  tax_rate: number;
  pay_instructions: PayInstructions;
  /** "member" when the viewer is a capped member: balance_paisa is their allocation remaining, not the org's. */
  scope: "organization" | "member";
  /** The member's total allocation (budget) in paisa, or null for organisation-scoped viewers. */
  allocation_paisa: number | null;
  allocation: string | null;
}

export interface Package {
  id: string;
  name: string;
  price_paisa: number;
  credit_paisa: number;
  bonus_credit_paisa: number;
  validity_days: number | null;
  price: string;
  credit: string;
}

export interface OrderLine {
  model_id: string;
  input_tokens: number;
  output_tokens: number;
  input_rate_paisa_per_1m: number;
  output_rate_paisa_per_1m: number;
  line_total_paisa: number;
}

export interface PaymentProof {
  id: string;
  method: string;
  amount_paisa: number;
  reference: string;
  bank: string;
  files: string[];
  note: string;
  payment_date: number | null;
  wht_amount_paisa: number;
  status: "submitted" | "accepted" | "rejected" | "withdrawn" | string;
  reason: string;
  created_at: number;
  decided_at: number | null;
}

export type OrderStatus =
  | "awaiting_payment"
  | "under_review"
  | "approved"
  | "balance_credited"
  | "rejected"
  | "cancelled";

export interface Order {
  id: string;
  order_number: string;
  type: "standard" | "custom";
  status: OrderStatus;
  payment_method: "bank_transfer" | "pay_order";
  total_paisa: number;
  net_paisa: number;
  tax_paisa: number;
  tax_rate: number;
  credit_paisa: number;
  total: string;
  expires_at: number | null;
  proforma_url: string;
  receipt_url: string;
  tax_invoice_url: string;
  created_at: number;
  lines?: OrderLine[];
  proof?: PaymentProof | null;
}

export interface CustomQuote {
  lines: OrderLine[];
  subtotal_paisa: number;
  total_paisa: number;
  net_paisa: number;
  tax_paisa: number;
  total: string;
  min_custom_order_paisa: number;
  below_minimum: boolean;
}

export interface ActivationBody {
  account_type?: "business" | "individual";
  legal_name: string;
  ntn?: string;
  strn?: string;
  billing_address: string;
  city: string;
  billing_contact_name?: string;
  billing_contact_email?: string;
  billing_contact_phone?: string;
  po_required?: boolean;
}

export interface CustomLineInput {
  model_id: string;
  input_tokens: number;
  output_tokens: number;
}

export interface PlaceOrderBody {
  type: "standard" | "custom";
  payment_method: "bank_transfer" | "pay_order";
  package_id?: string;
  lines?: CustomLineInput[];
}

export interface ProofBody {
  method: "bank_transfer" | "pay_order";
  amount_paisa: number;
  reference: string;
  bank?: string;
  note?: string;
  files?: string[];
  wht_amount_paisa?: number;
  wht_certificate_file?: string;
}

/** An uploaded proof file as the upload endpoint returns it: the opaque storage key plus display metadata. */
export interface StoredFile {
  key: string;
  filename: string;
  content_type: string;
}

export const billingKeys = {
  summary: ["billing", "summary"] as const,
  usage: ["billing", "usage"] as const,
  packages: ["billing", "packages"] as const,
  orders: ["billing", "orders"] as const,
  order: (id: string) => ["billing", "order", id] as const,
};

export type AlertLevel = "ok" | "low" | "critical" | "empty";

export interface UsageLine {
  model_id?: string;
  api_key_id?: string;
  name: string;
  spend_paisa: number;
  spend: string;
  tokens_in: number;
  tokens_out: number;
}

export interface PrepaidUsage {
  balance_paisa: number;
  balance: string;
  trial_remaining_paisa: number;
  trial_remaining: string;
  threshold_paisa: number;
  threshold: string;
  alert_level: AlertLevel;
  daily_burn_paisa: number;
  daily_burn: string;
  days_left: number | null;
  window_days: number;
  by_model: UsageLine[];
  by_key: UsageLine[];
  /** "member" when scoped to a capped member's own allocation and resources. */
  scope: "organization" | "member";
}

export function useBalanceUsage() {
  return useQuery({
    queryKey: billingKeys.usage,
    queryFn: () => api<PrepaidUsage>("GET", "/billing/usage"),
    staleTime: 30_000,
  });
}

export function useSetAlertThreshold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (threshold_paisa: number) =>
      api<PrepaidUsage>("PUT", "/billing/alert-threshold", { threshold_paisa }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.usage });
      queryClient.invalidateQueries({ queryKey: billingKeys.summary });
    },
  });
}

export function useBillingSummary() {
  return useQuery({
    queryKey: billingKeys.summary,
    queryFn: () => api<BillingSummary>("GET", "/billing/summary"),
    staleTime: 30_000,
  });
}

export function usePackages() {
  return useQuery({
    queryKey: billingKeys.packages,
    queryFn: () => api<Package[]>("GET", "/billing/packages"),
    staleTime: 5 * 60_000,
  });
}

export function useOrders() {
  return useQuery({ queryKey: billingKeys.orders, queryFn: () => api<Order[]>("GET", "/billing/orders") });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: billingKeys.order(id ?? ""),
    queryFn: () => api<Order>("GET", `/billing/orders/${id}`),
    enabled: Boolean(id),
  });
}

/** Everything the balance and order lists depend on, refreshed after any mutation. */
function useBillingRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: billingKeys.summary }),
      queryClient.invalidateQueries({ queryKey: billingKeys.orders }),
    ]);
}

export function useActivate() {
  const refresh = useBillingRefresh();
  return useMutation({
    mutationFn: (body: ActivationBody) => api<BillingSummary>("POST", "/billing/activate", body),
    onSuccess: refresh,
  });
}

export function usePlaceOrder() {
  const refresh = useBillingRefresh();
  return useMutation({
    mutationFn: (body: PlaceOrderBody) => api<Order>("POST", "/billing/orders", body),
    onSuccess: refresh,
  });
}

export function useUploadProof(orderId: string) {
  const refresh = useBillingRefresh();
  return useMutation({
    mutationFn: (body: ProofBody) => api<Order>("POST", `/billing/orders/${orderId}/proof`, body),
    onSuccess: refresh,
  });
}

export function useUploadProofFiles(orderId: string) {
  return useMutation({
    mutationFn: (files: File[]) =>
      uploadFiles<{ files: StoredFile[] }>(`/billing/orders/${orderId}/proof-files`, files),
  });
}

export function useCancelOrder(orderId: string) {
  const refresh = useBillingRefresh();
  return useMutation({
    mutationFn: () => api<Order>("POST", `/billing/orders/${orderId}/cancel`),
    onSuccess: refresh,
  });
}

/** Live price a custom package as the customer edits it (no order is placed). */
export function useCustomQuote() {
  return useMutation({
    mutationFn: (lines: CustomLineInput[]) => api<CustomQuote>("POST", "/billing/custom/quote", { lines }),
  });
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting payment",
  under_review: "Under review",
  approved: "Approved",
  balance_credited: "Credited",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
