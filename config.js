/**
 * TaskFlow 官网配置（改这里，不用改页面）。
 *
 * 部署后把 API_BASE 改成你的公网服务地址（例如 https://api.taskflow.app），
 * 并把站点域名加进服务端的 CORS_ORIGINS。
 */
window.TASKFLOW_CONFIG = {
  // 后端 API（apps/server 部署后的公网地址）
  // 2026-12-21：已迁韩国首尔节点（43.108.50.171），jotanytime.com 解析到该节点并启用
  // Let's Encrypt HTTPS（有效期至 2027-03-21，自动续期）。见 docs/ops/韩国节点部署记录-2026-12-21.md。
  // 服务端 CORS_ORIGINS 已含 https://jotanytime.com 与 https://swanman-matt.github.io。
  // 微信支付仍未配置（wechatConfigured:false），购买页继续显示「在线支付暂未开放」。
  apiBase: 'https://jotanytime.com',

  // Supabase 公开配置（与服务端 / App 用的同一套）
  supabaseUrl: 'https://wwhzxakxxjzzoejfjkxa.supabase.co',
  supabaseAnonKey: 'sb_publishable_8DQAyhzAhhsiORoqYWvyqQ_qCiWSxrc',

  // 下载地址：把安装包上传到对象存储/CDN 后填这里
  downloads: {
    macArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.17/TaskFlow-0.2.16-mac-arm64.dmg',
    windowsX64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.17/TaskFlow-0.2.16-win-x64-portable.exe',
    androidArm64: 'https://github.com/swanman-matt/taskflow/releases/download/v0.2.17/TaskFlow-0.2.7-android-arm64.apk',
    // Android 国内下载源：2026-12-21 起指向韩国节点 HTTPS（原国内 HTTP 地址已停用）；
    // android.html 的二维码和「国内用户」按钮用这个。APK SHA256 397560fb…a284，Range 206 已验证。
    androidCn: 'https://jotanytime.com/downloads/TaskFlow-0.2.7-android-arm64.apk',
    iosTestFlight: '',
  },

  // 联系方式（可选）
  supportEmail: '',
};
