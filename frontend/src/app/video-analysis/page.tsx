"use client";

import React, { useState, useEffect, useRef } from "react";
import Header from "@/components/Header";
import {
  UploadCloud,
  RefreshCw,
  FileSpreadsheet,
  XCircle,
  Info,
  X
} from "lucide-react";

interface JobMetrics {
  frames?: number;
  throughput_fps?: number;
  mean_latency_ms?: number;
  p95_latency_ms?: number;
  peak_memory_gb?: number;
  detector_invocations_pct?: number;
  ocr_calls_pct?: number;
  total_vehicles_tracked?: number;
  unique_tracks?: number;
  plates_read?: number;
  unique_plates_read?: number;
  unique_plate_strings?: number;
  plates_locked?: number;
  unique_plates_locked?: number;
}

interface JobMetricsBundle {
  baseline?: JobMetrics | null;
  ratg_oc?: JobMetrics | null;
}

interface UploadJob {
  id: string;
  filename: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
  progress: number;
  thumbnail_url?: string;
  vehicles_detected: number;
  timestamp?: string;
  metrics?: (JobMetrics & JobMetricsBundle) | null;
}

interface JobResultItem {
  id: number;
  track_id: number;
  vehicle_class: string;
  confidence: number;
  plate_number: string;
  plate_confidence?: number;
  timestamp?: string;
}

const METRIC_ROWS: { label: string; key: keyof JobMetrics; suffix?: string; tip: string }[] = [
  { label: "Throughput (frame/s)", key: "throughput_fps", suffix: " FPS", tip: "Average frames processed per second across the video." },
  { label: "Mean latency (ms/frame)", key: "mean_latency_ms", suffix: " ms", tip: "Average end-to-end processing time per frame." },
  { label: "P95 latency (ms/frame)", key: "p95_latency_ms", suffix: " ms", tip: "95th percentile frame latency." },
  { label: "Peak memory (GB)", key: "peak_memory_gb", suffix: " GB", tip: "Maximum process RAM observed during analysis." },
  { label: "Detector invocations (% frames)", key: "detector_invocations_pct", suffix: "%", tip: "Share of frames where YOLOv11s ran (lower means more skipped frames)." },
  { label: "OCR calls (% track-frames)", key: "ocr_calls_pct", suffix: "%", tip: "Share of track-frames where OCR ran (lower means more OCR skipped after lock)." },
  { label: "Track-frames evaluated", key: "total_vehicles_tracked", tip: "Total vehicle-frame instances processed." },
  { label: "Unique tracks", key: "unique_tracks", tip: "Total distinct DeepSORT vehicle track IDs observed." },
  { label: "Plates read count", key: "plates_read", tip: "Total vehicle-frames that produced a valid plate output." },
  { label: "Unique tracks with plate", key: "unique_plates_read", tip: "Distinct vehicles that received at least one plate read." },
  { label: "Unique plate strings seen", key: "unique_plate_strings", tip: "Count of distinct physical plate strings resolved." },
  { label: "Plates locked count", key: "plates_locked", tip: "Vehicle-frames where plate consensus was locked and OCR stopped." },
  { label: "Unique plates locked", key: "unique_plates_locked", tip: "Distinct vehicle tracks whose plate locked via consensus." }
];

