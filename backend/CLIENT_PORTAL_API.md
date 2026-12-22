# BriefReady client portal backend

This addition keeps `POST /api/analyze` and its existing response format unchanged.
It provides persistent, private-link workspaces for the Generate Dashboard workflow.

## Local setup (Windows PowerShell)

From the existing backend folder:

```powershell
python -m pip install "psycopg[binary]>=3.2,<4"
python database.py
python -m unittest test_analyzer test_portal -v
$env:BRIEFREADY_RUN_DB_TESTS = "1"
python -m unittest test_portal -v
Remove-Item Env:BRIEFREADY_RUN_DB_TESTS
python -m uvicorn main:app --reload
```

Keep the existing `backend/.env` private. It must include `DATABASE_URL` with
the Render External Database URL during local development. Never put a real
credential inside `.env.example`, source files, or a Git commit.
For the deployed backend, configure the Internal Database URL in Render's
environment variables. The database must be initialized before portal routes
can use it. Set `FRONTEND_ORIGINS` to the exact production frontend origin(s),
separated by commas. Do not add paths or use a wildcard.

The optional DB tests create temporary synthetic projects in the configured
database, exercise API actions, and delete only their own project IDs. They
are not intended to run on a production customer database.
The local socket-only test override `DATABASE_SSLMODE=disable` is not needed
and must not be used against Render.

## API contract for the frontend

All JSON requests use `Content-Type: application/json`. The current API base
URL for local testing is `http://127.0.0.1:8000`. Use the deployed backend URL
after portal changes are merged and deployed.

### 1. Create / generate dashboard

`POST /api/projects` (returns 201)

Use the real `AnalyzeResponse` returned by `POST /api/analyze` in the report
field below. This is a valid small example that can be pasted into Swagger.

```json
{
  "content": {
    "title": "Salon booking site",
    "report": {
      "original_request": "Build an appointment booking site.",
      "requirements": [
        {
          "id": "R1",
          "category": "deliverable",
          "title": "Booking site",
          "detail": "Build an appointment booking site.",
          "status": "confirmed",
          "evidence": "Build an appointment booking site."
        }
      ],
      "draft_brief": [
        {
          "label": "Website",
          "value": "Appointment booking site",
          "status": "confirmed",
          "requirement_id": "R1"
        }
      ],
      "checklist": [
        {
          "id": "D1",
          "text": "Appointment booking site",
          "requirement_id": "R1",
          "checked": false
        }
      ],
      "questions": [
        {
          "id": "Q1",
          "question": "Who will supply the service list?",
          "priority": "high",
          "requirement_id": ""
        }
      ]
    },
    "answers": {},
    "polls": [
      {
        "id": "P1",
        "question": "Which design style do you prefer?",
        "options": ["Minimal", "Classic"],
        "selected_option": null
      }
    ],
    "references": [
      {
        "id": "REF1",
        "kind": "color",
        "label": "Primary colour",
        "value": "#185C45"
      }
    ]
  },
  "edit_deadline": null
}
```

Date limits can be null or a future ISO 8601 timestamp with an explicit
timezone offset, for example `2027-01-15T18:00:00+05:30`.

Response fields:

- `project`: saved ProjectView, as specified below.
- `owner_token`: developer access secret.
- `client_token`: client access secret.

Keep both secrets private and display/copy the client link separately.
The backend stores only their SHA-256 digests and returns the raw secrets
only when a new project is created. If a link is lost, this prototype
cannot recover the original secret.

The frontend generates the links using its actual origin and route:

