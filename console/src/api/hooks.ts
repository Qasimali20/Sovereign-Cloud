// TanStack Query hooks per resource kind. Polling follows the platform's contract: operations every 2 s
// until they settle, resources every 2.5 s while they change state, usage every 10 s.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { KINDS } from "../kinds";
import { api, ApiError } from "./client";
import { notificationsKey } from "./notifications";
import type {
  Catalog,
  CreateResult,
  Kind,
  OperationWithResource,
  Project,
  Resource,
  Usage,
  User,
} from "./types";

const TRANSITIONAL = new Set(["provisioning", "stopping"]);

export const keys = {
  me: ["me"] as const,
  projects: ["projects"] as const,
  catalog: ["catalog"] as const,
  list: (project: string, kind: Kind) => ["resources", project, kind] as const,
  resource: (project: string, kind: Kind, id: string) => ["resource", project, kind, id] as const,
  operation: (id: string) => ["operation", id] as const,
  usage: (project: string) => ["usage", project] as const,
};

const noRetryOn4xx = (count: number, error: Error) =>
  !(error instanceof ApiError && error.status < 500) && count < 2;

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api<User>("GET", "/me"), staleTime: 5 * 60_000 });
}

export function useProjects() {
  return useQuery({ queryKey: keys.projects, queryFn: () => api<Project[]>("GET", "/projects"), staleTime: 60_000 });
}

export function useCatalog() {
  return useQuery({ queryKey: keys.catalog, queryFn: () => api<Catalog>("GET", "/catalog"), staleTime: 10 * 60_000 });
}

export function useResources(project: string, kind: Kind) {
  return useQuery({
    queryKey: keys.list(project, kind),
    queryFn: () => api<Resource[]>("GET", `/projects/${project}/${KINDS[kind].path}`),
    enabled: Boolean(project),
    refetchInterval: (q) => (q.state.data?.some((r) => TRANSITIONAL.has(r.status)) ? 2500 : false),
  });
}

export function useResource(project: string, kind: Kind, id: string) {
  return useQuery({
    queryKey: keys.resource(project, kind, id),
    queryFn: () => api<Resource>("GET", `/projects/${project}/${KINDS[kind].path}/${id}`),
    enabled: Boolean(project && id),
    retry: noRetryOn4xx,
    refetchInterval: (q) => (q.state.data && TRANSITIONAL.has(q.state.data.status) ? 2500 : false),
  });
}

/** Polls an operation until it settles, then refreshes the resource and usage once. */
export function useOperation(project: string, kind: Kind, operationId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: keys.operation(operationId ?? ""),
    enabled: Boolean(operationId),
    retry: noRetryOn4xx,
    queryFn: async () => {
      const op = await api<OperationWithResource>("GET", `/operations/${operationId}`);
      if (op.status !== "running") {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: keys.resource(project, kind, op.resource_id) }),
          queryClient.invalidateQueries({ queryKey: keys.list(project, kind) }),
          queryClient.invalidateQueries({ queryKey: keys.usage(project) }),
          queryClient.invalidateQueries({ queryKey: notificationsKey }), // "is ready" / "failed" just arrived
        ]);
      }
      return op;
    },
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "running" ? false : 2000),
  });
}

export function useUsage(project: string) {
  return useQuery({
    queryKey: keys.usage(project),
    queryFn: () => api<Usage>("GET", `/projects/${project}/usage`),
    enabled: Boolean(project),
    refetchInterval: 10_000,
  });
}

export function useCreate<Body>(project: string, kind: Kind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Body) => api<CreateResult>("POST", `/projects/${project}/${KINDS[kind].path}`, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.list(project, kind) }),
  });
}

export function useLifecycle(project: string, kind: Kind, id: string) {
  const queryClient = useQueryClient();
  const base = `/projects/${project}/${KINDS[kind].path}/${id}`;
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.list(project, kind) }),
      queryClient.invalidateQueries({ queryKey: keys.usage(project) }),
    ]);
  const setRunning = useMutation({
    mutationFn: (running: boolean) => api<Resource>("POST", `${base}:${running ? "start" : "stop"}`),
    onSuccess: (resource) => {
      queryClient.setQueryData(keys.resource(project, kind, id), resource);
      return refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => api<void>("DELETE", base),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.resource(project, kind, id) });
      return refresh();
    },
  });
  return { setRunning, remove };
}

/** Issue a fresh API key for a model endpoint; the old key stops working immediately (LLM endpoints only). */
export function useRotateKey(project: string, id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<Resource>("POST", `/projects/${project}/${KINDS.llm.path}/${id}:rotate-key`),
    onSuccess: (resource) => queryClient.setQueryData(keys.resource(project, "llm", id), resource),
  });
}
