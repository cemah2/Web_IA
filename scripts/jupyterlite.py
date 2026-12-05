#!/usr/bin/env python3
"""Builds public/jupyterlite/ (copied into dist/ by Astro): the workbookMaths exercise notebooks, runnable in the browser (JupyterLite, Pyodide kernel).

Only what the exercise notebooks need is copied from the read-only submodule: the notebooks (03_notebook.ipynb),
the exercise sheets and hints, the `wbm` helpers (answers are stored as hashes), the stubs of the learner's
library `mymath` (copied to mon_travail/mymath, where the notebooks look for it) and the light data.
Never the solutions (solutions/, 05_solutions.*), nor the reference implementation of mymath.

Usage: python3 scripts/jupyterlite.py   (needs jupyterlite-core and jupyterlite-pyodide-kernel)
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WBM = ROOT / "workbooks" / "workbookMaths"
LITE = ROOT / "build" / "jupyterlite"
CONTENTS = LITE / "contents"
OUT = ROOT / "public" / "jupyterlite"
DEST = CONTENTS / "workbookMaths"

FORBIDDEN = ("solution", "mymath_ref", "mes_reponses")
PACKAGES = ("scipy", "sympy", "sklearn", "pandas")  # Pyodide packages the tests may import

# Pyodide cannot start a process: `python -m pytest` (wbm.nbtools.run_pytest_group) runs in the kernel itself.
LITE_SHIM = '''"""Added by the Atlas for JupyterLite: Pyodide cannot start a process, so the notebooks'
`python -m pytest ...` runs inside the kernel. Not part of workbookMaths."""
import contextlib
import io
import os
import subprocess
import sys

_real_run = subprocess.run


def _forget_learner_code():
    for name in list(sys.modules):
        if name in ("mymath", "conftest") or name.startswith(("mymath.", "test_")):
            del sys.modules[name]


def _run(cmd, *args, cwd=None, env=None, **kwargs):
    if isinstance(cmd, (list, tuple)) and len(cmd) >= 3 and list(cmd[1:3]) == ["-m", "pytest"]:
        import pytest

        saved_env, saved_cwd = dict(os.environ), os.getcwd()
        out, err = io.StringIO(), io.StringIO()
        try:
            if env is not None:
                os.environ.clear()
                os.environ.update({k: str(v) for k, v in env.items()})
            if cwd is not None:
                os.chdir(cwd)
            sys.dont_write_bytecode = True
            _forget_learner_code()  # each run sees the code as it is now
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = pytest.main([str(a) for a in cmd[3:]] + ["--capture=sys", "-p", "no:cacheprovider"])
        finally:
            os.chdir(saved_cwd)
            os.environ.clear()
            os.environ.update(saved_env)
        return subprocess.CompletedProcess(cmd, int(code), out.getvalue(), err.getvalue())
    return _real_run(cmd, *args, cwd=cwd, env=env, **kwargs)


class _AbsentReference:
    """Stands for the reference library: attributes chain, a call raises MymathMissingError (⏳ in wbm.attempt)."""

    def __init__(self, error, where="mymath_ref"):
        self._error, self._where = error, where

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _AbsentReference(self._error, f"{self._where}.{name}")

    def __call__(self, *args, **kwargs):
        raise self._error(f"{self._where} : la référence n'est pas publiée dans la version navigateur")

    def __repr__(self):
        return f"<{self._where} : absent de la version navigateur>"


_NOTICE = ("ℹ️ Version navigateur de l'Atlas : la librairie de référence (les solutions) n'est pas publiée ici. "
           "Les vérifications qui comparent ton code à la référence ne tournent que sur Colab ou dans ton dépôt.")
_noticed = False


def install():
    subprocess.run = _run
    wbm = sys.modules["wbm"]
    impl = sys.modules["wbm.impl"]
    original = impl.load_mymath

    def load_mymath(impl_name=None, *args, **kwargs):
        global _noticed
        try:
            return original(impl_name, *args, **kwargs)
        except impl.MymathNotFoundError:
            if (impl_name or os.environ.get("WBM_IMPL", "learner")) != "ref" or kwargs.get("path"):
                raise
            if not _noticed:
                print(_NOTICE)
                _noticed = True
            return _AbsentReference(impl.MymathMissingError, kwargs.get("alias", "mymath_ref"))

    impl.load_mymath = load_mymath
    wbm.load_mymath = load_mymath
'''

LITE_HOOK = """

