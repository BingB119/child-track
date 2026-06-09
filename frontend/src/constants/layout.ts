/** 与 Ant Design Sider breakpoint="lg" (992px) 对齐 */
export const MOBILE_BREAKPOINT = '(max-width: 991.98px)';

export const MOBILE_BREAKPOINT_PX = 992;

/** 主内容区高度（桌面端） */
export const APP_CONTENT_HEIGHT = 'var(--app-content-height, calc(100dvh - 130px))';

/** 移动端主内容区（flex 布局下作为 fallback） */
export const APP_MOBILE_CONTENT_HEIGHT = 'var(--app-mobile-content-height, calc(100dvh - 180px))';

export const cardBodyStyle = {
  height: 'calc(100% - 57px)',
  padding: 0,
  display: 'flex',
  flexDirection: 'column' as const,
  minHeight: 0,
  overflow: 'hidden',
};

export function readMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_BREAKPOINT).matches;
}
