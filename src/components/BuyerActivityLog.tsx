"use client";

import { ChevronDown, ChevronUp, Download, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { withBase } from "@/lib/base-path";
import type { BuyerActivityLog, LogEntry, LogListing, LogPhoto } from "@/lib/buyer-activity-log";
import { money } from "@/lib/format";

const PAGE = 30;

function duration(ms: number) {
  if (ms <= 0) return "0 s";
  if (ms < 1000) return "under 1 s";
  if (ms < 90_000) return `${Math.round(ms / 1000)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });

type VisitEntry = Extract<LogEntry, { kind: "visit" }>;

const stamp = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Plain-text copy of the whole record, written out in full so it can be read, searched or pasted anywhere. */
function toText(log: BuyerActivityLog) {
  const lines: string[] = [
    `SIGMAIQ FINGERPRINT: ${log.buyer}`,
    `Exported ${new Date().toLocaleString()}`,
    `${plural(log.totals.events, "logged event")} · ${plural(log.totals.visits, "visit")} to ${plural(log.totals.homes, "home")} · ${plural(log.totals.photos, "photo")} enlarged · ${plural(log.totals.searches, "search", "searches")}`,
    `${duration(log.totals.activeMs)} active on listing pages · ${duration(log.totals.photoMs)} with photos enlarged`,
    "Newest first. Times are in the exporting computer's time zone.",
  ];
  let lastDay = "";
  for (const entry of log.entries) {
    const day = dayLabel(entry.at);
    if (day !== lastDay) {
      lines.push("", `=== ${day.toUpperCase()} ===`);
      lastDay = day;
    }
    const listing = "listingId" in entry && entry.listingId ? log.listings[entry.listingId] : undefined;
    if (entry.kind === "search") {
      lines.push("", `[${stamp(entry.at)}] ${entry.text}`);
    } else if (entry.kind === "action") {
      lines.push("", `[${stamp(entry.at)}] ${entry.text}`);
      if (entry.detail) lines.push(`    ${entry.detail}`);
    } else {
      const place = listing ? [listing.address, listing.city].filter(Boolean).join(", ") : "Unknown listing";
      lines.push(
        "",
        `[${stamp(entry.at)}] Opened ${place}${listing?.price ? ` · ${money(listing.price)}` : ""}`,
        `    Visit ${entry.visitNumber} of ${entry.visitCount}${entry.entry && entry.entry !== "unspecified" ? ` · came from ${entry.entry.replace(/_/g, " ")}` : ""}`
          + ` · viewed ${entry.activeMs > 0 ? duration(entry.activeMs) : "briefly"}${entry.photos.length ? ` · photos ${duration(entry.photoMs)}` : ""}`,
      );
      if (entry.sections.length) lines.push(`    Sections reviewed: ${entry.sections.join(", ")}`);
      if (listing?.facts) lines.push(`    Listing facts: ${listing.facts}`);
      if (entry.photos.length) {
        lines.push("    Photos enlarged:");
        for (const photo of entry.photos) {
          lines.push(`      - ${photo.area}${photo.position ? ` (photo ${photo.position})` : ""}: viewed ${duration(photo.ms)}, opened ${plural(photo.opens, "time")}`);
          lines.push(`        Shows: ${photo.description || "no description stored yet"}`);
          if (photo.visible.length) lines.push(`        Features visible: ${photo.visible.join(", ")}`);
        }
      }
      if (listing?.description) lines.push(`    Listing description: ${listing.description}`);
      if (listing?.features.length) lines.push(`    Listing features: ${listing.features.join(", ")}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

/** Collapsible, full-detail record of everything the selected buyer did, shown under the report. */
export function BuyerActivityLogPanel({ buyerId, buyerName, onOpenChange }: { buyerId: string; buyerName: string; onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState<BuyerActivityLog>();
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    setLog(undefined);
    setFailed(false);
    setShown(PAGE);
  }, [buyerId]);

  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(withBase(`/api/buyer-activity?user_id=${encodeURIComponent(buyerId)}`), { credentials: "include" });
    if (!response.ok) throw new Error("failed");
    return (await response.json()) as BuyerActivityLog;
  }, [buyerId]);

  useEffect(() => {
    if (!open || log) return;
    let cancelled = false;
    load()
      .then((data) => { if (!cancelled) setLog(data); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [open, log, load]);

  function toggle() {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  }

  async function exportText() {
    setExporting(true);
    try {
      const data = log ?? await load();
      if (!log) setLog(data);
      const url = URL.createObjectURL(new Blob([toText(data)], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      const name = buyerName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "buyer";
      link.href = url;
      link.download = `sigmaiq-fingerprint-${name}.txt`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setFailed(true);
    } finally {
      setExporting(false);
    }
  }

  const entries = log?.entries ?? [];
  let lastDay = "";

  return (
    <section aria-label={`${buyerName}’s Fingerprint`} className={`flex shrink-0 flex-col border-t border-slate-300 bg-white ${open ? "min-h-0 lg:h-[46%]" : ""}`}>
      <div className="flex shrink-0 items-stretch bg-slate-700 text-white">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="buyer-activity-log"
            onClick={toggle}
            className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white sm:px-6"
          >
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
              <span className="text-sm font-semibold">{buyerName}’s Fingerprint</span>
              <span className="text-xs text-white/90">
                {log
                  ? `${plural(log.totals.visits, "visit")} to ${plural(log.totals.homes, "home")} · ${plural(log.totals.photos, "photo")} enlarged · ${plural(log.totals.searches, "search", "searches")}`
                  : `Everything ${buyerName} did, with every photo and how long they looked`}
              </span>
            </span>
            {open ? <ChevronDown aria-hidden className="size-4 shrink-0" /> : <ChevronUp aria-hidden className="size-4 shrink-0" />}
          </button>
        </h3>
        <button
          type="button"
          onClick={() => void exportText()}
          disabled={exporting}
          title="Download the full fingerprint as a .txt file"
          className="flex shrink-0 items-center gap-1.5 border-l border-white/20 px-3 text-xs font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white disabled:opacity-60 sm:px-4"
        >
          <Download aria-hidden className="size-3.5" />
          {exporting ? "Preparing…" : "Export .txt"}
        </button>
      </div>

      {open && (
        <div id="buyer-activity-log" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 px-4 py-3 sm:px-6" tabIndex={0} role="region" aria-label={`${buyerName}'s full activity`}>
          {failed ? (
            <p className="text-sm text-slate-600" role="status">The activity record could not be loaded. Close and reopen the section to retry.</p>
          ) : !log ? (
            <p className="text-sm text-slate-600" role="status">Loading activity…</p>
          ) : !entries.length ? (
            <p className="text-sm text-slate-600">No activity recorded yet.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-slate-600">
                {plural(log.totals.events, "logged event")} · {duration(log.totals.activeMs)} active on listing pages · {duration(log.totals.photoMs)} with photos enlarged. Newest first.
              </p>
              <ol className="space-y-2">
                {entries.slice(0, shown).map((entry, index) => {
                  const day = dayLabel(entry.at);
                  const heading = day !== lastDay;
                  lastDay = day;
                  return (
                    <li key={`${entry.at}-${index}`}>
                      {heading && <h4 className="mt-3 mb-2 border-b border-slate-300 pb-1 text-xs font-semibold tracking-wide text-slate-700 uppercase first:mt-0">{day}</h4>}
                      {entry.kind === "visit" ? (
                        <Visit entry={entry} listing={log.listings[entry.listingId]} />
                      ) : entry.kind === "search" ? (
                        <div className="flex gap-2 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
                          <Search aria-hidden className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
                          <div>
                            <p><time dateTime={entry.at} className="text-xs text-slate-500">{clock(entry.at)}</time> · {entry.text}</p>
                          </div>
                        </div>
                      ) : (
                        <div className="border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
                          <p><time dateTime={entry.at} className="text-xs text-slate-500">{clock(entry.at)}</time> · {entry.text}</p>
                          {entry.detail && <p className="mt-0.5 text-xs text-slate-600">{entry.detail}</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {entries.length > shown && (
                <button type="button" onClick={() => setShown((count) => count + PAGE)} className="mt-3 border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-600">
                  Show {Math.min(PAGE, entries.length - shown)} more ({entries.length - shown} remaining)
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Visit({ entry, listing }: { entry: VisitEntry; listing?: LogListing }) {
  const place = listing ? [listing.address, listing.city].filter(Boolean).join(", ") : "Unknown listing";
  return (
    <article className="border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p>
          <time dateTime={entry.at} className="text-xs text-slate-500">{clock(entry.at)}</time>
          {" · "}Opened <strong className="font-semibold">{place}</strong>
          {listing?.price ? <span className="text-slate-600"> · {money(listing.price)}</span> : null}
        </p>
        <p className="text-xs font-semibold text-teal-800">
          Viewed {entry.activeMs > 0 ? duration(entry.activeMs) : "briefly"}
          {entry.photos.length ? ` · photos ${duration(entry.photoMs)}` : ""}
        </p>
      </header>
      <p className="mt-0.5 text-xs text-slate-600">
        Visit {entry.visitNumber} of {entry.visitCount}
        {entry.entry && entry.entry !== "unspecified" ? ` · came from ${entry.entry.replace(/_/g, " ")}` : ""}
        {entry.sections.length ? ` · reviewed ${entry.sections.join(", ")}` : ""}
      </p>
      {listing?.facts && <p className="mt-1 text-xs text-slate-700">{listing.facts}</p>}

      {entry.photos.length > 0 && (
        <ul className="mt-2 space-y-2 border-t border-slate-100 pt-2">
          {entry.photos.map((photo) => <Photo key={photo.id} photo={photo} />)}
        </ul>
      )}

      {listing && (listing.description || listing.features.length > 0) && (
        <details className="mt-2">
          <summary className="w-fit cursor-pointer text-xs font-semibold text-teal-800">Listing description and features</summary>
          {listing.description && <p className="mt-1 text-xs leading-relaxed text-slate-700">{listing.description}</p>}
          {listing.features.length > 0 && <p className="mt-1 text-xs text-slate-600"><span className="font-semibold">Features:</span> {listing.features.join(", ")}</p>}
        </details>
      )}
    </article>
  );
}

function Photo({ photo }: { photo: LogPhoto }) {
  return (
    <li className="flex gap-3">
      {photo.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt="" loading="lazy" className="h-14 w-20 shrink-0 bg-slate-200 object-cover" />
      ) : (
        <span aria-hidden className="h-14 w-20 shrink-0 bg-slate-200" />
      )}
      <div className="min-w-0 text-xs text-slate-700">
        <p className="font-semibold text-slate-800">
          {photo.area}{photo.position ? ` (photo ${photo.position})` : ""}
          <span className="font-normal text-slate-600"> · viewed {duration(photo.ms)} · opened {plural(photo.opens, "time")}</span>
        </p>
        <p className="mt-0.5 leading-relaxed">
          {photo.description || <span className="text-slate-500">No description stored for this photo yet.</span>}
        </p>
        {photo.visible.length > 0 && <p className="mt-0.5 text-slate-600"><span className="font-semibold">Features visible:</span> {photo.visible.join(", ")}</p>}
      </div>
    </li>
  );
}
