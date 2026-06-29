"""
AXIOM Entity Extraction
Regex-based extraction of industrial entities from document text.
Covers: equipment IDs, operational values, failure indicators, compliance refs, dates.
"""

import re
from typing import Any


# ── Regex Patterns ─────────────────────────────────────────────────────────────

EQUIPMENT_PATTERN = re.compile(
    r'\b(?:'
    r'[PHVCE][A-Z]?-\d{3,4}'          # P-101, HE-203, V-304, C-401, E-101
    r'|TK-\d{3,4}'                      # TK-405
    r'|FT-\d{3,4}'                      # FT-501
    r'|PSV-\d{3,4}[AB]?'               # PSV-302, PSV-303A
    r'|MCC-[A-Z\d-]+'                  # MCC panels
    r')\b',
    re.IGNORECASE,
)

VIBRATION_PATTERN = re.compile(
    r'\b(\d+\.?\d*)\s*mm/s\b', re.IGNORECASE
)

TEMPERATURE_PATTERN = re.compile(
    r'\b(\d+\.?\d*)\s*°C\b', re.IGNORECASE
)

PRESSURE_PATTERN = re.compile(
    r'\b(\d+\.?\d*)\s*bar(?:\(g\))?\b', re.IGNORECASE
)

FLOW_PATTERN = re.compile(
    r'\b(\d+\.?\d*)\s*(?:m³/hr|Nm³/hr|L/hr|kg/hr)\b', re.IGNORECASE
)

# Failure mode keywords
FAILURE_KEYWORDS = [
    "seal failure", "seal degradation", "mechanical seal",
    "bearing failure", "bearing damage", "bearing wear",
    "fouling", "tube failure", "bundle failure",
    "corrosion", "erosion", "leakage", "leak",
    "overheating", "overheat", "high temperature",
    "vibration anomaly", "excessive vibration",
    "cavitation", "impeller wear",
    "coupling failure", "misalignment",
    "fatigue", "cracking", "deformation",
    "blockage", "plugging", "choking",
    "pump failure", "compressor failure", "heat exchanger failure",
    "unplanned shutdown", "trip", "emergency shutdown",
]

FAILURE_PATTERN = re.compile(
    r'\b(' + '|'.join(re.escape(k) for k in FAILURE_KEYWORDS) + r')\b',
    re.IGNORECASE,
)

# Compliance standards
COMPLIANCE_PATTERN = re.compile(
    r'\b(?:'
    r'OISD-STD-\d+|OISD-\d+'
    r'|API\s+\d+[A-Z]*'
    r'|ASME\s+[A-Z\d-]+'
    r'|ISO\s+\d+[-\d]*'
    r'|PESO'
    r'|Factory Act(?:\s+Section\s+\d+)?'
    r'|Factory Act\s+\d+,?\s*Section\s+\d+'
    r'|PNGRB'
    r'|API 610|API 682|API 579'
    r'|ISO 10816[-\d]*'
    r')\b',
    re.IGNORECASE,
)

DATE_PATTERN = re.compile(
    r'\b(?:'
    r'\d{1,2}[-/]\w+[-/]\d{4}'        # 12-June-2019
    r'|\w+\s+\d{4}'                    # March 2024
    r'|Q[1-4][-\s]\d{4}'              # Q1 2024
    r'|\d{4}-\d{2}-\d{2}'             # 2024-06-18
    r')\b',
    re.IGNORECASE,
)

# Risk-indicating phrases for FPIN engine
RISK_KEYWORDS = [
    "overdue", "expired", "non-compliant", "non-conformance",
    "critical", "urgent", "immediate action", "emergency",
    "exceeds limit", "exceeds oem", "above limit", "above design",
    "worsening", "accelerating", "progressive",
    "unplanned downtime", "catastrophic", "failure",
]

RISK_PATTERN = re.compile(
    r'\b(' + '|'.join(re.escape(k) for k in RISK_KEYWORDS) + r')\b',
    re.IGNORECASE,
)


# ── Canonical name helpers ──────────────────────────────────────────────────────

