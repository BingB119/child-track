/**
 * ============================================================
 * apiConfig.ts — 后端 API 地址解析模块
 * ============================================================
 *
 * 【模块职责】
 *   统一管理前端访问后端 REST API、WebSocket、健康检查的基地址。
 *   支持开发机 localhost、局域网手机调试、用户手动配置服务器。
 *
 * 【使用场景】
 *   - 电脑浏览器开发：默认 http://localhost:8080
 *   - 手机扫码访问 Vite（如 http://192.168.x.x:5173）：自动推断同 IP 的 8080 端口
 *   - 真机联调：登录页「服务器设置」写入 localStorage，或构建时 VITE_API_ORIGIN
 *
 * 【地址优先级】（从高到低）
 *   1. localStorage 中用户保存的地址
 *   2. 环境变量 VITE_API_ORIGIN（npm run mobile:sync 等脚本写入）
 *   3. 当前页面 hostname 非 localhost 时，推断 scheme://hostname:8080
 *   4. 兜底 http://localhost:8080
 */

// ────────────────────────────────────────────────────────────
// 本地存储键名
// ────────────────────────────────────────────────────────────

/** localStorage 键：移动端/答辩演示时手动配置的后端 Origin */
// 声明 STORAGE_KEY
const STORAGE_KEY = 'mobile_api_origin';

// ────────────────────────────────────────────────────────────
// Origin 读写（登录页「服务器设置」调用）
// ────────────────────────────────────────────────────────────

/**
 * 保存用户配置的后端根地址（不含路径，如 http://192.168.1.10:8080）。
 * 会自动去掉末尾斜杠。
 */
// 导出 function setApiOrigin(origin: string): void {
export function setApiOrigin(origin: string): void {
  // 声明 normalized
  const normalized = origin.trim().replace(/\/+$/, '');
  // 执行 localStorage.setItem(STORAGE_KEY, normaliz…
  localStorage.setItem(STORAGE_KEY, normalized);
// 结束代码块
}

/** 清除已保存的服务器地址，恢复为自动推断逻辑 */
// 导出 function clearApiOrigin(): void {
export function clearApiOrigin(): void {
  // 执行 localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
// 结束代码块
}

// ────────────────────────────────────────────────────────────
// 核心解析：getApiOrigin
// ────────────────────────────────────────────────────────────

/**
 * 解析当前应使用的后端 Origin（协议 + 主机 + 端口，无 /api 后缀）。
 * 按文件头「地址优先级」依次尝试。
 */
// 导出 function getApiOrigin(): string {
export function getApiOrigin(): string {
  // 开发模式：统一走 Vite 同源代理（https://IP:5173/api → 本机 8080）
  // 勿在手机上保存 http://IP:8080，否则 HTTPS 页面请求 HTTP 会被浏览器拦截（白屏/接口全挂）
  if (import.meta.env.DEV) {
    // 返回
    return window.location.origin;
  // 结束代码块
  }

  // 优先级 1：用户手动配置
  const stored = localStorage.getItem(STORAGE_KEY);
  // 条件判断
  if (stored) return stored.replace(/\/+$/, '');

  // 优先级 2：Vite 构建时注入的环境变量
  const envOrigin = import.meta.env.VITE_API_ORIGIN as string | undefined;
  // 条件判断
  if (envOrigin?.trim()) return envOrigin.trim().replace(/\/+$/, '');

  // 优先级 3：生产环境默认同源（Docker/Nginx 反代 /api、/ws，无需写 :8080）
  if (import.meta.env.PROD && typeof window !== 'undefined') {
    // 返回
    return window.location.origin;
  // 结束代码块
  }

  // 优先级 4：手机/局域网直连后端 8080（未走反代时）
  const { hostname } = window.location;
  // 条件判断
  if (
    // 执行 hostname &&
    hostname &&
    // 执行 hostname !== 'localhost' &&
    hostname !== 'localhost' &&
    // 执行 hostname !== '127.0.0.1' &&
    hostname !== '127.0.0.1' &&
    // 执行 !hostname.endsWith('.localhost')
    !hostname.endsWith('.localhost')
  // 执行 ) {
  ) {
    return `http://${hostname}:8080`;
  // 结束代码块
  }

  // 优先级 5：本地开发默认
  return 'http://localhost:8080';
// 结束代码块
}

// ────────────────────────────────────────────────────────────
// 派生 URL：REST / WebSocket / 健康检查
// ────────────────────────────────────────────────────────────

/** REST 接口统一前缀，例如 http://localhost:8080/api */
// 导出 function getApiBaseUrl(): string {
export function getApiBaseUrl(): string {
  // 返回
  return `${getApiOrigin()}/api`;
// 结束代码块
}

/**
 * 聊天 WebSocket 地址。
 * 根据 Origin 的 http/https 自动选择 ws/wss。
 */
// 导出 function getWsBaseUrl(): string {
export function getWsBaseUrl(): string {
  // 条件判断
  if (import.meta.env.DEV) {
    // 声明 wsProto
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}/ws/chat`;
  // 结束代码块
  }

  // 声明 origin
  const origin = getApiOrigin();
  // try
  try {
    // 声明 url
    const url = new URL(origin);
    // 声明 wsProto
    const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${url.host}/ws/chat`;
  // 执行 } catch {
  } catch {
    return 'ws://localhost:8080/ws/chat';
  // 结束代码块
  }
// 结束代码块
}

/** 健康检查 URL（用于登录前探测后端是否在线） */
// 导出 function getHealthCheckUrl(): string {
export function getHealthCheckUrl(): string {
  // 返回
  return `${getApiOrigin()}/api/health`;
// 结束代码块
}

/**
 * 探测后端是否可用。
 * @returns true 表示 HTTP 200 且响应体 code === 200
 */
// 导出 async function checkApiHealth(): Promise<boolean
export async function checkApiHealth(): Promise<boolean> {
  // try
  try {
    // 声明 res
    const res = await fetch(getHealthCheckUrl(), { method: 'GET' });
    // 声明 json
    const json = await res.json();
    // 返回
    return res.ok && json?.code === 200;
  // 执行 } catch {
  } catch {
    // 返回
    return false;
  // 结束代码块
  }
// 结束代码块
}
