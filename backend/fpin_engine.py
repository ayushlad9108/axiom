"""
AXIOM FPIN Engine — Rule-based Failure Precursor Intelligence
Generates dynamic alerts by scanning the knowledge graph + entity data.
Replaces static fpin.py with live rule evaluation.
Falls back to static alerts if graph is empty.
"""

import re
import logging
from typing import Any

logger = logging.getLogger(__name__)

# ── Risk Thresholds ────────────────────────────────────────────────────────────

VIBRATION_HIGH = 3.5      # mm/s — HIGH risk
VIBRATION_MEDIUM = 2.8    # mm/s — MEDIUM risk

TEMPERATURE_HIGH = 80.0   # °C — HIGH risk (bearing limit)
TEMPERATURE_MEDIUM = 75.0 # °C — MEDIUM risk (alert threshold)

# Failure modes that always trigger HIGH
HIGH_RISK_FAILURES = {
    "Mechanical Seal Failure",
    "Bearing Failure",
    "Unplanned Shutdown",
    "Fouling / Tube Failure",
}

MEDIUM_RISK_FAILURES = {
    "Corrosion",
    "Leakage",
    "Vibration Anomaly",
    "Overheating",
    "Cavitation",
}

# Compliance issues that trigger HIGH
HIGH_COMPLIANCE_KEYWORDS = [
    "non-compliant", "overdue", "expired", "non-conformance",
    "immediate action", "critical", "factory act",
]

# Recommended actions by failure type
ACTION_MAP = {
    "Mechanical Seal Failure": [
        "Schedule emergency mechanical seal inspection within 48 hours",
        "Reduce equipment load to 85% pending inspection",
        "Pre-order seal replacement kit from OEM",
        "Confirm standby unit is on hot standby",
    ],
    "Bearing Failure": [
        "Perform vibration spectral analysis (FFT) immediately",
        "Check lubrication oil level and quality (take oil sample)",
        "Reduce load and increase monitoring to twice daily",
        "Prepare bearing replacement kit",
    ],
    "Fouling / Tube Failure": [
        "Schedule chemical cleaning during next planned shutdown",
        "Increase differential pressure monitoring to daily readings",
        "Pre-book cleaning contractor and chemical treatment package",
        "Review cleaning history and establish new PM interval",
    ],
    "Corrosion": [
        "Conduct emergency ultrasonic thickness survey",
        "Review corrosion inhibitor dosing rates",
        "Inspect nozzle connections and drain points",
        "Submit for Fitness-for-Service (FFS) assessment if UT shows thinning",
    ],
    "Leakage": [
        "Isolate and inspect leak source within 24 hours",
        "Check gasket and flange conditions",
        "Verify PSV and vent system integrity",
    ],
    "Vibration Anomaly": [
        "Perform full vibration spectrum analysis",
        "Check shaft alignment (hot and cold)",
        "Inspect coupling elements for wear",
        "Verify foundation bolts and grout condition",
    ],
    "Overheating": [
        "Check cooling water flow and temperature",
        "Inspect heat exchanger for fouling",
        "Verify process conditions against design parameters",
    ],
    "Unplanned Shutdown": [
        "Conduct root cause analysis (RCA) before restart",
        "Verify standby equipment readiness",
        "Review precursor data in historian for last 30 days",
    ],
}

DEFAULT_ACTIONS = [
    "Increase monitoring frequency to daily readings",
    "Review maintenance history and last PM records",
    "Assign maintenance technician for detailed inspection",
]


def _parse_numeric_values(value_list: list[str]) -> list[float]:
    """Extract numeric values from strings like ['3.8 mm/s', '78°C']."""
    nums = []
    for v in value_list:
        m = re.search(r'(\d+\.?\d*)', v)
        if m:
            try:
                nums.append(float(m.group(1)))
            except ValueError:
                pass
    return nums


def _severity_from_rules(
    failures: list[str],
    vibration_vals: list[float],
    temp_vals: list[float],
    risk_indicators: list[str],
) -> str:
    """Apply rule set to determine severity."""
    # Rule 1: High-risk failure modes
    if any(f in HIGH_RISK_FAILURES for f in failures):
        return "HIGH"

    # Rule 2: Vibration exceeds HIGH threshold
    if any(v > VIBRATION_HIGH for v in vibration_vals):
        return "HIGH"

    # Rule 3: Temperature exceeds HIGH threshold
    if any(t > TEMPERATURE_HIGH for t in temp_vals):
        return "HIGH"

    # Rule 4: Compliance issues detected
    if any(k in " ".join(risk_indicators).lower() for k in HIGH_COMPLIANCE_KEYWORDS):
        return "HIGH"

    # Rule 5: Medium risk conditions
    if any(f in MEDIUM_RISK_FAILURES for f in failures):
        return "MEDIUM"

    if any(VIBRATION_MEDIUM < v <= VIBRATION_HIGH for v in vibration_vals):
        return "MEDIUM"

    if any(TEMPERATURE_MEDIUM < t <= TEMPERATURE_HIGH for t in temp_vals):
        return "MEDIUM"

    # Rule 6: Multiple failure modes = elevated risk
    if len(failures) >= 2:
        return "MEDIUM"

    return "LOW"


