import { NextResponse, type NextRequest } from "next/server";
import {
  isMultilingualPhaseTwoEnabled,
  isPhaseTwoLocalizablePath,
  stripReadingLocalePrefix
} from "@/lib/i18n";
import { uiLocaleRedirectTarget } from "@/lib/content-locales";
import { getSiteBaseUrl } from "@/lib/site-url";

const PRIVATE_ANALYTICS_USERNAME = "uapt";
const MIN_PASSWORD_LENGTH = 32;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
// Unauthenticated callers choose the key (forwarded IP + username), so the
// in-process table is capped: expired entries go first, then the oldest.
const MAX_TRACKED_FAILURE_KEYS = 1024;

interface AuthFailureState {
  attempts: number;
  lastAttemptAt: number;
  lockedUntil?: number;
}

// Insertion order is last-attempt order (entries are re-inserted on update).
const authFailures = new Map<string, AuthFailureState>();

export function proxy(request: NextRequest) {
  const localizedPath = stripReadingLocalePrefix(request.nextUrl.pathname);

  if (localizedPath.hadLocalePrefix) {
    // UI-only locales are browser preferences, not URLs (lib/content-locales.ts): one
    // cacheable 301 per old URL, the preference in the fragment (no cache-key variant).
    // School pages are left to the page, which may be a native-language content page.
    const target = uiLocaleRedirectTarget(request.nextUrl.pathname, request.nextUrl.search);
    if (target) {
      // The site's public origin (NEXT_PUBLIC_SITE_URL, baked into the program build): behind
      // nginx the request URL's origin is the loopback slot, and Next needs an absolute Location.
      const response = NextResponse.redirect(new URL(target, getSiteBaseUrl()), 301);
      response.headers.set("Cache-Control", "public, max-age=86400, s-maxage=31536000");
      return response;
    }
    if (
      !isMultilingualPhaseTwoEnabled() &&
      isPhaseTwoLocalizablePath(localizedPath.pathname)
    ) {
      return new NextResponse("Not Found", {
        headers: { "Cache-Control": "no-store" },
        status: 404
      });
    }

    return NextResponse.next();
  }

  const token = privateAnalyticsPassword();

  if (!token) {
    // Without a configured password (or with one under 32 characters) the dashboard stays
    // open only in local development; in production it fails closed.
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Not Found", {
      headers: { "Cache-Control": "no-store" },
      status: 404
    });
  }

  const auth = request.headers.get("authorization");
  const credentials = parseBasicAuth(auth);
  const failureKey = getFailureKey(request, credentials?.username);
  const lockedUntil = getLockedUntil(failureKey);

  if (lockedUntil) {
    return lockedResponse(lockedUntil);
  }

  if (
    !credentials ||
    credentials.username !== PRIVATE_ANALYTICS_USERNAME ||
    !constantTimeEqual(credentials.password, token)
  ) {
    recordFailedAttempt(failureKey);
    return unauthorizedResponse();
  }

  authFailures.delete(failureKey);
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/:locale(en|zh|zh-Hant|fr|pl|es|nl|ms|ja|ko|pt|ar|ru|de|it|cs|tr|fi|sv|da|nb|hu|lt|id|vi|th|fa|he|hi|ur|bn|uk|el)/:path*",
    "/internal/analytics/:path*",
    "/api/internal/analytics/dashboard/:path*"
  ]
};

function parseBasicAuth(
  header: string | null
): { password: string; username: string } | null {
  if (!header || !header.startsWith("Basic ")) return null;

  try {
    const encoded = header.slice("Basic ".length).trim();
    const decoded = atob(encoded);
    const separatorIndex = decoded.indexOf(":");

    if (separatorIndex <= 0) return null;

    return {
      password: decoded.slice(separatorIndex + 1),
      username: decoded.slice(0, separatorIndex)
    };
  } catch {
    return null;
  }
}

function unauthorizedResponse() {
  return new NextResponse("Unauthorized", {
    headers: {
      "Cache-Control": "no-store",
      "WWW-Authenticate": 'Basic realm="Private analytics", charset="UTF-8"'
    },
    status: 401
  });
}

function lockedResponse(lockedUntil: number) {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((lockedUntil - Date.now()) / 1000)
  );

  return new NextResponse("Too many failed login attempts", {
    headers: {
      "Cache-Control": "no-store",
      "Retry-After": String(retryAfterSeconds)
    },
    status: 429
  });
}

// The dashboard has its own password, never INGESTION_TOKEN. One shorter than
// MIN_PASSWORD_LENGTH counts as unset (the same floor as the content refresh token),
// so production fails closed instead of accepting a weak or empty password.
function privateAnalyticsPassword(): string {
  const password = process.env.INTERNAL_ANALYTICS_PASSWORD?.trim() ?? "";
  return password.length >= MIN_PASSWORD_LENGTH ? password : "";
}

// Compares every character so the response time does not reveal how much of the
// password matched. (No node:crypto here: the proxy may run outside the Node runtime.)
function constantTimeEqual(supplied: string, expected: string): boolean {
  const a = new TextEncoder().encode(supplied);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

// nginx sets X-Real-IP from $remote_addr (after set_real_ip_from), so callers cannot choose
// it. The first X-Forwarded-For entry is whatever the client sent and is never trusted; the
// last entry, appended by the nearest proxy, is the fallback when X-Real-IP is absent.
function getFailureKey(request: NextRequest, username: string | undefined) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientIp =
    request.headers.get("x-real-ip")?.trim() ||
    forwardedFor?.split(",").at(-1)?.trim() ||
    "unknown";

  return `${clientIp}:${username || "unknown"}`;
}

function getLockedUntil(key: string) {
  const now = Date.now();
  const state = authFailures.get(key);

  if (!state) return null;

  if (state.lockedUntil && state.lockedUntil > now) {
    return state.lockedUntil;
  }

  if (now - state.lastAttemptAt > LOCKOUT_MS) {
    authFailures.delete(key);
  }

  return null;
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const current = authFailures.get(key);
  const attempts =
    current && now - current.lastAttemptAt <= LOCKOUT_MS
      ? current.attempts + 1
      : 1;

  authFailures.delete(key);
  authFailures.set(key, {
    attempts,
    lastAttemptAt: now,
    lockedUntil: attempts >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : undefined
  });
  pruneAuthFailures(now);
}

function pruneAuthFailures(now: number) {
  for (const [key, state] of authFailures) {
    const expired = now - state.lastAttemptAt > LOCKOUT_MS;
    if (!expired && authFailures.size <= MAX_TRACKED_FAILURE_KEYS) break;
    authFailures.delete(key);
  }
}
