import os
import uuid
import csv
import io
import json
import time
import asyncio
import logging

import cv2
import numpy as np
import psutil
from fastapi import APIRouter, UploadFile, File, BackgroundTasks, Depends, HTTPException
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy import func, distinct
from sqlalchemy.orm import Session

from db.session import get_db, SessionLocal
from db.models import VehicleDetection, Violation, UploadJob
from src.pipeline.pipeline import SurveillancePipeline
from src.api.shared import CONFIG_PATH, UPLOAD_DIR
from src.api import shared

logger = logging.getLogger("ProjectPhase1")
router = APIRouter()
CANCELLED_JOBS = set()


def _run_upload_pass(
    file_path: str,
    job: UploadJob,
    db: Session,
    job_id: str,
    enable_ratg: bool,
    disable_consensus: bool,
    save_db: Session = None,
    progress_offset: float = 0.0,
    progress_scale: float = 1.0,
):
    cap = cv2.VideoCapture(file_path)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1

    local_pipeline = SurveillancePipeline(CONFIG_PATH)
    local_pipeline.ratg_enabled = enable_ratg
    if disable_consensus:
        local_pipeline.consensus_cache.tau_c = 1e9

    fidx = 0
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
    proc = psutil.Process(os.getpid())
    peak_memory_mb = 0.0
    start_wall = time.time()

    while cap.isOpened():
        if job_id in CANCELLED_JOBS:
            cap.release()
            return None
        ret, frame = cap.read()
        if not ret:
            break
        fidx += 1
        t0 = time.time()
        result = local_pipeline.process_frame(
            frame,
            frame_idx=fidx,
            camera_id="UPLOAD-CAM",
            db=save_db,
            job_id=job_id if save_db else None,
        )
        latencies.append(time.time() - t0)
        if result.get("detector_triggered", True):
            detector_invocations += 1
        for v in result.get("vehicles", []):
            tid = str(v.get("track_id"))
            unique_track_ids.add(tid)
            track_frames_total += 1
            if v.get("ocr_invoked", False):
                ocr_calls += 1
            pl = v.get("plate_number", "UNKNOWN")
            if pl and pl != "UNKNOWN":
                plates_read += 1
                unique_read_plates[tid] = pl
                unique_plate_strings.add(pl)
            if v.get("plate_locked", False):
                plates_locked += 1
                unique_locked_plates[tid] = pl
        mem_mb = proc.memory_info().rss / (1024 * 1024)
        if mem_mb > peak_memory_mb:
            peak_memory_mb = mem_mb

        if save_db and shared.MAIN_LOOP:
            asyncio.run_coroutine_threadsafe(shared.manager.broadcast(result), shared.MAIN_LOOP)
        if fidx % 10 == 0:
            pct = progress_offset + ((fidx / total_frames) * 100.0 * progress_scale)
            job.progress = round(min(99.0, pct), 1)
            db.commit()

    cap.release()
    wall_time = max(time.time() - start_wall, 1e-6)
    return {
        "frames": fidx,
        "throughput_fps": round(fidx / wall_time, 1),
        "mean_latency_ms": round((float(np.mean(latencies)) * 1000.0) if latencies else 0.0, 1),
        "p95_latency_ms": round((float(np.percentile(latencies, 95)) * 1000.0) if latencies else 0.0, 1),
        "peak_memory_gb": round(peak_memory_mb / 1024.0, 2),
        "detector_invocations_pct": round((detector_invocations / max(1, fidx)) * 100.0, 1),
        "ocr_calls_pct": round((ocr_calls / max(1, track_frames_total)) * 100.0, 1) if track_frames_total else 0.0,
        "total_vehicles_tracked": track_frames_total,
        "unique_tracks": len(unique_track_ids),
        "plates_read": plates_read,
        "unique_plates_read": len(unique_read_plates),
        "unique_plate_strings": len(unique_plate_strings),
        "plates_locked": plates_locked,
        "unique_plates_locked": len(unique_locked_plates),
    }


