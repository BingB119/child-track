// 导入 { useEffect, useState } from 'react';
import { useEffect, useState } from 'react';
// 导入 { MOBILE_BREAKPOINT, readMobileViewport } from '../constan
import { MOBILE_BREAKPOINT, readMobileViewport } from '../constants/layout';

/** 监听视口是否处于移动端布局（≤991.98px，与 Ant Design lg 断点对齐） */
// 导出 function useIsMobile(): boolean {
export function useIsMobile(): boolean {
  // 声明变量
  const [isMobile, setIsMobile] = useState(readMobileViewport);

  // 副作用
  useEffect(() => {
    // 声明 mq
    const mq = window.matchMedia(MOBILE_BREAKPOINT);
    // 声明 sync
    const sync = () => setIsMobile(mq.matches);
    // 执行 sync();
    sync();
    // 执行 mq.addEventListener('change', sync);
    mq.addEventListener('change', sync);
    // 返回
    return () => mq.removeEventListener('change', sync);
  // 执行 }, []);
  }, []);

  // 返回
  return isMobile;
// 结束代码块
}
