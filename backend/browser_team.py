"""Exercise three isolated browser sessions against disposable local services."""

import os
import re
from playwright.sync_api import sync_playwright
from test_portal import demo_content
from interactive import REF

if os.getenv("BRIEFREADY_RUN_DB_TESTS") != "1":
    raise SystemExit("Run only against disposable local data.")
url = "http://127.0.0.1:5173"
api = "http://127.0.0.1:8000/api/projects"
d = demo_content()
types = "text yes_no single multiple image website color palette font date budget locations image_reference".split()
d["report"]["questions"] = []
d["controls"] = {}
d["references"] = []
for kind, values in {
    "image": ["https://example.com/a", "https://example.com/b"],
    "website": ["https://example.com/", "https://example.org/"],
    "color": ["#011122", "#aabbcc"],
    "font": ["Georgia", "Arial"],
}.items():
    for n, v in enumerate(values):
        d["references"].append(dict(id=kind + str(n), kind=kind, label=v, value=v))
for kind in types:
    d["report"]["questions"].append(
        dict(id=kind, priority="medium", question="Review " + kind, requirement_id="R1")
    )
    options = (
        ["A", "B"]
        if kind in ("single", "multiple")
        else [REF[kind] + str(i) for i in range(2)]
        if kind in REF
        else []
    )
    d["controls"][kind] = dict(type=kind, options=options)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    errors = []

    def button(page, name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def open_page(name, role, w):
        a = browser.new_page(viewport={"width": w, "height": 920})
        a.on("pageerror", lambda e: errors.append(str(e)))
        a.set_default_timeout(6500)
        a.route("https://example.com/**", lambda r: r.abort())
        a.add_init_script(f'localStorage.setItem("br.name","{name}")')
        a.goto(
            url + "/project/" + pid + "#token=" + project[role + "_token"],
            wait_until="domcontentloaded",
        )
        a.locator(".br-room .on").wait_for()
        a.get_by_role("button", name=re.compile(r"Decisions \(")).first.click()
        return a

    def width(a):
        assert a.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
            a.evaluate("document.documentElement.scrollWidth")
        )

    req = browser.new_context().request
    project = req.post(api, data=dict(content=d)).json()
    pid = project["project"]["id"]
    base = api + "/" + pid
    dev = open_page("Favian", "owner", 1360)
    a = open_page("Alex", "client", 390)
    b = open_page("Blair", "client", 1140)
    a.locator(".br-person").filter(has_text="Blair").wait_for()

    def q(name, page=a):
        return page.locator('[data-claim="' + name + '"]')

    width(a)
    q("text").locator("textarea").focus()
    b.locator(".br-person").filter(has_text="Editing Review text").wait_for()
    assert q("text", b).get_attribute("data-editor") == "Alex"
    q("text").locator("textarea").fill("Real time update")
    b.wait_for_function(
        """()=>document.querySelector('[data-claim="text"] textarea')?.value==="Real time update" """
    )
    print(
        "PASS named avatars, live editing indicators, reservation, client/client sync",
        flush=True,
    )
    button(a, "One at a time")
    assert a.locator(".portal-q-card").count() == 1
    button(a, "Show all")
    for kind, selector in zip(
        types[1:11],
        [
            ".iq-yesno-btn",
            ".iq-choice-card",
            ".iq-choice-card",
            ".iq-visual-select-area",
            ".iq-visual-select-area",
            ".iq-swatch-dot",
            ".iq-palette-card",
            ".iq-font-card",
            ".iq-preset-row button",
            ".iq-preset-row button",
        ],
    ):
        q(kind).locator(selector).first.click()
    q("budget").locator('input[type="range"]').last.press("ArrowRight")
    q("locations").locator('input[type="text"]').fill("Bengaluru")
    q("locations").locator('input[type="text"]').press("Enter")
    q("image_reference").locator("button.iq-visual-card").first.click()
    a.locator(".portal-poll-opt").first.click()
    a.get_by_role("button", name="Decisions (Complete)").first.wait_for()
    a.wait_for_timeout(1800)
    state = req.get(
        base, headers={"Authorization": "Bearer " + project["owner_token"]}
    ).json()
    assert set(state["content"]["answers"]) == set(types), list(
        state["content"]["answers"]
    )
    width(a)
    print(
        "PASS 13 controls, guided mode, calendar, budget and stored responses",
        flush=True,
    )
    button(b, "Team & files")
    button(a, "Team & files")
    a.locator("#br-message textarea").fill("Does pickup require a time slot?")
    button(a, "Post comment")
    b.get_by_text("Does pickup require a time slot?", exact=True).wait_for()
    a.locator('.br-team input[type="file"]').set_input_files(
        {"name": "Notes.txt", "mimeType": "text/plain", "buffer": b"Test file"}
    )
    b.locator("fieldset").get_by_text("Notes.txt", exact=True).wait_for()
    with b.expect_download() as event:
        button(b, "Download")
    assert event.value.path().read_bytes() == b"Test file"
    width(a)
    button(a, "Readiness & access")
    a.get_by_text("Requirement map").click()
    width(a)
    print("PASS discussion, document download and 390px layout", flush=True)
    intro = browser.new_page()
    intro.goto(url + "/#workspace", wait_until="domcontentloaded")
    intro.locator(".upload-hidden-input").set_input_files(
        [
            dict(name="a.txt", mimeType="text/plain", buffer=b"Build a project."),
            dict(name="b.txt", mimeType="text/plain", buffer=b"Include pickup."),
        ]
    )
    intro.wait_for_function(
        "()=>document.querySelector('#request-input').value.includes('Include pickup.')",
        timeout=6000,
    )
    assert "Build a project." in intro.locator("#request-input").input_value()
    intro.locator(".analyse-button").click()
    button(intro, "Start manually without AI")
    intro.locator(".ss-lens-switch").wait_for()
    print("PASS manual intake")
    button(dev, "Team & files")
    dev.locator(".br-account summary").click()
    from uuid import uuid4

    dev.locator(".br-account input[name=username]").fill(uuid4().hex)
    dev.locator(".br-account input[name=password]").fill(uuid4().hex)
    button(dev, "Register")
    button(dev, "Add this project to my account")
    dev.get_by_role("button", name="Unlink", exact=True).wait_for()
    dev.goto(url + "/#workspace", wait_until="domcontentloaded")
    dev.reload(wait_until="domcontentloaded")
    dev.locator(".br-account summary").click()
    button(dev, "Open project")
    dev.locator(".br-room").wait_for()
    assert "#token=" not in dev.url
    button(dev, "Team & files")
    dev.locator(".br-account summary").click()
    button(dev, "Sign out")
    dev.locator("#request-input").wait_for()
    print("PASS account registration, bookmark, session access and logout")
    assert not errors, errors
    print("PASS batch intake and no page exceptions", flush=True)
    browser.close()
