#!/usr/bin/env python3
"""Frozen features of the MP5 VGG for the transfer-learning lab (chapter B1). Run once, offline; outputs are committed.

Needs the CIFAR-10 test split as a parquet file (Hugging Face uoft-cs/cifar10, test-00000-of-00001.parquet):

    python3 scripts/transfer_features.py path/to/test.parquet

Writes, in public/samples/:
* cifar_transfer.webp (lossless): 40 test images per class (400), 20 per row, in class order;
* cifar_transfer.json: labels, the list of conditions (image transforms and preprocessing mistakes), and for each
  condition the min and max of every feature (uint8 dequantisation) and the predictions of the model's own head;
* cifar_transfer.bin: uint8 features, condition by condition, image by image: the global average of the ReLU
  outputs of conv 2, conv 4 and conv 6 (16 + 32 + 64 = 112 numbers), the embedding φ(x) of each block.

The transforms are reproduced exactly by the lab (src/labs/transfert.tsx) to draw the images and the pixel baseline.
"""

from __future__ import annotations

import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "public" / "wb" / "models"
CHECKPOINT = ROOT / "workbooks" / "workbookIA" / "projets" / "partie_5_classifieur_cifar10" / "solution" / "model.pt"
OUT = ROOT / "public" / "samples"
PER_CLASS = 40
START = 1000  # skip the first test images (the CNN lab shows some of them)


def noise(n: int) -> np.ndarray:
    """Deterministic uniform noise in [-0.25, 0.25] for image n, same formula as the lab (multiplicative hash)."""
    k = np.arange(3072, dtype=np.uint64) + np.uint64(n * 3072)
    h = (k * np.uint64(2654435761)) % np.uint64(2**32)
    u = (h >> np.uint64(8)).astype(np.float64) / 2**24
    return ((u - 0.5) * 0.5).reshape(32, 32, 3)


def box(img: np.ndarray, r: int = 1) -> np.ndarray:
    """Separable box blur of radius r with clamped edges, applied twice (as in the lab)."""
    out = img
    for _ in range(2):
        for axis in (0, 1):
            pad = [(0, 0)] * 3
            pad[axis] = (r, r)
            p = np.pad(out, pad, mode="edge")
            out = sum(np.take(p, range(d, d + 32), axis=axis) for d in range(2 * r + 1)) / (2 * r + 1)
    return out


def transform(img: np.ndarray, kind: str, n: int) -> np.ndarray:
    if kind == "gris":
        g = img @ np.array([0.299, 0.587, 0.114])
        return np.repeat(g[..., None], 3, axis=2)
    if kind == "inverse":
        return 1 - img
    if kind == "rotation":
        return np.rot90(img, 1, axes=(0, 1))
    if kind == "flou":
        return box(img)
    if kind == "bruit":
        return np.clip(img + noise(n), 0, 1)
    return img


