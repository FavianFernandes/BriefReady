import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from schemas import AnalyzeResponse
from analyzer import analyze_project, AnalysisError
from groq import RateLimitError, APIError
from collaboration import router as workspace_router
from portal import router as portal_router
from interactive import router as interactive_router
from intake import router as intake_router


app = FastAPI(
    title="BriefReady API",
    description="Evidence-based project requirement analysis",
    version="0.1.0"
)


local_origins = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173"
]

frontend_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=local_origins + frontend_origins,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "Authorization"]
)

app.include_router(portal_router)
app.include_router(workspace_router)
app.include_router(intake_router)
app.include_router(interactive_router)


@app.middleware("http")
async def protect_project_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/projects"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


class AnalyzeRequest(BaseModel):

    request: str = Field(
        min_length=1,
        max_length=12000
    )

    @field_validator("request")
    @classmethod
    def validate_request(cls, value: str) -> str:

        if not value.strip():
            raise ValueError(
                "Project request cannot be empty."
            )

        return value


@app.get("/")
def home():

    return {
        "name": "BriefReady API",
        "status": "online"
    }


@app.get("/health")
def health():

    return {
        "status": "healthy",
        "service": "BriefReady Backend"
    }


def log_provider_error(error):

    print(
        "[BriefReady] Provider error:",
        type(error).__name__,
        flush=True
    )

    print(
        "[BriefReady] Provider HTTP status:",
        getattr(error, "status_code", "Unknown"),
        flush=True
    )

    body = getattr(error, "body", None)

    if isinstance(body, dict):

        provider_error = body.get("error", body)

        if isinstance(provider_error, dict):

            code = provider_error.get("code")

            if (
                isinstance(code, str)
                and len(code) <= 80
                and code.replace("_", "")
                        .replace("-", "")
                        .isalnum()
            ):

                print(
                    "[BriefReady] Provider error code:",
                    code,
                    flush=True
                )


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(data: AnalyzeRequest):

    try:

        return analyze_project(data.request)

    except AnalysisError:

        print(
            "[BriefReady] Analysis validation failed.",
            flush=True
        )

        raise HTTPException(
            status_code=502,
            detail="Could not generate a reliable analysis. Please try again."
        )

    except RateLimitError as error:

        log_provider_error(error)

        raise HTTPException(
            status_code=429,
            detail="AI usage limit reached. Please try again later."
        )

    except APIError as error:

        log_provider_error(error)

        raise HTTPException(
            status_code=502,
            detail="AI service is temporarily unavailable."
        )

    except RuntimeError:

        raise HTTPException(
            status_code=503,
            detail="AI service is not configured correctly."
        )
