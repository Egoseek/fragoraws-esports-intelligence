import type { components } from "./api-types";
import { PUBLIC_DEMO } from "./demo";

/** Response models generated from the FastAPI OpenAPI schema (npm run gen:api). */
export type S = components["schemas"];

// 127.0.0.1 rather than localhost: on Windows "localhost" tries IPv6 ::1 first and
// uvicorn listens on IPv4 only, which costs ~2 s per new connection.
// The public demo has the website and the API at one address, see vercel.json.
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? (PUBLIC_DEMO ? "/api/v1" : "http://127.0.0.1:8000/api/v1")).replace(/\/$/, "");

/** Nothing came back. On a PC, the API is usually just not started. */
export const NO_ANSWER = PUBLIC_DEMO ? "The demo does not answer. Check your internet connection, or try again in a moment." : `Cannot reach the API at ${API_BASE}. Is the backend running?`;

export type Params = Record<string, string | number | boolean | null | undefined>;

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The data service or its database does not answer. Every other error is an answer. */
export const isUnreachable = (error: unknown): boolean => error instanceof ApiError && (error.status === 0 || error.code === "database_unavailable");

export function qs(params?: Params): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Every error of our API has a code in its JSON. An error page of a network or a hosting service has none. */
const FOREIGN = "not_from_the_api";

/** Our API refuses it. An error 403 can also come from a network in between, which knows nothing about the request. */
export const isRefused = (error: unknown): error is ApiError => error instanceof ApiError && error.status === 403 && error.code !== FOREIGN;

/** Sends a request, and throws an ApiError when nothing comes back or when the answer is an error. */
export async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, init);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "network", NO_ANSWER);
  }
  if (res.ok) return res;
  let code = FOREIGN;
  let message = `The server answered with an error (${res.status}). Try again in a moment.`;
  try {
    const j = await res.json();
    if (typeof j.error === "string") code = j.error;
    message = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? j.detail.map((d: { msg: string }) => d.msg.replace(/^Value error, /, "")).join("; ") : message;
  } catch {
    // It is no JSON, so it says nothing that a reader could use.
  }
  throw new ApiError(res.status, code, message);
}

async function request<T>(method: "GET" | "POST" | "DELETE", path: string, { body, headers, signal }: { body?: unknown; headers?: Record<string, string>; signal?: AbortSignal } = {}): Promise<T> {
  const res = await send(path, {
    method,
    signal,
    headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  get: <T>(path: string, params?: Params, signal?: AbortSignal) => request<T>("GET", path + qs(params), { signal }),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>("POST", path, { body, headers }),
  del: <T>(path: string) => request<T>("DELETE", path),
};
