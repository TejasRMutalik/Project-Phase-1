import type { Metadata } from "next";
import "./globals.css";
import Sidebar from "@/components/Sidebar";

export const metadata: Metadata = {
  title: "CityWatch | RATG-OC AI Traffic Surveillance",
  description: "Risk-Adaptive Temporal Gating and Track-Level OCR Consensus for Real-Time Traffic Analytics",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full bg-white">
      <body className="font-sans h-full flex overflow-hidden antialiased text-slate-900 bg-white">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {children}
        </div>
      </body>
    </html>
  );
}
