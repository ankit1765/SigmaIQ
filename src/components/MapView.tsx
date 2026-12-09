"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Layers,
  LocateFixed,
  Minus,
  Plus,
  X,
} from "lucide-react";
import "leaflet/dist/leaflet.css";
import { HsListingRow, type HsRowListing } from "./HsListingRow";

export type MapListing = HsRowListing & {
  lat?: number | string | null;
  lng?: number | string | null;
};

type Cluster = {
  key: string;
  ids: string[];
  center: L.LatLng;
  bounds: L.LatLngBounds;
};

type Selection = { key: string; ids: string[]; center: L.LatLng };

const CLUSTER_RADIUS_PX = 46;
const PANEL_WIDTH = 300;
const PANEL_MAX_HEIGHT = 320;

const TYPE_CODE: Record<string, string> = {
  detached: "D",
  "semi-detached": "S",
  townhouse: "T",
  condo: "C",
  land: "L",
};

function point(listing: MapListing): L.LatLng | null {
  const lat = Number(listing.lat);
  const lng = Number(listing.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) return null;
  return L.latLng(lat, lng);
}

function pinLabel(listing: MapListing): string {
  const type = String(listing.property_type || "");
  const code = TYPE_CODE[type] || type.slice(0, 1).toUpperCase() || "H";
  const price = Number(listing.list_price || 0) / 1_000_000;
  const value = price >= 1 ? price.toFixed(1) : price.toFixed(2);
  return `${code} ${value.replace(/\.0$/, "")}M`;
}

/** A Leaflet map throws once it has been removed (its panes are deleted), so never touch one that is gone. */
function isLive(map: L.Map | null | undefined): map is L.Map {
  return !!map && !!(map as unknown as { _mapPane?: HTMLElement })._mapPane;
}

function buildClusters(map: L.Map, listings: MapListing[]): Cluster[] {
  const zoom = map.getZoom();
  const items = listings
    .map((listing) => {
      const latlng = point(listing);
      return latlng ? { listing, latlng, px: map.project(latlng, zoom) } : null;
    })
    .filter((x): x is { listing: MapListing; latlng: L.LatLng; px: L.Point } => x != null);

  const used = new Set<number>();
  const clusters: Cluster[] = [];
  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const group = [items[i]];
    for (let j = i + 1; j < items.length; j++) {
      if (used.has(j)) continue;
      if (items[i].px.distanceTo(items[j].px) <= CLUSTER_RADIUS_PX) {
        used.add(j);
        group.push(items[j]);
      }
    }
    const lat = group.reduce((s, g) => s + g.latlng.lat, 0) / group.length;
    const lng = group.reduce((s, g) => s + g.latlng.lng, 0) / group.length;
    const ids = group.map((g) => g.listing.id);
    clusters.push({
      key: ids.slice().sort().join("|"),
      ids,
      center: L.latLng(lat, lng),
      bounds: L.latLngBounds(group.map((g) => g.latlng)),
    });
  }
  return clusters;
}

function pinIcon(label: string, highlighted: boolean) {
  return L.divIcon({
    className: "hs-marker",
    html: `<div class="hs-pin${highlighted ? " hs-pin--active" : ""}">${label}</div>`,
    iconSize: [60, 22],
    iconAnchor: [30, 27],
  });
}

