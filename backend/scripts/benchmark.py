"""
Benchmark comparing Baseline Pipeline vs RATG-OC (Proposed) matching Table I of the research paper:
  - Throughput (frame/s)
  - Mean latency (ms/frame)
  - P95 latency (ms/frame)
  - Peak memory (GB)
  - Detector invocations (% frames)
  - OCR calls (% track-frames)
  - Plates resolved / locked
"""
import sys
import os
import json
import time
import argparse
import psutil
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from src.pipeline.pipeline import SurveillancePipeline


def run_benchmark(
    sample_video: str,
    config_path: str,
    enable_ratg: bool,
    max_frames: int = None,
    disable_consensus: bool = False,
) -> dict:
    pipeline = SurveillancePipeline(config_path)
    pipeline.ratg_enabled = enable_ratg
    if disable_consensus:
        pipeline.consensus_cache.tau_c = 1e9

    cap = cv2.VideoCapture(sample_video)
    if not cap.isOpened():
        raise FileNotFoundError(f"Cannot open video source: {sample_video}")

    frame_count = 0
    detector_invocations = 0
    ocr_calls = 0
    track_frames_total = 0
    plates_read = 0
    plates_locked = 0
    unique_track_ids = set()
    unique_read_plates = {}
    unique_plate_strings = set()
    unique_locked_plates = {}

    latencies = []
    process = psutil.Process(os.getpid())
    peak_memory_mb = 0

    start_wall = time.time()

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        frame_count += 1
        if max_frames and frame_count > max_frames:
            break

        t0 = time.time()
        result = pipeline.process_frame(frame, frame_idx=frame_count, camera_id="BENCHMARK", db=None)
        t_frame = time.time() - t0
        latencies.append(t_frame)

        if result.get("detector_triggered", True):
            detector_invocations += 1

        vehicles = result.get("vehicles", [])
        track_frames_total += len(vehicles)
        for v in vehicles:
            tid = str(v.get("track_id"))
            unique_track_ids.add(tid)
            if v.get("ocr_invoked", False):
                ocr_calls += 1
            if v.get("plate_number", "UNKNOWN") != "UNKNOWN":
                plates_read += 1
                unique_read_plates[tid] = v.get("plate_number")
                unique_plate_strings.add(v.get("plate_number"))
            if v.get("plate_locked", False):
                plates_locked += 1
                unique_locked_plates[tid] = v.get("plate_number")

        mem = process.memory_info().rss / (1024 * 1024)
        if mem > peak_memory_mb:
            peak_memory_mb = mem

    wall_time = time.time() - start_wall
    cap.release()

    fps = frame_count / wall_time if wall_time > 0 else 0
    mean_lat_ms = (np.mean(latencies) * 1000.0) if latencies else 0.0
    p95_lat_ms = (np.percentile(latencies, 95) * 1000.0) if latencies else 0.0
    peak_mem_gb = peak_memory_mb / 1024.0

    det_invoc_pct = (detector_invocations / max(1, frame_count)) * 100.0
    ocr_calls_pct = (ocr_calls / max(1, track_frames_total)) * 100.0 if track_frames_total else 0.0

    return {
        "frames": frame_count,
        "wall_time": wall_time,
        "throughput_fps": fps,
        "mean_latency_ms": mean_lat_ms,
        "p95_latency_ms": p95_lat_ms,
        "peak_memory_gb": peak_mem_gb,
        "detector_invocations_pct": det_invoc_pct,
        "ocr_calls_pct": ocr_calls_pct,
        "total_vehicles_tracked": track_frames_total,
        "unique_tracks": len(unique_track_ids),
        "plates_read": plates_read,
        "unique_plates_read": len(unique_read_plates),
        "unique_plate_strings": len(unique_plate_strings),
        "plates_locked": plates_locked,
        "unique_plates_locked": len(unique_locked_plates),
    }


