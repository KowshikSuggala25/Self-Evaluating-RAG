# Self-Evaluating RAG

A production-style, multi-agent Retrieval-Augmented Generation (RAG) web application with:

- Retrieval + relevance filtering
- Grounded answer generation
- Fact-check scoring and confidence gating
- Heuristic fallback mode when Gemini quota/network/config is unavailable
- Firebase-backed auth and document persistence

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Architecture Diagrams](#architecture-diagrams)
- [Workflow Diagrams](#workflow-diagrams)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [How It Works](#how-it-works)
- [Environment Variables](#environment-variables)
- [Local Setup](#local-setup)
- [Scripts](#scripts)
- [Known Operational Notes](#known-operational-notes)
- [Contact](#contact)

## Overview

This project demonstrates a resilient RAG pipeline that remains useful even under API failures or free-tier quota limits. The pipeline combines model-driven decisions with deterministic fallbacks to keep answers available and transparent.

## Key Features

- Multi-step RAG orchestration with visible pipeline stages
- Per-agent runtime controls (temperature, max tokens, system instruction)
- User document upload support:
   - PDF (pdf.js)
   - DOCX (mammoth)
   - Images with OCR (Gemini)
   - Plain text formats
- Firebase authentication:
   - Email/password
   - Social login providers
- Firestore-based cloud persistence for user-specific knowledge chunks
- Confidence-aware response handling:
   - Verification score and risk state
   - Rejection path for low-confidence answers
- Quota-aware fallback mode:
   - Detects Gemini 429/quota conditions
   - Automatically switches to local heuristic relevance and verification
   - Displays a clear fallback info box in the UI

## Architecture Diagrams

### 1) System Architecture

![System Architecture](docs/diagrams/system-architecture.svg)

### 2) Data and State Model

![Data Model](docs/diagrams/data-model.svg)

## Workflow Diagrams

### 1) End-to-End RAG Workflow

![RAG Workflow](docs/diagrams/rag-workflow.svg)

### 2) Quota/Failure Fallback Workflow

![Quota Fallback Workflow](docs/diagrams/quota-fallback-workflow.svg)

## Tech Stack

- Frontend: React 19, TypeScript, Vite
- AI: Gemini REST API through an authenticated Firebase function
- Data/Auth: Firebase Auth + Firestore
- File Processing:
   - `pdfjs-dist` for PDF extraction
   - `mammoth` for DOCX text extraction

## Project Structure

```text
components/
   AuthModal.tsx
   ContextViewer.tsx
   DocumentUploader.tsx
   KnowledgeBaseModal.tsx
   KnowledgeBaseViewer.tsx
   LogPanel.tsx
   PipelineVisualizer.tsx
   ResultCard.tsx

services/
   auth.ts
   db.ts
   firebase.ts
   gemini.ts
   ragEngine.ts

docs/diagrams/
   system-architecture.svg
   rag-workflow.svg
   quota-fallback-workflow.svg
   data-model.svg
```

## How It Works

1. Query Intake
    - User submits a query and optional tuning settings.

2. Retrieval
    - Candidate chunks are selected from built-in + user-uploaded documents.

3. Relevance Filtering
    - Primary: Gemini relevance agent.
    - Fallback: local heuristic relevance if API is rate-limited/unavailable.

4. Answer Generation
    - Primary: Gemini generator agent.
    - Fallback: intent-aware local extraction (for concise, grounded outputs).

5. Verification
    - Primary: Gemini fact-check agent returns score + reasoning.
    - Fallback: the app shows a clearly labelled source excerpt only when query terms are supported. No model verification score is assigned.

6. Decision
    - Approved if score meets threshold and no hallucination flags.
    - Otherwise returns a safe rejection/caution response.

## Environment Variables

Copy `.env.example` to `.env.local` and fill the six public Firebase web configuration fields for cloud mode. Without these fields the app runs in guest mode. Keep the Gemini secret exclusively in the Cloud Functions secret named `GEMINI_API_KEY`. Remove any previous browser key and rotate it if it was bundled into a public build.

## Local Setup

Use Node 22, npm and a current Firebase CLI. Use Firebase CLI 14 with Java 21 for the emulator checks. Newer CLI versions may require Java 25.

```sh
npm ci
npm ci --prefix functions
npm run dev
```

Open http://localhost:3000. Vite alone serves local excerpts. Authenticated Gemini and OCR require a working same-origin /api/gemini route. Use the Hosting build with the configured function for those features.

## Scripts

- `npm run lint` type-checks the app. `npm run lint --prefix functions` checks backend syntax.
- `npm test` checks retrieval, citation validation, abstention and model failures with synthetic responses.
- `npm run test:firebase` runs Auth, proxy and Firestore integration checks against disposable demo-rag emulators. Expected permission denials are part of the isolation tests. The Gemini upstream is mocked.
- `npm run build` creates the web build. `npm run preview` serves that build locally.

## Known Operational Notes

### Access and persistence

Password users sign in with email. Usernames are display fields. Public profile searches are disabled. Enable the desired social providers in Firebase Authentication. The cloud listener is scoped to the signed-in UID. Settings are stored per account and browser. Hiding personal entries excludes them from retrieval until re-enabled or the page is reloaded. Deleting an individual entry requires confirmation. Large uploads commit in groups of up to 400. If a later group fails, reload and retry after sync. Exact source and text matches are skipped.

### Spark hosting

Run `npm run deploy:spark` for the existing free site after project verification. It deploys only the web frontend to rag-systems-fe509. It uses local excerpts, keeps authentication and document sync, and omits the Gemini function rewrite. Image OCR requires the server-backed build. Rules are managed separately.

### Production rollout

Review the target project, existing rules and other collections before publishing. The included rules deny unmatched collections. Confirm that the project supports Cloud Functions and that the server secret is set. Deploy the reviewed rules, authenticated function and configured web build together. The full `npm run deploy` command changes the target Firebase project. The hosting-only command does not update the function or rules.

Earlier versions included password data in profile writes. Review existing records with authorized administrative tooling without printing sensitive values. Remove any legacy password fields after approval and review prior access. Arrange credential resets for affected accounts. A successful profile refresh removes a legacy password field for the current user. This does not cover inactive accounts.

## Contact

- Email: saikowshiksuggala9390@gmail.com
- Portfolio: https://kowshiksuggala.vercel.app

## Automatic Hosting releases

The workflow in `.github/workflows/firebase-hosting.yml` tests the main branch and builds the Spark site using its public web configuration. It uses short-lived Google credentials. No private key or GitHub secret is needed.

Once per project, review and run `bash scripts/setup-hosting.sh` in Google Cloud Shell as a project administrator. It enables the required APIs, creates a dedicated identity pool and service account, and grants Firebase Hosting Admin on this project. Only the specified repository ID, owner ID, workflow and main branch may use the provider on push or manual dispatch. The Hosting role applies to all Hosting sites within the project. The release command explicitly targets only rag-systems-fe509. The setup does not change billing or Firestore permissions.

After setup, run **Test and release Firebase Hosting** on main from GitHub Actions. Future pushes to main trigger it automatically.

### In-browser document reader

The Spark build runs retrieval, neural passage selection and FLAN-T5 generation locally. Signed-in searches use only enabled personal files. Guests search the sample library. A model selects spans from passage text or filename metadata. A filename citation does not establish that a listing is current. Missing, ambiguous or weak evidence can lead to abstention. The language model can still select an incorrect passage.

The first query loads approximately 200 MB of model and runtime assets from Hosting. Development, tests and builds use scripts/prepare-reader.mjs to cache checksum-verified assets. The weights are [deepset TinyRoBERTa SQuAD2](https://huggingface.co/deepset/tinyroberta-squad2), [quantized ONNX conversion by weakit-v](https://huggingface.co/weakit-v/tinyroberta-squad2-onnx), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The application distributes the converted weights unchanged.
Generation uses [Google FLAN-T5 Small](https://huggingface.co/google/flan-t5-small) via [Xenova ONNX](https://huggingface.co/Xenova/flan-t5-small), under Apache 2.0. When generation disagrees with the reader, only the source excerpt is displayed.
