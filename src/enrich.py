from __future__ import annotations
import argparse, json, re
from pathlib import Path
from urllib.parse import urlparse
from urllib import robotparser
import requests
from bs4 import BeautifulSoup
from .config import SETTINGS
from .utils import now_iso, read_json, write_json
ROOT=Path(__file__).resolve().parents[1]
FIELDS=("level","ownership","emergency_24x7","ambulance","specialties","schemes_accepted","consult_fee_inr","opening_hours_note")
SYSTEM="Extract only facts explicitly stated in the provided text. If a fact is not stated, return null. Never infer emergency services, fees, or scheme coverage from the facility's size or name. For every non-null field include a short verbatim evidence quote from the text. Return JSON only."
def evidence_present(quote,text): return bool(quote) and quote.casefold() in text.casefold()
def page_text(url):
    parsed=urlparse(url); robots=robotparser.RobotFileParser(f"{parsed.scheme}://{parsed.netloc}/robots.txt")
    try: robots.read()
    except Exception: pass
    if not robots.can_fetch("facility-data/1.0", url): raise PermissionError("robots.txt disallows retrieval")
    response=requests.get(url,timeout=10,headers={"User-Agent":"facility-data/1.0"}); response.raise_for_status(); return BeautifulSoup(response.text,"html.parser").get_text(" ",strip=True)[:20000]
def call_llm(text):
    payload={"model":SETTINGS.llm_model,"temperature":0,"response_format":{"type":"json_object"},"messages":[{"role":"system","content":SYSTEM},{"role":"user","content":text}]}
    for attempt in range(2):
        r=requests.post(SETTINGS.llm_base_url.rstrip("/")+"/chat/completions",headers={"Authorization":f"Bearer {SETTINGS.llm_api_key}"},json=payload,timeout=30); r.raise_for_status()
        try: return json.loads(r.json()["choices"][0]["message"]["content"])
        except (KeyError, TypeError, json.JSONDecodeError):
            if attempt == 1: raise

def explicit_level(name):
    patterns=((r"\bprimary health centre\b|\bphc\b","PHC"),(r"\bcommunity health centre\b|\bchc\b","CHC"),(r"\bdistrict hospital\b","district_hospital"),(r"\btaluk hospital\b","taluk_hospital"))
    for pattern, level in patterns:
        if re.search(pattern,name,re.I): return level
    return None
def accept(result,text,record):
    flags=record["data_quality"]["flags"]
    for field in FIELDS:
        value=result.get(field); quote=result.get(f"{field}_evidence") or result.get("evidence",{}).get(field)
        if value is None: continue
        if not evidence_present(quote,text): flags.append("evidence_not_found"); continue
        if not record["data_quality"]["verified"]: record[field]=value
        for s in record["sources"]:
            if s["type"]=="website": s["evidence"]=(s["evidence"] or "") + f" {field}: {quote}"
def main():
    p=argparse.ArgumentParser(); p.add_argument("--limit",type=int); a=p.parse_args(); records=read_json(ROOT/"data/processed/facilities.json",[])
    for r in records[:a.limit] if a.limit else records:
        if r.get("level") is None: r["level"]=explicit_level(r["name"])
        if not r.get("website"): r["data_quality"]["flags"].append("no_source"); continue
        try:
            text=page_text(r["website"]); r["sources"].append({"type":"website","url":r["website"],"retrieved_on":now_iso()[:10],"evidence":None})
            result=call_llm(text); accept(result,text,r)
        except Exception: r["data_quality"]["flags"].append("enrichment_failed")
        r["updated_at"]=now_iso()
    write_json(ROOT/"data/processed/facilities.json",records)
if __name__ == "__main__": main()
