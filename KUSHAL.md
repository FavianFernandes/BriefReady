# BriefReady | Kushal's frontend handoff

Kushal, the Round 3 branch includes the React integration. Please test this version with Favian before we release. Keep your newer UI work and merge it carefully if it has moved since main at 3a1a37c. Avoid replacing the integrated frontend with an older Scope Studio build.

## Get the right build

After Favian pushes the branch, run these commands from your existing BriefReady checkout. Use a fresh worktree so your local edits stay safe.

    git fetch origin feature/round3-live
    git worktree add --detach ..\BriefReady-Live-QA FETCH_HEAD
    Set-Location ..\BriefReady-Live-QA\frontend
    npm.cmd ci
    npm.cmd run build
    $env:VITE_API_URL="http://127.0.0.1:8000"
    npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort

Use that API URL only if the new FastAPI server is running on your machine. Otherwise set VITE_API_URL to the HTTPS staging API Favian gives you, then restart Vite. Both sides must be on the same release. Check that /openapi.json reports 0.4.0 before testing.

## Review the actual user journey

Use separate browser profiles for developer and client and a fresh sample for each run.

1. Paste “Build a salon booking site. My budget is flexible. Contact alex@example.org.” Confirm the review dialog masks the email. Cancel once and check no POST to /api/analyze was made. Review again and send. Check the saved original is the text you approved. Try CSV or XLSX too. Only visible values are intended for intake.
2. In Scope Studio check the evidence drawer, editable brief, delivered task IDs, priority order, print and copy actions. Keep a budget question and confirmed booking task. Use Generate & Share and save the developer link privately. Only the client link goes to the second profile.
3. In Decisions check the budget slider, currency, presets and custom amount. Check that an exact calendar day survives reload. Cover all 13 controls over several projects. They are text, yes/no, single choice, multiple choice, image choice, website, colour, palette, font, date, budget, locations and image reference. Also exercise polls and the Inspiration Board. Upload a synthetic image and reopen the client workspace to check persistence. Never use /api/extract as image storage. On a throwaway project, remove a sample image, save, then use Check removed images to erase it. Confirm the earlier revision stays visible but cannot be restored with a missing image.
4. Verify the client can answer, vote and add references, while scope, access settings and developer reviews remain protected. Check simultaneous edits in two client tabs. A conflict should prompt a refresh, never silently overwrite another answer.
5. On Readiness & access inspect a proposal before accepting. Check reassigning a target, editing wording, rejecting with a reason, impact, the updated brief, and a revised answer requiring another review. Add acceptance criteria for each task and save. Confirm unresolved required answers block release.
6. Approve the same revision in both sessions. Preview the handoff and download the five-sheet Excel workbook. Share an approved snapshot in a fresh private window. Reopen and edit the workspace. That shared version must stay unchanged. Revoke its link and reload. It must be unavailable. Do not record any tokens.
7. At 390 px and desktop widths test the privacy dialog, decision editor, keyboard focus, date selector, slider, longer labels, errors, readiness, links, and handoff. Check for clipping or sideways scrolling. In staging, open /project and /handoff deep links directly and after refresh. Never paste a bearer link into an issue or screenshot.

## Three-person check

1. Use three independent browser profiles. One developer opens their own link. Two clients open client links and choose different display names. On Decisions, focus the same question. Check that the other browser shows the editor and cannot overwrite the active edit. After saving, verify that both other screens receive the answer. Compare an activity event with its previous value. Mark the inbox read in just one profile.
2. Use One at a time on a 390 px screen, return to Show all and reload. Open Team & files. Discuss one requirement, add a sample document, download it in another session and request a change. Verify that approval is blocked until the developer responds with a reason. Check the instructions in LIVE.md for editing a locked project.
3. On a second project designate two separate client links as required. Each change of required signers creates a revision. Have one client sign, confirm the project is still unlocked, then approve as developer and collect the remaining signature. Download the Excel snapshot and check both representative names. Only share redacted screenshots with Favian.

## Where to look

PrivacyReview.jsx and App.jsx handle the reviewed text. ProjectDashboard.jsx and ExecutionPanel.jsx manage decisions, access, readiness and snapshots. portalApi.js wraps authenticated calls. scopeStudioUtils.js retains backend checklist entries. Keep the existing frontend/vercel.json rewrites. For a failure, send Favian the action, role, viewport, route without tokens, status, sanitized message, and revision.

## Release

Use the reviewed merged commit in both services. Vercel root frontend, install npm ci, build npm run build, output dist. Production VITE_API_URL should be https://briefready-l2u8.onrender.com if that remains the Render service. No keys or client tokens belong in a VITE_ variable. Favian must allow the exact frontend origin and run the schema upgrade first. After the production build, repeat the two-profile test on https://briefready-murex-nine.vercel.app and confirm the commit before sharing the site.

## 45-second demo

Show an email disappearing before AI analysis. Let the client choose a budget, then show the developer the exact proposed change. Accept it and show the remaining readiness blocker. Complete the criterion, collect both approvals, open the frozen Excel handoff and revoke a temporary sharing link.