def _build_reasons(
    failures: list[str],
    vibration_vals: list[float],
    temp_vals: list[float],
    risk_indicators: list[str],
    standards: list[str],
) -> list[str]:
    """Build human-readable reason list."""
    reasons = []

    for f in failures[:3]:
        reasons.append(f"Failure mode detected: {f}")

    max_vib = max(vibration_vals) if vibration_vals else None
    if max_vib and max_vib > VIBRATION_MEDIUM:
        level = "exceeds OEM limit" if max_vib > VIBRATION_HIGH else "approaching OEM limit"
        reasons.append(f"Vibration at {max_vib} mm/s ({level} of {VIBRATION_HIGH} mm/s)")

    max_temp = max(temp_vals) if temp_vals else None
    if max_temp and max_temp > TEMPERATURE_MEDIUM:
        level = "exceeds OEM limit" if max_temp > TEMPERATURE_HIGH else "approaching limit"
        reasons.append(f"Temperature at {max_temp}°C ({level} of {TEMPERATURE_HIGH}°C)")

    for ri in risk_indicators[:2]:
        if any(k in ri.lower() for k in HIGH_COMPLIANCE_KEYWORDS):
            reasons.append(f"Compliance risk: {ri.title()}")

    if standards:
        reasons.append(f"Governed by: {', '.join(standards[:2])}")

    return reasons or ["Multiple risk indicators detected in maintenance records"]


def _get_recommended_actions(failures: list[str]) -> list[str]:
    """Get recommended actions for the dominant failure mode."""
    for f in failures:
        if f in ACTION_MAP:
            return ACTION_MAP[f]
    return DEFAULT_ACTIONS


def generate_fpin_alerts(graph_module=None) -> list[dict[str, Any]]:
    """
    Generate FPIN alerts from the knowledge graph.
    Only covers primary process equipment — pumps, heat exchangers,
    pressure vessels, compressors. Skips instruments (FT-xxx, PI-xxx etc.)
    Falls back to static alerts if graph is empty.
    """
    if graph_module is None:
        try:
            import graph as graph_module
        except ImportError:
            return _static_fallback()

    try:
        all_equipment = graph_module.get_all_equipment()
    except Exception as e:
        logger.warning(f"Graph unavailable, using static fallback: {e}")
        return _static_fallback()

    if not all_equipment:
        return _static_fallback()

    # ── Only include real process equipment, not instruments/tags ──────────
    ALLOWED_PREFIXES = ("P-", "HE-", "V-", "C-", "E-")
    ALLOWED_TAGS = {
        "P-101","P-102","P-103","P-104","P-105","P-106","P-107","P-108","P-109","P-110",
        "HE-201","HE-202","HE-203","HE-204","HE-205",
        "V-301","V-302","V-303","V-304","V-305",
        "C-401","C-402",
    }

    alerts = []
    alert_counter = 1

    for eq_summary in all_equipment:
        tag = eq_summary["tag"]

        # Skip instruments, PSVs, transmitters, misc tags
        if tag not in ALLOWED_TAGS:
            continue

        # Skip low-risk, no-failure equipment
        if eq_summary["risk_level"] == "LOW" and eq_summary["failure_count"] == 0:
            continue

        try:
            profile = graph_module.get_equipment_profile(tag)
        except Exception:
            continue

        if not profile:
            continue

        failures = profile.get("failures", [])
        op_vals = profile.get("operational_values", {})
        standards = profile.get("standards", [])
        docs = profile.get("documents", [])

        vib_nums = _parse_numeric_values(op_vals.get("vibration", []))
        temp_nums = _parse_numeric_values(op_vals.get("temperature", []))

        # Cap temperature — design temps from equipment register shouldn't
        # trigger bearing overtemp alerts (those are process temps, not bearing)
        temp_nums = [t for t in temp_nums if t <= 100]

        severity = _severity_from_rules(failures, vib_nums, temp_nums, [])

        if severity == "LOW":
            continue

        reasons = _build_reasons(failures, vib_nums, temp_nums, [], standards)
        actions = _get_recommended_actions(failures)

        evidence_count = len(failures) + len(vib_nums) + len(temp_nums)
        similarity = min(50 + evidence_count * 7, 95)

        if "Mechanical Seal Failure" in failures:
            headline = "Mechanical seal failure precursor pattern detected"
        elif "Fouling / Tube Failure" in failures:
            headline = "Heat exchanger fouling trajectory matches pre-failure pattern"
        elif "Bearing Failure" in failures:
            headline = "Bearing degradation indicators present"
        elif failures:
            headline = f"{failures[0]} indicators detected in operational data"
        else:
            headline = "Elevated risk indicators detected — inspection recommended"

        alert_id = f"fpin-{alert_counter:03d}"
        alert_counter += 1

        alerts.append({
            "id": alert_id,
            "asset_tag": tag,
            "asset_name": _get_asset_name(tag),
            "severity": severity,
            "headline": headline,
            "similarity_score": similarity,
            "matched_precursors": reasons[:4],
            "historical_match": _get_historical_match(tag, failures),
            "time_to_failure_estimate": _estimate_time(severity, failures),
            "recommended_actions": actions[:4],
            "generated_at": "2024-06-18T06:00:00Z",
            "documents": docs[:3],
            "failures": failures,
            "standards": standards,
        })

    alerts.sort(key=lambda a: (a["severity"] != "HIGH", -a["similarity_score"]))

    # If graph yielded nothing useful, fall back to static
    if not alerts:
        return _static_fallback()

    return alerts


