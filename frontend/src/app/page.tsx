"use client";

import React, { useEffect, useState, useRef } from "react";
import Header from "@/components/Header";
import { Info, UploadCloud } from "lucide-react";

interface Vehicle {
  track_id: string | number;
  vehicle_class: string;
  confidence: number;
  plate_number?: string;
  plate_confidence?: number;
  plate_locked?: boolean;
  ocr_invoked?: boolean;
}

interface TrackRowItem {
  track_id: string;
  plate_number: string;
  vehicle_class: string;
  confidence: number;
  plate_locked: boolean;
  time: string;
}

interface LogEntry {
  id: string;
  time: string;
  source: "YOLOv11s" | "OCR" | "RATG-OC" | "System";
  message: string;
}

interface UploadJob {
  id: string;
  filename: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
  progress: number;
  thumbnail_url?: string;
  vehicles_detected: number;
}

interface CameraState {
  uniqueTrackIds: Set<string>;
  uniquePlates: Set<string>;
  activeTracks: number;
  fps: number;
  ratgMode: "PRIMARY" | "PROPAGATE";
  riskScore: number;
  framesProcessed: number;
  detTriggeredCount: number;
  ocrCallsCount: number;
  trackFramesCount: number;
  logs: LogEntry[];
  tableRows: TrackRowItem[];
}

const CAMERAS = [
  { id: "CAM-01", name: "K.R. Puram", video: "/api/cameras/CAM-01/video" },
  { id: "CAM-02", name: "Silk Board", video: "/api/cameras/CAM-02/video" },
  { id: "CAM-03", name: "Majestic", video: "/api/cameras/CAM-03/video" },
  { id: "CAM-04", name: "MG Road", video: "/api/cameras/CAM-04/video" },
  { id: "CAM-05", name: "Hebbal", video: "/api/cameras/CAM-05/video" }
];

function createEmptyCameraState(camId: string): CameraState {
  return {
    uniqueTrackIds: new Set<string>(),
    uniquePlates: new Set<string>(),
    activeTracks: 0,
    fps: 0.0,
    ratgMode: "PRIMARY",
    riskScore: 0.0,
    framesProcessed: 0,
    detTriggeredCount: 0,
    ocrCallsCount: 0,
    trackFramesCount: 0,
    logs: [
      {
        id: `${camId}-init`,
        time: new Date().toLocaleTimeString(),
        source: "System",
        message: `Stream ready for ${camId}.`
      }
    ],
    tableRows: []
  };
}

