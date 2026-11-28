import csv

with open(r'D:\projects\Project-Phase-1\paper\training_output\results.csv') as f:
    reader = csv.DictReader(f)
    rows = list(reader)

print("=== ACTUAL results.csv RAW ===")
for r in rows:
    clean = {k.strip(): v.strip() for k,v in r.items()}
    print(clean)
print()

print("=== KEY METRICS VERIFICATION ===")
header = "Epoch | Precision   | Recall      | mAP@0.5     | mAP@0.5:0.95 | BoxLoss  | ClsLoss  | DFLLoss"
print(header)
print("-" * len(header))
for r in rows:
    c = {k.strip(): v.strip() for k,v in r.items()}
    epoch   = c["epoch"]
    prec    = c["metrics/precision(B)"]
    recall  = c["metrics/recall(B)"]
    map50   = c["metrics/mAP50(B)"]
    map5095 = c["metrics/mAP50-95(B)"]
    boxl    = c["train/box_loss"]
    clsl    = c["train/cls_loss"]
    dfll    = c["train/dfl_loss"]
    print(f"  {epoch}   | {prec:<12}| {recall:<12}| {map50:<12}| {map5095:<13}| {boxl:<9}| {clsl:<9}| {dfll}")

print()
print("=== BEST CHECKPOINT METRICS (highest mAP50) ===")
best = max(rows, key=lambda r: float({k.strip(): v.strip() for k,v in r.items()}["metrics/mAP50(B)"]))
bc = {k.strip(): v.strip() for k,v in best.items()}
print(f"  Best epoch    : {bc['epoch']}")
print(f"  Precision (B) : {bc['metrics/precision(B)']}  -> {float(bc['metrics/precision(B)'])*100:.4f}%")
print(f"  Recall (B)    : {bc['metrics/recall(B)']}   -> {float(bc['metrics/recall(B)'])*100:.4f}%")
print(f"  mAP@0.5       : {bc['metrics/mAP50(B)']}   -> {float(bc['metrics/mAP50(B)'])*100:.4f}%")
print(f"  mAP@0.5:0.95  : {bc['metrics/mAP50-95(B)']}     -> {float(bc['metrics/mAP50-95(B)'])*100:.4f}%")
print(f"  train/box_loss: {bc['train/box_loss']}")
print(f"  train/cls_loss: {bc['train/cls_loss']}")
print(f"  train/dfl_loss: {bc['train/dfl_loss']}")
print(f"  val/box_loss  : {bc['val/box_loss']}")
print(f"  val/cls_loss  : {bc['val/cls_loss']}")
print(f"  val/dfl_loss  : {bc['val/dfl_loss']}")
