import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import type { Locale } from 'antd/es/locale';

export function useAntdLocale(): Locale {
  const { i18n } = useTranslation();
  return useMemo(() => (i18n.language.startsWith('zh') ? zhCN : enUS), [i18n.language]);
}
