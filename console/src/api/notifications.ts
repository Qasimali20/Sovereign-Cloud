// The bell: one cheap query (newest items + unread count), polled every 30 s while the tab is visible.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, ApiError } from "./client";

export type NotificationLevel = "info" | "success" | "warning" | "error";

export interface Notification {
  id: number;
  at: number;
  level: NotificationLevel;
  title: string;
  body: string;
  link: string;
  read: boolean;
}

export interface NotificationFeed {
  unread: number;
  items: Notification[];
}

export const notificationsKey = ["notifications"] as const;

export function useNotifications() {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => api<NotificationFeed>("GET", "/notifications?limit=30"),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

/** Mark one notification read, updating the cached feed immediately. */
export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<Notification>("POST", `/notifications/${id}:read`),
    onMutate: (id) => {
      queryClient.setQueryData<NotificationFeed>(notificationsKey, (feed) =>
        feed && feed.items.some((n) => n.id === id && !n.read)
          ? { unread: Math.max(0, feed.unread - 1), items: feed.items.map((n) => (n.id === id ? { ...n, read: true } : n)) }
          : feed,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey }),
  });
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ marked: number }>("POST", "/notifications:read-all"),
    onMutate: () => {
      queryClient.setQueryData<NotificationFeed>(notificationsKey, (feed) =>
        feed ? { unread: 0, items: feed.items.map((n) => ({ ...n, read: true })) } : feed,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey }),
  });
}
