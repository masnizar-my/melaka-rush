#!/usr/bin/env python3
"""Convert raw OpenStreetMap (Overpass) data of central Melaka into a compact
game map: local metre coordinates, road graph, buildings, water, POIs.

Usage: python3 tools/build_map.py  (reads tools/raw/melaka.json,
writes public/data/melaka.json)

Map data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw', 'melaka.json')
OUT = os.path.join(HERE, '..', 'public', 'data', 'melaka.json')

S, N, W, E = 2.180, 2.215, 102.232, 102.268
LAT0, LON0 = (S + N) / 2, (W + E) / 2
KX = 111320.0 * math.cos(math.radians(LAT0))
KZ = 110574.0


def proj(lat, lon):
    # x = east, z = south (three.js: -z is north)
    return round((lon - LON0) * KX, 1), round(-(lat - LAT0) * KZ, 1)


XMIN, ZMAX = proj(S, W)
XMAX, ZMIN = proj(N, E)
PAD = 60


def inb(x, z, pad=0):
    return XMIN - pad <= x <= XMAX + pad and ZMIN - pad <= z <= ZMAX + pad


ROAD_W = {
    'trunk': 14, 'trunk_link': 8, 'primary': 12, 'primary_link': 8,
    'secondary': 10, 'secondary_link': 7, 'tertiary': 9, 'tertiary_link': 7,
    'unclassified': 7, 'residential': 7, 'living_street': 6, 'pedestrian': 6,
    'service': 5,
}
MAJOR = {'trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link', 'secondary_link'}

data = json.load(open(RAW))
els = data['elements']
rng = random.Random(1511)  # 1511: year Melaka fell to the Portuguese

nodes = {}        # osm id -> graph index
nxz = []          # flat x,z
edges = set()
roads = []
buildings = []
water = []
parks = []
coast = []
eats = []
fuels = []
sights = []
named_nodes = {}  # graph idx -> street name


def gnode(oid, x, z):
    if oid not in nodes:
        nodes[oid] = len(nxz) // 2
        nxz.extend([x, z])
    return nodes[oid]


def area(pts):
    a = 0
    for i in range(0, len(pts), 2):
        j = (i + 2) % len(pts)
        a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]
    return a / 2


for e in els:
    t = e.get('tags', {})
    if e['type'] == 'way' and 'highway' in t:
        hw = t['highway']
        geo = e['geometry']
        pts = [proj(g['lat'], g['lon']) for g in geo]
        if not any(inb(x, z, PAD) for x, z in pts):
            continue
        if t.get('area') == 'yes':
            continue
        flat = [c for p in pts for c in p]
        idx = [gnode(oid, x, z) for oid, (x, z) in zip(e['nodes'], pts)]
        for a, b in zip(idx, idx[1:]):
            if a != b:
                edges.add((min(a, b), max(a, b), 1 if hw in MAJOR else 0))
        name = t.get('name', '')
        if name and hw in ('residential', 'unclassified', 'tertiary', 'secondary', 'living_street', 'primary'):
            for i in idx:
                named_nodes[i] = name
        roads.append({'t': hw, 'w': ROAD_W.get(hw, 6), 'n': name,
                      'b': 1 if t.get('bridge') in ('yes', 'viaduct') else 0, 'p': flat})
    elif e['type'] == 'way' and 'building' in t:
        if t['building'] in ('roof', 'construction'):
            continue
        pts = [proj(g['lat'], g['lon']) for g in e['geometry']]
        if len(pts) < 4 or not all(inb(x, z) for x, z in pts):
            continue
        pts = pts[:-1] if pts[0] == pts[-1] else pts
        flat = [c for p in pts for c in p]
        a = area(flat)
        if abs(a) < 12:
            continue
        if a < 0:  # make counter-clockwise in x/z screen space consistently
            pts = pts[::-1]
            flat = [c for p in pts for c in p]
        h = None
        try:
            if 'height' in t:
                h = float(str(t['height']).split()[0])
            elif 'building:levels' in t:
                h = float(t['building:levels']) * 3.3
        except ValueError:
            h = None
        if h is None:
            big = abs(a) > 1500
            h = rng.choice([6.5, 7, 8, 9.5, 10]) if not big else rng.choice([10, 13, 16, 20, 26])
        buildings.append({'h': round(min(h, 120), 1), 'p': flat})
    elif e['type'] == 'way' and (t.get('natural') == 'water' or t.get('leisure') == 'park'):
        pts = [proj(g['lat'], g['lon']) for g in e['geometry']]
        flat = [c for p in pts for c in p]
        (water if t.get('natural') == 'water' else parks).append(flat)
    elif e['type'] == 'way' and t.get('natural') == 'coastline':
        coast.append([proj(g['lat'], g['lon']) for g in e['geometry']])
    elif t.get('amenity') == 'fuel':
        if e['type'] == 'node':
            x, z = proj(e['lat'], e['lon'])
        else:
            g = e['geometry']
            x, z = proj(sum(p['lat'] for p in g) / len(g), sum(p['lon'] for p in g) / len(g))
        if inb(x, z, -40):
            fuels.append({'n': t.get('brand') or t.get('name') or 'Stesen Minyak', 'x': x, 'z': z})
    elif e['type'] == 'node' and t.get('amenity') in ('restaurant', 'fast_food', 'cafe', 'food_court'):
        x, z = proj(e['lat'], e['lon'])
        if t.get('name') and inb(x, z, -30):
            eats.append({'n': t['name'], 'k': t['amenity'], 'c': t.get('cuisine', ''), 'x': x, 'z': z})
    elif e['type'] == 'node' and t.get('tourism') in ('attraction', 'museum', 'hotel'):
        x, z = proj(e['lat'], e['lon'])
        if t.get('name') and inb(x, z, -30):
            sights.append({'n': t['name'], 'k': t['tourism'], 'x': x, 'z': z})

# ---- sea polygon from coastline chain (land on the left of the way) ----
segs = [s for s in coast]
chains = []
while segs:
    c = segs.pop(0)
    if c[0] == c[-1]:
        chains.append(('closed', c))
        continue
    grown = True
    while grown:
        grown = False
        for s in segs:
            if s[0] == c[-1]:
                c = c + s[1:]; segs.remove(s); grown = True; break
            if s[-1] == c[0]:
                c = s[:-1] + c; segs.remove(s); grown = True; break
    chains.append(('open', c))
sea = []
islands = []
for kind, c in chains:
    if kind == 'closed':
        if any(inb(x, z, 400) for x, z in c):
            islands.append([v for p in c for v in p])
    else:
        # keep only the chain that crosses our area, close it far to the south
        if not any(inb(x, z, 200) for x, z in c):
            continue
        far = ZMAX + 3000
        poly = c + [(c[-1][0], far), (c[0][0], far)]
        sea.append([v for p in poly for v in p])

# ---- graph & snapping ----
nn = len(nxz) // 2
adj = [[] for _ in range(nn)]
for a, b, m in edges:
    adj[a].append(b); adj[b].append(a)

# Largest connected component only, so every order is reachable
comp = [-1] * nn
best, bestc = 0, 0
cid = 0
for s in range(nn):
    if comp[s] >= 0:
        continue
    stack = [s]; comp[s] = cid; size = 0
    while stack:
        u = stack.pop(); size += 1
        for v in adj[u]:
            if comp[v] < 0:
                comp[v] = cid; stack.append(v)
    if size > best:
        best, bestc = size, cid
    cid += 1
main = [comp[i] == bestc and inb(nxz[2 * i], nxz[2 * i + 1], 0) for i in range(nn)]

CELL = 40
grid = {}
for i in range(nn):
    if main[i]:
        grid.setdefault((int(nxz[2 * i] // CELL), int(nxz[2 * i + 1] // CELL)), []).append(i)


def nearest(x, z, maxr=4):
    cx, cz = int(x // CELL), int(z // CELL)
    bi, bd = -1, 1e18
    for r in range(maxr + 1):
        for gx in range(cx - r, cx + r + 1):
            for gz in range(cz - r, cz + r + 1):
                for i in grid.get((gx, gz), []):
                    d = (nxz[2 * i] - x) ** 2 + (nxz[2 * i + 1] - z) ** 2
                    if d < bd:
                        bd, bi = d, i
        if bi >= 0 and r >= 1:
            break
    return bi, math.sqrt(bd)


def snap(lst):
    out = []
    for p in lst:
        i, d = nearest(p['x'], p['z'])
        if i >= 0 and d < 90:
            p['g'] = i
            out.append(p)
    return out


eats = snap(eats)
fuels = snap(fuels)
sights = snap(sights)

# customer drop-off candidates: named streets inside the main component
drops = [[i, n] for i, n in named_nodes.items() if main[i]]
rng.shuffle(drops)
drops = drops[:1600]

spawn, _ = nearest(*proj(2.19420, 102.24920))

out = {
    'attribution': 'Map data (c) OpenStreetMap contributors, ODbL',
    'bounds': [XMIN, ZMIN, XMAX, ZMAX],
    'origin': [LAT0, LON0],
    'nodes': nxz,
    'edges': [v for a, b, m in sorted(edges) for v in (a, b, m)],
    'main': [1 if m else 0 for m in main],
    'roads': roads,
    'buildings': buildings,
    'water': water,
    'parks': parks,
    'sea': sea,
    'islands': islands,
    'eats': eats,
    'fuels': fuels,
    'sights': sights,
    'drops': drops,
    'spawn': spawn,
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w') as f:
    json.dump(out, f, separators=(',', ':'))
print('nodes', nn, 'edges', len(edges), 'main', sum(main), 'roads', len(roads), 'buildings', len(buildings),
      'eats', len(eats), 'fuels', len(fuels), 'sights', len(sights), 'drops', len(drops),
      'sea', len(sea), 'islands', len(islands), 'bounds', XMIN, ZMIN, XMAX, ZMAX,
      'size KB', os.path.getsize(OUT) // 1024)
