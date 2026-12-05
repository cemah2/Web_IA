#!/usr/bin/env python3
"""Extract the content of workbookIA and workbookMaths into the data files of the site.

Reads the two workbooks (git submodules in ``workbooks/``, never modified) and writes:

* ``src/data/generated/*.json``: chapters, common order, parts, glossary, explorers, projects, notions graph;
* ``public/data/*.json``: the large files fetched by the browser (flashcards, search of the glossary);
* ``public/wb/``: the figures, animations, chapter maps, posters and explorers copied from the workbooks.

    python3 scripts/extract.py            # default paths
    python3 scripts/extract.py --ia PATH --maths PATH
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import runpy
import shutil
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GH = {"ia": "https://github.com/cemah2/workbookIA", "maths": "https://github.com/cemah2/workbookMaths"}
COLAB = {"ia": "https://colab.research.google.com/github/cemah2/workbookIA/blob/main",
         "maths": "https://colab.research.google.com/github/cemah2/workbookMaths/blob/main"}

IA_ORDER = ["0A", "0B", "1", "2", "3", "4", "5", "6", "CP1", "7", "8", "9", "10", "11", "CP2",
            "12", "13", "14", "15", "CP3", "16", "17", "18", "19", "20", "CP4",
            "21", "22", "23", "24", "CP5", "25", "26", "27", "28", "29", "CP6",
            "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10", "B11", "PF"]
IA_PART_TITLES = {"0": "Prérequis", "I": "Fondations", "II": "Concepts", "III": "ML classique", "IV": "Réseaux",
                  "V": "Architectures", "VI": "Génératif et RL", "VII": "Bonus", "fin": "Fin"}

# Sections of a fiche that are not part of its content plan.
META_H2 = re.compile(r"^(Feuille de route|Objectifs|L'essentiel|Comment utiliser|Guide de lecture|Pour aller plus loin|"
                     r"Liens avec|Les pièges|Annexe|Lecture d'origine|Ce que tu|Quel exercice|Lire les formules|"
                     r"Bilan|Et maintenant|Mini-glossaire|Glossaire|Références|Sources)", re.I)


def slug(cid: str) -> str:
    return cid.lower()


def read(p: Path) -> str:
    return p.read_text(encoding="utf-8") if p.exists() else ""


# ---------------------------------------------------------------- fiches

def section(md: str, title_re: str) -> str:
    """Body of the first ``## <title>`` section, until the next ``## `` heading or a ``---`` rule."""
    m = re.search(rf"^## {title_re}.*$", md, re.M)
    if not m:
        return ""
    rest = md[m.end():]
    end = re.search(r"^(## |---\s*$)", rest, re.M)
    return (rest[:end.start()] if end else rest).strip()


def strip_details(md: str) -> str:
    return re.sub(r"<details>.*?</details>", "", md, flags=re.S)


def parse_fiche(md: str) -> dict:
    out: dict = {}
    m = re.search(r"^> \*\*Ce que tu sauras faire\.\*\*\s*(.+?)(?:\n\n|\n(?!>))", md, re.M | re.S)
    out["skills"] = re.sub(r"\n>\s?", " ", m.group(1)).strip() if m else ""
    out["essentiel"] = strip_details(section(md, r"L'essentiel"))
    out["pieges"] = strip_details(section(md, r"Les pièges"))
    plan = []
    for h in re.findall(r"^## (.+)$", md, re.M):
        h = h.strip()
        if META_H2.match(h):
            continue
        h = re.sub(r"\s*[⏩⚠️🔗]+\s*$", "", h).strip()
        plan.append(h)
    out["plan"] = plan
    out["mental"] = [re.sub(r"^🧭 \*\*Image mentale\.\*\*\s*", "", p).strip()
                     for p in re.findall(r"^🧭 \*\*Image mentale\.\*\*.*$", md, re.M)]
    t = re.search(r"\*\*Temps total estimé\*\*\s*\|\s*≈\s*([\d,]+)\s*h", md)
    out["hours"] = float(t.group(1).replace(",", ".")) if t else None
    figs = []
    for alt, src in re.findall(r"!\[([^\]]*)\]\((figures/[^)\s]+)\)", md):
        if src not in [f["src"] for f in figs]:
            figs.append({"src": src, "alt": alt.strip()})
    out["figures"] = figs
    return out