def canonical_failure(raw: str) -> str:
    """Normalise a raw failure string to a canonical name."""
    r = raw.lower().strip()
    if "seal" in r:
        return "Mechanical Seal Failure"
    if "bearing" in r:
        return "Bearing Failure"
    if "fouling" in r or "tube failure" in r or "bundle" in r:
        return "Fouling / Tube Failure"
    if "corrosion" in r or "erosion" in r:
        return "Corrosion"
    if "leak" in r:
        return "Leakage"
    if "overheat" in r or "high temperature" in r:
        return "Overheating"
    if "vibration" in r:
        return "Vibration Anomaly"
    if "cavitation" in r:
        return "Cavitation"
    if "coupling" in r or "misalignment" in r:
        return "Coupling / Misalignment"
    if "trip" in r or "shutdown" in r:
        return "Unplanned Shutdown"
    return raw.title()


def canonical_standard(raw: str) -> str:
    """Normalise compliance standard to a short canonical form."""
    r = raw.upper().strip()
    if "OISD-STD-116" in r or "OISD-116" in r:
        return "OISD-STD-116"
    if "OISD-STD-118" in r or "OISD-118" in r:
        return "OISD-STD-118"
    if "FACTORY ACT" in r and "31" in r:
        return "Factory Act S.31"
    if "FACTORY ACT" in r:
        return "Factory Act 1948"
    if "ISO 10816" in r:
        return "ISO 10816"
    if "API 610" in r:
        return "API 610"
    if "API 682" in r:
        return "API 682"
    if "API 579" in r:
        return "API 579"
    if "ASME" in r:
        return raw.upper()
    if "PESO" in r:
        return "PESO"
    if "PNGRB" in r:
        return "PNGRB"
    return raw.upper()


# ── Main extraction function ────────────────────────────────────────────────────

def extract_entities(text: str, doc_name: str = "") -> dict[str, Any]:
    """
    Extract all entity types from text.
    Returns a dict suitable for storing in Qdrant payload or graph.
    """
    equipment = sorted(set(
        m.upper() for m in EQUIPMENT_PATTERN.findall(text)
    ))

    vibration = sorted(set(
        f"{m} mm/s" for m in VIBRATION_PATTERN.findall(text)
    ))

    temperature = sorted(set(
        f"{m}°C" for m in TEMPERATURE_PATTERN.findall(text)
    ))

    pressure = sorted(set(
        f"{m} bar" for m in PRESSURE_PATTERN.findall(text)
    ))

    raw_failures = FAILURE_PATTERN.findall(text)
    failures = sorted(set(canonical_failure(f) for f in raw_failures))

    raw_standards = COMPLIANCE_PATTERN.findall(text)
    standards = sorted(set(canonical_standard(s) for s in raw_standards))

    dates = sorted(set(DATE_PATTERN.findall(text)))[:10]  # cap at 10

    risk_indicators = sorted(set(
        m.lower() for m in RISK_PATTERN.findall(text)
    ))

    return {
        "equipment": equipment,
        "failures": failures,
        "standards": standards,
        "vibration": vibration,
        "temperature": temperature,
        "pressure": pressure,
        "risk_indicators": risk_indicators,
        "doc_name": doc_name,
    }


def extract_entities_from_chunks(chunks: list[dict]) -> dict[str, Any]:
    """
    Aggregate entities across all chunks of a document.
    """
    all_equipment: set[str] = set()
    all_failures: set[str] = set()
    all_standards: set[str] = set()
    all_vibration: set[str] = set()
    all_temperature: set[str] = set()
    all_pressure: set[str] = set()
    all_risk: set[str] = set()

    for chunk in chunks:
        e = extract_entities(chunk.get("text", ""), chunk.get("doc_name", ""))
        all_equipment.update(e["equipment"])
        all_failures.update(e["failures"])
        all_standards.update(e["standards"])
        all_vibration.update(e["vibration"])
        all_temperature.update(e["temperature"])
        all_pressure.update(e["pressure"])
        all_risk.update(e["risk_indicators"])

    doc_name = chunks[0].get("doc_name", "") if chunks else ""
    return {
        "equipment": sorted(all_equipment),
        "failures": sorted(all_failures),
        "standards": sorted(all_standards),
        "vibration": sorted(all_vibration),
        "temperature": sorted(all_temperature),
        "pressure": sorted(all_pressure),
        "risk_indicators": sorted(all_risk),
        "doc_name": doc_name,
    }