def main():
    parser = argparse.ArgumentParser(description="RATG-OC Table I Benchmark Runner")
    parser.add_argument("--frames", type=int, default=None, help="Limit number of frames to benchmark (default: all)")
    parser.add_argument(
        "--mode",
        choices=["both", "ratg", "baseline", "ablations"],
        default="both",
        help="Execution mode",
    )
    parser.add_argument("--video", type=str, default=None, help="Path to video file")
    parser.add_argument("--out", type=str, default=None, help="Optional JSON output path")
    args = parser.parse_args()

    config_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "configs", "default.yaml")
    assets_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
    hd_video = os.path.join(assets_dir, "hd_traffic.mp4")
    default_video = hd_video if os.path.exists(hd_video) else os.path.join(assets_dir, "sample_traffic.mp4")
    sample_video = args.video or default_video

    print("================================================================================")
    print("                RATG-OC TRAFFIC SURVEILLANCE BENCHMARK                          ")
    print("================================================================================")
    print(f"Video Source : {sample_video}")
    print(f"Max Frames   : {args.frames or 'Full Video'}\n")

    results = {}

    if args.mode in ["both", "baseline", "ablations"]:
        print("[1] Benchmarking Baseline Pipeline (RATG disabled, no consensus locking)...")
        results["Baseline Pipeline"] = run_benchmark(
            sample_video, config_path, enable_ratg=False, max_frames=args.frames, disable_consensus=True
        )
        print("  -> Baseline complete.")

    if args.mode == "ablations":
        print("[2] Benchmarking Gating Alone (RATG enabled, no consensus locking)...")
        results["Gating Alone"] = run_benchmark(
            sample_video, config_path, enable_ratg=True, max_frames=args.frames, disable_consensus=True
        )
        print("  -> Gating Alone complete.")
        print("[3] Benchmarking Consensus Alone (RATG disabled, consensus locking enabled)...")
        results["Consensus Alone"] = run_benchmark(
            sample_video, config_path, enable_ratg=False, max_frames=args.frames, disable_consensus=False
        )
        print("  -> Consensus Alone complete.")

    if args.mode in ["both", "ratg", "ablations"]:
        print("[4] Benchmarking RATG-OC (Proposed: Adaptive Risk Gating + OCR Consensus)...")
        results["RATG-OC (Proposed)"] = run_benchmark(
            sample_video, config_path, enable_ratg=True, max_frames=args.frames, disable_consensus=False
        )
        print("  -> RATG-OC complete.\n")

    print("\n" + "=" * 80)
    print("TABLE I: EXPERIMENTAL BENCHMARK COMPARISON")
    print("=" * 80)

    out_path = args.out or os.path.join(os.path.dirname(os.path.dirname(__file__)), "benchmark_results.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"video": sample_video, "frames_limit": args.frames, "results": results}, f, indent=2)
    print(f"Saved benchmark JSON to {out_path}")
    def _format_diff(key, base, ratg):
        if base is None or ratg is None:
            return "—"
        delta = ratg - base
        if key == "throughput_fps":
            if base <= 0: return "—"
            pct = round(((ratg - base) / base) * 100)
            return f"+{pct}% faster" if pct >= 0 else f"{pct}% slower"
        if key in ("mean_latency_ms", "p95_latency_ms"):
            if base <= 0: return "—"
            pct = round(((ratg - base) / base) * 100)
            return f"{abs(pct)}% faster" if pct <= 0 else f"+{pct}% slower"
        if key in ("detector_invocations_pct", "ocr_calls_pct"):
            if base <= 0: return "—"
            saved = round(((base - ratg) / base) * 100)
            return f"{saved}% skipped" if saved >= 0 else f"+{abs(saved)}% more"
        if key == "unique_plate_strings":
            return f"{abs(delta)} fewer typos" if delta < 0 else ("Same" if delta == 0 else f"+{delta}")
        if key in ("plates_locked", "unique_plates_locked"):
            return f"+{delta} locked" if delta > 0 else f"{delta}"
        rounded = int(delta) if isinstance(delta, int) else round(delta, 2)
        return f"+{rounded}" if rounded > 0 else f"{rounded}"

    has_both = "Baseline Pipeline" in results and "RATG-OC (Proposed)" in results
    header = f"{'Metric':<34}"
    if has_both and len(results) == 2:
        header += f" {'Without RATG-OC':>18} {'With RATG-OC':>18} {'Difference':>18}"
    else:
        for name in results:
            header += f" {name:>20}"
    print(header)
    print("-" * (92 if (has_both and len(results) == 2) else 80))

    rows = [
        ("Throughput (frame/s)", "throughput_fps", "{:.1f}"),
        ("Mean latency (ms/frame)", "mean_latency_ms", "{:.1f}"),
        ("P95 latency (ms/frame)", "p95_latency_ms", "{:.1f}"),
        ("Peak memory (GB)", "peak_memory_gb", "{:.2f}"),
        ("Detector invocations (% frames)", "detector_invocations_pct", "{:.1f}"),
        ("OCR calls (% track-frames)", "ocr_calls_pct", "{:.1f}"),
        ("Track-frames evaluated", "total_vehicles_tracked", "{:d}"),
        ("Unique tracks", "unique_tracks", "{:d}"),
        ("Plates read count", "plates_read", "{:d}"),
        ("Unique tracks with plate", "unique_plates_read", "{:d}"),
        ("Unique plate strings seen", "unique_plate_strings", "{:d}"),
        ("Plates locked count", "plates_locked", "{:d}"),
        ("Unique plates locked", "unique_plates_locked", "{:d}"),
    ]

    for label, key, fmt in rows:
        row_str = f"{label:<34}"
        if has_both and len(results) == 2:
            b_val = results["Baseline Pipeline"][key]
            r_val = results["RATG-OC (Proposed)"][key]
            diff_str = _format_diff(key, b_val, r_val)
            row_str += f" {fmt.format(b_val):>18} {fmt.format(r_val):>18} {diff_str:>18}"
        else:
            for name in results:
                val = results[name][key]
                row_str += f" {fmt.format(val):>20}"
        print(row_str)

    print("=" * (92 if (has_both and len(results) == 2) else 80))
    if has_both:
        b = results["Baseline Pipeline"]
        r = results["RATG-OC (Proposed)"]
        fps_pct = round(((r["throughput_fps"] - b["throughput_fps"]) / max(1e-6, b["throughput_fps"])) * 100)
        det_pct = max(0, round(((b["detector_invocations_pct"] - r["detector_invocations_pct"]) / max(1e-6, b["detector_invocations_pct"])) * 100))
        ocr_pct = max(0, round(((b["ocr_calls_pct"] - r["ocr_calls_pct"]) / max(1e-6, b["ocr_calls_pct"])) * 100)) if b["ocr_calls_pct"] > 0 else 0
        print(
            f"Summary: RATG-OC ran at {r['throughput_fps']:.1f} FPS vs {b['throughput_fps']:.1f} FPS baseline "
            f"({fps_pct:+d}%), skipped {det_pct}% of YOLO frames and {ocr_pct}% of OCR calls, "
            f"reducing noisy plate strings from {b['unique_plate_strings']} to {r['unique_plate_strings']}."
        )

    out_path = args.out or os.path.join(os.path.dirname(os.path.dirname(__file__)), "benchmark_results.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"video": sample_video, "frames_limit": args.frames, "results": results}, f, indent=2)
    print(f"Saved benchmark JSON to {out_path}")


if __name__ == "__main__":
    main()
