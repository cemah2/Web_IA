// One Pyodide (CPython compiled to WebAssembly) per page, loaded from jsDelivr on demand, with the packages asked for.
export const PYODIDE_VERSION = '314.0.8';
const URL_ = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let core: Promise<any> | null = null;

export async function getPyodide(packages: string[] = [], onStatus?: (s: string) => void): Promise<any> {
  if (!core) {
    core = (async () => {
      onStatus?.('Téléchargement de Python…');
      const mod = await import(/* @vite-ignore */ `${URL_}pyodide.mjs`);
      return mod.loadPyodide({ indexURL: URL_ });
    })();
    core.catch(() => { core = null; });
  }
  const py = await core;
  if (packages.length) {
    onStatus?.(`Installation de ${packages.join(', ')}…`);
    await py.loadPackage(packages);
  }
  return py;
}
