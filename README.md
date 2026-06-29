# AXIOM — Industrial Knowledge Intelligence Platform

> AI-powered knowledge assistant for petrochemical plant operations. Built for AXIOM Petrochemical Haldia Unit 2.

## Architecture

```
Corpus (8 documents)
    ↓  pdfplumber / text reader
Chunks (400 words, 50-word overlap)
    ↓  BAAI/bge-large-en-v1.5 embeddings
Qdrant Vector DB (cosine similarity)
    ↓  top-6 retrieval
Claude claude-sonnet-4-5 (streaming SSE)
    ↓
Next.js 14 Frontend (real-time streaming chat)
```

## Start in 2 commands

**Terminal 1 — Backend (Docker + Python)**
```bash
cd axiom

# Copy and fill in your Anthropic API key
cp backend/.env.example backend/.env
# Edit backend/.env and set ANTHROPIC_API_KEY=sk-ant-...

# Start Qdrant
docker-compose up -d

# Install Python deps (first time only)
cd backend
pip install -r requirements.txt

# Ingest corpus and start API
python ingest.py
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend**
```bash
cd axiom/frontend
npm install
npm run dev
```

Open **http://localhost:3000**

---

## Demo Script (for judges)

### 1. Dashboard
- Shows **2 active FPIN alerts** immediately (P-101 at 84%, HE-203 at 71%)
- Green status indicators — Knowledge Engine Online, N chunks indexed
- Upload document button for live ingestion demo

### 2. AI Copilot — Maintenance Query
Click: **"What is the maintenance history of P-101?"**
- Streams a detailed answer citing maintenance records
- Shows vibration progression (2.1 → 3.8 mm/s), seal weeping, bearing temp
- References the **June 2019 failure incident** as historical context
- Sources: P101_maintenance_history.txt + centrifugal_pump_OEM_manual.txt

### 3. AI Copilot — Compliance Query
Click: **"Check OISD compliance for pressure vessels"**
- Identifies **V-304 and V-305** UT surveys overdue (3+ years)
- Flags **V-302 PSV-302 certification expired** (3 months overdue)
- References OISD-STD-116 Clause 5.3.1 and Factory Act Section 31

### 4. FPIN Center
Navigate to **/alerts**
- **P-101 alert**: 84% pattern match, 8–14 day failure estimate
- **HE-203 alert**: 71% match, 30–45 day window, tied to 2021 HE-201 failure
- Click **"Acknowledge"** — card dims
- Click **"Ask AXIOM about this"** — pre-fills copilot with the alert context

### 5. Safety Risk Query
Ask: **"Are there active safety risks in the plant right now?"**
- Synthesises P-101 seal failure risk + OISD compliance gaps
- ⚠️ WARNING flags for high-severity findings

---

## Project Structure

```
axiom/
├── backend/
│   ├── main.py          ← FastAPI app (SSE streaming, CORS, routes)
│   ├── rag.py           ← RAG engine (retrieval + Claude streaming)
│   ├── ingest.py        ← Document ingestor (chunking + embeddings)
│   ├── fpin.py          ← FPIN alert data module
│   └── requirements.txt
├── frontend/
│   ├── app/
│   │   ├── page.tsx         ← Dashboard
│   │   ├── search/page.tsx  ← AI Copilot (SSE chat)
│   │   └── alerts/page.tsx  ← FPIN Center
│   └── components/
│       ├── NavBar.tsx
│       └── StatusBadge.tsx
├── corpus/              ← 8 realistic industrial documents
│   ├── P101_maintenance_history.txt
│   ├── HE203_inspection_report.txt
│   ├── OISD_compliance_checklist.txt
│   ├── centrifugal_pump_OEM_manual.txt
│   ├── startup_procedure_SOP.txt
│   ├── incident_report_2022_compressor.txt
│   ├── equipment_register.txt
│   └── regulatory_summary.txt
├── docker-compose.yml   ← Qdrant vector database
└── start.sh             ← Quick start script (Linux/Mac)
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Embeddings | BAAI/bge-large-en-v1.5 (1024-dim, sentence-transformers) |
| Vector DB | Qdrant (cosine similarity) |
| LLM | Anthropic claude-sonnet-4-5 (streaming) |
| Backend | FastAPI + uvicorn (Python 3.11) |
| PDF parsing | pdfplumber |
| Frontend | Next.js 14 (App Router) + TypeScript |
| Styling | Tailwind CSS v3 |
| Animation | Framer Motion |
| Icons | Lucide React |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| POST | `/ingest` | Upload and ingest a document |
| GET | `/ingest/status` | Knowledge base stats |
| GET | `/query/stream?q={query}&session_id={id}` | SSE streaming RAG query |
| GET | `/fpin/alerts` | All FPIN alerts |
| GET | `/fpin/alerts/{id}` | Single alert |
| POST | `/fpin/alerts/{id}/acknowledge` | Acknowledge an alert |

## The FPIN Pitch

> *"Every plant learns from its own failures. AXIOM makes every plant learn from every failure, before it happens. The pattern database compounds — each new plant makes it smarter for all others. That network effect is the moat."*

FPIN monitors multi-dimensional precursor patterns — not just individual threshold breaches. The P-101 alert matches a 6-week vibration+seal+temperature progression that historically preceded the June 2019 catastrophic seal failure. The system identified this pattern 8–14 days before projected failure.

## Environment Variables

```env
ANTHROPIC_API_KEY=sk-ant-...   # Required — Anthropic API key
QDRANT_URL=http://localhost:6333  # Qdrant connection URL
COLLECTION_NAME=axiom_docs        # Vector collection name
```