def process_uploaded_video_job(job_id: str, file_path: str):
    """Background task to process uploaded video with Baseline vs RATG-OC."""
    db = SessionLocal()
    try:
        job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
        if not job:
            return
        if job_id in CANCELLED_JOBS:
            job.status = "CANCELLED"
            db.commit()
            return
        job.status = "PROCESSING"
        db.commit()

        # Pass 1: Baseline (Without RATG-OC)
        baseline_metrics = _run_upload_pass(
            file_path, job, db, job_id,
            enable_ratg=False, disable_consensus=True, save_db=None,
            progress_offset=0.0, progress_scale=0.45,
        )
        if baseline_metrics is None or job_id in CANCELLED_JOBS:
            job.status = "CANCELLED"
            db.commit()
            return

        # Pass 2: Proposed (With RATG-OC)
        ratg_metrics = _run_upload_pass(
            file_path, job, db, job_id,
            enable_ratg=True, disable_consensus=False, save_db=db,
            progress_offset=45.0, progress_scale=0.55,
        )
        if ratg_metrics is None or job_id in CANCELLED_JOBS:
            job.status = "CANCELLED"
            db.commit()
            return

        metrics_path = os.path.join(UPLOAD_DIR, f"{job_id}_metrics.json")
        with open(metrics_path, "w", encoding="utf-8") as mf:
            json.dump({"baseline": baseline_metrics, "ratg_oc": ratg_metrics}, mf, indent=2)

        job.status = "COMPLETED"
        job.progress = 100.0
        db.commit()
    except Exception as e:
        logger.error(f"Error processing upload job {job_id}: {e}")
        job.status = "FAILED"
        db.commit()
    finally:
        db.close()


def save_thumbnail(job_id: str, file_path: str) -> None:
    """Grab the first frame as a JPEG preview. Cheap - runs before the
    background job even starts, so a thumbnail exists immediately."""
    cap = cv2.VideoCapture(file_path)
    ret, frame = cap.read()
    cap.release()
    if not ret:
        return
    thumb_path = os.path.join(UPLOAD_DIR, f"{job_id}_thumb.jpg")
    cv2.imwrite(thumb_path, frame)


