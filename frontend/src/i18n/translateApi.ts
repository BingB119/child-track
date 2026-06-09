/**
 * ============================================================
 * translateApi.ts — 后端 API 消息国际化适配
 * ============================================================
 *
 * 【模块职责】
 *   后端错误/提示文案可能是固定中文或英文字符串；
 *   本模块在展示给用户前，映射为当前 i18n 语言下的翻译。
 *
 * 【处理策略】
 *   1. 带秒数的「请 N 秒后再试」类消息 → 用插值模板 api.pleaseWait
 *   2. 常见固定句 → 查表映射到 locales 中的 key
 *   3. 无法识别 → 原样返回（便于调试新接口文案）
 *
 * 【调用位置】
 *   请求封装、登录/注册等展示 response.message 的地方。
 */

// 导入 i18n from './index';
import i18n from './index';

/**
 * 将后端返回的 message 转为当前界面语言。
 *
 * @param message 接口 JSON 中的 message 字段，可为空
 * @returns 翻译后的字符串；空输入返回 ''
 */
// 导出 function translateApiMessage(message: string | u
export function translateApiMessage(message: string | undefined | null): string {
  // 条件判断
  if (!message) return '';
  // 声明 m
  const m = message.trim();

  // ── 动态文案：限流倒计时（中英文两种正则）──
  const waitZh = m.match(/^请(\d+)秒后再试$/);
  // 条件判断
  if (waitZh) return i18n.t('api.pleaseWait', { seconds: waitZh[1] });

  // 声明 waitEn
  const waitEn = m.match(/^please wait (\d+)s$/i);
  // 条件判断
  if (waitEn) return i18n.t('api.pleaseWait', { seconds: waitEn[1] });

  // ── 静态文案：后端原文 → i18n key ──
  const map: Record<string, string> = {
    // 执行 '请求过于频繁，请稍后再试': 'api.tooManyRequests',
    '请求过于频繁，请稍后再试': 'api.tooManyRequests',
    // 执行 '验证码请求过于频繁，请稍后再试': 'api.tooManyRequests',
    '验证码请求过于频繁，请稍后再试': 'api.tooManyRequests',
    // 执行 '服务器内部错误': 'api.serverError',
    '服务器内部错误': 'api.serverError',
    // 执行 'Too many requests, please try again later…
    'Too many requests, please try again later': 'api.tooManyRequests',
    // 执行 'Internal server error': 'api.serverError'…
    'Internal server error': 'api.serverError',
  // 结束代码块
  };

  // 声明 key
  const key = map[m];
  // 条件判断
  if (key) return i18n.t(key);

  // 未收录的文案保持原样，避免吞掉有用信息
  return m;
// 结束代码块
}
