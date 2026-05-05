/**
 * Thin fetch wrapper for the backend API.
 *
 * - Always sends `credentials: "include"` so the httpOnly auth_token cookie
 *   set by the backend is forwarded on cross-origin requests.
 * - Throws an `ApiError` on non-2xx responses so callers can `try/catch`
 *   and surface `code` / `message` directly to the UI.
 */

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestInitX = Omit<RequestInit, "body"> & { body?: unknown };

export async function api<T = unknown>(
  path: string,
  init: RequestInitX = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (err) {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection.",
      err,
    );
  }

  // No content
  if (res.status === 204) return undefined as T;

  let payload: unknown = null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    payload = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const p = (payload ?? {}) as Record<string, unknown>;
    throw new ApiError(
      res.status,
      typeof p.code === "string" ? p.code : "UNKNOWN_ERROR",
      typeof p.message === "string" ? p.message : `Request failed (${res.status})`,
      p.details,
    );
  }

  return payload as T;
}
