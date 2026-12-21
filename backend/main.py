from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from schemas import AnalyzeResponse
from analyzer import analyze_project, AnalysisError
from groq import RateLimitError, APIError


app = FastAPI(
    title="BriefReady API",
    description="Evidence-based project requirement analysis",
    version="0.1.0"
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)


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