"""
Verify DOCX:
1. File exists and is non-empty
2. All embedded images are present (count them)
3. Verify all section headings exist
4. Verify figure captions exist and are numbered correctly
5. Verify key metric strings appear in the text
"""
import os
from docx import Document
from docx.oxml.ns import qn

DOCX_PATH = r"D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.docx"
PDF_PATH  = r"D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.pdf"
TEX_PATH  = r"D:\projects\Project-Phase-1\paper\main.tex"

PASS = "  [PASS]"
FAIL = "  [FAIL]"
WARN = "  [WARN]"

print("=" * 65)
print("RATG-OC Paper Deliverables Verification Report")
print("=" * 65)

# ── 1. File existence checks ───────────────────────────────────────
print("\n[1] FILE EXISTENCE")
for label, path in [("DOCX", DOCX_PATH), ("PDF", PDF_PATH), ("LaTeX", TEX_PATH)]:
    exists = os.path.exists(path)
    size   = os.path.getsize(path) if exists else 0
    status = PASS if exists and size > 0 else FAIL
    print(f"{status} {label}: {path}")
    print(f"       Size: {size:,} bytes ({size/1024:.1f} KB)")

# ── 2. DOCX image embedding ────────────────────────────────────────
print("\n[2] FIGURES EMBEDDED IN DOCX")
doc = Document(DOCX_PATH)

# Count all inline images in the document body
image_count = 0
image_details = []
for rel in doc.part.rels.values():
    if "image" in rel.reltype:
        image_count += 1
        target = rel.target_ref if hasattr(rel, 'target_ref') else str(rel)
        image_details.append(target)

status = PASS if image_count >= 8 else FAIL
print(f"{status} Embedded images found: {image_count} (expected >= 8)")
for i, img in enumerate(image_details, 1):
    print(f"       Image {i:02d}: {img}")

# ── 3. Section headings ────────────────────────────────────────────
print("\n[3] SECTION HEADINGS IN DOCX")
expected_sections = [
    "INTRODUCTION",
    "RELATED WORK",
    "METHODOLOGY",
    "EXPERIMENTAL",
    "RESULTS AND DISCUSSION",
    "CONCLUSION",
    "REFERENCES",
]
all_text = " ".join(p.text.upper() for p in doc.paragraphs)
for sec in expected_sections:
    found = sec in all_text
    print(f"{'  [PASS]' if found else '  [FAIL]'} Section containing '{sec}'")

# ── 4. Figure captions ─────────────────────────────────────────────
print("\n[4] FIGURE CAPTIONS")
expected_captions = [
    ("Fig. 1", "Consolidated training"),
    ("Fig. 2", "Precision"),
    ("Fig. 3(a)", "Precision vs"),
    ("Fig. 3(b)", "Recall vs"),
    ("Fig. 3(c)", "F1"),
    ("Fig. 4", "confusion matrix"),
    ("Fig. 5", "Validation"),
]
para_texts = [p.text for p in doc.paragraphs]
full_text  = "\n".join(para_texts)

for fig_ref, keyword in expected_captions:
    # check fig ref exists
    has_ref = fig_ref in full_text
    # check keyword nearby
    has_kw  = keyword.lower() in full_text.lower()
    status  = PASS if (has_ref and has_kw) else (WARN if has_kw else FAIL)
    print(f"{status} Caption '{fig_ref}' with keyword '{keyword}': ref={has_ref}, keyword={has_kw}")

# ── 5. In-text figure references ──────────────────────────────────
print("\n[5] IN-TEXT FIGURE REFERENCES")
in_text_refs = ["Fig. 1", "Fig. 2", "Fig. 3", "Fig. 4", "Fig. 5"]
for ref in in_text_refs:
    count = full_text.count(ref)
    status = PASS if count >= 2 else (WARN if count == 1 else FAIL)
    print(f"{status} '{ref}' appears {count} times in text (need >= 2: caption + reference)")

# ── 6. Metric value accuracy ───────────────────────────────────────
print("\n[6] METRIC VALUES IN TEXT (vs results.csv ground-truth)")
# Ground truth from results.csv
truth = {
    "mAP@0.5": ("89.5", "89.56", "89.55", "89.6"),    # allow rounding variants
    "precision": ("63.7", "63.72"),
    "recall":    ("86.3", "86.32", "86.319"),
    "mAP50-95":  ("62.2", "62.26"),
}
for metric, valid_vals in truth.items():
    found_any = any(v in full_text for v in valid_vals)
    which = [v for v in valid_vals if v in full_text]
    status = PASS if found_any else FAIL
    print(f"{status} {metric}: looking for one of {valid_vals}")
    if found_any:
        print(f"       Found: {which}")

# Check no fabricated mAP value exists
suspicious = ["95%", "96%", "97%", "98%", "99%", "0.95", "0.96", "0.97"]
found_suspicious = [s for s in suspicious if s in full_text]
if found_suspicious:
    print(f"{WARN} Suspicious high values found: {found_suspicious} — verify these are not detector mAP claims")
else:
    print(f"{PASS} No suspiciously high fabricated metric values detected")

# ── 7. Mock benchmark disclaimer ──────────────────────────────────
print("\n[7] INTEGRITY CHECKS")
mock_present = "mock" in full_text.lower() or "planning" in full_text.lower()
print(f"{'  [PASS]' if mock_present else '  [FAIL]'} Mock/planning benchmark disclaimer present")

no_idd_claim = "idd" not in full_text.lower() or ("idd" in full_text.lower() and "coco8" in full_text.lower())
print(f"{'  [PASS]' if no_idd_claim else '  [WARN]'} No false claim of IDD training (COCO8 scope maintained)")

# ── 8. Table presence ─────────────────────────────────────────────
print("\n[8] TABLES IN DOCX")
print(f"{PASS if len(doc.tables) >= 2 else FAIL} Tables found: {len(doc.tables)} (expected >= 2: config + metrics)")
for ti, tbl in enumerate(doc.tables):
    rows = len(tbl.rows)
    cols = len(tbl.columns)
    sample = tbl.rows[0].cells[0].text.strip()[:40] if rows > 0 else "(empty)"
    print(f"       Table {ti+1}: {rows} rows × {cols} cols | first cell: '{sample}'")

# ── Summary ───────────────────────────────────────────────────────
print("\n" + "=" * 65)
print("FINAL FILE PATHS")
print("=" * 65)
for label, path in [
    ("DOCX (editable)", DOCX_PATH),
    ("PDF",             PDF_PATH),
    ("LaTeX source",    TEX_PATH),
    ("Figures folder",  r"D:\projects\Project-Phase-1\paper\figures"),
]:
    exists = os.path.exists(path)
    print(f"  {'OK' if exists else 'MISSING':7} {label}:")
    print(f"         {path}")
print("=" * 65)
