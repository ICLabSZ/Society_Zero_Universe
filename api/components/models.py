from typing import Optional, Dict, Any
from pydantic import BaseModel

class ExperimentCreate(BaseModel):
    idea: str
    structure: str
    model: str


class BlueprintCreate(BaseModel):
    idea: Optional[str] = None
    structure: Optional[str] = None
    model: Optional[str] = None

class ActorOut(BaseModel):
    id: str
    role: str
    type: str
    attrs: Dict[str, Any]
    params: Dict[str, Any]
    actor_logic: str
    class Config:
        extra = "allow"


class MetaData(BaseModel):
    id: str
    name: str
    user_id: Optional[str] = None
    description: Optional[str] = None
    created_at: str
    last_modified: str
    status: Optional[str] = None
    _creating_status: Optional[str] = None
    structure_type: Optional[str] = None
    expected_tick_count: Optional[int] = None
    display_tick: Optional[int] = None
    error: Optional[str] = None
    results: Optional[Dict[str, Any]] = None
    tick_count: Optional[int] = None
    # 允许任意扩展字段
    class Config:
        extra = "allow"