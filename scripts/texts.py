#!/usr/bin/env python3
"""Text resources for the labs, from the two public-domain novels of workbookIA (data/text/):

* langid.json: character-trigram counts per language (French: Verne, English: Conan Doyle), the material of a
  naive Bayes language detector like the one of mini-project MP1 (the classifier itself runs in the browser);
* rag_corpus.json: paragraphs of both novels, the documents of the semantic-search lab;
* lm_texts.json: both novels, lower-cased with a small alphabet, split into a training part and a held-out end
  (the material of the character n-gram language model lab);
* the SQLite database of chapter B10, copied for the SQL lab.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IA = ROOT / "workbooks" / "workbookIA"
OUT = ROOT / "public" / "wb" / "pre"


def body(text: str) -> str:
    s = re.search(r"\*\*\* ?START OF.*?\*\*\*", text)
    e = re.search(r"\*\*\* ?END OF", text)
    return text[s.end() if s else 0: e.start() if e else len(text)]


def norm(t: str) -> str:
    t = t.lower().replace("’", "'")
    t = re.sub(r"[^a-zàâäçéèêëîïôöûùüÿœæ' ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def trigrams(t: str) -> Counter:
    c: Counter = Counter()
    for w in t.split(" "):
        w = f" {w} "
        for i in range(len(w) - 2):
            c[w[i:i + 3]] += 1
    return c


def paragraphs(text: str, lang: str, title: str, n: int) -> list[dict]:
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", body(text))]
    paras = [p for p in paras if 220 <= len(p) <= 700 and not p.isupper()]
    step = max(1, len(paras) // n)
    return [{"lang": lang, "book": title, "text": p} for p in paras[::step][:n]]


def lm_text(text: str) -> str:
    t = body(text).lower().replace("’", "'").replace("“", '"').replace("”", '"').replace("_", "")
    t = re.sub(r"[^a-zàâäçéèêëîïôöûùüÿœæ0-9 .,;:!?'\-\n]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    fr = (IA / "data" / "text" / "verne_tour_du_monde_pg800.txt").read_text(encoding="utf-8")
    en = (IA / "data" / "text" / "holmes_adventures_pg1661.txt").read_text(encoding="utf-8")
    model = {}
    for lang, txt in (("fr", fr), ("en", en)):
        c = trigrams(norm(body(txt)))
        model[lang] = {"total": sum(c.values()), "counts": dict(c.most_common(6000))}
    vocab = set(model["fr"]["counts"]) | set(model["en"]["counts"])
    model["vocab"] = len(vocab)
    (OUT / "langid.json").write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    docs = paragraphs(en, "en", "The Adventures of Sherlock Holmes", 120) + paragraphs(fr, "fr", "Le Tour du monde en quatre-vingts jours", 120)
    (OUT / "rag_corpus.json").write_text(json.dumps(docs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    books = []
    for key, lang, title, txt in (("holmes", "en", "The Adventures of Sherlock Holmes", en), ("verne", "fr", "Le Tour du monde en quatre-vingts jours", fr)):
        t = lm_text(txt)
        cut = int(len(t) * 0.9)
        books.append({"key": key, "lang": lang, "title": title, "train": t[max(0, cut - 300_000):cut], "test": t[cut:cut + 25_000]})
    (OUT / "lm_texts.json").write_text(json.dumps({"books": books}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    db = IA / "data" / "sql" / "workbook.sqlite"
    if db.exists():
        dest = ROOT / "public" / "wb" / "ia" / "sql"
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copy2(db, dest / "workbook.sqlite")
    print(f"langid : {model['vocab']} trigrammes ; corpus RAG : {len(docs)} paragraphes ; base SQL copiée")
    return 0


if __name__ == "__main__":
    sys.exit(main())
