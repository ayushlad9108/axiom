"""
AXIOM Industrial Knowledge Graph
In-memory graph built from extracted entities during ingestion.
No external DB required — pure Python dicts, persisted to JSON.
Neo4j-compatible Cypher queries shown in comments for production upgrade.

Node types: Equipment, Failure, Document, ComplianceStandard
Relationships:
  Equipment -[HAS_FAILURE]-> Failure
  Equipment -[MENTIONED_IN]-> Document
  Equipment -[GOVERNED_BY]-> ComplianceStandard
  Failure   -[DOCUMENTED_IN]-> Document
  Document  -[REFERENCES_STANDARD]-> ComplianceStandard
"""

import json
import logging
import os
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_GRAPH_PATH = Path(os.getenv("GRAPH_PATH", "./axiom_graph.json"))

# ── Graph data structure ───────────────────────────────────────────────────────
# nodes: { node_id: { type, label, properties } }
# edges: [ { from, to, rel, properties } ]

_GRAPH: dict[str, Any] = {
    "nodes": {},
    "edges": [],
    # Aggregated indexes for fast lookup
    "_equipment_failures": {},    # equipment_id -> set of failure labels
    "_equipment_docs": {},        # equipment_id -> set of doc names
    "_equipment_standards": {},   # equipment_id -> set of standard labels
    "_failure_docs": {},          # failure_label -> set of doc names
    "_doc_standards": {},         # doc_name -> set of standard labels
    "_equipment_values": {},      # equipment_id -> {vibration:[], temperature:[], ...}
}


def _node_id(node_type: str, label: str) -> str:
    """Create a stable node ID from type + label."""
    return f"{node_type}::{label.upper().replace(' ', '_')}"


def _add_node(node_type: str, label: str, **props) -> str:
    nid = _node_id(node_type, label)
    if nid not in _GRAPH["nodes"]:
        _GRAPH["nodes"][nid] = {
            "id": nid,
            "type": node_type,
            "label": label,
            "properties": {k: v for k, v in props.items() if k != "label"},
        }
    else:
        _GRAPH["nodes"][nid]["properties"].update(
            {k: v for k, v in props.items() if k != "label"}
        )
    return nid


def _add_edge(from_id: str, to_id: str, rel: str, **props) -> None:
    # Deduplicate edges
    for e in _GRAPH["edges"]:
        if e["from"] == from_id and e["to"] == to_id and e["rel"] == rel:
            return
    _GRAPH["edges"].append({
        "from": from_id,
        "to": to_id,
        "rel": rel,
        "properties": props,
    })


# ── Public graph update API ────────────────────────────────────────────────────

def update_graph_from_entities(entities: dict[str, Any]) -> None:
    """
    MERGE entities from a document extraction result into the graph.

    Cypher equivalent (Neo4j production):
      MERGE (e:Equipment {id: $equipment_id})
      MERGE (f:Failure {label: $failure})
      MERGE (e)-[:HAS_FAILURE]->(f)
      MERGE (d:Document {name: $doc_name})
      MERGE (e)-[:MENTIONED_IN]->(d)
      MERGE (c:ComplianceStandard {label: $standard})
      MERGE (e)-[:GOVERNED_BY]->(c)
      MERGE (f)-[:DOCUMENTED_IN]->(d)
    """
    doc_name = entities.get("doc_name", "Unknown Document")
    equipment_list = entities.get("equipment", [])
    failures = entities.get("failures", [])
    standards = entities.get("standards", [])
    vibration = entities.get("vibration", [])
    temperature = entities.get("temperature", [])
    pressure = entities.get("pressure", [])

    # Create Document node
    doc_id = _add_node("Document", doc_name)

    # Create ComplianceStandard nodes and link to Document
    for std in standards:
        std_id = _add_node("ComplianceStandard", std)
        _add_edge(doc_id, std_id, "REFERENCES_STANDARD")
        _GRAPH["_doc_standards"].setdefault(doc_name, set()).add(std)

    # Create Failure nodes and link to Document
    for failure in failures:
        fail_id = _add_node("Failure", failure)
        _add_edge(fail_id, doc_id, "DOCUMENTED_IN")
        _GRAPH["_failure_docs"].setdefault(failure, set()).add(doc_name)

    # Create Equipment nodes and link everything
    for equip in equipment_list:
        equip_id = _add_node(
            "Equipment",
            equip,
            tag=equip,
            criticality=_infer_criticality(equip, failures),
        )

        # Equipment -[MENTIONED_IN]-> Document
        _add_edge(equip_id, doc_id, "MENTIONED_IN")
        _GRAPH["_equipment_docs"].setdefault(equip, set()).add(doc_name)

        # Equipment -[HAS_FAILURE]-> Failure
        for failure in failures:
            fail_id = _node_id("Failure", failure)
            _add_edge(equip_id, fail_id, "HAS_FAILURE")
            _GRAPH["_equipment_failures"].setdefault(equip, set()).add(failure)

        # Equipment -[GOVERNED_BY]-> ComplianceStandard
        for std in standards:
            std_id = _node_id("ComplianceStandard", std)
            _add_edge(equip_id, std_id, "GOVERNED_BY")
            _GRAPH["_equipment_standards"].setdefault(equip, set()).add(std)

        # Store operational values
        vals = _GRAPH["_equipment_values"].setdefault(equip, {
            "vibration": [], "temperature": [], "pressure": []
        })
        vals["vibration"].extend(vibration)
        vals["temperature"].extend(temperature)
        vals["pressure"].extend(pressure)
        # Keep last 20 unique values
        for k in vals:
            vals[k] = list(dict.fromkeys(vals[k]))[-20:]


