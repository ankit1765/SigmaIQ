"use client";
import { withBase } from "@/lib/base-path";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, SquareDashed } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { MapListing } from "@/components/MapView";
import { logActivity, useSessionUser } from "@/lib/session";

const MapView = dynamic(
  () => import("@/components/MapView").then((m) => m.MapView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-[#f2efe9] text-sm text-[#555]">
        Loading map…
      </div>
    ),
  },
);

const PRICE_STEPS = [
  0, 300_000, 400_000, 500_000, 600_000, 700_000, 800_000, 900_000, 950_000, 1_000_000,
  1_200_000, 1_400_000, 1_600_000, 1_800_000, 2_000_000, 2_500_000, 3_000_000, 4_000_000,
  5_000_000,
];

function shortPrice(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  return `${Math.round(value / 1000)}K`;
}

function priceLabel(min: string, max: string): string {
  const lo = Number(min || 0);
  const hi = Number(max || 0);
  return `$ ${lo ? shortPrice(lo) : "0"} - ${hi ? `$ ${shortPrice(hi)}` : "Max"}`;
}

const FIELD =
  "h-[28px] rounded-[3px] border border-[#cfdadd] bg-white px-2 text-[12px] text-[#333] outline-none";
const ACTIVE_FIELD = "border-[#9fd3da] bg-[#e9f6f8]";

