import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "./client";
import type { LoginResponse } from "./types";

export interface Invitation {
  id: string;
  email: string;
  role: "admin" | "member";
  created_at: number;
  expires_at: number;
  accepted_at: number | null;
  status: "pending" | "accepted" | "expired";
  invitation_link?: string; // present only with the dev "stub" email provider
}

export interface InvitationPreview {
  email: string;
  role: "admin" | "member";
  organization: string;
}

const invitationKeys = { list: ["org", "invitations"] as const };

export function useInvitations() {
  return useQuery({ queryKey: invitationKeys.list, queryFn: () => api<Invitation[]>("GET", "/org/invitations") });
}

function useInvitationRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: invitationKeys.list });
}

export function useInvite() {
  const refresh = useInvitationRefresh();
  return useMutation({
    mutationFn: (body: { email: string; role: "admin" | "member" }) =>
      api<Invitation>("POST", "/org/invitations", body),
    onSuccess: refresh,
  });
}

export function useResendInvite() {
  const refresh = useInvitationRefresh();
  return useMutation({
    mutationFn: (id: string) => api<Invitation>("POST", `/org/invitations/${id}/resend`),
    onSuccess: refresh,
  });
}

export function useRevokeInvite() {
  const refresh = useInvitationRefresh();
  return useMutation({
    mutationFn: (id: string) => api<void>("DELETE", `/org/invitations/${id}`),
    onSuccess: refresh,
  });
}

/** Public: what the accept page shows before the colleague sets a password. */
export function getInvitation(token: string): Promise<InvitationPreview> {
  return api<InvitationPreview>("GET", `/invitations/${encodeURIComponent(token)}`);
}

/** Public: accept an invitation, creating the colleague's account and signing them in. */
export function acceptInvitation(token: string, body: { name: string; password: string }): Promise<LoginResponse> {
  return api<LoginResponse>("POST", `/invitations/${encodeURIComponent(token)}/accept`, body);
}
