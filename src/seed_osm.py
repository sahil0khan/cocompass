from __future__ import annotations
import argparse, json
from pathlib import Path
import requests
from .config import TALUK_CENTRES, TALUK_RADII_KM
from .utils import retry_request
ROOT=Path(__file__).resolve().parents[1]

MIRRORS=["https://overpass.kumi.systems/api/interpreter","https://overpass.private.coffee/api/interpreter","https://overpass-api.de/api/interpreter"]
def _post(q):
    last=None
    for url in MIRRORS:
        try:
            r=requests.post(url,data={"data":q},headers={"User-Agent":"cocompass-hackathon/1.0 (student project)","Accept":"application/json"},timeout=120)
            r.raise_for_status()
            try: r.json()
            except ValueError: raise RuntimeError("non-JSON body: "+r.text[:200].replace("\n"," "))
            return r
        except Exception as e:
            last=e; print("overpass mirror failed:",url,type(e).__name__,str(e)[:200])
    raise last

def query(taluk, dry_run=False):
    if dry_run: return {"elements":[]}
    lat,lng=TALUK_CENTRES[taluk]; radius=int(TALUK_RADII_KM[taluk]*1000)
    q=f'''[out:json][timeout:90];(nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|dentist)$"](around:{radius},{lat},{lng});nwr["healthcare"](around:{radius},{lat},{lng}););out center tags;'''
    path=ROOT/"data/raw/osm"/f"{taluk}.json"
    if path.exists(): return json.loads(path.read_text())
    data=retry_request(lambda: _post(q)).json()
    path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(data,indent=2)); return data

def normalise(taluk, data):
    rows=[]
    for item in data.get("elements",[]):
        tags=item.get("tags",{}); center=item.get("center",{})
        lat=item.get("lat",center.get("lat")); lng=item.get("lon",center.get("lon"))
        if not tags.get("name") or lat is None or lng is None: continue
        rows.append({"taluk":taluk,"name":tags.get("name"),"lat":lat,"lng":lng,"operator":tags.get("operator"),"operator_type":tags.get("operator:type"),"emergency":tags.get("emergency"),"phone":tags.get("phone"),"website":tags.get("website"),"osm_id":f"{item.get('type')}/{item.get('id')}","osm_tags":{key:tags.get(key) for key in ("amenity","healthcare","healthcare:speciality","beds","operator:type","emergency","name:kn") if tags.get(key) is not None},"tags":tags})
    return rows

def main():
    p=argparse.ArgumentParser(); p.add_argument("--limit",type=int); p.add_argument("--dry-run",action="store_true"); a=p.parse_args()
    if a.dry_run: return
    all_rows=[]
    for t in TALUK_CENTRES: all_rows.extend(normalise(t,query(t))[:a.limit] if a.limit else normalise(t,query(t)))
    path=ROOT/"data/raw/osm/seed.json"; path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(all_rows,indent=2))
if __name__ == "__main__": main()
