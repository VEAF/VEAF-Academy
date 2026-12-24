"""Adds roads, power lines, towns and summits around an airfield to its map, from OpenStreetMap.

Usage, from the root of the repository (needs uv and an Internet connection):

    uv run tools/map/make_map.py kobuleti

The coastline and the rivers of the file stay as they are. The data is © OpenStreetMap contributors, ODbL 1.0.
"""
# /// script
# requires-python = ">=3.12"
# ///

from __future__ import annotations

import json
import math
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OVERPASS = "https://overpass-api.de/api/interpreter"
# An arrival begins at 15 NM.
AROUND_KM = 32
# Metres lost when a line is simplified: about two pixels on the widest view.
DETAIL_M = 80
# One summit at most, the highest one, in each square of this side.
SUMMIT_KM = 5
# The same for the villages, with the most populated one.
VILLAGE_KM = 4
FT = 0.3048


def fetch(lat: float, lon: float) -> list[dict]:
    around = f"(around:{AROUND_KM * 1000},{lat},{lon})"
    query = f"""[out:json][timeout:90];
    (way["highway"~"^(motorway|trunk|primary|secondary)$"]{around};
     way["power"="line"]{around};
     node["place"~"^(city|town|village)$"]{around};
     node["natural"="peak"]["ele"]{around};);
    out geom;"""
    request = urllib.request.Request(
        OVERPASS, urllib.parse.urlencode({"data": query}).encode(), {"User-Agent": "flight-training-map/1.0"}
    )
    with urllib.request.urlopen(request, timeout=120) as answer:
        return json.load(answer)["elements"]


class Local:
    """Metres from the airfield."""

    def __init__(self, lat: float, lon: float) -> None:
        self.lat, self.lon, self.cos = lat, lon, math.cos(math.radians(lat))

    def __call__(self, p: tuple[float, float]) -> tuple[float, float]:
        return (p[1] - self.lon) * 111_320 * self.cos, (p[0] - self.lat) * 111_120


def simplify(line: list, local: Local) -> list:
    """Douglas-Peucker."""
    if len(line) < 3:
        return line
    (ax, ay), (bx, by) = local(line[0]), local(line[-1])
    length = math.hypot(bx - ax, by - ay)

    def off(p: tuple[float, float]) -> float:
        x, y = local(p)
        if length == 0:
            return math.hypot(x - ax, y - ay)
        t = min(max(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length**2, 0), 1)
        return math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))

    far = max(range(1, len(line) - 1), key=lambda i: off(line[i]))
    if off(line[far]) <= DETAIL_M:
        return [line[0], line[-1]]
    return simplify(line[: far + 1], local)[:-1] + simplify(line[far:], local)


def join(lines: list[list]) -> list[list]:
    """OpenStreetMap cuts a road at each change of its description: put the pieces end to end again."""
    lines = [list(x) for x in lines]
    ends: dict = {}
    out = []
    for line in lines:
        while True:
            for end in (line[0], line[-1]):
                other = ends.pop(end, None)
                if other is None:
                    continue
                ends.pop(other[0] if other[-1] == end else other[-1], None)
                out.remove(other)
                a = other if other[-1] == end else other[::-1]
                b = line if line[0] == end else line[::-1]
                line = a + b[1:]
                break
            else:
                break
        if line[0] != line[-1] and line[0] not in ends and line[-1] not in ends:
            ends[line[0]] = ends[line[-1]] = line
        out.append(line)
    return out


def lines_of(elements: list[dict], local: Local) -> list[list]:
    pieces = [[(p["lat"], p["lon"]) for p in x["geometry"]] for x in elements]
    drawn = [simplify(x, local) for x in join(pieces)]
    long = [x for x in drawn if sum(math.dist(local(a), local(b)) for a, b in zip(x, x[1:])) > 500]
    return [[[round(a, 4), round(b, 4)] for a, b in x] for x in long]


def feet(text: str) -> int | None:
    try:
        return round(float(text.replace("m", "").replace(",", ".")) / FT)
    except ValueError:
        return None


def main() -> None:
    name = sys.argv[1]
    field = json.loads((ROOT / f"src/data/airfields/{name}.json").read_text(encoding="utf-8"))
    ends = field["runway"]["value"]["ends"]
    lat, lon = (sum(x[k] for x in ends) / 2 for k in ("lat", "lon"))
    local = Local(lat, lon)
    found = fetch(lat, lon)
    tagged = lambda key, *values: [x for x in found if x.get("tags", {}).get(key) in values]

    towns = []
    for x in tagged("place", "city", "town", "village"):
        tags = x["tags"]
        label = tags.get("name:en") or tags.get("int_name")
        # A village without a name in our alphabet is not worth a dot.
        if label:
            people = int("".join(filter(str.isdigit, tags.get("population", ""))) or 0)
            towns.append((tags["place"] == "village", -people, label, round(x["lat"], 4), round(x["lon"], 4)))
    towns.sort()
    kept: dict = {}
    for town in towns:
        square = tuple(math.floor(v / 1000 / VILLAGE_KM) for v in local(town[3:]))
        if town[2] not in [x[2] for x in kept.values()]:
            kept.setdefault(square if town[0] else town[2], town)
    summits: dict = {}
    for x in tagged("natural", "peak"):
        ft = feet(x["tags"]["ele"])
        if ft:
            square = tuple(math.floor(v / 1000 / SUMMIT_KM) for v in local((x["lat"], x["lon"])))
            summits[square] = max(summits.get(square, (0,)), (ft, round(x["lat"], 4), round(x["lon"], 4)))

    path = ROOT / f"src/data/maps/{name}.json"
    drawn = json.loads(path.read_text(encoding="utf-8"))
    drawn["roads"] = lines_of(tagged("highway", "motorway", "trunk", "primary", "secondary"), local)
    drawn["powerLines"] = lines_of(tagged("power", "line"), local)
    drawn["towns"] = [{"name": n, "lat": a, "lon": b, **({"small": True} if s else {})} for s, _, n, a, b in kept.values()]
    drawn["summits"] = [{"ft": f, "lat": a, "lon": b} for f, a, b in sorted(summits.values(), reverse=True)]
    path.write_text(json.dumps(drawn, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(path.stat().st_size // 1000, "kB:", {k: len(drawn[k]) for k in ("roads", "powerLines", "towns", "summits")})


if __name__ == "__main__":
    main()
