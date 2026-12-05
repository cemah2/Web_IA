import chaptersRaw from '../data/generated/chapters.json';
import orderRaw from '../data/generated/order.json';
import checkpointsRaw from '../data/generated/checkpoints.json';
import explorersRaw from '../data/generated/explorers.json';
import metaRaw from '../data/generated/meta.json';
import exercisesRaw from '../data/generated/exercises.json';

export type Repo = 'ia' | 'maths';
export interface Figure { file: string; alt: string; anim: boolean; map: boolean }
export interface Chapter {
  key: string; repo: Repo; id: string; slug: string; kind: 'chapter' | 'checkpoint' | 'special';
  title: string; part: string; partTitle: string; summary: string; objectives: string[];
  concepts: string[]; formulas: string[]; teaches: string[]; requires: { notion: string; from: string }[];
  book?: { volume?: number | null; chapter?: number | null; title_en?: string | null; pages?: string | null };
  papers?: { title: string; authors: string; year: number; use?: string }[];
  interview?: string[]; proSkill?: string; mml?: string[]; sections?: string[];
  library: { file: string; purpose: string; functions: string[] }[]; libraryName: string;
  exercises: { total: number; minutes: number; types: Record<string, number>; tracks: Record<string, number> };
  flashcards: number; readingMinutes: number; hours: number | null; prepares?: string | null;
  mathsBefore?: string[]; explorers?: string[]; rank?: number;
  skills: string; essentiel: string; pieges: string; plan: string[]; mental: string[]; figures: Figure[];
  dir: string; github: string; githubDir: string; colab: string;
}
export interface Explorer { name: string; title: string; what: string; chapters: string[] }

export const chapters = chaptersRaw as unknown as Chapter[];
export const order = orderRaw as { repo: Repo; id: string }[];
export const checkpoints = checkpointsRaw as Record<string, { id: string; title: string; part: string; objectives: string[]; github: string; miniproject: any; chapters: string[] }>;
export const explorers = explorersRaw as Explorer[];
export const meta = metaRaw as any;

export const byKey = new Map(chapters.map((c) => [c.key, c]));

export interface Exercise { id: string; title: string; type: string; stars: number; minutes: number | null; url: string }
/** Every notebook exercise by its id (1.16, M02a.17…), with its chapter. */
export const exercisesByChapter = exercisesRaw as Record<string, Exercise[]>;
export const exerciseById = new Map(Object.entries(exercisesByChapter).flatMap(([k, list]) => list.map((e) => [e.id, { ...e, chapter: k }] as const)));
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const url = (p: string) => `${BASE}/${p.replace(/^\//, '')}`;

export const repoName = (r: Repo) => (r === 'ia' ? 'workbookIA' : 'workbookMaths');
export const chapterUrl = (c: Pick<Chapter, 'repo' | 'slug'>) => url(`chapitres/${c.repo}/${c.slug}/`);
export const figUrl = (c: Chapter, f: Figure) => url(`wb/${c.repo}/${c.slug}/${f.file}`);

/** A chapter reference ("12", "M12c", "R4", "0B") from either workbook, resolved to a chapter. */
export function resolveRef(ref: string, prefer: Repo): Chapter | undefined {
  const s = ref.trim().toLowerCase();
  const ok = (c?: Chapter) => (c && c.kind === 'chapter' ? c : undefined);
  return ok(byKey.get(`${prefer}-${s}`)) ?? ok(byKey.get(`${prefer === 'ia' ? 'maths' : 'ia'}-${s}`));
}

export const studyChapters = chapters
  .filter((c) => c.kind === 'chapter')
  .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

export function neighbours(c: Chapter) {
  const i = studyChapters.findIndex((x) => x.key === c.key);
  return { prev: i > 0 ? studyChapters[i - 1] : undefined, next: i >= 0 && i < studyChapters.length - 1 ? studyChapters[i + 1] : undefined };
}

export const fmtHours = (h: number | null | undefined) =>
  h == null ? '' : `≈ ${h >= 10 ? Math.round(h) : String(Math.round(h * 10) / 10).replace('.', ',')} h`;

export const IA_PARTS = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
export const MATHS_PARTS = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'fin'];

/** Where this chapter is used later: the chapters whose requirements name it. */
export function usedBy(c: Chapter): Chapter[] {
  const out: Chapter[] = [];
  for (const d of chapters) {
    if (d.kind !== 'chapter' || d.key === c.key) continue;
    if (d.requires.some((r) => resolveRef(r.from, d.repo)?.key === c.key)) out.push(d);
  }
  return out.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
}

export const EX_TYPES: Record<string, string> = {
  '🧠': 'quiz', '🔁': 'rappel', '✏️': 'papier', '∂': 'preuve', '🔨': 'implémentation', '📦': 'bibliothèque',
  '🔬': 'expérience', '🔮': 'prédiction', '🐛': 'débogage', '📈': 'analyse', '🧮': 'estimation', '🗣️': 'oral',
  '⚖️': 'arbitrage', '📄': 'article', '🎨': 'figure', '🏆': 'défi', '💼': 'entretien', '🛠️': 'outil', '📖': 'lecture',
};
