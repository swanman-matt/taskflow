/**
 * 购买流程：检查支付可用性 → 登录（Supabase）→ 下单（/api/billing/wechat/native）
 * → 扫码 → 轮询订单 → 显示激活码。
 *
 * 所有 DOM 绑定都做存在性检查，避免单个元素缺失导致整段脚本中断
 * （曾因 #buy-ai 不存在，使关闭按钮与登录按钮同时失效）。
 */
(() => {
  const cfg = window.TASKFLOW_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const bind = (id, ev, fn) => {
    const el = $(id);
    if (el) el.addEventListener(ev, fn);
  };
  const showError = (msg) => {
    const e = $('buy-error');
    if (!e) return;
    e.textContent = msg || '';
    e.classList.toggle('hide', !msg);
  };
  const fetchJSON = async (url, init = {}, timeoutMs = 12000) => {
    let res;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      if (err?.name === 'TimeoutError') throw new Error('连接超时，请检查网络后重试');
      throw new Error('无法连接服务器，请检查网络后重试');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const raw = data.error_description || data.msg || data.error || '';
      if (/invalid_credentials|invalid login credentials/i.test(raw)) {
        throw new Error('邮箱或密码不正确，请重试');
      }
      throw new Error(raw || `请求失败（${res.status}）`);
    }
    return { res, data };
  };

  // 下载地址
  const dl = cfg.downloads || {};
  const bindDownload = (id, url, label) => {
    const el = $(id);
    if (!el || !url) return;
    el.href = url;
    el.title = label;
  };
  bindDownload('dl-mac', dl.macArm64, 'macOS Apple Silicon');
  bindDownload('dl-mac-x64', dl.macX64, 'macOS Intel');
  bindDownload('dl-win', dl.windowsX64, 'Windows');

  const overlay = $('buy-overlay');
  let token = null;
  let currentKind = 'lifetime';
  let pollTimer = null;
  let opening = false;

  const closeBuy = () => {
    if (overlay) overlay.classList.remove('open');
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    document.body.style.overflow = '';
  };

  async function login(email, password) {
    const { data } = await fetchJSON(
      `${cfg.supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey || '' },
        body: JSON.stringify({ email, password }),
      },
    );
    if (!data.access_token) throw new Error('登录失败，请检查账号密码');
    return data.access_token;
  }

  async function checkPayAvailable() {
    if (!cfg.apiBase) return { wechatConfigured: false };
    const { data } = await fetchJSON(`${cfg.apiBase}/api/billing/status`, {}, 8000);
    return data;
  }

  async function createOrder(kind) {
    const { data } = await fetchJSON(
      `${cfg.apiBase}/api/billing/wechat/native`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind }),
      },
    );
    return data;
  }

  function startPolling(outTradeNo) {
    const note = $('buy-pay-note');
    let tries = 0;
    pollTimer = setInterval(async () => {
      tries += 1;
      if (tries > 100) {
        clearInterval(pollTimer);
        pollTimer = null;
        if (note) note.textContent = '等待支付超时，请重新下单或使用激活码。';
        return;
      }
      try {
        const { data: o } = await fetchJSON(
          `${cfg.apiBase}/api/billing/orders/${outTradeNo}`,
          { headers: { Authorization: `Bearer ${token}` } },
          8000,
        );
        if (o.status !== 'paid') return;
        clearInterval(pollTimer);
        pollTimer = null;
        $('buy-code-wrap')?.classList.remove('hide');
        if (o.licenseCode) {
          const code = $('buy-code');
          if (code) code.textContent = o.licenseCode;
          if (note) note.textContent = '支付成功。';
        } else if (o.kind === 'ai_addon') {
          const code = $('buy-code');
          if (code) code.textContent = 'AI 额度已到账';
          const hint = $('buy-code-hint');
          if (hint) hint.textContent = '回到 jotanytime 设置页刷新即可看到剩余次数。';
          if (note) note.textContent = '支付成功。';
        } else if (note) {
          note.textContent = '支付成功，但未拿到激活码，请联系我们。';
        }
      } catch {
        /* 网络抖动继续轮询 */
      }
    }, 3000);
  }

  async function openBuy(kind) {
    if (!overlay || opening) return;
    opening = true;
    currentKind = kind;
    const planNote = $('buy-plan-note');
    if (planNote) {
      planNote.textContent =
        kind === 'ai_addon' ? 'AI 额度包 · ¥12 / 200 次' : '买断 · $49（含 50 次 AI 额度）';
    }
    $('buy-pay')?.classList.add('hide');
    $('buy-code-wrap')?.classList.add('hide');
    $('buy-login')?.classList.add('hide');
    $('buy-unavailable')?.classList.add('hide');
    showError('');
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    $('buy-close')?.focus();

    try {
      const status = await checkPayAvailable();
      if (!status.wechatConfigured) {
        $('buy-login')?.classList.add('hide');
        $('buy-unavailable')?.classList.remove('hide');
      } else {
        $('buy-unavailable')?.classList.add('hide');
        $('buy-login')?.classList.remove('hide');
      }
    } catch (err) {
      $('buy-unavailable')?.classList.remove('hide');
      const el = $('buy-unavailable-note');
      if (el) el.textContent = '暂时无法连接支付服务，请稍后再试；已有激活码可直接在 App 内兑换。';
    } finally {
      opening = false;
    }
  }

  // 已接入 Creem 收银台：买断按钮为直达链接，不需要再弹登录/微信支付流程。
  // 若 checkoutUrl 未配置，则回退到旧的弹窗逻辑。
  if (!cfg.checkoutUrl) bind('buy-lifetime', 'click', () => openBuy('lifetime'));
  bind('buy-close', 'click', closeBuy);
  if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) closeBuy(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay?.classList.contains('open')) closeBuy();
  });

  bind('buy-email', 'input', () => showError(''));
  bind('buy-password', 'input', () => showError(''));

  bind('buy-login-btn', 'click', async () => {
    const email = $('buy-email')?.value.trim();
    const password = $('buy-password')?.value;
    if (!email || !password) return showError('请填写邮箱和密码');
    showError('');
    const btn = $('buy-login-btn');
    const label = btn?.textContent || '登录并继续';
    if (btn) { btn.disabled = true; btn.textContent = '正在登录…'; }
    try {
      token = await login(email, password);
      const status = await checkPayAvailable();
      if (!status.wechatConfigured) {
        throw new Error('在线支付暂未开放，请先使用激活码兑换。');
      }
      const order = await createOrder(currentKind);
      $('buy-login')?.classList.add('hide');
      $('buy-pay')?.classList.remove('hide');
      const note = $('buy-pay-note');
      if (note) note.textContent = '请用微信扫描二维码完成支付…';
      if (order.codeUrl) {
        const img = $('buy-qr');
        if (img && window.QRCode?.toDataURL) {
          img.classList.remove('hide');
          img.src = await window.QRCode.toDataURL(order.codeUrl, { width: 200, margin: 1 });
          startPolling(order.outTradeNo);
        } else if (note) {
          img?.classList.add('hide');
          note.innerHTML = `二维码组件未加载，请点这里：<a href="${order.codeUrl}" target="_blank" rel="noopener">打开微信支付</a>`;
        }
      } else if (note) {
        note.textContent = '下单成功，但未拿到支付链接，请稍后重试。';
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  });
})();
