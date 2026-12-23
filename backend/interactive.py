"""Optional controls on report questions. Existing answers remain strings."""
import json
import re
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Body
from pydantic import BaseModel, ConfigDict, Field, model_validator

router = APIRouter(tags=["Interactive questions"])
Kind = Literal["text","yes_no","single","multiple","image","website","color",
               "palette","font","date","budget","locations","image_reference"]
REF = {"image":"image","website":"website","palette":"color","font":"font"}
OPTIONS = set(REF) | {"single","multiple"}


class Control(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    type: Kind
    options: list[str] = Field(default_factory=list, max_length=20)
    required: bool = False

    @model_validator(mode="after")
    def validate_options(self):
        if self.type in OPTIONS:
            if len(self.options)<2 or any(not x or len(x)>200 for x in self.options):
                raise ValueError("Supply 2 to 20 nonempty options of at most 200 characters.")
            if len({x.casefold() for x in self.options}) != len(self.options):
                raise ValueError("Choose distinct options.")
        elif self.options:
            raise ValueError("This input does not use options.")
        return self


def budget_valid(raw):
    obj=json.loads(raw)
    if not isinstance(obj,dict) or set(obj)!={"currency","min","max"}:
        return False
    if not isinstance(obj["currency"],str) or not re.fullmatch("[A-Z]{3}",obj["currency"]):
        return False
    for key in ("min","max"):
        value=obj[key]
        if not isinstance(value,str) or not re.fullmatch(r"(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?",value):
            return False
    return Decimal(obj["min"]) <= Decimal(obj["max"])


def valid(control, raw, refs):
    kind=control.type
    if not raw.strip():
        return False
    try:
        if kind=="text":
            return True
        if kind=="yes_no":
            return raw in ("yes","no")
        if kind=="date":
            return date.fromisoformat(raw).isoformat()==raw
        if kind=="budget":
            return budget_valid(raw)
        if kind=="color":
            return bool(re.fullmatch("#[0-9A-Fa-f]{6}",raw))
        if kind=="image_reference":
            return refs.get(raw)=="image"
        if kind in ("multiple","locations"):
            values=json.loads(raw)
            if not isinstance(values,list) or not 1<=len(values)<=50:
                return False
            if any(not isinstance(x,str) or not x.strip() or x!=x.strip() or len(x)>200 for x in values):
                return False
            return len(set(x.casefold() for x in values))==len(values) and (
                kind=="locations" or set(values)<=set(control.options))
        return raw in control.options
    except (ValueError, RecursionError):
        return False


def validate_controls(content, ids):
    refs={x.id:x.kind for x in content.references}
    for qid, c in content.controls.items():
        if qid not in ids:
            raise ValueError("Control must belong to a current question.")
        if c.type in REF and any(refs.get(x)!=REF[c.type] for x in c.options):
            raise ValueError("Each visual option must match a project reference of the correct kind.")
        if qid in content.answers and not valid(c,content.answers[qid],refs):
            raise ValueError("Invalid answer for selected control. Remove the answer key to clear it.")


# Suggestions only. Never introduce a requirement, mark a decision or make an AI call.
RULES=[
    (r"\b(budget|cost range|spending limit|affordable|price range)\b","budget"),
    (r"\b(deadline|launch date|start date|by when|when should|what date)\b","date"),
    (r"\b(areas|locations|cities|pin ?codes|zip codes|delivery coverage)\b","locations"),
    (r"\b(fonts?|typeface|typography)\b","font"),
    (r"\b(palette|colou?r scheme)\b","palette"),
    (r"\bcolou?rs?\b","color"),
    (r"\b(website examples?|website references?|links?|urls?)\b","website"),
    (r"\b(upload|attach|share|provide)\b.*\b(logo|screenshots?|images?|photos?)\b","image_reference"),
    (r"\b(visual style|design style|design direction|modern|layout)\b","image"),
    (r"\b(which features|what features|select all|multiple choices)\b","multiple"),
    (r"\b(which option|choose one|who will deliver|delivery method)\b","single"),
    (r"^(do|does|should|is|are|can|will|would)\b","yes_no"),
]


class Prompt(BaseModel):
    id: str = Field(min_length=1,max_length=200)
    question: str = Field(min_length=1,max_length=4000)


class Suggestion(BaseModel):
    id: str
    type: Kind
    needs_options: bool


@router.post("/api/questions/suggest",response_model=list[Suggestion])
def suggest(questions: list[Prompt] = Body(min_length=1,max_length=200)):
    output=[]
    for q in questions:
        s=" ".join(q.question.lower().split())
        kind=next((k for pattern,k in RULES if re.search(pattern,s)),"text")
        if kind=="yes_no" and " or " in s:
            kind="single"
        output.append(Suggestion(id=q.id,type=kind,needs_options=kind in OPTIONS))
    return output
