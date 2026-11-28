from docx import Document
from docx.oxml.ns import qn
import os

DOCX = r'D:\projects\Project-Phase-1\paper\RATG_OC_Updated_Paper.docx'
doc  = Document(DOCX)
body = doc.element.body

# Find and remove ONLY the "V. RESULTS AND DISCUSSION" heading element
removed = 0
for child in list(body):
    txt = ''.join(t.text or '' for t in child.iter(qn('w:t'))).strip()
    if txt == 'V. RESULTS AND DISCUSSION':
        body.remove(child)
        removed += 1
        print(f'Removed heading: {txt!r}')

print(f'Total removed: {removed}')
doc.save(DOCX)

# Verify
doc2 = Document(DOCX)
found = any('V. RESULTS AND DISCUSSION' in p.text for p in doc2.paragraphs)
print(f'Heading still present: {found}')
print(f'File size: {os.path.getsize(DOCX):,} bytes')

# Print surrounding section order to confirm no gaps
print("\nSection headings remaining:")
for p in doc2.paragraphs:
    t = p.text.strip()
    if t and len(t) < 70 and (
        t[:2] in ('I.','II','II','IV','V.','VI') or
        t in ('REFERENCES',) or
        (t[0] in 'ABCDEFGH' and '. ' in t[:4])
    ):
        print(f'  {t}')
