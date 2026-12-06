/* 知忆 · 站点内置配置
   填好下面两项后，所有访客打开站点即可直接注册 / 登录，无需自己配置连接。
   获取方式：Supabase 控制台 → Project Settings → API
   - supabaseUrl：形如 https://xxxx.supabase.co
   - supabaseAnonKey：以 eyJ 开头的 anon public key（公开密钥，可放在前端）
   留空时，站点回落为“用户在设置里自行填写”。 */
window.ZY_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: ''
};
