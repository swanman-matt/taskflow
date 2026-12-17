/**
 * TaskFlow 官网配置（改这里，不用改页面）。
 *
 * 部署后把 API_BASE 改成你的公网服务地址（例如 https://api.taskflow.app），
 * 并把站点域名加进服务端的 CORS_ORIGINS。
 */
window.TASKFLOW_CONFIG = {
  // 后端 API（apps/server 部署后的公网地址）
  // 2026-12-16：已部署到阿里云轻量服务器，见 docs/ops/TaskFlow-服务端公网部署方案.md。
  // ⚠️ 这是 HTTP 地址：官网是 HTTPS（github.io），浏览器会因「混合内容」拦截 fetch。
  //    当前微信支付未配置（wechatConfigured:false），购买页本就显示「暂未开放」，不受影响。
  //    要接通购买页须绑域名 + HTTPS（Certbot/Cloudflare 反代）后改用 https:// 地址。
  //    服务端 CORS_ORIGINS 已包含 https://swanman-matt.github.io。
  // 服务端已部署在 http://120.77.36.154:3000（HTTP）。官网是 HTTPS，浏览器会拦截
  // 混合内容请求，所以这里先留空（购买页显示「在线支付暂未开放」）。
  // 配好域名 + HTTPS 反代后再填回 https 地址。
  apiBase: '',

  // Supabase 公开配置（与服务端 / App 用的同一套）
  supabaseUrl: 'https://wwhzxakxxjzzoejfjkxa.supabase.co',
  supabaseAnonKey: 'sb_publishable_8DQAyhzAhhsiORoqYWvyqQ_qCiWSxrc',

  // 下载地址：把安装包上传到对象存储/CDN 后填这里
  downloads: {
    macArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.15/TaskFlow-0.2.15-mac-arm64.dmg',
    windowsX64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.15/TaskFlow-0.2.15-win-x64-portable.exe',
    androidArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.15/TaskFlow-0.2.15-android-arm64.apk',
    // Android 国内下载源（阿里云服务器，HTTP）；android.html 的二维码和「国内用户」按钮用这个
    androidCn: 'http://120.77.36.154:3000/downloads/TaskFlow-0.2.15-android-arm64.apk',
    iosTestFlight: '',
  },

  // 联系方式（可选）
  supportEmail: '',
};
