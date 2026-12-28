"""Stateless local review. The provider only sees the exact reviewed message."""

import hashlib
import re
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

router = APIRouter(tags=["Privacy"])
# These are cues for review, never a guarantee of anonymity.
RULES = [
    (
        "secret",
        r"(?i)\b(?:bearer\s+|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]\s*[\"']?)[^\s\"']+|\b(?:sk-|gsk_|ghp_|github_pat_|AKIA)[a-zA-Z0-9_-]{12,}",
    ),
    ("credential_url", r"(?i)\b[a-z]{2,16}(?:\+[a-z]+)?://[^\s/@]+:[^\s/@]+@[^\s]+"),
    ("email", r"(?i)(?<![\w.+-])[\w.+-]{1,80}@[\w.-]{1,180}\.[a-z]{2,32}\b"),
    (
        "payment_id",
        r"(?i)\b[\w.-]{2,80}@(upi|ybl|paytm|ibl|axl|oksbi|okaxis|okhdfcbank|okicici)\b",
    ),
    ("pan", r"(?i)\b[A-Z]{5}\d{4}[A-Z]\b"),
    ("number", r"(?<!\w)\+?\d(?:[ ().-]{0,3}\d){9,18}(?!\w)"),
    (
        "private_field",
        r"(?im)\b(?:client name|full name|home address|billing address|account number|confidential|proprietary|internal only)\s*[:=]\s*[^\r\n]+",
    ),
]
SCANNERS = [(kind, re.compile(pattern)) for kind, pattern in RULES]
HARD = {"secret", "credential_url"}


class Message(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request: str = Field(min_length=1, max_length=12000)

    @field_validator("request")
    @classmethod
    def nonempty(cls, value):
        if not value.strip() or "\0" in value:
            raise ValueError("Enter a valid project request.")
        return value


class AnalyzeRequest(Message):
    reviewed_sha256: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def findings(text):
    spans = sorted(
        (m.start(), m.end(), k) for k, p in SCANNERS for m in p.finditer(text)
    )
    merged = []
    for start, end, kind in spans:
        if merged and start < merged[-1]["end"]:
            prev = merged[-1]
            prev["end"] = max(prev["end"], end)
            prev["mandatory"] |= kind in HARD
        else:
            merged.append(dict(start=start, end=end, kind=kind, mandatory=kind in HARD))
    return merged


@router.post("/api/privacy/preview")
def preview(data: Message):
    """Offsets are Unicode code points. No provider calls, storage or raw matches returned."""
    hits = findings(data.request)
    return dict(
        provider="Groq",
        reviewed_sha256=digest(data.request),
        findings=hits,
        warning="Check business details and names manually. Only send text you are authorised to share.",
    )


def ensure_reviewed(data):
    hits = findings(data.request)
    if any(h["mandatory"] for h in hits):
        raise HTTPException(422, "Remove detected credentials before analysis.")
    if (hits or data.reviewed_sha256) and data.reviewed_sha256 != digest(data.request):
        raise HTTPException(
            422,
            "Review sensitive text with /api/privacy/preview before sending it to Groq.",
        )
