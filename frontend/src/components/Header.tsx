"use client";

import React from "react";

interface HeaderProps {
  title: string;
  subtitle?: string;
}

export default function Header({ title, subtitle }: HeaderProps) {
  return (
    <header className="h-14 border-b border-slate-200 bg-white px-6 flex items-center justify-between flex-shrink-0">
      <div className="min-w-0 flex items-baseline gap-3">
        <h1 className="text-sm font-semibold text-slate-900 truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-slate-500 truncate hidden sm:block">
            {subtitle}
          </p>
        )}
      </div>
    </header>
  );
}
