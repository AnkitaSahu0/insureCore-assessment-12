export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1"
    ? "/api/v1"
    : "http://localhost:4000/api/v1");

const STORAGE_ACCESS = "insurecore_access_token";
const STORAGE_REFRESH = "insurecore_refresh_token";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredTokens() {
  if (typeof window === "undefined") return { accessToken: null, refreshToken: null };
  return {
    accessToken: window.localStorage.getItem(STORAGE_ACCESS),
    refreshToken: window.localStorage.getItem(STORAGE_REFRESH),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_ACCESS, accessToken);
  window.localStorage.setItem(STORAGE_REFRESH, refreshToken);
}

export function clearStoredTokens() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_ACCESS);
  window.localStorage.removeItem(STORAGE_REFRESH);
}

let refreshInFlight: Promise<string | null> | null = null;

async function attemptRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const { refreshToken } = getStoredTokens();
    if (!refreshToken) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        clearStoredTokens();
        return null;
      }
      const json = (await res.json()) as { accessToken: string; refreshToken: string };
      setStoredTokens(json.accessToken, json.refreshToken);
      return json.accessToken;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, body, ...rest } = options;
  const { accessToken } = getStoredTokens();

  const buildHeaders = (token: string | null) => {
    const h = new Headers(headers);
    if (!(body instanceof FormData) && !h.has("content-type")) {
      h.set("content-type", "application/json");
    }
    if (!skipAuth && token) {
      h.set("authorization", `Bearer ${token}`);
    }
    return h;
  };

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    body,
    headers: buildHeaders(accessToken),
  });

  if (res.status === 401 && !skipAuth) {
    const newAccess = await attemptRefresh();
    if (newAccess) {
      res = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        body,
        headers: buildHeaders(newAccess),
      });
    }
  }

  const text = await res.text();
  const parsed = text ? JSON.parse(text) : {};

  if (!res.ok) {
    const errObj = parsed?.error || {};
    throw new ApiError(
      res.status,
      errObj.code || "API_ERROR",
      errObj.message || `Request failed with status ${res.status}`,
      errObj.details
    );
  }

  return parsed as T;
}

export function formatCurrency(val: string | number | null | undefined): string {
  const num = Number(val ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(val: string | null | undefined): string {
  if (!val) return "—";
  return String(val).slice(0, 10);
}
