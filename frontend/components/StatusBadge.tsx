import React from "react";

type Severity = "HIGH" | "MEDIUM" | "LOW" | "OK" | string;

interface StatusBadgeProps {
  severity: Severity;
  label?: string;
  className?: string;
}

const severityStyles: Record<string, string> = {
  HIGH: "bg-red-500/20 text-red-400 border border-red-500/40",
  MEDIUM: "bg-amber-500/20 text-amber-400 border border-amber-500/40",
  LOW: "bg-green-500/20 text-green-400 border border-green-500/40",
  OK: "bg-green-500/20 text-green-400 border border-green-500/40",
};

export default function StatusBadge({
  severity,
  label,
  className = "",
}: StatusBadgeProps) {
  const style = severityStyles[severity.toUpperCase()] ?? severityStyles.LOW;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide ${style} ${className}`}
    >
      {label ?? severity}
    </span>
  );
}
