/**
 * 极简 HTTP 服务（P0 骨架）
 *
 * P0 只验证：服务能起、能连库、健康检查通过、CORS 正常。
 * P1 再引入 NestJS 与业务模块 —— 这里刻意不提前引入框架，
 * 避免骨架阶段就背上大量依赖和配置。
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { getConfig } from './config.js';
import { healthRouter } from './routes/health.js';
import { billingRouter } from './routes/billing.js';
import { aiRouter } from './routes/ai.js';
import { siteRouter } from './routes/site.js';
import { downloadsRouter } from './routes/downloads.js';
import { telemetryRouter } from './routes/telemetry.js';

type Handler = (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean>;

const routes: Handler[] = [
  healthRouter,
  billingRouter,
  aiRouter,
  siteRouter,
  downloadsRouter,
  telemetryRouter,
];

function applyCors(req: IncomingMessage, res: ServerResponse, origins: string[]): void {
  const origin = req.headers.origin;
  if (origin && (origins.includes(origin) || origins.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

export function createApp() {
  const config = getConfig();

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    applyCors(req, res, config.corsOrigins);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      for (const route of routes) {
        const handled = await route(req, res, url);
        if (handled) return;
      }
      sendJson(res, 404, { error: 'not_found', path: url.pathname });
    } catch (err) {
      console.error('[server] 未捕获异常:', err);
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: 'internal_error',
          message: err instanceof Error ? err.message : 'unknown',
        });
      }
    }
  });
}

export { sendJson };
