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

// 导入 axios from 'axios';
import axios from 'axios';
// 导入 { getApiOrigin } from './apiConfig';
import { getApiOrigin } from './apiConfig';
// 导入 { getAuthConfig } from '../store/AuthContext';
import { getAuthConfig } from '../store/AuthContext';

/** 错误类型枚举 */
// 导出 type ErrorType = 'js' | 'promise' | 'react' | 'm
export type ErrorType = 'js' | 'promise' | 'react' | 'manual';

/** 上报的错误数据结构*/
// 导出 interface ErrorReport {
export interface ErrorReport {
  // 执行 type: ErrorType;
  type: ErrorType;
  // 执行 message: string;
  message: string;
  // 执行 stack?: string;
  stack?: string;
  // 执行 url: string;
  url: string;
  // 执行 line?: number;
  line?: number;
  // 执行 col?: number;
  col?: number;
  // 执行 timestamp: string;
  timestamp: string;
  // 执行 userId?: number;
  userId?: number;
  // 执行 userAgent: string;
  userAgent: string;
// 结束代码块
}

/** 缓存键：上报失败的错误临时存傛*/
// 声明 CACHE_KEY
const CACHE_KEY = 'error_monitor_cache';
/** 去重记录（errorHash →上报时间戳），防止短时间内重复上技*/
// 声明 reported
const reported = new Map<string, number>();
/** 5分钟内相同错误不重复上报 */
// 声明 DEDUP_INTERVAL
const DEDUP_INTERVAL = 5 * 60 * 1000;

/**
 * 生成错误哈希（用于去重判断）
 * 使用 message + url 作为唯一标识
 */
// 函数 hashError
function hashError(message: string, url: string): string {
  // 返回
  return `${message}||${url}`;
// 结束代码块
}

/**
 * 判断该错误是否应该上报（去重逻辑） */
// 函数 shouldReport
function shouldReport(hash: string): boolean {
  // 声明 last
  const last = reported.get(hash);
  // 条件判断
  if (!last) return true;
  // 返回
  return Date.now() - last > DEDUP_INTERVAL;
// 结束代码块
}

/**
 * 实际执行上报（发送到后端 /api/monitor/error：
 * 失败时将错误存入 localStorage 缓存
 */
// 函数 sendReport
async function sendReport(report: ErrorReport): Promise<void> {
  // try
  try {
    // 声明变量
    const { token } = getAuthConfig();
    // await
    await axios.post(
      // 执行 `${getApiOrigin()}/api/monitor/error`,
      `${getApiOrigin()}/api/monitor/error`,
      // 执行 report,
      report,
      // 执行 token ? { headers: { Authorization: `Beare…
      token ? { headers: { Authorization: `Bearer ${token}` } } : {}
    // 执行 );
    );
  // 执行 } catch {
  } catch {
    // 上报失败：存入本地缓存，下次启动时重试
    const cache: ErrorReport[] = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    // 执行 cache.push(report);
    cache.push(report);
    // 最多缓存 50 条，防止无限增长
    if (cache.length > 50) cache.splice(0, cache.length - 50);
    // 执行 localStorage.setItem(CACHE_KEY, JSON.strin…
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    // 日志
    console.warn('[ErrorMonitor] 上报失败，已缓存', report.message);
  // 结束代码块
  }
// 结束代码块
}

/**
 * 重试上报缓存的错误（每次应用启动时调用）
 */
// 函数 retryCache
async function retryCache(): Promise<void> {
  // 声明 cacheStr
  const cacheStr = localStorage.getItem(CACHE_KEY);
  // 条件判断
  if (!cacheStr) return;

  // 声明 cache
  const cache: ErrorReport[] = JSON.parse(cacheStr);
  // 条件判断
  if (cache.length === 0) return;

  // 日志
  console.info(`[ErrorMonitor] 重试上报 ${cache.length} 条缓存错误`);
  // 执行 localStorage.removeItem(CACHE_KEY);
  localStorage.removeItem(CACHE_KEY);

  // 循环
  for (const report of cache) {
    // await
    await sendReport(report);
  // 结束代码块
  }
// 结束代码块
}

/**
 * 主动上报错误（在 try/catch 成ErrorBoundary 中调用）
 * @param error   错误对象或错误消息字符串
 * @param type    错误类型（默记'manual'：
 * @param context 额外上下文信息（会附加到 message） */
