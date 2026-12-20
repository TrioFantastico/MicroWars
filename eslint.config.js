import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Simülasyon determinizmi: motordan motora farklı sonuç verebilen veya zamana bağlı API'ler yasak.
const nonDeterministicMath = [
  'random',
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
  'exp',
  'expm1',
  'log',
  'log1p',
  'log2',
  'log10',
  'pow',
  'cbrt',
  'hypot',
].map((property) => ({
  object: 'Math',
  property,
  message:
    'sim deterministik olmalı: yalnızca + - * / ve Math.sqrt kullan, rastgelelik için tohumlu RNG.',
}));

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      'apps/server/src/generated/**',
      'apps/client/public/**',
      'apps/client/android/**',
      'assets/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ['apps/client/**/*.ts'],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    files: ['packages/sim/src/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', ...nonDeterministicMath],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'sim içinde Date yasak: tick sayacını kullan.' },
        { name: 'performance', message: 'sim içinde performance yasak: tick sayacını kullan.' },
        { name: 'setTimeout', message: 'sim zamanlayıcı kullanmaz: tick sayacını kullan.' },
        { name: 'setInterval', message: 'sim zamanlayıcı kullanmaz: tick sayacını kullan.' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['phaser', 'phaser/*', 'colyseus', '@colyseus/*', 'node:*', 'express'],
              message: 'sim ekran, ağ veya Node kodu içermez.',
            },
            {
              group: ['@microwars/client', '@microwars/server'],
              message: 'sim yalnızca @microwars/shared kullanır.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['phaser', 'phaser/*', 'colyseus', '@colyseus/*', 'express', '@microwars/*'],
              message: 'shared yalnızca tip, protokol ve balance içerir; başka pakete bağlanmaz.',
            },
          ],
        },
      ],
    },
  },
);
