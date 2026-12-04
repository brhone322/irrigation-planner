import { defineConfig } from 'vitest/config';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/irrigation-planner/").
// Locally the app is served from "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  test: {
    include: ['src/**/*.test.ts'],
  },
});
