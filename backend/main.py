import os
import activity, live, team, alerts
from starlette.background import BackgroundTasks
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from privacy import AnalyzeRequest, ensure_reviewed, router as privacy_router
from guards import RequestGuard
from release import router as release_router
from access import router as access_router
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
    version="0.4.0"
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

app.add_middleware(RequestGuard)
app.add_middleware(
    CORSMiddleware,
    allow_origins=local_origins + frontend_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization", "X-Image-Label","X-File-Name","X-Participant","X-Display-Name"]
)

app.state.origins=local_origins+frontend_origins
app.websocket("/api/projects/{project_id}/live")(live.live)
app.include_router(team.router)
app.include_router(alerts.router)
app.include_router(privacy_router)
app.include_router(access_router)
app.include_router(release_router)
app.include_router(portal_router)
app.include_router(workspace_router)
app.include_router(intake_router)
app.include_router(interactive_router)


@app.middleware("http")
async def protect_project_responses(request, call_next):
    events=[]
    outgoing=alerts.pending.set(events)
    identity=activity.identity.set(activity.participant(request))
    actor=activity.actor.set(None)
    try:
        response = await call_next(request)
    finally:
        alerts.pending.reset(outgoing)
        activity.identity.reset(identity)
        activity.actor.reset(actor)
    pid=request.path_params.get("project_id")
    if pid and request.method in ("POST","DELETE","PUT") and response.status_code<300:
        path=request.url.path.rstrip("/")
        # Presence, inbox reads and previews cannot trigger refresh loops.
        if path.endswith("/presence"):
            if response.headers.get("X-Room-Changed"):
                await live.broadcast(UUID(str(pid)),{"type":"people"})
        elif not path.endswith(("/read","/impact","/alerts")):
            await live.broadcast(UUID(str(pid)),{"type":"refresh"})
            if events and (os.getenv("SMTP_HOST") or os.getenv("VAPID_PRIVATE_KEY")):
                tasks=BackgroundTasks()
                if response.background: tasks.add_task(response.background)
                tasks.add_task(alerts.deliver,*events[-1])
                response.background=tasks
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(RequestValidationError)
async def safe_errors(request, exc):
    # Never echo input payloads or provider credentials in validation errors.
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": e["loc"], "msg": e["msg"] if e["type"]=="value_error" else "Invalid field", "type":e["type"]}
        for e in exc.errors()[:20]
    ]})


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

        ensure_reviewed(data)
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