def copy_figures(chapter_dir: Path, figs: list[dict], dest: Path) -> list[dict]:
    kept = []
    for f in figs:
        src = chapter_dir / f["src"]
        if not src.exists():
            continue
        target = dest / Path(f["src"]).name
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists() or target.stat().st_mtime < src.stat().st_mtime:
            shutil.copy2(src, target)
        name = Path(f["src"]).name
        kept.append({"file": name, "alt": f["alt"], "anim": name.endswith(".gif"),
                     "map": name.startswith("carte_chapitre")})
    return kept


# ---------------------------------------------------------------- workbookIA

def load_ia(ia: Path, wb_out: Path) -> dict[str, dict]:
    data = ia / "docs" / "syllabus" / "data"
    chapters: dict[str, dict] = {}
    for p in sorted(data.glob("ch*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        cid = d["id"]
        cdir = ia / "chapitres" / d["dir"]
        fiche = read(cdir / "01_fiche.md")
        f = parse_fiche(fiche)
        figs = copy_figures(cdir, f.pop("figures"), wb_out / "ia" / slug(cid))
        ex = d.get("exercises", [])
        types = Counter(e.get("type", "?") for e in ex)
        minutes = sum(int(e.get("minutes") or 0) for e in ex)
        tracks = Counter(t for e in ex for t in e.get("tracks", []))
        chapters[cid] = {
            "key": f"ia-{slug(cid)}", "repo": "ia", "id": cid, "slug": slug(cid), "kind": "chapter",
            "title": d["title"], "part": d["part"], "partTitle": IA_PART_TITLES.get(d["part"], d["part"]),
            "summary": d.get("summary", ""), "objectives": d.get("objectives", []),
            "concepts": d.get("concepts", []), "formulas": d.get("formulas", []),
            "teaches": d.get("teaches", []),
            "requires": [{"notion": r["notion"], "from": r["from"]} for r in d.get("requires", [])],
            "book": d.get("book") or {}, "papers": d.get("papers", []),
            "interview": d.get("interview_themes", []), "proSkill": d.get("pro_skill", ""),
            "library": [{"file": m.get("file"), "purpose": m.get("purpose", "")[:400],
                         "functions": [fn.get("name") if isinstance(fn, dict) else fn
                                       for fn in m.get("functions", [])][:20]}
                        for m in d.get("mylearn", [])],
            "libraryName": "mylearn",
            "exercises": {"total": len(ex), "minutes": minutes, "types": dict(types.most_common()),
                          "tracks": dict(tracks)},
            "flashcards": d.get("flashcards", 0), "readingMinutes": d.get("reading_minutes", 0),
            "hours": f["hours"] or round((minutes + (d.get("reading_minutes") or 0)) / 60, 1),
            "skills": f["skills"], "essentiel": f["essentiel"], "pieges": f["pieges"], "plan": f["plan"],
            "mental": f["mental"], "figures": figs, "dir": f"chapitres/{d['dir']}",
            "github": f"{GH['ia']}/blob/main/chapitres/{d['dir']}/01_fiche.md",
            "githubDir": f"{GH['ia']}/tree/main/chapitres/{d['dir']}",
            "colab": f"{COLAB['ia']}/chapitres/{d['dir']}/03_notebook.ipynb",
        }
    return chapters


def load_ia_checkpoints(ia: Path) -> dict[str, dict]:
    out = {}
    for p in sorted((ia / "docs" / "syllabus" / "data").glob("[cp][pf]*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        mp = d.get("miniproject") or {}
        out[d["id"]] = {"id": d["id"], "title": d["title"], "part": d.get("part"),
                        "objectives": d.get("objectives", []), "chapters": d.get("chapters", []),
                        "miniproject": mp if isinstance(mp, dict) else {"title": str(mp)},
                        "github": f"{GH['ia']}/tree/main/{d['dir']}"}
    return out


# ---------------------------------------------------------------- workbookMaths

def load_maths(mp: Path, wb_out: Path) -> tuple[dict[str, dict], list[tuple[str, str]], dict]:
    wch = runpy.run_path(str(mp / "src" / "wbm" / "chapters.py"))
    titles, parts = wch["TITLES"], wch["PARTS"]
    ia_of = wch["ia_chapter_of"]
    chapters: dict[str, dict] = {}
    for name in ["partie_0.py", "partie_1.py", "partie_2.py", "partie_3.py", "partie_4.py", "partie_5.py",
                 "partie_6.py", "partie_7.py", "fin.py"]:
        p = mp / "docs" / "syllabus" / "data" / name
        if not p.exists():
            continue
        for raw in runpy.run_path(str(p))["CHAPTERS"]:
            cid = raw["id"]
            ddir = raw.get("dir", "")
            if not ddir or cid.startswith("CP") or cid in ("POS", "PS"):
                kind = "checkpoint" if cid.startswith("CP") else "special"
            else:
                kind = "chapter"
            cdir = mp / "chapitres" / ddir
            fiche = read(cdir / "01_fiche.md") if kind == "chapter" else ""
            f = parse_fiche(fiche) if fiche else {"skills": "", "essentiel": "", "pieges": "", "plan": [],
                                                   "mental": [], "hours": None, "figures": []}
            figs = copy_figures(cdir, f.pop("figures"), wb_out / "maths" / slug(cid)) if fiche else []
            ex = raw.get("exercises", [])
            types = Counter(e[1] for e in ex)
            minutes = sum(int(e[3] or 0) for e in ex)
            mym = raw.get("mymath") or {}
            sections = [s[1] if isinstance(s, (list, tuple)) else s for s in raw.get("sections", [])]
            chapters[cid] = {
                "key": f"maths-{slug(cid)}", "repo": "maths", "id": cid, "slug": slug(cid), "kind": kind,
                "title": titles.get(cid, cid), "part": parts.get(cid, "?"),
                "partTitle": wch["PART_TITLES"].get(parts.get(cid, ""), ""),
                "summary": raw.get("summary", ""), "objectives": raw.get("objectives", []),
                "concepts": [], "formulas": [], "teaches": raw.get("teaches", []),
                "requires": [{"notion": r[0], "from": r[1]} for r in raw.get("requires", [])
                             if isinstance(r, (list, tuple)) and len(r) == 2],
                "mml": raw.get("mml", []), "sections": sections,
                "library": [{"file": mym.get("module"), "purpose": "", "functions": mym.get("functions", [])}]
                if mym else [],
                "libraryName": "mymath",
                "exercises": {"total": len(ex), "minutes": minutes, "types": dict(types.most_common()),
                              "tracks": {"essentiel": sum(1 for e in ex if "E" in (e[6] if len(e) > 6 else "").split())}},
                "flashcards": raw.get("flashcards", 0), "readingMinutes": raw.get("reading_minutes", 0),
                "hours": raw.get("hours") or f["hours"],
                "prepares": ia_of(cid),
                "skills": f["skills"], "essentiel": f["essentiel"], "pieges": f["pieges"],
                "plan": f["plan"] or sections, "mental": f["mental"], "figures": figs,
                "dir": f"chapitres/{ddir}" if kind == "chapter" else ddir,
                "github": (f"{GH['maths']}/blob/main/chapitres/{ddir}/01_fiche.md" if kind == "chapter"
                           else f"{GH['maths']}/tree/main/{ddir}"),
                "githubDir": f"{GH['maths']}/tree/main/" + (f"chapitres/{ddir}" if kind == "chapter" else ddir),
                "colab": (f"{COLAB['maths']}/chapitres/{ddir}/03_notebook.ipynb" if kind == "chapter" else ""),
            }
    order = wch["common_order"]()
    meta = {"partTitles": wch["PART_TITLES"]}
    return chapters, order, meta


# ---------------------------------------------------------------- annexes

def md_table_rows(md: str) -> list[list[str]]:
    rows = []
    for line in md.splitlines():
        if not line.startswith("|") or re.match(r"^\|[\s:|-]+\|?$", line):
            continue
        cells = [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
        rows.append(cells)
    return rows


def load_glossary(ia: Path, mp: Path) -> list[dict]:
    out = []
    md = read(ia / "annexes" / "glossaire.md")
    for cells in md_table_rows(md):
        if len(cells) < 4 or cells[0] in ("Retenu", "Français", "Terme"):
            continue
        if cells[0].startswith("**") and cells[0].endswith("**") and not cells[1]:
            continue
        out.append({"term": cells[0], "other": cells[1], "def": cells[2], "ch": cells[3], "repo": "ia"})
    for p in sorted((mp / "annexes").glob("glossaire_*.md")):
        if p.name == "glossaire_visuel.md":
            continue
        for cells in md_table_rows(read(p)):
            if len(cells) < 4 or cells[0] in ("Français",):
                continue
            out.append({"term": cells[0], "other": cells[1], "def": cells[2], "ch": cells[3], "repo": "maths"})
    return out


def load_visual_glossary(mp: Path, wb_out: Path) -> list[dict]:
    md = read(mp / "annexes" / "glossaire_visuel.md")
    out = []
    dest = wb_out / "maths" / "glossaire"
    dest.mkdir(parents=True, exist_ok=True)
    for cells in md_table_rows(md):
        img = re.search(r"\((glossaire/[^)]+\.svg)\)", " ".join(cells))
        if not img:
            continue
        src = mp / "annexes" / img.group(1)
        if src.exists():
            shutil.copy2(src, dest / src.name)
        texts = [c for c in cells if "glossaire/" not in c]
        out.append({"svg": src.name, "cells": texts})
    return out


def load_flashcards(ia: Path, mp: Path, chapters: dict) -> list[dict]:
    cards = []
    for repo, base in (("ia", ia), ("maths", mp)):
        for c in chapters.values():
            if c["repo"] != repo or c["kind"] != "chapter":
                continue
            p = base / c["dir"] / "flashcards.csv"
            if not p.exists():
                continue
            text = p.read_text(encoding="utf-8")
            for row in csv.DictReader(io.StringIO(text), delimiter=";"):
                if not row.get("front"):
                    continue
                cards.append({"id": f"{c['key']}-" + hashlib.md5(row["front"].encode("utf-8")).hexdigest()[:10], "ch": c["key"], "front": row["front"],
                              "back": row.get("back", ""), "tags": row.get("tags", "")})
    return cards


def load_explorers(mp: Path, wb_out: Path, chapters: dict) -> list[dict]:
    vis = mp / "visuels"
    md = read(vis / "README.md")
    dest = wb_out / "maths" / "visuels"
    dest.mkdir(parents=True, exist_ok=True)
    dir_to_key = {c["dir"].split("/")[-1]: c["key"] for c in chapters.values() if c["repo"] == "maths"}
    out = []
    for cells in md_table_rows(md):
        m = re.match(r"\[`([\w-]+)\.html`\]\([^)]+\)\s*·\s*\*\*(.+?)\*\*", cells[0]) if cells else None
        if not m or len(cells) < 3:
            continue
        name, title = m.group(1), m.group(2)
        chs = [dir_to_key.get(d) for d in re.findall(r"chapitres/([\w-]+)/01_fiche\.md", cells[2])]
        out.append({"name": name, "title": title, "what": cells[1], "chapters": [c for c in chs if c]})
        src = vis / f"{name}.html"
        if src.exists():
            html = src.read_text(encoding="utf-8")
            html = re.sub(r'href="\.\./([^"]+)"', lambda mm: f'href="{GH["maths"]}/blob/main/{mm.group(1)}" target="_blank"', html)
            (dest / f"{name}.html").write_text(html, encoding="utf-8")
    for svg in (vis / "cartes").glob("*.svg"):
        (dest / "cartes").mkdir(exist_ok=True)
        shutil.copy2(svg, dest / "cartes" / svg.name)
    return out


def load_projects(ia: Path, wb_out: Path) -> list[dict]:
    out = []
    for d in sorted((ia / "projets").glob("partie_*")):
        readme = read(d / "README.md")
        title = re.search(r"^# (.+)$", readme, re.M)
        intro = ""
        body = readme[title.end():] if title else readme
        for para in re.split(r"\n\s*\n", body):
            para = para.strip()
            if para and not para.startswith(("#", "|", ">", "!", "```", "<")):
                intro = para
                break
        sol = d / "solution"
        figs = []
        if (sol / "figures").exists():
            dest = wb_out / "ia" / "projets" / d.name
            dest.mkdir(parents=True, exist_ok=True)
            for f in sorted((sol / "figures").iterdir()):
                if f.suffix in (".png", ".gif", ".svg"):
                    shutil.copy2(f, dest / f.name)
                    figs.append(f.name)
        results = {}
        for rname in ("results.json", "results_rapide.json"):
            if (sol / rname).exists():
                try:
                    results = json.loads(read(sol / rname))
                    break
                except json.JSONDecodeError:
                    pass
        runs = []
        if (sol / "runs.csv").exists():
            runs = list(csv.DictReader(io.StringIO(read(sol / "runs.csv"))))
        out.append({"slug": d.name, "title": title.group(1).strip() if title else d.name, "intro": intro,
                    "figures": figs, "results": results, "runs": runs,
                    "github": f"{GH['ia']}/tree/main/projets/{d.name}"})
    return out


def copy_images(ia: Path, wb_out: Path) -> list[str]:
    dest = wb_out / "ia" / "images"
    dest.mkdir(parents=True, exist_ok=True)
    names = []
    for p in sorted((ia / "data" / "images").glob("*")):
        if p.suffix.lower() in (".jpg", ".jpeg", ".png"):
            shutil.copy2(p, dest / p.name)
            names.append(p.name)
    return names


def copy_posters(ia: Path, wb_out: Path) -> list[str]:
    dest = wb_out / "ia" / "posters"
    dest.mkdir(parents=True, exist_ok=True)
    names = []
    for p in sorted((ia / "annexes" / "posters").glob("partie_*.svg")):
        shutil.copy2(p, dest / p.name)
        names.append(p.name)
    for p in (ia / "annexes" / "figures").glob("*"):
        (wb_out / "ia" / "annexes").mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, wb_out / "ia" / "annexes" / p.name)
    return names


# ---------------------------------------------------------------- order and graph

def common_order(maths_order: list[tuple[str, str]]) -> list[dict]:
    order = [{"repo": "maths" if w == "maths" else "ia", "id": cid} for w, cid in maths_order]
    present = {(o["repo"], o["id"]) for o in order}
    # workbookIA bonus chapters added after the snapshot of workbookMaths: before the final project.
    pf = next(i for i, o in enumerate(order) if o == {"repo": "ia", "id": "PF"})
    extra = [{"repo": "ia", "id": c} for c in IA_ORDER if c.startswith("B") and ("ia", c) not in present]
    ps = next((i for i, o in enumerate(order) if o == {"repo": "maths", "id": "PS"}), pf)
    order[ps:ps] = extra
    return order


def notions_graph(chapters: dict) -> dict:
    nodes, links = [], []
    keys = {}
    for c in chapters.values():
        if c["kind"] != "chapter":
            continue
        keys[(c["repo"], c["id"])] = c["key"]
        nodes.append({"id": c["key"], "label": f"{c['id']} · {c['title']}", "repo": c["repo"], "part": c["part"],
                      "type": "chapter", "teaches": c["teaches"][:40]})
    seen = set()
    for c in chapters.values():
        if c["kind"] != "chapter":
            continue
        for r in c["requires"]:
            src = r["from"]
            repo = c["repo"]
            if (repo, src) not in keys:
                other = "maths" if repo == "ia" else "ia"
                if (other, src) in keys:
                    repo = other
                else:
                    continue
            a, b = keys[(repo, src)], c["key"]
            if a == b or (a, b) in seen:
                continue
            seen.add((a, b))
            links.append({"source": a, "target": b, "notion": r["notion"][:140]})
    # maths chapter -> the workbookIA chapter it prepares
    for c in chapters.values():
        if c["repo"] == "maths" and c["kind"] == "chapter" and c.get("prepares"):
            t = keys.get(("ia", c["prepares"]))
            if t and (c["key"], t) not in seen:
                links.append({"source": c["key"], "target": t, "notion": "prépare", "prepares": True})
    return {"nodes": nodes, "links": links}


EX_RE = re.compile(r"^#{2,4}\s*Ex\s+([0-9A-Za-z][\w.]*)\s+[—-]\s+(.+)$")
TYPE_EMOJIS = "🧠📦✏️💼🔁🔨🔮🔬🧮🗣️⚖️📄🛠️🐛🏆🎨∂📈🎛️📝🧪🔍🧩"


def notebook_exercises(nb_path: Path, colab: str) -> list[dict]:
    """The exercises of a chapter notebook, in order: id, title, type, stars, minutes and a Colab link to the cell."""
    if not nb_path.exists():
        return []
    try:
        nb = json.loads(nb_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []
    out = []
    for cell in nb.get("cells", []):
        if cell.get("cell_type") != "markdown":
            continue
        first = "".join(cell.get("source", [])).split("\n", 1)[0].strip()
        m = EX_RE.match(first)
        if not m:
            continue
        rest = m.group(2)
        stars = rest.count("★")
        mins = re.search(r"⏱️?\s*(\d+)\s*min", rest)
        # the title ends where the type emoji, the stars or the time begin
        cut = len(rest)
        for i, ch in enumerate(rest):
            if (ch in TYPE_EMOJIS and ch not in "∂") or ch in "★⏱" or (ch == "∂" and i > 0 and rest[i - 1] == " " and (i + 1 == len(rest) or rest[i + 1] == " ")):
                cut = i
                break
        title = rest[:cut].strip()
        kind = rest[cut:].strip().split()[0] if cut < len(rest) and rest[cut] not in "★⏱" else ""
        cid = cell.get("id", "")
        out.append({"id": m.group(1), "title": title, "type": kind, "stars": stars,
                    "minutes": int(mins.group(1)) if mins else None,
                    "url": colab + (f"#scrollTo={cid}" if cid else "")})
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ia", default=str(ROOT / "workbooks" / "workbookIA"))
    ap.add_argument("--maths", default=str(ROOT / "workbooks" / "workbookMaths"))
    args = ap.parse_args()
    ia, mp = Path(args.ia), Path(args.maths)
    if not (ia / "docs").exists() or not (mp / "docs").exists():
        print("Workbooks introuvables : lance `git submodule update --init --depth 1`.", file=sys.stderr)
        return 1
    gen = ROOT / "src" / "data" / "generated"
    pub = ROOT / "public" / "data"
    wb_out = ROOT / "public" / "wb"
    for d in (gen, pub, wb_out):
        d.mkdir(parents=True, exist_ok=True)

    ia_ch = load_ia(ia, wb_out)
    m_ch, m_order, m_meta = load_maths(mp, wb_out)
    chapters = {**{c["key"]: c for c in ia_ch.values()}, **{c["key"]: c for c in m_ch.values()}}

    order = common_order(m_order)
    # The maths chapters that prepare each workbookIA chapter.
    for c in m_ch.values():
        if c["kind"] == "chapter" and c.get("prepares") and ("ia-" + slug(c["prepares"])) in chapters:
            chapters["ia-" + slug(c["prepares"])].setdefault("mathsBefore", []).append(c["key"])
    for i, o in enumerate(order):
        k = f"{o['repo']}-{slug(o['id'])}"
        if k in chapters:
            chapters[k]["rank"] = i

    checkpoints = load_ia_checkpoints(ia)
    explorers = load_explorers(mp, wb_out, chapters)
    for e in explorers:
        for k in e["chapters"]:
            chapters[k].setdefault("explorers", []).append(e["name"])
    glossary = load_glossary(ia, mp)
    visual_glossary = load_visual_glossary(mp, wb_out)
    flashcards = load_flashcards(ia, mp, chapters)
    projects = load_projects(ia, wb_out)
    posters = copy_posters(ia, wb_out)
    images = copy_images(ia, wb_out)
    graph = notions_graph(chapters)

    formulaires = {
        "ia": read(ia / "annexes" / "formulaire.md"),
        "maths": "\n\n".join(read(mp / "annexes" / n) for n in
                             ["formulaire_parties_0_a_2.md", "formulaire_parties_3_a_5.md",
                              "formulaire_partie_6.md", "formulaire_partie_7.md"]),
    }
    commits = {}
    for name, path in (("ia", ia), ("maths", mp)):
        head = path / ".git"
        commits[name] = ""
        try:
            import subprocess
            commits[name] = subprocess.run(["git", "-C", str(path), "log", "-1", "--format=%h %cs"],
                                           capture_output=True, text=True, check=True).stdout.strip()
        except Exception:  # noqa: BLE001
            pass

    def dump(path: Path, obj) -> None:
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    exercises = {}
    for c in chapters.values():
        if c.get("kind") == "chapter" and c.get("colab"):
            base = ia if c["repo"] == "ia" else mp
            exercises[c["key"]] = notebook_exercises(base / c["dir"] / "03_notebook.ipynb", c["colab"])
    dump(gen / "exercises.json", exercises)
    dump(gen / "chapters.json", list(chapters.values()))
    dump(gen / "order.json", order)
    dump(gen / "checkpoints.json", checkpoints)
    dump(gen / "explorers.json", explorers)
    dump(gen / "glossary.json", glossary)
    dump(gen / "visual_glossary.json", visual_glossary)
    dump(gen / "projects.json", projects)
    dump(gen / "graph.json", graph)
    dump(gen / "formulaires.json", formulaires)
    dump(gen / "meta.json", {"iaPartTitles": IA_PART_TITLES, "mathsPartTitles": m_meta["partTitles"],
                             "posters": posters, "images": images, "commits": commits,
                             "counts": {"chapters": sum(1 for c in chapters.values() if c["kind"] == "chapter"),
                                        "flashcards": len(flashcards), "glossary": len(glossary),
                                        "explorers": len(explorers),
                                        "exercises": sum(c["exercises"]["total"] for c in chapters.values()),
                                        "figures": sum(len(c["figures"]) for c in chapters.values())}})
    dump(pub / "flashcards.json", flashcards)
    dump(pub / "graph.json", graph)
    n_ch = sum(1 for c in chapters.values() if c["kind"] == "chapter")
    print(f"{n_ch} chapitres, {len(order)} étapes, {len(glossary)} termes, {len(flashcards)} flashcards, "
          f"{len(explorers)} explorateurs, {len(projects)} projets, {len(graph['links'])} liens de prérequis")
    return 0


if __name__ == "__main__":
    sys.exit(main())
