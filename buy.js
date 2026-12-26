/**
 * 购买流程：登录（Supabase）→ 下单（/api/billing/wechat/native）→ 扫码 → 轮询订单 → 显示激活码。
 *
 * 刻意不引 Supabase SDK：只用 auth/v1/token 的密码登录拿 access_token，
 * 一次 fetch 就够，官网不需要背着 100KB 的依赖。
 */
(() => {
  const cfg = window.TASKFLOW_CONFIG || {};
  const $ = (id) => document.getElementById(id);

  // 下载地址：config 里填了就用，没填就提示
  const dl = cfg.downloads || {};
  const bindDownload = (id, url, label) => {
    const el = $(id);
    if (!el) return; // 该下载入口可能改成了站内页面（Android → android.html），不在这里绑定
    if (!url) { el.textContent = '即将开放'; el.removeAttribute('href'); el.style.opacity = '.6'; return; }
    el.href = url;
    el.title = label;
  };
  bindDownload('dl-mac', dl.macArm64, 'macOS');
  bindDownload('dl-win', dl.windowsX64, 'Windows');
  // Android 走 android.html（扫码页，分国内/海外两个源），不在首页直接绑定 APK 地址

  let token = null;
  let currentKind = 'lifetime';
  const overlay = $('buy-overlay');

  const showError = (msg) => {
    const e = $('buy-error');
    e.textContent = msg;
    e.classList.toggle('hide', !msg);
  };

  async function login(email, password) {
    const res = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseAnonKey },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || '登录失败');
    return data.access_token;
  }

  async function checkPayAvailable() {
    // apiBase 未配置（服务端未部署）时，直接返回「支付未开放」，不请求一个不存在的地址。
    if (!cfg.apiBase) return { wechatConfigured: false };
    const res = await fetch(`${cfg.apiBase}/api/billing/status`);
    if (!res.ok) throw new Error('服务暂时不可用');
    return res.json();
  }

  async function createOrder(kind) {
    const res = await fetch(`${cfg.apiBase}/api/billing/wechat/native`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ kind }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `下单失败（${res.status}）`);
    return data;
  }

  function startPolling(outTradeNo) {
    const note = $('buy-pay-note');
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      if (tries > 100) {
        clearInterval(timer);
        note.textContent = '等待支付超时，请重新下单或使用激活码。';
        return;
      }
      try {
        const res = await fetch(`${cfg.apiBase}/api/billing/orders/${outTradeNo}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const o = await res.json();
        if (o.status !== 'paid') return;
        clearInterval(timer);
        $('buy-code-wrap').classList.remove('hide');
        if (o.licenseCode) {
          $('buy-code').textContent = o.licenseCode;
          note.textContent = '支付成功。';
        } else if (o.kind === 'ai_addon') {
          $('buy-code').textContent = 'AI 额度已到账';
          $('buy-code-hint').textContent = '回到 jotanytime 设置页刷新即可看到剩余次数。';
          note.textContent = '支付成功。';
        } else {
          note.textContent = '支付成功，但未拿到激活码，请联系我们。';
        }
      } catch {
        /* 网络抖动继续轮询 */
      }
    }, 3000);
  }

  function openBuy(kind) {
    currentKind = kind;
    $('buy-plan-note').textContent =
      kind === 'ai_addon' ? 'AI 额度包 · ¥12 / 200 次' : '买断 · ¥99（含 50 次 AI 额度）';
    $('buy-login').classList.remove('hide');
    $('buy-pay').classList.add('hide');
    $('buy-code-wrap').classList.add('hide');
    showError('');
    overlay.classList.add('open');
  }

  $('buy-lifetime').addEventListener('click', () => openBuy('lifetime'));
  const aiBtn = $('buy-ai');
  if (!aiBtn.disabled) aiBtn.addEventListener('click', () => openBuy('ai_addon'));
  $('buy-close').addEventListener('click', () => overlay.classList.remove('open'));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.remove('open'); });

  $('buy-login-btn').addEventListener('click', async () => {
    const email = $('buy-email').value.trim();
    const password = $('buy-password').value;
    if (!email || !password) return showError('请填写邮箱和密码');
    showError('');
    const btn = $('buy-login-btn');
    btn.disabled = true;
    try {
      token = await login(email, password);
      const status = await checkPayAvailable();
      if (!status.wechatConfigured) {
        throw new Error('在线支付暂未开放，请先使用激活码兑换。');
      }
      const order = await createOrder(currentKind);
      $('buy-login').classList.add('hide');
      $('buy-pay').classList.remove('hide');
      $('buy-pay-note').textContent = '请用微信扫描二维码完成支付…';
      if (order.codeUrl) {
        const img = $('buy-qr');
        img.classList.remove('hide');
        if (window.QRCode?.toDataURL) {
          img.src = await window.QRCode.toDataURL(order.codeUrl, { width: 200, margin: 1 });
        } else {
          img.classList.add('hide');
          $('buy-pay-note').innerHTML = `二维码组件未加载，请点这里：<a href="${order.codeUrl}" target="_blank" rel="noopener">打开微信支付</a>`;
        }
        startPolling(order.outTradeNo);
      } else {
        $('buy-pay-note').textContent = '下单成功，但未拿到支付链接，请稍后重试。';
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      btn.disabled = false;
    }
  });
})();
