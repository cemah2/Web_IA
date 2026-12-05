#!/usr/bin/env python3
"""Small datasets for the labs, read from workbookIA (data/).

* penguins.json: the Palmer penguins of chapter 1 (CC0), the four measures and the species, with a fixed split of
  100 test penguins (seed 2026), for the lab « Règles écrites ou règles apprises ».
"""

from __future__ import annotations

import csv
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IA = ROOT / "workbooks" / "workbookIA"
OUT = ROOT / "public" / "wb" / "pre"

SPECIES = ["Adelie", "Chinstrap", "Gentoo"]
COLS = ["bill_length_mm", "bill_depth_mm", "flipper_length_mm", "body_mass_g"]


def penguins() -> None:
    rows = []
    with open(IA / "data" / "penguins.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if any(r[c] in ("", "NA") for c in COLS):
                continue
            rows.append([SPECIES.index(r["species"])] + [float(r[c]) for c in COLS])
    idx = list(range(len(rows)))
    random.Random(2026).shuffle(idx)
    test = set(idx[:100])
    data = {
        "source": "Palmer penguins (Horst, Hill et Gorman, 2020), CC0 ; workbookIA data/penguins.csv",
        "species": SPECIES,
        "columns": COLS,
        "rows": rows,
        "test": sorted(test),
    }
    (OUT / "penguins.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"penguins.json: {len(rows)} penguins, {len(test)} in the test set")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    penguins()
