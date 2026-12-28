"""One uploaded request -> editable text. No storage or LLM calls."""
import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

router = APIRouter(tags=["Request intake"])
MAX_FILE = 5 * 1024 * 1024
LIMIT = MAX_FILE + 16384
slots = asyncio.Semaphore(1)


class Extraction(BaseModel):
    text: str
    format: str
    warnings: list[str]


def extract(kind, data):
    env = {k: v for k, v in os.environ.items() if k.upper() in {
        "SYSTEMROOT", "PATH", "WINDIR", "TMP", "TEMP", "LD_LIBRARY_PATH",
        "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "VIRTUAL_ENV"
    }}
    env.update(OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1", PYTHONUTF8="1")
    try:
        result = subprocess.run(
            [sys.executable, str(Path(__file__).with_name("extract_request.py")), kind],
            input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            timeout=45, env=env, check=True
        )
        output = json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        raise HTTPException(408, "Reading took too long. Try a smaller file.")
    except (OSError, subprocess.CalledProcessError, ValueError):
        raise HTTPException(422, "Could not read this file. Try a simpler file or paste the text.")
    if "error" in output:
        raise HTTPException(output["status"], output["error"])
    return output


schema = {"requestBody": {"required": True, "content": {
    "multipart/form-data": {"schema": {"type": "object", "required": ["file"],
        "properties": {"file": {"type": "string", "format": "binary"}}}}
}}}


@router.post("/api/extract", response_model=Extraction, openapi_extra=schema)
async def extract_request(request: Request, response: Response):
    """Read one TXT, CSV, XLSX, DOCX, text PDF, PNG or JPEG. Review before analysis."""
    if request.headers.get("content-type", "").split(";")[0].lower() != "multipart/form-data":
        raise HTTPException(415, "Send one file using multipart/form-data.")
    if slots.locked():
        raise HTTPException(429, "Another file is being read. Try again shortly.")
    async with slots:
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > LIMIT:
                raise HTTPException(413, "Maximum file size is 5 MB.")
            raw.extend(chunk)
        # Parse only after bounding the multipart body, including chunked uploads.
        async def receive():
            return {"type": "http.request", "body": bytes(raw), "more_body": False}
        bounded = Request(request.scope, receive)
        try:
            async with bounded.form(max_files=1, max_fields=0) as form:
                file = form.get("file")
                if not file or not file.filename:
                    raise HTTPException(422, "Choose a file.")
                kind = Path(file.filename).suffix.lower().lstrip(".")
                if kind not in {"txt", "xlsx", "csv", "pdf", "docx", "jpg", "jpeg", "png"}:
                    raise HTTPException(415, "Choose TXT, PDF, DOCX, PNG or JPEG.")
                data = await file.read(MAX_FILE + 1)
        except (ValueError, KeyError):
            raise HTTPException(400, "Invalid upload.")
        if not data:
            raise HTTPException(422, "File is empty.")
        if len(data) > MAX_FILE:
            raise HTTPException(413, "Maximum file size is 5 MB.")
        response.headers["Cache-Control"] = "no-store"
        return await run_in_threadpool(extract, kind, data)
