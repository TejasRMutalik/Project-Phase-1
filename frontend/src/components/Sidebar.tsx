"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Video,
  FileSearch,
  Settings,
  BookOpen,
  Camera
} from "lucide-react";

export default function Sidebar() {
  const pathname = usePathname();
  const [backendStatus, setBackendStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    async function checkStatus() {
      try {
        const res = await fetch("/api/status");
        setBackendStatus(res.ok ? "online" : "offline");
      } catch {
        setBackendStatus("offline");
      }
    }
    checkStatus();
    const interval = setInterval(checkStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  const navItems = [
    { name: "Live Dashboard", href: "/", icon: Video },
    { name: "Video Analysis", href: "/video-analysis", icon: FileSearch },
    { name: "System Settings", href: "/settings", icon: Settings },
    { name: "Project Overview", href: "/overview", icon: BookOpen }
  ];

  return (
    <aside className="w-56 flex-shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between select-none">
      <div>
        <div className="h-14 border-b border-slate-200 flex items-center px-4 gap-2.5">
          <div className="w-7 h-7 rounded-md bg-slate-900 flex items-center justify-center">
            <Camera className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight">
            <div className="font-semibold text-sm text-slate-900">CityWatch</div>
            <div className="text-[11px] text-slate-500">RATG-OC</div>
          </div>
        </div>

        <nav className="p-2.5 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-700 font-medium"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? "text-blue-600" : "text-slate-400"}`} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              backendStatus === "online"
                ? "bg-emerald-600"
                : backendStatus === "checking"
                ? "bg-slate-400"
                : "bg-rose-600"
            }`}
          />
          <span className="text-xs text-slate-600">
            {backendStatus === "online"
              ? "API Connected"
              : backendStatus === "checking"
              ? "Connecting..."
              : "API Offline"}
          </span>
        </div>
        <span className="text-[11px] text-slate-400 font-mono">8000</span>
      </div>
    </aside>
  );
}
