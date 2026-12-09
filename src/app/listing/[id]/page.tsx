"use client";
import { withBase } from "@/lib/base-path";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PrivacyNotice } from "@/components/PrivacyNotice";
import { money } from "@/lib/format";
import {
  displayPrice,
  isSoldListing,
  photoList,
  statusLabel,
} from "@/lib/listing-view";
import { logActivity, useSessionUser } from "@/lib/session";
import type { Listing } from "@/lib/types";
import type { SignalPhoto } from "@/lib/listing-snapshot";
import { useListingSignals } from "@/lib/use-listing-signals";
import { describeAppearingPhotos, photoIndexes } from "@/lib/request-photo-descriptions";

const TABS = [
  "Overview",
  "Listing History",
  "Estimates",
  "Comparables",
  "Schools",
  "Community",
] as const;

export default function ListingDetailPage() {
  const params = useParams<{ id: string }>();
  const { userId } = useSessionUser();
  const router = useRouter();
  const [listing, setListing] = useState<Listing | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [loadedPhoto, setLoadedPhoto] = useState<string | null>(null);
  const [inventory, setInventory] = useState<{ snapshotId: string; photos: SignalPhoto[] }>();
  const [saved, setSaved] = useState(false);
  const [showAppt, setShowAppt] = useState(false);
  const [apptForm, setApptForm] = useState({
    preferredTimes: "Weekday evening",
    notes: "",
    contactEmail: "",
    contactPhone: "",
    contactName: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [requested, setRequested] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [downPct, setDownPct] = useState(20);
  const [rate, setRate] = useState(4.79);
  const [years, setYears] = useState(25);
  useEffect(() => {
    const controller = new AbortController();
    setLightbox(null);
    setInventory(undefined);
    fetch(withBase(`/api/listings/${params.id}`), { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => {
        if (controller.signal.aborted) return;
        setListing(d.listing);
        setInventory(d.signals);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [params.id]);

  const currentPhoto = lightbox == null ? undefined : inventory?.photos[lightbox];
  const signals = useListingSignals(
    userId,
    listing?.id === params.id ? listing.id : undefined,
    inventory?.snapshotId,
    currentPhoto && currentPhoto.id === loadedPhoto
      ? { id: currentPhoto.id, index: currentPhoto.position } : undefined,
  );

  useEffect(() => {
    if (lightbox == null) return;
    const count = listing?.photos?.length ?? 0;
    const keydown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      if (count > 1 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        setLoadedPhoto(null);
        const delta = e.key === "ArrowLeft" ? -1 : 1;
        setLightbox((i) => i == null ? i : (i + delta + count) % count);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [lightbox, listing?.photos?.length]);

  const payment = useMemo(() => {
    if (!listing) return 0;
    const principal = displayPrice(listing) * (1 - downPct / 100);
    const monthlyRate = rate / 100 / 12;
    const n = years * 12;
    if (monthlyRate === 0) return principal / n;
    return (
      (principal * monthlyRate * Math.pow(1 + monthlyRate, n)) /
      (Math.pow(1 + monthlyRate, n) - 1)
    );
  }, [listing, downPct, rate, years]);

  if (!listing) {
    return (
      <AppShell>
        <div className="p-10 text-center text-sm text-[#808080]">
          Loading listing…
        </div>
      </AppShell>
    );
  }

  const photos = photoList(listing);
  const sold = isSoldListing(listing);
  const price = displayPrice(listing);
  const gridPhotos = photos.slice(1, 5);
  const openPhoto = (index: number) => {
    if (!photos[index] || index === lightbox) return;
    setLoadedPhoto(null);
    setLightbox(index);
  };

  const logMortgage = () => {
    signals.record("mortgage_calc", {
        price,
        down_payment_pct: downPct,
        rate,
        amortization: years,
        estimated_payment: Math.round(payment),
    });
  };

  return (
    <AppShell>
      <div className="border-b border-[#e6ecee] bg-white">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 overflow-x-auto px-4">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                signals.record("listing_section", { section: t });
                document
                  .getElementById(`section-${t.replace(/\s+/g, "-").toLowerCase()}`)
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={`whitespace-nowrap px-1 py-3 text-sm ${
                tab === t ? "hs-tab-active font-semibold" : "text-[#666]"
              }`}
            >
              {t}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2 py-2">
            <button
              className="rounded-md border border-[#d9e3e6] px-3 py-1.5 text-sm text-[#333]"
              onClick={async () => {
                if (!userId) return;
                const res = await fetch(withBase("/api/favourites"), {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  credentials: "include",
                  body: JSON.stringify({ listingId: listing.id, action: "toggle" }),
                });
                const data = await res.json();
                setSaved(!!data.saved);
              }}
            >
              ★ {saved ? "Watching" : "Watch"}
            </button>
            <button
              className="text-sm text-[#28A3B3]"
              onClick={() => router.push("/browse?status=active")}
            >
              ← Back to search
            </button>
          </div>
        </div>
      </div>

      {/* Photo gallery */}
      <div className="mx-auto max-w-[1200px] px-4 pt-4">
        <div className="grid gap-1 overflow-hidden rounded-lg md:grid-cols-2 md:grid-rows-2 md:h-[420px]">
          <button
            className="relative md:row-span-2"
            onClick={() => openPhoto(0)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photos[0]}
              alt={listing.address}
              className="h-56 w-full object-cover md:h-full"
              onLoad={() => describeAppearingPhotos(listing.id, photoIndexes([photos[0]]))}
            />
            <span
              className={`absolute bottom-3 left-3 rounded px-2 py-0.5 text-xs font-semibold text-white ${
                sold ? "bg-[#e67e22]" : "bg-[#28A3B3]"
              }`}
            >
              {statusLabel(listing)}
            </span>
          </button>
          <div className="grid grid-cols-2 grid-rows-2 gap-1">
            {gridPhotos.map((p, i) => (
              <button
                key={`${p}-${i}`}
                className="relative"
                onClick={() => openPhoto(i + 1)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p}
                  alt=""
                  className="h-28 w-full object-cover md:h-full"
                  onLoad={() => describeAppearingPhotos(listing.id, photoIndexes([p]))}
                />
                {i === 3 ? (
                  <span className="absolute bottom-2 right-2 rounded bg-black/65 px-2 py-1 text-[11px] text-white">
                    See all {photos.length} photos
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-8">
          <section id="section-overview">
            <h1 className="text-2xl font-semibold text-[#222] md:text-3xl">
              {listing.address}
            </h1>
            <p className="mt-1 text-[#28A3B3]">
              {listing.city}
              {listing.neighbourhood ? ` · ${listing.neighbourhood}` : ""}
            </p>
            <p className="mt-1 text-sm text-[#808080]">
              {[listing.property_type, listing.style, "Single Family"]
                .filter(Boolean)
                .join(", ")}
            </p>
            <div className="mt-4 flex flex-wrap gap-6 border-y border-[#eef2f3] py-4 text-sm">
              <div>
                <div className="text-2xl font-semibold text-[#222]">
                  {listing.beds}
                </div>
                <div className="text-[#808080]">Bedrooms</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-[#222]">
                  {listing.baths}
                </div>
                <div className="text-[#808080]">Bathrooms</div>
              </div>
              <div>
                <div className="text-2xl font-semibold text-[#222]">
                  {listing.parking}
                </div>
                <div className="text-[#808080]">Parking</div>
              </div>
              {listing.sqft ? (
                <div>
                  <div className="text-2xl font-semibold text-[#222]">
                    {listing.sqft.toLocaleString()}
                  </div>
                  <div className="text-[#808080]">Sqft</div>
                </div>
              ) : null}
            </div>
          </section>

          <section id="section-listing-history">
            <h2 className="hs-section-title mb-3">Listing History</h2>
            <div className="overflow-x-auto rounded-md border border-[#e6ecee]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7fbfc] text-[#808080]">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Price</th>
                    <th className="px-3 py-2">Event</th>
                    <th className="px-3 py-2">Listing ID</th>
                  </tr>
                </thead>
                <tbody>
                  {(listing.price_history?.length
                    ? listing.price_history
                    : [
                        {
                          date: listing.listed_at?.slice(0, 10),
                          price: listing.list_price,
                          event: sold ? "Sold" : "For Sale",
                        },
                      ]
                  ).map((h, i) => (
                    <tr key={i} className="border-t border-[#eef2f3]">
                      <td className="px-3 py-2">{h.date}</td>
                      <td className="px-3 py-2">{money(h.price)}</td>
                      <td className="px-3 py-2">{h.event}</td>
                      <td className="px-3 py-2">{listing.mls_number}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="hs-section-title mb-3">Key Facts</h2>
            <div className="grid gap-x-8 gap-y-3 rounded-md border border-[#e6ecee] p-4 text-sm sm:grid-cols-2">
              {[
                ["Tax", listing.taxes != null ? money(listing.taxes) : "—"],
                ["Property Type", listing.property_type],
                ["Year Built", listing.year_built ?? "—"],
                [
                  "Size",
                  listing.sqft ? `${listing.sqft.toLocaleString()} sqft` : "—",
                ],
                ["Lot", listing.lot_size || "—"],
                ["Parking", listing.parking],
                ["Listing #", listing.mls_number],
                ["Brokerage", listing.brokerage || "—"],
                ["Days on Site", `${listing.days_on_market} days`],
                ["Maintenance", listing.maintenance_fee != null ? money(listing.maintenance_fee) : "—"],
                ["Basement", listing.basement || "—"],
                ["Heating", listing.heating || "—"],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between gap-4 border-b border-[#f3f6f7] py-1.5">
                  <span className="text-[#808080]">{k}</span>
                  <span className="text-right font-medium text-[#222]">{v}</span>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="hs-section-title mb-3">Description</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#444]">
              {listing.description}
            </p>
            {listing.features?.length ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {listing.features.map((f) => (
                  <span
                    key={f}
                    className="rounded-full bg-[#e8f6f8] px-3 py-1 text-xs text-[#1f8795]"
                  >
                    {f}
                  </span>
                ))}
              </div>
            ) : null}
          </section>

          <section id="section-estimates">
            <h2 className="hs-section-title mb-3">Home Value</h2>
            <div className="rounded-md border border-[#e6ecee] p-4">
              {listing.sigma_estimate ? (
                <>
                  <div className="text-sm text-[#808080]">Sigma estimate</div>
                  <div className="text-2xl font-semibold text-[#28A3B3]">
                    {money(listing.sigma_estimate)}
                  </div>
                  {listing.estimate_low && listing.estimate_high ? (
                    <div className="mt-1 text-sm text-[#666]">
                      Range {money(listing.estimate_low)} –{" "}
                      {money(listing.estimate_high)}
                    </div>
                  ) : null}
                  {listing.rental_estimate ? (
                    <div className="mt-3 text-sm text-[#666]">
                      Rental estimate{" "}
                      <span className="font-medium text-[#222]">
                        {money(listing.rental_estimate)}/mo
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-[#808080]">
                  Estimate unavailable for this listing.
                </p>
              )}
            </div>
          </section>

          <section id="section-comparables">
            <h2 className="hs-section-title mb-3">Comparables</h2>
            <p className="mb-2 text-xs text-[#808080]">
              Nearby comps when available. Sold comps are optional and not required
              by the active-listing dataset.
            </p>
            <div className="overflow-x-auto rounded-md border border-[#e6ecee]">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7fbfc] text-[#808080]">
                  <tr>
                    <th className="px-3 py-2">Address</th>
                    <th className="px-3 py-2">Price</th>
                    <th className="px-3 py-2">Beds</th>
                    <th className="px-3 py-2">Sqft</th>
                  </tr>
                </thead>
                <tbody>
                  {(listing.comparables || []).map((c) => (
                    <tr key={c.address} className="border-t border-[#eef2f3]">
                      <td className="px-3 py-2">{c.address}</td>
                      <td className="px-3 py-2">
                        {money(c.sold_price ?? (c as { list_price?: number }).list_price ?? 0)}
                      </td>
                      <td className="px-3 py-2">
                        {c.beds}/{c.baths}
                      </td>
                      <td className="px-3 py-2">{c.sqft}</td>
                    </tr>
                  ))}
                  {!listing.comparables?.length ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-4 text-center text-[#808080]"
                      >
                        No comparables attached to this listing.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section id="section-schools">
            <h2 className="hs-section-title mb-3">Catchment Schools</h2>
            <div className="space-y-2">
              {(listing.schools || []).map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between rounded-md border border-[#e6ecee] px-3 py-2 text-sm"
                >
                  <div>
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-[#808080]">
                      {s.type} · {s.distance_km} km
                    </div>
                  </div>
                  <div className="font-semibold text-[#28A3B3]">
                    {s.rating.toFixed(1)}
                  </div>
                </div>
              ))}
              {!listing.schools?.length ? (
                <p className="text-sm text-[#808080]">No school data.</p>
              ) : null}
            </div>
          </section>

          <section id="section-community">
            <h2 className="hs-section-title mb-3">Nearby</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {(listing.amenities || []).map((a) => (
                <div
                  key={a.name}
                  className="rounded-md bg-[#f7fbfc] px-3 py-2 text-sm"
                >
                  {a.name}
                  <div className="text-xs text-[#808080]">
                    {a.type} · {a.distance_km} km
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 overflow-hidden rounded-md border border-[#e6ecee]">
              <iframe
                title="map"
                className="h-56 w-full"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${listing.lng - 0.02}%2C${listing.lat - 0.01}%2C${listing.lng + 0.02}%2C${listing.lat + 0.01}&layer=mapnik&marker=${listing.lat}%2C${listing.lng}`}
              />
            </div>
          </section>

          <section>
            <h2 className="hs-section-title mb-3">Mortgage Calculator</h2>
            <div className="rounded-md border border-[#e6ecee] p-4">
              <label className="mb-3 block text-xs text-[#808080]">
                Down payment {downPct}%
                <input
                  type="range"
                  min={5}
                  max={40}
                  value={downPct}
                  onChange={(e) => setDownPct(Number(e.target.value))}
                  onMouseUp={logMortgage}
                  onTouchEnd={logMortgage}
                  className="w-full"
                />
              </label>
              <label className="mb-3 block text-xs text-[#808080]">
                Rate {rate}%
                <input
                  type="range"
                  min={2}
                  max={8}
                  step={0.01}
                  value={rate}
                  onChange={(e) => setRate(Number(e.target.value))}
                  onMouseUp={logMortgage}
                  onTouchEnd={logMortgage}
                  className="w-full"
                />
              </label>
              <label className="mb-3 block text-xs text-[#808080]">
                Amortization {years} yrs
                <input
                  type="range"
                  min={10}
                  max={30}
                  value={years}
                  onChange={(e) => setYears(Number(e.target.value))}
                  onMouseUp={logMortgage}
                  onTouchEnd={logMortgage}
                  className="w-full"
                />
              </label>
              <div className="text-2xl font-semibold text-[#222]">
                {money(Math.round(payment))}
                <span className="text-sm font-normal text-[#808080]"> /mo</span>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky side panel */}
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="space-y-3 rounded-lg border border-[#e6ecee] bg-white p-4 shadow-sm">
            <div>
              <div className="text-sm text-[#808080]">
                {sold ? "Sold for" : "Listed for:"}
              </div>
              <div className="text-2xl font-semibold text-[#28A3B3]">
                {money(price)}
              </div>
              <div className="text-xs text-[#808080]">
                {listing.days_on_market === 0
                  ? "Added today"
                  : `${listing.days_on_market} days on market`}
              </div>
            </div>

            {reportError ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                {reportError}
              </div>
            ) : null}
            {requested ? (
              <div role="status" className="rounded-md border border-[#28A3B3]/30 bg-[#e8f6f8] p-3 text-sm">
                <div className="font-semibold text-[#1f8795]">Viewing request sent</div>
                <p className="mt-1 text-[#555]">Your agent will be in touch to confirm a time.</p>
              </div>
            ) : null}

            <div className="rounded-md bg-[#f7fbfc] p-3">
              <h3 className="font-semibold text-[#222]">Schedule Viewing</h3>
              <p className="mb-3 text-xs text-[#808080]">
                Tour with a SigmaIQ agent
              </p>
              <PrivacyNotice compact />
              <button
                className="mt-3 w-full rounded-md bg-[#28A3B3] py-2.5 text-sm font-semibold text-white hover:bg-[#1f8795]"
                onClick={() => {
                  signals.record("viewing_started");
                  setShowAppt(true);
                }}
              >
                Request a viewing
              </button>
            </div>

            {sold && listing.sold_price != null ? (
              <button
                className="w-full text-left text-xs text-[#28A3B3]"
                onClick={() => {
                  if (!userId) return;
                  void logActivity({
                    userId,
                    listingId: listing.id,
                    eventType: "sold_price_lookup",
                    payload: {
                      sold_price: listing.sold_price,
                      list_price: listing.list_price,
                    },
                  });
                }}
              >
                Log sold-price research (optional)
              </button>
            ) : null}
          </div>
        </aside>
      </div>

      {lightbox != null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Listing photos"
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={photos[lightbox]}
            src={photos[lightbox]}
            alt={currentPhoto?.area === "Unknown" ? `Listing photo ${lightbox + 1}` : currentPhoto?.area || `Listing photo ${lightbox + 1}`}
            onLoad={() => {
              setLoadedPhoto(currentPhoto?.id ?? null);
              describeAppearingPhotos(listing.id, photoIndexes([photos[lightbox]]));
            }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[95vw] object-contain"
          />
          <button type="button" autoFocus aria-label="Close gallery" className="absolute right-4 top-4 rounded bg-black/75 px-3 py-2 text-white" onClick={() => setLightbox(null)}>×</button>
          {photos.length > 1 && (
            <>
              <button type="button" aria-label="Previous photo" className="absolute left-4 rounded bg-black/75 px-3 py-2 text-white" onClick={(e) => { e.stopPropagation(); openPhoto((lightbox - 1 + photos.length) % photos.length); }}>‹</button>
              <button type="button" aria-label="Next photo" className="absolute right-4 rounded bg-black/75 px-3 py-2 text-white" onClick={(e) => { e.stopPropagation(); openPhoto((lightbox + 1) % photos.length); }}>›</button>
            </>
          )}
          <span className="absolute bottom-4 rounded bg-black/75 px-3 py-1 text-white">{lightbox + 1} / {photos.length}</span>
        </div>
      ) : null}

      {showAppt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h3 className="text-lg font-semibold">Schedule Viewing</h3>
            <p className="mt-1 text-sm text-[#808080]">{listing.address}</p>
            <div className="mt-3">
              <PrivacyNotice compact />
            </div>
            <div className="mt-4 space-y-3">
              <input
                className="w-full rounded border border-[#d9e3e6] px-3 py-2 text-sm"
                placeholder="Your Name *"
                value={apptForm.contactName}
                onChange={(e) =>
                  setApptForm({ ...apptForm, contactName: e.target.value })
                }
              />
              <input
                className="w-full rounded border border-[#d9e3e6] px-3 py-2 text-sm"
                placeholder="Your Contact Number *"
                value={apptForm.contactPhone}
                onChange={(e) =>
                  setApptForm({ ...apptForm, contactPhone: e.target.value })
                }
              />
              <input
                className="w-full rounded border border-[#d9e3e6] px-3 py-2 text-sm"
                placeholder="Your Email Address *"
                value={apptForm.contactEmail}
                onChange={(e) =>
                  setApptForm({ ...apptForm, contactEmail: e.target.value })
                }
              />
              <input
                className="w-full rounded border border-[#d9e3e6] px-3 py-2 text-sm"
                placeholder="Preferred times"
                value={apptForm.preferredTimes}
                onChange={(e) =>
                  setApptForm({ ...apptForm, preferredTimes: e.target.value })
                }
              />
              <textarea
                className="w-full rounded border border-[#d9e3e6] px-3 py-2 text-sm"
                rows={3}
                placeholder="Appointment notes (optional)"
                value={apptForm.notes}
                onChange={(e) => setApptForm({ ...apptForm, notes: e.target.value })}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                className="rounded px-3 py-2 text-sm"
                onClick={() => setShowAppt(false)}
              >
                Cancel
              </button>
              <button
                disabled={submitting || !userId}
                className="rounded bg-[#28A3B3] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                onClick={async () => {
                  if (!userId) return;
                  setSubmitting(true);
                  setReportError(null);
                  await signals.flush();
                  const res = await fetch(withBase("/api/appointments"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({
                      listingId: listing.id,
                      preferredTimes: apptForm.preferredTimes,
                      notes: apptForm.notes.trim(),
                      contactEmail: apptForm.contactEmail,
                      contactPhone: apptForm.contactPhone,
                    }),
                  });
                  const data = await res.json();
                  setSubmitting(false);
                  if (!res.ok) {
                    setReportError(
                      data.error ||
                        "Your viewing request could not be sent. Please try again.",
                    );
                    setShowAppt(false);
                    return;
                  }
                  setRequested(true);
                  setShowAppt(false);
                }}
              >
                {submitting ? "Sending request…" : "Request viewing"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
