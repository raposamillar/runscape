#!/usr/bin/env python3
"""Write turn-by-turn directions for a RunScape route and publish its GPX file.

Usage:
    python3 tools/directions.py ROUTE_ID path/to/route.gpx [--dry-run]

1. Add the route's entry to routes.js (an approved suggestion arrives ready to paste).
2. Open the route's map on onthegomap.com and click "Export as GPX".
3. Run this script with the route's id and the downloaded file.

The GPX file is copied to assets/gpx/ROUTE_ID.gpx, renamed after the route, so
runners can download it from the route page and load it onto a watch.

The script follows the exact line drawn on the map, looks up the OpenStreetMap
street or trail name along each stretch, and works out the turns from the
line's shape. It needs an internet connection to download street names from
the Overpass API. Always check the result on foot before relying on it.
"""

import html
import json
import math
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ROUTES_FILE = ROOT / "routes.js"
GPX_DIR = Path("assets") / "gpx"
OVERPASS_SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

STEP = 8        # metres between samples along the drawn line
NAMED_R = 28    # max distance to a named street for it to count
ANY_R = 18      # max distance to an unnamed path for it to count
MIN_RUN = 60    # stretches shorter than this merge into their neighbours
CELL = 50       # spatial index cell size in metres


# ---------- Geometry ----------

def read_gpx(path):
    text = Path(path).read_text()
    pts = [(float(a), float(b)) for a, b in re.findall(r'lat="([-\d.]+)"\s+lon="([-\d.]+)"', text)]
    if len(pts) < 2:
        sys.exit(f"No track points found in {path}")
    return pts


class Projection:
    def __init__(self, lat0):
        self.kx = 111320 * math.cos(math.radians(lat0))
        self.ky = 110540

    def __call__(self, lat, lon):
        return (lon * self.kx, lat * self.ky)


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def resample(points):
    out = [points[0]]
    carry = 0.0
    for a, b in zip(points, points[1:]):
        d = dist(a, b)
        t = STEP - carry
        while t <= d:
            out.append((a[0] + (b[0] - a[0]) * t / d, a[1] + (b[1] - a[1]) * t / d))
            t += STEP
        carry = d - (t - STEP)
    out.append(points[-1])
    return out


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    length2 = dx * dx + dy * dy
    t = 0 if length2 == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def heading_at(samples, i, back, fwd):
    a = samples[max(i - back, 0)]
    b = samples[min(i + fwd, len(samples) - 1)]
    return math.atan2(b[1] - a[1], b[0] - a[0])


def angle_between(h_in, h_out):
    """Signed turn in degrees; positive is a left turn."""
    d = math.degrees(h_out - h_in)
    return (d + 180) % 360 - 180


# ---------- OpenStreetMap ----------

def fetch_ways(latlons):
    lats = [p[0] for p in latlons]
    lons = [p[1] for p in latlons]
    bbox = f"{min(lats) - 0.003},{min(lons) - 0.003},{max(lats) + 0.003},{max(lons) + 0.003}"
    query = f'[out:json][timeout:90];way["highway"]({bbox});out tags geom;'
    print("Downloading street names from OpenStreetMap…", file=sys.stderr)
    errors = []
    for server in OVERPASS_SERVERS:
        result = subprocess.run(
            ["curl", "-sS", "--fail", "--max-time", "120", "-A", "RunScape directions tool",
             "--data-urlencode", f"data={query}", server],
            capture_output=True, text=True,
        )
        if result.returncode == 0:
            try:
                return json.loads(result.stdout)
            except json.JSONDecodeError:
                errors.append(f"{server}: unexpected response")
                continue
        errors.append(f"{server}: {result.stderr.strip()}")
    sys.exit("Could not reach the Overpass API. Try again in a few minutes.\n  " + "\n  ".join(errors))


