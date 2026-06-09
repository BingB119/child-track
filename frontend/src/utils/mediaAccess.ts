// 导入 i18n from '../i18n';
import i18n from '../i18n';

// 执行 type LegacyGetUserMedia = (
type LegacyGetUserMedia = (
  // 执行 constraints: MediaStreamConstraints,
  constraints: MediaStreamConstraints,
  // 执行 success: (stream: MediaStream) => void,
  success: (stream: MediaStream) => void,
  // 执行 error: (err: Error) => void
  error: (err: Error) => void
// 执行 ) => void;
) => void;

/** 兼容旧版 API，并确保 navigator.mediaDevices 可用 */
// 导出 function getMediaDevices(): MediaDevices | null 
export function getMediaDevices(): MediaDevices | null {
  // 条件判断
  if (typeof navigator === 'undefined') return null;

  // 条件判断
  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    // 返回
    return navigator.mediaDevices;
  // 结束代码块
  }

  // 声明 legacyGetUserMedia
  const legacyGetUserMedia = (
    // 执行 navigator as Navigator & {
    navigator as Navigator & {
      // 执行 getUserMedia?: LegacyGetUserMedia;
      getUserMedia?: LegacyGetUserMedia;
      // 执行 webkitGetUserMedia?: LegacyGetUserMedia;
      webkitGetUserMedia?: LegacyGetUserMedia;
      // 执行 mozGetUserMedia?: LegacyGetUserMedia;
      mozGetUserMedia?: LegacyGetUserMedia;
    // 结束代码块
    }
  // 执行 ).getUserMedia ||
  ).getUserMedia ||
    // 执行 (navigator as Navigator & { webkitGetUserM…
    (navigator as Navigator & { webkitGetUserMedia?: LegacyGetUserMedia }).webkitGetUserMedia ||
    // 执行 (navigator as Navigator & { mozGetUserMedi…
    (navigator as Navigator & { mozGetUserMedia?: LegacyGetUserMedia }).mozGetUserMedia;

  // 条件判断
  if (!legacyGetUserMedia) return null;

  // 声明 mediaDevices
  const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices);
  // 条件判断
  if (!mediaDevices.getUserMedia) {
    // 执行 mediaDevices.getUserMedia = (constraints: …
    mediaDevices.getUserMedia = (constraints: MediaStreamConstraints = {}) =>
      // 执行 new Promise<MediaStream>((resolve, reject)…
      new Promise<MediaStream>((resolve, reject) => {
        // 执行 legacyGetUserMedia.call(navigator, constra…
        legacyGetUserMedia.call(navigator, constraints, resolve, reject);
      // 结束代码块
      });
    // 执行 Object.defineProperty(navigator, 'mediaDev…
    Object.defineProperty(navigator, 'mediaDevices', {
      // 执行 value: mediaDevices,
      value: mediaDevices,
      // 执行 configurable: true,
      configurable: true,
    // 结束代码块
    });
  // 结束代码块
  }

  // 返回
  return navigator.mediaDevices;
// 结束代码块
}

// 导出 function getMediaAccessBlockReason(): string | n
export function getMediaAccessBlockReason(): string | null {
  // 条件判断
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    // 返回
    return i18n.t('media.insecureContext');
  // 结束代码块
  }
  // 声明 devices
  const devices = getMediaDevices();
  // 条件判断
  if (!devices || typeof devices.getUserMedia !== 'function') {
    // 返回
    return i18n.t('media.unavailable');
  // 结束代码块
  }
  // 返回
  return null;
// 结束代码块
}

// 导出 async function requestUserMedia(
export async function requestUserMedia(
  // 执行 constraints: MediaStreamConstraints
  constraints: MediaStreamConstraints
// 执行 ): Promise<MediaStream> {
): Promise<MediaStream> {
  // 声明 blockReason
  const blockReason = getMediaAccessBlockReason();
  // 条件判断
  if (blockReason) {
    // 执行 throw new Error(blockReason);
    throw new Error(blockReason);
  // 结束代码块
  }

  // try
  try {
    // 返回
    return await getMediaDevices()!.getUserMedia(constraints);
  // 执行 } catch (err: unknown) {
  } catch (err: unknown) {
    // 声明 error
    const error = err as Error;
    // 条件判断
    if (error.name === 'NotAllowedError') {
      // 执行 throw error;
      throw error;
    // 结束代码块
    }
    // 条件判断
    if (error.name === 'NotFoundError') {
      // 执行 throw error;
      throw error;
    // 结束代码块
    }
    // 执行 throw new Error(error.message || i18n.t('m…
    throw new Error(error.message || i18n.t('media.unavailable'));
  // 结束代码块
  }
// 结束代码块
}
