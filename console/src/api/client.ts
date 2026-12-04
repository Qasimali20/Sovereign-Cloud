// Fetch wrapper for the control plane: bearer token, JSON, readable errors, and sign-out on 401.
//
// The session token lives in sessionStorage, so each browser tab has its own login: signing out of one tab
// does not touch the others, and you can be signed in as different users in different tabs. A new tab or a
// browser restart starts signed out.

const TOKEN_KEY = "tap.token";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const tokenStore = {
  get(): string | null {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Storage unavailable (private mode / blocked): the session lives in memory until the tab closes.
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // nothing stored
    }
  },
};

const PLAN_KEY = "tap.plan";

/** The package a visitor chose on the pricing page, carried through signup (the ?plan= link) into the console
 *  so Add credit can pre-select it after activation. */
export const planStore = {
  get(): string | null {
    try {
      return sessionStorage.getItem(PLAN_KEY);
    } catch {
      return null;
    }
  },
  set(id: string): void {
    try {
      sessionStorage.setItem(PLAN_KEY, id);
    } catch {
      // Private mode: the hint is a nicety, not required.
    }
  },
  clear(): void {
    try {
      sessionStorage.removeItem(PLAN_KEY);
    } catch {
      // nothing stored
    }
  },
};

/** Sign out by a full reload, so no tenant data survives in memory. */
export function signOut(): void {
  tokenStore.clear();
  window.location.assign("/login");
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; error?: { message?: string } };
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) {
      return body.detail
        .map((d: { loc?: unknown[]; msg?: string }) => `${String(d.loc?.at(-1) ?? "")}: ${d.msg ?? ""}`)
        .join("; ");
    }
    if (body.error?.message) return body.error.message;
  } catch {
    // not JSON
  }
  return `Request failed (HTTP ${response.status})`;
}

export function authHeaders(json = false): HeadersInit {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

/** Raw request: returns the Response after handling auth and HTTP errors. */
export async function request(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(`/v1${path}`, {
    method,
    headers: authHeaders(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (response.status === 401 && path !== "/auth/login") {
    signOut();
    throw new ApiError(401, "Your session has ended. Sign in again.");
  }
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
  return response;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await request(method, path, body);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** POST files as multipart/form-data (the browser sets the boundary, so no Content-Type header here). */
export async function uploadFiles<T>(path: string, files: File[], field = "files"): Promise<T> {
  const form = new FormData();
  for (const file of files) form.append(field, file);
  const response = await fetch(`/v1${path}`, { method: "POST", headers: authHeaders(false), body: form });
  if (response.status === 401) {
    signOut();
    throw new ApiError(401, "Your session has ended. Sign in again.");
  }
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
  return (await response.json()) as T;
}

/** Download a file from the control plane with the bearer token (a plain <a href> cannot send it), then
 * save it under `filename`. `path` is relative to /v1, e.g. "/billing/orders/123/proforma.pdf". */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const response = await request("GET", path);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