// 导出 function report(error: Error | string, type: Err
export function report(error: Error | string, type: ErrorType = 'manual', context?: string): void {
  // 声明 message
  const message =
    // 执行 typeof error === 'string' ? error : `${err…
    typeof error === 'string' ? error : `${error.message}${context ? ` [${context}]` : ''}`;
  // 声明 stack
  const stack = error instanceof Error ? error.stack : undefined;
  // 声明 url
  const url = window.location.href;
  // 声明 hash
  const hash = hashError(message, url);

  // 去重检柎  if (!shouldReport(hash)) return;
  reported.set(hash, Date.now());

  // 尝试获取当前登录用户 ID
  const { token } = getAuthConfig();
  // 声明 userId
  let userId: number | undefined;
  // try
  try {
    // 条件判断
    if (token) {
      // 以JWT payload 中解构userId（base64 decode 中间段）
      const payload = JSON.parse(atob(token.split('.')[1]));
      // 执行 userId = payload.userId;
      userId = payload.userId;
    // 结束代码块
    }
  // 执行 } catch {
  } catch {
    /* 解析失败忽略 */
  // 结束代码块
  }

  // 声明 reportData
  const reportData: ErrorReport = {
    // 执行 type,
    type,
    // 执行 message,
    message,
    // 执行 stack,
    stack,
    // 执行 url,
    url,
    // 执行 timestamp: new Date().toISOString(),
    timestamp: new Date().toISOString(),
    // 执行 userId,
    userId,
    // 执行 userAgent: navigator.userAgent,
    userAgent: navigator.userAgent,
  // 结束代码块
  };

  // 执行 sendReport(reportData);
  sendReport(reportData);
// 结束代码块
}

/**
 * 初始化全局错误监控
 * 圀main.tsx 中调用一次，注册全局错误事件监听
 */
// 导出 function init(): void {
export function init(): void {
  // ---- 捕获未处理的 JS 运行时错误----
  window.onerror = (message, source, lineno, colno, error) => {
    // 声明 msg
    const msg = typeof message === 'string' ? message : String(message);
    // 声明 hash
    const hash = hashError(msg, source || window.location.href);

    // 条件判断
    if (shouldReport(hash)) {
      // 执行 reported.set(hash, Date.now());
      reported.set(hash, Date.now());
      // 声明 reportData
      const reportData: ErrorReport = {
        // 执行 type: 'js',
        type: 'js',
        // 执行 message: msg,
        message: msg,
        // 执行 stack: error?.stack,
        stack: error?.stack,
        // 执行 url: source || window.location.href,
        url: source || window.location.href,
        // 执行 line: lineno,
        line: lineno,
        // 执行 col: colno,
        col: colno,
        // 执行 timestamp: new Date().toISOString(),
        timestamp: new Date().toISOString(),
        // 执行 userAgent: navigator.userAgent,
        userAgent: navigator.userAgent,
      // 结束代码块
      };
      // 执行 sendReport(reportData);
      sendReport(reportData);
    // 结束代码块
    }
    return false; // 不阻止默认错误处理
  // 结束代码块
  };

  // ---- 捕获未处理的 Promise rejection ----
  window.addEventListener('unhandledrejection', (event) => {
    // 声明 message
    const message = event.reason?.message || String(event.reason) || 'Unhandled Promise Rejection';
    // 声明 hash
    const hash = hashError(message, window.location.href);

    // 条件判断
    if (shouldReport(hash)) {
      // 执行 reported.set(hash, Date.now());
      reported.set(hash, Date.now());
      // 声明 reportData
      const reportData: ErrorReport = {
        // 执行 type: 'promise',
        type: 'promise',
        // 执行 message,
        message,
        // 执行 stack: event.reason?.stack,
        stack: event.reason?.stack,
        // 执行 url: window.location.href,
        url: window.location.href,
        // 执行 timestamp: new Date().toISOString(),
        timestamp: new Date().toISOString(),
        // 执行 userAgent: navigator.userAgent,
        userAgent: navigator.userAgent,
      // 结束代码块
      };
      // 执行 sendReport(reportData);
      sendReport(reportData);
    // 结束代码块
    }
  // 结束代码块
  });

  // 应用启动时重试上报缓存的错误
  retryCache();

  // 日志
  console.info('[ErrorMonitor] 全局错误监控已启动');
// 结束代码块
}

/** 导出错误监控对象（方便统一导入） */
// 声明 errorMonitor
const errorMonitor = { init, report };
// 默认导出
export default errorMonitor;
