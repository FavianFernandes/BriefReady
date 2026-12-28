"""Check the configured release without a private link, database writes or model calls."""

import argparse
import json
import re
from urllib.request import Request, urlopen
from urllib.error import URLError
from urllib.parse import urljoin

VERSION = "0.4.0"


def require(ok, message):
    if not ok:
        raise SystemExit("FAIL " + message)
    print("PASS", message)


def read(url, method="GET", headers=None):
    try:
        with urlopen(
            Request(url, method=method, headers=headers or {}), timeout=90
        ) as response:
            return response.read(2_000_000).decode("utf-8"), response.headers
    except (URLError, TimeoutError, UnicodeError) as exc:
        raise SystemExit(
            f"Could not read {url} ({type(exc).__name__}). Check the service logs."
        ) from None


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--api", default="https://briefready-l2u8.onrender.com")
    p.add_argument("--site", default="https://briefready-murex-nine.vercel.app")
    opts = p.parse_args()
    api = opts.api.rstrip("/")
    site = opts.site.rstrip("/")
    try:
        health = json.loads(read(api + "/health")[0])
        schema = json.loads(read(api + "/openapi.json")[0])
    except json.JSONDecodeError:
        raise SystemExit(
            "The backend did not return JSON. Check the service URL."
        ) from None
    require(health.get("status") == "healthy", "API health")
    require(schema["info"]["version"] == VERSION, "API release " + VERSION)
    expected = ["/api/accounts/projects", "/api/privacy/preview"] + [
        "/api/projects/{project_id}/" + s
        for s in (
            "documents",
            "discussion",
            "alerts",
            "links",
            "readiness",
            "reviews",
            "handoff",
            "presence",
            "notifications",
        )
    ]
    require(set(expected) <= set(schema["paths"]), "Workspace routes")
    _, cors = read(
        api + "/api/projects",
        "OPTIONS",
        {
            "Origin": site,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,x-display-name,x-participant,x-file-name,x-image-label",
        },
    )
    require(cors.get("Access-Control-Allow-Origin") == site, "CORS for " + site)
    for path in (
        "/",
        "/project/00000000-0000-0000-0000-000000000000",
        "/handoff/00000000-0000-0000-0000-000000000000",
    ):
        html, _ = read(site + path)
        require(
            f'name="briefready-release" content="{VERSION}"' in html,
            "Frontend " + VERSION + " " + path,
        )
    script = re.search(r'<script[^>]+src="(/assets/[^"]+\.js)"', html)
    require(
        script and api in read(urljoin(site, script.group(1)))[0],
        "Vite production build points to " + api,
    )
    print(
        "Public checks passed. Verify the migration and real analysis with the two-profile demo in LIVE.md."
    )


if __name__ == "__main__":
    main()
