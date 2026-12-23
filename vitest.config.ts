import { defineConfig } from 'vitest/config'

// External maintenance checkouts under runs/ must never be executed by host-side discovery.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    coverage: { provider: 'v8', reporter: ['text', 'lcov'], include: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'scripts/maintenance-continuous.ts', 'scripts/maintenance-trial.ts'] },
  },
})
