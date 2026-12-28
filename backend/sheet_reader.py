"""Extract only visible spreadsheet text, with bounded XML and no formula evaluation."""

from io import BytesIO, StringIO
import csv
from zipfile import ZipFile
from defusedxml.ElementTree import fromstring


def read_sheet(kind, data, warnings, check):
    lines = []
    total = 0

    def add(values):
        nonlocal total
        line = " | ".join(str(v) for v in values).strip(" |")
        if line:
            total += len(line) + 1
            if total > 12001:
                raise ValueError("Sheet too long")
            lines.append(line)

    if kind == "csv":
        for row in csv.reader(StringIO(data.decode("utf-8-sig")), strict=True):
            add(row)
        warnings.append(
            "Review separators and quoted text. CSV cells are read as text."
        )
        return check("\n".join(lines))

    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    rel = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
    with ZipFile(BytesIO(data)) as archive:
        names = archive.namelist()
        if (
            len(names) > 500
            or len(set(names)) != len(names)
            or sum(e.file_size for e in archive.infolist()) > 12_000_000
            or any("vbaproject" in name.lower() for name in names)
        ):
            raise ValueError("Unsupported workbook")

        def xml(path):
            with archive.open(path) as f:
                raw = f.read(2_000_001)
            if len(raw) > 2_000_000:
                raise ValueError("Part too large")
            return fromstring(raw, forbid_dtd=True)

        def text(el):
            return "".join(t.text or "" for t in el.iter(ns + "t"))

        book = xml("xl/workbook.xml")
        targets = {
            r.get("Id"): r.get("Target", "")
            for r in xml("xl/_rels/workbook.xml.rels")
            if r.get("TargetMode", "Internal") == "Internal"
        }
        shared = (
            [text(si) for si in xml("xl/sharedStrings.xml")]
            if "xl/sharedStrings.xml" in names
            else []
        )
        sheets = list(book.iter(ns + "sheet"))
        if len(sheets) > 12:
            raise ValueError("Too many sheets")
        for sheet in sheets:
            if sheet.get("state", "visible") != "visible":
                continue
            path = targets[sheet.get(rel + "id")]
            path = path.lstrip("/") if path.startswith("/") else "xl/" + path
            if not path.startswith("xl/worksheets/") or ".." in path:
                raise ValueError("Unsupported sheet")
            root = xml(path)
            hidden = [
                (int(col.get("min")), int(col.get("max")))
                for col in root.iter(ns + "col")
                if col.get("hidden") in ("true", "1")
            ]
            if len(hidden) > 128:
                raise ValueError("Too many hidden columns")
            first = True
            for row in root.iter(ns + "row"):
                if row.get("hidden") in ("true", "1"):
                    continue
                values = []
                for cell in row.findall(ns + "c"):
                    col = 0
                    for letter in cell.get("r", "")[:4]:
                        if not "A" <= letter <= "Z":
                            break
                        col = col * 26 + ord(letter) - 64
                    if (
                        not col
                        or any(a <= col <= b for a, b in hidden)
                        or cell.find(ns + "f") is not None
                    ):
                        continue
                    typ = cell.get("t", "n")
                    val = cell.findtext(ns + "v", "")
                    if typ == "s":
                        if not val.isdigit():
                            raise ValueError("Bad shared string")
                        val = shared[int(val)]
                    elif typ == "inlineStr":
                        val = text(cell)
                    elif typ == "b":
                        val = "True" if val == "1" else "False"
                    elif typ == "e":
                        continue
                    if val.strip():
                        if len(val) > 12000 or len(values) > 512:
                            raise ValueError("Row too long")
                        values.append(val)
                if values:
                    if first:
                        add(["[" + sheet.get("name", "Sheet") + "]"])
                        first = False
                    add(values)
    warnings.append(
        "Visible worksheet values only. Formulas and images skipped. Check dates stored as serial numbers and column alignment."
    )
    return check("\n".join(lines))
