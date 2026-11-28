# How to Run CityWatch — RATG-OC Traffic Surveillance System

Follow these steps to launch the complete AI pipeline backend and Next.js frontend dashboard:

---

### Option 1: One-Click Startup (Recommended)
Simply double-click the unified startup script in the project root:
```bat
run_all.bat
```
This automatically launches:
1. The **FastAPI Backend** on `http://localhost:8000`
2. The **Next.js Frontend** on `http://localhost:3000`
3. Opens your default web browser directly to the dashboard.

---

### Option 2: Manual Terminal Startup

#### Terminal 1 — FastAPI AI Backend:
```powershell
cd "D:\projects\Project-Phase-1\backend"
.\venv\Scripts\activate
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

#### Terminal 2 — Next.js Modern Frontend:
```powershell
cd "D:\projects\Project-Phase-1\frontend"
npm run dev
```

---

### Dashboard & UI Endpoints:
- **Next.js Live Dashboard (Official)**: [http://localhost:3000](http://localhost:3000)
- **Next.js Video Analysis**: [http://localhost:3000/video-analysis](http://localhost:3000/video-analysis)
- **Next.js System Settings**: [http://localhost:3000/settings](http://localhost:3000/settings)
- **FastAPI Interactive API Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **Legacy Static Dashboard**: [http://localhost:8000/dashboard.html](http://localhost:8000/dashboard.html)

---

### Verification & Testing Scripts:
Inside `backend/`:
- **Test Detection (YOLOv8)**: `python scripts/test_detect.py`
- **Test Tracking (DeepSORT)**: `python scripts/test_track.py`
- **Test ANPR (EasyOCR)**: `python scripts/test_anpr.py`
- **Run Full Pipeline**: `python scripts/run_pipeline.py`
- **Run Benchmark**: `python scripts/benchmark.py`
