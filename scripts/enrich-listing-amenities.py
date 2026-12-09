"""Look up amenities for dataset addresses using their listing coordinates and a local OSM extract."""

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import tempfile

import osmium


RETAILERS = (
    "costco", "walmart", "ikea", "home depot", "canadian tire", "best buy", "rona",
    "lowe's", "home hardware building centre", "princess auto",
)
RETAIL_TYPES = {"wholesale", "supermarket", "department_store", "doityourself",
                "electronics", "furniture", "hardware", "trade", "variety_store", "yes"}
OSM_TAGS = [
    ("amenity", kind) for kind in ("hospital", "school", "community_centre")
] + [
    ("leisure", kind) for kind in ("sports_centre", "park", "nature_reserve")
] + [
    ("highway", kind) for kind in ("motorway_junction", "trailhead", "bus_stop")
] + [
    ("railway", kind) for kind in ("station", "halt", "tram_stop", "subway_entrance")
] + [
    ("healthcare", "hospital"), ("public_transport", "station"),
] + [("shop", kind) for kind in sorted(RETAIL_TYPES)]
SEARCH_METRES = 5000
CELL = 0.1
NOT_HOSPITAL = re.compile(r"\blifelabs\b|\blaborator(?:y|ies)\b|\bdiagnostic imaging\b|\bclinic\b|\bgrounds\b", re.I)
REC_FACILITY = re.compile(
    r"\b(?:recreation(?:al)?|community|sports|aquatic|wellness|leisure|civic) "
    r"(?:\w+ ){0,2}(?:cent(?:re|er)|complex|pool)\b|\barena\b|\bymca\b", re.I
)


def categories(tags):
    name = tags.get("name", "").strip()
    brand = (tags.get("brand") or name).lower().replace("’", "'").strip()
    amenity, leisure, shop = (tags.get(k) for k in ("amenity", "leisure", "shop"))
    if tags.get("highway") == "motorway_junction":
        ref = tags.get("ref")
        yield "highway", name or (f"Highway junction (exit {ref})" if ref else "Highway junction")
    if not name and not brand:
        return
    label = name or tags["brand"]
    if (shop in RETAIL_TYPES and "best buy express" not in (brand + " " + name.lower()) and
            any(brand == r or brand.startswith(r + " ") or brand.startswith(r + "+") for r in RETAILERS)):
        yield "big_box", label
    if shop == "supermarket":
        yield "grocery", label
    if (amenity == "hospital" or tags.get("healthcare") == "hospital") and not NOT_HOSPITAL.search(label):
        yield "health", label
    if amenity == "school":
        yield "schools", label
    if (amenity == "community_centre" or leisure == "sports_centre") and REC_FACILITY.search(label):
        yield "recreation", label
    if leisure in ("park", "nature_reserve") or tags.get("highway") == "trailhead":
        yield "parks", label
    if tags.get("railway") in ("station", "halt") or tags.get("public_transport") == "station":
        network = " ".join(tags.get(k, "") for k in ("operator", "network")).lower()
        if "go transit" in network or name.lower().endswith((" go", " go station")):
            yield "go", label
        elif tags.get("station") == "subway" or any(x in network for x in ("ttc", "transit", "metrolinx")):
            yield "transit", label
    if tags.get("highway") == "bus_stop" or tags.get("railway") in ("tram_stop", "subway_entrance"):
        yield "transit", label


def metres(a, b, c, d):
    p, q = math.radians(a), math.radians(c)
    h = math.sin((p - q) / 2)**2 + math.cos(p) * math.cos(q) * math.sin(math.radians(b - d) / 2)**2
    return 12742000 * math.asin(min(1, math.sqrt(h)))


def cell(lat, lng):
    return math.floor(lat / CELL), math.floor(lng / CELL)


