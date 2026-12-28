# BriefReady 0.4.0 | Installation and release

This package builds on FavianFernandes/BriefReady at 3a1a37c55b4f05aae3918f78be228070d7a0cd0a. The archive includes a complete source copy under source, plus a patch for your existing repository. Use the installer for Git work. The source copy has no Git history or credentials.

## Favian | Prepare the branch

Use Git, Python 3.12 and Node 22.19 or a compatible newer version. Start PowerShell in your original BriefReady-R3 checkout on the Desktop. If your checkout is called BriefReady instead, change the first line. The existing Python executable is used to create an isolated virtual environment. A system Python 3.12 installation also works.

```powershell
Set-Location "$HOME\Desktop\BriefReady-R3"
Expand-Archive "$HOME\Downloads\BriefReady-Live.zip" "$HOME\Downloads\BriefReady-Live" -Force
& "$HOME\Desktop\BriefReady\backend\.venv\Scripts\python.exe" "$HOME\Downloads\BriefReady-Live\install.py"
```

The installer creates a sibling worktree called BriefReady-Live on feature/round3-live. It stages the patch, installs dependencies, checks Python packages, runs offline tests, lints and builds the frontend. It leaves your existing files and database alone. With the offline installer, 32 database-dependent tests should be skipped. A TestClient deprecation warning can appear. Stop on an error. If the dependency download was interrupted, repeat the last command. Applying the same patch again is safe. If your branch has moved beyond the baseline, review the newer commits before merging.

After the final PASS, inspect the staged files and push the feature branch. Do not stage .env, keys or customer data.

```powershell
Set-Location "$HOME\Desktop\BriefReady-Live"
git diff --cached --stat
git commit -m "Integrate live client review, protected files and validated execution handoff"
if ($LASTEXITCODE -eq 0) { git push -u origin feature/round3-live }
```

