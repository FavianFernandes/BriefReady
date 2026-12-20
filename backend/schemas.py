
from typing import Literal
from pydantic import BaseModel


class Requirement(BaseModel):
    id: str
    category: str
    title: str
    detail: str
    status: Literal["confirmed", "unclear", "missing"]
    evidence: str | None


class BriefField(BaseModel):
    label: str
    value: str
    status: Literal["confirmed", "to_be_confirmed"]
    requirement_id: str


class ChecklistItem(BaseModel):
    id: str
    text: str
    requirement_id: str
    checked: bool = False


class ClientQuestion(BaseModel):
    id: str
    question: str
    priority: Literal["high", "medium", "low"]
    requirement_id: str


class AnalyzeResponse(BaseModel):
    original_request: str
    requirements: list[Requirement]
    draft_brief: list[BriefField]
    checklist: list[ChecklistItem]
    questions: list[ClientQuestion]
