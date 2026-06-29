"""
AXIOM RAG Engine
Retrieval-Augmented Generation: retrieves from Qdrant, generates with Groq.
"""

import os
import json
import logging
from typing import AsyncGenerator

from groq import Groq
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

COLLECTION_NAME = os.getenv("COLLECTION_NAME", "axiom_docs")
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

SYSTEM_PROMPT = """You are AXIOM, an expert industrial knowledge assistant for AXIOM Petrochemical Haldia Unit 2. You have access to the plant's maintenance records, inspection reports, SOPs, equipment manuals, and regulatory documents.

RESPONSE FORMAT — always structure your answers using these markdown sections as relevant:

## [Topic / Equipment Tag]
Brief one-line summary of the situation.

### Current Status
- Key metrics with actual values (e.g., Vibration: **3.8 mm/s** vs limit 2.8 mm/s)
- Use **bold** for critical values, limits, and equipment tags like **P-101**

### Risk Assessment
⚠️ **HIGH / MEDIUM / LOW** — one sentence on why

### Historical Reference (if applicable)
> Quote or reference a relevant past incident

### Recommended Actions
1. First action
2. Second action
3. ...

### Compliance Status (if applicable)
- Standard: status

RULES:
- Always cite sources inline as [Document Name]
- Use ⚠️ WARNING: prefix before any safety-critical finding
- Use **bold** for equipment tags, values, and limits
- Use `monospace` for work order numbers, part numbers, standards codes
- Keep each section tight — no padding, no filler sentences
- If a section has no relevant data, omit it entirely"""


class RAGEngine:
    def __init__(self):
        logger.info("Initializing RAG Engine...")
        self.model = SentenceTransformer("BAAI/bge-large-en-v1.5")
        self.qdrant = QdrantClient(url=QDRANT_URL)
        self.groq = Groq(api_key=GROQ_API_KEY)
        logger.info(f"RAG Engine ready. Model: {GROQ_MODEL}")

    def retrieve(self, query: str, top_k: int = 6) -> list[dict]:
        """
        Embed the query and retrieve top_k relevant chunks from Qdrant.
        Returns list of {text, doc_name, score}.
        """
        query_embedding = self.model.encode(
            query, normalize_embeddings=True
        ).tolist()

        # Support both old (.search) and new (.query_points) Qdrant client APIs
        try:
            results = self.qdrant.query_points(
                collection_name=COLLECTION_NAME,
                query=query_embedding,
                limit=top_k,
                with_payload=True,
            ).points
        except AttributeError:
            results = self.qdrant.search(
                collection_name=COLLECTION_NAME,
                query_vector=query_embedding,
                limit=top_k,
                with_payload=True,
            )

        return [
            {
                "text": hit.payload.get("text", ""),
                "doc_name": hit.payload.get("doc_name", "Unknown"),
                "score": round(hit.score, 4),
            }
            for hit in results
        ]

    async def generate_stream(
        self, query: str, session_history: list
    ) -> AsyncGenerator[str, None]:
        """
        Retrieve relevant context, then stream a response via Groq.
        Yields SSE-formatted strings.
        """
        # Retrieve relevant chunks
        retrieved = self.retrieve(query, top_k=6)

        if not retrieved:
            yield "data: I could not find relevant information in the knowledge base for your query.\n\n"
            yield "data: [DONE]\n\n"
            return

        # Build context string
        context_parts = []
        for i, chunk in enumerate(retrieved, 1):
            context_parts.append(
                f"[Source {i}: {chunk['doc_name']}]\n{chunk['text']}"
            )
        context_str = "\n\n---\n\n".join(context_parts)

        # Collect unique source documents
        seen = set()
        sources = []
        for chunk in retrieved:
            name = chunk["doc_name"]
            if name not in seen:
                seen.add(name)
                sources.append(
                    {
                        "doc_name": name,
                        "score": chunk["score"],
                        "text": chunk["text"][:500],
                    }
                )

        # Build messages — system + history + current query
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]

        for entry in session_history[-6:]:
            messages.append({"role": entry["role"], "content": entry["content"]})

        user_content = f"""Based on the following documents from the AXIOM Petrochemical Haldia Unit 2 knowledge base, answer this question:

QUESTION: {query}

RETRIEVED CONTEXT:
{context_str}

Please answer based on the context above. Cite document names inline using [Document Name] format."""

        messages.append({"role": "user", "content": user_content})

        # Stream from Groq
        try:
            stream = self.groq.chat.completions.create(
                model=GROQ_MODEL,
                messages=messages,
                max_tokens=1500,
                temperature=0.2,
                stream=True,
            )

            for chunk in stream:
                delta = chunk.choices[0].delta
                text = getattr(delta, "content", None)
                if text:
                    safe_text = text.replace("\n", "\\n")
                    yield f"data: {safe_text}\n\n"

        except Exception as e:
            logger.error(f"Groq streaming error: {e}")
            yield f"data: ⚠️ Error generating response: {str(e)}\n\n"
            yield "data: [DONE]\n\n"
            return

        # Sources event
        yield f"data: [SOURCES]{json.dumps(sources)}\n\n"

        # Done
        yield "data: [DONE]\n\n"
