"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  History,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  ThumbsUp,
  Zap,
  Info,
} from "lucide-react";
import StatusBadge from "@/components/StatusBadge";

interface FpinAlert {
  id: string;
  asset_tag: string;
  asset_name: string;
  severity: string;
  headline: string;
  similarity_score: number;
  matched_precursors: string[];
  historical_match: string;
  time_to_failure_estimate: string;
  recommended_actions: string[];
  generated_at: string;
}

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.12, duration: 0.4 },
  }),
};

function AlertCard({
  alert,
  index,
}: {
  alert: FpinAlert;
  index: number;
}) {
  const router = useRouter();
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackLoading, setAckLoading] = useState(false);

  const handleAcknowledge = async () => {
    setAckLoading(true);
    try {
      await fetch(`/api/fpin/alerts/${alert.id}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: "Acknowledged via AXIOM dashboard" }),
      });
      setAcknowledged(true);
    } catch {
      /* silent fail for demo */
    } finally {
      setAckLoading(false);
    }
  };

  const handleAskAxiom = () => {
    const q = `Tell me more about ${alert.asset_tag} — ${alert.headline}`;
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <motion.div
      id={alert.id}
      custom={index}
      variants={fadeUp}
      initial="hidden"
      animate="visible"
      className={`bg-[#1C2436] border rounded-xl overflow-hidden transition-all duration-500 ${
        acknowledged
          ? "border-[#1E293B] opacity-40 saturate-0"
          : alert.severity === "HIGH"
          ? "border-red-500/30"
          : "border-amber-500/30"
      }`}
    >
      {/* Top bar */}
      <div
        className={`px-5 py-3 flex items-center gap-3 flex-wrap ${
          alert.severity === "HIGH"
            ? "bg-red-500/8"
            : "bg-amber-500/8"
        }`}
      >
        <StatusBadge severity={alert.severity} />
        <span className="font-mono text-[#00D4FF] font-bold text-base">
          {alert.asset_tag}
        </span>
        <span className="text-slate-400 text-sm">·</span>
        <span className="text-slate-300 text-sm">{alert.asset_name}</span>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-[#0A0E17] border border-[#1E293B] px-2.5 py-1 rounded-lg">
            <Zap size={11} className="text-[#00D4FF]" />
            <span className="text-xs font-semibold text-[#00D4FF] tabular-nums">
              {alert.similarity_score}% pattern match
            </span>
          </div>
          <span className="text-xs text-slate-600">
            {new Date(alert.generated_at).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </span>
        </div>
      </div>

      <div className="p-5">
        {/* Headline */}
        <h3 className="text-lg font-bold text-slate-100 mb-5">
          {alert.headline}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Matched Precursors */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle size={14} className="text-green-400" />
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                Matched Precursors
              </h4>
            </div>
            <ul className="flex flex-col gap-2">
              {alert.matched_precursors.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                  <CheckCircle
                    size={13}
                    className="text-green-400 flex-shrink-0 mt-0.5"
                  />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right column: History + Timeline */}
          <div className="flex flex-col gap-4">
            {/* Historical Match */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <History size={14} className="text-amber-400" />
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                  Historical Match
                </h4>
              </div>
              <div className="bg-[#111827] border-l-2 border-amber-500/60 pl-3 py-2 pr-2 rounded-r-lg text-xs text-slate-300 leading-relaxed">
                {alert.historical_match}
              </div>
            </div>

            {/* Estimated Timeline */}
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Clock size={14} className="text-[#00D4FF]" />
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
                  Estimated Timeline
                </h4>
              </div>
              <p
                className={`text-sm font-semibold ${
                  alert.severity === "HIGH" ? "text-red-400" : "text-amber-400"
                }`}
              >
                {alert.time_to_failure_estimate}
              </p>
            </div>
          </div>
        </div>

        {/* Recommended Actions */}
        <div className="mt-5 pt-4 border-t border-[#1E293B]">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={13} className="text-[#00D4FF]" />
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
              Recommended Actions
            </h4>
          </div>
          <ol className="flex flex-col gap-1.5">
            {alert.recommended_actions.map((action, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-[#00D4FF]/15 border border-[#00D4FF]/30 text-[#00D4FF] text-xs font-bold flex items-center justify-center mt-0.5">
                  {i + 1}
                </span>
                <span>{action}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Action buttons */}
        <div className="mt-5 flex items-center gap-3">
          <button
            onClick={handleAcknowledge}
            disabled={acknowledged || ackLoading}
            className="flex items-center gap-2 text-sm bg-green-500/10 hover:bg-green-500/20 border border-green-500/30 text-green-400 px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ThumbsUp size={14} />
            {acknowledged ? "Acknowledged" : ackLoading ? "..." : "Acknowledge"}
          </button>
          <button
            onClick={handleAskAxiom}
            className="flex items-center gap-2 text-sm bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 border border-[#00D4FF]/30 text-[#00D4FF] px-4 py-2 rounded-lg transition-colors"
          >
            <MessageSquare size={14} />
            Ask AXIOM about this
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<FpinAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerOpen, setBannerOpen] = useState(true);

  useEffect(() => {
    fetch("/api/fpin/alerts")
      .then((r) => {
        if (!r.ok) throw new Error("Failed to fetch alerts");
        return r.json();
      })
      .then(setAlerts)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6"
      >
        <div className="flex items-center gap-3 mb-1">
          <AlertTriangle size={24} className="text-[#00D4FF]" />
          <h1 className="text-xl font-bold text-slate-100">
            Failure Precursor Intelligence Network
          </h1>
        </div>
        <p className="text-slate-400 text-sm pl-9">
          AI-detected failure precursor patterns — AXIOM Haldia Unit 2
        </p>
      </motion.div>

      {/* What is FPIN card */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="bg-[#1C2436] border border-[#00D4FF]/20 rounded-xl mb-6 overflow-hidden"
      >
        <button
          onClick={() => setBannerOpen((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-[#00D4FF]/5 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Info size={15} className="text-[#00D4FF]" />
            <span className="text-sm font-semibold text-[#00D4FF]">
              What is FPIN?
            </span>
          </div>
          {bannerOpen ? (
            <ChevronUp size={15} className="text-slate-500" />
          ) : (
            <ChevronDown size={15} className="text-slate-500" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {bannerOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-4 pt-1 border-t border-[#1E293B]">
                <p className="text-sm text-slate-300 leading-relaxed mb-3">
                  Unlike traditional alert systems, FPIN doesn&apos;t just monitor
                  thresholds. It identifies multi-dimensional patterns — combinations
                  of observations that historically preceded failures. Each pattern
                  match is compared against the plant&apos;s own incident history and
                  cross-referenced against industry failure databases.
                </p>
                {/* Stats row */}
                <div className="flex items-center gap-6 pt-3 border-t border-[#1E293B]">
                  {[
                    { label: "Active Alerts", value: loading ? "..." : String(alerts.length) },
                    { label: "Patterns Learned", value: "47" },
                    { label: "Avg Advance Warning", value: "12 days" },
                  ].map((stat, i) => (
                    <div key={i}>
                      <div className="text-lg font-bold text-[#00D4FF]">
                        {stat.value}
                      </div>
                      <div className="text-xs text-slate-500">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Alerts list */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
            <p className="text-slate-500 text-sm">Loading FPIN alerts...</p>
          </div>
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl p-6 text-center">
          <AlertTriangle size={24} className="mx-auto mb-2" />
          <p className="font-medium mb-1">Failed to load alerts</p>
          <p className="text-sm text-red-400/70">{error}</p>
          <p className="text-xs text-red-400/50 mt-2">
            Ensure the AXIOM backend is running on port 8000.
          </p>
        </div>
      ) : alerts.length === 0 ? (
        <div className="text-center py-20 text-slate-500">
          No active FPIN alerts.
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {alerts.map((alert, i) => (
            <AlertCard key={alert.id} alert={alert} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
