from __future__ import annotations
import argparse, json
from pathlib import Path
import requests
from .config import TALUK_CENTRES, TALUK_RADII_KM
from .utils import retry_request
ROOT=Path(__file__).resolve().parents[1]

def query(taluk, dry_run=False):
    if dry_run: return {"elements":[]}
    lat,lng=TALUK_CENTRES[taluk]; radius=int(TALUK_RADII_KM[taluk]*1000)
    q=f'''[out:json][timeout:30];(nwr["amenity"~"^(hospital|clinic|doctors)$"](around:{radius},{lat},{lng});nwr["healthcare"](around:{radius},{lat},{lng}););out center tags;'''
    path=ROOT/"data/raw/osm"/f"{taluk}.json"
    if path.exists(): return json.loads(path.read_text())
    data=retry_request(lambda: requests.post("https://overpass-api.de/api/interpreter",data=q,timeout=45)).json()
    path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(data,indent=2)); return data

def normalise(taluk, data):
    rows=[]
    for item in data.get("elements",[]):
        tags=item.get("tags",{}); center=item.get("center",{})
        lat=item.get("lat",center.get("lat")); lng=item.get("lon",center.get("lon"))
        if not tags.get("name") or lat is None or lng is None: continue
        rows.append({"taluk":taluk,"name":tags.get("name"),"lat":lat,"lng":lng,"operator":tags.get("operator"),"operator_type":tags.get("operator:type"),"emergency":tags.get("emergency"),"phone":tags.get("phone"),"website":tags.get("website"),"osm_id":f"{item.get('type')}/{item.get('id')}","tags":tags})
    return rows

def main():
    p=argparse.ArgumentParser(); p.add_argument("--limit",type=int); p.add_argument("--dry-run",action="store_true"); a=p.parse_args()
    if a.dry_run: return
    all_rows=[]
    for t in TALUK_CENTRES: all_rows.extend(normalise(t,query(t))[:a.limit] if a.limit else normalise(t,query(t)))
    path=ROOT/"data/raw/osm/seed.json"; path.parent.mkdir(parents=True,exist_ok=True); path.write_text(json.dumps(all_rows,indent=2))
if __name__ == "__main__": main()
