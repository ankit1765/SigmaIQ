"use client";

import Link from "next/link";
import { money } from "@/lib/format";
import {
  displayPrice,
  isSoldListing,
  photoList,
  statusLabel,
  type ListingLike,
} from "@/lib/listing-view";
import { describeAppearingPhotos, photoIndexes } from "@/lib/request-photo-descriptions";

/** Card props accept current seed listings and future SCHEMA.md fields. */
export type ListingCardData = ListingLike & {
  id: string;
  address: string;
  city: string;
  list_price: number;
  beds: number;
  baths: number;
  photos: string[];
};

export function ListingCard({
  listing,
  compact = false,
  source = "home",
}: {
  listing: ListingCardData;
  compact?: boolean;
  source?: "home" | "watched";
}) {
  const sold = isSoldListing(listing);
  const price = displayPrice(listing);
  const photo = photoList(listing)[0];
  const days = listing.days_on_market ?? 0;

  return (
    <Link
      href={`/listing/${listing.id}?from=${source}`}
      className="group block overflow-hidden rounded-md border border-[#e6ecee] bg-white transition hover:shadow-md"
    >
      <div
        className={`relative overflow-hidden bg-[#e8eef0] ${
          compact ? "aspect-[16/10]" : "aspect-[4/3]"
        }`}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt={listing.address}
            className={`h-full w-full object-cover transition duration-500 group-hover:scale-[1.03] ${
              sold ? "blur-[2px] brightness-90" : ""
            }`}
            onLoad={() => describeAppearingPhotos(listing.id, photoIndexes([photo]))}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-[#808080]">
            No photo
          </div>
        )}
        <span
          className={`absolute bottom-2 left-2 rounded px-2 py-0.5 text-[11px] font-semibold text-white ${
            sold ? "bg-[#e67e22]" : "bg-[#28A3B3]"
          }`}
        >
          {statusLabel(listing)}
        </span>
      </div>
      <div className="space-y-1 px-3 py-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-[17px] font-semibold text-[#222]">
            {sold ? "Sold " : ""}
            {money(price)}
          </div>
          <div className="text-[11px] text-[#808080]">
            {days === 0 ? "Added today" : `${days} days ago`}
          </div>
        </div>
        <div className="truncate text-sm text-[#333]">{listing.address}</div>
        <div className="truncate text-xs text-[#808080]">
          {[listing.neighbourhood, listing.city].filter(Boolean).join(", ")}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-[#555]">
          <span>{listing.beds ?? 0} bd</span>
          <span>{listing.baths ?? 0} ba</span>
          <span>{listing.parking ?? 0} pk</span>
          {listing.sqft ? <span>{Number(listing.sqft).toLocaleString()} sqft</span> : null}
          {listing.property_type ? (
            <span className="capitalize">{listing.property_type}</span>
          ) : null}
        </div>
        {listing.sigma_estimate ? (
          <div className="pt-1 text-[11px] text-[#28A3B3]">
            Est. {money(listing.sigma_estimate)}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
