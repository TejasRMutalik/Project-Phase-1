"use client";

import React, { useState, useEffect } from "react";
import Header from "@/components/Header";
import { Save, Info, CheckCircle2, AlertCircle } from "lucide-react";

interface ConfigState {
  model: {
    yolo_weights: string;
    confidence_threshold: number;
    iou_threshold: number;
    classes: number[];
  };
  tracker: {
    max_age: number;
    n_init: number;
    nn_budget: number;
  };
  anpr: {
    ocr_engine: string;
    fast_ocr_model: string;
    ocr_language: string[];
    confidence_threshold: number;
    plate_weights: string;
  };
  ratg_oc: {
    enabled: boolean;
    weights: number[];
    tau_d: number;
    tau_z: number;
    tau_l: number;
    tau_c: number;
    stability_margin: number;
    k_max: number;
    cache_limit: number;
    hysteresis_delta: number;
    alpha: number;
    lambda_param: number;
    zone_distance: number;
  };
}

const defaultConfig: ConfigState = {
  model: {
    yolo_weights: "yolo11s.pt",
    confidence_threshold: 0.25,
    iou_threshold: 0.45,
    classes: [2, 3, 5, 7]
  },
  tracker: {
    max_age: 30,
    n_init: 2,
    nn_budget: 100
  },
  anpr: {
    ocr_engine: "fast_plate_ocr",
    fast_ocr_model: "cct-s-v1-global-model",
    ocr_language: ["en"],
    confidence_threshold: 0.4,
    plate_weights: "weights/license-plate-finetune-v1s.pt"
  },
  ratg_oc: {
    enabled: true,
    weights: [0.25, 0.20, 0.25, 0.15, 0.15],
    tau_d: 0.55,
    tau_z: 0.85,
    tau_l: 100.0,
    tau_c: 2.0,
    stability_margin: 0.5,
    k_max: 2,
    cache_limit: 10,
    hysteresis_delta: 0.03,
    alpha: 1.0,
    lambda_param: 0.5,
    zone_distance: 100.0
  }
};