function formatDiff(key: keyof JobMetrics, base?: number, ratg?: number): { text: string; tone: string } {
  if (base === undefined || base === null || ratg === undefined || ratg === null) {
    return { text: "—", tone: "text-slate-400" };
  }
  const delta = ratg - base;
  if (key === "throughput_fps") {
    if (base <= 0) return { text: "—", tone: "text-slate-500" };
    const pct = Math.round(((ratg - base) / base) * 100);
    return {
      text: pct >= 0 ? `+${pct}% faster` : `${pct}% slower`,
      tone: pct >= 0 ? "text-emerald-700 font-medium" : "text-rose-700 font-medium"
    };
  }
  if (key === "mean_latency_ms" || key === "p95_latency_ms") {
    if (base <= 0) return { text: "—", tone: "text-slate-500" };
    const pct = Math.round(((ratg - base) / base) * 100);
    return {
      text: pct <= 0 ? `${Math.abs(pct)}% faster` : `+${pct}% slower`,
      tone: pct <= 0 ? "text-emerald-700 font-medium" : "text-rose-700 font-medium"
    };
  }
  if (key === "detector_invocations_pct" || key === "ocr_calls_pct") {
    if (base <= 0) return { text: "—", tone: "text-slate-500" };
    const saved = Math.round(((base - ratg) / base) * 100);
    return {
      text: saved >= 0 ? `${saved}% skipped` : `+${Math.abs(saved)}% more`,
      tone: saved >= 0 ? "text-slate-900 font-medium" : "text-slate-600"
    };
  }
  if (key === "unique_plate_strings") {
    return {
      text: delta < 0 ? `${Math.abs(delta)} fewer typos` : delta === 0 ? "Same" : `+${delta}`,
      tone: delta <= 0 ? "text-emerald-700 font-medium" : "text-slate-600"
    };
  }
  if (key === "plates_locked" || key === "unique_plates_locked") {
    return {
      text: delta > 0 ? `+${delta} locked` : `${delta}`,
      tone: delta > 0 ? "text-emerald-700 font-medium" : "text-slate-500"
    };
  }
  const rounded = Number.isInteger(delta) ? delta : Number(delta.toFixed(2));
  return {
    text: rounded > 0 ? `+${rounded}` : `${rounded}`,
    tone: "text-slate-600"
  };
}

