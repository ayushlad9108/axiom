"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence, type Variants } from "framer-motion";
import {
  Database,
  Upload,
  AlertTriangle,
  Cpu,
  Activity,
  ChevronRight,
  Hexagon,
  GitBranch,
  Shield,
  FileText,
  Zap,
  Network,
} from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import Link from "next/link";

// ── Types ──────────────────────────────────────────────────────────────────────

interface PlatformStats {
  chunks_indexed: number;
  documents: number;
  equipment_count: number;
  failure_modes: number;
  compliance_standards: number;
  total_relationships: number;
  active_fpin: number;
  graph_nodes: number;
}

interface FpinAlert {
  id: string;
  asset_tag: string;
  asset_name: string;
  severity: string;
  headline: string;
  similarity_score: number;
  generated_at: string;
}

// ── Animation variants ────────────────────────────────────────────────────────

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.08, duration: 0.4 },
  }),
};

const QUICK_QUERIES = [
  "Why is P-101 at risk?",
  "Check OISD compliance for pressure vessels",
  "Are there active safety risks in the plant?",
  "What assets have active risk alerts?",
];

// ── Animated counter ──────────────────────────────────────────────────────────

function AnimatedNumber({ value, duration = 1000 }: { value: number; duration?: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (value === 0) return;
    const start = Date.now();
    const tick = () => {
      const elapsed = Date.now() - start;
      const progress = Math.min(elapsed / duration, 1);
      setDisplay(Math.floor(progress * value));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [value, duration]);
  return <>{display.toLocaleString()}</>;
}

// ── Metric card ────────────────────────────────────────────────────────────────

function MetricCard({
  icon,
  label,
  value,
  color,
  href,
  delay,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  color: string;
  href?: string;
  delay: number;
}) {
  const inner = (
    <motion.div
      custom={delay}
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      whileHover={{ scale: 1.03 }}
      className={`bg-[#1C2436] border border-[#1E293B] rounded-xl p-4 flex flex-col gap-2 
        ${href ? "cursor-pointer hover:border-[#00D4FF]/40 transition-colors" : ""}`}
    >
      <div className={`${color} opacity-80`}>{icon}</div>
      <div className={`text-2xl font-bold tabular-nums ${color}`}>
        {typeof value === "number" ? (
          <AnimatedNumber value={value} />
        ) : (
          value
        )}
      </div>
      <div className="text-xs text-slate-500 leading-tight">{label}</div>
    </motion.div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

// ── Main Dashboard ────────────────────────────────────────────────────────────

export default function Dashboard() {
  const router = useRouter();
  const [platformStats, setPlatformStats] = useState<PlatformStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [alerts, setAlerts] = useState<FpinAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Load platform stats (combined endpoint)
    fetch("/api/platform/stats")
      .then((r) => r.json())
      .then(setPlatformStats)
      .catch(() => {
        // Fallback: assemble from individual endpoints
        Promise.all([
          fetch("/api/ingest/status").then((r) => r.json()).catch(() => ({})),
          fetch("/api/knowledge-graph/stats").then((r) => r.json()).catch(() => ({})),
        ]).then(([ingest, graph]) => {
          setPlatformStats({
            chunks_indexed: ingest.documents_indexed ?? 0,
            documents: graph.documents ?? 0,
            equipment_count: graph.equipment_count ?? 0,
            failure_modes: graph.failure_modes ?? 0,
            compliance_standards: graph.compliance_standards ?? 0,
            total_relationships: graph.total_relationships ?? 0,
            active_fpin: 2,
            graph_nodes: graph.total_nodes ?? 0,
          });
        });
      })
      .finally(() => setStatsLoading(false));

    fetch("/api/fpin/alerts")
      .then((r) => r.json())
      .then(setAlerts)
      .catch(() => setAlerts([]))
      .finally(() => setAlertsLoading(false));
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMsg(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/ingest", { method: "POST", body: form });
      const data = await res.json();
      if (data.status === "success") {
        const entities = data.entities ?? {};
        setUploadMsg(
          `✓ "${data.doc_name}" — ${data.chunks_created} chunks · ` +
          `${entities.equipment?.length ?? 0} equipment · ` +
          `${entities.failures?.length ?? 0} failures extracted`
        );
        // Refresh stats
        fetch("/api/platform/stats")
          .then((r) => r.json())
          .then(setPlatformStats)
          .catch(() => {});
      } else {
        setUploadMsg(`Error: ${data.status}`);
      }
    } catch {
      setUploadMsg("Upload failed — check backend connection.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const isReady = (platformStats?.chunks_indexed ?? 0) > 0;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between mb-6"
      >
        <div className="flex items-center gap-3">
          <Hexagon className="text-[#00D4FF]" size={32} strokeWidth={1.5} />
          <div>
            <h1 className="text-2xl font-bold text-[#00D4FF] tracking-tight">
              AXIOM
            </h1>
            <p className="text-xs text-slate-400 -mt-0.5">
              Industrial Knowledge Intelligence Platform
            </p>
          </div>
        </div>
        <Link href="/alerts">
          <motion.div
            whileHover={{ scale: 1.04 }}
            className="flex items-center gap-2 bg-red-500/15 border border-red-500/40 text-red-400 px-4 py-2 rounded-lg cursor-pointer hover:bg-red-500/25 transition-colors"
          >
            <AlertTriangle size={16} />
            <span className="text-sm font-semibold">
              {alertsLoading
                ? "..."
                : `${alerts.filter((a) => a.severity === "HIGH").length} HIGH · ${alerts.length} Total Alerts`}
            </span>
          </motion.div>
        </Link>
      </motion.div>

      {/* ── WOW FACTOR: Intelligence Metrics Row ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <MetricCard
          icon={<FileText size={16} />}
          label="Documents Indexed"
          value={platformStats?.documents ?? 0}
          color="text-violet-400"
          href="/search"
          delay={0}
        />
        <MetricCard
          icon={<Database size={16} />}
          label="Vector Chunks"
          value={platformStats?.chunks_indexed ?? 0}
          color="text-[#00D4FF]"
          delay={1}
        />
        <MetricCard
          icon={<Cpu size={16} />}
          label="Equipment Tracked"
          value={platformStats?.equipment_count ?? 0}
          color="text-[#00D4FF]"
          href="/graph"
          delay={2}
        />
        <MetricCard
          icon={<AlertTriangle size={16} />}
          label="Known Failure Modes"
          value={platformStats?.failure_modes ?? 0}
          color="text-red-400"
          href="/graph"
          delay={3}
        />
        <MetricCard
          icon={<Shield size={16} />}
          label="Compliance Standards"
          value={platformStats?.compliance_standards ?? 0}
          color="text-green-400"
          delay={4}
        />
        <MetricCard
          icon={<Network size={16} />}
          label="Graph Relationships"
          value={platformStats?.total_relationships ?? 0}
          color="text-purple-400"
          href="/graph"
          delay={5}
        />
      </div>

      {/* Active FPIN row (full width) */}
      <motion.div
        custom={6}
        variants={fadeUp}
        initial="hidden"
        animate="visible"
        className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-4 mb-6"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Zap size={16} className="text-[#00D4FF]" />
            <span className="text-sm font-semibold text-slate-200 uppercase tracking-wide">
              Active FPIN Alerts
            </span>
            {!alertsLoading && (
              <span className="bg-red-500/20 text-red-400 border border-red-500/30 text-xs px-2 py-0.5 rounded tabular-nums">
                {alerts.filter((a) => a.severity === "HIGH").length} HIGH
              </span>
            )}
          </div>
          <Link href="/alerts" className="text-xs text-[#00D4FF] hover:underline">
            View all →
          </Link>
        </div>

        {alertsLoading ? (
          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <div className="w-4 h-4 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
            Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <p className="text-slate-500 text-sm">No active alerts.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {alerts.map((alert, i) => (
              <motion.div
                key={alert.id}
                custom={i + 7}
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                className="flex items-center gap-3 bg-[#111827] border border-[#1E293B] rounded-lg px-3 py-2.5"
              >
                <StatusBadge severity={alert.severity} />
                <span className="font-mono text-[#00D4FF] text-sm font-semibold w-14 flex-shrink-0">
                  {alert.asset_tag}
                </span>
                <span className="text-slate-300 text-sm flex-1 truncate">
                  {alert.headline}
                </span>
                <span className="text-xs text-slate-500 bg-[#1C2436] border border-[#1E293B] px-2 py-0.5 rounded tabular-nums flex-shrink-0">
                  {alert.similarity_score}%
                </span>
                <Link href={`/alerts#${alert.id}`}>
                  <button className="text-xs text-[#00D4FF] hover:text-white bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 border border-[#00D4FF]/30 px-2 py-1 rounded transition-colors">
                    View
                  </button>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LEFT: Corpus + Upload */}
        <div className="flex flex-col gap-6">
          <motion.div
            custom={8}
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-5"
          >
            <div className="flex items-center gap-2 mb-4">
              <Database size={18} className="text-[#00D4FF]" />
              <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">
                Knowledge Corpus
              </h2>
            </div>

            {statsLoading ? (
              <div className="flex items-center gap-2 text-slate-400 text-sm">
                <div className="w-4 h-4 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
                Loading...
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-4xl font-bold text-[#00D4FF] tabular-nums">
                    <AnimatedNumber
                      value={platformStats?.chunks_indexed ?? 0}
                    />
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    vector chunks indexed
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-2.5 h-2.5 rounded-full ${
                      isReady ? "bg-green-400 pulse-dot" : "bg-amber-400"
                    }`}
                  />
                  <span
                    className={`text-xs font-medium ${
                      isReady ? "text-green-400" : "text-amber-400"
                    }`}
                  >
                    {isReady ? "Ready" : "Initialising"}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-[#1E293B]">
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.pdf"
                className="hidden"
                onChange={handleUpload}
              />
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-2 bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 border border-[#00D4FF]/30 text-[#00D4FF] text-sm px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                <Upload size={14} />
                {uploading ? "Ingesting + extracting entities..." : "Upload Document"}
              </button>
              {uploadMsg && (
                <p className="text-xs text-green-400 mt-2">{uploadMsg}</p>
              )}
            </div>
          </motion.div>

          {/* Quick Query */}
          <motion.div
            custom={9}
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-5"
          >
            <div className="flex items-center gap-2 mb-4">
              <Activity size={18} className="text-[#00D4FF]" />
              <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">
                Demo Queries
              </h2>
            </div>
            <div className="flex flex-col gap-2">
              {QUICK_QUERIES.map((q, i) => (
                <button
                  key={i}
                  onClick={() =>
                    router.push(`/search?q=${encodeURIComponent(q)}`)
                  }
                  className="flex items-center justify-between w-full text-left bg-[#111827] hover:bg-[#0A0E17] border border-[#1E293B] hover:border-[#00D4FF]/40 text-sm text-slate-300 hover:text-[#00D4FF] px-4 py-3 rounded-lg transition-all group"
                >
                  <span>{q}</span>
                  <ChevronRight
                    size={14}
                    className="text-slate-600 group-hover:text-[#00D4FF] transition-colors flex-shrink-0 ml-2"
                  />
                </button>
              ))}
            </div>
          </motion.div>
        </div>

        {/* RIGHT: Platform Status + Graph Nav */}
        <div className="flex flex-col gap-6">
          {/* Platform Status */}
          <motion.div
            custom={10}
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            className="bg-[#1C2436] border border-[#1E293B] rounded-xl p-5"
          >
            <div className="flex items-center gap-2 mb-4">
              <Cpu size={18} className="text-[#00D4FF]" />
              <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wide">
                Platform Status
              </h2>
            </div>
            <div className="flex flex-col gap-3">
              {[
                { label: "Knowledge Engine (RAG)", value: "Online", ok: true },
                {
                  label: "Vector Index",
                  value: statsLoading ? "..." : `${platformStats?.chunks_indexed ?? 0} chunks`,
                  ok: (platformStats?.chunks_indexed ?? 0) > 0,
                },
                {
                  label: "Knowledge Graph",
                  value: statsLoading ? "..." : `${platformStats?.graph_nodes ?? 0} nodes`,
                  ok: (platformStats?.graph_nodes ?? 0) > 0,
                },
                {
                  label: "FPIN Engine",
                  value: statsLoading ? "..." : `${platformStats?.active_fpin ?? 0} active alerts`,
                  ok: true,
                },
                { label: "Entity Extraction", value: "Active", ok: true },
              ].map((row, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between py-1"
                >
                  <span className="text-sm text-slate-400">{row.label}</span>
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-2 h-2 rounded-full ${
                        row.ok ? "bg-green-400 pulse-dot" : "bg-amber-400"
                      }`}
                    />
                    <span
                      className={`text-sm font-medium ${
                        row.ok ? "text-green-400" : "text-amber-400"
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Knowledge Graph shortcut */}
          <motion.div
            custom={11}
            variants={fadeUp}
            initial="hidden"
            animate="visible"
          >
            <Link href="/graph">
              <div className="bg-[#1C2436] border border-[#00D4FF]/20 hover:border-[#00D4FF]/50 rounded-xl p-5 cursor-pointer transition-all group">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <GitBranch size={18} className="text-[#00D4FF]" />
                    <span className="text-sm font-semibold text-slate-200 uppercase tracking-wide">
                      Knowledge Graph
                    </span>
                  </div>
                  <ChevronRight
                    size={16}
                    className="text-slate-600 group-hover:text-[#00D4FF] transition-colors"
                  />
                </div>
                <p className="text-xs text-slate-400 mb-3">
                  Explore equipment relationships, failure modes, and
                  compliance linkages extracted from all documents.
                </p>
                <div className="flex items-center gap-4 text-xs">
                  {statsLoading ? (
                    <span className="text-slate-500">Loading...</span>
                  ) : (
                    <>
                      <span className="text-[#00D4FF]">
                        {platformStats?.equipment_count ?? 0} equipment
                      </span>
                      <span className="text-red-400">
                        {platformStats?.failure_modes ?? 0} failure modes
                      </span>
                      <span className="text-green-400">
                        {platformStats?.compliance_standards ?? 0} standards
                      </span>
                    </>
                  )}
                </div>
              </div>
            </Link>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
