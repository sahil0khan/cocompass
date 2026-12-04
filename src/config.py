from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

TALUK_CENTRES = {
    "mangaluru": (12.9141, 74.8560),
    "moodbidri": (13.0680, 74.9950),
}
TALUK_RADII_KM = {"mangaluru": 15.0, "moodbidri": 10.0}
GOOGLE_QUERIES = ("hospital", "primary health centre", "community health centre", "clinic", "24 hour emergency hospital", "government hospital", "maternity hospital", "urgent care")

@dataclass(frozen=True)
class Settings:
    google_maps_api_key: str | None = os.getenv("GOOGLE_MAPS_API_KEY")
    llm_base_url: str | None = os.getenv("LLM_BASE_URL")
    llm_api_key: str | None = os.getenv("LLM_API_KEY")
    llm_model: str | None = os.getenv("LLM_MODEL")

SETTINGS = Settings()
