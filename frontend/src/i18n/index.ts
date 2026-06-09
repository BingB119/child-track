/**
 * ============================================================
 * i18n/index.ts — 国际化（i18n）初始化模块
 * ============================================================
 *
 * 【模块职责】
 *   使用 i18next + react-i18next 加载中英文文案包，
 *   根据 localStorage 或浏览器语言选择初始语言，并同步 <html lang>。
 *
 * 【支持语言】
 *   zh-CN — 简体中文（默认 fallback）
 *   en-US — 英文
 *
 * 【持久化】
 *   键名 LANG_STORAGE_KEY（app_lang），用户切换语言后写入 localStorage。
 *
 * 【使用方式】
 *   在 main.tsx 侧 import './i18n' 完成一次性初始化；
 *   组件内 useTranslation() 或 import i18n from './i18n'。
 */

// 导入 i18n from 'i18next';
import i18n from 'i18next';
// 导入 { initReactI18next } from 'react-i18next';
import { initReactI18next } from 'react-i18next';
// 导入 zhCN from './locales/zh-CN.json';
import zhCN from './locales/zh-CN.json';
// 导入 enUS from './locales/en-US.json';
import enUS from './locales/en-US.json';

// ────────────────────────────────────────────────────────────
// 类型与常量
// ────────────────────────────────────────────────────────────

/** localStorage 中保存用户所选语言的键 */
// 导出 const LANG_STORAGE_KEY = 'app_lang';
export const LANG_STORAGE_KEY = 'app_lang';

/** 应用支持的语言列表（联合类型 AppLang 由此推导） */
// 导出 const SUPPORTED_LANGS = ['zh-CN', 'en-US'] as co
export const SUPPORTED_LANGS = ['zh-CN', 'en-US'] as const;
// 导出 type AppLang = (typeof SUPPORTED_LANGS)[number];
export type AppLang = (typeof SUPPORTED_LANGS)[number];

// ────────────────────────────────────────────────────────────
// 初始语言解析
// ────────────────────────────────────────────────────────────

/**
 * 决定应用启动时的语言：
 * 1. 优先读取用户上次选择（localStorage）
 * 2. 否则根据 navigator.language，中文环境用 zh-CN，其余用 en-US
 */
// 函数 getInitialLang
function getInitialLang(): AppLang {
  // 声明 stored
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  // 条件判断
  if (stored === 'zh-CN' || stored === 'en-US') return stored;
  // 声明 nav
  const nav = navigator.language.toLowerCase();
  // 条件判断
  if (nav.startsWith('zh')) return 'zh-CN';
  // 返回
  return 'en-US';
// 结束代码块
}

// ────────────────────────────────────────────────────────────
// i18next 初始化（模块加载时执行一次）
// ────────────────────────────────────────────────────────────

// 执行 void i18n.use(initReactI18next).init({
void i18n.use(initReactI18next).init({
  // 执行 resources: {
  resources: {
    // 执行 'zh-CN': { translation: zhCN },
    'zh-CN': { translation: zhCN },
    // 执行 'en-US': { translation: enUS },
    'en-US': { translation: enUS },
  // 结束代码块
  },
  // 执行 lng: getInitialLang(),
  lng: getInitialLang(),
  fallbackLng: 'zh-CN', // 缺少翻译键时回退到中文
  interpolation: { escapeValue: false }, // React 已防 XSS，无需二次转义
// 结束代码块
});

// ────────────────────────────────────────────────────────────
// 运行时切换语言（ThemeSettings 等入口调用）
// ────────────────────────────────────────────────────────────

/**
 * 切换应用语言并持久化。
 * 同时更新 document.documentElement.lang，利于无障碍与 SEO。
 */
// 导出 function setAppLanguage(lang: AppLang): void {
export function setAppLanguage(lang: AppLang): void {
  // 执行 localStorage.setItem(LANG_STORAGE_KEY, lan…
  localStorage.setItem(LANG_STORAGE_KEY, lang);
  // 执行 document.documentElement.lang = lang.start…
  document.documentElement.lang = lang.startsWith('zh') ? 'zh-CN' : 'en';
  // 执行 void i18n.changeLanguage(lang);
  void i18n.changeLanguage(lang);
// 结束代码块
}

// 启动时同步一次 html lang 属性
document.documentElement.lang = i18n.language.startsWith('zh') ? 'zh-CN' : 'en';

// 默认导出
export default i18n;
