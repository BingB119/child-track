/**
 * ============================================================
 * request.ts — Axios HTTP 请求封装
 * ============================================================
 *
 * 【答辩要点】
 *   所有 service 统一通过此实例发请求，业务层不直接使用 axios。
 *   答辩时可强调：401 自动刷新 Token + 并发请求排队，用户长时间
 *   使用不必反复收短信验证码。
 *
 * 【实现功能】
 *   1. 基础配置：baseURL、超时、默认 JSON 头
 *   2. 请求拦截：从 sessionStorage 读角色 → localStorage 取 Token
 *      → 附加 Authorization: Bearer <token>
 *   3. 响应拦截：401 时用 Refresh Token 换新 Access Token 并重发
 *      （对业务代码透明）
 *   4. 多角色：家长/儿童各自 Token，getAuthConfig() 按标签页隔离
 *   5. 全局 Loading：引用计数，多请求并发时不闪烁
 *   6. 网络容错：5xx / 429 / 断网自动重试（最多 3 次）
 *
 * 【Token 刷新流程】
 *   请求 → 401 → refreshToken 换新 accessToken
 *          → 成功：更新 localStorage，重发原始请求
 *          → 失败：清除认证，reload 跳转登录页
 *
 * 【并发刷新 — 答辩重点】
 *   isRefreshing 标志 + pendingQueue 队列：
 *   多个接口同时 401 时只刷新一次，其余排队等新 Token 后统一重发。
 */

// 导入 axios, { type InternalAxiosRequestConfig, type AxiosError 
import axios, { type InternalAxiosRequestConfig, type AxiosError } from 'axios';
// 导入 { getMessageApi } from './antdStaticApi';
import { getMessageApi } from './antdStaticApi';
// 导入 { chatWs } from '../services/chatService';
import { chatWs } from '../services/chatService';
// 导入 {
import {
  // 执行 getAuthConfig,
  getAuthConfig,
  // 执行 getStorageKey as getAuthStorageKey,
  getStorageKey as getAuthStorageKey,
  // 执行 setCurrentPageRole,
  setCurrentPageRole,
// 执行 } from '../store/AuthContext';
} from '../store/AuthContext';
// 导入 type { UserRole } from '../types';
import type { UserRole } from '../types';
// 导入 { getApiBaseUrl } from './apiConfig';
import { getApiBaseUrl } from './apiConfig';
// 导入 i18n from '../i18n';
import i18n from '../i18n';

// 扩展 Axios 配置：hideLoading 可让单次请求跳过全局 Loading
declare module 'axios' {
  // 执行 interface InternalAxiosRequestConfig {
  interface InternalAxiosRequestConfig {
    // 执行 hideLoading?: boolean;
    hideLoading?: boolean;
  // 结束代码块
  }
// 结束代码块
}

// ============================================================
// 自动重试 — 应对瞬时网络故障与服务端 5xx
// ============================================================
const MAX_RETRIES = 3; // 最大重试次数
const BASE_RETRY_DELAY = 1000; // 基础重试延迟（ms）

// ============================================================
// 全局 Loading 管理（引用计数，防止并发请求闪烁）
// ============================================================
let loadingCount = 0;
// 声明 closeLoading
let closeLoading: (() => void) | null = null;

// 函数 showGlobalLoading
function showGlobalLoading() {
  // 条件判断
  if (loadingCount === 0) {
    // 执行 closeLoading = getMessageApi().loading(i18…
    closeLoading = getMessageApi().loading(i18n.t('common.loading'), 0);
  // 结束代码块
  }
  // 执行 loadingCount++;
  loadingCount++;
// 结束代码块
}

// 函数 hideGlobalLoading
function hideGlobalLoading() {
  // 执行 loadingCount = Math.max(0, loadingCount - …
  loadingCount = Math.max(0, loadingCount - 1);
  // 条件判断
  if (loadingCount === 0 && closeLoading) {
    // 执行 closeLoading();
    closeLoading();
    // 执行 closeLoading = null;
    closeLoading = null;
  // 结束代码块
  }
// 结束代码块
}

// ============================================================
// 创建 Axios 实例（所有 service 共享此实例）
// ============================================================
const request = axios.create({
  timeout: 15000, // 15 秒超时
  // 执行 headers: { 'Content-Type': 'application/js…
  headers: { 'Content-Type': 'application/json' },
// 结束代码块
});

