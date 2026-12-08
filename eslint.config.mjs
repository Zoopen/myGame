import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import imports from './tools/eslint/workspace-imports.mjs';

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '.pnpm-store/**',
    '**/dist/**',
    'coverage/**',
    // game-01 原型源码只作参考，不参与构建与检查。
    'docs/reference/**',
  ]),
  js.configs.recommended,
  { files: ['**/*.ts'], extends: [tseslint.configs.recommended] },
  {
    files: ['{packages,apps}/*/src/**/*.{ts,js,mjs}'],
    plugins: { workspace: { rules: { imports } } },
    rules: { 'workspace/imports': 'error' },
  },
  {
    files: ['packages/battle-core/src/**/*.{ts,js,mjs}'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: '使用传入的 RNG。' },
        { object: 'Date', property: 'now', message: '战斗核心不能读取时钟。' },
        { object: 'performance', property: 'now', message: '战斗核心不能读取时钟。' },
      ],
      'no-restricted-globals': [
        'error',
        'window',
        'document',
        'fetch',
        'process',
        'globalThis',
        'Date',
        'performance',
      ],
    },
  },
]);
