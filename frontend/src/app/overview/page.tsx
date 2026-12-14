"use client";

import React from "react";
import Header from "@/components/Header";

export default function OverviewPage() {
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
      <Header
        title="Project Overview"
        subtitle="Architecture, training, RATG-OC algorithm, and benchmark summary"
      />

      <div className="flex-1 p-6 overflow-y-auto space-y-5 max-w-5xl">
        {/* 1. System Overview */}
        <section className="surface-card rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">1. Overview</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            CityWatch is a traffic surveillance and Automatic Number-Plate Recognition (ANPR) pipeline
            governed by <strong>RATG-OC (Risk-Adaptive Temporal Gating &amp; Track-Level OCR Consensus)</strong>.
            Standard video analytics pipelines run vehicle detection and OCR on every frame, wasting compute
            on near-duplicate frames and producing noisy OCR string variants under blur or glare.
            RATG-OC skips redundant detector passes during low-risk intervals and accumulates sharpness-weighted
            votes per tracked vehicle until a clean license plate locks permanently.
          </p>
        </section>

        {/* 2. Pipeline Flow */}
        <section className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">2. Processing Flow</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {[
              {
                step: "1. Risk Gate",
                title: "5-Cue Risk Score",
                desc: "Evaluates frame diff, Kalman covariance, stop-line distance, detector age, and unlocked-plate ratio."
              },
              {
                step: "2. Detect or Coast",
                title: "PRIMARY vs PROPAGATE",
                desc: "Runs YOLOv11s on high risk; skips YOLO and coasts boxes via Kalman predict() on low risk."
              },
              {
                step: "3. Plate Consensus",
                title: "Sharpness + Voting",
                desc: "Rejects blurry crops, crops tight plates with YOLOv11-LP, reads via fast-plate-ocr, and locks."
              },
              {
                step: "4. Storage & UI",
                title: "FastAPI + SQLite",
                desc: "Streams per-camera live metrics over WebSockets and saves batch comparisons + CSV exports."
              }
            ].map((item) => (
              <div key={item.step} className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1">
                <div className="text-[11px] font-medium text-slate-500">{item.step}</div>
                <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. RATG-OC Algorithm */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">3. RATG-OC Algorithm</h2>

            <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-600">
              <div className="font-semibold text-slate-900">A. Risk-Adaptive Temporal Gating (RATG)</div>
              <p className="leading-relaxed">
                Each frame combines 5 cues: 160&times;120 thumbnail motion <code>d_t</code>, mean Kalman covariance
                trace <code>u_t</code>, stop-line proximity <code>z_t</code>, detector age <code>a_t</code>, and
                unlocked-plate ratio <code>q_t</code>:
              </p>
              <div className="font-mono text-[11px] bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-900">
                r_t = clip(0.25·d_t + 0.20·u_t + 0.25·z_t + 0.15·a_t + 0.15·q_t, 0, 1)
              </div>
              <p className="leading-relaxed">
                Runs detection (<strong>PRIMARY</strong>) when <code>r_t &ge; 0.55</code>, <code>age &ge; 2</code>, or{" "}
                <code>z_t &ge; 0.85</code> (<code>0.03</code> hysteresis); otherwise switches to <strong>PROPAGATE</strong>{" "}
                and advances Kalman state via <code>predict()</code> while keeping tentative tracks alive.
              </p>
            </div>

            <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-600">
              <div className="font-semibold text-slate-900">B. Track-Level OCR Consensus (OC)</div>
              <p className="leading-relaxed">
                Skips crops below Laplacian variance <code>&tau;_L = 100.0</code>, clusters reads within edit distance 1,
                and scores each vote by confidence <code>c</code>, sharpness <code>h</code>, and Indian plate syntax{" "}
                <code>v</code>:
              </p>
              <div className="font-mono text-[11px] bg-white border border-slate-200 rounded px-2.5 py-1.5 text-slate-900">
                w_ij = c_ij^alpha · log(1 + h_ij) · [lambda + (1 - lambda) · v_ij]
              </div>
              <p className="leading-relaxed">
                Once the top cluster passes weight <code>2.0</code> with margin <code>0.5</code>, the plate string locks
                and OCR stops running on that track.
              </p>
            </div>
          </section>

          <section className="lg:col-span-5 surface-card rounded-xl p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Algorithm 1 · Frame Loop</h2>
            <pre className="flex-1 terminal-window rounded-md p-3.5 text-[11px] text-slate-800 overflow-x-auto leading-relaxed">
{`Input: Frame I_t, tracks T, caches C
1. Compute cues (d_t, u_t, z_t, a_t, q_t)
2. Compute risk r_t = sum(w_k * cue_k)
3. if r_t >= 0.55 or age >= 2 or z_t >= 0.85:
       B = Detector(I_t)          # PRIMARY
       T = DeepSORT.update(B, I_t)
       age = 0
   else:
       T = DeepSORT.predict()     # PROPAGATE
4. for each track i in T:
       if C[i] is locked:
           reuse locked_plate[i]
           continue
       if sharpness(crop_i) >= 100.0:
           plate = LP_Detector(crop_i)
           if plate is not None:
               text, conf = OCR(plate)
               C[i].add_vote(text, conf)
               lock if weight >= 2.0
5. return tracks, plates, mode, r_t`}
            </pre>
          </section>
        </div>

        {/* 4. Tools & Training */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 surface-card rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">4. Components &amp; Roles</h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="pb-2">Component</th>
                  <th className="pb-2">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 font-mono text-slate-900">YOLOv11s / IDD YOLOv8n</td>
                  <td className="py-2 text-slate-600">Detects vehicles with CLAHE contrast enhancement (`best.pt` includes autorickshaw).</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-slate-900">DeepSORT + MobileNetV2</td>
                  <td className="py-2 text-slate-600">Maintains persistent track IDs and predicts motion during skipped frames.</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-slate-900">YOLOv11-LP (v1s.pt)</td>
                  <td className="py-2 text-slate-600">Localizes tight license-plate boxes inside vehicle crops.</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-slate-900">fast-plate-ocr (ONNX)</td>
                  <td className="py-2 text-slate-600">Reads alphanumeric text from cropped plates (EasyOCR retained as fallback).</td>
                </tr>
                <tr>
                  <td className="py-2 font-mono text-slate-900">FastAPI + SQLite + Next.js</td>
                  <td className="py-2 text-slate-600">Streams 5 live cameras, runs dual-pass batch analysis, and exports CSV reports.</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="lg:col-span-5 surface-card rounded-xl p-5 space-y-2.5 text-xs text-slate-600">
            <h2 className="text-sm font-semibold text-slate-900">5. Training &amp; Calibration</h2>
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <div className="font-medium text-slate-900 mb-1">IDD Detector Training (best.pt)</div>
              <p className="leading-relaxed">
                Fine-tuned YOLOv8n for 20 epochs on the 15-class Indian Driving Dataset on a Kaggle T4 GPU
                (640&times;640, batch 16, AdamW, lr0 0.000526, AMP).
              </p>
            </div>
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <div className="font-medium text-slate-900 mb-1">Runtime Tuning</div>
              <p className="leading-relaxed">
                Configured YOLOv11s + YOLOv11-LP + fast-plate-ocr with 6-char minimum filtering, predict-only
                Kalman propagation, and k_max=2, tau_d=0.55, tau_z=0.85.
              </p>
            </div>
          </section>
        </div>

        {/* 5. Measured Results */}
        <section className="surface-card rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            6. Measured T4 GPU Benchmarks (Without vs. With RATG-OC)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="pb-2">Scenario &amp; Stack</th>
                  <th className="pb-2">Throughput</th>
                  <th className="pb-2">YOLO Skipped</th>
                  <th className="pb-2">OCR Skipped</th>
                  <th className="pb-2">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 font-medium text-slate-900">Sparse Highway (empty_road.mp4 · YOLOv11s)</td>
                  <td className="py-2 tabular-nums text-emerald-700 font-medium">6.3 → 9.7 FPS (+54%)</td>
                  <td className="py-2 tabular-nums text-slate-700">47.0%</td>
                  <td className="py-2 tabular-nums text-slate-700">38.1% (74.2% → 45.9%)</td>
                  <td className="py-2 text-slate-600">9 tracks · 89 plate-frames locked</td>
                </tr>
                <tr>
                  <td className="py-2 font-medium text-slate-900">Dense Urban (hd_traffic.mp4 · YOLOv11s)</td>
                  <td className="py-2 tabular-nums text-emerald-700 font-medium">3.0 → 4.8 FPS (+60%)</td>
                  <td className="py-2 tabular-nums text-slate-700">34.7%</td>
                  <td className="py-2 tabular-nums text-slate-700">50.3% (57.1% → 28.4%)</td>
                  <td className="py-2 text-slate-600">51 → 13 unique strings (1 per car)</td>
                </tr>
                <tr>
                  <td className="py-2 font-medium text-slate-900">Gridlock (indian_traffic_1080p.mp4 · YOLOv11s)</td>
                  <td className="py-2 tabular-nums text-emerald-700 font-medium">2.1 → 2.8 FPS (+33%)</td>
                  <td className="py-2 tabular-nums text-slate-700">22.8%</td>
                  <td className="py-2 tabular-nums text-slate-700">29.1% (85.7% → 60.8%)</td>
                  <td className="py-2 text-slate-600">187 → 81 unique strings (-57% typos)</td>
                </tr>
                <tr>
                  <td className="py-2 font-medium text-slate-700">Sparse Highway (empty_road.mp4 · IDD best.pt)</td>
                  <td className="py-2 tabular-nums text-emerald-700 font-medium">9.1 → 18.8 FPS (2.07×)</td>
                  <td className="py-2 tabular-nums text-slate-600">74.5%</td>
                  <td className="py-2 tabular-nums text-slate-600">100.0%</td>
                  <td className="py-2 text-slate-600">Mean latency 104.4 → 43.4 ms</td>
                </tr>
                <tr>
                  <td className="py-2 font-medium text-slate-700">Dense Urban (hd_traffic.mp4 · IDD best.pt)</td>
                  <td className="py-2 tabular-nums text-emerald-700 font-medium">3.0 → 3.9 FPS (+30%)</td>
                  <td className="py-2 tabular-nums text-slate-600">25.5%</td>
                  <td className="py-2 tabular-nums text-slate-600">52.6%</td>
                  <td className="py-2 text-slate-600">75/75 tracks kept · 327 locked</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
