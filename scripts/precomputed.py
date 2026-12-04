#!/usr/bin/env python3
"""Export the precomputed results of workbookIA (data/precomputed/) used by the labs, as compact JSON.

They are the outputs the workbook itself draws its figures from (no exercise answers): the latent maps of chapter 25,
the GAN runs of chapter 27, the decoding distributions of B3 and B4, the reverse chain of the DDPM of B5.
Output: public/wb/pre/*.json (images as base64 of uint8 28 × 28 bytes).
"""

from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PRE = ROOT / "workbooks" / "workbookIA" / "data" / "precomputed"
OUT = ROOT / "public" / "wb" / "pre"


def b64(a: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(a, dtype=np.uint8).tobytes()).decode("ascii")


def r(a, d=3):
    return np.round(np.asarray(a, dtype=np.float64), d).tolist()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    done = []
    p = PRE / "ch25" / "latent_maps.npz"
    if p.exists():
        d = np.load(p)
        json.dump({"labels": d["labels"].tolist(), "ae": r(d["ae_codes"]), "vae": r(d["vae_codes"]),
                   "ae_box": r(d["ae_box"]), "n": int(d["grid_n"]), "ae_grid": b64(d["ae_grid"]),
                   "vae_grid": b64(d["vae_grid"]), "vae_range": [-3, 3]},
                  open(OUT / "latent.json", "w"), separators=(",", ":"))
        done.append("latent")
    p = PRE / "ch27" / "gan1d.npz"
    if p.exists():
        d = np.load(p)
        grid = d["grid"]
        edges = np.linspace(grid.min(), grid.max(), 71)
        hist = lambda v: (np.histogram(v, bins=edges, density=True)[0]).round(4).tolist()
        json.dump({"grid": r(grid), "edges": r(edges), "data": hist(d["data"]), "fakes": [hist(f) for f in d["fakes"]],
                   "d": r(d["d_grid"]), "steps": d["steps"].tolist(), "epochs": d["epochs"].tolist(),
                   "loss_d": r(d["loss_d"]), "mu": float(d["mu"]), "sigma": float(d["sigma"])},
                  open(OUT / "gan1d.json", "w"), separators=(",", ":"))
        done.append("gan1d")
    p = PRE / "ch27" / "ring.npz"
    if p.exists():
        d = np.load(p)
        json.dump({"plain": r(d["plain"], 2), "mbstd": r(d["mbstd"], 2), "data": r(d["data"][:800], 2),
                   "steps": d["steps"].tolist(), "radius": float(d["radius"]), "k": int(d["k"])},
                  open(OUT / "ring.json", "w"), separators=(",", ":"))
        done.append("ring")
    for name in ("chB3", "chB4"):
        p = PRE / name / "decoding.json"
        if p.exists():
            d = json.loads(p.read_text(encoding="utf-8"))
            if len(d.get("vocab", [])) > 400:   # keep the 400 most likely tokens
                idx = np.argsort(-np.asarray(d["logits"]))[:400]
                d["vocab"] = [d["vocab"][i] for i in idx]
                d["logits"] = [round(float(d["logits"][i]), 4) for i in idx]
            (OUT / f"decoding_{name[2:].lower()}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            done.append(f"decoding_{name}")
    p = PRE / "chB5" / "reverse.npz"
    if p.exists():
        d = np.load(p)
        json.dump({"steps": d["steps"].tolist(), "alpha_bars": r(d["alpha_bars"], 5), "xt": b64(d["xt"]),
                   "x0hat": b64(d["x0hat"]), "final": b64(d["final"]), "shape": list(d["xt"].shape)},
                  open(OUT / "reverse.json", "w"), separators=(",", ":"))
        done.append("reverse")
    p = PRE / "chB7" / "latence_grille.json"
    if p.exists():
        (OUT / "latence_b7.json").write_text(p.read_text(encoding="utf-8"), encoding="utf-8")
        done.append("latence_b7")
    print("précalculés exportés :", ", ".join(done))
    return 0


if __name__ == "__main__":
    sys.exit(main())
