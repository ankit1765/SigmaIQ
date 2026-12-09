"use client";

import Link from "next/link";
import { Bath, BedDouble, Car, Maximize2 } from "lucide-react";
import { money } from "@/lib/format";
import { displayPrice, photoList, type ListingLike } from "@/lib/listing-view";
import { describeAppearingPhotos, photoIndexes } from "@/lib/request-photo-descriptions";

export type HsRowListing = ListingLike & {
  id: string;
  address: string;
  city: string;
  list_price: number;
  photos: string[];
  listed_at?: string | null;
};

const TYPE_LABEL: Record<string, string> = {
  detached: "Detached",
  "semi-detached": "Semi-Detached",
  townhouse: "Townhouse",
  condo: "Condo Apt",
  land: "Vacant Land",
};

function listedWhen(listedAt?: string | null): string {
  if (!listedAt) return "";
  const listed = new Date(listedAt);
  if (Number.isNaN(listed.getTime())) return "";
  const days = Math.floor((Date.now() - listed.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return listed.toISOString().slice(0, 10);
}

export function HsListingRow({
  listing,
  onHover,
}: {
  listing: HsRowListing;
  onHover?: (id: string | null) => void;
}) {
  const photo = photoList(listing)[0];
  const type = TYPE_LABEL[String(listing.property_type || "")] || listing.property_type || "";
  const area = [listing.neighbourhood, listing.city].filter(Boolean).join(" - ");

  return (
    <Link
      href={`/listing/${listing.id}?from=map`}
      onMouseEnter={() => onHover?.(listing.id)}
      onMouseLeave={() => onHover?.(null)}
      className="flex gap-2.5 rounded-[6px] border border-[#e3eaec] bg-white p-1.5 transition hover:border-[#28A3B3] hover:shadow-sm"
    >
      <div className="relative h-[86px] w-[112px] shrink-0 overflow-hidden rounded-[4px] bg-[#e8eef0]">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={listing.address} className="h-full w-full object-cover" onLoad={() => describeAppearingPhotos(listing.id, photoIndexes([photo]))} />
        ) : null}
        <span className="absolute bottom-1.5 left-1.5 rounded-[3px] bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-[#28A3B3]">
          For Sale
        </span>
      </div>
      <div className="min-w-0 flex-1 py-0.5 text-[11px] leading-[1.45] text-[#555]">
        <div className="flex items-baseline justify-between gap-2">
          <span>
            Listed:{" "}
            <span className="text-[13px] font-semibold text-[#28A3B3]">
              {money(displayPrice(listing))}
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-[#888]">{listedWhen(listing.listed_at)}</span>
        </div>
        <div className="truncate text-[12px] font-medium text-[#333]">
          {listing.address}
          {area ? `, ${area}` : ""}
        </div>
        {type ? <div className="text-[11px] text-[#666]">{type}</div> : null}
        <div className="mt-0.5 flex items-center gap-2.5 text-[11px] text-[#444]">
          <span className="flex items-center gap-0.5">
            <BedDouble className="h-3 w-3 text-[#28A3B3]" />
            {Number(listing.beds ?? 0)}
          </span>
          <span className="flex items-center gap-0.5">
            <Bath className="h-3 w-3 text-[#28A3B3]" />
            {Number(listing.baths ?? 0)}
          </span>
          <span className="flex items-center gap-0.5">
            <Car className="h-3 w-3 text-[#28A3B3]" />
            {Number(listing.parking ?? 0)}
          </span>
          {listing.sqft ? (
            <span className="flex items-center gap-0.5">
              <Maximize2 className="h-3 w-3 text-[#28A3B3]" />
              {Number(listing.sqft).toLocaleString()} ft²
            </span>
          ) : null}
        </div>
        {listing.mls_number ? (
          <div className="truncate text-[9px] uppercase tracking-wide text-[#999]">
            MLS# {listing.mls_number}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
