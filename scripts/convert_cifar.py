#!/usr/bin/env python3
"""Convert the CIFAR-10 model of workbookIA (projets/partie_5_classifieur_cifar10/solution/model.pt) for the browser.

PyTorch is not needed: the checkpoint is a zip of a pickle whose tensors point to raw little-endian storages; a
restricted unpickler rebuilds them as NumPy arrays. BatchNorm layers are folded into the preceding convolution
(w' = w·γ/√(σ²+ε), b' = β − μ·γ/√(σ²+ε)) so the browser only computes convolutions, ReLU, max-pooling, a global
average and a linear layer. Output: public/wb/models/cifar_vgg.json (architecture, normalisation, classes, offsets)
and cifar_vgg.bin (float32 weights).
"""

from __future__ import annotations

import json
import pickle
import sys
import zipfile
from collections import OrderedDict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOL = ROOT / "workbooks" / "workbookIA" / "projets" / "partie_5_classifieur_cifar10" / "solution"
OUT = ROOT / "public" / "wb" / "models"

DTYPES = {"FloatStorage": np.float32, "DoubleStorage": np.float64, "HalfStorage": np.float16,
          "LongStorage": np.int64, "IntStorage": np.int32, "BoolStorage": np.bool_, "ByteStorage": np.uint8}


class _Storage:
    def __init__(self, name):
        self.name = name


def load_state_dict(path: Path) -> dict[str, np.ndarray]:
    z = zipfile.ZipFile(path)
    prefix = z.namelist()[0].split("/")[0]
    raw = z.read(f"{prefix}/data.pkl")

    def rebuild_tensor(storage, offset, size, stride, *args):
        arr, = storage
        if not size:
            return arr[offset:offset + 1].reshape(())
        itemsize = arr.itemsize
        return np.lib.stride_tricks.as_strided(arr[offset:], shape=tuple(size),
                                               strides=tuple(s * itemsize for s in stride)).copy()

    class U(pickle.Unpickler):
        def find_class(self, module, name):
            if module == "torch._utils" and name == "_rebuild_tensor_v2":
                return rebuild_tensor
            if module == "torch._utils" and name == "_rebuild_parameter":
                return lambda data, requires_grad, hooks: data
            if module == "torch" and name in DTYPES:
                return _Storage(name)
            if module == "collections" and name == "OrderedDict":
                return OrderedDict
            if module == "torch" and name == "device":
                return lambda *a: None
            raise pickle.UnpicklingError(f"refused {module}.{name}")

        def persistent_load(self, pid):
            _, stype, key, _location, _numel = pid
            dtype = DTYPES[stype.name if isinstance(stype, _Storage) else str(stype)]
            buf = z.read(f"{prefix}/data/{key}")
            return (np.frombuffer(buf, dtype=dtype),)

    obj = U(__import__("io").BytesIO(raw)).load()
    if isinstance(obj, dict) and "state_dict" in obj:
        obj = obj["state_dict"]
    return {k: np.asarray(v) for k, v in obj.items()}


def main() -> int:
    pt, meta_path = SOL / "model.pt", SOL / "model.json"
    if not pt.exists():
        print("model.pt introuvable : le lab CIFAR sera désactivé.", file=sys.stderr)
        return 0
    sd = load_state_dict(pt)
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    cfg = meta.get("config", {})
    if cfg.get("arch") != "vgg":
        print(f"architecture {cfg.get('arch')} non gérée par le lab", file=sys.stderr)
        return 0
    keys = list(sd.keys())
    # Sequential: conv (4-D weight), followed by a BatchNorm (running_mean), ...; then the final linear layer.
    layers, blobs, offset = [], [], 0

    def put(a: np.ndarray) -> int:
        nonlocal offset
        a = np.ascontiguousarray(a, dtype=np.float32)
        blobs.append(a.tobytes())
        o = offset
        offset += a.size
        return o

    idx = sorted({int(k.split(".")[0]) for k in keys if k.split(".")[0].isdigit()})
    by = {i: {k.split(".", 1)[1]: v for k, v in sd.items() if k.split(".")[0] == str(i)} for i in idx}
    widths = cfg.get("widths", [16, 32, 64])
    i = 0
    convs_in_stage, stage = 0, 0
    while i < len(idx):
        p = by[idx[i]]
        if "weight" in p and p["weight"].ndim == 4:
            w = p["weight"].astype(np.float64)
            b = p.get("bias", np.zeros(w.shape[0])).astype(np.float64)
            nxt = by.get(idx[i + 1]) if i + 1 < len(idx) else None
            if nxt and "running_mean" in nxt:
                g, beta, mu, var = nxt["weight"], nxt["bias"], nxt["running_mean"], nxt["running_var"]
                s = g / np.sqrt(var + 1e-5)
                w = w * s[:, None, None, None]
                b = (b - mu) * s + beta
                i += 1
            layers.append({"type": "conv", "cout": int(w.shape[0]), "cin": int(w.shape[1]), "k": int(w.shape[2]),
                           "w": put(w), "b": put(b), "stage": stage})
            layers.append({"type": "relu"})
            convs_in_stage += 1
            if convs_in_stage == 2:
                convs_in_stage = 0
                if stage < len(widths) - 1:
                    layers.append({"type": "maxpool"})
                stage += 1
        elif "weight" in p and p["weight"].ndim == 2:
            layers.append({"type": "gap"})
            layers.append({"type": "linear", "out": int(p["weight"].shape[0]), "in": int(p["weight"].shape[1]),
                           "w": put(p["weight"]), "b": put(p["bias"])})
        i += 1
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "cifar_vgg.bin").write_bytes(b"".join(blobs))
    (OUT / "cifar_vgg.json").write_text(json.dumps({
        "layers": layers, "mean": meta["mean"], "std": meta["std"], "classes": meta["classes"],
        "metrics": meta.get("metrics", {}), "date": meta.get("date"), "config": cfg, "floats": offset,
    }, ensure_ascii=False), encoding="utf-8")
    print(f"modèle CIFAR converti : {len([l for l in layers if l['type'] == 'conv'])} convolutions, {offset} poids")
    return 0


if __name__ == "__main__":
    sys.exit(main())
