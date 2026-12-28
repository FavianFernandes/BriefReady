"""Short-lived parser process. Only return extracted text or a safe error."""
from io import BytesIO
import json
import sys
from zipfile import ZipFile


class Rejected(Exception):
    pass


def check(text):
    if len(text) > 12000:
        raise Rejected("More than 12,000 characters. Choose a shorter excerpt.")
    if any(ord(c) < 32 and c not in "\n\t\r" for c in text):
        raise Rejected("Unexpected binary data. Save as UTF-8 text.")
    return text


def pdf(data, warnings):
    import pypdfium2 as pdfium
    if b"%PDF-" not in data[:1024]:
        raise Rejected("Invalid PDF.")
    with pdfium.PdfDocument(data) as doc:
        if len(doc) > 20:
            raise Rejected("Choose a PDF with at most 20 pages.")
        pages = []
        for i in range(len(doc)):
            page = doc[i]
            textpage = page.get_textpage()
            if textpage.count_chars() > 24000:
                raise Rejected("PDF page is too long. Choose a shorter excerpt.")
            part = textpage.get_text_bounded().replace("\r\n", "\n").strip()
            textpage.close()
            page.close()
            if not part:
                raise Rejected(f"No selectable text on page {i+1}. Remove blank pages or upload a screenshot.")
            pages.append(part)
            check("\n\n".join(pages))
        warnings.append("Check page order and tables. Text inside pictures is skipped.")
        return "\n\n".join(pages)


def docx(data, warnings):
    from defusedxml.ElementTree import fromstring
    with ZipFile(BytesIO(data)) as archive:
        names = archive.namelist()
        if len(names) > 1000 or names.count("word/document.xml") != 1 or "[Content_Types].xml" not in names:
            raise Rejected("Invalid or overly complex DOCX.")
        with archive.open("word/document.xml") as part:
            xml = part.read(2_000_001)
        if len(xml) > 2_000_000:
            raise Rejected("Word document is too complex. Paste the relevant section.")
    root = fromstring(xml, forbid_dtd=True)
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    if root.tag != w + "document":
        raise Rejected("Unsupported Word document format.")
    lines = []
    for p in root.iter(w + "p"):
        line = "".join((n.text or "") if n.tag == w+"t" else
                       "\t" if n.tag == w+"tab" else "\n" if n.tag in (w+"br", w+"cr")
                       else "" for n in p.iter())
        if line.strip():
            lines.append(line)
    warnings.append("Check tables and tracked changes. Headers, footers and images are skipped.")
    return "\n".join(lines)


def image(data, kind, warnings):
    from PIL import Image, ImageOps
    with Image.open(BytesIO(data), formats=["PNG","JPEG"]) as im:
        if im.format != ("PNG" if kind == "png" else "JPEG"):
            raise Rejected("Image type does not match its extension.")
        if im.width*im.height > 10_000_000 or max(im.size)>6000 or getattr(im, "is_animated", False):
            raise Rejected("Use a still image up to 10 megapixels and 6000 pixels per side.")
        im.thumbnail((1800,1800))
        rgba = ImageOps.exif_transpose(im).convert("RGBA")
        flat = Image.new("RGB", rgba.size, "white")
        flat.paste(rgba, mask=rgba.getchannel("A"))
    try:
        from rapidocr_onnxruntime import RapidOCR
        import numpy as np
        engine = RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1, use_cls=False)
    except Exception:
        raise Rejected("OCR unavailable on this server. Paste text or use a document.")
    rows, _ = engine(np.asarray(flat)[:,:,::-1].copy())
    warnings.append("OCR can misread words, amounts and dates. Check against the image.")
    return "\n".join(r[1] for r in rows or [])


def parse(kind, data):
    warnings = []
    if kind == "txt":
        text = data.decode("utf-8-sig")
    elif kind in ("xlsx","csv"):
        from sheet_reader import read_sheet
        text=read_sheet(kind,data,warnings,check)
    elif kind == "pdf":
        text = pdf(data, warnings)
    elif kind == "docx":
        text = docx(data, warnings)
    else:
        text = image(data, kind, warnings)
    text = check(text.replace("\r\n","\n").replace("\r","\n").strip())
    if not text:
        raise Rejected("No readable text. Try a clearer file or paste the message.")
    return dict(text=text, format=kind, warnings=warnings)


if __name__ == "__main__":
    kind = sys.argv[1]
    if sys.platform.startswith("linux") and kind in ("pdf","docx","xlsx","csv","txt"):
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (320*1024**2,)*2)
    try:
        output = parse(kind, sys.stdin.buffer.read())
    except Rejected as err:
        output = dict(error=str(err), status=422)
    except Exception:
        output = dict(error="Unreadable file. Check the format, remove password protection or paste text.", status=422)
    print(json.dumps(output))
