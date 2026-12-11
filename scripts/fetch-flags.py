#!/usr/bin/env python3
"""Fetch era-accurate flags from Wikidata/Wikimedia Commons for scenario countries.

Usage: python3 scripts/fetch-flags.py names.json
  names.json = {"Country name": [scenarioYear, ...], ...}
  (generate it with `FLAG_DUMP=/tmp/names.json bunx vitest run src/game/flagCoverage.test.ts`)

For every name it finds the Wikidata entity that existed in the scenario year, reads its
flag statements (P41) with their start/end qualifiers, downloads each SVG once, uploads it
with `lovable-assets` into src/assets/flags/wm_*.asset.json and rewrites
src/game/flags.data.ts. Existing entries are kept, so re-running only adds new countries.
Put an entity ID in OVERRIDES when name search picks the wrong thing.
"""
import hashlib, json, os, re, subprocess, sys, time, urllib.parse, urllib.request

UA = "ConquestFlagFetcher/1.0 (Lovable game asset build)"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "src/game/flags.data.ts")
ASSETS = os.path.join(ROOT, "src/assets/flags")

# Name -> Wikidata entity, when the plain name search is ambiguous.
OVERRIDES = {
    "Confederacy": "Q81931", "Prussia": "Q27306", "Persia": "Q794", "Siam": "Q869", "Burma": "Q836",
    "Georgia": "Q230", "Habsburg Empire": "Q131964", "Habsburg Monarchy": "Q153136", "Russian Empire": "Q34266",
    "Ottoman Empire": "Q12560", "Qing Empire": "Q8733", "Joseon": "Q28179", "Mongol Empire": "Q12557", "Byzantine Empire": "Q12544", "Roman Empire": "Q2277", "Holy Roman Empire": "Q12548",
    "Republic of China": "Q13426199", "Dutch Republic": "Q170072", "Austria-Hungary": "Q28513", "Kingdom of Hungary": "Q171150",
    "Polish-Lithuanian Commonwealth": "Q172107", "Naples": "Q173065", "Sardinia": "Q165154", "Bavaria": "Q154195",
    "Saxony": "Q153015", "Hanover": "Q164079", "Switzerland": "Q39", "Papal States": "Q170174",
    "Moldavia": "Q10957559", "Wallachia": "Q171393", "Castile": "Q217196", "Aragon": "Q199442", "Venice": "Q4948", "Tibet": "Q17252", "Novgorod": "Q151536", "Song China": "Q7462", "Egypt": "Q79", "Yemen": "Q805", "Saudi Arabia": "Q851", "Iran": "Q794", "Greece": "Q41", "Hungary": "Q28",
    "Austria": "Q40", "Iraq": "Q796", "Libya": "Q1016", "Ethiopia": "Q115", "Washington": "Q1223", "New York": "Q1384",
    "Spain": "Q29", "Spanish Empire": "Q80702", "Portuguese Empire": "Q200464", "Dutch Empire": "Q170072",
    "French Empire": "Q71084", "Belgian Empire": "Q31", "Canada": "Q16", "Mexico": "Q96",
    "China": "Q13426199", "Ireland": "Q27", "Scotland": "Q22", "England": "Q21", "Wales": "Q25", "Northern Ireland": "Q26",
    "Japan": "Q17", "Portugal": "Q45", "Poland": "Q36", "Serbia": "Q403", "Bulgaria": "Q219", "Romania": "Q218",
    "Montenegro": "Q236", "Norway": "Q20", "Denmark": "Q35", "Sweden": "Q34", "Afghanistan": "Q889",
    "North Vietnam": "Q172640", "South Vietnam": "Q180573", "East Germany": "Q16957", "Yugoslavia": "Q36704",
    "Czechoslovakia": "Q33946", "United Arab Republic": "Q170468", "Tanganyika": "Q431731", "Upper Volta": "Q965",
    "Dahomey": "Q962", "Haiti": "Q790", "Thailand": "Q869", "Mongolia": "Q711", "Bhutan": "Q917", "Nepal": "Q837",
    "Albania": "Q222", "Oman": "Q842", "Muscat and Oman": "Q842", "Lithuania": "Q37", "Latvia": "Q211", "Estonia": "Q191",
    "Indochina": "Q185682", "Dutch East Indies": "Q188161", "Armenia": "Q399", "Morocco": "Q1028", "Syria": "Q858", "Tonga": "Q678",
}

# Never ship these: outlawed / hate symbols are replaced by the generated fallback.
BANNED = re.compile(r"swastika|nazi|Germany_\(1935|1933[–-]1945", re.I)

def get(url):
    for attempt in range(5):
        time.sleep(0.4)
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception as e:  # rate limits: back off and retry
            time.sleep(5 + attempt * 10)
            last = e
    raise last

