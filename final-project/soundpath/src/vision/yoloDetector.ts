import type { InferenceSession, Tensor } from 'onnxruntime-web';
import type {
  EngineState,
  InferenceBackend,
  NormalizedBox,
  RawDetection,
} from '../types';
import { getTargetClass, TARGET_CLASS_IDS } from './classes';

const MODEL_INPUT_SIZE = 640;
const CONFIDENCE_THRESHOLD = 0.45;
const IOU_THRESHOLD = 0.45;
const MODEL_ATTRIBUTES = 4 + 80;
const TARGET_CLASS_IDS_ARRAY = [...TARGET_CLASS_IDS];

export interface NmsCandidate extends RawDetection {
  /** 用于 NMS 的原始置信度排序键。 */
  sortScore: number;
}

export interface LoadProgress {
  stage: 'download' | 'compile' | 'warmup';
  progress: number;
  detail?: string;
}

type ProgressCallback = (progress: LoadProgress) => void;

interface LetterboxTransform {
  scale: number;
  padX: number;
  padY: number;
  sourceWidth: number;
  sourceHeight: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 类别内 NMS，IoU 阈值默认 0.45（与需求一致）。 */
export function nonMaxSuppression(
  candidates: readonly NmsCandidate[],
  iouThreshold: number = IOU_THRESHOLD,
): RawDetection[] {
  const sorted = [...candidates].sort((a, b) => b.sortScore - a.sortScore);
  const kept: RawDetection[] = [];

  for (const candidate of sorted) {
    let suppressed = false;
    for (const existing of kept) {
      if (existing.classId !== candidate.classId) continue;
      if (boxIou(candidate.box, existing.box) > iouThreshold) {
        suppressed = true;
        break;
      }
    }
    if (!suppressed) {
      const { sortScore: _sortScore, ...detection } = candidate;
      void _sortScore;
      kept.push(detection);
    }
  }

  return kept;
}

function boxIou(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (intersection <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

function defaultEngineState(): EngineState {
  return {
    status: 'loading',
    backend: null,
    progress: 0,
    stage: '准备加载模型',
    message: null,
    fallbackReason: null,
  };
}

/**
 * YOLOv8（n/s）+ onnxruntime-web 检测器。
 *
 * - 优先 WebGPU；会话创建或预热失败时自动完整回退到 WASM。
 * - 只保留 13 个与出行相关的 COCO 类别，然后做类别内 NMS。
 * - 每个输出 Tensor 只在单帧内使用，帧结束后即解除引用；暂停时还可调用
 *   releaseFrameResources() 释放预处理画布和 float32 输入缓存。
 */
export class YoloDetector {
  private session: InferenceSession | null = null;
  private ort: typeof import('onnxruntime-web/webgpu') | null = null;
  private inputName = 'images';
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private inputData: Float32Array | null = null;
  private inputTensor: Tensor | null = null;
  private busy = false;
  private releaseRequested = false;
  private destroyed = false;

  backend: InferenceBackend | null = null;
  lastInferenceMs = 0;
  readonly engineState: EngineState = defaultEngineState();

  /**
   * 加载公开的真实模型。modelUrl 默认由 App 指向 /models/yolov8n.onnx。
   */
  async load(modelUrl: string, onProgress?: ProgressCallback): Promise<EngineState> {
    this.engineState.status = 'loading';
    this.engineState.progress = 0;
    this.engineState.stage = '加载 ONNX Runtime';
    this.engineState.message = null;
    this.engineState.fallbackReason = null;
    onProgress?.({ stage: 'download', progress: 0, detail: '加载 ONNX Runtime' });

    const ort = await import('onnxruntime-web/webgpu');
    if (this.destroyed) throw new Error('检测器已被释放');
    this.ort = ort;

    this.configureOrt(ort);
    const modelData = await this.fetchModel(modelUrl, onProgress);
    if (this.destroyed) throw new Error('检测器已被释放');

    this.engineState.stage = '编译推理会话';
    this.engineState.progress = 70;
    onProgress?.({ stage: 'compile', progress: 70, detail: '初始化推理后端' });

    let fallbackReason: string | null = null;
    let session: InferenceSession | null = null;
    let backend: InferenceBackend | null = null;

    if (this.hasWebGpu()) {
      try {
        this.engineState.stage = '尝试 WebGPU 加速';
        onProgress?.({ stage: 'compile', progress: 76, detail: '尝试 WebGPU 加速' });
        session = await this.createAndWarmupSession(ort, modelData, 'webgpu', onProgress);
        backend = 'webgpu';
      } catch (error) {
        fallbackReason = error instanceof Error ? error.message : String(error);
        console.warn('[SoundPath] WebGPU 初始化失败，自动回退 WASM：', error);
        if (session) {
          try {
            await session.release();
          } catch {
            // 忽略回退时的资源释放异常。
          }
          session = null;
        }
      }
    } else {
      fallbackReason = '当前浏览器或设备不支持 WebGPU';
    }

    if (!session) {
      this.engineState.stage = '回退至 WASM 推理';
      this.engineState.fallbackReason = fallbackReason;
      onProgress?.({
        stage: 'compile',
        progress: 82,
        detail: 'WebGPU 不可用，正在启动 WASM',
      });
      session = await this.createAndWarmupSession(ort, modelData, 'wasm', onProgress);
      backend = 'wasm';
    }

    if (this.destroyed) {
      await session.release();
      throw new Error('检测器已被释放');
    }

    this.session = session;
    this.backend = backend;
    this.engineState.status = 'ready';
    this.engineState.progress = 100;
    this.engineState.stage = backend === 'webgpu' ? 'WebGPU 加速已就绪' : 'WASM 推理已就绪';
    this.engineState.backend = backend;
    this.engineState.fallbackReason = fallbackReason;
    onProgress?.({ stage: 'warmup', progress: 100, detail: '模型已就绪' });
    return this.engineState;
  }

  async detect(source: HTMLVideoElement): Promise<RawDetection[]> {
    if (!this.session || !this.ort || this.busy || this.destroyed) return [];
    if (source.readyState < 2 || source.videoWidth <= 0 || source.videoHeight <= 0) return [];

    this.busy = true;
    const startedAt = performance.now();
    this.inputTensor = null;
    let outputTensor: Tensor | null = null;

    try {
      this.releaseRequested = false;
      const transform = this.preprocess(source);
      if (!transform) return [];

      this.inputTensor = new this.ort.Tensor('float32', this.inputData!, [
        1,
        3,
        MODEL_INPUT_SIZE,
        MODEL_INPUT_SIZE,
      ]);

      const outputs = await this.session.run({ [this.inputName]: this.inputTensor });
      const outputName = this.session.outputNames[0];
      outputTensor = outputs[outputName] ?? Object.values(outputs)[0] ?? null;
      if (!outputTensor) throw new Error('ONNX 模型没有返回输出张量');

      const detections = this.postprocess(outputTensor, transform);
      this.lastInferenceMs = performance.now() - startedAt;
      return detections;
    } finally {
      this.busy = false;
      this.inputTensor = null;
      outputTensor = null;
      if (this.releaseRequested) {
        this.clearFrameResourcesNow();
        this.releaseRequested = false;
      }
    }
  }

  /** 释放逐帧 Tensor / 预处理缓存；若推理正在进行，会在帧结束后立即释放。 */
  releaseFrameResources(): void {
    this.releaseRequested = true;
    if (!this.busy) {
      this.clearFrameResourcesNow();
      this.releaseRequested = false;
    }
  }

  dispose(): void {
    this.destroyed = true;
    this.releaseFrameResources();
    const session = this.session;
    this.session = null;
    this.ort = null;
    if (session) {
      void session.release().catch(() => undefined);
    }
  }

  private configureOrt(ort: typeof import('onnxruntime-web/webgpu')): void {
    const base = import.meta.env.BASE_URL || '/';
    ort.env.wasm.wasmPaths = new URL(`${base}ort/`, window.location.href).toString();
    const crossOriginIsolated =
      typeof globalThis.crossOriginIsolated === 'boolean' && globalThis.crossOriginIsolated;
    // SharedArrayBuffer + 多线程 WASM 只在跨源隔离页面中可用。
    ort.env.wasm.numThreads = crossOriginIsolated
      ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2))
      : 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.proxy = false;
    ort.env.logLevel = 'error';
  }

  private hasWebGpu(): boolean {
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    return typeof nav.gpu?.requestAdapter === 'function';
  }

  private async createAndWarmupSession(
    ort: typeof import('onnxruntime-web/webgpu'),
    modelData: Uint8Array,
    backend: InferenceBackend,
    onProgress?: ProgressCallback,
  ): Promise<InferenceSession> {
    const options =
      backend === 'webgpu'
        ? {
            executionProviders: ['webgpu'],
            graphOptimizationLevel: 'all' as const,
          }
        : {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all' as const,
            executionMode: 'sequential' as const,
          };

    const session = await ort.InferenceSession.create(modelData, options);
    if (session.inputNames.length === 0) {
      await session.release();
      throw new Error('ONNX 模型没有输入节点');
    }
    this.inputName = session.inputNames[0];

    this.engineState.stage = backend === 'webgpu' ? '预热 WebGPU 模型' : '预热 WASM 模型';
    onProgress?.({
      stage: 'warmup',
      progress: 94,
      detail: backend === 'webgpu' ? '预热 WebGPU 模型' : '预热 WASM 模型',
    });

    // 用全零真实张量跑一次完整前向，确保后端图执行器、显存/内存分配都正常。
    // 预热失败说明该后端无法真正推理，外层会回退到 WASM。
    let warmupTensor: Tensor | null = null;
    try {
      warmupTensor = new ort.Tensor(
        'float32',
        new Float32Array(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE),
        [1, 3, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE],
      );
      const outputs = await session.run({ [this.inputName]: warmupTensor });
      const output = Object.values(outputs)[0];
      if (!output || !(output.data instanceof Float32Array)) {
        throw new Error('模型预热未返回有效 float32 输出');
      }
    } catch (error) {
      await session.release().catch(() => undefined);
      throw error;
    } finally {
      warmupTensor = null;
    }

    return session;
  }

  private async fetchModel(
    modelUrl: string,
    onProgress?: ProgressCallback,
  ): Promise<Uint8Array> {
    const response = await fetch(modelUrl, {
      cache: 'force-cache',
      headers: { Accept: 'application/octet-stream' },
    });
    if (!response.ok) {
      throw new Error(
        `模型下载失败（HTTP ${response.status}）。请确认 public/models/yolov8n.onnx 存在，` +
          '或运行 `npm run download:model`。',
      );
    }

    const total = Number(response.headers.get('content-length') || 0);
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      throw new Error('模型地址返回了 HTML 页面，而不是 ONNX 文件。请检查部署路径。');
    }

    if (!response.body) {
      const buffer = new Uint8Array(await response.arrayBuffer());
      this.validateModelBytes(buffer);
      onProgress?.({ stage: 'download', progress: 70, detail: '模型加载完成' });
      return buffer;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) {
        const percent = Math.min(69, Math.round((received / total) * 69));
        onProgress?.({
          stage: 'download',
          progress: percent,
          detail: `下载模型 ${Math.round((received / total) * 100)}%`,
        });
      }
    }