// ============================================================
// 请求拦截器 — 自动附加 Access Token
// ============================================================
request.interceptors.request.use(
  // 执行 (config: InternalAxiosRequestConfig) => {
  (config: InternalAxiosRequestConfig) => {
    // 执行 config.baseURL = getApiBaseUrl();
    config.baseURL = getApiBaseUrl();

    // 非静默请求 → 显示全局 Loading
    if (!config.hideLoading) {
      // 执行 showGlobalLoading();
      showGlobalLoading();
    // 结束代码块
    }

    // 读取当前标签页对应角色的 Token（由 AuthContext 提供）
    const { token } = getAuthConfig();
    // 条件判断
    if (token && config.headers) {
      // 附加到 Authorization 请求头，格式：Bearer <token>
      config.headers.Authorization = `Bearer ${token}`;
    // 结束代码块
    }
    // 返回
    return config;
  // 结束代码块
  },
  // 执行 (error) => {
  (error) => {
    // 执行 hideGlobalLoading();
    hideGlobalLoading();
    // 返回
    return Promise.reject(error);
  // 结束代码块
  }
// 执行 );
);

// ============================================================
// 响应拦截器 — 401 时自动刷新 Token
// ============================================================

/** 是否正在刷新 Token（防止并发刷新） */
// 声明 isRefreshing
let isRefreshing = false;

/** 等待新 Token 的请求队列（刷新期间的并发请求先排队） */
// 声明 pendingQueue
let pendingQueue: Array<{
  // 执行 resolve: (token: string) => void;
  resolve: (token: string) => void;
  // 执行 reject: (err: unknown) => void;
  reject: (err: unknown) => void;
// 执行 }> = [];
}> = [];

/**
 * 处理排队中的请求
 * @param token 新 Token（刷新成功）或 null（刷新失败）
 * @param error 刷新失败时的错误
 */
// 函数 processQueue
function processQueue(token: string | null, error: unknown = null) {
  // 执行 pendingQueue.forEach((p) => {
  pendingQueue.forEach((p) => {
    // 条件判断
    if (token)
      p.resolve(token); // 刷新成功 → 用新 Token 重发
    else p.reject(error); // 刷新失败 → 直接报错
  // 结束代码块
  });
  // 执行 pendingQueue = [];
  pendingQueue = [];
// 结束代码块
}

/**
 * 清除当前角色的认证信息并刷新页面（Token 无法刷新时调用）
 * 只清除当前标签页的角色，不影响其他角色的标签页
 */
// 函数 clearAuth
function clearAuth(role: UserRole | null) {
  // 条件判断
  if (role) {
    // 执行 localStorage.removeItem(getAuthStorageKey(…
    localStorage.removeItem(getAuthStorageKey(role, 'accessToken'));
    // 执行 localStorage.removeItem(getAuthStorageKey(…
    localStorage.removeItem(getAuthStorageKey(role, 'refreshToken'));
    // 执行 localStorage.removeItem(getAuthStorageKey(…
    localStorage.removeItem(getAuthStorageKey(role, 'user'));
    // 执行 setCurrentPageRole(null);
    setCurrentPageRole(null);
  // 结束代码块
  }
  // 刷新页面，触发路由守卫跳转到登录页
  window.location.reload();
// 结束代码块
}

