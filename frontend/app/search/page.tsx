"use client";

import { useEffect, useRef, useState, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Hexagon, FileText, ChevronRight } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Source {
  doc_name: string;
  score: number;
  text: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  streaming?: boolean;
}

// ── Follow-up suggestion logic ────────────────────────────────────────────────

function getFollowUps(query: string): string[] {
  const q = query.toLowerCase();
  if (q.includes("p-101") || q.includes("p101") || q.includes("pump")) {
    return [
      "What does the OEM manual say about vibration limits?",
      "Show me the 2019 incident report for P-101",
      "What is the recommended corrective action for the seal issue?",
    ];
  }
  if (q.includes("compliance") || q.includes("oisd") || q.includes("vessel") || q.includes("v-30")) {
    return [
      "Which assets have the most critical compliance gaps?",
      "When is the next OISD inspection due for pressure vessels?",
      "What are the penalties for OISD non-compliance?",
    ];
  }
  if (q.includes("risk") || q.includes("safety") || q.includes("hazard")) {
    return [
      "Show current FPIN alerts",
      "What preventive actions are recommended for P-101?",
      "Check all HIGH criticality equipment status",
    ];
  }
  if (q.includes("he-203") || q.includes("heat exchanger") || q.includes("fouling")) {
    return [
      "What happened with HE-201 in 2021?",
      "What is the recommended cleaning interval for HE-203?",
      "How does fouling affect heat transfer efficiency?",
    ];
  }
  if (q.includes("compressor") || q.includes("c-401")) {
    return [
      "What were the precursor signs before the C-401 2022 incident?",
      "What is the standby status of C-402?",
      "What lessons were learned from the 2022 compressor shutdown?",
    ];
  }
  return [
    "What are the most critical risks in the plant right now?",
    "Show OISD compliance status for all equipment",
    "What maintenance is overdue?",
  ];
}

// ── Query mode tabs ────────────────────────────────────────────────────────────

const QUERY_MODES = ["General", "Maintenance", "Compliance"] as const;
type QueryMode = (typeof QUERY_MODES)[number];

// ── Main Component ─────────────────────────────────────────────────────────────

function SearchPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQ = searchParams.get("q") || "";

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState(initialQ);
  const [streaming, setStreaming] = useState(false);
  const [sessionId] = useState(() => uuidv4());
  const [selectedSource, setSelectedSource] = useState<Source | null>(null);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [queryMode, setQueryMode] = useState<QueryMode>("General");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasSentInitial = useRef(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(
    async (query: string) => {
      if (!query.trim() || streaming) return;

      const userMsg: Message = {
        id: uuidv4(),
        role: "user",
        content: query.trim(),
      };
      const assistantId = uuidv4();
      const assistantMsg: Message = {
        id: assistantId,
        role: "assistant",
        content: "",
        streaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setInput("");
      setStreaming(true);
      setFollowUps([]);
      setSelectedSource(null);

      try {
        const url = `/api/query/stream?q=${encodeURIComponent(query.trim())}&session_id=${sessionId}`;
        const response = await fetch(url);

        if (!response.body) throw new Error("No response body");

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullContent = "";
        let sources: Source[] = [];
        let done = false;

        while (!done) {
          const { done: streamDone, value } = await reader.read();
          if (streamDone) break;

          buffer += decoder.decode(value, { stream: true });

          // Process complete lines
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? ""; // keep incomplete last line

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;
            const data = trimmed.slice(6).trim();
            if (!data) continue;

            if (data === "[DONE]") {
              done = true;
              break;
            }

            if (data.startsWith("[SOURCES]")) {
              try {
                sources = JSON.parse(data.slice(9));
              } catch {}
              continue;
            }

            // Regular text chunk — unescape newlines
            const text = data.replace(/\\n/g, "\n");
            fullContent += text;
            // Update message live as text streams in
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: fullContent, streaming: true }
                  : m
              )
            );
          }
        }

        // Finalize — mark done, attach sources
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: fullContent || "No response received.", sources, streaming: false }
              : m
          )
        );
        setFollowUps(getFollowUps(query));

      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: `⚠️ Connection error. Ensure the AXIOM backend is running on port 8000.`,
                  streaming: false,
                }
              : m
          )
        );
      } finally {
        setStreaming(false);
      }
    },
    [streaming, sessionId]
  );

  // Auto-send initial query from URL param
  useEffect(() => {
    if (initialQ && !hasSentInitial.current && messages.length === 0) {
      hasSentInitial.current = true;
      sendMessage(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  // Auto-resize textarea
  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 120) + "px";
  };

  return (
    <div style={{ height: "100vh", display: "flex", overflow: "hidden" }}>
      {/* LEFT: Chat Panel */}
      <div className="w-[40%] flex flex-col border-r border-[#1E293B]" style={{ height: "100vh" }}>
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1E293B] bg-[#111827] flex items-center gap-3 flex-shrink-0">
          <Hexagon size={20} className="text-[#00D4FF]" strokeWidth={1.5} />
          <div>
            <h1 className="text-sm font-semibold text-slate-100">
              AXIOM Copilot
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className="w-1.5 h-1.5 bg-green-400 rounded-full pulse-dot" />
              <span className="text-xs text-green-400">Online</span>
            </div>
          </div>
          {/* Mode tabs */}
          <div className="ml-auto flex gap-1 bg-[#0A0E17] border border-[#1E293B] rounded-lg p-0.5">
            {QUERY_MODES.map((mode) => (
              <button
                key={mode}
                onClick={() => setQueryMode(mode)}
                className={`text-xs px-2.5 py-1 rounded transition-all ${
                  queryMode === mode
                    ? "bg-[#1C2436] text-[#00D4FF] border border-[#00D4FF]/30"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center px-6">
              <Hexagon size={40} className="text-[#00D4FF]/30 mb-4" strokeWidth={1} />
              <p className="text-slate-500 text-sm">
                Ask anything about AXIOM Petrochemical Haldia Unit 2.
              </p>
              <p className="text-slate-600 text-xs mt-1">
                Maintenance history, compliance status, equipment risks...
              </p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start gap-2"}`}
              >
                {msg.role === "assistant" && (
                  <div className="w-6 h-6 rounded-md bg-[#1C2436] border border-[#00D4FF]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-[#00D4FF] text-xs">⬡</span>
                  </div>
                )}
                <div
                  className={`max-w-[85%] ${
                    msg.role === "user"
                      ? "bg-[#1C2436] border border-[#1E293B] text-slate-200 rounded-xl rounded-tr-sm px-4 py-3 text-sm"
                      : "text-slate-200 text-sm"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <div>
                      <div className={`prose-axiom text-sm leading-relaxed ${msg.streaming ? "streaming-cursor" : ""}`}>
                        {msg.content ? (
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              // Headings
                              h2: ({ children }) => (
                                <h2 className="text-[#00D4FF] font-bold text-sm mt-4 mb-2 pb-1 border-b border-[#1E293B] first:mt-0">
                                  {children}
                                </h2>
                              ),
                              h3: ({ children }) => (
                                <h3 className="text-slate-200 font-semibold text-xs mt-3 mb-1.5 uppercase tracking-wide">
                                  {children}
                                </h3>
                              ),
                              // Paragraphs
                              p: ({ children }) => (
                                <p className="text-slate-300 text-sm mb-2 leading-relaxed">
                                  {children}
                                </p>
                              ),
                              // Bold
                              strong: ({ children }) => (
                                <strong className="text-slate-100 font-semibold">
                                  {children}
                                </strong>
                              ),
                              // Inline code (part numbers, standards)
                              code: ({ children }) => (
                                <code className="font-mono text-[#00D4FF] bg-[#00D4FF]/10 px-1.5 py-0.5 rounded text-xs">
                                  {children}
                                </code>
                              ),
                              // Bullet lists
                              ul: ({ children }) => (
                                <ul className="space-y-1 mb-2 pl-0">
                                  {children}
                                </ul>
                              ),
                              // Ordered lists
                              ol: ({ children }) => (
                                <ol className="space-y-1 mb-2 pl-0 list-none counter-reset-item">
                                  {children}
                                </ol>
                              ),
                              li: ({ children, ordered }: { children: React.ReactNode; ordered?: boolean }) => (
                                <li className="flex items-start gap-2 text-sm text-slate-300">
                                  <span className="text-[#00D4FF] flex-shrink-0 mt-0.5 font-bold">
                                    {"•"}
                                  </span>
                                  <span>{children}</span>
                                </li>
                              ),
                              // Blockquotes (historical references)
                              blockquote: ({ children }) => (
                                <blockquote className="border-l-2 border-amber-500/60 pl-3 py-1 bg-amber-500/5 rounded-r-lg text-xs text-slate-400 italic mb-2">
                                  {children}
                                </blockquote>
                              ),
                              // Horizontal rule
                              hr: () => (
                                <hr className="border-[#1E293B] my-3" />
                              ),
                            }}
                          >
                            {msg.content}
                          </ReactMarkdown>
                        ) : (
                          <span className="text-slate-500">Thinking...</span>
                        )}
                      </div>
                      {/* Sources */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-[#1E293B]">
                          <p className="text-xs text-slate-500 mb-1.5">Sources:</p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.sources.map((src, i) => (
                              <button
                                key={i}
                                onClick={() => setSelectedSource(src)}
                                className="flex items-center gap-1 text-xs bg-[#00D4FF]/10 hover:bg-[#00D4FF]/20 border border-[#00D4FF]/30 text-[#00D4FF] px-2 py-1 rounded transition-colors max-w-[200px] truncate"
                              >
                                <FileText size={10} />
                                <span className="truncate">{src.doc_name}</span>
                              </button>
                            ))}
                          </div>
                          {/* Confidence */}
                          <div className="flex items-center gap-1.5 mt-2">
                            <span className="text-xs text-slate-600">Confidence:</span>
                            <span className="text-xs text-green-400 font-medium">High</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p>{msg.content}</p>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Follow-up suggestions */}
          {followUps.length > 0 && !streaming && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-1.5 pl-8"
            >
              {followUps.map((fu, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(fu)}
                  className="flex items-center gap-2 text-xs text-slate-400 hover:text-[#00D4FF] bg-[#111827] hover:bg-[#00D4FF]/5 border border-[#1E293B] hover:border-[#00D4FF]/30 px-3 py-2 rounded-lg transition-all text-left"
                >
                  <ChevronRight size={11} />
                  {fu}
                </button>
              ))}
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-4 border-t border-[#1E293B] bg-[#111827] flex-shrink-0">
          <div className="flex items-end gap-2 bg-[#1C2436] border border-[#1E293B] rounded-xl px-3 py-2.5 focus-within:border-[#00D4FF]/40 transition-colors">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              placeholder="Ask about equipment, compliance, or maintenance..."
              rows={1}
              disabled={streaming}
              className="flex-1 bg-transparent resize-none text-sm text-slate-200 placeholder-slate-600 outline-none leading-relaxed disabled:opacity-50"
              style={{ maxHeight: "120px" }}
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={streaming || !input.trim()}
              className="flex-shrink-0 w-8 h-8 bg-[#00D4FF] hover:bg-[#0891B2] disabled:bg-[#1E293B] disabled:text-slate-600 text-[#0A0E17] rounded-lg flex items-center justify-center transition-colors"
            >
              {streaming ? (
                <div className="w-3.5 h-3.5 border-2 border-[#0A0E17]/30 border-t-[#0A0E17] rounded-full animate-spin" />
              ) : (
                <Send size={13} />
              )}
            </button>
          </div>
          <p className="text-xs text-slate-600 mt-1.5 text-center">
            Enter to send · Shift+Enter for newline
          </p>
        </div>
      </div>

      {/* RIGHT: Source Viewer */}
      <div className="flex-1 flex flex-col" style={{ height: "100vh" }}>
        {selectedSource ? (
          <motion.div
            key={selectedSource.doc_name}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="h-full flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[#1E293B] bg-[#111827] flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <FileText size={16} className="text-[#00D4FF]" />
                <h2 className="text-sm font-semibold text-slate-200">
                  {selectedSource.doc_name}
                </h2>
              </div>
              <button
                onClick={() => setSelectedSource(null)}
                className="text-slate-500 hover:text-slate-300 text-xs"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <p className="text-xs text-slate-500 mb-3">
                This excerpt from{" "}
                <span className="text-[#00D4FF]">{selectedSource.doc_name}</span>{" "}
                · Relevance score: {(selectedSource.score * 100).toFixed(0)}%
              </p>
              <div className="bg-[#00D4FF]/5 border border-[#00D4FF]/20 rounded-lg p-4">
                <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {selectedSource.text}
                </p>
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="h-full grid-bg flex flex-col items-center justify-center text-center p-8">
            <FileText size={40} className="text-slate-700 mb-4" strokeWidth={1} />
            <p className="text-slate-500 text-sm font-medium">
              Select a source citation to preview
            </p>
            <p className="text-slate-600 text-xs mt-1">
              Click any source chip below an AXIOM response to view the relevant excerpt
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={
      <div className="h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#00D4FF]/30 border-t-[#00D4FF] rounded-full animate-spin" />
      </div>
    }>
      <SearchPageInner />
    </Suspense>
  );
}