def _infer_criticality(equip: str, failures: list[str]) -> str:
    """Heuristic criticality based on tag and failure context."""
    high_tags = {"P-101", "P-102", "P-105", "C-401", "C-402", "HE-203", "HE-201"}
    if equip.upper() in high_tags:
        return "HIGH"
    if failures:
        return "MEDIUM"
    return "LOW"


# ── Query API ──────────────────────────────────────────────────────────────────

def get_equipment_profile(equipment_id: str) -> dict[str, Any] | None:
    """
    Return full knowledge graph profile for a given equipment tag.

    Cypher equivalent:
      MATCH (e:Equipment {tag: $equipment_id})
      OPTIONAL MATCH (e)-[:HAS_FAILURE]->(f:Failure)
      OPTIONAL MATCH (e)-[:MENTIONED_IN]->(d:Document)
      OPTIONAL MATCH (e)-[:GOVERNED_BY]->(c:ComplianceStandard)
      RETURN e, collect(f), collect(d), collect(c)
    """
    equip = equipment_id.upper()
    nid = _node_id("Equipment", equip)
    if nid not in _GRAPH["nodes"]:
        # Try partial match
        for node_id, node in _GRAPH["nodes"].items():
            if node["type"] == "Equipment" and equip in node["label"].upper():
                nid = node_id
                equip = node["label"]
                break
        else:
            return None

    node = _GRAPH["nodes"][nid]
    failures = sorted(_GRAPH["_equipment_failures"].get(equip, set()))
    docs = sorted(_GRAPH["_equipment_docs"].get(equip, set()))
    standards = sorted(_GRAPH["_equipment_standards"].get(equip, set()))
    values = _GRAPH["_equipment_values"].get(equip, {})
    criticality = node["properties"].get("criticality", "UNKNOWN")

    return {
        "equipment": equip,
        "criticality": criticality,
        "failures": failures,
        "documents": docs,
        "standards": standards,
        "operational_values": {
            "vibration": list(dict.fromkeys(values.get("vibration", [])))[:5],
            "temperature": list(dict.fromkeys(values.get("temperature", [])))[:5],
            "pressure": list(dict.fromkeys(values.get("pressure", [])))[:5],
        },
        "relationship_count": (
            len(failures) + len(docs) + len(standards)
        ),
        "risk_level": _compute_risk_level(equip, failures, values),
    }


def _compute_risk_level(
    equip: str, failures: list[str], values: dict
) -> str:
    """Compute risk level from graph data."""
    high_risk_failures = {
        "Mechanical Seal Failure", "Bearing Failure", "Unplanned Shutdown"
    }
    if any(f in high_risk_failures for f in failures):
        return "HIGH"
    # Check vibration values
    for v_str in values.get("vibration", []):
        try:
            v = float(v_str.replace(" mm/s", ""))
            if v > 3.5:
                return "HIGH"
            if v > 2.8:
                return "MEDIUM"
        except ValueError:
            pass
    if failures:
        return "MEDIUM"
    return "LOW"


def get_all_equipment() -> list[dict[str, Any]]:
    """Return summary list of all equipment nodes."""
    result = []
    for nid, node in _GRAPH["nodes"].items():
        if node["type"] == "Equipment":
            equip = node["label"]
            result.append({
                "tag": equip,
                "criticality": node["properties"].get("criticality", "UNKNOWN"),
                "failure_count": len(_GRAPH["_equipment_failures"].get(equip, set())),
                "document_count": len(_GRAPH["_equipment_docs"].get(equip, set())),
                "standard_count": len(_GRAPH["_equipment_standards"].get(equip, set())),
                "risk_level": _compute_risk_level(
                    equip,
                    list(_GRAPH["_equipment_failures"].get(equip, set())),
                    _GRAPH["_equipment_values"].get(equip, {}),
                ),
            })
    return sorted(result, key=lambda x: (x["risk_level"] != "HIGH", x["tag"]))