// 执行 request.interceptors.response.use(
request.interceptors.response.use(
  // 成功响应：关闭 Loading，返回 response.data（省去业务代码写 .data.data）
  (response) => {
    // 执行 hideGlobalLoading();
    hideGlobalLoading();
    // 返回
    return response.data;
  // 结束代码块
  },

  // 错误响应处理
  async (error: AxiosError) => {
    // 声明 originalRequest
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      // 执行 _retried?: boolean;
      _retried?: boolean;
      // 执行 _retryCount?: number;
      _retryCount?: number;
      // 执行 _noRetry?: boolean;
      _noRetry?: boolean;
    // 结束代码块
    };
    // 声明变量
    const { role } = getAuthConfig();

    // 无论何种错误，先关闭本次 Loading
    hideGlobalLoading();

    // ==================== 401 Token 刷新逻辑 ====================
    if (error.response?.status === 401 && !originalRequest._retried) {
      // 登录接口或刷新接口本身返回 401 → 说明凭证彻底失效，清除认证信息
      const url = originalRequest.url || '';
      // 条件判断
      if (url.includes('/auth/login') || url.includes('/auth/refresh')) {
        // 执行 clearAuth(role);
        clearAuth(role);
        // 返回
        return Promise.reject(error);
      // 结束代码块
      }

      // 标记此请求已重试，防止无限循环
      originalRequest._retried = true;

      // 如果已有其他请求在刷新 Token → 当前请求排队等待
      if (isRefreshing) {
        // 返回
        return new Promise((resolve, reject) => {
          // 执行 pendingQueue.push({
          pendingQueue.push({
            // 执行 resolve: (newToken: string) => {
            resolve: (newToken: string) => {
              // 刷新成功后，用新 Token 重发本次请求
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              // 执行 resolve(request(originalRequest));
              resolve(request(originalRequest));
            // 结束代码块
            },
            // 执行 reject,
            reject,
          // 结束代码块
          });
        // 结束代码块
        });
      // 结束代码块
      }

      // 标记正在刷新，防止并发重复刷新
      isRefreshing = true;

      // 从 localStorage 读取当前角色的 Refresh Token
      const refreshToken = role
        // 执行 ? localStorage.getItem(getAuthStorageKey(r…
        ? localStorage.getItem(getAuthStorageKey(role, 'refreshToken'))
        // 执行 : localStorage.getItem('refreshToken');
        : localStorage.getItem('refreshToken');

      // 条件判断
      if (!refreshToken) {
        // 没有 Refresh Token → 直接清除认证信息
        isRefreshing = false;
        // 执行 clearAuth(role);
        clearAuth(role);
        // 返回
        return Promise.reject(error);
      // 结束代码块
      }

      // try
      try {
        // 调用刷新接口（不经过拦截器，避免循环）
        const res = await axios.post(`${getApiBaseUrl()}/auth/refresh`, { refreshToken });
        // 声明 newAccessToken
        const newAccessToken = res.data?.data?.accessToken;
        const newRefreshToken = res.data?.data?.refreshToken;

        if (!newAccessToken) {
          throw new Error('刷新失败');
        }

        // 将新 Token 保存到 localStorage（Refresh 轮转时一并更新）
        if (role) {
          localStorage.setItem(getAuthStorageKey(role, 'accessToken'), newAccessToken);
          if (newRefreshToken) {
            localStorage.setItem(getAuthStorageKey(role, 'refreshToken'), newRefreshToken);
          }
        } else {
          localStorage.setItem('accessToken', newAccessToken);
          if (newRefreshToken) {
            localStorage.setItem('refreshToken', newRefreshToken);
          }
        }

        // 执行 chatWs.ensureConnected(newAccessToken);
        chatWs.ensureConnected(newAccessToken);

        // 通知排队中的请求用新 Token 重发
        processQueue(newAccessToken);

        // 重发本次原始请求
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        // 返回
        return request(originalRequest);
      // 执行 } catch (refreshError) {
      } catch (refreshError) {
        // Refresh Token 也失效了 → 通知排队请求失败，清除认证信息
        processQueue(null, refreshError);
        // 执行 clearAuth(role);
        clearAuth(role);
        // 返回
        return Promise.reject(refreshError);
      // 执行 } finally {
      } finally {
        // 执行 isRefreshing = false;
        isRefreshing = false;
      // 结束代码块
      }
    // 结束代码块
    }

    // ==================== 自动重试逻辑 ====================
    if (shouldRetry(error, originalRequest)) {
      // 执行 originalRequest._retryCount = (originalReq…
      originalRequest._retryCount = (originalRequest._retryCount || 0) + 1;
      // 声明 delay
      const delay = originalRequest._retryCount * BASE_RETRY_DELAY;
      // await
      await sleep(delay);
      // 返回
      return request(originalRequest);
    // 结束代码块
    }

    // 不重试 → 直接抛出错误
    return Promise.reject(error);
  // 结束代码块
  }
// 执行 );
);

// ============================================================
// 重试判断：决定是否对本次错误进行自动重试
// ============================================================
function shouldRetry(
  // 执行 error: AxiosError,
  error: AxiosError,
  // 执行 config: InternalAxiosRequestConfig & { _re…
  config: InternalAxiosRequestConfig & { _retryCount?: number; _noRetry?: boolean }
// 执行 ): boolean {
): boolean {
  // 显式标记为不重试（如登录、刷新接口）
  if (config._noRetry) return false;

  // 已达最大重试次数
  if ((config._retryCount || 0) >= MAX_RETRIES) return false;

  // 有 HTTP 响应的情况
  if (error.response) {
    // 声明 status
    const status = error.response.status;
    // 5xx 服务器错误 → 重试
    if (status >= 500) return true;
    // 429 Too Many Requests → 重试
    if (status === 429) return true;
    // 401 由上方 Token 刷新逻辑处理，此处不重复重试
    // 其余 4xx 客户端错误 → 不重试
    return false;
  // 结束代码块
  }

  // 无响应（网络错误、超时、请求中断等）
  if (error.code === 'ERR_CANCELED') return false; // 主动取消不重试
  return true; // 其他网络错误/超时 → 重试
// 结束代码块
}

// 函数 sleep
function sleep(ms: number): Promise<void> {
  // 返回
  return new Promise((resolve) => setTimeout(resolve, ms));
// 结束代码块
}

// ============================================================
// 导出 Axios 实例 — 各 service 文件 import request from '../utils/request'
// ============================================================
export default request;
