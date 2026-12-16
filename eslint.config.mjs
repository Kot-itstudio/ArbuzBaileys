import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      '.vitest/**',
      'node_modules/**',
      'WAProto/**',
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
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  prettier,
);
