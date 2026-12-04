import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://cemah2.github.io',
  base: '/Web_IA',
  trailingSlash: 'ignore',
  integrations: [react()],
  build: { format: 'directory', inlineStylesheets: 'auto' },
  vite: {
    build: { chunkSizeWarningLimit: 2500 },
    ssr: { noExternal: ['katex'] },
  },
});
