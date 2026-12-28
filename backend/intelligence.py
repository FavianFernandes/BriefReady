"""Deterministic decision proposals, change impact and explainable release checks.
No external service. A proposal is a preview until the developer commits it.
"""

import json
import re
from hashlib import sha256
from copy import deepcopy
from datetime import date
from graphlib import TopologicalSorter, CycleError
from decimal import Decimal
from interactive import REF


def index(items):
    return {v["id"]: v for v in items}


def fingerprint(data):
    return sha256(
        json.dumps(data, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def invalidate_obsolete(old, new):
    """A sign-off on one text must not silently move to a different item."""
    ex = new["execution"]
    for key, group in [("criteria", "checklist"), ("deferred", "requirements")]:
        before = index(old["report"][group])
        after = index(new["report"][group])
        for id, value in list(ex[key].items()):
            a, b = before.get(id, {}), after.get(id, {})
            different = dict(a, checked=False) != dict(b, checked=False)
            if (
                not b
                or (different and old["execution"][key].get(id) == value)
                or (key == "deferred" and b["status"] == "confirmed")
            ):
                del ex[key][id]
    ids = set(index(new["report"]["requirements"]))
    ex["dependencies"] = {
        rid: [other for other in links if other in ids]
        for rid, links in ex["dependencies"].items()
        if rid in ids
    }


def impact(before, after):
    left, right = [index(c["report"]["requirements"]) for c in (before, after)]
    changes = []
    for rid in sorted(left.keys() | right.keys()):
        old, new = left.get(rid), right.get(rid)
        if old == new:
            continue
        related = set()
        outputs = set()
        questions = set()
        for c in (before, after):
            deps = c.get("execution", {}).get("dependencies", {})
            related.update(deps.get(rid, []))
            related.update(k for k, v in deps.items() if rid in v)
        # Heuristics only suggest candidates for review. Never turn an
        # inferred relationship into an agreed prerequisite.
        seed = terms((old or {}).get("title", "") + " " + (new or {}).get("title", ""))
        candidates = {
            key
            for key, r in (left | right).items()
            if key != rid and len(seed & terms(r["title"] + " " + r["detail"])) >= 2
        } - related
        for c in (before, after):
            for group, collection in (("checklist", outputs), ("questions", questions)):
                collection.update(
                    x["id"]
                    for x in c["report"][group]
                    if x["requirement_id"] in related | candidates | {rid}
                )
        changes.append(
            dict(
                requirement_id=rid,
                before=old,
                after=new,
                operation="added" if not old else "removed" if not new else "modified",
                related_requirements=sorted(related),
                possible_relations=sorted(candidates),
                deliverables=sorted(outputs),
                questions=sorted(questions),
                action="Remove or relink dependent items."
                if not new
                else "Check exclusions, dates and cost before adding work."
                if new["status"] != "confirmed"
                else "Review linked deliverables and acceptance criteria.",
            )
        )
    return dict(changes=changes, requires_reapproval=before != after)


def decisions(content):
    refs = index(content["references"])
    for source in [*content["report"]["questions"], *content["polls"]]:
        poll = "selected_option" in source
        qid = source["id"]
        control = {} if poll else content.get("controls", {}).get(qid, {})
        kind = "poll" if poll else control.get("type", "text")
        raw = source["selected_option"] if poll else content["answers"].get(qid)
        if not raw or not raw.strip():
            continue
        value = raw
        ref = None
        if kind == "budget":
            obj = json.loads(raw)
            value = f"{obj['currency']} {obj['min']} to {obj['max']}"
        elif kind in ("multiple", "locations"):
            value = ", ".join(json.loads(raw))
        elif kind in REF or kind == "image_reference":
            ref = refs[raw]
            value = ref["label"]
            if ref["kind"] != "image":
                value += f" ({ref['value']})"
        key = ("poll:" if poll else "question:") + qid
        yield dict(
            source=key,
            question=source["question"],
            type=kind,
            answer=raw,
            display=value,
            reference_id=ref["id"] if ref else None,
            linked=source.get("requirement_id", ""),
            fingerprint=fingerprint([source, control, raw, ref]),
        )


TYPES = {
    "budget": "budget",
    "date": "timeline",
    "image": "design",
    "font": "design",
    "website": "design",
    "palette": "design",
    "color": "design",
    "locations": "scope",
    "multiple": "feature",
    "image_reference": "content",
}
STOP = set(
    "which should will with this what when where your would need please have from want does about".split()
)


def terms(text):
    return set(re.findall(r"\w{4,}", text.lower())) - STOP


def target(d, rs):
    if d["linked"] in rs:
        return d["linked"], "question link"
    candidates = []
    for rid, r in rs.items():
        if r["category"] == TYPES.get(d["type"]) and d["type"] in {"budget", "date"}:
            candidates.append(rid)
    if len(candidates) == 1:
        return candidates[0], "unique category"
    overlap = [
        (len(terms(r["title"]) & terms(d["question"])), rid) for rid, r in rs.items()
    ]
    overlap.sort(reverse=True)
    if (
        overlap
        and overlap[0][0]
        and (len(overlap) == 1 or overlap[1][0] < overlap[0][0])
    ):
        return overlap[0][1], "matching title"
    return None, "unlinked decision"


def warnings_for(d, rs, rid, previous):
    warnings = []
    raw = d["answer"]
    if previous and previous["outcome"] == "accept":
        warnings.append(
            "Replaces a previously accepted decision. Check the earlier scope."
        )
    if re.search(
        r"\b(?:unsure|maybe|tbd|asap|unknown|not sure|depends|undecided|to be confirmed|later)\b",
        d["display"],
        re.I,
    ):
        warnings.append("The answer still sounds tentative.")
    if d["type"] == "date" and date.fromisoformat(raw) < date.today():
        warnings.append("The chosen date is in the past.")
    for key, r in rs.items():
        text = r["title"] + " " + r["detail"]
        if key == rid and (
            r["status"] == "confirmed"
            or re.search("contradict|conflict|inconsistent", text, re.I)
        ):
            warnings.append(f"Review the existing scope in {key} before replacing it.")
        if r["status"] != "confirmed":
            continue
        if d["type"] == "date" and r["category"] == "timeline" and raw not in text:
            warnings.append(f"Check the different timeline in {key}.")
        if d["type"] == "budget" and r["category"] == "budget":
            b = json.loads(raw)
            amounts = re.findall(r"\d[\d,]*(?:\.\d+)?", text)
            if any(
                not Decimal(b["min"])
                <= Decimal(n.replace(",", ""))
                <= Decimal(b["max"])
                for n in amounts
                if n[0].isdecimal()
            ):
                warnings.append(f"An amount in {key} is outside the chosen range.")
        if terms(d["question"] + " " + d["display"]) & terms(text):
            if r["category"] == "exclusion" or re.search(
                r"\b(no|without|exclude|not|only|never)\b", text, re.I
            ):
                warnings.append(f"Check the existing restriction in {key}.")
    if d["type"] == "yes_no" and raw == "no":
        warnings.append(
            "Negative answer. Specify what stays in scope and remove excluded work."
        )
    return warnings[:10]


def current(d, h, rs):
    if not h or h["fingerprint"] != d["fingerprint"]:
        return False
    if h["outcome"] == "reject":
        return True
    r = rs.get(h["trace"]["requirement_id"])
    agreed = h["trace"]["after"]
    return (
        r
        and r["status"] == "confirmed"
        and r["detail"] == agreed["detail"]
        and r["category"] == agreed["category"]
    )


def proposals(c, history, include_reviewed=False):
    rs = index(c["report"]["requirements"])
    active = {d["source"]: d for d in decisions(c)}
    occupied = {
        h["trace"]["requirement_id"]: key
        for key, h in history.items()
        if key in active and h["outcome"] == "accept" and current(active[key], h, rs)
    }
    for d in active.values():
        previous = history.get(d["source"])
        if not include_reviewed and current(d, previous, rs):
            continue
        rid, reason = target(d, rs)
        if previous and previous["outcome"] == "accept":
            prior = previous["trace"].get("requirement_id")
            if prior in rs:
                rid, reason = prior, "earlier review"
        if rid in occupied and occupied[rid] != d["source"]:
            rid, reason = None, "separate decision to protect the existing agreement"
        r = rs.get(rid)
        typ = d["type"]
        category = r["category"] if r else TYPES.get(typ, "scope")
        if typ == "yes_no" and d["answer"] == "no":
            category = "exclusion"
        title = r["title"] if r else d["question"].rstrip("?")
        detail = f"{d['question']} {d['display']}"
        if typ in ("budget", "date", "locations"):
            detail = (
                {"budget": "Budget", "date": "Date", "locations": "Locations"}[typ]
                + ": "
                + d["display"]
            )
        notes = warnings_for(d, rs, rid, previous)
        if not r:
            notes.append(
                "No certain link. Check the new requirement or choose an existing one."
            )
        deliveries = [
            x["id"]
            for x in c["report"]["checklist"]
            if rid and x["requirement_id"] == rid
        ]
        yield {
            **d,
            "requirement_id": rid,
            "match": reason,
            "before": r,
            "warnings": notes,
            "proposed": {
                "title": title,
                "detail": detail,
                "category": category,
                "status": "unclear" if notes else "confirmed",
            },
            "deliverable_ids": deliveries,
            "deliverable_action": "review"
            if notes
            else "sync"
            if category in ("feature", "deliverable")
            else "none",
            "brief_value": detail,
        }


def apply_decision(c, p, rid, detail, category):
    """Make a new candidate. Preserve source quotes. Never overwrite custom tasks."""
    candidate = deepcopy(c)
    report = candidate["report"]
    rs = index(report["requirements"])
    if not rid:
        rid = "R-" + p["fingerprint"][:16]
        if rid in rs:
            raise ValueError("Choose the existing requirement.")
        item = dict(
            id=rid, title=p["proposed"]["title"] or p["question"], evidence=None
        )
        report["requirements"].append(item)
    else:
        item = rs[rid]
    old_detail = item.get("detail")
    item.update(detail=detail, status="confirmed", category=category)
    fields = [b for b in report["draft_brief"] if b["requirement_id"] == rid]
    if not fields:
        fields = [dict(label=item["title"], requirement_id=rid)]
        report["draft_brief"].extend(fields)
    for field in fields:
        field.update(value=detail, status="confirmed")
    tasks = report["checklist"]
    linked = [x for x in tasks if x["requirement_id"] == rid]
    if category in ("deliverable", "feature"):
        if not linked:
            tasks.append(
                dict(
                    id="D-" + p["fingerprint"][:16],
                    requirement_id=rid,
                    text=detail,
                    checked=False,
                )
            )
        for task in linked:
            if task["text"] == old_detail:
                task.update(text=detail, checked=False)
    elif category == "exclusion":
        report["checklist"] = [x for x in tasks if x["requirement_id"] != rid]
    invalidate_obsolete(c, candidate)
    return candidate, rid


def assess(row, c, history):
    report = c["report"]
    ex = c["execution"]
    pending = list(proposals(c, history))
    rs = index(report["requirements"])
    tasks = report["checklist"]
    blockers = []
    open_items = []
    accepted = []

    def block(code, key, action):
        blockers.append(dict(code=code, id=key, action=action))

    answers = {d["source"]: d for d in decisions(c)}
    for d in pending:
        block("review", d["source"], "Review the new decision before releasing scope.")
    for key, d in answers.items():
        h = history.get(key)
        if not current(d, h, rs):
            continue
        if h["outcome"] == "accept":
            rid = h["trace"]["requirement_id"]
            accepted.append(
                {
                    k: d[k]
                    for k in ("source", "question", "type", "display", "reference_id")
                }
                | {"requirement_id": rid, "review_revision": h["revision"]}
            )
        else:
            open_items.append(dict(id=key, reason=h["trace"]["reason"]))
    for q in report["questions"]:
        key = "question:" + q["id"]
        required = c["controls"].get(q["id"], {}).get("required")
        if required or q["priority"] == "high":
            if key not in answers:
                block(
                    "mandatory" if required else "critical",
                    q["id"],
                    "Obtain a client response.",
                )
            elif (
                history.get(key, {}).get("outcome") == "reject"
                and history[key]["fingerprint"] == answers[key]["fingerprint"]
            ):
                block(
                    "rejected",
                    q["id"],
                    "Replace the rejected answer or review it again.",
                )
        elif key not in answers:
            open_items.append(dict(id=q["id"], reason=q["question"]))
    if not any(r["status"] == "confirmed" for r in rs.values()):
        block("scope", None, "Confirm at least one requirement.")
    for rid, r in rs.items():
        if r["status"] != "confirmed":
            if rid in ex["deferred"]:
                open_items.append(
                    dict(id=rid, reason=ex["deferred"][rid], title=r["title"])
                )
            else:
                block(
                    "clarity", rid, "Clarify the requirement or defer it with a reason."
                )
        elif not r["detail"].strip() or not r["title"].strip():
            block("empty", rid, "Describe the confirmed requirement.")
        elif r["category"] in ("deliverable", "feature") and not any(
            t["requirement_id"] == rid for t in tasks
        ):
            block("coverage", rid, "Link a deliverable to this requirement.")
    if not tasks:
        block("delivery", None, "Add a deliverable.")
    for t in tasks:
        r = rs.get(t["requirement_id"])
        if (
            not t["text"].strip()
            or not r
            or r["status"] != "confirmed"
            or r["category"] == "exclusion"
        ):
            block("link", t["id"], "Link this task to confirmed work or remove it.")
        if not ex["criteria"].get(t["id"], "").strip():
            block("criteria", t["id"], "Describe how to verify this deliverable.")
    for r in rs.values():
        if r["status"] == "confirmed":
            for linked in ex["dependencies"].get(r["id"], []):
                if linked not in rs or rs[linked]["status"] != "confirmed":
                    block(
                        "dependency",
                        r["id"],
                        "Resolve prerequisite " + linked + " before release.",
                    )
    try:
        TopologicalSorter(
            {
                rid: deps
                for rid, deps in ex["dependencies"].items()
                if rid in rs and rs[rid]["status"] == "confirmed"
            }
        ).prepare()
    except CycleError as cycle:
        block(
            "cycle",
            cycle.args[1][0],
            "Remove a circular prerequisite: " + " -> ".join(cycle.args[1]),
        )
    for role in ("developer", "client"):
        if row[role + "_approved_revision"] != row["revision"]:
            block("approval", role, "Approve the current revision.")
    if not row["locked"]:
        block("lock", None, "Both parties must approve and lock this revision.")
    return dict(
        revision=row["revision"],
        ready=not blockers,
        blockers=blockers,
        open_items=open_items,
        decisions=accepted,
        proposals=pending,
    )
