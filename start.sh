#!/bin/bash
echo "Starting AXIOM..."
docker-compose up -d
sleep 3
echo "Qdrant ready"
cd backend && python ingest.py && uvicorn main:app --reload --port 8000
