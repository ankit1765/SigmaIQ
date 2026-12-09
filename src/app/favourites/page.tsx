"use client";
import { withBase } from "@/lib/base-path";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ListingCard, type ListingCardData } from "@/components/ListingCard";
import { useSessionUser } from "@/lib/session";

export default function FavouritesPage() {
  const { userId } = useSessionUser();
  const [name, setName] = useState("");
  const [listings, setListings] = useState<ListingCardData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(withBase("/api/users"), { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        const match = (d.users || []).find(
          (u: { id: string; name: string }) => u.id === userId,
        );
        setName(match?.name || "");
      })
      .catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setListings([]);
    fetch(withBase("/api/favourites"), { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setListings(d.listings || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const title = name ? `${name}'s watchlist` : "Watchlist";

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mb-4 text-sm text-[#808080]">
          {name
            ? `Homes ${name} saved while browsing.`
            : "Saved homes for the buyer selected in the header."}
        </p>
        {loading ? (
          <div className="rounded-xl border border-dashed border-[#d9e3e6] bg-white p-10 text-center text-sm text-[#808080]">
            Loading watchlist…
          </div>
        ) : listings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d9e3e6] bg-white p-10 text-center text-sm text-[#808080]">
            {name ? `${name} has no saved homes yet.` : "No saved homes yet."} Open
            a listing and tap Watch listing.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((l) => (
              <ListingCard key={l.id} listing={l} source="watched" />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
