"use client";
import { withBase } from "@/lib/base-path";

import { useEffect, useState } from "react";

const KEY = "sigmaiq_user";
export const DEFAULT_BUYER_ID = "ankit";

let defaultBuyerPromise: Promise<void> | null = null;

/** New sessions start as Ankit. An existing choice in this browser is kept. */
export function ensureDefaultBuyer(): Promise<void> {
  if (getStoredUserId()) return Promise.resolve();
  defaultBuyerPromise ??= setStoredUserId(DEFAULT_BUYER_ID)
    .catch((err) => {
      console.warn("[SigmaIQ] could not start the default buyer session", err);
    })
    .finally(() => {
      defaultBuyerPromise = null;
    });
  return defaultBuyerPromise;
}

export function getStoredUserId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(KEY);
}

export async function setStoredUserId(id: string) {
  window.dispatchEvent(new Event("sigmaiq-user-changing"));
  const res = await fetch(withBase("/api/session"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ userId: id }),
  }).catch((error: unknown) => {
    window.dispatchEvent(new Event("sigmaiq-user-change-failed"));
    throw error;
  });
  if (!res.ok) {
    window.dispatchEvent(new Event("sigmaiq-user-change-failed"));
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Failed to start buyer session");
  }
  localStorage.setItem(KEY, id);
  window.dispatchEvent(new Event("sigmaiq-user"));
}

export async function clearStoredUserId() {
  window.dispatchEvent(new Event("sigmaiq-user-changing"));
  await fetch(withBase("/api/session"), { method: "DELETE", credentials: "include" }).catch(
    () => undefined,
  );
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("sigmaiq-user"));
}

export function useSessionUser() {
  const [userId, setUserId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setUserId(getStoredUserId());
      setReady(true);
    };
    const local = getStoredUserId();
    if (!local) {
      void ensureDefaultBuyer().then(sync);
    } else {
      sync();
    }
    // Rehydrate signed cookie if localStorage has a persona but cookie may be missing.
    if (local) {
      fetch(withBase("/api/session"), { credentials: "include" })
        .then((r) => r.json())
        .then((d) => {
          if (!d.user && local) {
            return setStoredUserId(local);
          }
          if (d.user?.id && d.user.id !== local) {
            localStorage.setItem(KEY, d.user.id);
            window.dispatchEvent(new Event("sigmaiq-user"));
          }
        })
        .catch(() => undefined);
    }
    window.addEventListener("sigmaiq-user", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("sigmaiq-user", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return {
    userId,
    ready,
    setUserId: (id: string) => setStoredUserId(id),
  };
}

export async function logActivity(body: {
  userId: string;
  listingId?: string | null;
  eventType: string;
  payload?: Record<string, unknown>;
  dwellMs?: number | null;
  eventKey?: string;
}): Promise<boolean> {
  const payload = JSON.stringify({
    expectedBuyer: body.userId,
    eventKey: body.eventKey ?? crypto.randomUUID(),
    listingId: body.listingId,
    eventType: body.eventType,
    payload: body.payload,
    dwellMs: body.dwellMs,
  });

  const post = () =>
    fetch(withBase("/api/activity"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      // Survive page navigations / unmount (listing_dwell) so events aren't dropped.
      keepalive: true,
      body: payload,
    });

  try {
    let res = await post();
    // One short retry on transient rate limit — do not silently drop.
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 350));
      if (getStoredUserId() !== body.userId) return false;
      res = await post();
    }
    if (!res.ok) {
      console.warn(
        `[SigmaIQ] activity not logged (${body.eventType}): HTTP ${res.status}`,
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[SigmaIQ] activity not logged (${body.eventType})`, err);
    return false;
  }
}
