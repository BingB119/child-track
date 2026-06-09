import i18n from '../i18n';

type LegacyGetUserMedia = (
  constraints: MediaStreamConstraints,
  success: (stream: MediaStream) => void,
  error: (err: Error) => void
) => void;

/** 兼容旧版 API，并确保 navigator.mediaDevices 可用 */
export function getMediaDevices(): MediaDevices | null {
  if (typeof navigator === 'undefined') return null;

  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    return navigator.mediaDevices;
  }

  const legacyGetUserMedia = (
    navigator as Navigator & {
      getUserMedia?: LegacyGetUserMedia;
      webkitGetUserMedia?: LegacyGetUserMedia;
      mozGetUserMedia?: LegacyGetUserMedia;
    }
  ).getUserMedia ||
    (navigator as Navigator & { webkitGetUserMedia?: LegacyGetUserMedia }).webkitGetUserMedia ||
    (navigator as Navigator & { mozGetUserMedia?: LegacyGetUserMedia }).mozGetUserMedia;

  if (!legacyGetUserMedia) return null;

  const mediaDevices = navigator.mediaDevices ?? ({} as MediaDevices);
  if (!mediaDevices.getUserMedia) {
    mediaDevices.getUserMedia = (constraints: MediaStreamConstraints = {}) =>
      new Promise<MediaStream>((resolve, reject) => {
        legacyGetUserMedia.call(navigator, constraints, resolve, reject);
      });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: mediaDevices,
      configurable: true,
    });
  }

  return navigator.mediaDevices;
}

export function getMediaAccessBlockReason(): string | null {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return i18n.t('media.insecureContext');
  }
  const devices = getMediaDevices();
  if (!devices || typeof devices.getUserMedia !== 'function') {
    return i18n.t('media.unavailable');
  }
  return null;
}

export async function requestUserMedia(
  constraints: MediaStreamConstraints
): Promise<MediaStream> {
  const blockReason = getMediaAccessBlockReason();
  if (blockReason) {
    throw new Error(blockReason);
  }

  try {
    return await getMediaDevices()!.getUserMedia(constraints);
  } catch (err: unknown) {
    const error = err as Error;
    if (error.name === 'NotAllowedError') {
      throw error;
    }
    if (error.name === 'NotFoundError') {
      throw error;
    }
    throw new Error(error.message || i18n.t('media.unavailable'));
  }
}