def forward(meta: dict, W: np.ndarray, x: np.ndarray):
    feats, relu = [], 0
    for L in meta["layers"]:
        t = L["type"]
        if t == "conv":
            co, ci = L["cout"], L["cin"]
            w = W[L["w"]:L["w"] + co * ci * 9].reshape(co, ci, 3, 3)
            b = W[L["b"]:L["b"] + co]
            H, Wd = x.shape[1:]
            xp = np.pad(x, ((0, 0), (1, 1), (1, 1)))
            out = np.zeros((co, H, Wd), np.float32)
            for u in range(3):
                for v in range(3):
                    out += np.einsum("oc,chw->ohw", w[:, :, u, v], xp[:, u:u + H, v:v + Wd])
            x = out + b[:, None, None]
        elif t == "relu":
            x = np.maximum(x, 0)
            relu += 1
            if relu in (2, 4, 6):
                feats.append(x.mean(axis=(1, 2)))
        elif t == "maxpool":
            c, H, Wd = x.shape
            x = x.reshape(c, H // 2, 2, Wd // 2, 2).max(axis=(2, 4))
        elif t == "gap":
            x = x.mean(axis=(1, 2))
        elif t == "linear":
            w = W[L["w"]:L["w"] + L["out"] * L["in"]].reshape(L["out"], L["in"])
            x = w @ x + W[L["b"]:L["b"] + L["out"]]
    return np.concatenate(feats), int(np.argmax(x))


CONDITIONS = [
    ("aucune", "correct"), ("gris", "correct"), ("flou", "correct"), ("bruit", "correct"),
    ("rotation", "correct"), ("inverse", "correct"),
    ("aucune", "sans_normalisation"), ("aucune", "0_255"), ("aucune", "bgr"),
]


def prep(img: np.ndarray, mode: str, mean: np.ndarray, std: np.ndarray) -> np.ndarray:
    if mode == "sans_normalisation":
        x = img
    elif mode == "0_255":
        x = (img * 255 - mean) / std
    elif mode == "bgr":
        x = (img[..., ::-1] - mean) / std
    else:
        x = (img - mean) / std
    return x.transpose(2, 0, 1).astype(np.float32)


def main(parquet: str) -> None:
    meta = json.loads((MODEL / "cifar_vgg.json").read_text())
    W = np.fromfile(MODEL / "cifar_vgg.bin", dtype=np.float32)
    mean, std = np.array(meta["mean"]), np.array(meta["std"])
    t = pq.read_table(parquet).to_pandas()
    imgcol = [c for c in t.columns if "im" in c][0]
    labcol = [c for c in t.columns if "label" in c][0]
    picked: list[list[int]] = [[] for _ in range(10)]
    for i in range(START, len(t)):
        y = int(t[labcol][i])
        if len(picked[y]) < PER_CLASS:
            picked[y].append(i)
        if all(len(p) == PER_CLASS for p in picked):
            break
    order = [i for p in picked for i in p]
    imgs = [np.array(Image.open(io.BytesIO(t[imgcol][i]["bytes"])).convert("RGB"), np.float64) / 255 for i in order]
    labels = [int(t[labcol][i]) for i in order]

    sheet = np.zeros((32 * 20, 32 * 20, 3), np.uint8)
    for n, img in enumerate(imgs):
        r, c = divmod(n, 20)
        sheet[r * 32:(r + 1) * 32, c * 32:(c + 1) * 32] = np.round(img * 255).astype(np.uint8)
    Image.fromarray(sheet).save(OUT / "cifar_transfer.webp", lossless=True, method=6)

    blob = bytearray()
    conds = []
    for kind, mode in CONDITIONS:
        F, preds = [], []
        for n, img in enumerate(imgs):
            f, p = forward(meta, W, prep(transform(img, kind, n), mode, mean, std))
            F.append(f)
            preds.append(p)
        F = np.array(F)
        lo, hi = F.min(axis=0), F.max(axis=0)
        q = np.round((F - lo) / np.maximum(hi - lo, 1e-9) * 255).astype(np.uint8)
        blob += q.tobytes()
        acc = float(np.mean(np.array(preds) == np.array(labels)))
        conds.append({"transform": kind, "prep": mode, "lo": [round(float(v), 5) for v in lo],
                      "hi": [round(float(v), 5) for v in hi], "head": preds, "head_acc": round(acc, 4)})
        print(f"{kind:>9} {mode:>18}: own head accuracy {acc:.3f}")
    (OUT / "cifar_transfer.bin").write_bytes(bytes(blob))
    (OUT / "cifar_transfer.json").write_text(json.dumps({
        "source": "CIFAR-10, jeu de test (Krizhevsky, 2009), images "
                  f"{START} et suivantes, {PER_CLASS} par classe ; features du VGG du mini-projet MP5 (workbookIA)",
        "model_sha256": hashlib.sha256(CHECKPOINT.read_bytes()).hexdigest(),
        "per_class": PER_CLASS, "cols": 20, "dims": [16, 32, 64], "labels": labels, "test_index": order,
        "conditions": conds}, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
