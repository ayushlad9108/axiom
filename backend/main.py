"""
AXIOM FastAPI Backend
Main application entry point — routes for RAG, ingestion, FPIN alerts,
entity extraction, and knowledge graph.
"""

import os
import logging
import tempfile
from pathlib import Path
from typing import Optional
from collections import defaultdict

from fastapi import FastAPI, UploadFile, File, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="AXIOM API", version="1.0.0")

# CORS — allow all origins for demo
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure all JSON responses use UTF-8
from fastapi.responses import JSONResponse
class UTF8JSONResponse(JSONResponse):
    media_type = "application/json; charset=utf-8"

app.router.default_response_class = UTF8JSONResponse

# In-memory session history store: session_id -> list of {role, content}
session_store: dict[str, list] = defaultdict(list)

# Lazy-loaded singletons
_rag_engine = None
_ingestor = None


def get_rag_engine():
    global _rag_engine
    if _rag_engine is None:
        from rag import RAGEngine
        _rag_engine = RAGEngine()
    return _rag_engine


def get_ingestor():
    global _ingestor
    if _ingestor is None:
        from ingest import DocumentIngestor
        _ingestor = DocumentIngestor()
    return _ingestor


# ── Startup Event ──────────────────────────────────────────────────────────────

@app.on_event("startup")
async def startup():
    logger.info("AXIOM API starting...")

    # Load existing knowledge graph
    import graph as knowledge_graph
    knowledge_graph.load_graph()

    corpus_dir = Path("../corpus")
    if not corpus_dir.exists():
        # Try relative to CWD
        corpus_dir = Path("./corpus")

    if not corpus_dir.exists():
        logger.warning("Corpus directory not found. Skipping auto-ingest.")
        return

    corpus_files = list(corpus_dir.glob("*.txt")) + list(corpus_dir.glob("*.pdf"))
    if not corpus_files:
        logger.warning("No files found in corpus directory.")
        return

    # Check if collection already has data
    try:
        from qdrant_client import QdrantClient
        collection_name = os.getenv("COLLECTION_NAME", "axiom_docs")
        qdrant_url = os.getenv("QDRANT_URL", "http://localhost:6333")
        client = QdrantClient(url=qdrant_url)

        try:
            info = client.get_collection(collection_name)
            count = info.points_count
            if count and count > 0:
                logger.info(f"Ready. {count} document chunks already indexed.")
                return
        except Exception:
            pass

        # Auto-ingest corpus
        logger.info(f"Auto-ingesting {len(corpus_files)} corpus files...")
        ingestor = get_ingestor()
        results = ingestor.ingest_corpus_dir(str(corpus_dir))
        total_chunks = sum(r.get("chunks_created", 0) for r in results)
        logger.info(f"Ready. {total_chunks} document chunks indexed.")

    except Exception as e:
        logger.error(f"Startup auto-ingest error: {e}")


# ── Health Check ───────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "service": "AXIOM API"}


# ── Ingestion Routes ───────────────────────────────────────────────────────────

@app.post("/ingest")
async def ingest_document(file: UploadFile = File(...)):
    """Upload a document and ingest it into the knowledge base."""
    suffix = Path(file.filename or "doc.txt").suffix.lower()
    if suffix not in (".txt", ".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only .txt and .pdf files are supported.",
        )

    # Save to temp file
    with tempfile.NamedTemporaryFile(
        delete=False, suffix=suffix, dir=tempfile.gettempdir()
    ) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        ingestor = get_ingestor()
        result = ingestor.ingest_file(tmp_path)
        # Override doc_name with original filename
        result["doc_name"] = file.filename
        return result
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


@app.get("/ingest/status")
async def ingest_status():
    """Return the current state of the knowledge base."""
    try:
        from qdrant_client import QdrantClient
        collection_name = os.getenv("COLLECTION_NAME", "axiom_docs")
        qdrant_url = os.getenv("QDRANT_URL", "http://localhost:6333")
        client = QdrantClient(url=qdrant_url)

        try:
            info = client.get_collection(collection_name)
            count = info.points_count or 0
        except Exception:
            count = 0

        return {
            "documents_indexed": count,
            "collection": collection_name,
            "status": "ready" if count > 0 else "empty",
        }
    except Exception as e:
        return {"documents_indexed": 0, "collection": "axiom_docs", "status": "error", "detail": str(e)}


# ── Query / RAG Routes ─────────────────────────────────────────────────────────

@app.get("/query/stream")
async def query_stream(
    q: str = Query(..., description="User query"),
    session_id: str = Query(default="default", description="Session ID for history"),
):
    """SSE streaming endpoint for RAG-powered Q&A."""

    if not q.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    async def event_stream():
        rag = get_rag_engine()
        history = session_store[session_id]

        full_response_parts = []

        async for chunk in rag.generate_stream(q, history):
            yield chunk
            # Accumulate response text (skip SSE markers)
            if chunk.startswith("data: ") and not chunk.startswith("data: ["):
                text_part = chunk[6:].replace("\\n", "\n")
                full_response_parts.append(text_part)

        # Store in session history (cap at 6 exchanges = 12 messages)
        full_response = "".join(full_response_parts)
        history.append({"role": "user", "content": q})
        history.append({"role": "assistant", "content": full_response})
        if len(history) > 12:
            session_store[session_id] = history[-12:]

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# ── FPIN Alert Routes ──────────────────────────────────────────────────────────

