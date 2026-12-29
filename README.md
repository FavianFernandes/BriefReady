<div align="center">

# BriefReady

### Clarify first. Build with confidence.

**From an informal client request to an evidence-backed, collaboratively refined, mutually approved project specification.**

![Release](https://img.shields.io/badge/Release-0.4.0-0d9488?style=flat-square)
![Round](https://img.shields.io/badge/CodeUnited%20India%202026-Round%203-d4a574?style=flat-square)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Data%20layer-4169e1?style=flat-square&logo=postgresql&logoColor=white)

[![Open BriefReady](https://img.shields.io/badge/OPEN%20BRIEFREADY-Live%20product-0d9488?style=for-the-badge)](https://briefready-murex-nine.vercel.app/)
[![API Documentation](https://img.shields.io/badge/EXPLORE-API%20documentation-334155?style=for-the-badge)](https://briefready-l2u8.onrender.com/docs)

[What we built](#what-we-built) · [Try the product](#try-the-product) · [Round 3 improvements](#round-3-improvements) · [Architecture](#architecture) · [Testing](#testing-and-verification) · [Run locally](#run-locally)

**Team Face_Galaxy | CodeUnited India 2026 | Final product**

</div>

---

## At a glance

BriefReady is a requirement engineering and client collaboration platform for freelancers, software agencies, development teams and their clients. It analyses project requests, identifies what is confirmed or unresolved, gathers decisions through interactive controls, reconciles those decisions with the requirements, and helps both sides approve the same project scope before implementation begins.

Instead of stopping at an AI-generated brief, BriefReady manages the journey from **initial request to validated execution handoff**.

| 13 interactive response types | 3 requirement states | 4 readiness areas | 5 Excel worksheets |
| :---: | :---: | :---: | :---: |
| Purpose-built client decisions | Confirmed, Unclear, Missing | Scope, Decisions, Delivery, Signatures | Handoff, Scope, Deliverables, Decisions, Open items |

### Round 3 delivery at a glance

| Committed improvement | Final product capability |
| --- | --- |
| Privacy-first security | Review data before external AI analysis; issue, expire and revoke project access. |
| Closed-loop requirement reconciliation | Connect client decisions with developer-reviewed scope updates. |
| Scope intelligence and validated execution handoff | Resolve explicit blockers, approve a revision and generate its frozen specification. |

**Release evidence:** Round 3 browser suite PASS · Team collaboration browser suite PASS · 8/8 public deployment checks passed · Manually approved and exported Revision 44. See [testing and verification](#testing-and-verification) for the scope and limitations of these checks.

[Start the judge walkthrough](#try-the-product) if you want to experience the complete workflow immediately.

### Live product

| Resource | Access |
| --- | --- |
| Website | [briefready-murex-nine.vercel.app](https://briefready-murex-nine.vercel.app/) |
| Backend API | [briefready-l2u8.onrender.com](https://briefready-l2u8.onrender.com/) |
| Interactive API reference | [Swagger / OpenAPI](https://briefready-l2u8.onrender.com/docs) |
| Health endpoint | [/health](https://briefready-l2u8.onrender.com/health) |
| Source code | [GitHub, main branch](https://github.com/FavianFernandes/BriefReady/tree/main) |
| Installation and release guide | [LIVE.md](LIVE.md) |
| Round 3 implementation and API guide | [ROUND3.md](ROUND3.md) |
| Frontend and collaboration QA guide | [KUSHAL.md](KUSHAL.md) |

> The hosted API may take a little time to respond after an idle period. Use synthetic project information when trying the public demo. No real client data or access credentials are required. Manual project creation is available if the AI provider is unavailable.

## The problem

Software projects rarely begin with a complete specification. They begin with messages, calls, documents, sketches and phrases such as "make it modern", "keep it affordable" or "deliver it soon".

Two people can read the same request and arrive at very different expectations.

| Client says | Developer needs to know |
| --- | --- |
| "Build an online ordering website." | Which features, fulfilment options and payment methods are actually in scope? |
| "It should feel premium." | Which examples, colours, fonts and designs define premium for this client? |
| "Keep it affordable." | What is the agreed budget range or ceiling? |
| "Launch as soon as possible." | What is the actual date, and what must be delivered by then? |
| "Everyone has agreed." | Who approved which revision, and what exactly was agreed? |

Without a shared record of those answers, assumptions can become features, contradictory instructions can survive into development, and scope changes can cause repeated clarification and rework.

### Our solution

BriefReady makes the unknowns explicit, provides a shared environment to resolve them, keeps a record of the decisions, and prevents an unresolved specification from being represented as an approved execution handoff.

```mermaid
flowchart TD
    A["Client message, documents or screenshots"] --> B["Capture and extract"]
    B --> C["Review and redact sensitive text"]
    C --> D["AI analysis + evidence validation"]
    C --> E["Manual project start"]
    D --> F["Editable Scope Studio"]
    E --> F
    F --> G["Generate client portal"]
    G --> H["Interactive decisions + visual references"]
    H --> I["Developer reviews reconciliation proposals"]
    I --> J["Scope impact + readiness assessment"]
    J --> K{"Scope ready for approval?"}
    K -->|"Resolve blockers"| H
    K -->|"Yes"| L["Required participants approve same revision"]
    L --> M["Scope locked"]
    M --> N["Frozen handoff + Excel export"]
    M -->|"Controlled reopening"| F

    classDef intake fill:#e6f4f1,stroke:#0f766e,color:#134e4a
    classDef review fill:#fef3df,stroke:#b7791f,color:#713f12
    classDef finish fill:#d1fae5,stroke:#047857,color:#064e3b
    class A,B,C,D,E,F,G,H intake
    class I,J,K,L review
    class M,N finish
```

## What we built

### 1. Multi-format request intake and privacy review

- Paste the client's message directly or import up to **five files**, each up to **5 MiB**.
- Supported formats: TXT, DOCX, PDF, CSV, XLSX, PNG and JPEG.
- Extract selectable document text, visible spreadsheet values and text from screenshots using OCR.
- Inspect and correct the combined extracted text before analysis.
- Review detected sensitive information and selectively redact or manually edit the text intended for the external AI provider.
- Remove recognised credentials before analysis. The backend checks the reviewed outgoing content.
- Start a project manually without invoking the external AI model.

The original analysed request is the text the user approved for analysis, not a hidden copy of the unredacted source. This distinction matters when inspecting evidence.

### 2. Evidence-backed AI requirement analysis

BriefReady uses a structured, two-pass pipeline. The first pass extracts what the client explicitly requested. The second reviews the result for ambiguities, contradictions and relevant omissions.

| Classification | Meaning | Example |
| --- | --- | --- |
| **Confirmed** | Explicitly supported by the reviewed request | Customers must be able to book appointments online. |
| **Unclear** | Mentioned, but vague or contradictory | The website should be affordable. |
| **Missing** | A relevant decision has not been specified | Who manages booking cancellations? |

- Extract features, deliverables, budgets, timelines, constraints, responsibilities, acceptance expectations and design preferences.
- Preserve supporting quotations where the client supplied evidence.
- Validate exact source quotations, schema consistency and requirement classifications on the server.
- Identify explicit exclusions without treating them as requested features.
- Reduce duplicate findings, supplement coverage using deterministic checks and use bounded retries for unreliable model output.
- Generate an editable project brief, linked deliverables checklist and prioritised clarification questions.
- Keep uncertain details unresolved rather than inventing confirmed requirements.

AI is an assistant in this process. The developer remains responsible for reviewing the analysis.

### 3. Scope Studio: the developer's preparation workspace

Before sharing a project, the developer can review the original request, inspect the **Signal Map**, and use the structured analysis to prepare a scope that is suitable for the client.

| Workspace section | What it provides |
| --- | --- |
| Signal Map | Requirement status counts, filters, collapsible requirement views and supporting evidence inspection |
| Brief & Deliverables | Editable brief fields, requirement-linked checklist, custom items, synchronisation, review and completion controls |
| Q&A & Polls | Prioritised clarification questions, custom questions, editing, reordering, deletion, and custom decision polls |
| Inspiration Board | Reference websites, colour swatches, font specimens, visual examples and image previews |
| Client View | Preliminary review of how the client-facing experience will be presented |
| Final Brief | Preview of the resulting project brief |
| Generate & Share | Creation of a persistent project with separate developer and client access |

The developer can add, edit, reclassify and delete requirements. Briefs, checklists, questions and reports can be copied; print-friendly layouts support saving a PDF through the browser.

**Important:** Scope Studio is the draft preparation experience. Persistent collaboration, configured interactive answers and private stored documents belong to the generated project workspace. A draft image preview should not be treated as proof that the image was permanently stored.

### 4. Thirteen interactive response types

BriefReady is designed to avoid turning the clarification stage into another long text-only form. Developers choose the input control suited to each decision, with rule-based suggestions where applicable.

| Response type | Practical use |
| --- | --- |
| Free text | Explain a custom requirement or policy |
| Yes / No | Confirm whether a feature is required |
| Single choice | Choose one payment or delivery method |
| Multiple choice | Select a set of features for launch |
| Image choice | Select a preferred visual reference |
| Website reference | Provide or select an example website |
| Colour picker | Specify a brand colour |
| Colour palette | Communicate a preferred colour direction |
| Typography preview | Select a preferred font style |
| Calendar / date | Choose an exact launch or review date |
| Budget range | Select a preset range, adjust sliders, choose currency, enter custom amounts or specify an exact figure |
| Location tags | Specify cities, regions, service areas or delivery coverage |
| Image reference / upload | Share visual inspiration or supporting examples |

The generated workspace validates these responses on the backend and stores them with the project. Questions can be marked required. The client can use a guided **One at a time** mode or review the full list, with visible response progress.

Custom polls complement these controls with preference voting.

### 5. Shared Inspiration Board

Both developers and clients can contribute visual references instead of explaining every design preference in writing.

- Website links and labelled examples
- Colour swatches with hexadecimal values and palette previews
- Font specimens and typography selections
- Logo and inspiration image uploads
- Private image storage and retrieval in the generated project
- Visual design-direction previews, with an optional AI design concept mode
- Removal of references and developer-controlled erasure of eligible archived image data

The optional design concept mode is a separate provider-dependent operation. External reference images may contact their original hosts; use private uploads for confidential examples.

### 6. Generated project portal and team collaboration

When the developer selects **Generate & Share**, BriefReady creates a persistent project with separate role-specific links.

| Developer | Client |
| --- | --- |
| Configure requirements, controls and deliverables | Answer questions and vote in polls |
| Manage scope, deadlines and access | Add references and preferences |
| Review reconciliation proposals | Participate in discussions and submit change requests |
| Set criteria, dependencies and review requirements | Inspect shared project information |
| Resolve changes and approve the revision | Approve the agreed revision |

Additional collaboration features:

- Named participants, coloured avatars and online presence.
- Live active-field indicators identifying who is editing an answer.
- Approximate cursor visibility and temporary answer reservations.
- WebSocket-driven refresh signals with polling fallback.
- Persisted, revision-aware saves and rejection of stale edits.
- Project discussions, replies and structured change requests.
- Developer resolution of change requests, including recorded reasons.
- Private shared document uploads, retrieval and downloads.
- In-app notifications with unread indicators and participant-specific read tracking.
- Activity history showing actors, timestamps and previous/new values where recorded.
- Optional developer accounts, login, logout and project bookmarks.
- Responsive desktop and mobile layouts.

The collaboration layer does not silently merge conflicting writes. An outdated revision is rejected so participants can review the latest state before saving again.

### 7. Controlled project lifecycle

Project work does not end when a client fills out a questionnaire.

- Revision history, comparison and restoration into a new revision.
- Configurable editing deadlines and read-only access after editing expires.
- Client requests for renewed access and developer approval or denial.
- Separate, individually labelled, expiring and revocable client links.
- Developer access credential rotation and account bookmark management.
- Independent required approvals from multiple client representatives when configured.
- Mutual approval of the same revision, followed by scope locking.
- Controlled reopening, revision and renewed approval.
- Preservation of earlier approved handoff snapshots.

### 8. Reconciliation, execution readiness and handoff

Once the client makes a decision, BriefReady can propose changes to the associated scope. The developer reviews the proposal rather than copying answers manually between separate documents.

The final project is evaluated through four readiness areas: **Scope, Decisions, Delivery and Signatures**.

The developer can inspect blockers, resolve ambiguities, add acceptance criteria, manage dependencies, review impact and explicitly defer items outside the agreed scope. A local estimate helper uses developer-entered effort, rate and available time, not an invented AI estimate.

When the required conditions and approvals are satisfied, the project can produce a frozen, read-only handoff and Excel workbook.

| Excel sheet | Content |
| --- | --- |
| Handoff | Project and revision metadata, approval details |
| Scope | Confirmed requirements and agreed scope |
| Deliverables | Agreed deliverables, associated requirements and acceptance information |
| Decisions | Reviewed client decisions |
| Open items | Explicitly deferred or remaining outside-scope information |

Handoff links can expire or be revoked. The snapshot is tied to the approved revision; reopening the working project does not rewrite it. Raw intake, source quotes, private image bytes and access credentials are not included in the shared handoff.

---

## Round 3 improvements

Round 3 was assessed against the three commitments we made at the end of Round 2. We retained those commitments and completed their supporting workflows rather than changing the product direction.

| Commitment | What we delivered | Where to inspect |
| --- | --- | --- |
| **Privacy-First Security and Client Data Protection** | Privacy review and redaction, scoped authorisation, expiring/revocable links, credential rotation, data deletion and targeted tests | Privacy review; **Readiness & access** |
| **Intelligent Closed-Loop Requirement Reconciliation** | Client decisions linked to reviewable requirement proposals, human acceptance/rejection, validation and traceable scope updates | **Decisions**; **Readiness & access** |
| **Scope Intelligence and Validated Execution Handoff** | Revision impact, dependencies, acceptance criteria, explicit readiness blockers, approval locking, frozen and exportable handoff | **History & approval**; **Readiness & access** |

### Improvement 1: Privacy-First Security and Client Data Protection

**Commitment.** Strengthen project-level isolation and access control, support revocable and expiring links and project deletion, and allow users to inspect sensitive information before external AI processing.

**Implementation.**

- The privacy preview identifies potentially sensitive data, including email addresses, phone-like numbers, payment identifiers and recognised credentials.
- The user can mask detected content or amend the outgoing text. Reviewed text is bound to its SHA-256 digest. The server rejects recognised credentials and unreviewed detected personal information; the digest is not proof of identity or consent.
- Client and handoff permissions use project-specific bearer credentials, with server-side checks on reads, writes, media and history.
- Tokens are stored as hashes; optional developer accounts use Argon2 password hashing and bounded sessions.
- Normal client links expire. Additional links can have individually configured labels and expiry. Revocation, editing restrictions and developer credential rotation are enforced by the API.
- Private reference images and project attachments remain project-scoped. Eligible archived image bytes can be erased separately.
- Permanent project deletion removes associated records from the active database.

**How to verify.** Enter a synthetic request containing `alex@example.org`, inspect the privacy dialog and review the masked text. Generate a project. Issue a temporary client link in **Readiness & access**, open it in a separate private window, revoke it and refresh the other window. Use a disposable project to test deletion.

**Value.** Developers can give clients greater control over shared information, limit access to the relevant project and withdraw access when a review ends.

### Improvement 2: Intelligent Closed-Loop Requirement Reconciliation

**Commitment.** Connect client answers, budgets, deadlines, features and visual preferences to the affected requirements and deliverables without silently changing the confirmed scope.

Suppose the request says "keep the website affordable", and the client later chooses a range of Rs. 60,000 to Rs. 80,000.

```mermaid
flowchart LR
    A["Unclear budget requirement"] --> B["Client selects Rs. 60k to 80k"]
    B --> C["Proposed requirement revision"]
    C --> D{"Developer review"}
    D -->|"Accept or edit"| E["Update requirement + linked brief"]
    D -->|"Reassign"| F["Select target or new requirement"]
    F --> D
    D -->|"Reject with reason"| G["Keep current scope"]
    E --> H["Recorded decision + new revision"]
    G --> H
```

**Implementation.** Reconciliation uses explicit requirement IDs, categories, relationships and deterministic wording-based rules. It prepares suggestions, not automatic scope commitments.

- View the client response, candidate target, earlier requirement, proposed wording and review warnings.
- Accept, modify, reassign, create a new requirement or reject the proposal with a reason.
- Update applicable brief fields and linked deliverables only after the developer's review.
- Preserve custom checklist content for inspection, and handle applicable generated tasks according to the reviewed decision.
- Record the previous and revised content, source response, review outcome and reason.
- Use response fingerprints and expected revisions to avoid accepting a proposal based on outdated information.
- Require renewed review where a previously evaluated answer changes.

**How to verify.** Configure a budget question as **Budget Range** in the generated portal. Open the client link separately, select a range and wait for Saved. In the developer's **Readiness & access** view, inspect and accept the proposed update. Review the change history and updated scope.

**Value.** Client responses become actionable scope decisions, not isolated answers. Transparent rules avoid a new AI call for every decision and maintain human oversight of complex or uncertain cases.

### Improvement 3: Scope Intelligence and Validated Execution Handoff

**Commitment.** Explain the consequences of scope changes, expose blockers to implementation and provide a reliable handoff tied to a mutually approved revision.

**Implementation.**

| Area | Behaviour |
| --- | --- |
| Scope impact | Compare saved revisions or preview proposed content changes. Identify added, changed and removed requirements and potentially affected questions, tasks and related requirements. Distinguish explicit relationships from possible text matches. |
| Scope readiness | Identify unresolved scope and dependencies; permit appropriate out-of-scope deferrals with reasons. |
| Decision readiness | Account for high-priority questions, required answers, pending reconciliation proposals and unresolved change requests. |
| Delivery readiness | Require appropriate requirement links and measurable deliverable acceptance criteria. Relevant task changes can invalidate old criteria. |
| Signature readiness | Confirm the developer and required client representatives have approved the same revision. |
| Execution handoff | Lock the agreed scope, generate a fixed approved snapshot, export Excel or share a time-limited read-only link. |

BriefReady uses explicit rule-based blockers rather than treating an unexplained readiness percentage as approval. The checklist's completion toggle concerns implementation progress; pre-development readiness concerns agreed scope and criteria.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> ClientReview: Generate portal
    ClientReview --> ClientReview: Clarify and revise
    ClientReview --> Approval: Scope and decision checks satisfied
    Approval --> ClientReview: Scope changes
    Approval --> Locked: All required approvals on same revision
    Locked --> Handoff: Generate frozen snapshot
    Locked --> ClientReview: Authorized reopening
    Handoff --> [*]
```

**How to verify.** Try approving a project with unresolved mandatory decisions. Follow the blockers, add linked acceptance criteria and resolve or defer remaining items. Approve the same revision from developer and client sessions, preview the frozen handoff, download Excel and revoke a temporary snapshot link.

**Value.** A new development team receives an identifiable specification with agreed deliverables, decisions, acceptance criteria, approval information and explicitly deferred work. Later changes do not silently alter the approved handoff.

## Try the product

### A judge-friendly walkthrough

Open [BriefReady](https://briefready-murex-nine.vercel.app/) and create a new synthetic project using the example below. The analysis wording may vary; the point is to inspect the resulting decisions rather than expect an exact requirement count.

<details>
<summary><strong>Copy this realistic test request</strong></summary>

```text
We need a website for UrbanBloom, our salon and beauty product business.

Customers should be able to book salon appointments online and browse our beauty products.
The site should work on mobile and desktop. Our staff need an admin dashboard to manage
appointments, inventory and orders.

We want customers to pay online, but our operations manager says payments should only be
collected after the service. Please clarify this before development.

We want a premium design, perhaps black and gold or a light botanical theme.
Our budget is flexible but the project must be affordable. We want to launch soon,
possibly in March 2027. We have not agreed on the exact date, delivery locations or
cancellation policy. We are unsure whether loyalty features should be included in version one.

Our team will provide the logo. Contact alex@example.org for this fictional project.
```

</details>

| Step | Action | What it demonstrates |
| --- | --- | --- |
| 1 | Paste the synthetic request and select **Analyse Request**. Inspect the privacy dialog, redact the email and send the reviewed text. | Intake, privacy and evidence-backed analysis |
| 2 | Inspect **Signal Map** and **Brief & Deliverables**. Review the payment contradiction and unresolved questions. | Traceability and scope preparation |
| 3 | Add visual references on the Inspiration Board and use **Generate & Share**. Keep the developer link private. | Visual collaboration and portal creation |
| 4 | In the generated developer dashboard, configure Budget Range and Date controls in **Decisions**. Use the client link in another browser profile. Set a budget and deadline, then save. | Interactive decisions and persistence |
| 5 | Give each session a different display name. Focus a response and inspect presence/editing indicators in the other session. | Multi-user collaboration |
| 6 | Return to the developer's **Readiness & access** panel. Inspect and review the resulting proposals. | Round 3 reconciliation |
| 7 | Link deliverables to confirmed requirements, add measurable criteria, resolve remaining blockers or defer suitable optional items with reasons. | Scope intelligence |
| 8 | Obtain developer and required client approvals on the same revision. | Mutual approval and scope locking |
| 9 | Preview the approved handoff and download the five-sheet Excel file. Issue a temporary handoff link and open it in a private window. | Validated execution handoff |
| 10 | Revoke the temporary link and reload it. | Revocable access and frozen-snapshot sharing |

For a shorter deterministic example, see [ROUND3.md](ROUND3.md). The developer can create a minimal project with a confirmed booking deliverable and one required budget question, then demonstrate all three Round 3 improvements without resolving a large questionnaire.

> Keep developer and client sessions separate. The Studio preview is not a substitute for opening the generated client portal. Never publish a developer link or the token fragment from any private URL.

---

## Architecture

### Technology stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| Frontend | React 19, JavaScript, Vite, Lucide React | Scope Studio, client/developer workspace, interactive decisions and reports |
| Backend | Python 3.12, FastAPI, Uvicorn, Pydantic | API routing, validation and application logic |
| AI provider | Groq API | Structured inference with configurable default model `openai/gpt-oss-120b` |
| Data layer | PostgreSQL, psycopg | Project data, decisions, revisions, files, links, discussions and approval state |
| Document processing | pypdfium2, defusedxml, Pillow, openpyxl | PDF, Word, images and spreadsheet handling |
| OCR | RapidOCR, ONNX Runtime | Text extraction from images and supported scanned pages |
| Collaboration | WebSockets + authorised REST requests + polling fallback | Live signals, presence and state synchronisation |
| Accounts | Argon2, hashed session/access credentials | Optional developer accounts and project access |
| Export | openpyxl and browser print layouts | Revision-specific workbook and printable reports |
| Hosting | Vercel + Render | Frontend and API deployment |
| Testing | Python unittest, FastAPI TestClient, PostgreSQL integration, Playwright | Unit, integration and browser regressions |

### How the components communicate

```mermaid
flowchart TB
    subgraph UI["Frontend · Vercel · React / Vite"]
        S["Scope Studio"]
        P["Shared developer/client portal"]
        H["Read-only handoff viewer"]
    end

    UI <-->|"HTTPS REST + authenticated live signals"| API["FastAPI · Render"]

    subgraph Backend["Backend services"]
        Intake["Extraction + OCR"]
        Privacy["Privacy validation"]
        Analysis["Two-pass analysis + evidence checks"]
        Access["Access + project permissions"]
        Work["Collaboration + revision management"]
        Review["Reconciliation + scope impact"]
        Ready["Readiness + approval + exports"]
    end

    API --> Intake
    API --> Privacy
    Privacy --> Analysis
    Analysis <-->|"Reviewed text / structured output"| Groq["Groq inference API"]
    API --> Access
    Access --> Work
    Work --> Review
    Review --> Ready
    Work <--> DB[("PostgreSQL")]
    Access <--> DB
    Ready <--> DB
```

### Data flow and engineering decisions

1. **Intake and inference are separate.** Document extraction and question-type suggestions do not need an AI call. Normal analysis transmits the reviewed request to the configured provider.
2. **The AI output is validated.** The backend checks the structured response and source evidence before returning the editable report.
3. **Draft analysis is distinct from persisted scope.** A generated portal stores project content and exposes it through project-scoped, authorised operations.
4. **Live signals do not replace the database.** WebSocket messages prompt fresh authorised HTTP reads. Revision validation and temporary editor reservations coordinate saving.
5. **Reconciliation and impact are deterministic.** Explicit IDs, relationships, categories and rules drive suggestions. There is no additional inference call for every client answer.
6. **Approval is revision-specific.** The server evaluates required scope conditions and approvals; the handoff points to a fixed approved snapshot.
7. **Project data remains server-controlled.** The frontend never receives the Groq API key or database connection credentials.

### The hardest engineering challenge

Initial AI extraction is only the beginning. The challenging part is maintaining consistency when two people clarify, change and approve the scope at different times.

Consider a feature that originally requires online payment, but a later client decision explicitly excludes it. Simply appending the new answer leaves inconsistent requirements; blindly overwriting the previous one loses the history.

BriefReady handles this through evidence-backed extraction, explicit review proposals, linked requirements and deliverables, stale-revision protection, decision history and revision-specific approval. This allows scope to evolve without treating every new statement as an automatic commitment.

### Repository structure

```text
BriefReady/
├── README.md                  Product, engineering and setup overview
├── LIVE.md                    Version 0.4.0 installation and release guide
├── ROUND3.md                  Round 3 walkthrough and API contracts
├── KUSHAL.md                  Frontend integration and QA guide
├── backend/
│   ├── main.py                FastAPI application and routing
│   ├── analyzer.py            Two-pass requirement analysis and validation
│   ├── extract_request.py      Document and image text extraction
│   ├── intake.py              File intake API
│   ├── privacy.py             Sensitive information review and validation
│   ├── interactive.py         Response controls and answer validation
│   ├── database.py            PostgreSQL connections and schema setup
│   ├── team_schema.sql        Collaboration and account schema additions
│   ├── portal.py              Project content, revisions and approvals
│   ├── collaboration.py       Workspace features and history
│   ├── access.py              Link management, permissions and data controls
│   ├── team.py                Accounts, representatives, discussions and documents
│   ├── live.py                Authenticated live collaboration
│   ├── release.py             Review, impact, readiness and handoff routes
│   ├── alerts.py              Optional external notification delivery
│   ├── requirements.txt      Python dependencies
│   ├── .env.example           Backend environment template
│   ├── test_*.py              Unit and integration tests
│   ├── browser_round3.py      Round 3 browser regression
│   ├── browser_team.py        Multi-user browser regression
│   └── verify_deploy.py       Public deployment verification
└── frontend/
    ├── src/
    │   ├── components/        Scope Studio, shared dashboard, interactive UI
    │   └── services/          API clients and live connection
    ├── package.json
    └── vercel.json            Project and handoff deep-link rewrites
```

### API surface

FastAPI's [interactive documentation](https://briefready-l2u8.onrender.com/docs) and [OpenAPI schema](https://briefready-l2u8.onrender.com/openapi.json) are the authoritative request/response reference.

<details>
<summary><strong>Key API groups and endpoints</strong></summary>

Here, `P` means `/api/projects/{project_id}`.

| Purpose | Endpoints |
| --- | --- |
| Health and version | `GET /health`, `GET /openapi.json` |
| Document extraction | `POST /api/extract` |
| Privacy review | `POST /api/privacy/preview` |
| Requirement analysis | `POST /api/analyze` |
| Response-type suggestions | `POST /api/questions/suggest` |
| Create and manage project | `POST /api/projects`, `GET P`, `PUT P`, `DELETE P` |
| Collaboration | `P/presence`, `P/activity`, `P/notifications`, `P/notifications/read`, WebSocket `P/live` |
| Private images | `P/images`, `P/images/{image_id}` |
| Shared documents | `P/documents`, `P/documents/{doc_id}` |
| Discussion and changes | `P/discussion`, `P/discussion/{message_id}/resolve` |
| Link management | `P/links`, `P/links/{link_id}/revoke`, `P/links/{link_id}/signer`, `P/rotate-owner` |
| Editing access | `P/request-access`, `P/deny-access`, `P/reopen` |
| Revisions | `P/versions`, `P/versions/{revision}`, `P/versions/{revision}/restore`, `P/versions/{revision}/compare/{other}` |
| Review and intelligence | `P/reviews`, `P/impact`, `P/versions/{revision}/impact/{other}`, `P/readiness` |
| Approval and handoff | `P/approve`, `P/handoff`, `/api/handoffs/{link_id}` |
| Accounts | `/api/accounts/{operation}`, `/api/accounts/session`, `/api/accounts/projects` |

Use `Authorization: Bearer <token>` for authenticated HTTP workspace calls. The application carries portal credentials in URL fragments rather than query parameters. Use the correct project and revision when making changes. Read the actual API schema for HTTP methods, validation rules, required fields and response types. See [ROUND3.md](ROUND3.md) for detailed contracts.

</details>

---

## Testing and verification

We used unit tests, database integration tests, browser automation and manual testing of the deployed application.

### Evidence from development and release testing

| Test run | Recorded result |
| --- | --- |
| Initial interactive/portal regression run | 32 passed; 4 database tests initially skipped |
| Database-enabled interactive/portal suite | 15/15 passed |
| Expanded Round 3 backend suite | 75 passing tests reported |
| Collaboration integration check | 13/13 passed |
| Round 3 Playwright suite | PASS |
| Multi-user team Playwright suite | PASS |
| Public deployment verification | 8/8 passed |

These are separate runs, some with overlapping test coverage. They are not a sum of unique tests or a claim of exhaustive coverage.

### Coverage

| Area | Verified scenarios |
| --- | --- |
| Requirement analysis | Source quotation validation, classifications, contradictions, explicit exclusions, context-aware gaps, duplicate handling and bounded retry |
| Intake | Text, DOCX, PDF, screenshots, batch input and invalid uploads |
| Privacy and access | Redaction, review validation, role isolation, expired/revoked access, credential rotation and protected resources |
| Persistence | Saved responses, database-backed projects, private documents and revisions |
| Interactive UI | All 13 controls, guided mode, date picker, budget range and saved answers |
| Collaboration | Multiple isolated browser sessions, presence, editing indicators, answer reservations, client-to-client synchronisation |
| Team features | Discussions, document downloads, accounts, bookmarks and logout |
| Requirement lifecycle | Reconciliation review, criteria, impact, approval, locking, reopening and historical version preservation |
| Handoff | Frozen approved snapshots, multi-sheet Excel export and revocation |
| Responsive UI | Mobile-width browser checks including a 390 px viewport |
| Deployment | API health/version, routes, CORS, frontend release markers, project and handoff deep links, built API URL |

The privacy browser test intercepts the inference response so it can verify the actual redacted outgoing request deterministically. Real provider analysis was also exercised manually. Automated tests use synthetic data.

### Real product walkthrough: UrbanBloom

In manual testing of the deployed product, our salon appointment and beauty products project progressed through **44 revisions**.

- 17 requirements reviewed.
- Five deliverables included.
- Nine inspiration references recorded.
- Twelve decision-history entries.
- One explicitly deferred item outside the agreed scope.
- Developer and client approved revision 44.
- All four execution readiness areas reported clear.
- Scope locked; approved five-sheet Excel workbook generated and opened.
- Temporary access revocation verified.

The test exercised conflicting payment instructions, an unresolved budget and launch date, visual preferences, client responses, review proposals and final approval.

### What testing changed

We improved contradictory-requirement handling, invalid evidence rejection, duplicate reduction, bounded retry behaviour and frontend/backend integration. Browser regression selectors were refined to distinguish the preliminary Studio preview from the real generated portal and to avoid matching hidden print-only content.

There is no claim that the test suite guarantees defect-free behaviour, exhaustive AI accuracy or enterprise security certification.

### Re-run the checks

The repository provides `test_*.py`, `browser_round3.py`, `browser_team.py` and `verify_deploy.py`. Full instructions are provided below and in [LIVE.md](LIVE.md).

---

## Run locally

The following steps start the current checked-in product from a fresh clone. You do not need the historical installer archives or earlier feature branches.

### Prerequisites

- Git
- Python 3.12
- Node.js 22.19 or a compatible newer release, with npm
- PostgreSQL with a dedicated database and schema creation privileges
- A Groq API key for real AI analysis; manual intake and non-provider tests can run without it

Production keys and access links must remain private. Use a dedicated disposable database for tests.

### 1. Clone the repository

```powershell
git clone https://github.com/FavianFernandes/BriefReady.git
cd BriefReady
git switch main
```

### 2. Prepare PostgreSQL

Use your own local PostgreSQL instance or a hosted PostgreSQL database that you control. For local development, a disposable Docker database is one option (Docker is not required by BriefReady):

```powershell
docker run --name briefready-local -e POSTGRES_DB=briefready -e POSTGRES_USER=briefready -e POSTGRES_PASSWORD=local_dev_only -p 127.0.0.1:5432:5432 -d postgres:16
```

Wait for PostgreSQL to be ready. The password above is only an example for a loopback-bound disposable local database. Never reuse it in production.

### 3. Configure and run the backend (Windows PowerShell)

From the repository root:

```powershell
cd backend
py -3.12 -m venv .venv
& ".\.venv\Scripts\python.exe" -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Fill in the backend `.env`:

```dotenv
# Example for the local Docker PostgreSQL instance above.
DATABASE_URL=postgresql://briefready:local_dev_only@127.0.0.1:5432/briefready
DATABASE_SSLMODE=disable

# Add your own Groq key for AI analysis, or leave empty for a manual start.
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-120b
FRONTEND_ORIGINS=http://localhost:5173
```

For hosted PostgreSQL, replace the sample URL with your own connection URL and omit `DATABASE_SSLMODE=disable` so the default TLS requirement applies.

Initialize the schema and start FastAPI:

```powershell
& ".\.venv\Scripts\python.exe" database.py
if ($LASTEXITCODE -ne 0) { throw "Database initialization failed." }
& ".\.venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Leave this terminal running.

- API: [http://127.0.0.1:8000](http://127.0.0.1:8000/)
- Swagger: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### 4. Configure and run the frontend

Open a separate terminal in the repository root:

```powershell
cd frontend
npm.cmd ci
$env:VITE_API_URL = "http://127.0.0.1:8000"
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173/).

<details>
<summary><strong>macOS/Linux equivalent</strong></summary>

After cloning and preparing PostgreSQL as described above, run the following from the repository root:

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
test -f .env || cp .env.example .env
# Edit .env with your own database URL and optional Groq key.
python database.py
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

From the repository root in a second terminal:

```bash
cd frontend
npm ci
VITE_API_URL=http://127.0.0.1:8000 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

</details>

### Environment configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required for persistent database-backed features |
| `DATABASE_SSLMODE` | Defaults to `require`; disable only for isolated local testing |
| `GROQ_API_KEY` | Backend-only AI provider key |
| `GROQ_MODEL` | AI model identifier, defaults to `openai/gpt-oss-120b` |
| `FRONTEND_ORIGINS` | Comma-separated permitted frontend origins |
| `VITE_API_URL` | Public backend URL embedded in the frontend build |
| `BRIEFREADY_RUN_DB_TESTS` | Set to 1 only for approved disposable database testing |

Local Vite origins on port 5173 are already allowed by the backend. Other origins must be explicitly configured. Never put secrets in `VITE_` variables.

<details>
<summary><strong>Optional external alerts</strong></summary>

In-app notifications work without these settings. Optional email alerts require the backend-only `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `BRIEFREADY_ALERT_TO` values. Optional browser push requires `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. The application provides project-level preferences in Team & files.

External delivery is best effort and depends on deployment configuration, browser support, permission and HTTPS. It is not claimed as a verified production delivery channel.

</details>

### Run automated tests

Use an empty, disposable database. **Do not run integration or browser test scripts against production projects.** They create synthetic records and exercise destructive operations on test projects.

From `backend/`:

```powershell
$python = ".\.venv\Scripts\python.exe"
& $python -m unittest discover -v
```

By default, the database-dependent tests are skipped.

For the database-enabled run, point `DATABASE_URL` to a separate disposable database before executing:

```powershell
# Example: create a separate test DB in the local Docker container.
docker exec briefready-local createdb -U briefready briefready_test
$env:DATABASE_URL = "postgresql://briefready:local_dev_only@127.0.0.1:5432/briefready_test"
$env:DATABASE_SSLMODE = "disable"

& $python database.py
if ($LASTEXITCODE -ne 0) { throw "Test database initialization failed." }
$env:BRIEFREADY_RUN_DB_TESTS = "1"
try {
    & $python -m unittest discover -v
} finally {
    Remove-Item Env:BRIEFREADY_RUN_DB_TESTS
}
```

For browser testing, keep a local API running on port 8000 against that same disposable database and local Vite on port 5173. Install Playwright and run the scripts from another terminal in `backend/`:

```powershell
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install playwright
& $python -m playwright install chromium
$env:BRIEFREADY_RUN_DB_TESTS = "1"
try {
    & $python browser_round3.py
    if ($LASTEXITCODE -ne 0) { throw "Review the Round 3 test failure." }
    & $python browser_team.py
} finally {
    Remove-Item Env:BRIEFREADY_RUN_DB_TESTS
}
```

Stop the disposable test API before returning to a normal database. Environment variables set in PowerShell override the corresponding dotenv values; remove test overrides when finished. If using another operating system, substitute the virtual environment's Python executable and export/unset the test environment variable as appropriate.

### Frontend code checks

From `frontend/`:

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run build
```

---

## Deployment

The production application is deployed as a Vercel frontend connected to a Render FastAPI service and PostgreSQL. Keep both services on the same reviewed commit of `main`.

| Setting | Render backend | Vercel frontend |
| --- | --- | --- |
| Root directory | `backend` | `frontend` |
| Runtime | Python 3.12 | Node.js compatible with Vite |
| Install/build | `python -m pip install -r requirements.txt` | `npm ci`, then `npm run build` |
| Start / output | `python database.py && python -m uvicorn main:app --host 0.0.0.0 --port $PORT` | `dist` |
| Environment | Database URL, Groq key, exact frontend origins | `VITE_API_URL=https://briefready-l2u8.onrender.com` |

1. Back up PostgreSQL and verify recovery before a migration. Use a separate disposable database for testing.
2. Deploy the reviewed backend and initialise the schema. Confirm `/health` and `/openapi.json` report the expected release.
3. Configure the exact permitted frontend origin, currently `https://briefready-murex-nine.vercel.app`.
4. Deploy the frontend with the correct build-time API URL. Keep the `vercel.json` rewrites for project and handoff paths.
5. Run public verification and a synthetic two-profile end-to-end test.

The current architecture uses one backend worker for in-memory live WebSocket room signals. Multi-worker or multi-instance operation needs a suitable distributed coordination mechanism.

From the repository root, the public deployment check can be run without a database write or provider call:

```powershell
& ".\backend\.venv\Scripts\python.exe" ".\backend\verify_deploy.py"
```

This checks health, API version, required routes, CORS, frontend release markers, deep-link HTML and the built API address. It complements, but does not replace, testing an actual generated portal. For migration and recovery guidance, see [LIVE.md](LIVE.md).

## Why BriefReady instead of just an AI chat?

A general-purpose AI assistant can generate briefs, suggest questions and discuss requirements. BriefReady does not claim those individual tasks are impossible elsewhere.

Its contribution is the combination of structured evidence, reusable interactive controls, a persistent shared workspace, revision-aware reconciliation and server-enforced approval in one purpose-built workflow.

| Need | Ordinary prompt-based workflow | BriefReady |
| --- | --- | --- |
| Understand an informal request | Ask the model to analyse it | Structured two-pass extraction and review |
| Verify supporting evidence | Manually inspect the response against the request | Source quotation checks and visible evidence |
| Resolve preferences | Exchange text and attachments | 13 configured response types, polls and shared visual references |
| Manage multiple stakeholders | Maintain a separate coordination process | Named collaboration, discussions and project-scoped permissions |
| Keep scope consistent | Manually update documents after every decision | Linked, reviewed reconciliation proposals and revision history |
| Determine readiness | Ask for a checklist or assess manually | Explicit blockers, dependencies and acceptance criteria |
| Approve and lock scope | Arrange a separate approval process | Revision-specific approvals enforced by the backend |
| Share the agreed specification | Generate and distribute a document | Frozen handoff, controlled sharing and structured Excel workbook |

The differentiator is not replacing communication or project managers. It is making critical clarification, review and approval operations part of the same workflow.

## Security, privacy and operational boundaries

BriefReady is a hackathon product, not an independently audited enterprise platform.

- **Sensitive data:** pattern-based detection cannot identify all proprietary or personal information. The backend receives submitted text and uploaded files for extraction/review. Normal external AI analysis receives the reviewed text. Optional AI design exploration sends selected design categories separately.
- **Data isolation:** isolation is enforced through application permissions and scoped database operations; it is not separate physical infrastructure per tenant.
- **Identity:** access links are bearer credentials. Self-selected participant names and approvals by link are not verified legal identity or legally certified digital signatures.
- **Concurrent editing:** reservations expire after inactivity. Stale revisions are rejected; cursor locations are approximate and can vary across screen layouts.
- **Stored files:** private uploads are access-controlled. Shared project documents are capped at ten files of up to 5 MiB each. There is no malware scanner; treat downloads as untrusted.
- **Intake limits:** up to five files, 5 MiB per file, 12,000 combined characters; PDFs up to 20 pages with OCR fallback for up to four pages without selectable text. Spreadsheet extraction focuses on visible cell values, not formula execution or embedded images.
- **Image persistence:** use the generated workspace for persistent project uploads. Removing an image reference preserves historical bytes until an eligible image is explicitly erased; earlier versions requiring erased media cannot be restored as fully usable content.
- **Deletion and sharing:** deletion removes active database records. Backup retention follows the hosting provider, and downloaded Excel or PDF copies cannot be recalled. Inspect agreed fields before sharing a handoff.
- **Model accuracy:** OCR can misread dates, amounts and text. AI coverage and classifications require human review. Deterministic reconciliation cannot guarantee every semantic association or contradiction is detected.
- **Infrastructure:** rate limits and live rooms have single-process boundaries. Independent security assessment, distributed coordination and production-scale load testing are future work.
- **External notifications:** in-app activity is persistent; optional SMTP and Web Push delivery have separate configuration requirements and were not verified as live production deliveries.

Security issues can be reported privately to the project maintainers. Do not publish access links, secrets, database URLs or real client records in issues, logs or screenshots.

## Product roadmap

| Phase | Target users | Next work |
| --- | --- | --- |
| 1. Product validation | Freelancers and small software teams | Real-project pilots, clearer onboarding, accessibility, upload handling, error recovery, browser coverage and measurement of clarification cycles and time to approval |
| 2. Organisational security | Agencies and confidential client teams | Organisation workspaces, verified identities, granular roles, retention controls, audit improvements, malware scanning, backup/restore verification, distributed live coordination and private AI options |
| 3. Requirement intelligence | Teams with specialised or complex requirements | Domain templates, multilingual support, stronger semantic linking, dependency evaluation and measured extraction/reconciliation quality |
| 4. Execution integration | Engineering and project management teams | Jira, GitHub Issues and Linear integration, tasks linked to approved revisions, acceptance criteria and change-impact review |

Proposed roadmap features are not claimed as current functionality. We would prioritise them using real pilot feedback, measured requirement corrections, unresolved decisions and avoidable clarification work.

## Team Face_Galaxy

Built for **CodeUnited India 2026**, progressing from the Round 1 concept to the Round 2 build and the Round 3 final product.

| Team member | Contribution |
| --- | --- |
| **Favian Fernandes** | Team leadership, backend, AI, integration and release |
| **Kushal Samantri** | Frontend, UI and frontend/backend integration |
| **Abhishek Shahpur** | Frontend components and UI |
| **Mallanagouda Biradar** | File handling and backend |
| **Chandrakala Kotapati** | Research, quality and documentation |
| **Monisha N S** | Client portal testing and feedback |

## Documentation

- [LIVE.md](LIVE.md): installation, migration, deployment and browser regression instructions.
- [ROUND3.md](ROUND3.md): deterministic demonstration, privacy and access contracts, reconciliation and handoff behaviour.
- [KUSHAL.md](KUSHAL.md): frontend verification, interactive controls and three-person collaboration testing.
- [Backend OpenAPI](https://briefready-l2u8.onrender.com/docs): live API schemas and endpoints.

---

<div align="center">

### Better project beginnings start with better briefs.

**One request. One shared understanding. One approved scope.**

[**Try BriefReady**](https://briefready-murex-nine.vercel.app/) · [**Explore the API**](https://briefready-l2u8.onrender.com/docs) · [**View source code**](https://github.com/FavianFernandes/BriefReady)

Team Face_Galaxy · CodeUnited India 2026

</div>
