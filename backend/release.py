"""Review and publish immutable, deliberately limited execution snapshots."""

from typing import Literal
import activity
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import Field
from psycopg.types.json import Jsonb
from portal import (
    ProjectContent,
    ProjectView,
    RevisionRequest,
    ProjectUpdate,
    require_token,
    db_transaction,
    get_project_row,
    require_edit,
    require_revision,
    token_hash,
    now_utc,
    changed_sections,
)
from collaboration import save, snapshot
from access import LinkRequest, issue, owner
from intelligence import (
    assess,
    proposals,
    apply_decision,
    impact,
    index,
    current,
    decisions,
)

router = APIRouter(tags=["Scope and execution"])
auth = Depends(require_token)
root = "/api/projects/{project_id}"


def normalized(row):
    return ProjectContent.model_validate(row["content"]).model_dump(mode="json")


def history(conn, pid):
    rows = conn.execute(
        """SELECT DISTINCT ON (source) source,revision,fingerprint,outcome,trace
            FROM br_workspace.reviews WHERE project_id=%s ORDER BY source,revision DESC""",
        (pid,),
    ).fetchall()
    return {r["source"]: r for r in rows}


@router.get(root + "/readiness")
def readiness(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        row, _ = get_project_row(conn, project_id, token)
        c = normalized(row)
        result = assess(row, c, history(conn, project_id))
        result["signers"] = activity.signers(conn,project_id,row["revision"])
        result["blockers"].extend(activity.pending(conn,row))
        result["ready"]=not result["blockers"]
        result["impact"] = (
            impact(normalized(snapshot(conn, project_id, row["revision"] - 1)), c)
            if row["revision"] > 1
            and conn.execute(
                "SELECT 1 FROM br_workspace.versions WHERE project_id=%s AND revision=%s",
                (project_id, row["revision"] - 1),
            ).fetchone()
            else None
        )
        return result


@router.post(root + "/impact")
def preview_impact(project_id: UUID, data: ProjectUpdate, token: str = auth):
    with db_transaction() as conn:
        row, _ = get_project_row(conn, project_id, token)
        require_revision(row, data.expected_revision)
        return impact(normalized(row), data.content.model_dump(mode="json"))


@router.get(root + "/versions/{revision}/impact/{other}")
def version_impact(project_id: UUID, revision: int, other: int, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return impact(
            normalized(snapshot(conn, project_id, revision)),
            normalized(snapshot(conn, project_id, other)),
        )


@router.get(root + "/reviews")
def reviews(
    project_id: UUID,
    before: int = Query(2147483648, ge=1, le=2147483648),
    token: str = auth,
):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return conn.execute(
            """SELECT revision,source,outcome,trace,reviewed_at
          FROM br_workspace.reviews WHERE project_id=%s AND revision<%s ORDER BY revision DESC LIMIT 50""",
            (project_id, before),
        ).fetchall()


class Review(RevisionRequest):
    source: str = Field(min_length=1, max_length=120)
    fingerprint: str = Field(pattern="^[0-9a-f]{64}$")
    outcome: Literal["accept", "reject"]
    reason: str = Field(default="", max_length=1000)
    requirement_id: str | None = Field(None, max_length=100)
    detail: str | None = Field(None, min_length=1, max_length=6000)
    category: (
        Literal[
            "feature",
            "deliverable",
            "budget",
            "timeline",
            "design",
            "scope",
            "content",
            "responsibility",
            "constraint",
            "exclusion",
            "acceptance_criteria",
            "other",
        ]
        | None
    ) = None


@router.post(root + "/reviews", response_model=ProjectView)
def review(project_id: UUID, data: Review, token: str = auth):
    with db_transaction() as conn:
        row = owner(conn, project_id, token, data)
        require_edit(row, "developer")
        c = normalized(row)
        prior = history(conn, project_id)
        p = next(
            (
                d
                for d in proposals(c, prior, include_reviewed=True)
                if d["source"] == data.source
            ),
            None,
        )
        if not p or p["fingerprint"] != data.fingerprint:
            raise HTTPException(409, "The answer changed. Reload before reviewing.")
        rid = (
            p["requirement_id"]
            if data.requirement_id is None
            else data.requirement_id or None
        )
        rs = index(c["report"]["requirements"])
        if rid and rid not in rs:
            raise HTTPException(422, "Choose a requirement in this project.")
        before = rs.get(rid)
        result = c
        after = None
        if not data.reason and (
            data.outcome == "reject" or p["warnings"] or rid != p["requirement_id"]
        ):
            raise HTTPException(
                422, "Explain the rejection, warning resolution or reassignment."
            )
        if data.outcome == "accept":
            for answer in decisions(c):
                last = prior.get(answer["source"])
                if (
                    rid
                    and data.source != answer["source"]
                    and last
                    and last["outcome"] == "accept"
                    and last["trace"]["requirement_id"] == rid
                    and current(answer, last, rs)
                ):
                    raise HTTPException(
                        409,
                        "An accepted decision already owns this requirement. Choose a new requirement.",
                    )
            if (p["warnings"] or rid != p["requirement_id"]) and not data.detail:
                raise HTTPException(
                    422, "Supply the final wording after resolving warnings."
                )
            detail = data.detail or p["proposed"]["detail"]
            category = data.category or (
                before["category"] if before else p["proposed"]["category"]
            )
            if p["type"] == "yes_no" and p["answer"] == "no" and not data.category:
                category = "exclusion"
            try:
                result, rid = apply_decision(c, p, rid, detail, category)
                result = ProjectContent.model_validate(result).model_dump(mode="json")
            except ValueError:
                raise HTTPException(
                    422, "Check the project size, requirement and deliverable limits."
                ) from None
            after = index(result["report"]["requirements"])[rid]
        left,right=activity.fields(c),activity.fields(result)
        activity.reserved(conn,row,"developer",None,[k for k in left.keys()|right.keys() if left.get(k)!=right.get(k)])
        trace = dict(
            requirement_id=rid,
            before=before,
            after=after,
            question=p["question"],
            answer=p["answer"],
            display=p["display"],
            type=p["type"],
            warnings=p["warnings"],
            source_revision=row["revision"],
            reason=data.reason,
        )
        view = save(
            conn,
            project_id,
            "developer",
            result,
            "decision_" + ("accepted" if after else "rejected"),
            [data.source] + (changed_sections(c, result) if c != result else []),
        )
        conn.execute(
            """INSERT INTO br_workspace.reviews(project_id,revision,source,fingerprint,outcome,trace)
            VALUES(%s,%s,%s,%s,%s,%s)""",
            (
                project_id,
                view["revision"],
                data.source,
                data.fingerprint,
                data.outcome,
                Jsonb(trace),
            ),
        )
        return view


def package(conn, row):
    c = normalized(row)
    pid = row["id"]
    checks = assess(row, c, history(conn, pid))
    if not checks["ready"]:
        raise HTTPException(
            409,
            {
                "message": "Resolve readiness blockers first.",
                "blockers": checks["blockers"],
            },
        )
    approvals = conn.execute(
        """SELECT actor,created_at FROM briefready_activity
        WHERE project_id=%s AND revision=%s AND action='approved' ORDER BY id""",
        (pid, row["revision"]),
    ).fetchall()
    if {a["actor"] for a in approvals} != {"client", "developer"}:
        raise HTTPException(
            409, "Missing approval records. Reopen and obtain both approvals."
        )
    ex = c["execution"]
    return dict(
        project_id=str(pid),
        title=c["title"],
        revision=row["revision"],
        generated_at=now_utc().isoformat(),
        requirements=[
            dict(
                id=r["id"],
                category=r["category"],
                title=r["title"],
                detail=r["detail"],
                dependencies=ex["dependencies"].get(r["id"], []),
            )
            for r in c["report"]["requirements"]
            if r["status"] == "confirmed"
        ],
        deliverables=[
            {**t, "criteria": ex["criteria"][t["id"]]} for t in c["report"]["checklist"]
        ],
        decisions=checks["decisions"],
        open_items=checks["open_items"],
        representatives=[dict(label=s["label"],name=s["person"],at=s["signed_at"].isoformat())
                         for s in activity.signers(conn,pid,row["revision"]) if s["signed_at"]],
        approvals=[
            dict(actor=a["actor"], at=a["created_at"].isoformat()) for a in approvals
        ],
    )


def render(data, format):
    if format == "json":
        return data
    from workbook import export

    return Response(
        export(data),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="BriefReady-r{data["revision"]}.xlsx"'
        },
    )


@router.get(root + "/handoff")
def download(
    project_id: UUID,
    revision: int = Query(ge=1),
    format: Literal["json", "xlsx"] = "json",
    token: str = auth,
):
    with db_transaction() as conn:
        row, _ = get_project_row(conn, project_id, token)
        require_revision(row, revision)
        data = package(conn, row)
    return render(data, format)


@router.post(root + "/handoff", status_code=201)
def share(project_id: UUID, data: LinkRequest, token: str = auth):
    with db_transaction() as conn:
        row = owner(conn, project_id, token, data)
        return issue(conn, project_id, data, package(conn, row))


@router.get("/api/handoffs/{link_id}")
def shared(link_id: UUID, format: Literal["json", "xlsx"] = "json", token: str = auth):
    with db_transaction() as conn:
        rec = conn.execute(
            """SELECT payload FROM br_workspace.links WHERE id=%s AND token_hash=%s
         AND kind='handoff' AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE""",
            (link_id, token_hash(token)),
        ).fetchone()
        if not rec:
            raise HTTPException(404, "Handoff unavailable.")
    return render(rec["payload"], format)
