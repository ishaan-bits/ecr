/**
 * Centralised typed API client (session-cookie edition).
 *
 * All HTTP communication with the Django backend goes through this module so
 * that the base URL, CSRF handling and error handling stay in one place.
 *
 * Authentication is a server-side session: the browser stores an HttpOnly
 * session cookie and a readable CSRF cookie. No token is ever kept in
 * localStorage. Unsafe methods carry the CSRF token in the `X-CSRFToken`
 * header, which Django accepts alongside the cookie.
 */

/** Same-origin by default; `/api/*` is proxied to Django by next.config.ts. */
export const API_BASE_URL =
  "/api/v1";

export class ApiError extends Error {
  status: number;
  detail: string;
  fields: Record<string, unknown>;

  constructor(status: number, detail: string, fields: Record<string, unknown> = {}) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.fields = fields;
  }
}

/** Raised (as an event) whenever the server reports the session is gone. */
export const SESSION_EXPIRED_EVENT = "ecr:session-expired";

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  query?: Record<string, string | number | boolean | null | undefined>;
  headers?: Record<string, string>;
  /** Skip the CSRF pre-flight (used by the CSRF bootstrap call itself). */
  skipCsrf?: boolean;
}

const UNSAFE_METHODS: ReadonlySet<Method> = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

let csrfBootstrap: Promise<string | null> | null = null;

/** Ensure a CSRF token is available; returns the token or null. */
async function ensureCsrfToken(): Promise<string | null> {
  const existing = readCookie("csrftoken");
  if (existing) return existing;
  if (!csrfBootstrap) {
    csrfBootstrap = fetch(`${API_BASE_URL}/auth/csrf`, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = (await response.json()) as { csrfToken?: string };
        return data.csrfToken ?? readCookie("csrftoken");
      })
      .catch(() => null)
      .finally(() => {
        csrfBootstrap = null;
      });
  }
  return csrfBootstrap;
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = `${API_BASE_URL}${path.replace(/\/$/, "")}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.append(key, String(value));
  }
  const qs = params.toString();
  if (!qs) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${qs}`;
}

function notifySessionExpired() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

async function parseError(response: Response): Promise<ApiError> {
  let detail = `Request failed (${response.status})`;
  let fields: Record<string, unknown> = {};
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") detail = data.detail;
    else if (typeof data?.message === "string") detail = data.message;
    else if (Array.isArray(data?.detail)) detail = data.detail.join(" ");
    else if (data?.detail && typeof data.detail === "object") {
      const messages = (obj: Record<string, unknown>): string => Object.entries(obj).map(([key, value]) =>
        `${key.replaceAll("_", " ")}: ${value && typeof value === "object" && !Array.isArray(value) ? messages(value as Record<string, unknown>) : String(value)}`
      ).join(" ");
      detail = messages(data.detail);
    }
    if (data && typeof data === "object" && "fields" in data && data.fields) {
      fields = data.fields as Record<string, unknown>;
    } else if (data && typeof data === "object") {
      fields = data as Record<string, unknown>;
    }
  } catch {
    /* response was not JSON */
  }
  return new ApiError(response.status, detail, fields);
}

async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (UNSAFE_METHODS.has(method) && !options.skipCsrf) {
    const token = await ensureCsrfToken();
    if (token) headers["X-CSRFToken"] = token;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "Could not reach the application server. Check that the backend is running.",
    );
  }

  if (response.status === 401) notifySessionExpired();
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>("GET", path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("POST", path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PATCH", path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>("PUT", path, { ...options, body }),
  delete: <T>(path: string, options?: RequestOptions) => request<T>("DELETE", path, options),
  /**
   * Multipart upload (Excel import). The browser sets the multipart boundary,
   * so no Content-Type header is added here — only the CSRF header.
   */
  async upload<T>(path: string, form: FormData, options?: { signal?: AbortSignal }): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const token = await ensureCsrfToken();
    if (token) headers["X-CSRFToken"] = token;
    let response: Response;
    try {
      response = await fetch(buildUrl(path), {
        method: "POST",
        headers,
        body: form,
        credentials: "include",
        cache: "no-store",
        signal: options?.signal,
      });
    } catch {
      throw new ApiError(
        0,
        "Could not reach the application server. Check that the backend is running.",
      );
    }
    if (response.status === 401) notifySessionExpired();
    if (!response.ok) throw await parseError(response);
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  },
  /** Download a file (Excel export) and hand it to the browser. */
  async download(path: string, filename: string, query?: RequestOptions["query"]) {
    const headers: Record<string, string> = {};
    const response = await fetch(buildUrl(path, query), {
      headers,
      credentials: "include",
      cache: "no-store",
    });
    if (response.status === 401) notifySessionExpired();
    if (!response.ok) throw await parseError(response);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
};
