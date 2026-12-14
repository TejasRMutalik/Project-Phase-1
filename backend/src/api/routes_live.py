import os
import time
import asyncio
import logging

import cv2
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import func, distinct
from sqlalchemy.orm import Session

from db.session import get_db, SessionLocal
from db.models import Violation, VehicleDetection
from src.api import shared

logger = logging.getLogger("ProjectPhase1")
router = APIRouter()
_LIVE_INFER_LOCK = asyncio.Lock()

BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CAMERA_VIDEOS = {
    "CAM-01": os.path.join(BACKEND_ROOT, "assets", "sample_traffic.mp4"),
    "CAM-02": os.path.join(BACKEND_ROOT, "assets", "hd_traffic.mp4"),
    "CAM-03": os.path.join(BACKEND_ROOT, "assets", "indian_traffic_1080p.mp4"),
    "CAM-04": os.path.join(BACKEND_ROOT, "assets", "traffic_720p.mp4"),
    "CAM-05": os.path.join(BACKEND_ROOT, "assets", "empty_road.mp4"),
}

def get_camera_video(camera_id: str = "CAM-01"):
    path = CAMERA_VIDEOS.get(camera_id)
    if path and os.path.exists(path):
        return path
    fallback = CAMERA_VIDEOS["CAM-01"]
    return fallback if os.path.exists(fallback) else None


@router.get("/api/cameras/{camera_id}/video")
async def stream_camera_video(camera_id: str):
    """Serve the real local traffic clip for each of the 5 cameras."""
    video_path = CAMERA_VIDEOS.get(camera_id.upper())
    if not video_path or not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail=f"Video not found for {camera_id}")
    return FileResponse(video_path, media_type="video/mp4")


@router.get("/api/status")
async def get_status():
    """System operational status endpoint."""
    sig_mode = "AUTO"
    sig_state = "GREEN"
    if shared.pipeline and hasattr(shared.pipeline, "violation_engine"):
        sig_mode = shared.pipeline.violation_engine.signal_mode
        sig_state = shared.pipeline.violation_engine.get_current_light_status()
    yolo_name = "yolo11s.pt"
    ocr_name = "fast_plate_ocr"
    plate_det = "None"
    if shared.pipeline:
        yolo_name = os.path.basename(getattr(shared.pipeline.detector, "weights_path", "yolo11s.pt"))
        ocr_name = getattr(shared.pipeline.anpr, "ocr_engine", "fast_plate_ocr")
        pw = getattr(shared.pipeline.anpr, "plate_weights", "")
        plate_det = os.path.basename(pw) if pw else "OpenCV"
    return {
        "status": "operational",
        "active_cameras": 1,
        "version": "1.0.0",
        "ml_engine": f"{yolo_name} + DeepSORT + {ocr_name}",
        "detector_weights": yolo_name,
        "ocr_engine": ocr_name,
        "plate_detector": plate_det,
        "scheduling_governor": "RATG-OC (Risk-Adaptive Temporal Gating)",
        "gating_enabled": getattr(shared.pipeline, "ratg_enabled", True) if shared.pipeline else True,
        "signal_mode": sig_mode,
        "signal_state": sig_state,
    }


@router.get("/api/signal")
async def get_signal():
    if not shared.pipeline or not hasattr(shared.pipeline, "violation_engine"):
        return {"mode": "AUTO", "state": "GREEN"}
    ve = shared.pipeline.violation_engine
    return {"mode": ve.signal_mode, "state": ve.get_current_light_status()}


@router.post("/api/signal")
async def set_signal(payload: dict):
    mode = str(payload.get("mode", "AUTO")).upper()
    if mode not in ("AUTO", "RED", "GREEN"):
        return {"status": "error", "message": "mode must be AUTO, RED, or GREEN"}
    if shared.pipeline and hasattr(shared.pipeline, "violation_engine"):
        ve = shared.pipeline.violation_engine
        ve.set_signal_mode(mode)
        return {"status": "success", "mode": ve.signal_mode, "state": ve.get_current_light_status()}
    return {"status": "error", "message": "Pipeline not initialized"}


@router.get("/api/violations")
async def get_violations(db: Session = Depends(get_db)):
    """Retrieve recorded violations from database."""
    violations = db.query(Violation).order_by(Violation.timestamp.desc()).all()
    results = []
    for v in violations:
        det = db.query(VehicleDetection).filter(VehicleDetection.id == v.detection_id).first()
        results.append({
            "id": v.id,
            "detection_id": v.detection_id,
            "violation_type": v.violation_type,
            "plate_number": v.plate_number or "UNKNOWN",
            "plate_confidence": v.plate_confidence,
            "vehicle_class": det.vehicle_class if det else "Vehicle",
            "camera_id": det.camera_id if det else "CAM-01",
            "timestamp": v.timestamp.isoformat() if v.timestamp else None
        })
    return results


@router.websocket("/ws/live")
async def websocket_live_feed(websocket: WebSocket, camera_id: str = "CAM-01"):
    """Live WebSocket feed pushing per-camera pipeline inferences to dashboard."""
    await shared.manager.connect(websocket)
    cam_id = camera_id.upper() if camera_id else "CAM-01"

    db = SessionLocal()
    try:
        while True:
            video_path = get_camera_video(cam_id)
            if not video_path:
                await asyncio.sleep(2.0)
                continue

            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                await asyncio.sleep(2.0)
                continue

            try:
                async with _LIVE_INFER_LOCK:
                    if shared.pipeline:
                        shared.pipeline.reset()

                fidx = 0
                last_frame_time = time.time()
                loop = asyncio.get_running_loop()
                while cap.isOpened():
                    ret, frame = cap.read()
                    if not ret:
                        break
                    fidx += 1
                    if shared.pipeline:
                        async with _LIVE_INFER_LOCK:
                            result = await loop.run_in_executor(
                                None, shared.pipeline.process_frame, frame, fidx, cam_id, None, db
                            )
                        now = time.time()
                        result["fps"] = round(1.0 / max(now - last_frame_time, 1e-6), 1)
                        last_frame_time = now
                        await websocket.send_json(result)
                    await asyncio.sleep(0.05)
            finally:
                cap.release()
    except WebSocketDisconnect:
        shared.manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket live feed error ({cam_id}): {e}")
        shared.manager.disconnect(websocket)
    finally:
        db.close()
