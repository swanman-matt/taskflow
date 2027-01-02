/**
 * jotanytime 官网配置（改这里，不用改页面）。
 *
 * 部署后把 API_BASE 改成你的公网服务地址（例如 https://api.taskflow.app），
 * 并把站点域名加进服务端的 CORS_ORIGINS。
 */
window.TASKFLOW_CONFIG = {
  // 后端 API（apps/server 部署后的公网地址）
  // 2026-12-21：已迁韩国首尔节点（43.108.50.171），jotanytime.com 解析到该节点并启用
  // Let's Encrypt HTTPS（有效期至 2027-03-21，自动续期）。见 docs/ops/韩国节点部署记录-2026-12-21.md。
  // 服务端 CORS_ORIGINS 已含 https://jotanytime.com 与 https://swanman-matt.github.io。
  // 微信支付未启用，买断收款已切到 Creem（产品 prod_2SnSGAupIrNMctcaYGg3Wu，$49 一次性买断）。
  apiBase: 'https://jotanytime.com',
  checkoutUrl: 'https://www.creem.io/payment/prod_2SnSGAupIrNMctcaYGg3Wu',

  // Supabase 公开配置（与服务端 / App 用的同一套）
  supabaseUrl: 'https://wwhzxakxxjzzoejfjkxa.supabase.co',
  supabaseAnonKey: 'sb_publishable_8DQAyhzAhhsiORoqYWvyqQ_qCiWSxrc',

  // 下载地址：Windows / macOS 桌面端 0.2.37，Android 0.2.16；三端均统一 jotanytime 命名与图标
  downloads: {
    macArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.37/jotanytime-0.2.37-mac-arm64.dmg',
    macX64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.37/jotanytime-0.2.37-mac-x64.dmg',
    windowsX64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.37/jotanytime-0.2.37-win-x64-portable.exe',
    androidArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.16-android/jotanytime-0.2.16-android-arm64.apk',
    // Android 国内下载源：韩国节点 HTTPS；android.html 的二维码和「国内用户」按钮用这个。
    androidCn: 'https://jotanytime.com/downloads/jotanytime-0.2.16-android-arm64.apk',
    iosTestFlight: '',
  },

  // 联系方式（官网、App 设置页与隐私政策统一口径）
  supportEmail: 'jotanytime@163.com',
};