# Added by the Atlas (JupyterLite build): pytest in the same process, see _atlas_lite.py.
if __import__("sys").platform == "emscripten":
    from wbm import _atlas_lite as _atlas_lite
    _atlas_lite.install()
"""

IMPORT_RE = re.compile(r"^\s*(?:import|from)\s+([a-zA-Z_][a-zA-Z0-9_]*)", re.M)
TEST_RE = re.compile(r"tests/(test_[a-z0-9_]+\.py)")


def lite_notebook(src: Path, dst: Path) -> list[str]:
    """Copy a notebook, with one cell after the setup cell that loads the Pyodide packages its tests need."""
    nb = json.loads(src.read_text(encoding="utf-8"))
    text = src.read_text(encoding="utf-8")
    need: set[str] = set()
    for name in sorted(set(TEST_RE.findall(text))):
        test = WBM / "tests" / name
        if test.exists():
            need |= {m for m in IMPORT_RE.findall(test.read_text(encoding="utf-8")) if m in PACKAGES}
    if "run_pytest" in text:
        need.add("pytest")
    # Cells that use the reference library (absent here) are tagged raises-exception: their error does not stop
    # « Run all », and a first comment line says why they fail.
    tainted = {"mymath_ref"}
    codes = [c for c in nb["cells"] if c["cell_type"] == "code"]
    for _ in range(4):  # names bound to the reference, then names bound to those
        for c in codes:
            src = "".join(c["source"])
            for m in re.finditer(r"^\s*(\w+)\s*=\s*(.+)$", src, re.M):
                rhs = m.group(2)
                if re.search(r"load_mymath\(\s*[\"']ref[\"']", rhs) or any(re.search(rf"\b{t}\b", rhs) for t in tainted):
                    tainted.add(m.group(1))
    for c in codes:
        src = "".join(c["source"])
        if re.search(r"load_mymath\(\s*[\"']ref[\"']", src) or any(re.search(rf"\b{t}\b", src) for t in tainted):
            tags = c.setdefault("metadata", {}).setdefault("tags", [])
            if "raises-exception" not in tags:
                tags.append("raises-exception")
            lines = src.splitlines(keepends=True)
            c["source"] = ["# ⚙️ Atlas : cette cellule utilise la référence de mymath, absente de la version navigateur.\n"] + lines
    if need:
        cell = {
            "cell_type": "code", "execution_count": None, "id": "atlas-packages",
            "metadata": {"tags": ["atlas"]}, "outputs": [],
            "source": ["# ⚙️ Atlas, dans le navigateur : les paquets dont les tests de ce chapitre ont besoin.\n",
                       "# Pyodide les télécharge ici la première fois (cellule ajoutée par l'Atlas, absente du dépôt).\n",
                       "import " + ", ".join(sorted(need)) + "  # noqa: F401"],
        }
        first_code = next(i for i, c in enumerate(nb["cells"]) if c["cell_type"] == "code")
        nb["cells"].insert(first_code + 1, cell)
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
    return sorted(need)


def copy(src: Path, dst: Path) -> None:
    if any(part in str(src.relative_to(WBM)).lower() for part in FORBIDDEN):
        raise SystemExit(f"refusé : {src} ressemble à une solution")
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)


def copy_tree(src: Path, dst: Path, skip=("__pycache__",)) -> None:
    for f in src.rglob("*"):
        if f.is_file() and not any(s in f.parts for s in skip):
            copy(f, dst / f.relative_to(src))


README = """# Les notebooks de workbookMaths, dans ton navigateur

Ces notebooks tournent **sans rien installer** : Python est exécuté dans la page (JupyterLite, noyau Pyodide).

1. Ouvre un chapitre dans `workbookMaths/chapitres/`, puis son `03_notebook.ipynb`.
2. Exécute d'abord la cellule ⚙️ SETUP. Le premier lancement télécharge Python et NumPy (une trentaine de Mo),
   ensuite le navigateur les garde.
3. Complète les `...` et les `raise NotImplementedError`, puis lance la cellule de vérification (`wbm.check`).

**Ce qu'il faut savoir**

- Ton travail est enregistré **dans ce navigateur** (pas sur un serveur). Pour le garder ailleurs : clic droit sur le
  fichier, *Download*. Vider les données du site efface aussi tes notebooks.
