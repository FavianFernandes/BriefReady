import unittest
from io import BytesIO
from zipfile import ZipFile
from fastapi.testclient import TestClient
from main import app
from intake import MAX_FILE

class TestIntake(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def upload(self, name, data, status=200):
        r = self.client.post("/api/extract", files={"file":(name,data)})
        self.assertEqual(r.status_code, status, r.text[:240])
        if status==200:
            self.assertEqual(r.headers["cache-control"], "no-store")
        return r.json()

    def test_text(self):
        self.assertEqual(self.upload("a.TXT", "₹500\r\nNo payments".encode("utf-8-sig"))["text"], "₹500\nNo payments")

    def test_bad_uploads(self):
        for name,data,status in [("a.exe",b"A",415),("a.txt",b" ",422),("a.txt",b"",422),
                ("a.txt",b"X"*12001,422),("a.txt",b"X"*(MAX_FILE+1),413),("a.pdf",b"abc",422),
                ("a.docx",b"bad",422),("a.jpg",b"bad",422),("a.txt",b"\0abc",422)]:
            with self.subTest(name=name):
                self.upload(name,data,status)

    def test_docx(self):
        buf = BytesIO()
        with ZipFile(buf,"w") as z:
            z.writestr("[Content_Types].xml","<Types/>")
            z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Build a site</w:t></w:r></w:p></w:body></w:document>')
        self.assertEqual(self.upload("a.docx",buf.getvalue())["text"], "Build a site")

    def test_pdf(self):
        # A minimal text-only PDF with its own cross-reference table.
        stream=b"BT /F1 16 Tf 20 60 Td (Build a site) Tj ET"
        parts=[b"<< /Type /Catalog /Pages 2 0 R >>",b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n"%len(stream)+stream+b"\nendstream",b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
        pdf=b"%PDF-1.4\n"
        offsets=[]
        for i,body in enumerate(parts,1):
            offsets.append(len(pdf))
            pdf+=b"%d 0 obj\n"%i+body+b"\nendobj\n"
        start=len(pdf)
        pdf+=b"xref\n0 6\n0000000000 65535 f \n"+b"".join(b"%010d 00000 n \n"%x for x in offsets)
        pdf+=b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF"%start
        self.assertEqual(self.upload("a.pdf",pdf)["text"],"Build a site")

    def test_screenshot(self):
        from PIL import Image,ImageDraw,ImageFont
        im=Image.new("RGB",(900,200),"white")
        ImageDraw.Draw(im).text((20,40),"Build a bakery website",font=ImageFont.load_default(size=48),fill="black")
        buf=BytesIO()
        im.save(buf,"PNG")
        self.assertIn("bakery", self.upload("a.png",buf.getvalue())["text"].lower())
        buf=BytesIO()
        im.save(buf,"JPEG")
        self.assertIn("bakery", self.upload("a.jpeg",buf.getvalue())["text"].lower())

    def test_scanned_pdf(self):
        from PIL import Image,ImageDraw,ImageFont
        im=Image.new("RGB",(900,200),"white")
        ImageDraw.Draw(im).text((20,40),"Build a bakery website",font=ImageFont.load_default(size=48),fill="black")
        buf=BytesIO()
        im.save(buf,"PDF")
        res=self.upload("scan.pdf",buf.getvalue())
        self.assertIn("bakery",res["text"].lower())
        self.assertIn("OCR",str(res["warnings"]))
