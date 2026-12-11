import { defineConfig } from 'astro/config';

// Change `site` to your GitHub Pages URL and `base` to your repository name.
export default defineConfig({
  site: 'https://ali00209.github.io',
  base: import.meta.env.DEV ? '/' : '/mocktest',
  output: 'static',
});
