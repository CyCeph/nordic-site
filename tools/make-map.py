# Builds site/data/nordic-map.json, the outlines for the home page map, from Natural Earth's
# public-domain ne_50m_admin_0_countries.geojson (https://www.naturalearthdata.com/), and Svalbard and Bouvet Island
# from the ne_10m one, which is detailed enough to have Bouvet Island.
#   python -I tools/make-map.py path/to/ne_50m_admin_0_countries.geojson path/to/ne_10m_admin_0_countries.geojson
# Main map: Lambert azimuthal equal-area around 10°E 63°N, without Svalbard and Jan Mayen.
# Greenland, the Faroe Islands, Åland, Svalbard and Bouvet Island (in the South Atlantic) get their own boxes, at their own scale.
# The files count the last two as parts of Norway; osu! has them apart.
import json, math, sys
from pathlib import Path

CODES = {'NOR': 'NO', 'SWE': 'SE', 'FIN': 'FI', 'DNK': 'DK', 'ISL': 'IS', 'FRO': 'FO', 'GRL': 'GL', 'ALD': 'AX'}
INSETS = {'GL': (14, 14, 150, 298), 'FO': (14, 322, 205, 117), 'AX': (229, 322, 205, 117), 'SJ': (14, 449, 205, 117), 'BV': (229, 449, 205, 117)}  # x, y, w, h
MAIN = (180, 10, 600, 560)
OUT = Path(__file__).resolve().parent.parent / 'site' / 'data' / 'nordic-map.json'

def laea(lon, lat, lon0, lat0):
    l, p, l0, p0 = map(math.radians, (lon, lat, lon0, lat0))
    k = math.sqrt(2 / (1 + math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(l - l0)))
    return k * math.cos(p) * math.sin(l - l0), -k * (math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(l - l0))

def simplify(pts, tol):  # Douglas-Peucker
    if len(pts) < 3: return pts
    (ax, ay), (bx, by) = pts[0], pts[-1]
    dx, dy = bx - ax, by - ay
    norm = math.hypot(dx, dy)
    dist = (lambda x, y: abs(dy * (x - ax) - dx * (y - ay)) / norm) if norm else (lambda x, y: math.hypot(x - ax, y - ay))  # closed ring
    i, d = max(((i, dist(x, y)) for i, (x, y) in enumerate(pts[1:-1], 1)), key=lambda t: t[1])
    return simplify(pts[:i + 1], tol)[:-1] + simplify(pts[i:], tol) if d > tol else [pts[0], pts[-1]]

def area(pts):
    return abs(sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]))) / 2

def fit(rings, box, centre, min_area):
    proj = [[laea(lon, lat, *centre) for lon, lat in r] for r in rings]
    xs = [x for r in proj for x, _ in r]; ys = [y for r in proj for _, y in r]
    s = min(box[2] / (max(xs) - min(xs)), box[3] / (max(ys) - min(ys)))
    ox = box[0] + (box[2] - (max(xs) - min(xs)) * s) / 2 - min(xs) * s
    oy = box[1] + (box[3] - (max(ys) - min(ys)) * s) / 2 - min(ys) * s
    return [[(x * s + ox, y * s + oy) for x, y in r] for r in proj], (s, ox, oy)

def path(rings, tol=0.5, min_area=3):
    out = []
    for r in rings:
        r = simplify(r, tol)
        if len(r) < 4 or area(r) < min_area: continue
        out.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in r[:-1]) + 'Z')
    return ''.join(out)

def outer_rings(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [p[0] for p in polys]

def load(file):
    return {CODES[c]: outer_rings(f['geometry']) for f in json.load(open(file, encoding='utf8'))['features'] if (c := f['properties']['ADM0_A3']) in CODES}

rings, fine = load(sys.argv[1]), load(sys.argv[2])
rings['SJ'] = [r for r in fine['NO'] if min(lat for _, lat in r) > 76]  # without Bear Island and Jan Mayen, which would shrink the rest
rings['BV'] = [r for r in fine['NO'] if max(lat for _, lat in r) < 0]
rings['NO'] = [r for r in rings['NO'] if 50 < max(lat for _, lat in r) < 71.5 and min(lon for lon, _ in r) > -5]

main = ['NO', 'SE', 'FI', 'DK', 'IS', 'AX', 'FO']
fitted, (s, ox, oy) = fit([r for c in main for r in rings[c]], MAIN, (10, 63), 0)
paths, i = {}, 0
for c in main:
    n = len(rings[c]); paths[c] = fitted[i:i + n]; i += n
shapes = {c: path(paths[c]) for c in ['NO', 'SE', 'FI', 'DK', 'IS']}
spots = {}
for c in ['FO', 'AX']:  # too small to see here: a dot where they are, and a box of their own
    xs = [x for r in paths[c] for x, _ in r]; ys = [y for r in paths[c] for _, y in r]
    spots[c] = [round((min(xs) + max(xs)) / 2, 1), round((min(ys) + max(ys)) / 2, 1)]
insets = {}
for c, box in INSETS.items():
    lon = sum(lon for r in rings[c] for lon, _ in r) / sum(len(r) for r in rings[c])
    lat = sum(lat for r in rings[c] for _, lat in r) / sum(len(r) for r in rings[c])
    inset, _ = fit(rings[c], (box[0] + 8, box[1] + 8, box[2] - 16, box[3] - 46), (lon, lat), 0)  # the name goes under it
    insets[c] = {'box': box, 'd': path(inset, 0.6 if c == 'SJ' else 0.3, 0.6)}
OUT.write_text(json.dumps({'viewBox': '13 13 768 554', 'shapes': shapes, 'spots': spots, 'insets': insets,
                           'credit': 'Outlines: Natural Earth (public domain)'}, separators=(',', ':')), encoding='utf8')
print(OUT, OUT.stat().st_size, 'bytes')
