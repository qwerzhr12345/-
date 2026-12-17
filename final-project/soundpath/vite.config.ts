import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

const MAX_MONITOR_FRAME_BYTES = 2 * 1024 * 1024;
const MAX_MONITOR_STATE_BYTES = 128 * 1024;

/**
 * 局域网电脑监看中继（仅 dev/preview server 提供）：
 * 手机把已叠加检测框的检测画布编码为 JPEG，POST 到 /api/monitor/frame；
 * 同时把完整网站状态（导航、FPS、风险、日志、控件状态等）POST 到
 * /api/monitor/state。电脑浏览器在 /monitor 用检测帧 + 状态还原完整网站界面。
 * 服务端只在内存中保留最新一帧与状态，不做录制、不落盘，停止时立即清除。
 */
function soundPathMonitorRelay(): Plugin {
  let latestFrame: Buffer | null = null;
  let updatedAt = 0;
  let sequence = 0;
  let latestState: unknown = null;
  let stateUpdatedAt = 0;

  const sendJson = (
    res: ServerResponse,
    statusCode: number,
    payload: Record<string, unknown>,
  ): void => {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(payload));
  };

  const handleMonitorRequest = (
    req: IncomingMessage,
    res: ServerResponse,
    next: (error?: unknown) => void,
  ): void => {
    if (!req.url?.startsWith('/api/monitor/')) {
      next();
      return;
    }

    const pathname = req.url.split('?')[0];

    if (pathname === '/api/monitor/status') {
      sendJson(res, 200, {
        available: true,
        hasFrame: latestFrame !== null,
        sequence,
        updatedAt,
        bytes: latestFrame?.byteLength ?? 0,
        online: latestFrame !== null && Date.now() - updatedAt < 2500,
        hasState: latestState !== null,
        stateUpdatedAt,
      });
      return;
    }

    if (pathname === '/api/monitor/state') {
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.setHeader('Allow', 'GET, HEAD, POST, DELETE, OPTIONS');
        res.end();
        return;
      }

      if (req.method === 'DELETE') {
        latestFrame = null;
        updatedAt = 0;
        latestState = null;
        stateUpdatedAt = 0;
        sequence += 1;
        res.statusCode = 204;
        res.setHeader('Cache-Control', 'no-store');
        res.end();
        return;
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.statusCode = 200;
        const payload = JSON.stringify({
          available: true,
          hasState: latestState !== null,
          updatedAt: stateUpdatedAt,
          state: latestState,
        });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(Buffer.byteLength(payload)));
        res.end(req.method === 'HEAD' ? undefined : payload);
        return;
      }

      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Allow', 'GET, HEAD, POST, DELETE, OPTIONS');
        res.end();
        return;
      }

      if (
        req.headers['x-soundpath-monitor'] !== '1' ||
        !String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')
      ) {
        sendJson(res, 415, { error: '监看状态必须使用 application/json 与监看请求头' });
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      let responded = false;

      req.on('data', (chunk: Buffer | string) => {
        if (responded) return;
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buffer.byteLength;
        if (totalBytes > MAX_MONITOR_STATE_BYTES) {
          responded = true;
          sendJson(res, 413, { error: '监看状态过大' });
          return;
        }
        chunks.push(buffer);
      });

      req.on('end', () => {
        if (responded) return;
        if (totalBytes === 0) {
          sendJson(res, 400, { error: '监看状态为空' });
          return;
        }
        try {
          const parsed: unknown = JSON.parse(Buffer.concat(chunks, totalBytes).toString('utf8'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('not an object');
          }
          latestState = parsed;
          stateUpdatedAt = Date.now();
          sendJson(res, 202, { ok: true, updatedAt: stateUpdatedAt, bytes: totalBytes });
        } catch {
          sendJson(res, 400, { error: '监看状态不是合法 JSON 对象' });
        }
      });

      req.on('error', () => {
        if (!res.writableEnded) sendJson(res, 400, { error: '读取监看状态失败' });
      });
      return;
    }

    if (pathname !== '/api/monitor/frame') {
      sendJson(res, 404, { error: '未知的监看接口' });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.setHeader('Allow', 'GET, HEAD, POST, DELETE, OPTIONS');
      res.end();
      return;
    }

    if (req.method === 'DELETE') {
      latestFrame = null;
      updatedAt = 0;
      latestState = null;
      stateUpdatedAt = 0;
      sequence += 1;
      res.statusCode = 204;
      res.setHeader('Cache-Control', 'no-store');
      res.end();
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      if (!latestFrame) {
        res.statusCode = 204;
        res.setHeader('X-Monitor-Sequence', String(sequence));
        res.end();
        return;
      }

      const etag = `"soundpath-${sequence}"`;
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('X-Monitor-Sequence', String(sequence));
      res.setHeader('X-Monitor-Updated-At', String(updatedAt));
      res.setHeader('ETag', etag);

      if (req.headers['if-none-match'] === etag) {
        res.statusCode = 304;
        res.end();
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Length', String(latestFrame.byteLength));
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(latestFrame);
      }
      return;
    }

    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET, HEAD, POST, DELETE, OPTIONS');
      res.end();
      return;
    }

    if (
      req.headers['x-soundpath-monitor'] !== '1' ||
      !String(req.headers['content-type'] ?? '').toLowerCase().startsWith('image/jpeg')
    ) {
      sendJson(res, 415, { error: '监看帧必须使用 image/jpeg 与监看请求头' });
      return;
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let responded = false;

    req.on('data', (chunk: Buffer | string) => {
      if (responded) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.byteLength;
      if (totalBytes > MAX_MONITOR_FRAME_BYTES) {
        responded = true;
        sendJson(res, 413, { error: '监看帧过大' });
        return;
      }
      chunks.push(buffer);
    });

    req.on('end', () => {
      if (responded) return;
      if (totalBytes === 0) {
        sendJson(res, 400, { error: '监看帧为空' });
        return;
      }
      latestFrame = Buffer.concat(chunks, totalBytes);
      updatedAt = Date.now();
      sequence += 1;
      sendJson(res, 202, { ok: true, sequence, updatedAt, bytes: totalBytes });
    });

    req.on('error', () => {
      if (!res.writableEnded) sendJson(res, 400, { error: '读取监看帧失败' });
    });
  };

  return {
    name: 'soundpath-monitor-relay',
    configureServer(server) {
      server.middlewares.use(handleMonitorRequest);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleMonitorRequest);
    },
  };
}

// `basicSsl()` makes both the dev server and preview server available over HTTPS.
// A self-signed certificate is generated on first start. On a phone, accept the
// browser's certificate warning once, otherwise getUserMedia is blocked.
export default defineConfig({
  plugins: [react(), basicSsl(), soundPathMonitorRelay()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // SharedArrayBuffer 需要跨源隔离；启用后 WASM 后端可以使用多线程。
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    // 某些编辑器以原子临时目录保存文件；不要对这些临时路径建立文件监听。
    watch: {
      // 大模型文件由 public/ 直接提供，不需要参与源码热更新监听。
      // 某些 Windows 环境下监听较大的 .onnx 会抛 EBUSY 并终止 dev server。
      ignored: [
        '**/.*.tmpdir/**',
        '**/.*.tmp',
        '**/public/models/**',
        '**/public/test-videos/**',
      ],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  build: {
    target: 'es2022',
    // onnxruntime-web ships a large WASM/WebGPU loader chunk. It is intentionally
    // lazy-loaded so the first paint does not wait for the inference runtime.
    chunkSizeWarningLimit: 1800,
  },
});