function clusterIcon(count: number, selected: boolean, highlighted: boolean) {
  const size = count >= 10 ? 30 : 26;
  const cls = selected ? " hs-cluster--selected" : highlighted ? " hs-cluster--hover" : "";
  return L.divIcon({
    className: "hs-marker",
    html: `<div class="hs-cluster${cls}" style="width:${size}px;height:${size}px">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function MapBridge({
  listings,
  onMap,
  onView,
  onDrag,
}: {
  listings: MapListing[];
  onMap: (map: L.Map | null) => void;
  onView: () => void;
  onDrag: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    onMap(map);
    return () => onMap(null);
  }, [map, onMap]);
  useMapEvents({ moveend: onView, zoomend: onView, move: onView, dragend: onDrag });

  useEffect(() => {
    const points = listings.map(point).filter((p): p is L.LatLng => p != null);
    const timer = window.setTimeout(() => {
      if (!isLive(map)) return;
      map.invalidateSize();
      if (points.length === 1) map.setView(points[0], 14);
      else if (points.length > 1)
        map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 13 });
      onView();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [map, listings, onView]);
  return null;
}

export function MapView({ listings, onSignal }: {
  listings: MapListing[];
  onSignal: (type: string, payload: Record<string, unknown>) => void;
}) {
  const [rawMap, setMap] = useState<L.Map | null>(null);
  const map = isLive(rawMap) ? rawMap : null;
  const [viewTick, setViewTick] = useState(0);
  const [zoom, setZoom] = useState(10);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const lastExposure = useRef("");

  const byId = useMemo(() => new Map(listings.map((l) => [l.id, l])), [listings]);
  const onView = useCallback(() => {
    setViewTick((t) => t + 1);
    if (map) setZoom(map.getZoom());
  }, [map]);

  useEffect(() => setSelection(null), [listings]);

  const clusters = useMemo(
    () => (map ? buildClusters(map, listings) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map, listings, zoom],
  );

  const onDrag = useCallback(() => {
    if (!map) return;
    const center = map.getCenter();
    onSignal("map_explore", { action: "drag", lat: +center.lat.toFixed(3), lng: +center.lng.toFixed(3), zoom: map.getZoom() });
  }, [map, onSignal]);

  useEffect(() => {
    lastExposure.current = "";
  }, [onSignal]);

  useEffect(() => {
    if (!map || drawerOpen) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible") return;
      const bounds = map.getBounds();
      const ids = clusters.filter((c) => c.ids.length === 1 && bounds.contains(c.center))
        .map((c) => c.ids[0]).sort();
      const key = ids.join("|");
      if (key === lastExposure.current) return;
      lastExposure.current = key;
      for (let i = 0; i < ids.length; i += 40) {
        onSignal("listing_exposure", { surface: "map_pin", listing_ids: ids.slice(i, i + 40) });
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [map, clusters, viewTick, drawerOpen, onSignal]);

  const markers = useMemo(
    () =>
      clusters.map((cluster) => {
        const highlighted = hoverId != null && cluster.ids.includes(hoverId);
        const isSelected = selection?.key === cluster.key;
        const first = byId.get(cluster.ids[0]);
        const icon =
          cluster.ids.length === 1 && first
            ? pinIcon(pinLabel(first), highlighted || isSelected)
            : clusterIcon(cluster.ids.length, isSelected, highlighted);
        return { cluster, icon, front: isSelected || highlighted };
      }),
    [clusters, hoverId, selection, byId],
  );

  const visible = useMemo(() => {
    if (!map) return listings;
    const bounds = map.getBounds();
    return listings.filter((l) => {
      const p = point(l);
      return p ? bounds.contains(p) : false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, listings, viewTick]);

  const panelPosition = useMemo(() => {
    if (!map || !selection) return null;
    const size = map.getSize();
    const p = map.latLngToContainerPoint(selection.center);
    const left = Math.min(Math.max(p.x + 18, 8), size.x - PANEL_WIDTH - 8);
    const top = Math.min(Math.max(p.y - 24, 8), size.y - Math.min(PANEL_MAX_HEIGHT, size.y - 16) - 8);
    return { left, top };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selection, viewTick]);

  const openCluster = (cluster: Cluster) => {
    if (!map) return;
    onSignal("map_explore", { action: cluster.ids.length > 1 ? "cluster" : "pin", listing_count: cluster.ids.length, zoom: map.getZoom() });
    const span = cluster.bounds.getNorthEast().distanceTo(cluster.bounds.getSouthWest());
    if (cluster.ids.length > 5 && map.getZoom() < 15 && span > 60) {
      setSelection(null);
      map.flyToBounds(cluster.bounds, { padding: [60, 60], maxZoom: 16, duration: 0.5 });
      return;
    }
    setSelection({ key: cluster.key, ids: cluster.ids, center: cluster.center });
  };

  const selected = selection
    ? selection.ids.map((id) => byId.get(id)).filter((l): l is MapListing => l != null)
    : [];

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapContainer
        center={[43.7, -79.4]}
        zoom={10}
        zoomControl={false}
        scrollWheelZoom
        className="h-full w-full"
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className="hs-tiles"
        />
        <MapBridge listings={listings} onMap={setMap} onView={onView} onDrag={onDrag} />
        {markers.map(({ cluster, icon, front }) => (
          <Marker
            key={cluster.key}
            position={cluster.center}
            icon={icon}
            zIndexOffset={front ? 1000 : cluster.ids.length > 1 ? 100 : 0}
            eventHandlers={{ click: () => openCluster(cluster) }}
          />
        ))}
      </MapContainer>

      {!drawerOpen ? (
        <button
          type="button"
          aria-label="Show listing list"
          onClick={() => setDrawerOpen(true)}
          className="absolute left-3 top-3 z-[1000] flex h-9 w-9 items-center justify-center rounded-[6px] border border-[#d6e0e3] bg-white text-[#28A3B3] shadow-sm hover:bg-[#f3fafb]"
        >
          <ChevronRight className="h-5 w-5" strokeWidth={2.5} />
        </button>
      ) : (
        <aside className="absolute inset-y-0 left-0 z-[1000] flex w-[400px] max-w-[85%] flex-col border-r border-[#d6e0e3] bg-[#f5f8f9] shadow-lg">
          <div className="flex items-center justify-between border-b border-[#e3eaec] bg-white px-3 py-2">
            <span className="text-[13px] font-semibold text-[#333]">
              {visible.length} listing{visible.length === 1 ? "" : "s"} in map area
            </span>
            <button
              type="button"
              aria-label="Hide listing list"
              onClick={() => setDrawerOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#28A3B3] hover:bg-[#eef8f9]"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-2">
            {visible.map((l) => (
              <HsListingRow key={l.id} listing={l} onHover={setHoverId} />
            ))}
            {!visible.length ? (
              <div className="p-6 text-center text-[12px] text-[#888]">
                No listings in this map area.
              </div>
            ) : null}
          </div>
        </aside>
      )}

      {selection && panelPosition && selected.length ? (
        <div
          className="absolute z-[1001] flex flex-col overflow-hidden rounded-[8px] border border-[#e3eaec] bg-white shadow-xl"
          style={{
            left: panelPosition.left,
            top: panelPosition.top,
            width: PANEL_WIDTH,
            maxHeight: PANEL_MAX_HEIGHT,
          }}
        >
          <div className="flex items-center justify-between px-3 pb-1 pt-2">
            <span className="text-[11px] font-medium text-[#555]">
              {selected.length} Listing{selected.length === 1 ? "" : "s"} in Selected
            </span>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setSelection(null)}
              className="text-[#28A3B3] hover:opacity-80"
            >
              <X className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
          <div className="space-y-1.5 overflow-y-auto px-2 pb-2">
            {selected.map((l) => (
              <HsListingRow key={l.id} listing={l} onHover={setHoverId} />
            ))}
          </div>
        </div>
      ) : null}

      <div className="absolute bottom-8 right-3 z-[1000] flex flex-col items-center gap-2">
        <span
          title="Schools"
          className="flex h-9 w-9 cursor-default items-center justify-center rounded-full bg-[#c0262d] text-white shadow"
        >
          <GraduationCap className="h-5 w-5" />
        </span>
        <span
          title="Map layers"
          className="flex h-9 w-9 cursor-default items-center justify-center rounded-full bg-white text-[#333] shadow"
        >
          <Layers className="h-4.5 w-4.5" />
        </span>
        <button
          type="button"
          aria-label="Show all listings"
          onClick={() => {
            const points = listings.map(point).filter((p): p is L.LatLng => p != null);
            if (map && points.length)
              map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 13 });
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#333] shadow hover:bg-[#f3fafb]"
        >
          <LocateFixed className="h-4.5 w-4.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => map?.zoomIn()}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#333] shadow hover:bg-[#f3fafb]"
        >
          <Plus className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => map?.zoomOut()}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#333] shadow hover:bg-[#f3fafb]"
        >
          <Minus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
