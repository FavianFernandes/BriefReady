::: {align="center"}
# BriefReady

### Turn unclear client conversations into clear, validated project scope.

**BriefReady** is an AI-powered requirements clarification and
collaboration platform that helps clients and development teams
transform scattered ideas, documents, and decisions into a structured,
evidence-backed project brief.

[![Live
Application](https://img.shields.io/badge/Live%20App-Open%20BriefReady-0EA5E9?style=for-the-badge)](https://briefready-murex-nine.vercel.app)
[![Backend
API](https://img.shields.io/badge/Backend-API-16A34A?style=for-the-badge)](https://briefready-l2u8.onrender.com)
[![API
Docs](https://img.shields.io/badge/API-Documentation-7C3AED?style=for-the-badge)](https://briefready-l2u8.onrender.com/docs)

**Built by Team Face_Galaxy · CodeUnited India 2026**
:::

------------------------------------------------------------------------

## The Problem

Projects often begin with incomplete conversations, scattered documents,
unclear expectations, and assumptions that are never explicitly
confirmed.

This creates a gap between what a client expects and what a development
team understands. The result can be scope confusion, repeated
clarification, missed requirements, and avoidable rework.

## Our Solution

BriefReady brings the clarification process into one shared workspace.
It analyses the information provided by a client, identifies what is
confirmed or still uncertain, asks structured follow-up questions, and
helps both sides review and approve the resulting scope.

**The goal:** make project expectations visible, traceable, and agreed
upon before development begins.

------------------------------------------------------------------------

## How BriefReady Works

``` mermaid
flowchart TD
    A["Client shares project information"] --> B["Multi-format intake"]
    B --> C["AI requirement analysis"]
    C --> D["Evidence and coverage validation"]
    D --> E["Requirement classification"]
    E --> F["Clarification questions"]
    F --> G["Client responds through interactive controls"]
    G --> H["Shared Scope Studio"]
    H --> I["Client and developer review"]
    I --> J{"Both approve the same revision?"}
    J -- "No" --> K["Revise requirements and decisions"]
    K --> H
    J -- "Yes" --> L["Scope locked for the approved revision"]
    L --> M["Structured project handoff"]
```

### Workflow at a glance

1.  **Share project context** --- The client provides a project
    description and supporting files.
2.  **Analyse requirements** --- BriefReady extracts requirements and
    checks them against the supplied evidence.
3.  **Identify gaps** --- Requirements are organised into confirmed,
    unclear, and missing information.
4.  **Ask focused questions** --- The client receives structured
    questions with suitable response controls.
5.  **Collaborate in Scope Studio** --- Both sides review requirements,
    evidence, decisions, and deliverables in one workspace.
6.  **Review revisions** --- Changes are tracked so that updates and
    decisions remain connected.
7.  **Approve the scope** --- Client and developer approvals are tied to
    the same revision before the scope is locked.
8.  **Hand off with clarity** --- The agreed scope becomes a structured
    reference for the development process.

------------------------------------------------------------------------

## Core Features

### 1. Multi-format project intake

Bring project context together from: - Direct text descriptions - PDF
documents - DOCX documents - Screenshots and images, with OCR-based text
extraction

### 2. AI-powered requirement analysis

BriefReady uses a multi-stage analysis pipeline to: - Extract and
organise requirements - Identify unclear, incomplete, or conflicting
information - Connect extracted requirements to supporting source
evidence - Check requirement coverage and highlight information that
still needs confirmation

### 3. Evidence-backed requirement classification

Requirements are grouped into three practical states:

  Status          Meaning
  --------------- ---------------------------------------------
  **Confirmed**   Supported by the available information
  **Unclear**     Mentioned, but needs clarification
  **Missing**     Important information has not been provided

Where available, requirements retain references to the original source
text so reviewers can understand why an item was identified.

### 4. Scope Studio

A shared review space for clients and developers, featuring: -
Filterable and collapsible requirement views - Evidence inspection -
Requirement editing and classification updates - Structured brief and
deliverable fields - Clarification questions and decision tracking -
Copy and print-friendly output

### 5. Interactive client responses

Instead of relying only on long text replies, BriefReady supports 13
response types:

  Response type              Example use
  -------------------------- ------------------------------
  Budget range               Select an expected budget
  Calendar / date            Choose a target date
  Yes / No                   Confirm a requirement
  Single choice              Select one option
  Multiple choice            Select several preferences
  Image choice               Choose a visual direction
  Website reference          Share an example website
  Colour picker              Choose a colour
  Colour palette             Select a palette
  Typography preview         Review font styles
  Location tags              Specify relevant locations
  Image reference / upload   Share visual inspiration
  Free text                  Explain a custom requirement

Question types can be suggested using rule-based logic, while submitted
answers are validated by the backend.

### 6. Visual collaboration

Clients can communicate preferences using visual references, colour
swatches, typography previews, website examples, and private inspiration
images.

### 7. Persistent project workspaces

Generating a project creates a workspace with separate client and
developer access. Project information and collaboration state are
persisted using PostgreSQL, with autosave, activity polling, presence
heartbeats, and notifications supporting the shared workflow.

### 8. Revision-aware approvals

BriefReady supports: - Revision history and comparison - Restore and
conflict-recovery flows - Required-decision validation -
Revision-specific client and developer approvals - Scope locking when
both parties approve the same revision

------------------------------------------------------------------------

## System Architecture

``` mermaid
flowchart TB
    subgraph CLIENT["Client Layer"]
        UI["React 19 + Vite Frontend"]
        STUDIO["Scope Studio"]
        WIDGETS["Interactive Response Components"]
    end

    subgraph API["Backend Layer"]
        FASTAPI["FastAPI Application"]
        INTAKE["Document Intake and Text Extraction"]
        AI["Groq-powered AI Analysis"]
        VALIDATION["Evidence, Coverage and Answer Validation"]
        COLLAB["Workspace, Revision and Approval Logic"]
    end

    subgraph DATA["Data Layer"]
        DB[("PostgreSQL")]
        FILES["Uploaded Project Files"]
    end

    UI --> STUDIO
    UI --> WIDGETS
    STUDIO --> FASTAPI
    WIDGETS --> FASTAPI
    FASTAPI --> INTAKE
    INTAKE --> AI
    AI --> VALIDATION
    VALIDATION --> COLLAB
    COLLAB --> DB
    INTAKE --> FILES
    COLLAB --> UI
```

### Technology Stack

  Layer                 Technologies
  --------------------- ------------------------------------------
  Frontend              React 19, JavaScript, Vite, Lucide React
  Backend               Python, FastAPI, Uvicorn, Pydantic
  AI                    Groq API --- `openai/gpt-oss-120b`
  Database              PostgreSQL, psycopg
  Document processing   pypdfium2, defusedxml, Pillow
  OCR                   RapidOCR, ONNX Runtime
  Frontend hosting      Vercel
  Backend hosting       Render

------------------------------------------------------------------------

## Application Flow

``` mermaid
sequenceDiagram
    actor Client
    participant App as BriefReady
    participant AI as Analysis Pipeline
    participant Dev as Developer

    Client->>App: Submit project description and files
    App->>AI: Extract and analyse project information
    AI-->>App: Requirements, evidence and identified gaps
    App-->>Client: Present clarification questions
    Client->>App: Submit structured answers and preferences
    App-->>Dev: Share updated project workspace
    Dev->>App: Review requirements and propose changes
    App-->>Client: Request review of the current revision
    Client->>App: Review and approve revision
    Dev->>App: Approve the same revision
    App-->>Client: Confirm approved scope
    App-->>Dev: Provide structured scope handoff
```

------------------------------------------------------------------------

## Deployment

BriefReady is deployed as two connected services:

  -------------------------------------------------------------------------------------------------------
  Service                 Platform                Link
  ----------------------- ----------------------- -------------------------------------------------------
  Frontend application    Vercel                  [Open
                                                  BriefReady](https://briefready-murex-nine.vercel.app)

  Backend API             Render                  [API endpoint](https://briefready-l2u8.onrender.com)

  API documentation       FastAPI / Swagger       [Explore API
                                                  docs](https://briefready-l2u8.onrender.com/docs)

  Backend health          Render                  [Health
                                                  check](https://briefready-l2u8.onrender.com/health)
  -------------------------------------------------------------------------------------------------------

The frontend and backend are maintained in separate branches:

-   **Backend:** `main` --- backend application in `backend/`
-   **Frontend:** `frontend/scope-studio` --- frontend application in
    `frontend/`

------------------------------------------------------------------------

## Project Structure

``` text
BriefReady/
├── backend/                         # FastAPI backend (main branch)
│   ├── ...                          # API, analysis, validation and persistence
│
└── frontend/                        # React frontend (frontend/scope-studio branch)
    ├── src/
    │   ├── App.jsx
    │   ├── ScopeStudio.jsx
    │   ├── ProjectDashboard.jsx
    │   ├── GenerateDashboardModal.jsx
    │   ├── portalApi.js
    │   ├── workspace.mjs
    │   ├── scopeStudioUtils.js
    │   └── components/
    │       └── interactive/         # 13 interactive response components
    └── vercel.json
```

------------------------------------------------------------------------

## What Makes BriefReady Different?

-   **Evidence, not assumptions:** requirements can be traced back to
    the information supplied.
-   **Structured clarification:** missing details become focused
    questions rather than vague follow-ups.
-   **Visual communication:** clients can express preferences through
    purpose-built interactive controls.
-   **One shared understanding:** clients and developers review the same
    project workspace.
-   **Revision-aware decisions:** approvals are connected to a specific
    version of the scope.
-   **A clearer handoff:** the agreed requirements and decisions are
    organised before development begins.

------------------------------------------------------------------------

## Quality and Reliability

The project includes automated tests covering key areas such as
requirement analysis, evidence and coverage checks, intake, interactive
answer validation, permissions, revision conflicts, collaboration, and
approvals.

AI-generated analysis is intended to support human review. Clients and
developers remain responsible for validating requirements and agreeing
on the final scope.

------------------------------------------------------------------------

## Roadmap

Our next development priorities focus on three improvements:

1.  **Privacy-first security and client data protection** --- stronger
    project isolation, revocable and expiring access, project deletion,
    and user-reviewed redaction before external AI processing.
2.  **Closed-loop requirement reconciliation** --- connect client
    answers to affected requirements and proposed revisions, with
    developer review.
3.  **Scope intelligence and validated handoff** --- surface change
    impacts, readiness blockers, and a revision-specific handoff of the
    approved scope.

------------------------------------------------------------------------

## Team Face_Galaxy

Built for **CodeUnited India 2026**.

  Team member            Contribution
  ---------------------- -------------------------------------
  Favian Fernandes       Team lead, backend and AI
  Kushal Samantri        Frontend and UI
  Abhishek Shahpur       Frontend components and UI
  Mallanagouda Biradar   File handling and backend
  Chandrakala Kotapati   Research, quality and documentation
  Monisha N S            Client portal testing and feedback

------------------------------------------------------------------------

::: {align="center"}
### From scattered ideas to a shared project understanding.

**BriefReady --- clarify first. Build with confidence.**

[Live Application](https://briefready-murex-nine.vercel.app) · [GitHub
Repository](https://github.com/FavianFernandes/BriefReady) · [Backend
API](https://briefready-l2u8.onrender.com/docs)
:::