@app.get("/fpin/alerts")
async def get_fpin_alerts():
    """Return FPIN alerts — dynamic from graph if available, else static."""
    import graph as knowledge_graph
    from fpin_engine import generate_fpin_alerts
    stats = knowledge_graph.get_graph_stats()
    if stats.get("total_nodes", 0) > 0:
        return generate_fpin_alerts(knowledge_graph)
    from fpin import get_alerts
    return get_alerts()


@app.get("/fpin/alerts/{alert_id}")
async def get_fpin_alert(alert_id: str):
    """Return a single FPIN alert by ID."""
    from fpin import get_alert
    alert = get_alert(alert_id)
    if not alert:
        raise HTTPException(status_code=404, detail=f"Alert '{alert_id}' not found.")
    return alert


class AcknowledgeRequest(BaseModel):
    notes: Optional[str] = ""


@app.post("/fpin/alerts/{alert_id}/acknowledge")
async def acknowledge_fpin_alert(alert_id: str, body: AcknowledgeRequest):
    """Acknowledge a FPIN alert with optional notes."""
    from fpin import get_alert
    alert = get_alert(alert_id)
    if not alert:
        raise HTTPException(status_code=404, detail=f"Alert '{alert_id}' not found.")
    return {
        "status": "acknowledged",
        "alert_id": alert_id,
        "notes": body.notes,
    }


# ── Knowledge Graph Routes ─────────────────────────────────────────────────────

@app.get("/knowledge-graph/stats")
async def graph_stats():
    """Return overall knowledge graph statistics."""
    import graph as knowledge_graph
    return knowledge_graph.get_graph_stats()


@app.get("/knowledge-graph/equipment")
async def graph_all_equipment():
    """Return list of all equipment nodes with risk summary."""
    import graph as knowledge_graph
    return knowledge_graph.get_all_equipment()


@app.get("/knowledge-graph/{equipment_id}")
async def graph_equipment_profile(equipment_id: str):
    """
    Return full knowledge graph profile for a given equipment tag.
    Includes failures, documents, compliance standards, and risk level.
    """
    import graph as knowledge_graph
    profile = knowledge_graph.get_equipment_profile(equipment_id)
    if not profile:
        raise HTTPException(
            status_code=404,
            detail=f"Equipment '{equipment_id}' not found in knowledge graph.",
        )
    return profile


@app.get("/knowledge-graph")
async def graph_full():
    """Return full graph data (nodes + edges) for visualization."""
    import graph as knowledge_graph
    return knowledge_graph.get_full_graph_data()


# ── Dynamic FPIN Engine Routes ─────────────────────────────────────────────────

@app.get("/fpin")
async def get_fpin_generated():
    """Return dynamically generated FPIN alerts from the knowledge graph."""
    import graph as knowledge_graph
    from fpin_engine import generate_fpin_alerts
    alerts = generate_fpin_alerts(knowledge_graph)
    return alerts


# ── Entity Extraction Route ────────────────────────────────────────────────────

@app.post("/extract-entities")
async def extract_entities_endpoint(body: dict):
    """Extract entities from provided text (for demo/testing)."""
    from entities import extract_entities
    text = body.get("text", "")
    doc_name = body.get("doc_name", "manual_input")
    if not text.strip():
        raise HTTPException(status_code=400, detail="text field required")
    return extract_entities(text, doc_name)


# ── Platform Intelligence Stats ────────────────────────────────────────────────

@app.get("/platform/stats")
async def platform_stats():
    """
    Aggregated platform intelligence statistics for the dashboard.
    Combines Qdrant, graph, and FPIN data.
    """
    import graph as knowledge_graph
    from fpin_engine import generate_fpin_alerts

    # Qdrant chunk count
    try:
        from qdrant_client import QdrantClient
        collection_name = os.getenv("COLLECTION_NAME", "axiom_docs")
        qdrant_url = os.getenv("QDRANT_URL", "http://localhost:6333")
        client = QdrantClient(url=qdrant_url)
        try:
            info = client.get_collection(collection_name)
            chunks = info.points_count or 0
        except Exception:
            chunks = 0
    except Exception:
        chunks = 0

    graph_s = knowledge_graph.get_graph_stats()

    try:
        active_fpin = len([
            a for a in generate_fpin_alerts(knowledge_graph)
            if a["severity"] in ("HIGH", "MEDIUM")
        ])
    except Exception:
        active_fpin = 2  # fallback to static count

    return {
        "chunks_indexed": chunks,
        "documents": graph_s.get("documents", 0),
        "equipment_count": graph_s.get("equipment_count", 0),
        "failure_modes": graph_s.get("failure_modes", 0),
        "compliance_standards": graph_s.get("compliance_standards", 0),
        "total_relationships": graph_s.get("total_relationships", 0),
        "active_fpin": active_fpin,
        "graph_nodes": graph_s.get("total_nodes", 0),
    }