@router.post("/api/upload_video")
async def upload_video(background_tasks: BackgroundTasks, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload video file for async pipeline analysis."""
    job_id = str(uuid.uuid4())
    file_path = os.path.join(UPLOAD_DIR, f"{job_id}_{file.filename}")

    with open(file_path, "wb") as buffer:
        content = await file.read()
        buffer.write(content)

    save_thumbnail(job_id, file_path)

    job = UploadJob(id=job_id, filename=file.filename, status="PENDING", progress=0.0)
    db.add(job)
    db.commit()

    background_tasks.add_task(process_uploaded_video_job, job_id, file_path)

    return {"job_id": job_id, "filename": file.filename, "status": "PENDING", "message": "Video received. Processing queued."}


@router.get("/api/jobs/{job_id}/thumbnail")
async def get_job_thumbnail(job_id: str, db: Session = Depends(get_db)):
    """First-frame JPEG preview for a job, used by the dashboard's Recent Uploads panel."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    thumb_path = os.path.join(UPLOAD_DIR, f"{job_id}_thumb.jpg")
    if not os.path.isfile(thumb_path):
        raise HTTPException(status_code=404, detail="Thumbnail not available")

    return FileResponse(thumb_path, media_type="image/jpeg")


@router.get("/api/jobs/{job_id}/video")
async def get_job_video(job_id: str, db: Session = Depends(get_db)):
    """The originally uploaded video file, used to play real footage on the
    dashboard's main feed / mini-cams instead of the demo clips."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    file_path = os.path.join(UPLOAD_DIR, f"{job_id}_{job.filename}")
    if not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="Video file not available")

    return FileResponse(file_path, media_type="video/mp4")


def load_job_metrics(job_id: str):
    metrics_path = os.path.join(UPLOAD_DIR, f"{job_id}_metrics.json")
    if os.path.isfile(metrics_path):
        try:
            with open(metrics_path, "r", encoding="utf-8") as mf:
                return json.load(mf)
        except Exception:
            return None
    return None


@router.get("/api/jobs")
async def list_jobs(limit: int = 4, db: Session = Depends(get_db)):
    """Latest uploaded files with detection/violation summary counts."""
    jobs = db.query(UploadJob).order_by(UploadJob.created_at.desc()).limit(limit).all()
    result = []
    for job in jobs:
        vehicle_count = (
            db.query(func.count(distinct(VehicleDetection.track_id)))
            .filter(VehicleDetection.job_id == job.id)
            .scalar()
            or 0
        )
        violation_count = (
            db.query(Violation)
            .join(VehicleDetection, Violation.detection_id == VehicleDetection.id)
            .filter(VehicleDetection.job_id == job.id)
            .count()
        )
        result.append({
            "id": job.id,
            "job_id": job.id,
            "filename": job.filename,
            "status": job.status,
            "progress": job.progress,
            "created_at": job.created_at.isoformat() if job.created_at else None,
            "vehicles_detected": vehicle_count,
            "violations_flagged": violation_count,
            "thumbnail_url": f"/api/jobs/{job.id}/thumbnail",
            "video_url": f"/api/jobs/{job.id}/video",
            "metrics": load_job_metrics(job.id),
        })
    return result


@router.post("/api/jobs/{job_id}/cancel")
async def cancel_job(job_id: str, db: Session = Depends(get_db)):
    """Cancel an in-progress or pending video analysis job."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status in ("COMPLETED", "FAILED", "CANCELLED"):
        return {"job_id": job.id, "status": job.status}
    CANCELLED_JOBS.add(job_id)
    job.status = "CANCELLED"
    db.commit()
    return {"job_id": job.id, "status": "CANCELLED"}


@router.get("/api/jobs/{job_id}")
async def get_job_status(job_id: str, db: Session = Depends(get_db)):
    """Get status and summary counts for one upload job."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    vehicle_count = (
        db.query(func.count(distinct(VehicleDetection.track_id)))
        .filter(VehicleDetection.job_id == job.id)
        .scalar()
        or 0
    )
    violation_count = (
        db.query(Violation)
        .join(VehicleDetection, Violation.detection_id == VehicleDetection.id)
        .filter(VehicleDetection.job_id == job.id)
        .count()
    )
    return {
        "id": job.id,
        "job_id": job.id,
        "filename": job.filename,
        "status": job.status,
        "progress": job.progress,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "vehicles_detected": vehicle_count,
        "violations_flagged": violation_count,
        "thumbnail_url": f"/api/jobs/{job.id}/thumbnail",
        "video_url": f"/api/jobs/{job.id}/video",
        "metrics": load_job_metrics(job.id),
    }


@router.get("/api/jobs/{job_id}/results")
async def get_job_results(job_id: str, db: Session = Depends(get_db)):
    """Detections + violations for one specific upload job."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    detections = db.query(VehicleDetection).filter(VehicleDetection.job_id == job_id).all()
    detection_ids = [d.id for d in detections]
    violations = (
        db.query(Violation).filter(Violation.detection_id.in_(detection_ids)).all()
        if detection_ids else []
    )
    # Consolidate detections per unique track_id
    by_track = {}
    det_to_track = {}
    for d in detections:
        det_to_track[d.id] = d.track_id
        existing = by_track.get(d.track_id)
        if existing is None:
            by_track[d.track_id] = d
        else:
            # Prefer row with a read plate or higher confidence
            has_plate = bool(d.plate_number and d.plate_number != "UNKNOWN")
            existing_has_plate = bool(existing.plate_number and existing.plate_number != "UNKNOWN")
            if (has_plate and not existing_has_plate) or (
                has_plate == existing_has_plate and (d.confidence or 0.0) > (existing.confidence or 0.0)
            ):
                by_track[d.track_id] = d

    track_violation = {}
    for v in violations:
        tid = det_to_track.get(v.detection_id)
        if tid is not None and tid not in track_violation:
            track_violation[tid] = v.violation_type

    plates_read = sum(
        1 for d in by_track.values() if d.plate_number and d.plate_number != "UNKNOWN"
    )

    violation_rows = []
    for v in violations:
        det = next((d for d in detections if d.id == v.detection_id), None)
        violation_rows.append({
            "timestamp": v.timestamp.isoformat() if v.timestamp else None,
            "violation_type": v.violation_type,
            "vehicle_class": det.vehicle_class if det else "Vehicle",
            "plate_number": v.plate_number or "UNKNOWN",
            "plate_confidence": v.plate_confidence
        })

    items = []
    for tid, d in by_track.items():
        items.append({
            "id": d.id,
            "track_id": d.track_id,
            "vehicle_class": d.vehicle_class,
            "confidence": d.confidence or 0.0,
            "plate_number": d.plate_number or "UNKNOWN",
            "plate_confidence": d.plate_confidence or 0.0,
            "violation_type": track_violation.get(tid),
            "speed_kmh": getattr(d, "speed_kmh", 0.0) or 0.0,
            "timestamp": d.timestamp.isoformat() if d.timestamp else None
        })

    return {
        "job_id": job.id,
        "filename": job.filename,
        "status": job.status,
        "vehicles_detected": len(by_track),
        "violations_flagged": len(violations),
        "plates_read": plates_read,
        "results": items,
        "violations": violation_rows
    }


@router.get("/api/jobs/{job_id}/report.csv")
async def get_job_report_csv(job_id: str, db: Session = Depends(get_db)):
    """Real CSV export of a job's violation rows."""
    job = db.query(UploadJob).filter(UploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    detections = db.query(VehicleDetection).filter(VehicleDetection.job_id == job_id).all()
    detection_ids = [d.id for d in detections]
    violations = (
        db.query(Violation).filter(Violation.detection_id.in_(detection_ids)).all()
        if detection_ids else []
    )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["timestamp", "violation_type", "vehicle_class", "plate_number", "plate_confidence"])
    for v in violations:
        det = next((d for d in detections if d.id == v.detection_id), None)
        writer.writerow([
            v.timestamp.isoformat() if v.timestamp else "",
            v.violation_type,
            det.vehicle_class if det else "Vehicle",
            v.plate_number or "UNKNOWN",
            v.plate_confidence or ""
        ])

    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=job_{job_id}_report.csv"}
    )
