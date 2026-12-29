"""Optional Playwright regression. Local services and disposable data only."""

from playwright.sync_api import sync_playwright
from test_round3 import spec
import os
import re
from openpyxl import load_workbook
from io import BytesIO

url = "http://127.0.0.1:5173"
if os.getenv("BRIEFREADY_RUN_DB_TESTS") != "1":
    raise SystemExit("Start a disposable local API and Vite first. See ROUND3.md.")
d = spec()
d["execution"] = {}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    errors = []

    def page(w=1400):
        a = b.new_page(viewport={"width": w, "height": 920})
        a.on("pageerror", lambda e: errors.append(str(e)))
        a.set_default_timeout(5000)
        return a

    def click(a, txt):
        a.get_by_role("button", name=txt, exact=True).first.click()

    def goto(a, key):
        a.goto(
            url + "/project/" + pid + "#token=" + r[key + "_token"],
            wait_until="domcontentloaded",
        )

    a = page()
    try:
        a.goto(url + "/#workspace", wait_until="domcontentloaded")
        a.locator("#request-input").fill("Build a site for dev@example.org")
        a.locator(".analyse-button").click()
        a.locator("dialog textarea").wait_for()
        assert a.locator("dialog textarea").input_value() == "Build a site for [EMAIL]"

        def inference(route):
            message = route.request.post_data_json["request"]
            assert message == "Build a site for [EMAIL]"
            report = dict(d["report"], original_request=message)
            report["requirements"][0]["evidence"] = "a site"
            report["questions"][0]["question"] = "What is your budget?"
            route.fulfill(json=report)

        a.route("**/api/analyze", inference)
        click(a, "Send reviewed text")
        a.wait_for_timeout(500)
        assert "[EMAIL]" in a.locator("body").inner_text()
        print("PASS privacy")
        a.get_by_role("tab",name="Client View").click()
        a.locator(".ss-main-client .ss-client-q input").first.wait_for()
        assert "What is your budget?" in a.locator(".ss-main-client").inner_text()
        a.get_by_role("tab",name="Studio",exact=True).click()
        print("PASS Studio client preview")
        a.locator("button").filter(has_text="Generate & Share").first.click()
        with a.expect_response(
            lambda res: res.request.method == "POST" and res.url.endswith("/projects")
        ) as created:
            click(a, "Generate Dashboard")
        assert created.value.status == 201, created.value.text()[:200]
        r = created.value.json()
        pid = r["project"]["id"]
        assert (
            r["project"]["content"]["report"]["checklist"][0]["requirement_id"] == "R1"
        )
        assert r["project"]["content"]["controls"]["Q1"]["type"] == "budget"
        print("PASS Scope Studio and portal creation")
        goto(a, "client")
        a.get_by_role("button", name=re.compile("Decisions \\(")).first.click()
        with a.expect_response(lambda res: res.request.method == "PUT") as ans:
            a.locator(".iq-preset-row button").first.click()
        assert ans.value.status == 200, ans.value.text()
        print("PASS client autosave")
        client = a
        a = page()
        goto(a, "owner")
        click(a, "Readiness & access")
        with a.expect_response(
            lambda res: res.request.method == "POST" and res.url.endswith("/reviews")
        ) as review:
            click(a, "Accept revision")
        assert review.value.status == 200, review.value.text()
        a.get_by_text("Acceptance criteria and scope links").click()
        a.locator(".br3 details textarea").first.fill(
            "User can book an appointment in a free slot."
        )
        with a.expect_response(lambda res: res.request.method == "PUT") as put:
            click(a, "Save execution details")
        assert put.value.status == 200, put.value.text()
        a.wait_for_timeout(300)
        with a.expect_response(
            lambda res: res.url.endswith("/approve") and res.request.method == "POST"
        ) as approve:
            click(a, "Approve Project")
        assert approve.value.status == 200
        print("PASS decision, criteria and owner approval")
        a = client
        a.reload(wait_until="domcontentloaded")
        with a.expect_response(
            lambda res: res.url.endswith("/approve") and res.request.method == "POST"
        ) as approve:
            click(a, "Approve Project")
        assert approve.value.json()["locked"]
        print("PASS client approval")
        a = page()
        goto(a, "owner")
        click(a, "Readiness & access")
        click(a, "Preview approved handoff")
        with a.expect_download() as download:
            click(a, "Download Excel")
        assert (
            load_workbook(BytesIO(download.value.path().read_bytes()))["Scope"].max_row
            == 3
        )
        a.get_by_text("Access links and project data").click()
        click(a, "Share approved snapshot")
        field = a.locator(".br3 input[readonly]")
        field.wait_for()
        share = field.input_value()
        owner = a
        a = page(390)
        a.goto(share, wait_until="domcontentloaded")
        a.get_by_text("Agreed requirements").wait_for()
        assert a.evaluate("document.documentElement.scrollWidth") <= 390
        print("PASS mobile snapshot and Excel")
        click(owner, "Check removed images")
        owner.get_by_text("No removed images in storage.").wait_for()
        owner.on(
            "dialog",
            lambda dialog: (
                dialog.accept("ROTATE") if dialog.type == "prompt" else dialog.accept()
            ),
        )
        with owner.expect_response(
            lambda res: res.url.endswith("/revoke") and res.request.method == "POST"
        ) as rev:
            click(owner, "Revoke")
        assert rev.value.status == 200
        a.reload(wait_until="domcontentloaded")
        a.get_by_text("Handoff unavailable.").wait_for()
        print("PASS revoked link")
        if not owner.get_by_role("button", name="Replace developer link").is_visible():
            owner.get_by_text("Access links and project data").click()
        with owner.expect_response(
            lambda response: response.url.endswith("/rotate-owner")
        ) as rotate:
            click(owner, "Replace developer link")
        assert rotate.value.status == 200
        owner.wait_for_function(
            "old => !location.hash.includes(old)", arg=r["owner_token"]
        )
        click(owner, "Readiness & access")
        owner.get_by_text("Execution readiness").wait_for()
        print("PASS owner rotation")
        assert not errors, errors
    except Exception:
        print("Errors", errors)
        print("Inspect local browser state without sharing tokens.")
        raise
