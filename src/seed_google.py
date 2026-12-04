from __future__ import annotations
import argparse, json, time
from pathlib import Path
import requests
from .config import GOOGLE_NEW_QUERIES, GOOGLE_QUERIES, SETTINGS, TALUK_CENTRES, TALUK_RADII_KM
from .utils import retry_request, today

FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber,places.websiteUri,places.types,places.primaryType,places.businessStatus,places.regularOpeningHours"
ROOT = Path(__file__).resolve().parents[1]

def verify_centres():
    """Resolve the two human-provided centre names once per run, without logging keys."""
    if not SETTINGS.google_maps_api_key: return
    for taluk in TALUK_CENTRES:
        cache=ROOT/"data/raw/google"/f"geocode-{taluk}.json"
        try:
            if cache.exists(): payload=json.loads(cache.read_text())
            else:
                response=retry_request(lambda: requests.get("https://maps.googleapis.com/maps/api/geocode/json",params={"address":f"{taluk}, Karnataka, India","key":SETTINGS.google_maps_api_key},timeout=10)); payload=response.json(); cache.parent.mkdir(parents=True,exist_ok=True); cache.write_text(json.dumps(payload))
            location=payload.get("results",[])[0].get("geometry",{}).get("location",{})
            if "lat" in location and "lng" in location: TALUK_CENTRES[taluk]=(location["lat"],location["lng"])
        except (IndexError, KeyError, requests.RequestException, ValueError):
            continue

def search(taluk, query, limit=None, dry_run=False):
    if dry_run: return []
    if not SETTINGS.google_maps_api_key: raise RuntimeError("GOOGLE_MAPS_API_KEY is not configured")
    cache = ROOT / "data/raw/google" / f"{taluk}-{query.replace(' ', '_')}.json"
    if cache.exists(): return json.loads(cache.read_text())
    url = "https://places.googleapis.com/v1/places:searchText"
    headers = {"Content-Type":"application/json", "X-Goog-Api-Key":SETTINGS.google_maps_api_key, "X-Goog-FieldMask":FIELDS}
    body = {"textQuery": query, "locationBias":{"circle":{"center":{"latitude":TALUK_CENTRES[taluk][0],"longitude":TALUK_CENTRES[taluk][1]},"radius":TALUK_RADII_KM[taluk]*1000}}}
    found=[]; token=None
    while True:
        if token: body["pageToken"] = token; time.sleep(2)
        response = retry_request(lambda: requests.post(url, headers=headers, json=body, timeout=15))
        payload=response.json(); found.extend(payload.get("places", []))
        token=payload.get("nextPageToken")
        if not token or (limit and len(found)>=limit): break
    cache.parent.mkdir(parents=True, exist_ok=True); cache.write_text(json.dumps(found, indent=2))
    return found[:limit] if limit else found

def main():
    parser=argparse.ArgumentParser(); parser.add_argument("--limit",type=int); parser.add_argument("--dry-run",action="store_true"); parser.add_argument("--only-new-queries",action="store_true"); args=parser.parse_args()
    if args.dry_run: return
    verify_centres()
    existing_path=ROOT/"data/raw/google/seed.json"; all_records=json.loads(existing_path.read_text()) if args.only_new_queries and existing_path.exists() else []; seen={record.get("place",{}).get("id") for record in all_records}
    for taluk in TALUK_CENTRES:
        queries = GOOGLE_NEW_QUERIES if args.only_new_queries else GOOGLE_QUERIES + GOOGLE_NEW_QUERIES
        for query in queries:
            for place in search(taluk,query,args.limit):
                if place.get("businessStatus","OPERATIONAL") != "OPERATIONAL" or place.get("id") in seen: continue
                seen.add(place.get("id")); all_records.append({"taluk":taluk,"query":query,"place":place,"google_types":place.get("types", []),"google_primary_type":place.get("primaryType"),"retrieved_on":today()})
    out=ROOT/"data/raw/google/seed.json"; out.parent.mkdir(parents=True,exist_ok=True); out.write_text(json.dumps(all_records,indent=2))
if __name__ == "__main__": main()