    const modelData = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      modelData.set(chunk, offset);
      offset += chunk.byteLength;
    }
    this.validateModelBytes(modelData);
    onProgress?.({ stage: 'download', progress: 70, detail: '模型加载完成' });
    return modelData;
  }

  private validateModelBytes(bytes: Uint8Array): void {
    if (bytes.byteLength < 5 * 1024 * 1024) {
      throw new Error('模型文件过小，可能未正确下载。请运行 `npm run download:model -- --force`。');
    }
    if (bytes[0] === 0x3c) {
      throw new Error('模型文件是 HTML 内容，请检查 public/models/yolov8n.onnx。');
    }
  }

  private preprocess(source: HTMLVideoElement): LetterboxTransform | null {
    if (!this.context || !this.canvas || !this.inputData) {
      this.ensurePreprocessBuffers();
    }
    if (!this.context || !this.canvas || !this.inputData) return null;

    const sourceWidth = source.videoWidth;
    const sourceHeight = source.videoHeight;
    const scale = Math.min(MODEL_INPUT_SIZE / sourceWidth, MODEL_INPUT_SIZE / sourceHeight);
    const drawWidth = Math.max(1, Math.round(sourceWidth * scale));
    const drawHeight = Math.max(1, Math.round(sourceHeight * scale));
    const padX = Math.floor((MODEL_INPUT_SIZE - drawWidth) / 2);
    const padY = Math.floor((MODEL_INPUT_SIZE - drawHeight) / 2);

    const ctx = this.context;
    ctx.fillStyle = '#727272';
    ctx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
    ctx.drawImage(source, padX, padY, drawWidth, drawHeight);

    const rgba = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data;
    const input = this.inputData;
    const planeSize = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
    const scaleFactor = 1 / 255;
    for (let rgbaIndex = 0, pixelIndex = 0; rgbaIndex < rgba.length; rgbaIndex += 4, pixelIndex += 1) {
      input[pixelIndex] = rgba[rgbaIndex] * scaleFactor;
      input[planeSize + pixelIndex] = rgba[rgbaIndex + 1] * scaleFactor;
      input[2 * planeSize + pixelIndex] = rgba[rgbaIndex + 2] * scaleFactor;
    }

    return { scale, padX, padY, sourceWidth, sourceHeight };
  }

  private postprocess(outputTensor: Tensor, transform: LetterboxTransform): RawDetection[] {
    const dims = outputTensor.dims;
    const data = outputTensor.data;
    if (!(data instanceof Float32Array)) {
      throw new Error('YOLOv8 输出不是 float32 张量');
    }
    if (dims.length !== 3 || dims[0] !== 1) {
      throw new Error(`不支持的 YOLOv8 输出形状：[${dims.join(', ')}]`);
    }

    // YOLOv8 导出的 [1,84,8400] 张量在内存中是“属性优先”：索引 = 属性 * anchors + anchor。
    // 部分导出器会转置成 [1,8400,84]，因此两种布局都支持。
    const attributeMajor = dims[1] === MODEL_ATTRIBUTES && dims[2] > MODEL_ATTRIBUTES;
    const anchorMajor = dims[2] === MODEL_ATTRIBUTES && dims[1] > MODEL_ATTRIBUTES;
    if (!attributeMajor && !anchorMajor) {
      throw new Error(
        `模型输出应为 1×84×8400 的 YOLOv8 输出，实际为 [${dims.join(', ')}]。` +
          '请使用非端到端（不含 NMS）的 COCO YOLOv8n/YOLOv8s ONNX 模型。',
      );
    }
    const attributes = attributeMajor ? dims[1] : dims[2];
    const anchors = attributeMajor ? dims[2] : dims[1];

    const candidates: NmsCandidate[] = [];
    const { scale, padX, padY, sourceWidth, sourceHeight } = transform;

    const pushCandidate = (
      centerX: number,
      centerY: number,
      width: number,
      height: number,
      classId: number,
      confidence: number,
    ): void => {
      if (!(width > 0) || !(height > 0)) return;
      const classInfo = getTargetClass(classId);
      if (!classInfo) return;

      // 去掉 letterbox 留白，并还原到原始视频的归一化坐标。
      const x1 = (centerX - width / 2 - padX) / scale / sourceWidth;
      const y1 = (centerY - height / 2 - padY) / scale / sourceHeight;
      const x2 = (centerX + width / 2 - padX) / scale / sourceWidth;
      const y2 = (centerY + height / 2 - padY) / scale / sourceHeight;

      const normalizedX1 = clamp01(x1);
      const normalizedY1 = clamp01(y1);
      const normalizedX2 = clamp01(x2);
      const normalizedY2 = clamp01(y2);
      const normalizedWidth = normalizedX2 - normalizedX1;
      const normalizedHeight = normalizedY2 - normalizedY1;
      if (normalizedWidth < 0.002 || normalizedHeight < 0.002) return;

      candidates.push({
        classId,
        englishName: classInfo.englishName,
        label: classInfo.label,
        confidence,
        realHeightM: classInfo.realHeightM,
        box: {
          x: normalizedX1,
          y: normalizedY1,
          width: normalizedWidth,
          height: normalizedHeight,
        },
        sortScore: confidence,
      });
    };

    if (attributeMajor) {
      for (let anchor = 0; anchor < anchors; anchor += 1) {
        let bestClassId = -1;
        let bestScore = 0;
        for (const classId of TARGET_CLASS_IDS_ARRAY) {
          const score = data[(4 + classId) * anchors + anchor];
          if (score > bestScore) {
            bestScore = score;
            bestClassId = classId;
          }
        }
        if (bestClassId < 0 || bestScore < CONFIDENCE_THRESHOLD) continue;
        pushCandidate(
          data[anchor],
          data[anchors + anchor],
          data[2 * anchors + anchor],
          data[3 * anchors + anchor],
          bestClassId,
          bestScore,
        );
      }
    } else {
      for (let anchor = 0; anchor < anchors; anchor += 1) {
        const base = anchor * attributes;
        let bestClassId = -1;
        let bestScore = 0;
        for (const classId of TARGET_CLASS_IDS_ARRAY) {
          const score = data[base + 4 + classId];
          if (score > bestScore) {
            bestScore = score;
            bestClassId = classId;
          }
        }
        if (bestClassId < 0 || bestScore < CONFIDENCE_THRESHOLD) continue;
        pushCandidate(
          data[base],
          data[base + 1],
          data[base + 2],
          data[base + 3],
          bestClassId,
          bestScore,
        );
      }
    }

    return nonMaxSuppression(candidates, IOU_THRESHOLD);
  }

  private ensurePreprocessBuffers(): void {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = MODEL_INPUT_SIZE;
      this.canvas.height = MODEL_INPUT_SIZE;
    }
    if (!this.context) {
      this.context = this.canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    }
    if (!this.inputData) {
      this.inputData = new Float32Array(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE);
    }
  }

  private clearFrameResourcesNow(): void {
    this.inputTensor = null;
    if (this.context && this.canvas) {
      this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (this.canvas) {
      this.canvas.width = 1;
      this.canvas.height = 1;
    }
    this.context = null;
    this.canvas = null;
    this.inputData = null;
  }
}
