"use client";
import { withBase } from "@/lib/base-path";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ListingCard, type ListingCardData } from "@/components/ListingCard";

const DIAMONDS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'%3E%3Cg fill='%23ffffff'%3E%3Cpath fill-opacity='0.07' d='M110 0 220 110 110 220 0 110z'/%3E%3Cpath fill-opacity='0.05' d='M0 0h55L0 55zM220 0v55L165 0zM0 220v-55l55 55zM220 220h-55l55-55z'/%3E%3C/g%3E%3C/svg%3E")`;

export default function HomePage() {
  const [featured, setFeatured] = useState<ListingCardData[]>([]);
  const [q, setQ] = useState("");
  const router = useRouter();

  useEffect(() => {
    fetch(withBase("/api/listings?status=active"))
      .then((r) => r.json())
      .then((d) => setFeatured((d.listings || []).slice(0, 6)));
  }, []);

  const goSearch = () => {
    const params = new URLSearchParams();
    params.set("status", "active");
    if (q.trim()) params.set("q", q.trim());
    router.push(`/browse?${params.toString()}`);
  };

  return (
    <AppShell>
      <section
        className="relative bg-[#2aa8b2] text-white"
        style={{ backgroundImage: DIAMONDS, backgroundSize: "220px 220px" }}
      >
        <div className="mx-auto max-w-[1100px] px-4 pb-8 pt-10 text-center">
          <h1 className="text-[26px] font-bold tracking-tight md:text-[30px]">
            23 Years of Sales History in Toronto Area &amp; Beyond
          </h1>
          <p className="mt-3 text-[13px] font-medium text-white/95">
            Watch listings, communities and custom areas. Stay informed when listings are added
            and sold.
          </p>
          <label className="mx-auto mt-5 flex h-[42px] max-w-[440px] items-center gap-2 rounded-[6px] bg-white px-3 text-left text-[#333] shadow-sm">
            <Search className="h-4 w-4 shrink-0 text-[#28A3B3]" strokeWidth={2.5} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && goSearch()}
              placeholder="Type address, Listing # or Ask SigmaAI anything"
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-[#9aa5a8]"
            />
          </label>
        </div>
        <div className="bg-[#1f8f99]/45">
          <div className="mx-auto flex max-w-[1100px] cursor-default select-none items-center justify-center gap-3 px-4 pb-2 pt-3 text-[13px] font-medium">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/25">
              <FileText className="h-3.5 w-3.5" />
            </span>
            <span>
              Infographic: Four in five GTA homes sold below asking in August, with attached
              giving up the least
            </span>
            <span className="rounded-[4px] border border-white px-2.5 py-1 text-[12px] font-semibold">
              Read more
            </span>
          </div>
          <div className="flex justify-center gap-1.5 pb-2" aria-hidden>
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="hs-section-title">Newly Listed</h2>
          <Link href="/browse?status=active" className="text-sm text-[#28A3B3]">
            See More
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </div>
        {!featured.length ? (
          <div className="rounded-md border border-dashed border-[#d9e3e6] p-8 text-center text-sm text-[#808080]">
            Loading listings…
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
