import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    // Tests that go through every design take seconds on a slow machine.
    testTimeout: 60_000,
  },
});
