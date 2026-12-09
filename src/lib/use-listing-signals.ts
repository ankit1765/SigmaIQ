"use client";

import { useCallback, useEffect, useRef } from "react";
import { logActivity } from "./session";

const IDLE_MS = 60_000;
type Visit = { key: string; visit_id: string; session_id: string; entry_source: string };
type Photo = { id: string; index: number };

function newVisit(key: string): Visit {
  const now = Date.now();
  const previous = JSON.parse(sessionStorage.getItem("sigmaiq-signal-session") || "null") as
    (Visit & { at: number }) | null;
  const recent = previous && now - previous.at < 30 * 60_000;
  const sameBuyer = recent && previous.key.split(":")[0] === key.split(":")[0];
  const reload = !performance.getEntriesByName("sigmaiq-first-visit").length &&
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
  performance.mark("sigmaiq-first-visit");
  const source = new URLSearchParams(location.search).get("from");
  const visit: Visit = reload && sameBuyer && previous.key === key ? previous : {
    key,
    visit_id: crypto.randomUUID(),
    session_id: sameBuyer ? previous.session_id : crypto.randomUUID(),
    entry_source: source && ["map", "watched", "home"].includes(source) ? source : "unspecified",
  };
  sessionStorage.setItem("sigmaiq-signal-session", JSON.stringify({ ...visit, at: now }));
  return visit;
}

export function useListingSignals(
  userId: string | null,
  listingId: string | undefined,
  snapshotId: string | undefined,
  photo: Photo | undefined,
) {
  const visitRef = useRef<Visit | null>(null);
  const recordRef = useRef<(type: string, payload: Record<string, unknown>) => void>(() => {});
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const photoRef = useRef<(p: Photo | undefined) => void>(() => {});

  useEffect(() => {
    if (!userId || !listingId || !snapshotId) return;
    const key = `${userId}:${listingId}`;
    const visit = visitRef.current?.key === key ? visitRef.current : newVisit(key);
    visitRef.current = visit;
    const { visit_id, session_id, entry_source } = visit;
    const common = { visit_id, session_id, entry_source, snapshot_id: snapshotId };
    const pending = new Set<Promise<boolean>>();
    let last = performance.now();
    let activeUntil = last + IDLE_MS;
    let visible = document.visibilityState === "visible";
    let switching = false;
    let current: Photo | undefined;
    let listingMs = 0;
    let photoMs = 0;
    const send = (type: string, payload: Record<string, unknown> = {}, dwellMs?: number, eventKey?: string) => {
      const p = logActivity({ userId, listingId, eventType: type, payload: { ...common, ...payload }, dwellMs, eventKey });
      pending.add(p);
      void p.finally(() => pending.delete(p));
    };
    const accrue = () => {
      const now = performance.now();
      const ms = visible && !switching ? Math.max(0, Math.min(now, activeUntil) - last) : 0;
      listingMs += ms;
      if (current) photoMs += ms;
      last = now;
    };
    const flushPhoto = () => {
      if (current && photoMs >= 1) {
        send("photo_view", { photo_id: current.id, photo_index: current.index, surface: "enlarged", action: "dwell" }, Math.round(photoMs));
      }
      photoMs = 0;
    };
    const flush = () => {
      accrue();
      flushPhoto();
      if (listingMs >= 1) send("listing_dwell", { measurement: "active_visible" }, Math.round(listingMs));
      if (listingMs >= 1) sessionStorage.setItem("sigmaiq-signal-session", JSON.stringify({ ...visit, at: Date.now() }));
      listingMs = 0;
    };
    const wake = () => {
      accrue();
      activeUntil = last + IDLE_MS;
    };
    const onVisibility = () => {
      flush();
      visible = document.visibilityState === "visible";
      if (visible) wake();
    };
    const stopBuyer = () => { flush(); switching = true; };
    const resumeBuyer = () => { switching = false; wake(); };
    const pausePage = () => { flush(); visible = false; };
    send("listing_view", {}, undefined, visit_id);
    recordRef.current = (type, payload) => { if (!switching) send(type, payload); };
    flushRef.current = async () => { flush(); await Promise.all(pending); };
    photoRef.current = (next) => {
      if (current?.id === next?.id && current?.index === next?.index) return;
      accrue();
      flushPhoto();
      current = next;
      if (next && !switching) send("photo_view", { photo_id: next.id, photo_index: next.index, surface: "enlarged", action: "open" });
    };
    const inputs = ["pointerdown", "mousemove", "keydown", "scroll"] as const;
    for (const input of inputs) window.addEventListener(input, wake, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", pausePage);
    window.addEventListener("pageshow", onVisibility);
    window.addEventListener("sigmaiq-user-changing", stopBuyer);
    window.addEventListener("sigmaiq-user-change-failed", resumeBuyer);
    const timer = window.setInterval(flush, 15_000);
    return () => {
      flush();
      window.clearInterval(timer);
      for (const input of inputs) window.removeEventListener(input, wake);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", pausePage);
      window.removeEventListener("pageshow", onVisibility);
      window.removeEventListener("sigmaiq-user-changing", stopBuyer);
      window.removeEventListener("sigmaiq-user-change-failed", resumeBuyer);
      recordRef.current = () => {};
      flushRef.current = async () => {};
      photoRef.current = () => {};
    };
  }, [userId, listingId, snapshotId]);

  const photoId = photo?.id;
  const photoIndex = photo?.index;
  useEffect(() => {
    photoRef.current(photoId && photoIndex != null ? { id: photoId, index: photoIndex } : undefined);
  }, [photoId, photoIndex, userId, listingId, snapshotId]);

  return {
    record: useCallback((type: string, payload: Record<string, unknown> = {}) => recordRef.current(type, payload), []),
    flush: useCallback(() => flushRef.current(), []),
  };
}
