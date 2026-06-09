/**
 * ============================================================
 * errorMonitor.ts —前端错误监控与上技
 * ============================================================
 *
 * 【用途】
 *   全局捕获前端运行时错误，收集错误信息并上报到后端：
 *   便于开发者追踪线上问题】 *
 * 【捕获方式】
 *   1. window.onerror            —JS 运行时错误（未捕获异常）
 *   2. window.unhandledrejection —Promise 未处理rejection
 *   3. errorMonitor.report()    —手动主动上报（如 try/catch 块内：
 *   4. ErrorBoundary 组件        —React 组件渲染错误
 *
 * 【上报策略】
 *   - 同一错误（相同message+url 哈希：分钟内只上报一次（防刷：
 *   - 上报失败时存免localStorage 缓存，下次初始化时重误
 *   - 上报接口：POST /api/monitor/error
 *
 * 【错误数据结构】
 *   { type, message, stack, url, line, col, timestamp, userId, userAgent }
 */

import axios from 'axios';
import { getApiOrigin } from './apiConfig';
import { getAuthConfig } from '../store/AuthContext';

/** 错误类型枚举 */
export type ErrorType = 'js' | 'promise' | 'react' | 'manual';

/** 上报的错误数据结构*/
export interface ErrorReport {
  type: ErrorType;
  message: string;
  stack?: string;
  url: string;
  line?: number;
  col?: number;
  timestamp: string;
  userId?: number;
  userAgent: string;
}

/** 缓存键：上报失败的错误临时存傛*/
const CACHE_KEY = 'error_monitor_cache';
/** 去重记录（errorHash →上报时间戳），防止短时间内重复上技*/
const reported = new Map<string, number>();
/** 5分钟内相同错误不重复上报 */
const DEDUP_INTERVAL = 5 * 60 * 1000;

/**
 * 生成错误哈希（用于去重判断）
 * 使用 message + url 作为唯一标识
 */
function hashError(message: string, url: string): string {
  return `${message}||${url}`;
}

/**
 * 判断该错误是否应该上报（去重逻辑） */
function shouldReport(hash: string): boolean {
  const last = reported.get(hash);
  if (!last) return true;
  return Date.now() - last > DEDUP_INTERVAL;
}

/**
 * 实际执行上报（发送到后端 /api/monitor/error：
 * 失败时将错误存入 localStorage 缓存
 */
async function sendReport(report: ErrorReport): Promise<void> {
  try {
    const { token } = getAuthConfig();
    await axios.post(
      `${getApiOrigin()}/api/monitor/error`,
      report,
      token ? { headers: { Authorization: `Bearer ${token}` } } : {}
    );
  } catch {
    // 上报失败：存入本地缓存，下次启动时重试
    const cache: ErrorReport[] = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    cache.push(report);
    // 最多缓存 50 条，防止无限增长
    if (cache.length > 50) cache.splice(0, cache.length - 50);
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    console.warn('[ErrorMonitor] 上报失败，已缓存', report.message);
  }
}

/**
 * 重试上报缓存的错误（每次应用启动时调用）
 */
async function retryCache(): Promise<void> {
  const cacheStr = localStorage.getItem(CACHE_KEY);
  if (!cacheStr) return;

  const cache: ErrorReport[] = JSON.parse(cacheStr);
  if (cache.length === 0) return;

  console.info(`[ErrorMonitor] 重试上报 ${cache.length} 条缓存错误`);
  localStorage.removeItem(CACHE_KEY);

  for (const report of cache) {
    await sendReport(report);
  }
}

/**
 * 主动上报错误（在 try/catch 成ErrorBoundary 中调用）
 * @param error   错误对象或错误消息字符串
 * @param type    错误类型（默记'manual'：
 * @param context 额外上下文信息（会附加到 message） */
export function report(error: Error | string, type: ErrorType = 'manual', context?: string): void {
  const message =
    typeof error === 'string' ? error : `${error.message}${context ? ` [${context}]` : ''}`;
  const stack = error instanceof Error ? error.stack : undefined;
  const url = window.location.href;
  const hash = hashError(message, url);

  // 去重检柎  if (!shouldReport(hash)) return;
  reported.set(hash, Date.now());

  // 尝试获取当前登录用户 ID
  const { token } = getAuthConfig();
  let userId: number | undefined;
  try {
    if (token) {
      // 以JWT payload 中解构userId（base64 decode 中间段）
      const payload = JSON.parse(atob(token.split('.')[1]));
      userId = payload.userId;
    }
  } catch {
    /* 解析失败忽略 */
  }

  const reportData: ErrorReport = {
    type,
    message,
    stack,
    url,
    timestamp: new Date().toISOString(),
    userId,
    userAgent: navigator.userAgent,
  };

  sendReport(reportData);
}

/**
 * 初始化全局错误监控
 * 圀main.tsx 中调用一次，注册全局错误事件监听
 */
export function init(): void {
  // ---- 捕获未处理的 JS 运行时错误----
  window.onerror = (message, source, lineno, colno, error) => {
    const msg = typeof message === 'string' ? message : String(message);
    const hash = hashError(msg, source || window.location.href);

    if (shouldReport(hash)) {
      reported.set(hash, Date.now());
      const reportData: ErrorReport = {
        type: 'js',
        message: msg,
        stack: error?.stack,
        url: source || window.location.href,
        line: lineno,
        col: colno,
        timestamp: new Date().toISOString(),
        userAgent: navigator.userAgent,
      };
      sendReport(reportData);
    }
    return false; // 不阻止默认错误处理
  };

  // ---- 捕获未处理的 Promise rejection ----
  window.addEventListener('unhandledrejection', (event) => {
    const message = event.reason?.message || String(event.reason) || 'Unhandled Promise Rejection';
    const hash = hashError(message, window.location.href);

    if (shouldReport(hash)) {
      reported.set(hash, Date.now());
      const reportData: ErrorReport = {
        type: 'promise',
        message,
        stack: event.reason?.stack,
        url: window.location.href,
        timestamp: new Date().toISOString(),
        userAgent: navigator.userAgent,
      };
      sendReport(reportData);
    }
  });

  // 应用启动时重试上报缓存的错误
  retryCache();

  console.info('[ErrorMonitor] 全局错误监控已启动');
}

/** 导出错误监控对象（方便统一导入） */
const errorMonitor = { init, report };
export default errorMonitor;
