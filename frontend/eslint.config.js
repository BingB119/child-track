// ============================================================
// ESLint 配置 — 集成 Prettier + TypeScript + React
// ============================================================
// Prettier 负责代码格式化，ESLint 负责代码质量检查
// 提交前通过 Husky + lint-staged 自动检查和格式化
// ============================================================

import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettierRecommended from 'eslint-plugin-prettier/recommended'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'node_modules', 'coverage']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      prettierRecommended,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Prettier 格式化错误以 ESLint error 形式报告
      'prettier/prettier': 'error',
      // 允许 console.warn/error/info，但 console.log 需审查
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      // 禁止 debugger
      'no-debugger': 'error',
      // TypeScript 未使用变量报错（允许 _ 前缀的参数）
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // 显式 any 警告（渐进式迁移中允许）
      '@typescript-eslint/no-explicit-any': 'warn',
      // React 19 新规则：Context/自定义 Hook 文件需要 setState 触发更新，不符合此规则但合理
      'react-hooks/set-state-in-effect': 'off',
      // Context 文件常规导出 hook，无法遵从此规则
      'react-refresh/only-export-components': 'off',
    },
  },
])