function MetricsTable({ metrics }: { metrics?: (JobMetrics & JobMetricsBundle) | null }) {
  const [openTip, setOpenTip] = useState<string | null>(null);
  const base: JobMetrics | null = metrics?.baseline ?? null;
  const ratg: JobMetrics | null = metrics?.ratg_oc ?? (metrics && metrics.throughput_fps !== undefined ? metrics : null);

  const fpsBase = base?.throughput_fps;
  const fpsRatg = ratg?.throughput_fps;
  const detBase = base?.detector_invocations_pct;
  const detRatg = ratg?.detector_invocations_pct;
  const ocrBase = base?.ocr_calls_pct;
  const ocrRatg = ratg?.ocr_calls_pct;
  const strBase = base?.unique_plate_strings;
  const strRatg = ratg?.unique_plate_strings;
  const hasComparison = Boolean(base && ratg);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500 font-medium">
              <th className="pb-2">Metric</th>
              <th className="pb-2 text-right">Without RATG-OC</th>
              <th className="pb-2 text-right">With RATG-OC</th>
              <th className="pb-2 text-right">Difference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {METRIC_ROWS.map((row) => {
              const bVal = base?.[row.key];
              const rVal = ratg?.[row.key];
              const bStr = bVal !== undefined && bVal !== null ? `${bVal}${row.suffix || ""}` : "—";
              const rStr = rVal !== undefined && rVal !== null ? `${rVal}${row.suffix || ""}` : "—";
              const diff = formatDiff(row.key, bVal, rVal);
              const isOpen = openTip === row.key;

              return (
                <tr key={row.key} className="hover:bg-slate-50">
                  <td className="py-2 text-slate-700">
                    <div className="flex items-center gap-1.5">
                      <span>{row.label}</span>
                      <button
                        type="button"
                        onClick={() => setOpenTip(isOpen ? null : row.key)}
                        title={row.tip}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {isOpen && (
                      <div className="mt-1 text-[11px] text-slate-600 bg-slate-100 rounded px-2 py-1">
                        {row.tip}
                      </div>
                    )}
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums text-slate-600">{bStr}</td>
                  <td className="py-2 text-right font-mono tabular-nums font-semibold text-slate-900">{rStr}</td>
                  <td className={`py-2 text-right tabular-nums ${diff.tone}`}>{diff.text}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-700">
        <span className="font-semibold text-slate-900">Summary: </span>
        {hasComparison ? (
          <span>
            RATG-OC ran at <strong>{fpsRatg} FPS</strong> vs <strong>{fpsBase} FPS</strong> baseline (
            {fpsBase && fpsRatg ? `${Math.round(((fpsRatg - fpsBase) / fpsBase) * 100)}% faster` : "—"}), skipped{" "}
            <strong>
              {detBase && detRatg !== undefined ? `${Math.max(0, Math.round(((detBase - detRatg) / detBase) * 100))}%` : "0%"}
            </strong>{" "}
            of YOLO frames and{" "}
            <strong>
              {ocrBase && ocrRatg !== undefined ? `${Math.max(0, Math.round(((ocrBase - ocrRatg) / ocrBase) * 100))}%` : "0%"}
            </strong>{" "}
            of OCR calls, reducing noisy plate strings from <strong>{strBase ?? "—"}</strong> to{" "}
            <strong>{strRatg ?? "—"}</strong>.
          </span>
        ) : (
          <span>
            Upload a video to run both Baseline (Without RATG-OC) and Proposed (With RATG-OC) passes and populate this comparison.
          </span>
        )}
      </div>
    </div>
  );
}

export default function VideoAnalysisPage() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [cancelling, setCancelling] = useState<boolean>(false);
  const [currentJob, setCurrentJob] = useState<UploadJob | null>(null);
  const [allJobs, setAllJobs] = useState<UploadJob[]>([]);
  const [results, setResults] = useState<JobResultItem[]>([]);
  const [loadingResults, setLoadingResults] = useState<boolean>(false);
  const [filterType, setFilterType] = useState<"ALL" | "LOCKED_ONLY">("ALL");

  const [modalJob, setModalJob] = useState<UploadJob | null>(null);
  const [modalResults, setModalResults] = useState<JobResultItem[]>([]);
  const [loadingModal, setLoadingModal] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchJobResultsList = async (jobId: string): Promise<JobResultItem[]> => {
    const res = await fetch(`/api/jobs/${jobId}/results`);
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.results)) return data.results;
    if (Array.isArray(data.violations)) return data.violations;
    return [];
  };

  const fetchResults = async (jobId: string) => {
    setLoadingResults(true);
    try {
      const list = await fetchJobResultsList(jobId);
      setResults(list);
    } catch {
      setResults([]);
    } finally {
      setLoadingResults(false);
    }
  };

  const fetchJobs = async (autoSelectLatest = false) => {
    try {
      const res = await fetch("/api/jobs?limit=20");
      if (res.ok) {
        const data: UploadJob[] = (await res.json()) || [];
        setAllJobs(data);
        if (autoSelectLatest && !currentJob && data.length > 0) {
          const latest = data[0];
          setCurrentJob(latest);
          if (latest.status === "COMPLETED") {
            fetchResults(latest.id);
          }
        }
      }
    } catch (err) {
      console.error("Error fetching jobs:", err);
    }
  };

  useEffect(() => {
    fetchJobs(true);
  }, []);

  useEffect(() => {
    if (
      !currentJob ||
      !currentJob.id ||
      currentJob.status === "COMPLETED" ||
      currentJob.status === "FAILED" ||
      currentJob.status === "CANCELLED"
    ) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${currentJob.id}`);
        if (res.ok) {
          const updated = await res.json();
          const norm: UploadJob = {
            ...currentJob,
            ...updated,
            id: String(updated.job_id || updated.id || currentJob.id)
          };
          setCurrentJob(norm);
          if (norm.status === "COMPLETED") {
            fetchResults(norm.id);
            fetchJobs(false);
          } else if (norm.status === "CANCELLED" || norm.status === "FAILED") {
            fetchJobs(false);
          }
        }
      } catch (err) {
        console.error("Error polling job status:", err);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [currentJob]);

  const openJobModal = async (job: UploadJob) => {
    setModalJob(job);
    setModalResults([]);
    if (job.status === "COMPLETED") {
      setLoadingModal(true);
      try {
        const list = await fetchJobResultsList(job.id);
        setModalResults(list);
      } catch {
        setModalResults([]);
      } finally {
        setLoadingModal(false);
      }
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    setResults([]);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const envBackend = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/$/, "");
      const directUrl = `${envBackend || "http://127.0.0.1:8000"}/api/upload_video`;
      // Bypass Next.js 10MB rewrite limit when uploading directly to Colab/remote backend or large files
      const uploadTarget = envBackend || file.size > 8 * 1024 * 1024 ? directUrl : "/api/upload_video";
      const res = await fetch(uploadTarget, { method: "POST", body: formData });

      if (res.ok) {
        const data = await res.json();
        setCurrentJob({
          id: data.job_id,
          filename: data.filename,
          status: "PENDING",
          progress: 0,
          vehicles_detected: 0,
          metrics: null
        });
        setFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        fetchJobs(false);
      } else {
        alert("Upload failed. Ensure backend is running.");
      }
    } catch {
      alert("Failed to connect to backend server.");
    } finally {
      setUploading(false);
    }
  };

  const handleCancelJob = async () => {
    if (!currentJob) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/jobs/${currentJob.id}/cancel`, { method: "POST" });
      if (res.ok) {
        setCurrentJob({ ...currentJob, status: "CANCELLED" });
        fetchJobs(false);
      }
    } finally {
      setCancelling(false);
    }
  };

  const downloadCSV = (jobId?: string) => {
    const id = jobId || currentJob?.id;
    if (!id) return;
    window.open(`/api/jobs/${id}/report.csv`, "_blank");
  };

  const safeResults = Array.isArray(results) ? results : [];
  const lockedCount = safeResults.filter((r) => r.plate_number && r.plate_number !== "UNKNOWN").length;
  const filteredResults = safeResults.filter((r) => {
    if (filterType === "LOCKED_ONLY") return r.plate_number && r.plate_number !== "UNKNOWN";
    return true;
  });

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      <Header
        title="Video Analysis"
        subtitle="Dual-pass Baseline vs. RATG-OC evaluation and plate registry"
      />

      <div className="flex-1 p-6 overflow-y-auto space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Upload Card */}
          <div className="lg:col-span-5 surface-card rounded-xl p-5 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-1">Upload Video</h2>
              <p className="text-xs text-slate-500 mb-4">
                Runs both Without RATG-OC and With RATG-OC passes to measure speedup, skip rates, and locked plates.
              </p>

              <form onSubmit={handleUpload} className="space-y-3">
                <label className="border border-dashed border-slate-300 hover:border-slate-500 rounded-md p-6 flex flex-col items-center justify-center cursor-pointer transition-colors bg-slate-50">
                  <UploadCloud className="w-6 h-6 text-slate-400 mb-2" />
                  <span className="text-xs font-medium text-slate-700">
                    {file ? file.name : "Choose an MP4, AVI, or MOV file"}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>

                <button
                  type="submit"
                  disabled={!file || uploading}
                  className="w-full py-2 px-4 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <span>Run Analysis</span>
                  )}
                </button>
              </form>
            </div>
          </div>

          {/* Latest / Active Job Card */}
          <div className="lg:col-span-7 surface-card rounded-xl p-5 flex flex-col justify-between">
            {currentJob ? (
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4 flex-wrap gap-2">
                  <div>
                    <div className="text-xs text-slate-500">Latest Analysis</div>
                    <h3 className="text-sm font-semibold text-slate-900 truncate max-w-md">
                      {currentJob.filename}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                      {currentJob.status}
                    </span>

                    {(currentJob.status === "PENDING" || currentJob.status === "PROCESSING") && (
                      <button
                        onClick={handleCancelJob}
                        disabled={cancelling}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{cancelling ? "Cancelling..." : "Cancel"}</span>
                      </button>
                    )}

                    {currentJob.status === "COMPLETED" && (
                      <button
                        onClick={() => downloadCSV(currentJob.id)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </button>
                    )}
                  </div>
                </div>

                {(currentJob.status === "PROCESSING" || currentJob.status === "PENDING") && (
                  <div className="mb-4">
                    <div className="flex items-center justify-between text-xs text-slate-600 mb-1">
                      <span>Processing</span>
                      <span className="tabular-nums font-medium">{Math.floor(currentJob.progress)}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-slate-900 transition-all duration-300"
                        style={{ width: `${currentJob.progress}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Unique Vehicles</div>
                    <div className="text-xl font-semibold tabular-nums text-slate-900 mt-1">
                      {safeResults.length > 0 ? safeResults.length : currentJob.vehicles_detected}
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Plates Resolved</div>
                    <div className="text-xl font-semibold tabular-nums text-slate-900 mt-1">
                      {lockedCount}
                    </div>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-500">Resolution Rate</div>
                    <div className="text-xl font-semibold tabular-nums text-slate-900 mt-1">
                      {safeResults.length > 0 ? `${Math.round((lockedCount / safeResults.length) * 100)}%` : "0%"}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                No analysis jobs yet. Upload a video on the left to start.
              </div>
            )}
          </div>
        </div>

        {/* Two-Column Results */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 surface-card rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Performance Comparison
              </h3>
              <span
                className="inline-flex items-center gap-1 text-xs text-slate-500"
                title="Click any (i) button to view metric definitions."
              >
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>Without vs. With RATG-OC</span>
              </span>
            </div>

            <MetricsTable metrics={currentJob?.metrics} />
          </div>

          <div className="xl:col-span-6 surface-card rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-slate-200">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  Detailed Vehicle &amp; Plate Registry
                </h3>
                <span title="Consolidated per-track vehicle class and locked license plate records for CSV export.">
                  <Info className="w-3.5 h-3.5 text-slate-400" />
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setFilterType("ALL")}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    filterType === "ALL"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  All Records ({safeResults.length})
                </button>
                <button
                  onClick={() => setFilterType("LOCKED_ONLY")}
                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                    filterType === "LOCKED_ONLY"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Locked Plates ({lockedCount})
                </button>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="pb-2">Track ID</th>
                    <th className="pb-2">Vehicle</th>
                    <th className="pb-2">License Plate</th>
                    <th className="pb-2">Conf</th>
                    <th className="pb-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredResults.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-2 font-mono text-slate-700">#{item.track_id}</td>
                      <td className="py-2 text-slate-800">{item.vehicle_class}</td>
                      <td className="py-2 font-mono text-slate-900">
                        {item.plate_number && item.plate_number !== "UNKNOWN" ? (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                            {item.plate_number}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 tabular-nums text-slate-600">
                        {item.plate_confidence ? `${Math.round(item.plate_confidence * 100)}%` : "—"}
                      </td>
                      <td className="py-2 text-right">
                        {item.plate_number && item.plate_number !== "UNKNOWN" ? (
                          <span className="text-emerald-700 font-medium">Locked</span>
                        ) : (
                          <span className="text-slate-400">Unresolved</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredResults.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        {loadingResults ? "Loading records..." : "No records yet. Run a video to populate."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Batch Catalog */}
        <div className="surface-card rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Batch History</h3>
            <button
              onClick={() => fetchJobs(false)}
              className="text-xs text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {allJobs.map((job) => (
              <div
                key={job.id}
                onClick={() => openJobModal(job)}
                className="p-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-mono text-slate-400">{job.id.slice(0, 8)}</span>
                  <span className="text-[11px] font-medium text-slate-600">{job.status}</span>
                </div>
                <div className="text-xs font-medium text-slate-900 truncate mb-1.5">
                  {job.filename}
                </div>
                <div className="text-xs text-slate-500 flex items-center justify-between">
                  <span>{job.vehicles_detected} vehicles</span>
                  <span className="text-slate-700">Open →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modal */}
      {modalJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-slate-500">Job {modalJob.id.slice(0, 8)} · {modalJob.status}</div>
                <h3 className="text-sm font-semibold text-slate-900 truncate">{modalJob.filename}</h3>
              </div>
              <div className="flex items-center gap-2">
                {modalJob.status === "COMPLETED" && (
                  <button
                    onClick={() => downloadCSV(modalJob.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
                <button
                  onClick={() => setModalJob(null)}
                  className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 p-4 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-slate-900 mb-3">Performance Comparison</div>
                <MetricsTable metrics={modalJob.metrics} />
              </div>

              <div className="lg:col-span-6 overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 px-3">Track</th>
                      <th className="py-2 px-3">Vehicle</th>
                      <th className="py-2 px-3">Plate</th>
                      <th className="py-2 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {modalResults.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-slate-700">#{item.track_id}</td>
                        <td className="py-2 px-3 text-slate-800">{item.vehicle_class}</td>
                        <td className="py-2 px-3 font-mono text-slate-900">
                          {item.plate_number && item.plate_number !== "UNKNOWN" ? item.plate_number : "—"}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {item.plate_number && item.plate_number !== "UNKNOWN" ? (
                            <span className="text-emerald-700 font-medium">Locked</span>
                          ) : (
                            <span className="text-slate-400">Unresolved</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {modalResults.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          {loadingModal ? "Loading records..." : "No records saved for this job."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
