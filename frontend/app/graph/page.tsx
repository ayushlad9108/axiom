"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  GitBranch,
  Circle,
  FileText,
  Shield,
  AlertTriangle,
  Cpu,
  ChevronRight,
  RefreshCw,
  MessageSquare,
  X,
} from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import Link from "next/link";

// ── Types ──────────────────────────────────────────────────────────────────────

interface EquipmentSummary {
  tag: string;
  criticality: string;
  failure_count: number;
  document_count: number;
  standard_count: number;
  risk_level: string;
}

interface EquipmentProfile {
  equipment: string;
  criticality: string;
  failures: string[];
  documents: string[];
  standards: string[];
  operational_values: {
    vibration: string[];
    temperature: string[];
    pressure: string[];
  };
  relationship_count: number;
  risk_level: string;
}

interface GraphStats {
  total_nodes: number;
  total_relationships: number;
  equipment_count: number;
  failure_modes: number;
  documents: number;
  compliance_standards: number;
}

// ── Colour helpers ─────────────────────────────────────────────────────────────

const RISK_COLORS: Record<string, string> = {
  HIGH: "border-red-500/50 bg-red-500/5",
  MEDIUM: "border-amber-500/50 bg-amber-500/5",
  LOW: "border-green-500/30 bg-green-500/5",
};

// Maps Tailwind color class name → actual hex for inline styles
const COLOR_HEX: Record<string, string> = {
  "text-red-400":    "#F87171",
  "text-purple-400": "#C084FC",
  "text-green-400":  "#4ADE80",
  "text-amber-400":  "#FBBF24",
  "text-[#00D4FF]":  "#00D4FF",
  "text-violet-400": "#A78BFA",
};

const RISK_DOT: Record<string, string> = {
  HIGH: "bg-red-400",
  MEDIUM: "bg-amber-400",
  LOW: "bg-green-400",
};

// ── Equipment Card ─────────────────────────────────────────────────────────────

