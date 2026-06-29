"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Search, AlertTriangle, GitBranch } from "lucide-react";

const navItems = [
  { href: "/", icon: Home, label: "Dashboard" },
  { href: "/search", icon: Search, label: "AI Copilot" },
  { href: "/alerts", icon: AlertTriangle, label: "FPIN Alerts" },
  { href: "/graph", icon: GitBranch, label: "Knowledge Graph" },
];

export default function NavBar() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed left-0 top-0 h-screen w-16 bg-[#111827] border-r border-[#1E293B] flex flex-col items-center py-4 z-50"
      style={{ overflow: "visible" }}
    >
      {/* Logo */}
      <div className="mb-8 flex items-center justify-center w-10 h-10 rounded-lg bg-[#1C2436] border border-[#00D4FF]/30">
        <span className="text-[#00D4FF] text-xl font-bold">⬡</span>
      </div>

      {/* Nav Items */}
      <div className="flex flex-col items-center gap-2 flex-1">
        {navItems.map(({ href, icon: Icon, label }) => {
          const isActive =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              title={label}
              className={`
                relative w-10 h-10 rounded-lg flex items-center justify-center
                transition-all duration-200 group overflow-visible
                ${
                  isActive
                    ? "bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/30"
                    : "text-slate-500 hover:text-slate-300 hover:bg-[#1C2436]"
                }
              `}
            >
              <Icon size={18} />
              {/* Tooltip */}
              <span className="absolute left-14 bg-[#1C2436] text-slate-200 text-xs px-2 py-1 rounded border border-[#1E293B] whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                {label}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Plant name */}
      <div className="mt-auto">
        <div
          style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
          className="text-[10px] text-slate-600 tracking-wider uppercase rotate-180"
        >
          Haldia Unit 2
        </div>
      </div>
    </nav>
  );
}
