/**
 * ============================================================
 * AuthContext.tsx — 全局认证状态管理
 * ============================================================
 *
 * 【答辩要点】
 *   为整个应用提供统一的登录状态；任何组件通过 useAuth() 读取
 *   当前用户、Token 及登录/登出方法。
 *
 * 【实现方式】
 *   React Context + useState 全局共享；Token 持久化到 localStorage，
 *   刷新页面后自动恢复登录态。
 *
 * 【多角色同时登录设计 — 答辩重点】
 *   同一浏览器可开两个标签页，分别登录家长端和儿童端，互不干扰：
 *   - localStorage：按角色前缀存储 Token（跨标签页共享）
 *     key 格式：parent_accessToken / child_accessToken
 *   - sessionStorage：标记当前标签页角色（每标签页独立）
 *     key：current_role = 'PARENT' | 'CHILD'
 *   - 新标签页无 current_role → 不自动登录 → 须手动选角色登录
 *     （方便答辩演示：一标签家长、一标签儿童）
 *
 * 【存储结构】
 *   localStorage:
 *     parent_accessToken  → 家长端 Access Token
 *     parent_refreshToken → 家长端 Refresh Token
 *     parent_user         → 家长端用户信息 (JSON)
 *     child_accessToken   → 儿童端 Access Token
 *     child_refreshToken  → 儿童端 Refresh Token
 *     child_user          → 儿童端用户信息 (JSON)
 *   sessionStorage:
 *     current_role        → 当前标签页角色 ('PARENT' | 'CHILD')
 *
 * 【与其他模块协作】
 *   request.ts 通过 getAuthConfig() 读取当前标签页 Token，
 *   确保家长/儿童请求不会混用 Authorization 头。
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { getCurrentUser } from '../services/authService';
import type { User, UserRole } from '../types';

// ---- Context 类型定义（供 useAuth 消费） ----
interface AuthContextType {
  user: User | null; // 当前登录用户信息
  accessToken: string | null; // 当前角色的 Access Token
  role: UserRole | null; // 当前角色 ('PARENT' | 'CHILD')
  login: (accessToken: string, refreshToken: string, user: User) => void; // 登录
  logout: () => void; // 退出登录
  updateUser: (user: User) => void; // 更新当前用户信息
  isAuthenticated: boolean; // 是否已登录
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ============================================================
// 工具函数 — localStorage / sessionStorage 读写封装
// ============================================================

/**
 * 生成带角色前缀的 localStorage key
 * @example getStorageKey('PARENT', 'accessToken') → 'parent_accessToken'
 */
export function getStorageKey(role: UserRole, key: string): string {
  return `${role.toLowerCase()}_${key}`;
}

/**
 * 读取当前标签页的角色标记
 * sessionStorage 是每个标签页独立的，不会跨标签页共享
 */
export function getCurrentPageRole(): UserRole | null {
  const role = sessionStorage.getItem('current_role');
  return role as UserRole | null;
}

/**
 * 设置当前标签页的角色标记
 * 登录时调用，标记这个标签页是家长端还是儿童端
 */
export function setCurrentPageRole(role: UserRole | null) {
  if (role) {
    sessionStorage.setItem('current_role', role);
  } else {
    sessionStorage.removeItem('current_role');
  }
}

/**
 * 读取指定角色在 localStorage 中存储的认证信息
 * @param role 角色类型
 */
export function getRoleAuth(role: UserRole): {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
} {
  const accessToken = localStorage.getItem(getStorageKey(role, 'accessToken'));
  const refreshToken = localStorage.getItem(getStorageKey(role, 'refreshToken'));
  const userStr = localStorage.getItem(getStorageKey(role, 'user'));
  let user: User | null = null;
  if (userStr) {
    try {
      user = JSON.parse(userStr) as User;
    } catch {
      localStorage.removeItem(getStorageKey(role, 'user'));
    }
  }
  return {
    accessToken,
    refreshToken,
    user,
  };
}

/**
 * 从 localStorage 读取当前标签页的认证信息（用于页面刷新时恢复登录状态）
 *
 * 关键原则：
 * 1. 只读取当前标签页标记的角色的认证信息（sessionStorage.current_role）
 * 2. 新标签页没有标记角色 → 不自动登录 → 必须手动登录
 * 3. 这样多标签页才能同时登录不同账号，互不干扰
 */
function getStoredAuth(): { user: User | null; accessToken: string | null; role: UserRole | null } {
  // 1. 检查当前标签页标记的角色（sessionStorage 每个标签页独立）
  const currentRole = getCurrentPageRole();

  if (currentRole) {
    // 当前标签页已标记角色 → 只读取该角色的认证信息
    const auth = getRoleAuth(currentRole);
    if (auth.accessToken && auth.user) {
      return { ...auth, role: currentRole };
    }
    // 标记了角色但 Token 不存在 → 说明已登出，清除标记
    setCurrentPageRole(null);
  }

  // 2. 新标签页（无标记角色）→ 不自动登录，返回未登录状态
  //    目的：确保每个标签页必须独立登录，避免自动继承其他标签页的登录状态

  // 3. 兼容旧版本（无角色前缀的旧存储格式）→ 自动迁移到新格式
  const legacyToken = localStorage.getItem('accessToken');
  const legacyRefreshToken = localStorage.getItem('refreshToken');
  const legacyUserStr = localStorage.getItem('user');
  if (legacyToken && legacyUserStr) {
    try {
      const user: User = JSON.parse(legacyUserStr);
      const role = user.role;
    // 迁移到带角色前缀的新 key
    localStorage.setItem(getStorageKey(role, 'accessToken'), legacyToken);
    localStorage.setItem(getStorageKey(role, 'refreshToken'), legacyRefreshToken || '');
    localStorage.setItem(getStorageKey(role, 'user'), legacyUserStr);
    // 删除旧格式的 key
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    // 标记当前标签页角色
      setCurrentPageRole(role);
      return { user, accessToken: legacyToken, role };
    } catch {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
    }
  }

  return { user: null, accessToken: null, role: null };
}

