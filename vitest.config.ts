import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [
        'src/Defaults/**',
        'src/Signal/**',
        'src/Socket/**',
        'src/Types/**',
        'src/Utils/**',
        'src/WABinary/**',
        'src/WAM/**',
        'src/WAUSync/**',
        'src/baileys.ts',
      ],
      thresholds: { lines: 80, functions: 80 },
    },
  },
});
