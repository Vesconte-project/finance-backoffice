import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Test files are discovered, never listed by hand. tests/test-discovery.test.ts
// fails when a file under tests/ falls outside `include`.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '') } },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    allowOnly: false,
  },
})
