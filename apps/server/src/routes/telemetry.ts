/**
 * 官网与 App 使用统计（匿名事件 + 留存时长）
 *
 * 只接受白名单事件与枚举属性，绝不写入任务正文；客户端无数据库直写权限。
 * GET /api/metrics/summary 只返回聚合计数，供站内运营看板查看。
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { getConfig } from '../config.js';
import { dbClient } from '../lib/db.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

const ALLOWED_EVENTS = new Set([
  'web_view',
  'web_download',
  'web_cta',
  'web_video_play',
  'web_session',
  'app_open',
  'app_session',
  'task_create',
  'task_complete',
  'voice_used',
  'text_used',
  'license_redeemed',
  'entitlement_locked',
]);

const ALLOWED_PROP_KEYS = new Set([
  'target',
  'source',
  'path',
  'referrer',
  'platform_target',
  'has_schedule',
  'has_deadline',
  'success',
  'result',
  'reason',
  'button',
]);

const PLATFORMS = new Set(['web', 'mac', 'win', 'android', 'ios']);

interface RawEvent {
  anon_id?: unknown;
  platform?: unknown;
  event?: unknown;
  props?: unknown;
  app_version?: unknown;
  session_sec?: unknown;
}

interface CleanEvent {
  anonId: string;
  platform: string;
  event: string;
  props: Record<string, string | number | boolean>;
  appVersion: string | null;
  sessionSec: number | null;
}

function readBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sanitizeProps(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_PROP_KEYS.has(k)) continue;
    if (typeof v === 'boolean' || typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else if (typeof v === 'string') {
      out[k] = v.slice(0, 120);
    }
  }
  return out;
}

function cleanEvents(raw: unknown): CleanEvent[] {
  const arr = Array.isArray(raw) ? raw : [raw];
  if (arr.length === 0 || arr.length > 20) return [];
  const out: CleanEvent[] = [];
  for (const item of arr as RawEvent[]) {
    if (!item || typeof item !== 'object') continue;
    const event = typeof item.event === 'string' ? item.event : '';
    const platform = typeof item.platform === 'string' ? item.platform : '';
    const anonId = typeof item.anon_id === 'string' ? item.anon_id.trim().slice(0, 64) : '';
    if (!ALLOWED_EVENTS.has(event) || !PLATFORMS.has(platform) || anonId.length < 6) continue;
    const sec = Number(item.session_sec);
    out.push({
      anonId,
      platform,
      event,
      props: sanitizeProps(item.props),
      appVersion:
        typeof item.app_version === 'string' ? item.app_version.trim().slice(0, 32) || null : null,
      sessionSec: Number.isFinite(sec) ? Math.max(0, Math.min(86400, Math.round(sec))) : null,
    });
  }
  return out;
}

/** 若带 Bearer token，向 Supabase 核验并从 token 解析 user_id（不信任客户端传入的 uid） */
async function resolveUserId(req: IncomingMessage): Promise<string | null> {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (token.length < 20) return null;
  try {
    const cfg = getConfig();
    const r = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
      headers: { apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { id?: unknown };
    return typeof data.id === 'string' ? data.id : null;
  } catch {
    return null;
  }
}

function metricsAllowed(req: IncomingMessage): boolean {
  const token = (req.headers['x-metrics-token'] as string | undefined) ?? '';
  const expected = process.env.METRICS_TOKEN?.trim();
  if (expected && token === expected) return true;
  const origin = (req.headers.origin || req.headers.referer || '').toLowerCase();
  return (
    origin.includes('jotanytime.com') ||
    origin.includes('swanman-matt.github.io') ||
    origin.includes('localhost') ||
    origin.includes('127.0.0.1')
  );
}

export async function telemetryRouter(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  if (url.pathname === '/api/events' && req.method === 'POST') {
    let body: string;
    try {
      body = await readBody(req);
    } catch {
      sendJson(res, 413, { error: 'payload_too_large' });
      return true;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      sendJson(res, 400, { error: 'invalid_json' });
      return true;
    }
    const payload = parsed as { events?: unknown } & RawEvent;
    const events = cleanEvents(payload.events ?? payload);
    if (events.length === 0) {
      sendJson(res, 400, { error: 'no_valid_events' });
      return true;
    }
    const userId = await resolveUserId(req);
    const db = await dbClient();
    try {
      for (const e of events) {
        await db.query(
          `insert into public.app_events (anon_id, user_id, platform, event, props, app_version, session_sec)
           values ($1,$2,$3,$4,$5::jsonb,$6,$7)`,
          [
            e.anonId,
            userId,
            e.platform,
            e.event,
            JSON.stringify(e.props),
            e.appVersion,
            e.sessionSec,
          ],
        );
      }
    } finally {
      await db.end();
    }
    sendJson(res, 200, { ok: true, count: events.length });
    return true;
  }

  if (url.pathname === '/api/metrics/summary' && req.method === 'GET') {
    if (!metricsAllowed(req)) {
      sendJson(res, 403, { error: 'forbidden' });
      return true;
    }
    const days = Math.max(1, Math.min(90, Number(url.searchParams.get('days')) || 30));
    const db = await dbClient();
    try {
      const [counts, daily, sources, downloads, retention, sessions] = await Promise.all([
        db.query(
          `select event, count(*)::int as n from public.app_events
           where created_at >= now() - ($1 || ' days')::interval group by event`,
          [days],
        ),
        db.query(
          `select created_at::date as d,
                  count(*) filter (where event='web_view')::int as views,
                  count(*) filter (where event='web_download')::int as downloads,
                  count(*) filter (where event='app_open')::int as opens
           from public.app_events where created_at >= now() - ($1 || ' days')::interval
           group by 1 order by 1`,
          [days],
        ),
        db.query(
          `select props->>'source' as source, count(*)::int as n
           from public.app_events where event='task_create'
             and created_at >= now() - ($1 || ' days')::interval
           group by 1 order by n desc`,
          [days],
        ),
        db.query(
          `select props->>'target' as target, count(*)::int as n
           from public.app_events where event='web_download'
             and created_at >= now() - ($1 || ' days')::interval
           group by 1 order by n desc`,
          [days],
        ),
        db.query(
          `with active as (
             select coalesce(user_id::text, anon_id) as subject,
                    min(created_at)::date as first_day,
                    max(created_at)::date as last_day,
                    count(distinct created_at::date)::int as active_days
             from public.app_events
             where created_at >= now() - ($1 || ' days')::interval
               and event in ('app_open','task_create','task_complete','web_view')
             group by 1
           )
           select count(*)::int as subjects,
                  coalesce(round(avg(active_days)::numeric,1),0) as avg_active_days,
                  coalesce(round(avg(last_day-first_day)::numeric,1),0) as avg_span_days,
                  count(*) filter (where active_days >= 2)::int as returned,
                  count(*) filter (where active_days >= 7)::int as retained_7d
           from active`,
          [days],
        ),
        db.query(
          `select platform,
                  count(*) filter (where event='app_session')::int as sessions,
                  coalesce(round(avg(session_sec) filter (where event='app_session')::numeric,0),0) as avg_session_sec,
                  coalesce(round(sum(session_sec) filter (where event='app_session')::numeric,0),0) as total_session_sec
           from public.app_events
           where created_at >= now() - ($1 || ' days')::interval
           group by 1`,
          [days],
        ),
      ]);
      const byEvent: Record<string, number> = {};
      for (const r of counts.rows) byEvent[String(r.event)] = Number(r.n);
      sendJson(res, 200, {
        days,
        events: byEvent,
        daily: daily.rows,
        taskSources: sources.rows,
        downloads: downloads.rows,
        retention: retention.rows[0] ?? {},
        sessions: sessions.rows,
      });
    } finally {
      await db.end();
    }
    return true;
  }
  return false;
}
