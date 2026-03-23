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
- AI: Gemini API via `@google/genai`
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
    - Fallback: heuristic verification computes support ratio from context.

6. Decision
    - Approved if score meets threshold and no hallucination flags.
    - Otherwise returns a safe rejection/caution response.

## Environment Variables

Create `.env` in the project root:

```env
GEMINI_API_KEY=YOUR_GEMINI_API_KEY

FIREBASE_API_KEY=YOUR_FIREBASE_API_KEY
FIREBASE_AUTH_DOMAIN=YOUR_FIREBASE_AUTH_DOMAIN
FIREBASE_PROJECT_ID=YOUR_FIREBASE_PROJECT_ID
FIREBASE_STORAGE_BUCKET=YOUR_FIREBASE_STORAGE_BUCKET
FIREBASE_MESSAGING_SENDER_ID=YOUR_FIREBASE_MESSAGING_SENDER_ID
FIREBASE_APP_ID=YOUR_FIREBASE_APP_ID
```

## Local Setup

Prerequisites:

- Node.js 18+

Run:

```bash
npm install
npm run dev
```

Open:

- `http://localhost:3000`

## Firebase Hosting Deployment (Free Plan)

This project supports Firebase Spark (free) by calling Gemini directly from the browser using `VITE_GEMINI_API_KEY`.

### 1) Install Firebase CLI

```bash
npm install -g firebase-tools
firebase login
```

### 2) Configure environment

Set this in your `.env`:

```env
VITE_GEMINI_API_KEY=YOUR_GEMINI_API_KEY
```

### 3) Deploy

```bash
npm run deploy
```

### 5) Optional targeted deploys

```bash
npm run deploy:hosting
```

Note: `deploy:functions` requires Blaze plan and is optional for this setup.

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Production build
- `npm run preview` - Preview production build locally
- `npm run lint` - TypeScript checks (`tsc --noEmit`)
- `npm run deploy` - Build and deploy hosting + functions
- `npm run deploy:hosting` - Build and deploy only hosting
- `npm run deploy:functions` - Deploy only cloud functions

## Known Operational Notes

- Free-tier Gemini may return 429 (quota exceeded).
   - The app now auto-switches to local fallback mode and shows a clear notice.
- For best model quality, ensure a valid Gemini key and active quota.
- Firebase config must be complete for auth/data features.

## Contact

- Email: saikowshiksuggala9390@gmail.com
- Portfolio: https://kowshiksuggala.vercel.app