```javascript
const ownerLink = `${window.location.origin}/project/${created.project.id}#token=${created.owner_token}`;
const clientLink = `${window.location.origin}/project/${created.project.id}#token=${created.client_token}`;
```

The frontend must implement that route (including a hosting SPA fallback so
it works when opened directly). The token is in the fragment so it is not
sent as part of the page URL to the host. Read it in the frontend and send
it only to BriefReady's backend in the Authorization header. Do not send
it to analytics, logs, third-party APIs, image URLs or other projects.
Do not send the owner link to the client. Render client-provided text
safely as text rather than HTML.

### 2. Fetch the dashboard

`GET /api/projects/{project_id}`

All project-specific routes require:

```http
Authorization: Bearer <owner-or-client-token>
```

In Swagger use the Authorize button and paste the raw token (without the
word Bearer). Use the owner or client token separately to test each role.

A ProjectView contains:

| Field | Type and meaning |
|---|---|
| id | UUID identifying the project |
| role | "developer" or "client", derived from access token |
| content | Full saved content object (title, report, answers, polls, references) |
| revision | Integer version of the editable project |
| locked | True when both roles have approved the current version |
| developer_approved | Developer approved this revision |
| client_approved | Client approved this revision |
| edit_deadline | ISO timestamp or null |
| editing_expired | Whether editing deadline has passed |
| access_requested | Whether the client requested access |
| can_edit | Whether this role is allowed to edit now |
| created_at, updated_at | ISO timestamps |

### 3. Edit and save

`PUT /api/projects/{project_id}`

```javascript
const saved = await fetch(api + "/api/projects/" + project.id, {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + token
  },
  body: JSON.stringify({
    expected_revision: project.revision,
    content: editedContent
  })
});
```

Send the complete new content object, preserving the original request and
any unchanged fields. This allows updates, additions, deletions, answers,
poll selections and reference choices. All items require unique IDs within
their list. Remove any saved answer when deleting its question. Source
quotations must match the original wording. New manual requirements
can have null evidence; the UI should describe those as manually entered.

Example answer: `content.answers.Q1 = "The client will provide the menu."`

Poll choices must be among the poll's options; the current prototype
stores one selected option per poll (single client decision).

Reference kinds:
- website or image: HTTP(S) URL, preferably HTTPS. These are links only;
  the backend does not fetch or store the remote image.
- color: six-digit hex value such as `#185C45`.
- font: font name such as `Inter`.

Debounce autosave after typing has paused or save when the user finishes a
field. Store the returned ProjectView and **new revision** after successful
saves. Concurrent changes return 409. Keep the user's unsaved draft and
offer to refresh and reconcile; do not silently overwrite the other user's
work. A content change clears both previous approvals.

### 4. Activity notifications

`GET /api/projects/{project_id}/activity?after=0`

Returns `{events, next_after, has_more}`. Each event has id, actor, action,
revision, changes and created_at. Events are sorted oldest-first, and
`next_after` is the cursor for the next request.

Fetch existing events on opening the dashboard. While the page is visible,
poll roughly every 10-15 seconds, using `next_after` as the next cursor.
Page through `has_more` before advancing to periodic polling. Use event
actor to identify changes from the other role and show a bell or toast.
On new events, refresh ProjectView if there are no unsaved local changes.
An activity entry identifies the changed requirement, question, answer,
poll or reference. A draft-brief change is recorded as a section update.
There is one event per accepted content save, not per keystroke.

### 5. Mutual approval and locking

`POST /api/projects/{project_id}/approve`

Body: `{"expected_revision": 2}` (use the actual current revision).

Each role approves independently. Once both approve the same content
revision, the server locks it. Neither role can edit the locked brief
until the developer reopens it explicitly.

### 6. Access requests and grant / reopen

`POST /api/projects/{project_id}/request-access`

Client only, no body. Available after the deadline or after locking.

`POST /api/projects/{project_id}/reopen`

Developer only. Body:

```json
{
  "expected_revision": 2,
  "edit_deadline": null
}
```

Use a new future timestamp to set another deadline, or null for no
deadline. Reopening clears the approvals and pending access request,
unlocks the document and increments the revision.

### Error codes

| HTTP code | Meaning |
|---|---|
| 401 | Missing or syntactically invalid token |
| 403 | Role is not allowed to perform that action |
| 404 | Unknown project or token does not belong to the project |
| 409 | Revision conflict or action is not currently applicable |
| 422 | Invalid content or deadline |
| 423 | Locked or expired for this role |
| 503 | Project database unavailable |

## Scope and limitations

These are role-specific, high-entropy bearer links for a demonstration.
They are not individual user accounts, enterprise identity, or a guarantee
of confidentiality. Anyone holding a valid link has that role's privileges.
Use fictional project data while evaluating the prototype. The editing
deadline limits client edits and approval but does not revoke client read
access. Full account authentication, invitation rotation/revocation,
storage retention, abuse prevention and organisation isolation need further
work. Also pending: raw document upload, live participant avatars and
field-level presence, push notifications beyond in-app polling, and full
rollback/version history. Database and AI service deployment tests are
still required on Render after integration.
