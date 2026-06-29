"""
AXIOM FPIN (Failure Precursor Intelligence Network)
Static alert data module for demo — hardcoded realistic alerts.
"""

FPIN_ALERTS = [
    {
        "id": "fpin-001",
        "asset_tag": "P-101",
        "asset_name": "Crude Feed Pump",
        "severity": "HIGH",
        "headline": "Mechanical seal failure precursor pattern detected",
        "similarity_score": 84,
        "matched_precursors": [
            "Vibration increased from 2.1 to 3.8 mm/s over 6 weeks",
            "Bearing temperature elevated at 78–82°C (OEM limit: 80°C)",
            "Oil consumption up 15% vs baseline",
            "Minor mechanical seal weep observed April 2024, worsening May 2024",
        ],
        "historical_match": "Matches pattern preceding June 2019 P-101 mechanical seal failure (INC-2019-0612). In 2019, vibration rose from 2.2 to 7.5 mm/s over 6 weeks before catastrophic failure — 18 hours unplanned downtime, Rs. 4.2 lakhs cost.",
        "time_to_failure_estimate": "8–14 days based on 2019 progression rate",
        "recommended_actions": [
            "Schedule emergency mechanical seal inspection within 48 hours",
            "Reduce pump load to 85% pending inspection",
            "Pre-order mechanical seal kit (KSB Part #3263.1) — 3–5 day lead time",
            "Confirm standby pump P-102 on hot standby (verified operational)",
        ],
        "generated_at": "2024-06-18T06:00:00Z",
    },
    {
        "id": "fpin-002",
        "asset_tag": "HE-203",
        "asset_name": "Crude Preheat Exchanger",
        "severity": "MEDIUM",
        "headline": "Heat exchanger fouling trajectory matches pre-failure pattern",
        "similarity_score": 71,
        "matched_precursors": [
            "Differential pressure doubled from 0.4 to 0.8 bar (baseline to current)",
            "Heat transfer coefficient reduced 12% from post-clean baseline",
            "Shell-side outlet temperature 8°C below design (127°C vs 135°C expected)",
        ],
        "historical_match": "Matches fouling pattern preceding August 2021 HE-201 tube bundle failure (INC-2021-008). HE-201 failed after dP reached 1.04 bar — current HE-203 trajectory projects reaching this level within 6–8 weeks without intervention. HE-201 repair cost Rs. 49.8 lakhs.",
        "time_to_failure_estimate": "30–45 days without intervention",
        "recommended_actions": [
            "Schedule chemical cleaning during next planned shutdown",
            "Increase differential pressure monitoring to daily readings",
            "Review cleaning history — last mechanical cleaning Q2-2022 (24 months ago)",
            "Pre-book cleaning contractor and chemical treatment package",
        ],
        "generated_at": "2024-06-17T14:30:00Z",
    },
]


def get_alerts() -> list[dict]:
    """Return all FPIN alerts."""
    return FPIN_ALERTS


def get_alert(alert_id: str) -> dict | None:
    """Return a single alert by ID, or None if not found."""
    return next((a for a in FPIN_ALERTS if a["id"] == alert_id), None)
