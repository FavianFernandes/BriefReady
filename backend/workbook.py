"""Generate a static Excel handoff without formulas, hyperlinks or embedded files."""

from io import BytesIO
import re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter


def export(data):
    wb = Workbook()
    wb.remove(wb.active)

    def sheet(title, headers, rows, widths):
        ws = wb.create_sheet(title)
        ws.freeze_panes = "A2"
        ws.sheet_view.showGridLines = False
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w

        def add(values, header=False):
            # set data_type explicitly even for user strings starting with '='.
            texts = [
                re.sub(
                    r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]",
                    "",
                    str(v if v is not None else ""),
                )
                for v in values
            ]
            for start in range(0, max(1, max(map(len, texts))), 15000):
                n = ws.max_row + 1 if ws["A1"].value is not None else 1
                for col, text in enumerate(texts, 1):
                    cell = ws.cell(n, col)
                    cell.value = text[start : start + 15000]
                    cell.data_type = "s"
                    cell.font = Font(
                        name="Calibri",
                        size=11,
                        color="FFFFFF" if header else "153237",
                        bold=header,
                    )
                    cell.fill = PatternFill(
                        "solid",
                        fgColor="115E59"
                        if header
                        else "ECF7F5"
                        if n % 2 == 0
                        else "FFFFFF",
                    )
                    cell.alignment = Alignment(wrap_text=True, vertical="center")
                ws.row_dimensions[n].height = (
                    26
                    if header
                    else min(
                        390,
                        21
                        * max(
                            2,
                            max(
                                1 + len(t) // w + t.count("\n")
                                for t, w in zip(texts, widths)
                            ),
                        ),
                    )
                )

        add(headers, True)
        for row in rows:
            add(row)
        ws.auto_filter.ref = ws.dimensions

    sheet(
        "Handoff",
        ["Field", "Agreed value"],
        [
            ["Project", data["title"]],
            ["Project ID", data["project_id"]],
            ["Revision", data["revision"]],
            ["Generated (UTC)", data["generated_at"]],
            *[[a["label"]+" · "+a["name"], a["at"]] for a in data.get("representatives",[])],
            *[[a["actor"] + " approved", a["at"]] for a in data["approvals"]],
        ],
        [26, 76],
    )
    sheet(
        "Scope",
        ["ID", "Category", "Requirement", "Agreed detail", "Dependencies"],
        [
            [
                r["id"],
                r["category"],
                r["title"],
                r["detail"],
                ", ".join(r["dependencies"]),
            ]
            for r in data["requirements"]
        ],
        [20, 20, 40, 70, 24],
    )
    sheet(
        "Deliverables",
        ["ID", "Requirement", "Deliverable", "Acceptance criteria", "Checked"],
        [
            [
                r["id"],
                r["requirement_id"],
                r["text"],
                r["criteria"],
                "Yes" if r["checked"] else "No",
            ]
            for r in data["deliverables"]
        ],
        [20, 20, 50, 62, 15],
    )
    sheet(
        "Decisions",
        ["Source", "Requirement", "Question", "Decision", "Review revision"],
        [
            [
                r["source"],
                r["requirement_id"],
                r["question"],
                r["display"],
                r["review_revision"],
            ]
            for r in data["decisions"]
        ],
        [25, 22, 50, 55, 20],
    )
    sheet(
        "Open items",
        ["ID", "Requirement", "Outside confirmed scope"],
        [[r["id"], r.get("title", ""), r["reason"]] for r in data["open_items"]],
        [24, 40, 76],
    )
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
