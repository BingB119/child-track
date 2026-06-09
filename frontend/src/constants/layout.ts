/** 与 Ant Design Sider breakpoint="lg" (992px) 对齐 */
// 导出 const MOBILE_BREAKPOINT = '(max-width: 991.98px)
export const MOBILE_BREAKPOINT = '(max-width: 991.98px)';

// 导出 const MOBILE_BREAKPOINT_PX = 992;
export const MOBILE_BREAKPOINT_PX = 992;

/** 主内容区高度（桌面端） */
// 导出 const APP_CONTENT_HEIGHT = 'var(--app-content-he
export const APP_CONTENT_HEIGHT = 'var(--app-content-height, calc(100dvh - 130px))';

/** 移动端主内容区（flex 布局下作为 fallback） */
// 导出 const APP_MOBILE_CONTENT_HEIGHT = 'var(--app-mob
export const APP_MOBILE_CONTENT_HEIGHT = 'var(--app-mobile-content-height, calc(100dvh - 180px))';

// 导出 const cardBodyStyle = {
export const cardBodyStyle = {
  // 执行 height: 'calc(100% - 57px)',
  height: 'calc(100% - 57px)',
  // 执行 padding: 0,
  padding: 0,
  // 执行 display: 'flex',
  display: 'flex',
  // 执行 flexDirection: 'column' as const,
  flexDirection: 'column' as const,
  // 执行 minHeight: 0,
  minHeight: 0,
  // 执行 overflow: 'hidden',
  overflow: 'hidden',
// 结束代码块
};

// 导出 function readMobileViewport(): boolean {
export function readMobileViewport(): boolean {
  // 返回
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_BREAKPOINT).matches;
// 结束代码块
}
