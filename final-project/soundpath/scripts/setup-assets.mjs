#!/usr/bin/env node
/**
 * 项目初始化脚本：
 * 1. 确保真实 YOLOv8n 模型存在，并检查可选的 YOLOv8s 精准模型；
 * 2. 把 onnxruntime-web 的 WASM/JSEP 运行时复制到 public/ort/，保证离线加载，
 *    不依赖 CDN，也不会在运行阶段出现 wasm 路径 404。
 *
 * npm install（postinstall）、npm run dev、npm run build 都会自动调用。
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const QUIET = process.argv.includes('--quiet');
const MODEL = join(ROOT, 'public', 'models', 'yolov8n.onnx');
const ACCURATE_MODEL = join(ROOT, 'public', 'models', 'yolov8s.onnx');
const ORT_SOURCE = join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const ORT_TARGET = join(ROOT, 'public', 'ort');
const REQUIRED_ORT_ASSETS = [
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
];

function log(message) {
  if (!QUIET) console.log(message);
}

function modelReady(file = MODEL) {
  try {
    return existsSync(file) && statSync(file).size > 5 * 1024 * 1024;
  } catch {
    return false;
  }
}

function copyRuntimeAssets() {
  if (!existsSync(ORT_SOURCE)) {
    console.error(
      '✗ 未找到 onnxruntime-web。请先运行 npm install，再执行 npm run setup:assets。',
    );
    process.exitCode = 1;
    return;
  }

  mkdirSync(ORT_TARGET, { recursive: true });
  const available = new Set(readdirSync(ORT_SOURCE));
  let copied = 0;

  for (const name of REQUIRED_ORT_ASSETS) {
    if (!available.has(name)) {
      console.error(`✗ onnxruntime-web 缺少运行时文件：${name}`);
      process.exitCode = 1;
      continue;
    }
    const source = join(ORT_SOURCE, name);
    const target = join(ORT_TARGET, name);
    if (existsSync(target) && statSync(target).size === statSync(source).size) continue;
    copyFileSync(source, target);
    copied += 1;
  }

  log(
    copied > 0
      ? `✓ 已复制 ${copied} 个 ONNX Runtime 运行时文件到 public/ort/`
      : '✓ ONNX Runtime 运行时文件已就绪',
  );
}

function ensureModel() {
  if (modelReady()) {
    log('✓ YOLOv8n 极速模型已就绪');
  } else {
    log('→ 未找到 YOLOv8n 模型，正在自动下载真实 YOLOv8n ONNX 模型…');
    const args = [join(ROOT, 'scripts', 'download-model.mjs')];
    if (QUIET) args.push('--quiet');
    const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
    if (result.status !== 0 || !modelReady()) {
      console.error('✗ 模型准备失败。请阅读 README 中的“模型准备”章节。');
      process.exitCode = 1;
    }
  }

  if (modelReady(ACCURATE_MODEL)) {
    log('✓ YOLOv8s 精准模型已就绪');
  } else {
    console.warn(
      '⚠ 未找到 public/models/yolov8s.onnx；应用仍可运行，但“精准模式”不可用。',
    );
    console.warn(
      '  可从 https://hf-mirror.com/orirdx/yolov8s-coco-onnx/resolve/main/coco_yolov8s.onnx?download=true 下载后重命名。',
    );
  }
}

copyRuntimeAssets();
ensureModel();