def get_graph_stats() -> dict[str, int]:
    """Return overall graph statistics for the dashboard."""
    equipment_nodes = sum(
        1 for n in _GRAPH["nodes"].values() if n["type"] == "Equipment"
    )
    failure_nodes = sum(
        1 for n in _GRAPH["nodes"].values() if n["type"] == "Failure"
    )
    doc_nodes = sum(
        1 for n in _GRAPH["nodes"].values() if n["type"] == "Document"
    )
    std_nodes = sum(
        1 for n in _GRAPH["nodes"].values() if n["type"] == "ComplianceStandard"
    )
    return {
        "total_nodes": len(_GRAPH["nodes"]),
        "total_relationships": len(_GRAPH["edges"]),
        "equipment_count": equipment_nodes,
        "failure_modes": failure_nodes,
        "documents": doc_nodes,
        "compliance_standards": std_nodes,
    }


def get_full_graph_data() -> dict[str, Any]:
    """
    Return full graph in a format suitable for frontend visualization.
    Nodes and edges with type/color metadata.
    """
    COLOR_MAP = {
        "Equipment": "#00D4FF",
        "Failure": "#EF4444",
        "Document": "#A78BFA",
        "ComplianceStandard": "#34D399",
    }

    nodes = []
    for nid, node in _GRAPH["nodes"].items():
        nodes.append({
            "id": nid,
            "label": node["label"],
            "type": node["type"],
            "color": COLOR_MAP.get(node["type"], "#94A3B8"),
            "properties": node["properties"],
        })

    edges = []
    for edge in _GRAPH["edges"]:
        edges.append({
            "from": edge["from"],
            "to": edge["to"],
            "label": edge["rel"],
            "rel": edge["rel"],
        })

    return {
        "nodes": nodes,
        "edges": edges,
        "stats": get_graph_stats(),
    }


# ── Persistence ────────────────────────────────────────────────────────────────

def save_graph() -> None:
    """Persist graph to JSON (sets converted to lists)."""
    try:
        serializable = {
            "nodes": _GRAPH["nodes"],
            "edges": _GRAPH["edges"],
            "_equipment_failures": {k: list(v) for k, v in _GRAPH["_equipment_failures"].items()},
            "_equipment_docs": {k: list(v) for k, v in _GRAPH["_equipment_docs"].items()},
            "_equipment_standards": {k: list(v) for k, v in _GRAPH["_equipment_standards"].items()},
            "_failure_docs": {k: list(v) for k, v in _GRAPH["_failure_docs"].items()},
            "_doc_standards": {k: list(v) for k, v in _GRAPH["_doc_standards"].items()},
            "_equipment_values": _GRAPH["_equipment_values"],
        }
        with open(_GRAPH_PATH, "w", encoding="utf-8") as f:
            json.dump(serializable, f, indent=2)
        logger.info(f"Graph saved: {len(_GRAPH['nodes'])} nodes, {len(_GRAPH['edges'])} edges")
    except Exception as e:
        logger.error(f"Failed to save graph: {e}")


def load_graph() -> None:
    """Load graph from JSON file if it exists."""
    if not _GRAPH_PATH.exists():
        logger.info("No existing graph file — starting fresh.")
        return
    try:
        with open(_GRAPH_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        _GRAPH["nodes"] = data.get("nodes", {})
        _GRAPH["edges"] = data.get("edges", [])
        # Restore sets from lists
        _GRAPH["_equipment_failures"] = {
            k: set(v) for k, v in data.get("_equipment_failures", {}).items()
        }
        _GRAPH["_equipment_docs"] = {
            k: set(v) for k, v in data.get("_equipment_docs", {}).items()
        }
        _GRAPH["_equipment_standards"] = {
            k: set(v) for k, v in data.get("_equipment_standards", {}).items()
        }
        _GRAPH["_failure_docs"] = {
            k: set(v) for k, v in data.get("_failure_docs", {}).items()
        }
        _GRAPH["_doc_standards"] = {
            k: set(v) for k, v in data.get("_doc_standards", {}).items()
        }
        _GRAPH["_equipment_values"] = data.get("_equipment_values", {})
        stats = get_graph_stats()
        logger.info(
            f"Graph loaded: {stats['total_nodes']} nodes, "
            f"{stats['total_relationships']} relationships"
        )
    except Exception as e:
        logger.error(f"Failed to load graph: {e}")
