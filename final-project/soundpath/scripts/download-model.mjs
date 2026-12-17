#!/usr/bin/env node
/**
 * 下载真实的 YOLOv8n COCO ONNX 模型（输入 1x3x640x640，输出 1x84x8400）。
 *
 * 默认优先使用 hf-mirror.com（在中国大陆通常可直连），随后尝试 Hugging Face
 * 官方域名和另一个独立镜像仓库。项目已内置模型时，本脚本会直接跳过；只有文件
 * 缺失或损坏时才会联网下载。
 *
 * 用法：
 *   node scripts/download-model.mjs            # 缺失时下载
 *   node scripts/download-model.mjs --force    # 强制重新下载
 *   YOLO_MODEL_URL=https://... node scripts/download-model.mjs
 */
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = join(ROOT, 'public', 'models', 'yolov8n.onnx');
const FORCE = process.argv.includes('--force');
const QUIET = process.argv.includes('--quiet');

// 两个文件均为 Ultralytics 官方导出、COCO 80 类、非端到端（需 NMS）的 YOLOv8n。
// 校验哈希可以避免镜像返回 HTML 错误页、截断文件或被意外替换的模型。
const KNOWN_HASHES = new Set([
  '013a98f3bc0264a3d793ef29ccbd178ceb0bbb86bc12ff3510273ce85b1c4526',
  '162ec5e9d2886fc411e4b81811c731e81a72c8f85571de1e0ab040833d92d4f2',
]);

const MIRRORS = [
  {
    name: 'Hugging Face 镜像 · kshitij/yolov8n-coco-onnx',
    url: 'https://hf-mirror.com/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx?download=true',
  },
  {
    name: 'Hugging Face 官方 · kshitij/yolov8n-coco-onnx',
    url: 'https://huggingface.co/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx?download=true',
  },
  {
    name: 'Hugging Face 镜像 · salim4n/yolov8n-detect-onnx',
    url: 'https://hf-mirror.com/salim4n/yolov8n-detect-onnx/resolve/main/yolov8n-onnx-web/yolov8n.onnx?download=true',
  },
  {
    name: 'Hugging Face 官方 · salim4n/yolov8n-detect-onnx',
    url: 'https://huggingface.co/salim4n/yolov8n-detect-onnx/resolve/main/yolov8n-onnx-web/yolov8n.onnx?download=true',
  },
];

function log(message) {
  if (!QUIET) console.log(message);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知大小';
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function sha256(file) {
  const buffer = await readFile(file);
  return createHash('sha256').update(buffer).digest('hex');
}

async function download(url, destination) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000);
  const response = await fetch(url, {
    signal: controller.signal,
    redirect: 'follow',
    headers: {
      Accept: 'application/octet-stream',
      'User-Agent': 'soundpath-model-downloader/1.0',
    },
  }).finally(() => clearTimeout(timeout));

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }
  if (!response.body) throw new Error('服务器没有返回响应体');

  const total = Number(response.headers.get('content-length') || 0);
  let received = 0;
  let lastPercent = -1;
  const progress = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (!QUIET && total > 0) {
        const percent = Math.min(100, Math.floor((received / total) * 100));
        if (percent >= lastPercent + 10) {
          lastPercent = percent;
          process.stdout.write(`  下载中 ${percent}%（${formatBytes(received)}）\n`);
        }
      }
      controller.enqueue(chunk);
    },
  });

  await mkdir(dirname(destination), { recursive: true });
  await pipeline(
    Readable.fromWeb(response.body.pipeThrough(progress)),
    createWriteStream(destination),
  );

  if (received < 5 * 1024 * 1024) {
    throw new Error(`文件过小（${formatBytes(received)}），镜像可能返回了错误页面`);
  }
  return received;
}

async function fileLooksUsable(file) {
  try {
    const info = await stat(file);
    if (info.size < 5 * 1024 * 1024) return false;
    const head = await readFile(file, { encoding: null, flag: 'r' }).then((b) => b.subarray(0, 4));
    // ONNX 是 protobuf 文件；任何可加载模型至少应有 5 MB，且非 HTML。
    return !head.toString('utf8').startsWith('<');
  } catch {
    return false;
  }
}

async function main() {
  if (!FORCE && (await fileLooksUsable(TARGET))) {
    const hash = await sha256(TARGET);
    if (KNOWN_HASHES.has(hash)) {
      log(`✓ YOLOv8n 模型已存在（SHA-256 ${hash.slice(0, 12)}…）`);
      return;
    }
    log('⚠ 现有模型校验失败，尝试重新下载…');
  }

  const customUrl = process.env.YOLO_MODEL_URL?.trim();
  const sources = customUrl
    ? [{ name: '自定义 YOLO_MODEL_URL', url: customUrl }]
    : MIRRORS;
  const temporary = `${TARGET}.part`;

  for (const source of sources) {
    try {
      console.log(`\n→ 正在从 ${source.name} 下载真实 YOLOv8n 模型…`);
      await rm(temporary, { force: true });
      await download(source.url, temporary);
      const hash = await sha256(temporary);
      if (!customUrl && !KNOWN_HASHES.has(hash)) {
        throw new Error(`SHA-256 校验不匹配：${hash}`);
      }
      await rename(temporary, TARGET);
      console.log(`✓ 模型已保存：public/models/yolov8n.onnx`);
      console.log(`  SHA-256: ${hash}`);
      return;
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      console.warn(`  ✗ 该源失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.error(`
无法自动下载模型。请检查网络，或手动获取一个真实的 YOLOv8n COCO ONNX 模型后放到：
  ${TARGET}

可用的公开来源：
  1. https://hf-mirror.com/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx
  2. https://huggingface.co/kshitijjjjjjjjjjjjjjjj/yolov8n-coco-onnx/resolve/main/yolov8n.onnx

也可以通过环境变量指定其它下载地址：
  YOLO_MODEL_URL="https://你的镜像/yolov8n.onnx" npm run download:model
`);
  process.exitCode = 1;
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
