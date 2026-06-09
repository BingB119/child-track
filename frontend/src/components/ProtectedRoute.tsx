/**
 * ============================================================
 * ProtectedRoute.tsx — 路由守卫组件
 * ============================================================
 *
 * 【用途】
 *   包裹需要登录才能访问的页面（如 DashboardPage）。
 *   未登录时自动跳转到登录页，防止未授权访问。
 *
 * 【实现方式】
 *   通过 useAuth() 读取全局认证状态：
 *   - isAuthenticated = true  → 正常渲染子组件
 *   - isAuthenticated = false → 重定向到 /login
 *
 * 【使用方式】
 *   <ProtectedRoute>
 *     <DashboardPage />
 *   </ProtectedRoute>
 */

import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../store/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode; // 被保护的子页面组件
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated } = useAuth();

  // 未登录 → 跳转到登录页，replace 防止用户按返回键回到受保护页
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // 已登录 → 正常渲染子页面
  return <>{children}</>;
};

export default ProtectedRoute;
