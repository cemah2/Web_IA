// One dynamic import per lab: each lab page downloads only its own code.
import type { ComponentType } from 'react';

type L = () => Promise<{ default: ComponentType<any> }>;
export const loaders: Record<string, L> = {
  'matrice-3d': () => import('./matrice3d'),
  'svd-3d': () => import('./svd3d'),
  'optimiseurs-3d': () => import('./optimiseurs3d'),
  'galton-3d': () => import('./galton'),
  'astuce-noyau': () => import('./noyau3d'),
  playground: () => import('./playground'),
  retropropagation: () => import('./retropropagation'),
  diffusion: () => import('./diffusion'),
  'cnn-cifar': () => import('./cnncifar'),
  'embeddings-3d': () => import('./embeddings3d'),
};
