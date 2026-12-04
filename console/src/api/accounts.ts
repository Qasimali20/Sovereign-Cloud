// Account management: your own password, organisation users and projects, and (for TMC operators)
// customer organisations. Mirrors backend/app/api/accounts.py.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, tokenStore } from "./client";
import { keys } from "./hooks";
import type {
  CustomerBilling,
  CustomerOrganization,
  LoginResponse,
  NewCustomerResult,
  NewUserResult,
  OrgUser,
  Project,
} from "./types";

export const accountKeys = {
  users: ["org", "users"] as const,
  customers: ["admin", "organizations"] as const,
};

/** Changes the signed-in user's password. The API ends every other session and returns a fresh token. */
export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { current_password: string; new_password: string }) =>
      api<LoginResponse>("POST", "/me/password", body),
    onSuccess: (result) => {
      tokenStore.set(result.access_token);
      queryClient.setQueryData(keys.me, result.user);
    },
  });
}

export function useOrgUsers(enabled = true) {
  return useQuery({ queryKey: accountKeys.users, queryFn: () => api<OrgUser[]>("GET", "/org/users"), enabled });
}

export function useUserActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: accountKeys.users });
  return {
    create: useMutation({
      mutationFn: (body: { email: string; name: string; role: string; allocation_paisa?: number | null }) =>
        api<NewUserResult>("POST", "/org/users", body),
      onSuccess: refresh,
    }),
    setRole: useMutation({
      mutationFn: ({ id, role }: { id: string; role: string }) => api<unknown>("PATCH", `/org/users/${id}`, { role }),
      onSuccess: refresh,
    }),
    setFinance: useMutation({
      mutationFn: ({ id, is_finance }: { id: string; is_finance: boolean }) =>
        api<unknown>("PATCH", `/org/users/${id}/finance`, { is_finance }),
      onSuccess: refresh,
    }),
    setAllocation: useMutation({
      mutationFn: ({ id, allocation_paisa }: { id: string; allocation_paisa: number | null }) =>
        api<unknown>("PATCH", `/org/users/${id}/allocation`, { allocation_paisa }),
      onSuccess: refresh,
    }),
    resetPassword: useMutation({
      mutationFn: (id: string) =>
        api<{ id: string; temporary_password: string }>("POST", `/org/users/${id}/reset-password`),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>("DELETE", `/org/users/${id}`),
      onSuccess: refresh,
    }),
  };
}

export function useProjectActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.projects });
  return {
    create: useMutation({
      mutationFn: (name: string) => api<Project>("POST", "/projects", { name }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>("DELETE", `/projects/${id}`),
      onSuccess: refresh,
    }),
  };
}

export function useCustomers(enabled = true) {
  return useQuery({
    queryKey: accountKeys.customers,
    queryFn: () => api<CustomerOrganization[]>("GET", "/admin/organizations"),
    enabled,
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; slug: string; admin_email: string; admin_name: string; project: string }) =>
      api<NewCustomerResult>("POST", "/admin/organizations", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKeys.customers }),
  });
}

/** A customer's balance, trial and ledger history (admin only). */
export function useCustomerBilling(orgId: string | null) {
  return useQuery({
    queryKey: ["admin", "organization-billing", orgId],
    queryFn: () => api<CustomerBilling>("GET", `/admin/organizations/${orgId}/billing`),
    enabled: Boolean(orgId),
  });
}

/** Manually credit (positive paisa) or debit (negative paisa) a customer's balance, with a reason. */
export function useAdjustBalance(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { amount_paisa: number; reason: string }) =>
      api<CustomerBilling>("POST", `/admin/organizations/${orgId}/adjustment`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "organization-billing", orgId] });
      queryClient.invalidateQueries({ queryKey: accountKeys.customers });
    },
  });
}
