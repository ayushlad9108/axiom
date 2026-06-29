import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import NavBar from "@/components/NavBar";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AXIOM — Industrial Knowledge Intelligence",
  description: "AI-powered industrial knowledge platform for AXIOM Petrochemical Haldia Unit 2",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${inter.className} bg-[#0A0E17] text-slate-100`}
        style={{ margin: 0 }}
      >
        <div className="flex" style={{ minHeight: "100vh" }}>
          <NavBar />
          <main style={{ marginLeft: "64px", flex: 1, minHeight: "100vh" }}>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
