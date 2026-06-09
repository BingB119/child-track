import { useEffect, useState } from 'react';
import { MOBILE_BREAKPOINT, readMobileViewport } from '../constants/layout';

/** 监听视口是否处于移动端布局（≤991.98px，与 Ant Design lg 断点对齐） */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(readMobileViewport);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_BREAKPOINT);
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
}