class Amenities(osmium.SimpleHandler):
    def __init__(self, listings):
        super().__init__()
        self.cells = defaultdict(list)
        self.nearest = {}
        for listing in listings:
            self.cells[cell(listing["lat"], listing["lng"])].append(listing)
            self.nearest[listing["id"]] = {}

    def record(self, matches, lat, lng):
        y, x = cell(lat, lng)
        # At GTA latitudes, 5 km is less than one cell in either direction.
        for i in range(y - 1, y + 2):
            for j in range(x - 1, x + 2):
                for listing in self.cells.get((i, j), ()):
                    distance = metres(listing["lat"], listing["lng"], lat, lng)
                    if distance > SEARCH_METRES:
                        continue
                    nearest = self.nearest[listing["id"]]
                    for kind, name in matches:
                        candidate = {"name": name, "distanceMetres": distance}
                        old = nearest.get(kind)
                        if old is None or (distance, name) < (old["distanceMetres"], old["name"]):
                            nearest[kind] = candidate

    def node(self, node):
        matches = list(categories(node.tags))
        if matches and node.location.valid():
            self.record(matches, node.location.lat, node.location.lon)

    def way(self, way):
        if not way.is_closed() or way.tags.get("area") == "no":
            return
        matches = list(categories(way.tags))
        if not matches:
            return
        locations = [n.location for n in way.nodes if n.location.valid()]
        if locations and len(locations) == len(way.nodes):
            self.record_centre(matches, locations)

    def area(self, area):
        # Closed ways were already collected; handle multipolygon relations here.
        if area.from_way():
            return
        matches = list(categories(area.tags))
        if matches:
            locations = [n.location for ring in area.outer_rings() for n in ring]
            if locations and all(loc.valid() for loc in locations):
                self.record_centre(matches, locations)

    def record_centre(self, matches, locations):
        lat, lng = zip(*((loc.lat, loc.lon) for loc in locations))
        self.record(matches, (min(lat) + max(lat)) / 2, (min(lng) + max(lng)) / 2)


def main():
    downloads = Path.home() / "Downloads" / "SigmaIQ-data"
    default_data = downloads if (downloads / "listings.json").exists() else Path.home() / "Documents" / "SigmaIQ-data"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extract", type=Path, help="Ontario or regional GTA OpenStreetMap .osm.pbf extract")
    parser.add_argument("--coverage", nargs=4, type=float, metavar=("S", "W", "N", "E"), required=True,
                        help="Fully covered GTA rectangle inside the extract")
    parser.add_argument("--data", type=Path, default=Path(os.getenv("SIGMAIQ_DATA_DIR") or default_data) / "listings.json")
    parser.add_argument("--output", type=Path, default=os.getenv("SIGMAIQ_AMENITY_CACHE") or ".sigmaiq-amenities.json")
    args = parser.parse_args()
    south, west, north, east = args.coverage
    if not (43 <= south < north <= 45 and -81 <= west < east <= -78):
        parser.error("coverage must be a rectangle in the GTA region (south west north east)")
    listings = json.loads(args.data.read_text())
    # Keep a full search buffer within the extract; edge misses must not become zero results.
    selected = [l for l in listings if isinstance(l.get("lat"), (float, int)) and
                isinstance(l.get("lng"), (float, int)) and l.get("address") and l.get("city") and
                south + 0.046 <= l["lat"] <= north - 0.046 and
                west + 0.065 <= l["lng"] <= east - 0.065]
    if not selected:
        parser.error("no listing address points have a complete search buffer in this extract")
    handler = Amenities(selected)
    handler.apply_file(str(args.extract), locations=True, filters=[osmium.filter.TagFilter(*OSM_TAGS)])
    if not any(handler.nearest.values()):
        parser.error("no amenities found; check extract and coverage")
    cache = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "listings": {l["id"]: {k: l[k] for k in ("address", "city", "lat", "lng")} |
                     {"nearest": handler.nearest[l["id"]]} for l in selected},
    }
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output.parent, delete=False) as f:
        json.dump(cache, f, ensure_ascii=False, separators=(",", ":"))
    Path(f.name).replace(args.output)
    print(f"Looked up {len(selected)}/{len(listings)} listing addresses with complete coverage.")


if __name__ == "__main__":
    main()
