from __future__ import annotations

import hashlib
import math
import re
import time
import unicodedata
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()

def today() -> str:
    return date.today().isoformat()

def distance_km(a_lat: float, a_lng: float, b_lat: float, b_lng: float) -> float:
    radius = 6371.0088
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = math.radians(b_lat-a_lat), math.radians(b_lng-a_lng)
    h = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * radius * math.asin(math.sqrt(h))

def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", value)).strip("-") or "facility"

def stable_id(taluk: str, name: str, key: str = "") -> str:
    digest = hashlib.sha1(f"{taluk}|{name}|{key}".encode()).hexdigest()[:6]
    return f"{taluk}-{slugify(name)}-{digest}"

def retry_request(request_fn, attempts: int = 3, backoff: float = 1.0):
    last = None
    for index in range(attempts):
        try:
            response = request_fn()
            response.raise_for_status()
            return response
        except Exception as exc:
            last = exc
            if index + 1 < attempts:
                time.sleep(backoff * (2 ** index))
    raise last

def read_json(path: Path, default: Any = None):
    import json
    if not path.exists(): return default
    return json.loads(path.read_text())

def write_json(path: Path, value: Any):
    import json
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")
