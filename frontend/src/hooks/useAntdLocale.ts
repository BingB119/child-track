// 导入 { useMemo } from 'react';
import { useMemo } from 'react';
// 导入 { useTranslation } from 'react-i18next';
import { useTranslation } from 'react-i18next';
// 导入 zhCN from 'antd/locale/zh_CN';
import zhCN from 'antd/locale/zh_CN';
// 导入 enUS from 'antd/locale/en_US';
import enUS from 'antd/locale/en_US';
// 导入 type { Locale } from 'antd/es/locale';
import type { Locale } from 'antd/es/locale';

// 导出 function useAntdLocale(): Locale {
export function useAntdLocale(): Locale {
  // 声明变量
  const { i18n } = useTranslation();
  // 返回
  return useMemo(() => (i18n.language.startsWith('zh') ? zhCN : enUS), [i18n.language]);
// 结束代码块
}
