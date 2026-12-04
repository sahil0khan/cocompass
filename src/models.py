from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

class Location(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float
    lng: float

class Fee(BaseModel):
    model_config = ConfigDict(extra="forbid")
    min: float | None = None
    max: float | None = None
    as_of: str | None = None

class Quality(BaseModel):
    model_config = ConfigDict(extra="forbid")
    verified: bool = False
    verified_by: str | None = None
    verified_on: str | None = None
    confidence: Literal["high", "medium", "low"] = "low"
    flags: list[str] = Field(default_factory=list)

class Source(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["google_places", "osm", "website", "manual"]
    url: str | None = None
    retrieved_on: str
    evidence: str | None = None

class Facility(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    place_id: str | None = None
    osm_id: str | None = None
    name: str
    name_kn: str | None = None
    taluk: Literal["mangaluru", "moodbidri"]
    address: str
    pincode: str | None = None
    location: Location
    phone: str | None = None
    website: str | None = None
    level: Literal["PHC", "CHC", "taluk_hospital", "district_hospital", "private_hospital", "clinic", "unknown"] | None = None
    ownership: Literal["government", "private", "trust", "unknown"] | None = None
    emergency_24x7: bool | None = None
    ambulance: bool | None = None
    specialties: list[str] = Field(default_factory=list)
    schemes_accepted: list[str] = Field(default_factory=list)
    consult_fee_inr: Fee = Field(default_factory=Fee)
    opening_hours_note: str | None = None
    transit_notes: str | None = None
    data_quality: Quality = Field(default_factory=Quality)
    sources: list[Source] = Field(default_factory=list)
    created_at: str
    updated_at: str
