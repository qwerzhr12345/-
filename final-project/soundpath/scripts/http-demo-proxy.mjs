#!/usr/bin/env node
/**
 * 舞台演示备用入口：把已经运行的 HTTPS Vite dev server（默认 5173）
 * 反向代理成局域网 HTTP（默认 5174），避免 iPhone 因自签名证书拒绝访问。
 *
 * 用法：
 *   node scripts/http-demo-proxy.mjs
 *   HTTP_PROXY_PORT=5174 node scripts/http-demo-proxy.mjs
 *
 * 注意：HTTP 下摄像头 getUserMedia 不可用；内置演示视频、YOLO 推理、
 * 语音和电脑监看 API 均可正常使用，适合舞台上的内置街景演示。
 */
import http from 'node:http';
import https from 'node:https';

const LISTEN_PORT = Number(process.env.HTTP_PROXY_PORT || 5174);
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = Number(process.env.HTTPS_TARGET_PORT || 5173);

function copyHeaders(headers) {
  const next = { ...headers };
  next.host = `${TARGET_HOST}:${TARGET_PORT}`;
  return next;
}

// 舞台服务器不能因为一次手机 Safari /HMR 的断连就整个退出。
process.on('uncaughtException', (error) => {
  console.error('[http-demo-proxy] uncaughtException:', error);
});
process.on('unhandledRejection', (error) => {
  console.error('[http-demo-proxy] unhandledRejection:', error);
});

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url.startsWith('/api/monitor/')) {
    console.log(
      `[http-demo-proxy] ${new Date().toISOString()} ${req.socket.remoteAddress} ${req.method} ${req.url}`,
    );
  }

  req.on('error', () => undefined);
  res.on('error', () => undefined);

  const proxyRequest = https.request(
    {
      hostname: TARGET_HOST,
      port: TARGET_PORT,
      path: req.url,
      method: req.method,
      headers: copyHeaders(req.headers),
      rejectUnauthorized: false,
    },
    (proxyResponse) => {
      proxyResponse.on('error', () => res.destroy());
      res.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
      proxyResponse.pipe(res);
    },
  );

  proxyRequest.setTimeout(120000, () => proxyRequest.destroy(new Error('proxy timeout')));
  proxyRequest.on('error', (error) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`HTTP demo proxy error: ${error.message}`);
    } else {
      res.destroy();
    }
  });

  req.pipe(proxyRequest);
});

server.on('clientError', (error, socket) => {
  console.error('[http-demo-proxy] clientError:', error.message);
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  else socket.destroy();
});

// Vite HMR uses a websocket. Forwarding it avoids a connection-lost overlay on the phone.
server.on('upgrade', (req, clientSocket, head) => {
  clientSocket.on('error', () => clientSocket.destroy());

  const proxyRequest = https.request({
    hostname: TARGET_HOST,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: copyHeaders(req.headers),
    rejectUnauthorized: false,
  });

  proxyRequest.on('upgrade', (proxyResponse, proxySocket, proxyHead) => {
    proxySocket.on('error', () => clientSocket.destroy());
    const headerLines = Object.entries(proxyResponse.headers)
      .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
      .join('\r\n');
    clientSocket.write(`HTTP/1.1 101 Switching Protocols\r\n${headerLines}\r\n\r\n`);
    if (proxyHead?.length) proxySocket.unshift(proxyHead);
    if (head?.length) clientSocket.unshift(head);
    proxySocket.pipe(clientSocket);
    clientSocket.pipe(proxySocket);
  });

  proxyRequest.on('error', () => clientSocket.destroy());
  proxyRequest.end();
});

server.on('error', (error) => {
  console.error(`HTTP demo proxy failed: ${error.message}`);
  process.exit(1);
});

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(`HTTP demo proxy: http://0.0.0.0:${LISTEN_PORT}/ -> https://${TARGET_HOST}:${TARGET_PORT}/`);
});
