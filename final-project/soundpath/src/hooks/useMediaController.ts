import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { FacingMode, MediaKind, MediaStatus } from '../types';

const DEMO_VIDEO_PATH = 'test-videos/street-walk.mp4';
const CAMERA_TIMEOUT_MS = 15_000;
const VIDEO_METADATA_TIMEOUT_MS = 20_000;

interface MediaController {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: MediaStatus;
  kind: MediaKind;
  facingMode: FacingMode;
  mirror: boolean;
  sourceLabel: string;
  error: string | null;
  /** 每次成功载入信号源都会自增，便于重新启动检测循环。 */
  sourceVersion: number;
  startCamera: (facing?: FacingMode) => Promise<boolean>;
  startDemo: () => Promise<boolean>;
  startFile: (file: File) => Promise<boolean>;
  ensureReady: () => Promise<boolean>;
  stopForPause: () => void;
  retry: () => Promise<boolean>;
  clearError: () => void;
}

function cameraErrorMessage(error: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return '当前页面不是 HTTPS 安全环境，浏览器会禁止调用摄像头。请使用 npm run dev 提供的 https://局域网IP:5173 访问，或先使用内置街景演示。';
  }
  if (!(error instanceof Error)) {
    return '摄像头启动失败，请重试，或上传本地视频。';
  }

  switch (error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '摄像头权限被拒绝。请在地址栏或系统设置中允许本站使用摄像头，然后点击“重试”。';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return '没有找到可用摄像头。可上传本地街景视频，或加载内置演示。';
    case 'NotReadableError':
    case 'TrackStartError':
      return '摄像头正被其他应用占用，或硬件暂时不可用。关闭其它相机应用后重试。';
    case 'OverconstrainedError':
      return '当前设备无法满足摄像头参数要求，请重试或使用视频文件。';
    case 'AbortError':
      return '摄像头启动被中断，请重试。';
    default:
      return `摄像头启动失败：${error.message || '未知错误'}。可重试或使用视频文件。`;
  }
}

function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('canplay', onLoaded);
      video.removeEventListener('error', onError);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(video.error?.message || '视频加载失败，请确认文件格式为 MP4 或 WebM。'));
    };
    const onLoaded = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) finish();
    };
    const onError = () => fail();
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('读取视频超时，请更换文件或重试。'));
    }, VIDEO_METADATA_TIMEOUT_MS);

    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('canplay', onLoaded);
    video.addEventListener('error', onError);
  });
}

function waitForCameraSignal(video: HTMLVideoElement, stream: MediaStream): Promise<void> {
  if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timeout);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('canplay', onLoaded);
      stream.removeEventListener('inactive', onInactive);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = (reason: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(reason));
    };
    const onLoaded = () => {
      if (video.videoWidth > 0) finish();
    };
    const onInactive = () => fail('摄像头视频轨道已停止。');
    const timeout = setTimeout(() => fail('等待摄像头画面超时，请重试。'), CAMERA_TIMEOUT_MS);

    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('canplay', onLoaded);
    stream.addEventListener('inactive', onInactive);
  });
}

/**
 * 管理摄像头与本地视频的生命周期。
 *
 * 关键资源释放：
 * - 切换信号源、暂停导航、组件卸载时停止所有 MediaStreamTrack；
 * - object URL 在替换或卸载时 revoke；
 * - 只允许最新一次异步行操作写回状态，防止快速切换产生串流。
 */
