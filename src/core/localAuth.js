/**
 * 本机账号：未配置 Supabase 时的兜底登录方式。
 * 账号只保存在当前浏览器（localStorage），不联网、不上传。
 * 界面与云端账号保持一致：注册 / 登录 / 退出 / 重设本机密码。
 */
const USERS_KEY = 'zhiyi.local.users';
const SESSION_KEY = 'zhiyi.local.session';

function readUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function writeUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function randomSalt() {
  const bytes = new Uint8Array(12);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function digest(password, salt) {
  const text = salt + '|' + password;
  if (window.crypto?.subtle && window.TextEncoder) {
    const data = new TextEncoder().encode(text);
    const buf = await window.crypto.subtle.digest('SHA-256', data);
    return 'h' + Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // 非安全上下文（如 file://）退化为轻量哈希，仅用于本机演示
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return 'w' + Math.abs(h).toString(16);
}

function norm(email) {
  return String(email || '').trim().toLowerCase();
}

export function createLocalAuth() {
  function saveSession(email) {
    const session = { user: { id: 'local:' + email, email }, savedAt: Date.now(), local: true };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  }

  return {
    enabled: false,
    local: true,
    hasAccount: (email) => !!readUsers()[norm(email)],
    async signUp(email, password) {
      const users = readUsers();
      const id = norm(email);
      if (!id) throw new Error('请填写邮箱');
      if (users[id]) throw new Error('该邮箱已在本机注册，请直接登录');
      const salt = randomSalt();
      users[id] = { salt, hash: await digest(password, salt), createdAt: Date.now() };
      writeUsers(users);
      return { user: { id: 'local:' + id, email: id } };
    },
    async signIn(email, password) {
      const id = norm(email);
      const user = readUsers()[id];
      if (!user) throw new Error('该邮箱还没有本机账号，请先注册');
      const hash = await digest(password, user.salt);
      if (hash !== user.hash) throw new Error('密码不正确');
      return saveSession(id);
    },
    async resetPassword(email, newPassword) {
      const users = readUsers();
      const id = norm(email);
      if (!users[id]) throw new Error('该邮箱还没有本机账号，请先注册');
      if (!newPassword || newPassword.length < 6) throw new Error('新密码至少 6 位');
      const salt = randomSalt();
      users[id] = { ...users[id], salt, hash: await digest(newPassword, salt), updatedAt: Date.now() };
      writeUsers(users);
      return { ok: true };
    },
    session() {
      try {
        const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
        return s && s.user ? s : null;
      } catch (e) { return null; }
    },
    signOut() { localStorage.removeItem(SESSION_KEY); },
    async refresh() { return this.session(); }
  };
}