- Ta librairie `mymath` est dans `workbookMaths/mon_travail/mymath/` : ce sont les squelettes à compléter. Les
  fonctions des chapitres précédents ne sont pas fournies : celles que tu n'as pas écrites ici restent « ⏳ ».
- Les solutions ne sont pas publiées ici. Le cours complet est sur
  [GitHub](https://github.com/cemah2/workbookMaths) ; pour travailler avec ton dépôt et Google Drive, utilise
  plutôt Colab (lien sur chaque page de chapitre de l'Atlas).
- Les quelques cellules qui lancent `pytest` dans un sous-processus ne fonctionnent pas dans le navigateur.
"""


def stage() -> int:
    if CONTENTS.exists():
        shutil.rmtree(CONTENTS)
    DEST.mkdir(parents=True)
    (CONTENTS / "LISEZMOI.md").write_text(README, encoding="utf-8")
    copy_tree(WBM / "src" / "wbm", DEST / "src" / "wbm")
    (DEST / "src" / "wbm" / "_atlas_lite.py").write_text(LITE_SHIM, encoding="utf-8")
    init = DEST / "src" / "wbm" / "__init__.py"
    init.write_text(init.read_text(encoding="utf-8") + LITE_HOOK, encoding="utf-8")
    copy(WBM / "tests" / "conftest.py", DEST / "tests" / "conftest.py")
    for test in sorted((WBM / "tests").glob("test_*.py")):  # the tests of the learner's library, not tests/infra
        copy(test, DEST / "tests" / test.name)
    copy(WBM / "requirements.txt", DEST / "requirements.txt")
    (DEST / "docs").mkdir()
    (DEST / "docs" / "LISEZMOI.md").write_text("Le dossier docs/ marque la racine du dépôt pour `wbm`.\n", encoding="utf-8")
    copy_tree(WBM / "templates" / "mymath_stubs", DEST / "templates" / "mymath_stubs")
    copy_tree(WBM / "templates" / "mymath_stubs", DEST / "mon_travail" / "mymath")
    copy_tree(WBM / "data", DEST / "data")
    copy_tree(WBM / "visuels", DEST / "visuels")
    n = 0
    for chapter in sorted((WBM / "chapitres").iterdir()):
        nb = chapter / "03_notebook.ipynb"
        if not nb.exists():
            continue
        lite_notebook(nb, DEST / "chapitres" / chapter.name / "03_notebook.ipynb")
        for name in ("02_exercices.md", "04_indices.md"):
            if (chapter / name).exists():
                copy(chapter / name, DEST / "chapitres" / chapter.name / name)
        n += 1
    return n


def build() -> None:
    LITE.mkdir(parents=True, exist_ok=True)
    (LITE / "jupyter-lite.json").write_text(json.dumps({
        "jupyter-lite-schema-version": 0,
        "jupyter-config-data": {
            "appName": "Atlas · notebooks",
            "defaultKernelName": "python",
            "faviconUrl": "../favicon.svg",
        },
    }, indent=1), encoding="utf-8")
    if OUT.exists():
        shutil.rmtree(OUT)
    cmd = [sys.executable, "-m", "jupyter", "lite", "build", "--lite-dir", str(LITE), "--contents", str(CONTENTS),
           "--output-dir", str(OUT)]
    subprocess.run(cmd, check=True, cwd=LITE)
    for f in OUT.rglob("*.map"):  # source maps: half of the size, useless to a reader
        f.unlink()
    # wbm imports NumPy inside its own modules, and Matplotlib inside functions: Pyodide only loads the packages it
    # sees in a cell's code, so these two come with the kernel. Set after the build, which rewrites these settings.
    conf_path = OUT / "jupyter-lite.json"
    conf = json.loads(conf_path.read_text(encoding="utf-8"))
    kernel = conf["jupyter-config-data"].setdefault("litePluginSettings", {}).setdefault(
        "@jupyterlite/pyodide-kernel-extension:kernel", {})
    kernel["loadPyodideOptions"] = {"packages": ["numpy", "matplotlib"]}
    conf_path.write_text(json.dumps(conf, indent=1), encoding="utf-8")


if __name__ == "__main__":
    if not WBM.exists():
        raise SystemExit("workbooks/workbookMaths absent : git submodule update --init")
    n = stage()
    build()
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) / 1e6
    print(f"JupyterLite : {n} notebooks de workbookMaths, {size:.0f} Mo dans public/jupyterlite/")
