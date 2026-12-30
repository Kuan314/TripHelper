import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['rules-test/**/*.test.mjs'], testTimeout: 20000, hookTimeout: 60000, fileParallelism: false } })