// ============================================================
// AuthProvider — 提供认证状态的根组件
// ============================================================

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 初始化时读取 localStorage 恢复登录状态（页面刷新后自动登录）
  const [authState, setAuthState] = useState<{
    user: User | null;
    accessToken: string | null;
    role: UserRole | null;
  }>(getStoredAuth);

  // ---- 跨标签页同步：监听 localStorage 变化，检测同角色在其他标签页登出 ----
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      // 只响应当前标签页角色对应的 Token 变化
      const currentRole = getCurrentPageRole();
      if (!currentRole) return;

      // 如果当前角色的 Access Token 被删除（其他标签页登出了同一角色）
      const accessKey = getStorageKey(currentRole, 'accessToken');
      if (e.key === accessKey && !e.newValue) {
        // 当前角色已登出，清空状态
        setAuthState({ user: null, accessToken: null, role: null });
        setCurrentPageRole(null);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // ---- 启动时校验 Token 是否仍有效 ----
  useEffect(() => {
    if (!authState.accessToken || !authState.role) return;

    let cancelled = false;
    getCurrentUser()
      .then((res) => {
        if (cancelled || res.code !== 200 || !res.data) return;
        const freshUser = res.data as User;
        localStorage.setItem(
          getStorageKey(authState.role!, 'user'),
          JSON.stringify(freshUser)
        );
        setAuthState((prev) => ({ ...prev, user: freshUser }));
      })
      .catch((err: { response?: { status?: number } }) => {
        if (cancelled) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          localStorage.removeItem(getStorageKey(authState.role!, 'accessToken'));
          localStorage.removeItem(getStorageKey(authState.role!, 'refreshToken'));
          localStorage.removeItem(getStorageKey(authState.role!, 'user'));
          setCurrentPageRole(null);
          setAuthState({ user: null, accessToken: null, role: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 仅挂载时校验一次

  /**
   * 登录：将 Token 和用户信息存到 localStorage，并标记当前标签页角色
   * 由登录页面在登录成功后调用
   */
  const login = useCallback((newAccessToken: string, newRefreshToken: string, newUser: User) => {
    const role = newUser.role;
    // 按角色前缀存储到 localStorage（保留其他角色的 Token 不受影响）
    localStorage.setItem(getStorageKey(role, 'accessToken'), newAccessToken);
    localStorage.setItem(getStorageKey(role, 'refreshToken'), newRefreshToken);
    localStorage.setItem(getStorageKey(role, 'user'), JSON.stringify(newUser));
    // 标记当前标签页的角色
    setCurrentPageRole(role);
    // 更新 React 状态，触发组件重新渲染
    setAuthState({ user: newUser, accessToken: newAccessToken, role });
  }, []);

  /**
   * 登出：只清除当前标签页角色的 Token，不影响其他标签页
   * 例如：家长端标签页退出，不会影响儿童端标签页的登录状态
   */
  const logout = useCallback(() => {
    const { role } = authState;
    if (role) {
      // 只删除当前角色的 Token 和用户信息
      localStorage.removeItem(getStorageKey(role, 'accessToken'));
      localStorage.removeItem(getStorageKey(role, 'refreshToken'));
      localStorage.removeItem(getStorageKey(role, 'user'));
      // 清除当前标签页的角色标记
      setCurrentPageRole(null);
    }
    // 清空 React 状态
    setAuthState({ user: null, accessToken: null, role: null });
  }, [authState]);

  const updateUser = useCallback((newUser: User) => {
    const role = newUser.role;
    localStorage.setItem(getStorageKey(role, 'user'), JSON.stringify(newUser));
    setAuthState((prev) => ({ ...prev, user: newUser }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user: authState.user,
        accessToken: authState.accessToken,
        role: authState.role,
        login,
        logout,
        updateUser,
        isAuthenticated: !!authState.accessToken && !!authState.user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

/**
 * useAuth — 获取认证状态的 Hook
 * 在任何组件中调用 useAuth() 即可获取当前用户信息和登录/登出方法
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth 必须在 AuthProvider 内使用');
  }
  return context;
}

/**
 * getAuthConfig — 获取当前标签页的认证配置
 * 用于 request.ts Axios 拦截器中自动附加 Authorization 请求头
 *
 * 只返回当前标签页（sessionStorage）标记角色的 Token，
 * 确保家长端和儿童端的请求不会混用 Token。
 */
export function getAuthConfig(): { token: string | null; role: UserRole | null } {
  // 读取当前标签页的角色标记
  const currentRole = getCurrentPageRole();
  if (currentRole) {
    const auth = getRoleAuth(currentRole);
    if (auth.accessToken) {
      return { token: auth.accessToken, role: currentRole };
    }
  }
  // 当前标签页未登录，返回空
  return { token: null, role: null };
}
