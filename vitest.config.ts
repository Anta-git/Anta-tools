import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts: the tests don't need the Cloudflare plugin.
export default defineConfig({
  test: { include: ['{src,shared,worker}/**/*.test.ts'] },
});
