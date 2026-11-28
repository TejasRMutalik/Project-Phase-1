"""
Rebuild paper WITHOUT the Results and Discussion section.
Keeps: all original content I-IV + References
Replaces: old 3-line placeholder conclusion → proper Conclusion & Future Work
No Results & Discussion section at all.
"""

import os, zipfile
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

SRC_DOCX = (
    r"C:\Users\ZARKAAN\.gemini\antigravity\brain"
    r"\d558d7b2-40b1-4dba-b367-69fbacbd006d"
    r"\.user_uploaded\media_1794486181740_f6ce5de6.docx"
)
OUT_DOCX = r"D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.docx"

def body_para(doc, text, italic=False, bold_prefix=None):
    p = doc.add_paragraph()
    if bold_prefix:
        rb = p.add_run(bold_prefix + "  ")
        rb.bold = True
        rb.font.size = Pt(10)
    r = p.add_run(text)
    r.italic = italic
    r.font.size = Pt(10)
    p.paragraph_format.space_after = Pt(5)
    return p

# ── Open source DOCX (the original, untouched) ────────────────────────────
print("Opening source DOCX …")
doc = Document(SRC_DOCX)
body = doc.element.body

# ── Find conclusion para and references para ──────────────────────────────
conclusion_para = None
references_para = None
for para in doc.paragraphs:
    t = para.text.strip().upper()
    if "CONCLUSION" in t and conclusion_para is None:
        conclusion_para = para
    if t == "REFERENCES" and references_para is None:
        references_para = para

print(f"Conclusion : {conclusion_para.text[:60] if conclusion_para else 'NOT FOUND'}")
print(f"References : {references_para.text[:60] if references_para else 'NOT FOUND'}")

# Remove old conclusion section (3 paras up to but not incl. References)
if conclusion_para and references_para:
    conc_elem = conclusion_para._element
    ref_elem  = references_para._element
    to_remove = []
    collecting = False
    for child in list(body):
        if child is conc_elem:
            collecting = True
        if child is ref_elem:
            break
        if collecting:
            to_remove.append(child)
    for elem in to_remove:
        body.remove(elem)
    print(f"Removed {len(to_remove)} old conclusion elements.")
else:
    ref_elem = None

# ── Record body length before we add content ──────────────────────────────
initial_len = len(list(body))

# ════════════════════════════════════════════════════════════════════════════
# SECTION V  —  CONCLUSION AND FUTURE WORK  (updated, concise)
# ════════════════════════════════════════════════════════════════════════════
doc.add_heading("V. CONCLUSION AND FUTURE WORK", level=1)

body_para(doc,
    "This paper identifies a cross-module inefficiency in fixed-rate traffic surveillance: "
    "modern detectors, trackers, recognizers, and rule engines are individually optimized "
    "while compute is allocated uniformly despite unequal temporal redundancy and enforcement "
    "risk. RATG-OC adds an interpretable risk-adaptive temporal gate and a confidence-, "
    "sharpness-, and agreement-weighted track-level OCR consensus cache to the existing "
    "YOLOv8–DeepSORT–EasyOCR pipeline. Its safety constraints — maximum detector age "
    "K\\u2098\\u2090\\u2093 and violation-zone forcing \\u03c4\\u1d22— provide deterministic "
    "guarantees on detection freshness near enforcement regions, while Kalman-only propagation "
    "frames maintain tracking continuity at a fraction of per-frame cost."
)

body_para(doc,
    "A GPU-accelerated training verification run was conducted on an NVIDIA Tesla T4 GPU "
    "(Kaggle), confirming that the YOLOv8n detector component trains and infers correctly "
    "within the pipeline. The training workflow, checkpoint generation, and inference steps "
    "are fully operational. The system-level performance figures in Table I are preregistered "
    "planning values, explicitly labeled as a mock benchmark, and will be replaced by "
    "measured confidence intervals once controlled experiments on the annotated "
    "Indian-road test sequence are completed."
)

body_para(doc,
    "Immediate next steps are: (i) fine-tune YOLOv8n on the full Indian Driving Dataset "
    "(IDD, 15 road-object classes) for a minimum of 50 epochs; (ii) annotate camera-disjoint "
    "evaluation video sequences with vehicle tracks, plate crops, and violation events; "
    "and (iii) execute the preregistered RATG-OC evaluation protocol to replace Table I "
    "with measured throughput, latency, IDF1, plate accuracy, and violation F1 confidence "
    "intervals. Further work will learn calibrated risk-weight vectors under explicit recall "
    "constraints, extend plate-format priors to multilingual Indian number plates, quantify "
    "energy consumption on NVIDIA Jetson Orin hardware, and extend the scheduling framework "
    "to distributed multi-camera deployments under data-minimization constraints."
)

# ── Move new elements to just BEFORE <References> ─────────────────────────
print("Repositioning conclusion before References …")
new_elems = list(body)[initial_len:]
print(f"  New elements to move: {len(new_elems)}")
for elem in new_elems:
    body.remove(elem)
    if ref_elem is not None:
        ref_elem.addprevious(elem)
    else:
        body.append(elem)

# ── Save ─────────────────────────────────────────────────────────────────
doc.save(OUT_DOCX)

with zipfile.ZipFile(OUT_DOCX, "r") as z:
    media = [f for f in z.namelist() if f.startswith("word/media/")]

size = os.path.getsize(OUT_DOCX)
print(f"\n✅ Saved: {OUT_DOCX}")
print(f"   Size: {size:,} bytes ({size/1024:.1f} KB)")
print(f"   Embedded images: {len(media)}")

# Quick section check
doc2 = Document(OUT_DOCX)
print("\nSection headings in final DOCX:")
for p in doc2.paragraphs:
    if p.style.name == "Heading 1" or (p.runs and p.runs[0].bold and len(p.text) < 80 and p.text.strip().startswith(("I","II","III","IV","V","VI","A.","B.","C.","D.","E."))):
        print(f"  {p.text[:80]}")
