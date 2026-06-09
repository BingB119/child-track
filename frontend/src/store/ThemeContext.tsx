/**
 * ============================================================
 * ThemeContext.tsx — 全局主题状态管理
 * ============================================================
 *
 * 【用途】
 *   为整个应用提供亮色/暗色主题切换 + 自定义主题色功能。
 *   任何组件可通过 useTheme() Hook 读取/修改主题。
 *
 * 【实现方式】
 *   1. 用 React Context 存储主题状态
 *   2. isDark 切换时，给 document.documentElement 添加/移除
 *      data-theme="dark" 属性，配合 CSS 变量实现样式切换
 *   3. primaryColor 变化时，直接修改 CSS 变量 --color-primary，
 *      并通过 antd ConfigProvider 的 token 传入，同步 antd 组件样式
 *   4. 主题设置持久化到 localStorage（页面刷新后恢复）
 *
 * 【持久化 Key】
 *   themeMode         → 'dark' | 'light'
 *   themePrimaryColor → 颜色十六进制值（如 '#1890ff'）
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

// ---- Context 类型定义 ----
interface ThemeContextType {
  isDark: boolean; // 是否为暗色模式
  primaryColor: string; // 当前主题色（十六进制）
  setIsDark: (dark: boolean) => void; // 切换亮/暗色
  setPrimaryColor: (color: string) => void; // 修改主题色
}

/**
 * hex → rgb 转换工具
 * 用于把 #1890ff 转成 "24,144,255" 这种形式，
 * 便于在 CSS 中通过 rgba(var(--color-primary-rgb), 0.1) 叠加半透明主题色背景
 */
function hexToRgbString(hex: string): string {
  const h = hex.replace('#', '').trim();
  if (h.length !== 6) return '24,144,255';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return '24,144,255';
  return `${r},${g},${b}`;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/** 预设主题色列表（6个常用颜色）*/
export const PRESET_COLORS = [
  '#1890ff', // 默认蓝
  '#52c41a', // 绿色
  '#722ed1', // 紫色
  '#fa8c16', // 橙色
  '#eb2f96', // 粉色
  '#f5222d', // 红色
];

/**
 * ThemeProvider 主题 Provider
 *
 * 包裹在 App 最顶层，提供主题 Context 给所有子组件
 */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 从 localStorage 恢复主题设置，默认亮色 + 蓝色
  const [isDark, setIsDarkState] = useState<boolean>(() => {
    return localStorage.getItem('themeMode') === 'dark';
  });

  const [primaryColor, setPrimaryColorState] = useState<string>(() => {
    return localStorage.getItem('themePrimaryColor') || '#1890ff';
  });

  const applyThemeColorVars = useCallback((color: string) => {
    document.documentElement.style.setProperty('--color-primary', color);
    document.documentElement.style.setProperty('--color-chat-self', color);
    document.documentElement.style.setProperty('--color-chat-ai', color);
    document.documentElement.style.setProperty('--color-primary-rgb', hexToRgbString(color));
  }, []);

  const applyDarkModeAttr = useCallback((dark: boolean) => {
    if (dark) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }, []);

  // ---- 初始化：应用已保存的主题到 DOM ----
  useEffect(() => {
    applyDarkModeAttr(isDark);
    applyThemeColorVars(primaryColor);
  }, [applyDarkModeAttr, applyThemeColorVars, isDark, primaryColor]);

  // ---- 切换亮/暗色 ----
  const setIsDark = useCallback(
    (dark: boolean) => {
      setIsDarkState(dark);
      applyDarkModeAttr(dark);
      localStorage.setItem('themeMode', dark ? 'dark' : 'light');
    },
    [applyDarkModeAttr]
  );

  // ---- 修改主题色 ----
  const setPrimaryColor = useCallback(
    (color: string) => {
      setPrimaryColorState(color);
      applyThemeColorVars(color);
      localStorage.setItem('themePrimaryColor', color);
    },
    [applyThemeColorVars]
  );

  return (
    <ThemeContext.Provider value={{ isDark, primaryColor, setIsDark, setPrimaryColor }}>
      {children}
    </ThemeContext.Provider>
  );
};

/**
 * useTheme — 消费主题 Context 的 Hook
 * 必须在 ThemeProvider 内部使用
 */
export function useTheme(): ThemeContextType {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

export default ThemeProvider;
