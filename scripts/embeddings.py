#!/usr/bin/env python3
"""Word embeddings by counting, from the two public-domain novels of workbookIA (data/text/).

Cooccurrences in a ±4-word window → positive PMI (context distribution smoothed with α = 0.75) → truncated SVD
(U·Σ^½, 48 dimensions) → unit vectors; then a PCA to 3D for the galaxy view. Output: public/wb/embeddings/<corpus>.json.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TEXT = ROOT / "workbooks" / "workbookIA" / "data" / "text"
OUT = ROOT / "public" / "wb" / "embeddings"

STOP_FR = set("""a à afin ai aie aient ainsi alors après as au aucun aucune aujourd auprès aussi autant autre autres aux avaient
avais avait avant avec avez aviez avoir avons ayant c ça car ce ceci cela celle celles celui cependant certes ces cet cette ceux
chacun chaque chez ci comme comment d dans de des depuis dès donc dont du elle elles en encore entre es est et étaient étais était
étant été être eu eux fait faire fois fut furent fût ici il ils j jamais je jusqu jusque l la là le les leur leurs lors lui m ma
mais me même mêmes mes moi moins mon n ne ni non nos notre nous on ont ou où par parce pas peu peut plus pour pourquoi
puis qu quand que quel quelle quelles quels qui quoi s sa sans se sera serait ses si sien soi soit son sont sous sur t ta tandis
te tel telle tes toi ton tous tout toute toutes très tu un une vers voici voilà vos votre vous y avait-il dit fit
point bien rien toujours tant peut-être aussitôt cet là-bas déjà ceux-ci celui-ci cela fort deux trois quatre cinq six dix
cent mille premier première dernier dernière oui non monsieur mr quelque quelques autre être lequel laquelle lesquels donc
ainsi devait pouvait pourrait allait faisait voulait savait""".split())
STOP_EN = set("""a about above after again against all am an and any are as at be because been before being below between both but by
could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i
if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over
own same she should so some such than that the their theirs them themselves then there these they this those through to too under
until up very was we were what when where which while who whom why will with would you your yours yourself yourselves said upon
one may might must shall can could should us mr mrs miss very little well much never ever also yet still even though however
into back two three upon made make see come came went go know knew think thought say says tell told""".split())

CORPORA = {
    "verne": ("verne_tour_du_monde_pg800.txt", "fr", "Le Tour du monde en quatre-vingts jours (Jules Verne, 1872)"),
    "holmes": ("holmes_adventures_pg1661.txt", "en", "The Adventures of Sherlock Holmes (A. Conan Doyle, 1892)"),
}


def body(text: str) -> str:
    s = re.search(r"\*\*\* ?START OF.*?\*\*\*", text)
    e = re.search(r"\*\*\* ?END OF", text)
    return text[s.end() if s else 0: e.start() if e else len(text)]


def build(name: str) -> dict | None:
    fname, lang, title = CORPORA[name]
    p = TEXT / fname
    if not p.exists():
        return None
    words = re.findall(r"[a-zàâäçéèêëîïôöûùüÿœæ]+(?:[-'][a-zàâäçéèêëîïôöûùüÿœæ]+)*", body(p.read_text(encoding="utf-8")).lower())
    words = [w.split("'")[-1] for w in words]
    stop = STOP_FR if lang == "fr" else STOP_EN
    counts = Counter(words)
    vocab = [w for w, c in counts.most_common() if w not in stop and len(w) > 2 and c >= 6][:1400]
    ctx = [w for w, c in counts.most_common() if w not in stop and len(w) > 1][:4000]
    vi = {w: i for i, w in enumerate(vocab)}
    ci = {w: i for i, w in enumerate(ctx)}
    C = np.zeros((len(vocab), len(ctx)), dtype=np.float64)
    toks = [w for w in words if w not in stop]
    for k, w in enumerate(toks):
        i = vi.get(w)
        if i is None:
            continue
        for d in range(-4, 5):
            if d == 0 or not (0 <= k + d < len(toks)):
                continue
            j = ci.get(toks[k + d])
            if j is not None:
                C[i, j] += 1.0 / abs(d)
    total = C.sum()
    pw = C.sum(1, keepdims=True) / total
    pc = C.sum(0) ** 0.75
    pc = pc / pc.sum()
    with np.errstate(divide="ignore"):
        pmi = np.log((C / total) / (pw * pc[None, :]))
    ppmi = np.maximum(pmi, 0)
    ppmi[~np.isfinite(ppmi)] = 0
    U, S, _ = np.linalg.svd(ppmi, full_matrices=False)
    E = U[:, :48] * np.sqrt(S[:48])
    E /= np.linalg.norm(E, axis=1, keepdims=True) + 1e-9
    keep = 700
    X = E[:keep] - E[:keep].mean(0)
    _, _, Vt = np.linalg.svd(X, full_matrices=False)
    P = X @ Vt[:3].T
    P /= np.abs(P).max(0, keepdims=True)
    return {
        "title": title, "lang": lang, "tokens": len(words),
        "words": vocab[:keep], "freq": [int(counts[w]) for w in vocab[:keep]],
        "xyz": np.round(P * 3, 3).tolist(),
        "vec": np.round(E[:keep] * 100).astype(int).tolist(),
    }


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in CORPORA:
        d = build(name)
        if d:
            (OUT / f"{name}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            print(f"embeddings {name}: {len(d['words'])} mots, {d['tokens']} tokens")
    return 0


if __name__ == "__main__":
    sys.exit(main())
