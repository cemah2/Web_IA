#!/usr/bin/env python3
"""Are the committed features of the transfer-learning lab still those of the MP5 model?

public/samples/cifar_transfer.json records the SHA-256 of the checkpoint it was computed from
(workbookIA projets/partie_5_classifieur_cifar10/solution/model.pt). If the workbook ships a new model, this script
says so; with --regenerate (as in the deployment workflow) it downloads the CIFAR-10 test split at the revision pinned
by workbookIA and recomputes the features for this build. Commit the new files afterwards to make it permanent.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECKPOINT = ROOT / "workbooks" / "workbookIA" / "projets" / "partie_5_classifieur_cifar10" / "solution" / "model.pt"
META = ROOT / "public" / "samples" / "cifar_transfer.json"
REVISION = "0b2714987fa478483af9968de7c934580d0bb9a2"  # wb.datasets.CIFAR10_HF_REVISION
URL = f"https://huggingface.co/datasets/uoft-cs/cifar10/resolve/{REVISION}/plain_text/test-00000-of-00001.parquet"


def main() -> int:
    if not CHECKPOINT.exists():
        print(f"::warning::modèle du MP5 introuvable ({CHECKPOINT.relative_to(ROOT)}) : features du lab de transfer learning non vérifiées")
        return 0
    now = hashlib.sha256(CHECKPOINT.read_bytes()).hexdigest()
    recorded = json.loads(META.read_text(encoding="utf-8")).get("model_sha256")
    if now == recorded:
        print("transfer learning : les features correspondent au modèle du MP5")
        return 0
    print("::warning::le modèle du MP5 a changé : les features du lab de transfer learning sont à recalculer "
          "(python3 scripts/transfer_features.py <test.parquet>, puis commit de public/samples/)")
    if "--regenerate" not in sys.argv:
        return 0
    try:
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "pyarrow", "pillow"], check=True)
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "test.parquet"
            urllib.request.urlretrieve(URL, dest)
            subprocess.run([sys.executable, str(ROOT / "scripts" / "transfer_features.py"), str(dest)], check=True)
        print("transfer learning : features recalculées pour cette construction")
    except Exception as e:  # keep the old features: the lab still works, it is only out of date
        print(f"::warning::recalcul impossible ({e}) : le lab garde les anciennes features")
    return 0


if __name__ == "__main__":
    sys.exit(main())