function FieldLabel({
  fieldKey,
  label,
  tip,
  openKey,
  onToggle
}: {
  fieldKey: string;
  label: React.ReactNode;
  tip: string;
  openKey: string | null;
  onToggle: (k: string) => void;
}) {
  const isOpen = openKey === fieldKey;
  return (
    <div className="mb-1.5">
      <div className="flex items-center justify-between gap-1.5">
        <label className="block text-xs font-medium text-slate-700">{label}</label>
        <button
          type="button"
          onClick={() => onToggle(fieldKey)}
          title={tip}
          className={`inline-flex items-center rounded-full p-0.5 cursor-pointer transition-colors ${
            isOpen ? "text-blue-600 bg-blue-50" : "text-slate-400 hover:text-slate-700"
          }`}
          aria-label={`Info for ${fieldKey}`}
        >
          <Info className="w-3.5 h-3.5" />
        </button>
      </div>
      {isOpen && (
        <div className="mt-1.5 text-[11px] text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2.5 py-1.5 leading-relaxed">
          {tip}
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const [config, setConfig] = useState<ConfigState>(defaultConfig);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [openTip, setOpenTip] = useState<string | null>(null);

  const toggleTip = (key: string) => {
    setOpenTip((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/config");
        if (res.ok) {
          const data = await res.json();
          setConfig((prev) => ({
            ...prev,
            model: { ...prev.model, ...(data.model || {}) },
            tracker: { ...prev.tracker, ...(data.tracker || {}) },
            anpr: { ...prev.anpr, ...(data.anpr || {}) },
            ratg_oc: { ...prev.ratg_oc, ...(data.ratg_oc || {}) }
          }));
        }
      } catch (err) {
        console.warn("Could not load /api/config:", err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveStatus(null);

    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config)
      });

      if (res.ok) {
        setSaveStatus("SUCCESS");
        setTimeout(() => setSaveStatus(null), 4000);
      } else {
        setSaveStatus("ERROR");
      }
    } catch {
      setSaveStatus("ERROR");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      <Header
        title="System Settings"
        subtitle="Pipeline thresholds and runtime configuration"
      />

      <div className="flex-1 p-6 overflow-y-auto">
        <form onSubmit={handleSave} className="space-y-5 max-w-5xl">
          {/* RATG-OC Parameters */}
          <div className="surface-card rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  RATG-OC Scheduling &amp; Consensus
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any (i) button to inspect what each threshold controls.
                </p>
              </div>
              {loading && <span className="text-xs text-slate-400">Loading...</span>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <FieldLabel
                  fieldKey="enabled"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label="Gating Mode"
                  tip="Enabled skips redundant YOLO frames when risk is low. Disabled runs YOLO on every frame."
                />
                <select
                  value={config.ratg_oc.enabled ? "true" : "false"}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, enabled: e.target.value === "true" }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                >
                  <option value="true">Enabled (Adaptive)</option>
                  <option value="false">Disabled (Baseline)</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">Adaptive frame skipping</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="tau_d"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label={<>Risk Threshold (&tau;<sub>D</sub>)</>}
                  tip="Minimum 5-cue risk score (0-1) required to trigger YOLO detection."
                />
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  max="1.0"
                  value={config.ratg_oc.tau_d}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, tau_d: parseFloat(e.target.value) || 0.55 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Higher skips more frames</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="tau_z"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label={<>Boundary Override (&tau;<sub>Z</sub>)</>}
                  tip="Stop-line proximity threshold (0-1). Forces YOLO active when vehicles enter the boundary zone."
                />
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  max="1.0"
                  value={config.ratg_oc.tau_z}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, tau_z: parseFloat(e.target.value) || 0.85 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Stop-line safety override</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="k_max"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label={<>Max Skip Ceiling (K<sub>max</sub>)</>}
                  tip="Maximum consecutive PROPAGATE frames before forcing a fresh detector pass."
                />
                <input
                  type="number"
                  min="1"
                  max="16"
                  value={config.ratg_oc.k_max}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, k_max: parseInt(e.target.value) || 2 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Caps Kalman drift</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="tau_l"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label={<>Blur Gate (&tau;<sub>L</sub>)</>}
                  tip="Minimum Laplacian variance sharpness required before invoking OCR."
                />
                <input
                  type="number"
                  step="10"
                  min="10"
                  value={config.ratg_oc.tau_l}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, tau_l: parseFloat(e.target.value) || 100.0 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Skips blurry vehicle crops</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="tau_c"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label={<>Consensus Lock (&tau;<sub>C</sub>)</>}
                  tip="Cumulative vote weight required to lock a track's license plate permanently."
                />
                <input
                  type="number"
                  step="0.2"
                  min="0.5"
                  value={config.ratg_oc.tau_c}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, tau_c: parseFloat(e.target.value) || 2.0 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Lock weight threshold</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="stability_margin"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label="Stability Margin (m)"
                  tip="Lead required over the runner-up candidate cluster before locking."
                />
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={config.ratg_oc.stability_margin}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, stability_margin: parseFloat(e.target.value) || 0.5 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Prevents ambiguous locks</p>
              </div>

              <div>
                <FieldLabel
                  fieldKey="cache_limit"
                  openKey={openTip}
                  onToggle={toggleTip}
                  label="Cache Limit (B)"
                  tip="Maximum OCR vote entries stored per tracked vehicle."
                />
                <input
                  type="number"
                  min="2"
                  max="30"
                  value={config.ratg_oc.cache_limit}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      ratg_oc: { ...config.ratg_oc, cache_limit: parseInt(e.target.value) || 10 }
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">Per-track vote buffer</p>
              </div>
            </div>
          </div>

          {/* Model, OCR, Tracker Panels */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="surface-card rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-2.5 border-b border-slate-200 mb-4">
                Vehicle Detector
              </h3>
              <div className="space-y-3.5">
                <div>
                  <FieldLabel
                    fieldKey="yolo_weights"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="Model Checkpoint"
                    tip="Ultralytics YOLO weights file (e.g. yolo11s.pt or IDD best.pt)."
                  />
                  <input
                    type="text"
                    value={config.model.yolo_weights}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        model: { ...config.model, yolo_weights: e.target.value }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel
                      fieldKey="det_conf"
                      openKey={openTip}
                      onToggle={toggleTip}
                      label="Confidence"
                      tip="Minimum detection score to accept a vehicle box."
                    />
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      max="0.9"
                      value={config.model.confidence_threshold}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          model: { ...config.model, confidence_threshold: parseFloat(e.target.value) || 0.25 }
                        })
                      }
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <FieldLabel
                      fieldKey="det_iou"
                      openKey={openTip}
                      onToggle={toggleTip}
                      label="IoU"
                      tip="NMS overlap threshold for merging duplicate detections."
                    />
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      max="0.9"
                      value={config.model.iou_threshold}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          model: { ...config.model, iou_threshold: parseFloat(e.target.value) || 0.45 }
                        })
                      }
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-2.5 border-b border-slate-200 mb-4">
                ANPR &amp; OCR
              </h3>
              <div className="space-y-3.5">
                <div>
                  <FieldLabel
                    fieldKey="ocr_engine"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="OCR Engine"
                    tip="fast-plate-ocr uses ONNX inference on cropped plates; EasyOCR is retained for comparison."
                  />
                  <select
                    value={config.anpr.ocr_engine}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        anpr: { ...config.anpr, ocr_engine: e.target.value }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                  >
                    <option value="fast_plate_ocr">fast-plate-ocr (ONNX)</option>
                    <option value="easyocr">EasyOCR (Legacy)</option>
                  </select>
                </div>
                <div>
                  <FieldLabel
                    fieldKey="plate_weights"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="Plate Detector Weights"
                    tip="YOLOv11 license-plate detector (.pt) that crops tight plate boxes before OCR."
                  />
                  <input
                    type="text"
                    value={config.anpr.plate_weights}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        anpr: { ...config.anpr, plate_weights: e.target.value }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <FieldLabel
                    fieldKey="ocr_conf"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="OCR Confidence"
                    tip="Minimum probability required to accept a candidate string vote."
                  />
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    max="0.95"
                    value={config.anpr.confidence_threshold}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        anpr: { ...config.anpr, confidence_threshold: parseFloat(e.target.value) || 0.4 }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="surface-card rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 pb-2.5 border-b border-slate-200 mb-4">
                DeepSORT Tracker
              </h3>
              <div className="space-y-3.5">
                <div>
                  <FieldLabel
                    fieldKey="max_age"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="Max Age (Frames)"
                    tip="Frames DeepSORT keeps an unmatched track alive through brief occlusion."
                  />
                  <input
                    type="number"
                    min="5"
                    max="100"
                    value={config.tracker.max_age}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        tracker: { ...config.tracker, max_age: parseInt(e.target.value) || 30 }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <FieldLabel
                    fieldKey="n_init"
                    openKey={openTip}
                    onToggle={toggleTip}
                    label="Confirm Hits (N-Init)"
                    tip="Consecutive detections required to mark a new track confirmed."
                  />
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={config.tracker.n_init}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        tracker: { ...config.tracker, n_init: parseInt(e.target.value) || 2 }
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Save Bar */}
          <div className="surface-card rounded-xl p-4 flex items-center justify-between">
            <div className="text-xs">
              {saveStatus === "SUCCESS" && (
                <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  Saved to backend/configs/default.yaml
                </span>
              )}
              {saveStatus === "ERROR" && (
                <span className="flex items-center gap-1.5 text-rose-700 font-medium">
                  <AlertCircle className="w-4 h-4" />
                  Could not save configuration
                </span>
              )}
              {!saveStatus && (
                <span className="text-slate-500">
                  Changes merge in-place into backend/configs/default.yaml
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="py-2 px-5 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Changes"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
