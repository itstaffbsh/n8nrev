import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` throws outside the Next.js server bundle; in tests it is a no-op.
      'server-only': fileURLToPath(new URL('./tests/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATA_AS_OF: '2026-12-10',
      SEED_DEMO_USERS: 'true',
      SEED_DEMO_PASSWORD: 'Test-password-123',
      PRICELABS_API_KEY: '',
    },
  },
})