export default function DashboardPage() {
  const [activeCamIndex, setActiveCamIndex] = useState<number>(0);
  const [camStates, setCamStates] = useState<Record<string, CameraState>>(() => {
    const init: Record<string, CameraState> = {};
    CAMERAS.forEach((c) => {
      init[c.id] = createEmptyCameraState(c.id);
    });
    return init;
  });
  const [recentUploads, setRecentUploads] = useState<UploadJob[]>([]);

  const logEndRef = useRef<HTMLDivElement>(null);
  const loopCountersRef = useRef<Record<string, number>>({});

  const activeCam = CAMERAS[activeCamIndex];
  const currentCamState = camStates[activeCam.id] || createEmptyCameraState(activeCam.id);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentCamState.logs.length, activeCam.id]);

  const fetchRecentUploads = async () => {
    try {
      const res = await fetch("/api/jobs?limit=4");
      if (res.ok) {
        const data = await res.json();
        setRecentUploads(
          (data || []).map((j: any, idx: number) => ({
            ...j,
            id: String(j.id || j.job_id || `job-${idx}`)
          }))
        );
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchRecentUploads();
    const interval = setInterval(fetchRecentUploads, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const camId = activeCam.id;
    let ws: WebSocket | null = null;
    let reconnectTimer: NodeJS.Timeout;
    let disposed = false;
    let lastFrameIdx = 0;

    function connect() {
      if (disposed) return;
      try {
        const envBackend = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/$/, "");
        let wsUrl: string;
        if (envBackend) {
          wsUrl = `${envBackend.replace(/^http/, "ws")}/ws/live?camera_id=${camId}`;
        } else {
          const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
          wsUrl = `${protocol}//${window.location.hostname}:8000/ws/live?camera_id=${camId}`;
        }
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          setCamStates((prev) => {
            const st = prev[camId] || createEmptyCameraState(camId);
            return {
              ...prev,
              [camId]: {
                ...st,
                logs: [
                  ...st.logs.slice(-29),
                  {
                    id: `${Date.now()}-open`,
                    time: new Date().toLocaleTimeString(),
                    source: "System",
                    message: `Connected to ${camId}.`
                  }
                ]
              }
            };
          });
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            const vehicles: Vehicle[] = data.vehicles || [];
            const frameIdx: number = Number(data.frame_idx || 0);

            if (frameIdx > 0 && lastFrameIdx > 0 && frameIdx < lastFrameIdx) {
              loopCountersRef.current[camId] = (loopCountersRef.current[camId] || 0) + 1;
            }
            if (frameIdx > 0) lastFrameIdx = frameIdx;
            const loopNo = loopCountersRef.current[camId] || 0;

            setCamStates((prev) => {
              const st = prev[camId] || createEmptyCameraState(camId);
              const nextUniqueTracks = new Set(st.uniqueTrackIds);
              const nextUniquePlates = new Set(st.uniquePlates);
              const nowTime = new Date().toLocaleTimeString();

              let frameOcrCalls = 0;
              const updatedRowsMap = new Map<string, TrackRowItem>();
              st.tableRows.forEach((r) => updatedRowsMap.set(r.track_id, r));

              const newLogs: LogEntry[] = [];

              vehicles.forEach((v) => {
                const scopedTid = `L${loopNo}-#${v.track_id}`;
                nextUniqueTracks.add(scopedTid);
                if (v.ocr_invoked) frameOcrCalls++;

                const plate = v.plate_number && v.plate_number !== "UNKNOWN" ? v.plate_number : "UNKNOWN";
                if (plate !== "UNKNOWN") {
                  nextUniquePlates.add(plate);
                }

                updatedRowsMap.set(scopedTid, {
                  track_id: String(v.track_id),
                  plate_number: plate,
                  vehicle_class: v.vehicle_class,
                  confidence: Math.round((v.confidence || 0) * 100),
                  plate_locked: Boolean(v.plate_locked),
                  time: nowTime
                });

                if (v.ocr_invoked && plate !== "UNKNOWN") {
                  newLogs.push({
                    id: `${Date.now()}-${scopedTid}-ocr`,
                    time: nowTime,
                    source: "OCR",
                    message: `Track #${v.track_id} (${v.vehicle_class}) -> ${plate} (${v.plate_locked ? "locked" : "voting"})`
                  });
                }
              });

              if (data.ratg_mode === "PROPAGATE") {
                newLogs.push({
                  id: `${Date.now()}-prop-${frameIdx}`,
                  time: nowTime,
                  source: "RATG-OC",
                  message: `Frame ${frameIdx}: Propagate mode (detector skipped, ${vehicles.length} Kalman tracks)`
                });
              } else if (vehicles.length > 0 && frameIdx % 5 === 1) {
                newLogs.push({
                  id: `${Date.now()}-prim-${frameIdx}`,
                  time: nowTime,
                  source: "YOLOv11s",
                  message: `Frame ${frameIdx}: Primary mode (${vehicles.length} tracks, r=${Number(data.risk_score || 0).toFixed(2)})`
                });
              }

              const mergedRows = Array.from(updatedRowsMap.values()).slice(-25).reverse();

              return {
                ...prev,
                [camId]: {
                  uniqueTrackIds: nextUniqueTracks,
                  uniquePlates: nextUniquePlates,
                  activeTracks: vehicles.length,
                  fps: typeof data.fps === "number" ? data.fps : st.fps,
                  ratgMode: data.ratg_mode || st.ratgMode,
                  riskScore: typeof data.risk_score === "number" ? data.risk_score : st.riskScore,
                  framesProcessed: st.framesProcessed + 1,
                  detTriggeredCount: st.detTriggeredCount + (data.detector_triggered ? 1 : 0),
                  ocrCallsCount: st.ocrCallsCount + frameOcrCalls,
                  trackFramesCount: st.trackFramesCount + vehicles.length,
                  logs: newLogs.length > 0 ? [...st.logs.slice(-26), ...newLogs.slice(-4)] : st.logs,
                  tableRows: mergedRows
                }
              };
            });
          } catch (err) {
            console.error("WebSocket parse error:", err);
          }
        };

        ws.onclose = () => {
          if (!disposed) reconnectTimer = setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        if (!disposed) reconnectTimer = setTimeout(connect, 4000);
      }
    }

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [activeCam.id]);

  const yoloSkippedPct =
    currentCamState.framesProcessed > 0
      ? Math.max(0, Math.round((1 - currentCamState.detTriggeredCount / currentCamState.framesProcessed) * 100))
      : 0;
  const ocrSkippedPct =
    currentCamState.trackFramesCount > 0
      ? Math.max(0, Math.round((1 - currentCamState.ocrCallsCount / currentCamState.trackFramesCount) * 100))
      : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      <Header
        title="Live Dashboard"
        subtitle="Real-time multi-camera vehicle tracking and plate consensus"
      />

      <div className="flex-1 p-6 overflow-y-auto space-y-5">
        {/* Compact Product Summary */}
        <div className="surface-card rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <span>
            <strong className="text-slate-900">CityWatch (RATG-OC):</strong> Adaptive traffic surveillance that skips low-risk YOLO frames via Kalman tracking and locks clean license plates via multi-frame OCR consensus.
          </span>
        </div>

        {/* 4 Clean KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Unique Vehicles</span>
              <span title="Distinct track IDs observed on this camera.">
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 mt-1.5">
              {currentCamState.uniqueTrackIds.size.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1">{activeCam.id} · {activeCam.name}</div>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active Tracks</span>
              <span title="Vehicles currently tracked in the latest frame.">
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>
            <div className="text-2xl font-semibold tabular-nums text-blue-700 mt-1.5">
              {currentCamState.activeTracks}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {currentCamState.ratgMode === "PROPAGATE" ? "Kalman propagation" : "Detector synced"}
            </div>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Plates Resolved</span>
              <span title="Unique license plate strings resolved on this feed.">
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>
            <div className="text-2xl font-semibold tabular-nums text-emerald-700 mt-1.5">
              {currentCamState.uniquePlates.size.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 mt-1">Consensus locked</div>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Compute Saved</span>
              <span title="OCR calls and detector passes skipped by RATG-OC.">
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </div>
            <div className="text-2xl font-semibold tabular-nums text-slate-900 mt-1.5">
              {ocrSkippedPct}% OCR
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {yoloSkippedPct}% YOLO skipped · {currentCamState.framesProcessed} frames
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Video Feed, Camera Tabs & Recent Uploads */}
          <div className="xl:col-span-7 space-y-4">
            <div className="surface-card rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  {activeCam.id} — {activeCam.name}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {currentCamState.fps.toFixed(1)} FPS · r={currentCamState.riskScore.toFixed(2)}
                </div>
              </div>

              <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
                <video
                  key={activeCam.id}
                  src={activeCam.video}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-slate-900/80 text-white text-xs font-mono">
                  {currentCamState.ratgMode} · {currentCamState.fps.toFixed(1)} FPS
                </div>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {CAMERAS.map((cam, idx) => {
                  const st = camStates[cam.id];
                  const selected = activeCamIndex === idx;
                  return (
                    <button
                      key={cam.id}
                      onClick={() => setActiveCamIndex(idx)}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? "bg-slate-900 border-slate-900 text-white"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span>{cam.id}</span>
                        <span className={`tabular-nums text-[11px] ${selected ? "text-slate-300" : "text-slate-400"}`}>
                          {st ? st.uniqueTrackIds.size : 0}
                        </span>
                      </div>
                      <div className={`text-[11px] truncate mt-0.5 ${selected ? "text-slate-300" : "text-slate-500"}`}>
                        {cam.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recent Uploads */}
            <div className="surface-card rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <UploadCloud className="w-4 h-4 text-blue-600" />
                  <span>Recent Batch Uploads</span>
                </div>
                <span className="text-xs text-slate-500">{recentUploads.length} recent</span>
              </div>

              {recentUploads.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg bg-slate-50">
                  No uploaded jobs yet. Upload a video in Video Analysis.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {recentUploads.map((job) => (
                    <div
                      key={job.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex gap-3 items-center"
                    >
                      <div className="w-14 h-10 rounded-md bg-slate-200 flex-shrink-0 overflow-hidden border border-slate-200">
                        {job.thumbnail_url ? (
                          <img src={job.thumbnail_url} alt={job.filename} className="w-full h-full object-cover" />
                        ) : null}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">{job.filename}</div>
                        <div className="text-[11px] text-slate-500 flex items-center justify-between mt-0.5">
                          <span>{job.vehicles_detected} vehicles</span>
                          <span className="font-medium text-slate-700">
                            {job.status === "PROCESSING" ? `${Math.floor(job.progress)}%` : job.status}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Event Log & Tracked Vehicles */}
          <div className="xl:col-span-5 space-y-4 flex flex-col">
            <div className="surface-card rounded-xl p-4 flex-1 flex flex-col min-h-[240px]">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Event Log ({activeCam.id})</h2>
                <button
                  onClick={() =>
                    setCamStates((prev) => ({
                      ...prev,
                      [activeCam.id]: { ...currentCamState, logs: [] }
                    }))
                  }
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="flex-1 terminal-window rounded-md p-3 text-xs overflow-y-auto space-y-1.5 max-h-[200px]">
                {currentCamState.logs.map((log) => (
                  <div key={log.id} className="leading-relaxed flex items-start gap-2">
                    <span className="text-[11px] text-slate-400 flex-shrink-0">{log.time}</span>
                    <span className="text-[11px] font-medium text-slate-600 flex-shrink-0">
                      [{log.source}]
                    </span>
                    <span className="text-slate-800 break-words">{log.message}</span>
                  </div>
                ))}
                <div ref={logEndRef} />
              </div>
            </div>

            <div className="surface-card rounded-xl p-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Tracked Vehicles ({activeCam.id})</h2>
                <span className="text-xs text-slate-500">{currentCamState.tableRows.length} recent</span>
              </div>

              <div className="flex-1 overflow-x-auto max-h-[260px]">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="pb-2">Track</th>
                      <th className="pb-2">Vehicle</th>
                      <th className="pb-2">Plate</th>
                      <th className="pb-2 text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentCamState.tableRows.slice(0, 12).map((row) => (
                      <tr key={`${row.track_id}-${row.time}`} className="hover:bg-slate-50">
                        <td className="py-2 font-mono text-slate-700">#{row.track_id}</td>
                        <td className="py-2 text-slate-800">{row.vehicle_class}</td>
                        <td className="py-2 font-mono text-slate-900">
                          {row.plate_number !== "UNKNOWN" ? (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                              {row.plate_number}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {row.plate_locked ? (
                            <span className="text-xs font-medium text-emerald-700">Locked</span>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {row.plate_number !== "UNKNOWN" ? "Voting" : "Scanning"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {currentCamState.tableRows.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400">
                          Waiting for vehicle tracks on {activeCam.id}...
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
