/**
 * ============================================================
 * 后端 ESLint 配置文件
 * ============================================================
 * 基于 Standard JS 规范，适配 Node.js 后端代码风格
 */
module.exports = {
  root: true,
  env: {
    node: true,
    es2022: true,
  },
  extends: [
    'eslint:recommended',
    'prettier',
  ],
  plugins: ['prettier'],
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'script',
  },
  rules: {
    // Prettier 集成
    'prettier/prettier': 'error',
    // 允许 console（后端需要日志输出）
    'no-console': 'off',
    // 允许在条件中使用常量表达式
    'no-constant-condition': ['error', { checkLoops: false }],
    // 允许未使用的变量（开发调试时常见）
    'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    // 强制使用 === 和 !==
    'eqeqeq': ['error', 'always'],
    // 禁止在正则表达式中使用控制字符
    'no-control-regex': 'error',
    // 禁止对关系运算符的左操作数使用否定操作符
    'no-unsafe-negation': 'error',
  },
};
