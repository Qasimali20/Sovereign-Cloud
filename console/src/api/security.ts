// The audit trail and access requests. Mirrors backend/app/api/accounts.py (audit) and api/requests.py.

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, downloadFile } from "./client";
import { notificationsKey } from "./notifications";
import type { AccessRequest, AuditEvent } from "./types";

export type AuditScope = "org" | "admin";

/** Narrow the trail: `action` matches by prefix (e.g. "user"), `actor` by substring of the login. */
export interface AuditFilters {
  action?: string;
  actor?: string;
}

const PAGE = 50;

export const securityKeys = {
  audit: (scope: AuditScope, filters: AuditFilters) => ["audit", scope, filters] as const,
  myRequests: ["access-requests", "mine"] as const,
  queue: ["access-requests", "queue"] as const,
};

function auditParams(filters: AuditFilters): string {
  const p = new URLSearchParams();
  if (filters.action) p.set("action", filters.action);
  if (filters.actor) p.set("actor", filters.actor.trim());
  const s = p.toString();
  return s ? `&${s}` : "";
}

/** Newest first, paged by id: each page asks for events older than the last one already shown. */
export function useAudit(scope: AuditScope, filters: AuditFilters = {}, enabled = true) {
  return useInfiniteQuery({
    queryKey: securityKeys.audit(scope, filters),
    queryFn: ({ pageParam }) =>
      api<AuditEvent[]>(
        "GET",
        `/${scope}/audit?limit=${PAGE}${pageParam ? `&before=${pageParam}` : ""}${auditParams(filters)}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)?.id : undefined),
    enabled,
  });
}

/** Download the filtered trail as a CSV, with the bearer token. */
export function exportAuditCsv(scope: AuditScope, filters: AuditFilters) {
  const q = auditParams(filters).replace(/^&/, "?");
  return downloadFile(`/${scope}/audit.csv${q}`, "audit.csv");
}

/** Your organisation's requests; used to show "Requested" on product pages. */
export function useMyAccessRequests() {
  return useQuery({ queryKey: securityKeys.myRequests, queryFn: () => api<AccessRequest[]>("GET", "/access-requests") });
}

export function useRequestAccess() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { service: string; message: string }) => api<AccessRequest>("POST", "/access-requests", body),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: securityKeys.myRequests });
      void queryClient.invalidateQueries({ queryKey: securityKeys.queue });
      void queryClient.invalidateQueries({ queryKey: ["audit"] });
      void queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}

/** Platform operators' queue across every organisation. Refetched when the window regains focus. */
export function useAccessRequestQueue(enabled = true) {
  return useQuery({
    queryKey: securityKeys.queue,
    queryFn: () => api<AccessRequest[]>("GET", "/admin/access-requests"),
    enabled,
    refetchOnWindowFocus: true,
  });
}

export function useHandleRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<AccessRequest>("POST", `/admin/access-requests/${id}:handle`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: securityKeys.queue });
      void queryClient.invalidateQueries({ queryKey: ["audit"] }); // the handling is itself an audit event
      void queryClient.invalidateQueries({ queryKey: notificationsKey });
    },
  });
}
