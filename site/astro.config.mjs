// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // fetch a film page as soon as the cursor rests on its poster
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
});