def api(params):
    return json.loads(get("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode({**params, "format": "json"})))

def year(snak):
    try:
        t = snak["datavalue"]["value"]["time"]
        y = int(re.match(r"([+-]\d+)", t).group(1))
        return y
    except Exception:
        return None

def claim_year(ent, prop):
    for c in ent.get("claims", {}).get(prop, []):
        y = year(c["mainsnak"])
        if y is not None:
            return y
    return None

def flags_of(ent):
    out = []
    for c in ent.get("claims", {}).get("P41", []):
        if c.get("rank") == "deprecated":
            continue
        file = c["mainsnak"].get("datavalue", {}).get("value")
        if not file or BANNED.search(file):
            continue
        q = c.get("qualifiers", {})
        a = next((year(s) for s in q.get("P580", []) if year(s) is not None), None)
        b = next((year(s) for s in q.get("P582", []) if year(s) is not None), None)
        out.append((file, a, b, c.get("rank") == "preferred"))
    return out

def pick(ent, yr):
    fl = flags_of(ent)
    hits = [f for f in fl if (f[1] is None or f[1] <= yr) and (f[2] is None or yr < f[2])]
    dated = [f for f in hits if f[1] is not None or f[2] is not None]
    pool = dated or [f for f in hits if f[3]] or hits
    return pool[0] if pool else None

def existed(ent, yr):
    a, b = claim_year(ent, "P571"), claim_year(ent, "P576")
    return (a is None or a <= yr + 1) and (b is None or yr <= b)

# Validation: auto-matched items must be a state/polity/region type, not a person, ship or film.
POLITY = {"Q6256","Q3624078","Q3024240","Q1250464","Q417175","Q48349","Q28171280","Q7275","Q107390","Q35657","Q1520223","Q133442","Q15634554","Q1763527","Q10711424","Q164950","Q2577883","Q859563","Q1371288","Q512187","Q3685463","Q34876","Q5119","Q515","Q1048835","Q4204501","Q99541706","Q170156","Q50068795"}
def sovereignish(ent):
    return any(c["mainsnak"].get("datavalue", {}).get("value", {}).get("id") in POLITY for c in ent.get("claims", {}).get("P31", []))

def entities(ids):
    out = {}
    ids = list(ids)
    for i in range(0, len(ids), 50):
        out.update(api({"action": "wbgetentities", "ids": "|".join(ids[i:i + 50]), "props": "claims"})["entities"])
    return out

def resolve(name, years):
    """Returns {year: (file, from, to)} for the entity matching the name."""
    if name in OVERRIDES:
        cands = [OVERRIDES[name]]
    else:
        res = api({"action": "wbsearchentities", "search": name, "language": "en", "limit": 6, "type": "item"})
        cands = [r["id"] for r in res.get("search", []) if r.get("display", {}).get("label", {}).get("value", "").lower() == name.lower()]
    if not cands:
        return {}
    ents = entities(cands)
    found = {}
    for yr in years:
        for qid in cands:
            ent = ents.get(qid, {})
            if not ent.get("claims", {}).get("P41"):
                continue
            if name not in OVERRIDES and (not existed(ent, yr) or not sovereignish(ent)):
                continue
            f = pick(ent, yr)
            if f:
                found[yr] = f
                break
    return found

def key_for(file):
    return "wm_" + re.sub(r"[^A-Za-z0-9]+", "_", os.path.splitext(file)[0]).strip("_")[:80]

def upload(file):
    key = key_for(file)
    pointer = os.path.join(ASSETS, key + ".svg.asset.json")
    if os.path.exists(pointer):
        return key
    name = file.replace(" ", "_")
    h = hashlib.md5(name.encode()).hexdigest()
    raw = get(f"https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{urllib.parse.quote(name)}")
    if len(raw) > 600_000:  # oversized heraldry would stall map rendering
        return None
    tmp = "/tmp/flagdl_" + key + ".svg"
    open(tmp, "wb").write(raw)
    out = subprocess.run(["lovable-assets", "create", "--file", tmp, "--filename", key + ".svg"], capture_output=True, text=True)
    if out.returncode != 0:
        print("upload failed", file, out.stderr[:200], file=sys.stderr)
        return None
    open(pointer, "w").write(out.stdout)
    return key

def load_existing():
    if not os.path.exists(DATA):
        return {}, {}
    text = open(DATA).read()
    m = re.search(r"/\*JSON(.*?)JSON\*/", text, re.S)
    if not m:
        return {}, {}
    d = json.loads(m.group(1))
    return d.get("flags", {}), d.get("sources", {})

def write(flags, sources):
    blob = json.dumps({"flags": flags, "sources": sources}, ensure_ascii=False, sort_keys=True)
    os.makedirs(os.path.dirname(DATA), exist_ok=True)
    open(DATA, "w").write(
        "// GENERATED by scripts/fetch-flags.py from Wikidata (P41 flag statements) and Wikimedia Commons.\n"
        "// Each name maps to [fromYear, toYear, assetKey] ranges; years are exclusive at the end.\n"
        "// Sources: every asset key maps to its Commons file (see the file page for its licence).\n"
        "/*JSON" + blob + "JSON*/\n"
        "export const WIKI_FLAGS: Record<string, [number, number, string][]> = " + json.dumps(flags, ensure_ascii=False, sort_keys=True) + ";\n"
        "export const WIKI_FLAG_SOURCES: Record<string, string> = " + json.dumps(sources, ensure_ascii=False, sort_keys=True) + ";\n"
    )

def main():
    names = json.load(open(sys.argv[1]))
    if len(sys.argv) > 3:  # small batches: names.json START END
        names = dict(list(names.items())[int(sys.argv[2]):int(sys.argv[3])])
    flags, sources = load_existing()
    for i, (name, years) in enumerate(names.items()):
        todo = [y for y in years if not any(a <= y < b for a, b, _ in flags.get(name, []))]
        if not todo:
            continue
        try:
            found = resolve(name, todo)
        except Exception as e:
            print("skip", name, e, file=sys.stderr)
            continue
        for yr, (file, a, b, _) in found.items():
            key = upload(file)
            if not key:
                continue
            sources[key] = "https://commons.wikimedia.org/wiki/File:" + file.replace(" ", "_")
            rng = [a if a is not None else -9999, b if b is not None else 9999, key]
            if rng not in flags.setdefault(name, []):
                flags[name].append(rng)
        if i % 20 == 0:
            write(flags, sources)
            print(i, name, file=sys.stderr)
    write(flags, sources)
    print("done", len(flags), "names", len(sources), "files")

if __name__ == "__main__":
    main()
