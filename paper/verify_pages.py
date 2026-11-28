"""
Render every page of the PDF and check for image presence.
Saves page thumbnails to paper/page_previews/ for visual inspection.
"""
import fitz  # PyMuPDF
import os

PDF_PATH    = r"D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.pdf"
PREVIEW_DIR = r"D:\projects\Project-Phase-1\paper\page_previews"
os.makedirs(PREVIEW_DIR, exist_ok=True)

doc = fitz.open(PDF_PATH)
total_pages = len(doc)
print(f"PDF: {PDF_PATH}")
print(f"Total pages: {total_pages}")
print(f"File size: {os.path.getsize(PDF_PATH):,} bytes ({os.path.getsize(PDF_PATH)/1024/1024:.2f} MB)\n")

pages_with_images = []
pages_text_only   = []

for page_num in range(total_pages):
    page  = doc[page_num]
    
    # Check for images on this page
    img_list = page.get_images(full=True)
    text     = page.get_text("text").strip()
    text_preview = text[:80].replace("\n", " ") if text else "(blank)"
    
    has_images = len(img_list) > 0
    if has_images:
        pages_with_images.append(page_num + 1)
    else:
        pages_text_only.append(page_num + 1)

    status = f"{'[IMG]' if has_images else '     '}"
    print(f"  Page {page_num+1:>2} {status} | {len(img_list)} image(s) | text: {text_preview[:70]}")

    # Render at 120 DPI for preview
    mat  = fitz.Matrix(120/72, 120/72)
    clip = page.rect
    pix  = page.get_pixmap(matrix=mat, clip=clip)
    out  = os.path.join(PREVIEW_DIR, f"page_{page_num+1:02d}.png")
    pix.save(out)

doc.close()

print(f"\n{'='*55}")
print(f"Pages WITH figures : {pages_with_images}")
print(f"Pages text-only    : {pages_text_only}")
print(f"Preview images saved to: {PREVIEW_DIR}")
print(f"{'='*55}")

# --- also verify DOCX image count via zipfile
import zipfile
DOCX = r"D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.docx"
with zipfile.ZipFile(DOCX) as z:
    media = [f for f in z.namelist() if f.startswith("word/media/")]
print(f"\nDOCX embedded media files: {len(media)}")
for m in media:
    with zipfile.ZipFile(DOCX) as z:
        sz = z.getinfo(m).file_size
    print(f"  {m}  ({sz/1024:.1f} KB)")
