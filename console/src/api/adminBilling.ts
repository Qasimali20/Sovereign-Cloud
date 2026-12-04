// Operator side of the billing journey: the payment-verification queue and its review actions, plus the
// business-value settings and standard-package management. Mirrors backend/app/api/admin_payments.py and
// backend/app/api/admin_billing.py.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { billingKeys, type Order, type PaymentProof } from "./billing";
import { api, downloadFile } from "./client";

interface OrgRef {
  id: string;
  name: string;
  customer_id: string | null;
}

export interface QueueOrder extends Order {
  organization: OrgRef | null;
  proofs?: PaymentProof[];
  duplicate_reference?: boolean;
  review_deadline?: number;
  seconds_to_deadline?: number;
  escalated?: boolean;
}

export interface AdminOrder extends Order {
  organization: OrgRef | null;
}

export interface OrderFilters {
  status?: string;
  payment_method?: string;
  customer_id?: string;
}

function orderQuery(f: OrderFilters): string {
  const p = new URLSearchParams();
  if (f.status) p.set("status", f.status);
  if (f.payment_method) p.set("payment_method", f.payment_method);
  if (f.customer_id) p.set("customer_id", f.customer_id.trim());
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function useAdminOrders(filters: OrderFilters) {
  return useQuery({
    queryKey: ["admin", "orders", filters] as const,
    queryFn: () => api<AdminOrder[]>("GET", `/admin/orders${orderQuery(filters)}`),
  });
}

/** Download the filtered order list as a CSV, with the bearer token. */
export function exportOrdersCsv(filters: OrderFilters) {
  return downloadFile(`/admin/orders.csv${orderQuery(filters)}`, "orders.csv");
}

/** Reopen a cancelled/lapsed order back to Awaiting payment (keeps its original prices). */
export function useReopenOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string) => api<QueueOrder>("POST", `/admin/payments/${orderId}/reopen`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
      queryClient.invalidateQueries({ queryKey: adminKeys.queue });
    },
  });
}

export interface AdminSettings {
  tax_rate: number;
  bank_account_title: string;
  bank_name: string;
  bank_branch: string;
  bank_account_number: string;
  bank_iban: string;
  pay_order_payee: string;
  office_address: string;
  min_custom_order_paisa: number;
  trial_amount_paisa: number;
  trial_days: number;
  order_hold_hours: number;
  review_hours: number;
  escalation_hours: number;
  zero_balance_buffer_paisa: number;
  updated_at: number;
  unconfigured: string[];
}

export type SettingsPatch = Partial<Omit<AdminSettings, "updated_at" | "unconfigured">>;

export interface AdminPackage {
  id: string;
  name: string;
  credit_paisa: number;
  price_paisa: number;
  bonus_credit_paisa: number;
  validity_days: number | null;
  sort_order: number;
  is_active: boolean;
  created_at: number;
}

export interface PackageBody {
  name: string;
  credit_paisa: number;
  price_paisa: number;
  bonus_credit_paisa?: number;
  validity_days?: number | null;
  sort_order?: number;
  is_active?: boolean;
}

export type ReviewAction = "approve" | "reject" | "partial" | "request-info" | "reopen";

export const adminKeys = {
  queue: ["admin", "payments"] as const,
  settings: ["admin", "settings"] as const,
  packages: ["admin", "packages"] as const,
};

export function usePaymentsQueue() {
  return useQuery({
    queryKey: adminKeys.queue,
    queryFn: () => api<QueueOrder[]>("GET", "/admin/payments"),
    refetchInterval: 20_000,
  });
}

export function useReviewAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, action, body }: { orderId: string; action: ReviewAction; body?: unknown }) =>
      api<QueueOrder>("POST", `/admin/payments/${orderId}/${action}`, body ?? {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.queue }),
  });
}

export function useAdminSettings() {
  return useQuery({ queryKey: adminKeys.settings, queryFn: () => api<AdminSettings>("GET", "/admin/settings") });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsPatch) => api<AdminSettings>("PUT", "/admin/settings", patch),
    onSuccess: (data) => {
      queryClient.setQueryData(adminKeys.settings, data);
      return queryClient.invalidateQueries({ queryKey: billingKeys.summary });
    },
  });
}

export function useAdminPackages() {
  return useQuery({ queryKey: adminKeys.packages, queryFn: () => api<AdminPackage[]>("GET", "/admin/packages") });
}

function usePackagesRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.packages }),
      queryClient.invalidateQueries({ queryKey: billingKeys.packages }),
    ]);
}

export function useCreatePackage() {
  const refresh = usePackagesRefresh();
  return useMutation({
    mutationFn: (body: PackageBody) => api<AdminPackage>("POST", "/admin/packages", body),
    onSuccess: refresh,
  });
}

export function useUpdatePackage() {
  const refresh = usePackagesRefresh();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<PackageBody> }) =>
      api<AdminPackage>("PATCH", `/admin/packages/${id}`, patch),
    onSuccess: refresh,
  });
}

export function useDeletePackage() {
  const refresh = usePackagesRefresh();
  return useMutation({
    mutationFn: (id: string) => api<{ id: string; deleted?: boolean; deactivated?: boolean }>(
      "DELETE", `/admin/packages/${id}`),
    onSuccess: refresh,
  });
}
