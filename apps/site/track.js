/**
 * jotanytime 官网轻量统计（无第三方 SDK）
 *
 * 只上报页面访问、下载/按钮点击与停留时长，不含任何用户输入或任务正文。
 * 通过同源 /api/events 写入服务端，退出时用 keepalive 保证不丢会话时长。
 */
(function () {
  'use strict';
  var cfg = window.TASKFLOW_CONFIG || {};
  var base = (cfg.apiBase || 'https://jotanytime.com').replace(/\/+$/, '');
  var ANON_KEY = 'jty_anon_id';
  var anon = '';
  try {
    anon = localStorage.getItem(ANON_KEY) || '';
    if (!anon) {
      anon =
        (window.crypto && window.crypto.randomUUID && window.crypto.randomUUID()) ||
        'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
      localStorage.setItem(ANON_KEY, anon);
    }
  } catch (e) {
    anon = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  var started = Date.now();
  var sessionSent = false;

  function send(event, props, sessionSec) {
    var payload = {
      events: [
        {
          anon_id: anon,
          platform: 'web',
          event: event,
          props: props || {},
          app_version: 'web-20261227',
          session_sec: sessionSec == null ? null : Math.max(0, Math.round(sessionSec)),
        },
      ],
    };
    try {
      fetch(base + '/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'omit',
      }).catch(function () {});
    } catch (e) {}
  }

  function downloadTarget(id) {
    if (!id) return 'unknown';
    if (id.indexOf('mac-x64') >= 0) return 'mac-x64';
    if (id.indexOf('mac') >= 0) return 'mac-arm64';
    if (id.indexOf('win') >= 0) return 'windows';
    if (id.indexOf('android') >= 0 || id === 'dl-cn' || id === 'dl-global') return 'android';
    return id;
  }

  function onReady() {
    send('web_view', {
      path: location.pathname,
      referrer: (document.referrer || '').slice(0, 120),
    });

    document.addEventListener(
      'click',
      function (e) {
        var el = e.target && e.target.closest ? e.target.closest('a,button') : null;
        if (!el) return;
        var id = el.id || '';
        if (id.indexOf('dl-') === 0 || el.hasAttribute('data-download')) {
          send('web_download', { target: downloadTarget(id), path: location.pathname });
        } else if (el.classList.contains('btn') || id === 'buy-lifetime') {
          send('web_cta', { button: id || (el.textContent || '').trim().slice(0, 40) });
        }
      },
      true,
    );

    var video = document.getElementById('promo');
    if (video) {
      video.addEventListener('play', function () {
        send('web_video_play', { path: location.pathname });
      });
    }

    function flushSession() {
      if (sessionSent) return;
      sessionSent = true;
      send('web_session', { path: location.pathname }, (Date.now() - started) / 1000);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushSession();
    });
    window.addEventListener('pagehide', flushSession);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();
