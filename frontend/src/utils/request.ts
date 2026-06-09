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

import axios, { type InternalAxiosRequestConfig, type AxiosError } from 'axios';
import { getMessageApi } from './antdStaticApi';
import { chatWs } from '../services/chatService';
import {
  getAuthConfig,
  getStorageKey as getAuthStorageKey,
  setCurrentPageRole,
} from '../store/AuthContext';
import type { UserRole } from '../types';
import { getApiBaseUrl } from './apiConfig';
import i18n from '../i18n';

// 扩展 Axios 配置：hideLoading 可让单次请求跳过全局 Loading
declare module 'axios' {
  interface InternalAxiosRequestConfig {
    hideLoading?: boolean;
  }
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
let closeLoading: (() => void) | null = null;

function showGlobalLoading() {
  if (loadingCount === 0) {
    closeLoading = getMessageApi().loading(i18n.t('common.loading'), 0);
  }
  loadingCount++;
}

function hideGlobalLoading() {
  loadingCount = Math.max(0, loadingCount - 1);
  if (loadingCount === 0 && closeLoading) {
    closeLoading();
    closeLoading = null;
  }
}

// ============================================================
// 创建 Axios 实例（所有 service 共享此实例）
// ============================================================
const request = axios.create({
  timeout: 15000, // 15 秒超时
  headers: { 'Content-Type': 'application/json' },
});

// ============================================================
// 请求拦截器 — 自动附加 Access Token
// ============================================================
request.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    config.baseURL = getApiBaseUrl();

    // 非静默请求 → 显示全局 Loading
    if (!config.hideLoading) {
      showGlobalLoading();
    }

    // 读取当前标签页对应角色的 Token（由 AuthContext 提供）
    const { token } = getAuthConfig();
    if (token && config.headers) {
      // 附加到 Authorization 请求头，格式：Bearer <token>
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    hideGlobalLoading();
    return Promise.reject(error);
  }
);

// ============================================================
// 响应拦截器 — 401 时自动刷新 Token
// ============================================================

/** 是否正在刷新 Token（防止并发刷新） */
let isRefreshing = false;

/** 等待新 Token 的请求队列（刷新期间的并发请求先排队） */
let pendingQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

/**
 * 处理排队中的请求
 * @param token 新 Token（刷新成功）或 null（刷新失败）
 * @param error 刷新失败时的错误
 */
function processQueue(token: string | null, error: unknown = null) {
  pendingQueue.forEach((p) => {
    if (token)
      p.resolve(token); // 刷新成功 → 用新 Token 重发
    else p.reject(error); // 刷新失败 → 直接报错
  });
  pendingQueue = [];
}

/**
 * 清除当前角色的认证信息并刷新页面（Token 无法刷新时调用）
 * 只清除当前标签页的角色，不影响其他角色的标签页
 */
function clearAuth(role: UserRole | null) {
  if (role) {
    localStorage.removeItem(getAuthStorageKey(role, 'accessToken'));
    localStorage.removeItem(getAuthStorageKey(role, 'refreshToken'));
    localStorage.removeItem(getAuthStorageKey(role, 'user'));
    setCurrentPageRole(null);
  }
  // 刷新页面，触发路由守卫跳转到登录页
  window.location.reload();
}

request.interceptors.response.use(
  // 成功响应：关闭 Loading，返回 response.data（省去业务代码写 .data.data）
  (response) => {
    hideGlobalLoading();
    return response.data;
  },

  // 错误响应处理
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retried?: boolean;
      _retryCount?: number;
      _noRetry?: boolean;
    };
    const { role } = getAuthConfig();

    // 无论何种错误，先关闭本次 Loading
    hideGlobalLoading();

    // ==================== 401 Token 刷新逻辑 ====================
    if (error.response?.status === 401 && !originalRequest._retried) {
      // 登录接口或刷新接口本身返回 401 → 说明凭证彻底失效，清除认证信息
      const url = originalRequest.url || '';
      if (url.includes('/auth/login') || url.includes('/auth/refresh')) {
        clearAuth(role);
        return Promise.reject(error);
      }

      // 标记此请求已重试，防止无限循环
      originalRequest._retried = true;

      // 如果已有其他请求在刷新 Token → 当前请求排队等待
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({
            resolve: (newToken: string) => {
              // 刷新成功后，用新 Token 重发本次请求
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              resolve(request(originalRequest));
            },
            reject,
          });
        });
      }

      // 标记正在刷新，防止并发重复刷新
      isRefreshing = true;

      // 从 localStorage 读取当前角色的 Refresh Token
      const refreshToken = role
        ? localStorage.getItem(getAuthStorageKey(role, 'refreshToken'))
        : localStorage.getItem('refreshToken');

      if (!refreshToken) {
        // 没有 Refresh Token → 直接清除认证信息
        isRefreshing = false;
        clearAuth(role);
        return Promise.reject(error);
      }

      try {
        // 调用刷新接口（不经过拦截器，避免循环）
        const res = await axios.post(`${getApiBaseUrl()}/auth/refresh`, { refreshToken });
        const newAccessToken = res.data?.data?.accessToken;

        if (!newAccessToken) {
          throw new Error('刷新失败');
        }

        // 将新 Access Token 保存到 localStorage
        if (role) {
          localStorage.setItem(getAuthStorageKey(role, 'accessToken'), newAccessToken);
        } else {
          localStorage.setItem('accessToken', newAccessToken);
        }

        chatWs.ensureConnected(newAccessToken);

        // 通知排队中的请求用新 Token 重发
        processQueue(newAccessToken);

        // 重发本次原始请求
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return request(originalRequest);
      } catch (refreshError) {
        // Refresh Token 也失效了 → 通知排队请求失败，清除认证信息
        processQueue(null, refreshError);
        clearAuth(role);
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // ==================== 自动重试逻辑 ====================
    if (shouldRetry(error, originalRequest)) {
      originalRequest._retryCount = (originalRequest._retryCount || 0) + 1;
      const delay = originalRequest._retryCount * BASE_RETRY_DELAY;
      await sleep(delay);
      return request(originalRequest);
    }

    // 不重试 → 直接抛出错误
    return Promise.reject(error);
  }
);

// ============================================================
// 重试判断：决定是否对本次错误进行自动重试
// ============================================================
function shouldRetry(
  error: AxiosError,
  config: InternalAxiosRequestConfig & { _retryCount?: number; _noRetry?: boolean }
): boolean {
  // 显式标记为不重试（如登录、刷新接口）
  if (config._noRetry) return false;

  // 已达最大重试次数
  if ((config._retryCount || 0) >= MAX_RETRIES) return false;

  // 有 HTTP 响应的情况
  if (error.response) {
    const status = error.response.status;
    // 5xx 服务器错误 → 重试
    if (status >= 500) return true;
    // 429 Too Many Requests → 重试
    if (status === 429) return true;
    // 401 由上方 Token 刷新逻辑处理，此处不重复重试
    // 其余 4xx 客户端错误 → 不重试
    return false;
  }

  // 无响应（网络错误、超时、请求中断等）
  if (error.code === 'ERR_CANCELED') return false; // 主动取消不重试
  return true; // 其他网络错误/超时 → 重试
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================
// 导出 Axios 实例 — 各 service 文件 import request from '../utils/request'
// ============================================================
export default request;
