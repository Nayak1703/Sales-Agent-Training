/**
 * Shared axios instance for the backend API.
 *
 * Use this everywhere — never `axios` directly — so we have a single
 * place to configure base URL, credentials, timeouts, headers, and
 * cross-cutting interceptors.
 *
 * Behaviour:
 * - `withCredentials: true` forwards the httpOnly auth_token cookie set
 *   by the backend on cross-origin requests.
 * - Response interceptor normalises non-2xx and network failures into
 *   `ApiError`, so call sites only need one catch.
 *
 * Usage:
 *   import { api, ApiError } from "@/lib/api";
 *   const { data } = await api.get<Me>("/api/auth/me");
 *   await api.post("/api/auth/admin/login", { email, password });
 */

import axios, { AxiosError, type AxiosInstance } from "axios";

const baseURL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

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

type BackendErrorBody = {
  code?: string;
  message?: string;
  details?: unknown;
};

export const api: AxiosInstance = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15_000,
});

// Auto-set Content-Type: only use application/json when the body is NOT
// FormData. When sending FormData (file uploads), let the browser set the
// correct multipart/form-data boundary automatically.
api.interceptors.request.use((config) => {
  if (!(config.data instanceof FormData)) {
    config.headers["Content-Type"] = "application/json";
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: AxiosError<BackendErrorBody>) => {
    // Server replied with an error status.
    if (err.response) {
      const body = err.response.data;
      throw new ApiError(
        err.response.status,
        body?.code ?? "UNKNOWN_ERROR",
        body?.message ?? `Request failed (${err.response.status})`,
        body?.details,
      );
    }
    // Distinguish a genuine timeout from "no server reachable" — the messages
    // are very different, and conflating them sends the operator chasing the
    // wrong issue.
    if (err.code === "ECONNABORTED" || /timeout/i.test(err.message ?? "")) {
      throw new ApiError(
        0,
        "TIMEOUT",
        "The server took too long to respond. Try again, or check the backend logs.",
      );
    }
    // Request was made but no response (offline, CORS preflight blocked, etc).
    if (err.request) {
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Could not reach the server. Check your connection.",
      );
    }
    // Setup failure (bad config, etc).
    throw new ApiError(0, "UNKNOWN_ERROR", err.message ?? "Unknown error");
  },
);

export default api;
