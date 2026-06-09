/**
 * ============================================================
 * Prettier 配置文件 — 统一代码格式化风格
 * ============================================================
 *
 * 说明：
 *   - 与 ESLint 配合使用，解决格式化冲突
 *   - 保存时自动格式化（配合 VS Code Prettier 插件）
 *   - 提交前通过 lint-staged 自动格式化
 */
module.exports = {
  // 每行最大字符数
  printWidth: 100,
  // 缩进使用 2 个空格
  tabWidth: 2,
  // 使用空格而非 tab
  useTabs: false,
  // 语句末尾加分号
  semi: true,
  // 使用单引号
  singleQuote: true,
  // 对象属性仅在必要时加引号
  quoteProps: 'as-needed',
  // JSX 中使用双引号
  jsxSingleQuote: false,
  // 末尾逗号: es5 兼容
  trailingComma: 'es5',
  // 对象大括号两侧加空格
  bracketSpacing: true,
  // JSX 标签闭合括号放在最后一行末尾
  bracketSameLine: false,
  // 箭头函数参数始终加括号
  arrowParens: 'always',
  // 行尾换行符
  endOfLine: 'lf',
};