function EquipmentCard({
  eq,
  selected,
  onClick,
}: {
  eq: EquipmentSummary;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      layout
      onClick={onClick}
      className={`w-full text-left rounded-xl border p-4 transition-all duration-200 
        ${selected
          ? "border-[#00D4FF]/60 bg-[#00D4FF]/10"
          : `${RISK_COLORS[eq.risk_level] ?? RISK_COLORS.LOW} hover:border-[#00D4FF]/40`
        }`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono font-bold text-[#00D4FF] text-sm">
          {eq.tag}
        </span>
        <div className="flex items-center gap-1.5">
          <div
            className={`w-2 h-2 rounded-full ${RISK_DOT[eq.risk_level] ?? RISK_DOT.LOW}`}
          />
          <span className="text-xs text-slate-500">{eq.risk_level}</span>
        </div>
      </div>
      <div className="flex items-center gap-3 text-xs text-slate-500">
        <span className="flex items-center gap-1">
          <AlertTriangle size={10} className="text-red-400" />
          {eq.failure_count} failures
        </span>
        <span className="flex items-center gap-1">
          <FileText size={10} className="text-purple-400" />
          {eq.document_count} docs
        </span>
        <span className="flex items-center gap-1">
          <Shield size={10} className="text-green-400" />
          {eq.standard_count} standards
        </span>
      </div>
    </motion.button>
  );
}

// ── Relationship Row ──────────────────────────────────────────────────────────

function RelRow({
  label,
  icon,
  items,
  color,
}: {
  label: string;
  icon: React.ReactNode;
  items: string[];
  color: string;
}) {
  if (!items.length) return null;
  const hex = COLOR_HEX[color] ?? "#94A3B8";
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
          {label}
        </span>
        <span
          className="text-xs px-1.5 py-0.5 rounded tabular-nums"
          style={{
            color: hex,
            background: `${hex}18`,
            border: `1px solid ${hex}40`,
          }}
        >
          {items.length}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((item, i) => (
          <span
            key={i}
            className="text-xs px-2.5 py-1 rounded-lg"
            style={{
              color: hex,
              background: `${hex}12`,
              border: `1px solid ${hex}35`,
            }}
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Mini graph visual ─────────────────────────────────────────────────────────

function MiniGraph({ profile }: { profile: EquipmentProfile }) {
  const centerX = 200;
  const centerY = 140;
  const r = 95;

  type NodeDatum = {
    label: string;
    type: "Failure" | "Document" | "Standard";
    color: string;
    textColor: string;
  };

  const nodes: NodeDatum[] = [
    ...profile.failures.slice(0, 3).map((f) => ({
      label: f,
      type: "Failure" as const,
      color: "#EF4444",
      textColor: "#FCA5A5",
    })),
    ...profile.documents.slice(0, 3).map((d) => ({
      label: d.replace(".txt", "").replace(/_/g, " "),
      type: "Document" as const,
      color: "#A78BFA",
      textColor: "#C4B5FD",
    })),
    ...profile.standards.slice(0, 2).map((s) => ({
      label: s,
      type: "Standard" as const,
      color: "#34D399",
      textColor: "#6EE7B7",
    })),
  ];

  const angleStep = nodes.length > 0 ? (2 * Math.PI) / nodes.length : 0;

  return (
    <div className="w-full flex justify-center">
      <svg
        viewBox="0 0 400 280"
        className="w-full max-w-sm"
        style={{ maxHeight: 240 }}
      >
        {/* Lines from center to each node */}
        {nodes.map((node, i) => {
          const angle = i * angleStep - Math.PI / 2;
          const x = centerX + r * Math.cos(angle);
          const y = centerY + r * Math.sin(angle);
          return (
            <line
              key={i}
              x1={centerX}
              y1={centerY}
              x2={x}
              y2={y}
              stroke={node.color}
              strokeOpacity={0.35}
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          );
        })}

        {/* Center node — Equipment */}
        <circle cx={centerX} cy={centerY} r={28} fill="#00D4FF" fillOpacity={0.15} stroke="#00D4FF" strokeWidth={1.5} />
        <text
          x={centerX}
          y={centerY - 4}
          textAnchor="middle"
          fill="#00D4FF"
          fontSize={11}
          fontWeight="bold"
          fontFamily="monospace"
        >
          {profile.equipment}
        </text>
        <text x={centerX} y={centerY + 10} textAnchor="middle" fill="#94A3B8" fontSize={8}>
          {profile.criticality}
        </text>

        {/* Outer nodes */}
        {nodes.map((node, i) => {
          const angle = i * angleStep - Math.PI / 2;
          const x = centerX + r * Math.cos(angle);
          const y = centerY + r * Math.sin(angle);
          // Truncate long labels
          const label =
            node.label.length > 16
              ? node.label.slice(0, 14) + "…"
              : node.label;
          return (
            <g key={i}>
              <circle
                cx={x}
                cy={y}
                r={18}
                fill={node.color}
                fillOpacity={0.12}
                stroke={node.color}
                strokeWidth={1}
                strokeOpacity={0.5}
              />
              <text
                x={x}
                y={y + 3}
                textAnchor="middle"
                fill={node.textColor}
                fontSize={6.5}
                fontFamily="sans-serif"
              >
                {label}
              </text>
            </g>
          );
        })}

        {/* Legend */}
        {[
          { color: "#00D4FF", label: "Equipment" },
          { color: "#EF4444", label: "Failure" },
          { color: "#A78BFA", label: "Document" },
          { color: "#34D399", label: "Standard" },
        ].map((l, i) => (
          <g key={i} transform={`translate(12, ${240 + i * 10})`}>
            <circle cx={4} cy={-2} r={3} fill={l.color} fillOpacity={0.7} />
            <text x={10} y={2} fill="#64748B" fontSize={7}>
              {l.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function GraphPage() {
  const router = useRouter();
  const [equipment, setEquipment] = useState<EquipmentSummary[]>([]);
  const [stats, setStats] = useState<GraphStats | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [profile, setProfile] = useState<EquipmentProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "HIGH" | "MEDIUM" | "LOW">("ALL");

  useEffect(() => {
    Promise.all([
      fetch("/api/knowledge-graph/equipment").then((r) => r.json()),
      fetch("/api/knowledge-graph/stats").then((r) => r.json()),
    ])
      .then(([eq, s]) => {
        setEquipment(Array.isArray(eq) ? eq : []);
        setStats(s);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedTag) { setProfile(null); return; }
    setProfileLoading(true);
    fetch(`/api/knowledge-graph/${encodeURIComponent(selectedTag)}`)
      .then((r) => r.json())
      .then(setProfile)
      .catch(() => setProfile(null))
      .finally(() => setProfileLoading(false));
  }, [selectedTag]);

  const filtered = equipment.filter(
    (e) => filter === "ALL" || e.risk_level === filter
  );

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#1E293B] bg-[#111827] flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <GitBranch size={20} className="text-[#00D4FF]" />
          <div>
            <h1 className="text-sm font-bold text-slate-100">
              Industrial Knowledge Graph
            </h1>
            <p className="text-xs text-slate-500">
              Equipment relationships, failures, and compliance
            </p>
          </div>
        </div>

        {/* Stats pills */}
        {stats && (
          <div className="hidden md:flex items-center gap-3">
            {[
              { label: "Nodes", value: stats.total_nodes, color: "text-[#00D4FF]" },
              { label: "Relationships", value: stats.total_relationships, color: "text-purple-400" },
              { label: "Equipment", value: stats.equipment_count, color: "text-[#00D4FF]" },
              { label: "Failure Modes", value: stats.failure_modes, color: "text-red-400" },
              { label: "Standards", value: stats.compliance_standards, color: "text-green-400" },
            ].map((s, i) => (
              <div key={i} className="bg-[#1C2436] border border-[#1E293B] rounded-lg px-3 py-1.5 text-center">
                <div className={`text-sm font-bold tabular-nums ${s.color}`}>
                  {s.value}
                </div>
                <div className="text-xs text-slate-600">{s.label}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* LEFT: Equipment list */}
        <div className="w-64 flex-shrink-0 border-r border-[#1E293B] flex flex-col overflow-hidden bg-[#0A0E17]">
          {/* Filter bar */}
          <div className="p-3 border-b border-[#1E293B] flex gap-1 flex-wrap">
            {(["ALL", "HIGH", "MEDIUM", "LOW"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`text-xs px-2 py-1 rounded transition-all ${
                  filter === f
                    ? "bg-[#1C2436] text-[#00D4FF] border border-[#00D4FF]/30"
                    : "text-slate-600 hover:text-slate-400"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
            {loading ? (
              <div className="flex items-center justify-center py-10">
                <div className="w-6 h-6 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
              </div>
            ) : error ? (
              <div className="text-red-400 text-xs p-3 text-center">
                <p className="font-medium mb-1">Graph unavailable</p>
                <p className="text-red-400/60">Run ingestion to build graph</p>
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-slate-600 text-xs text-center py-6">
                No equipment found.
                <br />
                <span className="text-slate-700">Run ingest.py first.</span>
              </p>
            ) : (
              filtered.map((eq) => (
                <EquipmentCard
                  key={eq.tag}
                  eq={eq}
                  selected={selectedTag === eq.tag}
                  onClick={() =>
                    setSelectedTag(selectedTag === eq.tag ? null : eq.tag)
                  }
                />
              ))
            )}
          </div>
        </div>

        {/* RIGHT: Profile panel */}
        <div className="flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            {!selectedTag ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full grid-bg flex flex-col items-center justify-center text-center p-10"
              >
                <GitBranch size={48} className="text-slate-700 mb-4" strokeWidth={1} />
                <p className="text-slate-500 text-sm font-medium mb-1">
                  Select equipment to explore relationships
                </p>
                <p className="text-slate-600 text-xs mb-6">
                  {equipment.length > 0
                    ? `${equipment.length} equipment nodes in the knowledge graph`
                    : "Run python ingest.py to build the graph"}
                </p>

                {/* Stats grid for empty state */}
                {stats && stats.total_nodes > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-lg">
                    {[
                      { label: "Graph Nodes", value: stats.total_nodes, color: "text-[#00D4FF]" },
                      { label: "Relationships", value: stats.total_relationships, color: "text-purple-400" },
                      { label: "Equipment", value: stats.equipment_count, color: "text-[#00D4FF]" },
                      { label: "Failure Modes", value: stats.failure_modes, color: "text-red-400" },
                      { label: "Documents", value: stats.documents, color: "text-violet-400" },
                      { label: "Standards", value: stats.compliance_standards, color: "text-green-400" },
                    ].map((s, i) => (
                      <div
                        key={i}
                        className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-4 text-center"
                      >
                        <div className={`text-2xl font-bold tabular-nums ${s.color}`}>
                          {s.value}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">{s.label}</div>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            ) : profileLoading ? (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="h-full flex items-center justify-center"
              >
                <div className="w-8 h-8 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
              </motion.div>
            ) : profile ? (
              <motion.div
                key={profile.equipment}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className="p-6"
              >
                {/* Profile header */}
                <div className="flex items-start justify-between mb-6">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <span className="font-mono text-2xl font-bold text-[#00D4FF]">
                        {profile.equipment}
                      </span>
                      <StatusBadge severity={profile.risk_level} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {profile.relationship_count} relationships ·{" "}
                      {profile.criticality} criticality
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        router.push(
                          `/search?q=${encodeURIComponent(`Why is ${profile.equipment} at risk?`)}`
                        )
                      }
                      className="flex items-center gap-1.5 text-xs bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 border border-[#00D4FF]/30 text-[#00D4FF] px-3 py-1.5 rounded-lg transition-colors"
                    >
                      <MessageSquare size={12} />
                      Ask AXIOM
                    </button>
                    <button
                      onClick={() => setSelectedTag(null)}
                      className="text-slate-600 hover:text-slate-400"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Relationship cards */}
                  <div className="flex flex-col gap-4">
                    <RelRow
                      label="Failure Modes"
                      icon={<AlertTriangle size={13} className="text-red-400" />}
                      items={profile.failures}
                      color="text-red-400"
                    />
                    <RelRow
                      label="Referenced Documents"
                      icon={<FileText size={13} className="text-purple-400" />}
                      items={profile.documents.map((d) =>
                        d.replace(".txt", "").replace(/_/g, " ")
                      )}
                      color="text-purple-400"
                    />
                    <RelRow
                      label="Compliance Standards"
                      icon={<Shield size={13} className="text-green-400" />}
                      items={profile.standards}
                      color="text-green-400"
                    />

                    {/* Operational values */}
                    {(profile.operational_values.vibration.length > 0 ||
                      profile.operational_values.temperature.length > 0) && (
                      <div>
                        <div className="flex items-center gap-2 mb-2">
                          <Cpu size={13} className="text-amber-400" />
                          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                            Operational Values Observed
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {profile.operational_values.vibration
                            .slice(0, 3)
                            .map((v, i) => (
                              <div
                                key={`v${i}`}
                                className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2 text-center"
                              >
                                <div className="text-xs font-bold text-amber-400">
                                  {v}
                                </div>
                                <div className="text-xs text-slate-600">
                                  vibration
                                </div>
                              </div>
                            ))}
                          {profile.operational_values.temperature
                            .slice(0, 3)
                            .map((t, i) => (
                              <div
                                key={`t${i}`}
                                className="bg-orange-500/10 border border-orange-500/30 rounded-lg p-2 text-center"
                              >
                                <div className="text-xs font-bold text-orange-400">
                                  {t}
                                </div>
                                <div className="text-xs text-slate-600">
                                  temperature
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* SVG mini-graph */}
                  <div className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-4">
                    <p className="text-xs text-slate-500 text-center mb-2 uppercase tracking-wide">
                      Relationship Map
                    </p>
                    <MiniGraph profile={profile} />
                  </div>
                </div>

                {/* Quick queries */}
                <div className="mt-6 pt-5 border-t border-[#1E293B]">
                  <p className="text-xs text-slate-500 mb-3 uppercase tracking-wide">
                    Explore with AXIOM Copilot
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      `Why is ${profile.equipment} at risk?`,
                      `What failures are associated with ${profile.equipment}?`,
                      `Show compliance requirements for ${profile.equipment}`,
                    ].map((q, i) => (
                      <button
                        key={i}
                        onClick={() =>
                          router.push(
                            `/search?q=${encodeURIComponent(q)}`
                          )
                        }
                        className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#00D4FF] bg-[#111827] hover:bg-[#00D4FF]/5 border border-[#1E293B] hover:border-[#00D4FF]/30 px-3 py-2 rounded-lg transition-all"
                      >
                        <ChevronRight size={10} />
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            ) : (
              <div className="flex items-center justify-center h-full text-slate-500 text-sm">
                Equipment not found in graph.
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