class WayIndex:
    SKIP = {"motorway", "motorway_link", "trunk_link", "construction", "proposed",
            "elevator", "bus_stop", "platform"}
    PATHS = {"footway", "path", "cycleway", "pedestrian", "track", "bridleway", "steps"}

    def __init__(self, data, project):
        self.ways = []
        self.cells = {}
        for el in data.get("elements", []):
            if el.get("type") != "way" or "geometry" not in el:
                continue
            tags = el.get("tags", {})
            hw = tags.get("highway")
            name = tags.get("name", "")
            if hw in self.SKIP or (not name and tags.get("footway") == "sidewalk"):
                continue
            geom = [project(n["lat"], n["lon"]) for n in el["geometry"]]
            wi = len(self.ways)
            self.ways.append({"name": name, "path": hw in self.PATHS})
            for a, b in zip(geom, geom[1:]):
                for cx in range(int(min(a[0], b[0]) // CELL) - 1, int(max(a[0], b[0]) // CELL) + 2):
                    for cy in range(int(min(a[1], b[1]) // CELL) - 1, int(max(a[1], b[1]) // CELL) + 2):
                        self.cells.setdefault((cx, cy), []).append((wi, a, b))

    def label(self, p, heading):
        best_named, best_any = (1e9, None), (1e9, None)
        for wi, a, b in self.cells.get((int(p[0] // CELL), int(p[1] // CELL)), []):
            d = seg_dist(p, a, b)
            # Favour segments running the same way we're travelling.
            score = d + abs(math.sin(math.atan2(b[1] - a[1], b[0] - a[0]) - heading)) * 12
            if self.ways[wi]["name"] and d <= NAMED_R and score < best_named[0]:
                best_named = (score, wi)
            if d <= ANY_R and score < best_any[0]:
                best_any = (score, wi)
        named, any_ = best_named[1], best_any[1]
        if named is not None and (any_ is None or self.ways[any_]["name"] or best_named[0] < best_any[0] + 6):
            return self.ways[named]["name"]
        if any_ is not None:
            way = self.ways[any_]
            return way["name"] or ("the path" if way["path"] else "the unnamed road")
        return "the path"


# ---------- Directions ----------

def stretches(samples, index):
    labels = [index.label(p, heading_at(samples, i, 2, 2)) for i, p in enumerate(samples)]
    window = 3
    smooth = []
    for i in range(len(labels)):
        near = labels[max(0, i - window): i + window + 1]
        smooth.append(max(set(near), key=near.count))

    uturns, last = set(), -99
    for i in range(4, len(samples) - 4):
        if abs(angle_between(heading_at(samples, i, 4, 0), heading_at(samples, i, 0, 4))) > 150 and i - last > 15:
            uturns.add(i)
            last = i

    runs = []
    for i, name in enumerate(smooth):
        if runs and runs[-1]["name"] == name and i not in uturns:
            runs[-1]["end"] = i
        else:
            runs.append({"name": name, "start": i, "end": i, "uturn": i in uturns})

    def length(r):
        return (r["end"] - r["start"] + 1) * STEP

    changed = True
    while changed:
        changed = False
        for j, r in enumerate(runs):
            nxt_uturn = j + 1 < len(runs) and runs[j + 1]["uturn"]
            if length(r) < MIN_RUN and len(runs) > 1 and not r["uturn"] and not nxt_uturn:
                if 0 < j < len(runs) - 1 and runs[j - 1]["name"] == runs[j + 1]["name"]:
                    runs[j - 1]["end"] = runs[j + 1]["end"]
                    del runs[j:j + 2]
                elif j > 0:
                    runs[j - 1]["end"] = r["end"]
                    del runs[j]
                else:
                    runs[j + 1]["start"] = r["start"]
                    del runs[j]
                changed = True
                break
        for j in range(len(runs) - 1, 0, -1):
            if runs[j]["name"] == runs[j - 1]["name"] and not runs[j]["uturn"]:
                runs[j - 1]["end"] = runs[j]["end"]
                del runs[j]
                changed = True

    def straight(i):
        return abs(angle_between(heading_at(samples, i, 5, 0), heading_at(samples, i, 0, 5))) < 35

    # Fold short unnamed connectors that run straight through a named trail or street.
    j = 1
    while j < len(runs) - 1:
        r, a, b = runs[j], runs[j - 1], runs[j + 1]
        if (r["name"] == "the path" and a["name"] == b["name"] and not r["uturn"] and not b["uturn"]
                and length(r) < 400 and straight(r["start"]) and straight(b["start"])):
            a["end"] = b["end"]
            del runs[j:j + 2]
        else:
            j += 1
    return runs, length


COMPASS = ["east", "northeast", "north", "northwest", "west", "southwest", "south", "southeast"]


def turn_phrase(degrees):
    a = abs(degrees)
    side = "left" if degrees > 0 else "right"
    if a < 25:
        return None
    if a < 55:
        return f"Bear {side}"
    if a < 135:
        return f"Turn {side}"
    if a < 165:
        return f"Turn sharp {side}"
    return "Turn around"


def fmt(metres):
    return f"{metres / 1000:.1f} km" if metres >= 950 else f"{max(10, round(metres / 10) * 10):.0f} m"


def build_directions(gpx_points):
    project = Projection(sum(p[0] for p in gpx_points) / len(gpx_points))
    samples = resample([project(*p) for p in gpx_points])
    index = WayIndex(fetch_ways(gpx_points), project)
    runs, length = stretches(samples, index)

    lines = []
    for j, r in enumerate(runs):
        span = fmt(length(r))
        if j == 0:
            h = math.degrees(heading_at(samples, r["start"], 0, 6))
            lines.append(f"Head {COMPASS[int(((h + 22.5) % 360) // 45)]} on {r['name']} ({span})")
        elif r["uturn"]:
            where = f"along {r['name']}" if r["name"] == runs[j - 1]["name"] else f"onto {r['name']}"
            lines.append(f"Turn around and head back {where} ({span})")
        else:
            phrase = turn_phrase(angle_between(heading_at(samples, r["start"], 5, 0), heading_at(samples, r["start"], 0, 5)))
            if phrase is None:
                lines.append(f"Continue onto {r['name']} ({span})")
            elif phrase == "Turn around":
                lines.append(f"Turn around on {r['name']} ({span})")
            else:
                lines.append(f"{phrase} onto {r['name']} ({span})")
    lines.append("Finish back at the start" if dist(samples[0], samples[-1]) < 150 else "Arrive at the finish")
    total_km = sum(length(r) for r in runs) / 1000
    return lines, total_km


# ---------- routes.js ----------

def load_routes():
    text = ROUTES_FILE.read_text()
    start = text.index("window.ROUTES = ") + len("window.ROUTES = ")
    end = text.rindex(";")
    return text[:start], json.loads(text[start:end])


def save_routes(header, routes):
    ROUTES_FILE.write_text(header + json.dumps(routes, indent=2, ensure_ascii=False) + ";\n")


def main(argv):
    args = [a for a in argv if not a.startswith("--")]
    if len(args) != 2:
        sys.exit(__doc__)
    route_id, gpx_path = args
    dry_run = "--dry-run" in argv

    header, routes = load_routes()
    route = next((r for r in routes if r["id"] == route_id), None)
    if route is None:
        ids = ", ".join(r["id"] for r in routes)
        sys.exit(f'No route with id "{route_id}" in routes.js. Add its entry first.\nExisting ids: {ids}')

    lines, total_km = build_directions(read_gpx(gpx_path))
    print(f"\n{route['name']}: {len(lines)} steps, {total_km:.2f} km along the drawn line"
          f" (routes.js says {route.get('km', '?')} km)\n")
    for i, line in enumerate(lines, 1):
        print(f"  {i}. {line}")

    if dry_run:
        print("\nDry run: routes.js was not changed.")
        return
    route["directions"] = lines
    route["gpx"] = publish_gpx(route, gpx_path)
    save_routes(header, routes)
    print(f"\nSaved to {ROUTES_FILE.name} and {route['gpx']}."
          " Check the directions on the map before publishing.")


def publish_gpx(route, gpx_path):
    name = html.escape(f"{route['name']} · RunScape")
    text = re.sub(r"<name>[^<]*</name>", f"<name>{name}</name>", Path(gpx_path).read_text())
    rel = GPX_DIR / f"{route['id']}.gpx"
    (ROOT / rel).parent.mkdir(parents=True, exist_ok=True)
    (ROOT / rel).write_text(text)
    return rel.as_posix()


if __name__ == "__main__":
    main(sys.argv[1:])