# ── Helpers ────────────────────────────────────────────────────────────────────

_ASSET_NAMES = {
    "P-101": "Crude Feed Pump",
    "P-102": "Crude Feed Pump (Standby)",
    "P-103": "Overhead Product Pump",
    "P-104": "Reflux Pump",
    "P-105": "Atmospheric Residue Pump",
    "HE-201": "Overhead Condenser",
    "HE-203": "Crude Preheat Exchanger",
    "HE-204": "Compressor Inter-stage Cooler",
    "V-301": "Feed Surge Drum",
    "V-302": "Reflux Accumulator",
    "V-303": "Crude Flash Drum",
    "V-304": "Product Storage Buffer",
    "V-305": "Atmospheric Slops Drum",
    "C-401": "Overhead Gas Compressor",
    "C-402": "Overhead Gas Compressor (Standby)",
}

_HISTORICAL_MATCHES = {
    "P-101": (
        "Matches pattern preceding June 2019 P-101 mechanical seal failure "
        "(INC-2019-0612). In 2019, vibration rose from 2.2 to 7.5 mm/s over "
        "6 weeks before catastrophic failure — 18 hours unplanned downtime, "
        "Rs. 4.2 lakhs cost."
    ),
    "HE-203": (
        "Matches fouling pattern preceding August 2021 HE-201 tube bundle "
        "failure (INC-2021-008). HE-201 failed after dP reached 1.04 bar — "
        "current trajectory projects reaching this level within 6–8 weeks "
        "without intervention. HE-201 repair cost Rs. 49.8 lakhs."
    ),
    "V-302": (
        "PSV certification lapse historically precedes undetected pressure "
        "excursion. Factory Act Section 31 non-compliance risk."
    ),
    "V-304": (
        "Last UT survey 2021 — similar deferred inspection preceded corrosion "
        "failures at comparable facilities in 2022."
    ),
    "V-305": (
        "Corrosive slops service with no UT data since 2021 — highest wall "
        "loss risk in the pressure vessel inventory."
    ),
    "C-401": (
        "Matches inter-stage temperature rise pattern that preceded September "
        "2022 unplanned shutdown (INC-2022-009). 31 hours downtime, "
        "Rs. 28.4 lakhs production loss."
    ),
}


def _get_asset_name(tag: str) -> str:
    return _ASSET_NAMES.get(tag.upper(), f"{tag} Equipment")


def _get_historical_match(tag: str, failures: list[str]) -> str:
    if tag.upper() in _HISTORICAL_MATCHES:
        return _HISTORICAL_MATCHES[tag.upper()]
    if failures:
        return (
            f"Pattern of {failures[0].lower()} indicators matches known "
            "failure signatures in the AXIOM plant incident database."
        )
    return "Risk indicators match historical equipment degradation patterns."


def _estimate_time(severity: str, failures: list[str]) -> str:
    if severity == "HIGH":
        if "Mechanical Seal Failure" in failures:
            return "8–14 days based on 2019 progression rate"
        return "7–21 days without intervention"
    return "30–60 days without intervention"


def _static_fallback() -> list[dict]:
    """Return static alerts when graph is not yet populated."""
    from fpin import get_alerts
    return get_alerts()