function Popover({
  label,
  active,
  width,
  children,
}: {
  label: string;
  active: boolean;
  width: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${FIELD} flex items-center justify-between gap-2 ${active ? ACTIVE_FIELD : ""}`}
        style={{ width }}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 text-[#9aa5a8]" />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-[1200] mt-1 w-[260px] rounded-[4px] border border-[#dfe7ea] bg-white p-3 text-[12px] shadow-lg">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function BrowseInner() {
  const searchParams = useSearchParams();
  const { userId } = useSessionUser();
  const onMapSignal = useCallback((eventType: string, payload: Record<string, unknown>) => {
    if (userId) void logActivity({ userId, eventType, payload });
  }, [userId]);
  const [listings, setListings] = useState<MapListing[]>([]);
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [type, setType] = useState(searchParams.get("type") || "");
  const [minPrice, setMinPrice] = useState(searchParams.get("minPrice") || "");
  const [maxPrice, setMaxPrice] = useState(searchParams.get("maxPrice") || "");
  const [beds, setBeds] = useState(searchParams.get("beds") || "");
  const [baths, setBaths] = useState(searchParams.get("baths") || "");
  const status = "active";
  const searchKey = JSON.stringify([q.trim(), type, minPrice, maxPrice, beds, baths]);
  const [loadedKey, setLoadedKey] = useState<string>();
  const previousSearch = useRef<{ userId: string; query: string; filters: Record<string, string> } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({ status });
    if (q.trim()) params.set("q", q.trim());
    if (type) params.set("type", type);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (beds) params.set("beds", beds);
    if (baths) params.set("baths", baths);
    const controller = new AbortController();
    const t = setTimeout(() => {
      fetch(withBase(`/api/listings?${params}`), { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw new Error("Listing search failed");
          return r.json();
        })
        .then((d) => {
          if (controller.signal.aborted) return;
          setListings(d.listings || []);
          setLoadedKey(searchKey);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [q, type, minPrice, maxPrice, beds, baths, searchKey]);

  useEffect(() => {
    if (!userId || loadedKey !== searchKey) return;
    const t = setTimeout(() => {
      const filters = { status, type, minPrice, maxPrice, beds, baths };
      const previous = previousSearch.current?.userId === userId ? previousSearch.current : null;
      if (previous?.query === q.trim() && JSON.stringify(previous.filters) === JSON.stringify(filters)) return;
      previousSearch.current = { userId, query: q.trim(), filters };
      void logActivity({
        userId,
        eventType: "search",
        payload: {
          query: q.trim(),
          filters,
          previous_filters: previous?.filters,
          result_count: listings.length,
        },
      });
    }, 600);
    return () => clearTimeout(t);
  }, [userId, q, type, minPrice, maxPrice, beds, baths, listings.length, loadedKey, searchKey]);

  const clearAll = () => {
    setQ("");
    setType("");
    setMinPrice("");
    setMaxPrice("");
    setBeds("");
    setBaths("");
  };

  const moreCount = (beds ? 1 : 0) + (baths ? 1 : 0);

  return (
    <AppShell fullScreen search={{ value: q, onChange: setQ }}>
      <div className="flex h-full flex-col">
        <div className="relative z-[1050] shrink-0 border-b border-[#e3eaec] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
          <div className="mx-auto flex max-w-[900px] items-center gap-1.5 overflow-visible px-2 py-[5px]">
            <select
              value="active"
              onChange={() => undefined}
              aria-label="Listing status"
              className={`${FIELD} ${ACTIVE_FIELD} w-[84px]`}
            >
              <option value="active">For Sale</option>
              <option value="lease" disabled>
                For Lease
              </option>
            </select>

            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="Property type"
              className={`${FIELD} w-[124px] ${type ? ACTIVE_FIELD : ""}`}
            >
              <option value="">All property type</option>
              <option value="detached">Detached</option>
              <option value="semi-detached">Semi-Detached</option>
              <option value="townhouse">Townhouse</option>
              <option value="condo">Condo Apt</option>
              <option value="land">Vacant Land</option>
            </select>

            <Popover
              label={priceLabel(minPrice, maxPrice)}
              active={!!(minPrice || maxPrice)}
              width={116}
            >
              <div className="mb-2 font-semibold text-[#333]">Price</div>
              <div className="flex items-center gap-2">
                <select
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  aria-label="Minimum price"
                  className={`${FIELD} flex-1`}
                >
                  <option value="">$ 0</option>
                  {PRICE_STEPS.slice(1).map((p) => (
                    <option key={p} value={p}>
                      $ {shortPrice(p)}
                    </option>
                  ))}
                </select>
                <span className="text-[#999]">-</span>
                <select
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  aria-label="Maximum price"
                  className={`${FIELD} flex-1`}
                >
                  <option value="">Max</option>
                  {PRICE_STEPS.slice(1).map((p) => (
                    <option key={p} value={p}>
                      $ {shortPrice(p)}
                    </option>
                  ))}
                </select>
              </div>
            </Popover>

            <div className="flex h-[28px] cursor-default select-none overflow-hidden rounded-[3px] border border-[#28A3B3] text-[12px]">
              <span className="flex items-center bg-[#28A3B3] px-2.5 font-medium text-white">
                Active
              </span>
              <span className="flex items-center gap-3 bg-[#e9f6f8] px-2 text-[#333]">
                All
                <ChevronDown className="h-3 w-3 text-[#9aa5a8]" />
              </span>
            </div>

            <span className={`${FIELD} flex w-[90px] cursor-default select-none items-center justify-center`}>
              Sold
            </span>
            <span className={`${FIELD} flex w-[96px] cursor-default select-none items-center justify-center`}>
              De-listed
            </span>

            <Popover label={moreCount ? `More (${moreCount})` : "More"} active={moreCount > 0} width={72}>
              <div className="space-y-3">
                <label className="block">
                  <div className="mb-1 font-semibold text-[#333]">Bedrooms</div>
                  <select
                    value={beds}
                    onChange={(e) => setBeds(e.target.value)}
                    className={`${FIELD} w-full`}
                  >
                    <option value="">Any</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}+
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <div className="mb-1 font-semibold text-[#333]">Bathrooms</div>
                  <select
                    value={baths}
                    onChange={(e) => setBaths(e.target.value)}
                    className={`${FIELD} w-full`}
                  >
                    <option value="">Any</option>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {n}+
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </Popover>

            <button
              type="button"
              onClick={clearAll}
              className="h-[28px] whitespace-nowrap rounded-[3px] border border-[#28A3B3] px-2 text-[12px] font-medium text-[#333] hover:bg-[#e9f6f8]"
            >
              Clear all
            </button>

            <span className="flex h-[28px] cursor-default select-none items-center gap-1 whitespace-nowrap px-1 text-[12px] text-[#333]">
              <SquareDashed className="h-3.5 w-3.5 text-[#28A3B3]" strokeWidth={2.5} />
              Watched Areas
              <ChevronDown className="h-3 w-3 text-[#9aa5a8]" />
            </span>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <MapView listings={listings} onSignal={onMapSignal} />
        </div>
      </div>
    </AppShell>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-sm text-[#808080]">Loading search…</div>
      }
    >
      <BrowseInner />
    </Suspense>
  );
}
