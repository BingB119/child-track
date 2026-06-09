/**
 * =============================================================================
 * ThemeSettings.tsx — 主题/语言设置（登录页悬浮按钮 + 顶栏 Popover）
 * =============================================================================
 */
import React, { useState } from 'react';
import { useIsMobile } from '../hooks/useIsMobile';
import { Popover, Tooltip, Button, Segmented, Typography, Divider, theme as antdTheme } from 'antd';
import {
  SettingOutlined,
  BulbOutlined,
  BulbFilled,
  CheckOutlined,
  BgColorsOutlined,
  GlobalOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useTheme, PRESET_COLORS } from '../store/ThemeContext';
import { setAppLanguage, type AppLang, SUPPORTED_LANGS } from '../i18n';

const { Text } = Typography;

export const ThemeSettingsContent: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { isDark, primaryColor, setIsDark, setPrimaryColor } = useTheme();
  const { token } = antdTheme.useToken();

  const currentLang = (SUPPORTED_LANGS.includes(i18n.language as AppLang)
    ? i18n.language
    : 'zh-CN') as AppLang;

  return (
    <div className="theme-settings-content">
      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 13, marginBottom: 8, display: 'block' }}>
          <GlobalOutlined style={{ marginRight: 6 }} />
          {t('language.label')}
        </Text>
        <Segmented
          block
          value={currentLang}
          onChange={(v) => setAppLanguage(v as AppLang)}
          options={[
            { label: t('language.zh'), value: 'zh-CN' },
            { label: t('language.en'), value: 'en-US' },
          ]}
        />
      </div>

      <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, marginBottom: 12 }} />

      <div style={{ marginBottom: 16 }}>
        <Text strong style={{ fontSize: 13, marginBottom: 8, display: 'block' }}>
          {t('theme.displayMode')}
        </Text>
        <Segmented
          block
          value={isDark ? 'dark' : 'light'}
          onChange={(v) => setIsDark(v === 'dark')}
          options={[
            {
              label: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <BulbOutlined />
                  {t('theme.light')}
                </span>
              ),
              value: 'light',
            },
            {
              label: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <BulbFilled style={{ color: '#faad14' }} />
                  {t('theme.dark')}
                </span>
              ),
              value: 'dark',
            },
          ]}
        />
      </div>

      <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, marginBottom: 12 }} />

      <div style={{ marginBottom: 10 }}>
        <Text strong style={{ fontSize: 13 }}>
          <BgColorsOutlined style={{ marginRight: 6 }} />
          {t('theme.primaryColor')}
        </Text>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {PRESET_COLORS.map((color) => {
          const selected = primaryColor.toLowerCase() === color.toLowerCase();
          return (
            <Tooltip key={color} title={color}>
              <div
                onClick={() => setPrimaryColor(color)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: color,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: selected ? `2px solid ${token.colorBgElevated}` : '2px solid transparent',
                  boxShadow: selected
                    ? `0 0 0 2px ${color}, 0 2px 6px ${color}80`
                    : '0 1px 4px rgba(0,0,0,0.15)',
                  transform: selected ? 'scale(1.05)' : 'scale(1)',
                  transition: 'all 0.2s ease',
                }}
              >
                {selected && (
                  <CheckOutlined style={{ color: '#fff', fontSize: 14, fontWeight: 700 }} />
                )}
              </div>
            </Tooltip>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 10px',
          borderRadius: 6,
          background: token.colorFillTertiary,
        }}
      >
        <Text style={{ fontSize: 13 }}>{t('theme.custom')}</Text>
        <label
          style={{
            position: 'relative',
            width: 32,
            height: 22,
            borderRadius: 4,
            background: primaryColor,
            cursor: 'pointer',
            boxShadow: `0 1px 3px ${primaryColor}80`,
            overflow: 'hidden',
          }}
        >
          <input
            type="color"
            value={primaryColor}
            onChange={(e) => setPrimaryColor(e.target.value)}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
          />
        </label>
        <Text code style={{ fontSize: 12, marginLeft: 'auto' }}>
          {primaryColor.toUpperCase()}
        </Text>
      </div>
    </div>
  );
};

interface ThemeSettingsPopoverButtonProps {
  footer?: React.ReactNode | ((close: () => void) => React.ReactNode);
  buttonTitle?: string;
}

export const ThemeSettingsPopoverButton: React.FC<ThemeSettingsPopoverButtonProps> = ({
  footer,
  buttonTitle,
}) => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { primaryColor } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <Popover
      classNames={{ root: 'theme-settings-popover' }}
      content={
        <div>
          <ThemeSettingsContent />
          {footer ? (
            <>
              <Divider style={{ margin: '12px 0' }} />
              {typeof footer === 'function' ? footer(() => setOpen(false)) : footer}
            </>
          ) : null}
        </div>
      }
      title={
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <SettingOutlined style={{ color: primaryColor }} />
          {t('theme.title')}
        </span>
      }
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement={isMobile ? 'bottom' : 'bottomRight'}
    >
      <Button
        type="text"
        icon={<SettingOutlined />}
        title={buttonTitle || t('theme.tooltip')}
        className="dashboard-header-icon-btn"
      />
    </Popover>
  );
};

export const ThemeSettingsFab: React.FC = () => {
  const { t } = useTranslation();
  const { primaryColor } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <div className="theme-settings-fab" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 1000 }}>
      <Popover
        classNames={{ root: 'theme-settings-popover' }}
        content={<ThemeSettingsContent />}
        title={
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <SettingOutlined style={{ color: primaryColor }} />
            {t('theme.title')}
          </span>
        }
        trigger="click"
        open={open}
        onOpenChange={setOpen}
        placement="topRight"
      >
        <Tooltip title={t('theme.tooltip')} placement="left">
          <Button
            type="primary"
            shape="circle"
            icon={<SettingOutlined spin={open} />}
            size="large"
            style={{
              width: 48,
              height: 48,
              background: primaryColor,
              borderColor: primaryColor,
              boxShadow: `0 6px 20px ${primaryColor}66, 0 2px 6px ${primaryColor}33`,
            }}
          />
        </Tooltip>
      </Popover>
    </div>
  );
};

const ThemeSettings: React.FC = ThemeSettingsFab;

export default ThemeSettings;
