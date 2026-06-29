"""
AXIOM Document Ingestion Module
Handles chunking, embedding, upserting to Qdrant,
entity extraction, and knowledge graph updates.
"""

import os
import uuid
import logging
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer
from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    VectorParams,
    PointStruct,
)
from entities import extract_entities_from_chunks
import graph as knowledge_graph

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

COLLECTION_NAME = os.getenv("COLLECTION_NAME", "axiom_docs")
QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
VECTOR_SIZE = 1024  # BAAI/bge-large-en-v1.5 dimension
CHUNK_WORDS = 400
OVERLAP_WORDS = 50


class DocumentIngestor:
    def __init__(self):
        logger.info("Loading embedding model BAAI/bge-large-en-v1.5 ...")
        self.model = SentenceTransformer("BAAI/bge-large-en-v1.5")
        self.client = QdrantClient(url=QDRANT_URL)
        self._ensure_collection()
        # Load any previously saved graph
        knowledge_graph.load_graph()

    def _ensure_collection(self):
        """Create the Qdrant collection if it doesn't exist."""
        existing = [c.name for c in self.client.get_collections().collections]
        if COLLECTION_NAME not in existing:
            logger.info(f"Creating Qdrant collection '{COLLECTION_NAME}' ...")
            self.client.create_collection(
                collection_name=COLLECTION_NAME,
                vectors_config=VectorParams(
                    size=VECTOR_SIZE,
                    distance=Distance.COSINE,
                ),
            )
            logger.info("Collection created.")
        else:
            logger.info(f"Collection '{COLLECTION_NAME}' already exists.")

    def chunk_text(self, text: str, doc_name: str) -> list[dict]:
        """
        Split text into overlapping chunks of ~400 words with 50-word overlap.
        Returns list of chunk dicts with metadata.
        """
        words = text.split()
        chunks = []
        start = 0
        chunk_id = 0

        while start < len(words):
            end = min(start + CHUNK_WORDS, len(words))
            chunk_words = words[start:end]
            chunk_text = " ".join(chunk_words)

            chunks.append(
                {
                    "text": chunk_text,
                    "doc_name": doc_name,
                    "chunk_id": chunk_id,
                    "word_count": len(chunk_words),
                }
            )

            chunk_id += 1
            # Advance by chunk size minus overlap
            start += CHUNK_WORDS - OVERLAP_WORDS
            if start >= len(words):
                break

        return chunks

    def ingest_file(self, filepath: str) -> dict:
        """
        Ingest a single file (.txt or .pdf) into Qdrant.
        Returns a result dict with doc_name, chunks_created, status.
        """
        filepath = Path(filepath)
        doc_name = filepath.name

        try:
            # Read file content
            if filepath.suffix.lower() == ".pdf":
                import pdfplumber

                text_parts = []
                with pdfplumber.open(filepath) as pdf:
                    for page in pdf.pages:
                        page_text = page.extract_text()
                        if page_text:
                            text_parts.append(page_text)
                text = "\n\n".join(text_parts)
            else:
                # .txt or any other text file
                with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
                    text = f.read()

            if not text.strip():
                return {
                    "doc_name": doc_name,
                    "chunks_created": 0,
                    "status": "skipped (empty)",
                }

            # Chunk the text
            chunks = self.chunk_text(text, doc_name)

            if not chunks:
                return {
                    "doc_name": doc_name,
                    "chunks_created": 0,
                    "status": "skipped (no chunks)",
                }

            # Embed all chunks in batches
            batch_size = 16
            all_embeddings = []
            texts_to_embed = [c["text"] for c in chunks]

            for i in range(0, len(texts_to_embed), batch_size):
                batch = texts_to_embed[i : i + batch_size]
                embeddings = self.model.encode(
                    batch, normalize_embeddings=True, show_progress_bar=False
                )
                all_embeddings.extend(embeddings.tolist())

            # Upsert to Qdrant
            points = []
            for chunk, embedding in zip(chunks, all_embeddings):
                point_id = str(uuid.uuid4())
                points.append(
                    PointStruct(
                        id=point_id,
                        vector=embedding,
                        payload={
                            "text": chunk["text"],
                            "doc_name": chunk["doc_name"],
                            "chunk_id": chunk["chunk_id"],
                        },
                    )
                )

            # Upsert in batches of 100
            for i in range(0, len(points), 100):
                batch = points[i : i + 100]
                self.client.upsert(
                    collection_name=COLLECTION_NAME,
                    points=batch,
                )

            # ── Entity extraction + knowledge graph update ──────────────────
            entities = extract_entities_from_chunks(chunks)
            knowledge_graph.update_graph_from_entities(entities)
            knowledge_graph.save_graph()
            stats = knowledge_graph.get_graph_stats()
            logger.info(
                f"Graph updated: {stats['total_nodes']} nodes, "
                f"{stats['total_relationships']} relationships"
            )
            # ───────────────────────────────────────────────────────────────

            logger.info(
                f"Ingested '{doc_name}': {len(chunks)} chunks created."
            )
            return {
                "doc_name": doc_name,
                "chunks_created": len(chunks),
                "status": "success",
                "entities": {
                    "equipment": entities["equipment"],
                    "failures": entities["failures"],
                    "standards": entities["standards"],
                },
            }

        except Exception as e:
            logger.error(f"Error ingesting '{doc_name}': {e}")
            return {
                "doc_name": doc_name,
                "chunks_created": 0,
                "status": f"error: {str(e)}",
            }

    def ingest_corpus_dir(self, dir_path: str) -> list[dict]:
        """
        Process all .txt and .pdf files in a directory.
        Returns list of result dicts.
        """
        dir_path = Path(dir_path)
        if not dir_path.exists():
            logger.error(f"Directory '{dir_path}' does not exist.")
            return []

        results = []
        files = list(dir_path.glob("*.txt")) + list(dir_path.glob("*.pdf"))

        if not files:
            logger.warning(f"No .txt or .pdf files found in '{dir_path}'.")
            return []

        logger.info(f"Found {len(files)} files to ingest in '{dir_path}'.")

        for filepath in sorted(files):
            logger.info(f"Ingesting: {filepath.name}")
            result = self.ingest_file(str(filepath))
            results.append(result)

        return results


if __name__ == "__main__":
    ingestor = DocumentIngestor()
    results = ingestor.ingest_corpus_dir("../corpus")
    print(f"\nIngested {len(results)} documents:")
    for r in results:
        print(f"  {r}")
