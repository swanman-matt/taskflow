/**
 * TaskFlow 官网配置（改这里，不用改页面）。
 *
 * 部署后把 API_BASE 改成你的公网服务地址（例如 https://api.taskflow.app），
 * 并把站点域名加进服务端的 CORS_ORIGINS。
 */
window.TASKFLOW_CONFIG = {
  // 后端 API（apps/server 部署后的公网地址）
  apiBase: 'http://localhost:3000',

  // Supabase 公开配置（与服务端 / App 用的同一套）
  supabaseUrl: 'https://wwhzxakxxjzzoejfjkxa.supabase.co',
  supabaseAnonKey: 'sb_publishable_8DQAyhzAhhsiORoqYWvyqQ_qCiWSxrc',

  // 下载地址：把安装包上传到对象存储/CDN 后填这里
  downloads: {
    macArm64: '',
    windowsX64: '',
    iosTestFlight: '',
  },

  // 联系方式（可选）
  supportEmail: '',
};