export function useMediaController(): MediaController {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const operationIdRef = useRef(0);
  const kindRef = useRef<MediaKind>('camera');
  const facingRef = useRef<FacingMode>('environment');
  const statusRef = useRef<MediaStatus>('idle');
  const mountedRef = useRef(true);

  const [status, setStatusState] = useState<MediaStatus>('idle');
  const [kind, setKindState] = useState<MediaKind>('camera');
  const [facingMode, setFacingModeState] = useState<FacingMode>('environment');
  const [mirror, setMirror] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('后置摄像头');
  const [error, setError] = useState<string | null>(null);
  const [sourceVersion, setSourceVersion] = useState(0);

  const setStatus = useCallback((next: MediaStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatusState(next);
  }, []);

  const setKind = useCallback((next: MediaKind) => {
    kindRef.current = next;
    if (mountedRef.current) setKindState(next);
  }, []);

  const setFacing = useCallback((next: FacingMode) => {
    facingRef.current = next;
    if (mountedRef.current) setFacingModeState(next);
  }, []);

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // 忽略已被浏览器停止的轨道。
        }
      }
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video?.srcObject) {
      try {
        video.pause();
      } catch {
        // 忽略。
      }
      video.srcObject = null;
    }
  }, []);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const clearVideoSource = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    try {
      video.pause();
    } catch {
      // 忽略。
    }
    video.removeAttribute('src');
    try {
      video.load();
    } catch {
      // 某些浏览器在清理 src 时不支持 load()，忽略。
    }
  }, []);

  const resetPlayback = useCallback(() => {
    releaseStream();
    revokeObjectUrl();
    clearVideoSource();
  }, [clearVideoSource, releaseStream, revokeObjectUrl]);

  const invalidatePendingOperation = useCallback(() => {
    operationIdRef.current += 1;
    return operationIdRef.current;
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: FacingMode = facingRef.current): Promise<boolean> => {
      const operationId = invalidatePendingOperation();
      resetPlayback();
      lastFileRef.current = null;
      setError(null);
      setKind('camera');
      setFacing(requestedFacing);
      setStatus('loading');
      setSourceLabel(requestedFacing === 'user' ? '前置摄像头' : '后置摄像头');
      setMirror(requestedFacing === 'user');

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        const message =
          '非 HTTPS 环境下浏览器禁止访问摄像头。请使用 npm run dev 生成的 https://局域网IP:5173，或使用内置街景演示。';
        if (mountedRef.current && operationId === operationIdRef.current) {
          setStatus('error');
          setError(message);
        }
        return false;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        if (mountedRef.current && operationId === operationIdRef.current) {
          setStatus('error');
          setError('当前浏览器不支持摄像头访问。请使用最新版 Chrome/Safari，或使用视频文件。');
        }
        return false;
      }

      let localStream: MediaStream | null = null;
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (
          !mountedRef.current ||
          operationId !== operationIdRef.current ||
          !videoRef.current
        ) {
          for (const track of localStream.getTracks()) track.stop();
          return false;
        }

        const video = videoRef.current;
        streamRef.current = localStream;
        video.srcObject = localStream;
        video.loop = false;
        video.muted = true;
        video.playsInline = true;

        await waitForCameraSignal(video, localStream);
        if (
          !mountedRef.current ||
          operationId !== operationIdRef.current ||
          !videoRef.current
        ) {
          for (const track of localStream.getTracks()) track.stop();
          return false;
        }

        await video.play();
        if (!mountedRef.current || operationId !== operationIdRef.current) return false;

        const actualFacing = localStream.getVideoTracks()[0]?.getSettings().facingMode;
        const resolvedFacing: FacingMode =
          actualFacing === 'user'
            ? 'user'
            : actualFacing === 'environment'
              ? 'environment'
              : requestedFacing;
        setFacing(resolvedFacing);
        setMirror(resolvedFacing === 'user');
        setSourceLabel(resolvedFacing === 'user' ? '前置摄像头' : '后置摄像头');
        setError(null);
        setStatus('ready');
        setSourceVersion((version) => version + 1);
        return true;
      } catch (cameraError) {
        if (localStream) {
          for (const track of localStream.getTracks()) track.stop();
        }
        if (streamRef.current === localStream) {
          streamRef.current = null;
          releaseStream();
          clearVideoSource();
        }
        if (mountedRef.current && operationId === operationIdRef.current) {
          setStatus('error');
          setError(cameraErrorMessage(cameraError));
        }
        return false;
      }
    },
    [
      clearVideoSource,
      invalidatePendingOperation,
      releaseStream,
      resetPlayback,
      setError,
      setFacing,
      setKind,
      setSourceLabel,
      setStatus,
    ],
  );

  const startDemo = useCallback(async (): Promise<boolean> => {
    const operationId = invalidatePendingOperation();
    resetPlayback();
    lastFileRef.current = null;
    setKind('demo');
    setFacing('environment');
    setMirror(false);
    setStatus('loading');
    setSourceLabel('内置街景演示');
    setError(null);

    const video = videoRef.current;
    if (!video) {
      if (mountedRef.current) {
        setStatus('error');
        setError('播放器尚未就绪，请重试。');
      }
      return false;
    }

    try {
      const url = new URL(`${import.meta.env.BASE_URL}${DEMO_VIDEO_PATH}`, window.location.href);
      video.src = url.toString();
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.load();

      await waitForVideoMetadata(video);
      if (!mountedRef.current || operationId !== operationIdRef.current) return false;
      await video.play();
      if (!mountedRef.current || operationId !== operationIdRef.current) return false;

      setStatus('ready');
      setSourceVersion((version) => version + 1);
      return true;
    } catch (demoError) {
      if (mountedRef.current && operationId === operationIdRef.current) {
        setStatus('error');
        setError(
          demoError instanceof Error
            ? `内置街景视频加载失败：${demoError.message}`
            : '内置街景视频加载失败，请上传本地视频。',
        );
      }
      return false;
    }
  }, [
    invalidatePendingOperation,
    resetPlayback,
    setError,
    setFacing,
    setKind,
    setSourceLabel,
    setStatus,
  ]);

  const startFile = useCallback(
    async (file: File): Promise<boolean> => {
      const looksLikeMp4 = /\.mp4$/i.test(file.name) || file.type === 'video/mp4';
      const looksLikeWebm = /\.webm$/i.test(file.name) || file.type === 'video/webm';
      if (!looksLikeMp4 && !looksLikeWebm) {
        invalidatePendingOperation();
        resetPlayback();
        lastFileRef.current = null;
        setKind('upload');
        setStatus('error');
        setSourceLabel(file.name);
        setError('请选择 MP4 或 WebM 格式的视频文件。');
        return false;
      }

      const operationId = invalidatePendingOperation();
      resetPlayback();
      lastFileRef.current = file;
      setKind('upload');
      setFacing('environment');
      setMirror(false);
      setStatus('loading');
      setSourceLabel(file.name);
      setError(null);

      const video = videoRef.current;
      if (!video) {
        if (mountedRef.current) {
          setStatus('error');
          setError('播放器尚未就绪，请重试。');
        }
        return false;
      }

      const objectUrl = URL.createObjectURL(file);
      objectUrlRef.current = objectUrl;

      try {
        video.src = objectUrl;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.load();

        await waitForVideoMetadata(video);
        if (!mountedRef.current || operationId !== operationIdRef.current) return false;
        await video.play();
        if (!mountedRef.current || operationId !== operationIdRef.current) return false;

        setStatus('ready');
        setSourceVersion((version) => version + 1);
        return true;
      } catch (fileError) {
        if (mountedRef.current && operationId === operationIdRef.current) {
          setStatus('error');
          setError(
            fileError instanceof Error
              ? `视频无法播放：${fileError.message}`
              : '视频无法播放，请换一个 MP4/WebM 文件。',
          );
        }
        return false;
      }
    },
    [
      invalidatePendingOperation,
      resetPlayback,
      setError,
      setFacing,
      setKind,
      setSourceLabel,
      setStatus,
    ],
  );

  const playLoadedVideo = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    if (!video) return false;
    try {
      if (video.ended) video.currentTime = 0;
      await video.play();
      setStatus('ready');
      setError(null);
      return true;
    } catch (playError) {
      setStatus('error');
      setError(
        `无法继续播放视频：${playError instanceof Error ? playError.message : '请点击重试'}。`,
      );
      return false;
    }
  }, [setError, setStatus]);

  const ensureReady = useCallback(async (): Promise<boolean> => {
    if (statusRef.current === 'loading') return false;

    if (kindRef.current === 'camera') {
      if (streamRef.current && statusRef.current === 'ready') {
        return playLoadedVideo();
      }
      return startCamera(facingRef.current);
    }

    if (kindRef.current === 'demo') {
      if (statusRef.current === 'ready' && videoRef.current?.src) return playLoadedVideo();
      return startDemo();
    }

    if (lastFileRef.current) {
      if (statusRef.current === 'ready' && videoRef.current?.src) return playLoadedVideo();
      return startFile(lastFileRef.current);
    }

    return false;
  }, [playLoadedVideo, startCamera, startDemo, startFile]);

  const stopForPause = useCallback(() => {
    invalidatePendingOperation();
    const currentKind = kindRef.current;
    if (currentKind === 'camera') {
      releaseStream();
      clearVideoSource();
      setStatus('idle');
      return;
    }

    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // 忽略。
      }
    }
    if (currentKind === 'demo') {
      setStatus('ready');
    } else if (currentKind === 'upload') {
      setStatus('ready');
    } else {
      setStatus('idle');
    }
  }, [clearVideoSource, invalidatePendingOperation, releaseStream, setStatus]);

  const retry = useCallback(async (): Promise<boolean> => {
    if (kindRef.current === 'camera') return startCamera(facingRef.current);
    if (kindRef.current === 'demo') return startDemo();
    if (kindRef.current === 'upload' && lastFileRef.current) {
      return startFile(lastFileRef.current);
    }
    return startCamera(facingRef.current);
  }, [startCamera, startDemo, startFile]);

  const clearError = useCallback(() => {
    setError(null);
    if (statusRef.current === 'error') setStatus('idle');
  }, [setStatus]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      operationIdRef.current += 1;
      releaseStream();
      revokeObjectUrl();
      const video = videoRef.current;
      if (video) {
        try {
          video.pause();
        } catch {
          // 忽略。
        }
        video.removeAttribute('src');
      }
    };
  }, [releaseStream, revokeObjectUrl]);

  return {
    videoRef,
    status,
    kind,
    facingMode,
    mirror,
    sourceLabel,
    error,
    sourceVersion,
    startCamera,
    startDemo,
    startFile,
    ensureReady,
    stopForPause,
    retry,
    clearError,
  };
}
