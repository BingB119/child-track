/**
 * ============================================================
 * App.tsx — 应用根组件与路由入口
 * ============================================================
 *
 * 【模块职责】
 *   组装全局 Provider（主题、认证、通知、Ant Design）、配置路由、
 *   懒加载页面，并设置浏览器标题随语言切换。
 *
 * 【路由结构】
 *   /login      — 登录页（公开）
 *   /dashboard  — 主工作台（需登录，ProtectedRoute 守卫）
 *   *           — 其余路径重定向到 /login
 *
 * 【Provider 嵌套顺序】（由内到外理解）
 *   ErrorBoundary → ThemeProvider → ConfigProvider(Antd 主题/语言)
 *   → AntdApp → AuthProvider → NotificationProvider → BrowserRouter
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider, theme as antdTheme, Spin, App as AntdApp } from 'antd';
import { useTranslation } from 'react-i18next';
import { AuthProvider } from './store/AuthContext';
import { ThemeProvider, useTheme } from './store/ThemeContext';
import { NotificationProvider } from './store/NotificationContext';
import ErrorBoundary from './components/ErrorBoundary';
import AntdApiBridge from './components/AntdApiBridge';
import ChatWsBridge from './components/ChatWsBridge';
import MobileSecureContextBanner from './components/MobileSecureContextBanner';
import ProtectedRoute from './components/ProtectedRoute';
import { useAntdLocale } from './hooks/useAntdLocale';

// ────────────────────────────────────────────────────────────
// 路由级页面：懒加载，减小首屏 bundle
// ────────────────────────────────────────────────────────────

const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage'));

// ────────────────────────────────────────────────────────────
// 子组件：根据用户主题同步 Ant Design 全局配置
// ────────────────────────────────────────────────────────────

/**
 * 读取 ThemeContext，将暗色/主色/语言同步到 Ant Design ConfigProvider。
 * 必须放在 ThemeProvider 内部才能访问 useTheme。
 */
const ThemeAwareConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isDark, primaryColor } = useTheme();
  const antdLocale = useAntdLocale();

  return (
    <ConfigProvider
      locale={antdLocale}
      theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: { colorPrimary: primaryColor },
      }}
    >
      {children}
    </ConfigProvider>
  );
};

// ────────────────────────────────────────────────────────────
// 根组件 App
// ────────────────────────────────────────────────────────────

function App() {
  const { t } = useTranslation();

  // 语言或文案变化时，更新浏览器标签页标题
  useEffect(() => {
    document.title = t('app.name');
  }, [t]);

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ThemeAwareConfigProvider>
          <AntdApp notification={{ placement: 'topRight', top: 64 }}>
            <AntdApiBridge />
            <AuthProvider>
              <ChatWsBridge />
              <MobileSecureContextBanner />
              <NotificationProvider>
                <BrowserRouter>
                  {/* 懒加载页面切换时的全屏加载态 */}
                  <React.Suspense
                    fallback={
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                          height: '100vh',
                        }}
                      >
                        <Spin size="large">
                          <div style={{ padding: 50 }}>{t('app.loadingPage')}</div>
                        </Spin>
                      </div>
                    }
                  >
                    <Routes>
                      <Route path="/login" element={<LoginPage />} />
                      <Route
                        path="/dashboard"
                        element={
                          <ProtectedRoute>
                            <DashboardPage />
                          </ProtectedRoute>
                        }
                      />
                      {/* 未匹配路由一律回到登录页 */}
                      <Route path="*" element={<Navigate to="/login" replace />} />
                    </Routes>
                  </React.Suspense>
                </BrowserRouter>
              </NotificationProvider>
            </AuthProvider>
          </AntdApp>
        </ThemeAwareConfigProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