Open the [comparison with main](https://github.com/FavianFernandes/BriefReady/compare/main...feature/round3-live) and review it together. Keep both services on the same commit. If Kushal has newer work on another branch, merge it into a test branch and repeat the checks there.

## Test locally

Use an empty, disposable PostgreSQL database with schema creation permission. Never use live customer data for tests. In the new backend directory, copy .env.example to .env once if no local file exists. Set DATABASE_URL privately. Use DATABASE_SSLMODE=disable only for a local test server without TLS. Leave the hosted default at require. Add a Groq key only for real AI analysis. Local OCR, manual intake and the database tests work without it.

```powershell
Set-Location "$HOME\Desktop\BriefReady-Live\backend"
$python = ".\.venv\Scripts\python.exe"
& $python database.py
if ($LASTEXITCODE -ne 0) { throw "Check the test database connection." }
$env:BRIEFREADY_RUN_DB_TESTS = "1"
try { & $python -m unittest discover -v } finally { Remove-Item Env:BRIEFREADY_RUN_DB_TESTS }
if ($LASTEXITCODE -ne 0) { throw "Check the failed test." }
& $python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Leave that running. In a second terminal start the frontend.

```powershell
Set-Location "$HOME\Desktop\BriefReady-Live\frontend"
$env:VITE_API_URL = "http://127.0.0.1:8000"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

For browser regression tests, use a third terminal. Both scripts create synthetic records in the disposable database. The first intercepts the AI response. The second exercises one developer and two clients. A browser trace or screenshot can expose private links.

```powershell
Set-Location "$HOME\Desktop\BriefReady-Live\backend"
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install playwright
& $python -m playwright install chromium
$env:BRIEFREADY_RUN_DB_TESTS = "1"
try {
    & $python browser_round3.py
    if ($LASTEXITCODE -ne 0) { throw "Review the Round 3 failure." }
    & $python browser_team.py
} finally { Remove-Item Env:BRIEFREADY_RUN_DB_TESTS }
```

## Production release

1. Before merging, back up PostgreSQL and confirm you can restore it. Record the last working deployments. Remove any previous demo links that were shared in logs or chat. Replace exposed developer links, store the replacement privately, and revoke old client links. Rotating a developer link clears associated account bookmarks. Existing client links need separate revocation.
2. Review automatic deploy settings first. Hold frontend promotion until the new backend is healthy. Use main for both production services after the merge. A Vercel preview requires its own API URL and an allowed preview origin. Prefer a separate test database and API for previews.
3. On Render use root backend, Python 3.12, build command `python -m pip install -r requirements.txt` and start command `python database.py && python -m uvicorn main:app --host 0.0.0.0 --port $PORT`. Keep one worker for the in-memory WebSocket rooms. The schema setup includes team_schema.sql in the same transaction. It can run again on restart. Keep the existing DATABASE_URL and GROQ_API_KEY in Render. Set FRONTEND_ORIGINS to the exact frontend origin, currently https://briefready-murex-nine.vercel.app. Local Vite origins are already allowed. Never use a wildcard. Leave BRIEFREADY_RUN_DB_TESTS unset.
4. Confirm /openapi.json reports 0.4.0. On Vercel use root frontend, Vite, install `npm ci`, build `npm run build`, output dist and production VITE_API_URL set to https://briefready-l2u8.onrender.com. Rebuild after changing the value. Keep the project and handoff rewrites. No private key belongs in a VITE_ variable.
5. Run the public deployment check from the new worktree. It reads health, version, routes, CORS, application HTML, deep links and the built API address without creating records or invoking AI. It checks the build served online, so it should fail against an older release.

```powershell
Set-Location "$HOME\Desktop\BriefReady-Live"
& ".\backend\.venv\Scripts\python.exe" ".\backend\verify_deploy.py"
```

6. Run the actual demo below on a synthetic project with the real provider. Verify the saved data after reload. If the migration fails, stop promotion, inspect the API logs and correct permissions or connection settings. If a deployed client regresses, return both services to the previously recorded matching builds. Keep existing tables and backups. Avoid destructive rollback scripts.

## Kushal | Demo and browser verification

See KUSHAL.md for a longer checklist. Use separate profiles for developer, client and second client. Do not send a developer URL to a client.

1. Paste “Build a website where customers can reserve an appointment. Budget is flexible. Contact alex@example.org.” Show the masked email, edit the outgoing text and use Send reviewed text. Verify the scope quotes refer to that version. Manual start is available if the provider is down. A manual result should be described as manual.
2. Keep one confirmed deliverable, a budget decision and a deadline. Show the visual Client View, then generate the portal. Try the budget slider, calendar, colours, typography, a design poll and a private reference image. Switch between guided and full views. Reload to verify saved choices. Scope Studio is a preview. Persistent attachments live inside a generated project.
3. Set different display names. In Decisions, focus an answer in one browser and show the name and active field in another. Save an edit. Open the inbox and expand a change to see earlier and current values. In Team & files add a document, reply to a comment and request a change. Address a request after revising scope or decline with a reason.
4. In Readiness & access, show a pending recommendation, the answer behind it and the affected requirement. Accept, reassign or reject it. Show the impact and dependency view. Attach a measurable acceptance criterion to each deliverable. Clarify remaining items or explicitly defer nonessential work. Resolve mandatory questions, high-priority questions, pending decisions and change requests. Save execution details.
5. Default approval requires the developer and one client. For multiple representatives, issue a separate link per person and select Require signature for each before anyone approves. Each change to the required list starts a new revision. Replace expired required links and make the old ones optional. Both clients and the developer must sign the same revision. Share a frozen handoff and open the five-sheet Excel file. Reopen the project and show that the prior snapshot is unchanged. Revoke its link and reload. Existing downloaded copies cannot be recalled.

## Operation and limitations

- The API receives uploaded requests for extraction and text for privacy review. Only the reviewed analysis text goes to Groq in the normal UI. The optional design concept sends the two selected categories to Groq. Detection is pattern-based. Inspect business names, confidential details, amounts and OCR output manually. Avoid real secrets. External reference images may contact their hosts.
- Intake supports up to five files of 5 MiB each, 12,000 combined characters, up to 20 pages per PDF and OCR fallback for up to four pages without selectable text. CSV and XLSX are supported. Check spreadsheet order and values before approval.
- Team attachments are private to holders of project access, with ten files up to 5 MiB each. They are separate from the approved snapshot and inspiration images. Downloads are untrusted. There is no malware scanner. Project deletion removes project rows in the active database. Backup retention belongs to the hosting provider.
- Optional developer accounts use an Argon2 password hash and a 12-hour session. Add projects from an owner link. Keep a recovery copy. Client identity comes from possession of a link. Names are self-selected and signatures record approval by link. This is not verified legal identity.
- Live messages signal refreshes and approximate cursor positions. Saved data is fetched via authorized HTTP. Presence reservations last up to 45 seconds after the last heartbeat. Stale saves are rejected. An open socket rechecks permission every 15 seconds. Cursor positions can differ with screen layout. In-app activity persists even when push delivery fails.
- Optional external alerts require backend-only configuration. SMTP uses TLS, SMTP_HOST, SMTP_PORT (default 465), SMTP_USER, SMTP_PASSWORD and a single BRIEFREADY_ALERT_TO mailbox. Web Push needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (mailto contact). Enable them per project in Team & files. Delivery is best effort. Push support depends on the browser and HTTPS. Leave these variables unset to use the in-app inbox alone.
- Reconciliation and impact suggestions use explicit references and rules. Review them before accepting. Cost and schedule estimates are local calculations from your own hours and rate. The system cannot guarantee complete conflict detection or estimate work from an incomplete brief.
