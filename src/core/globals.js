/**
 * 先装配核心 API 到 window.ZY，再让界面模块（app.js）加载。
 * 单独成模块是为了保证求值顺序：ESM 会先执行完所有 import，
 * 若这些赋值留在 main.js 主体里，app.js 初始化时还读不到 Auth/Repo。
 */
import { browserRepo } from './repository.js';
import { createAuth } from './auth.js';
import { createLocalAuth } from './localAuth.js';
import { createSupabaseSync } from './sync.js';

window.ZY.Repo = browserRepo();
window.ZY.Auth = { create: createAuth };
window.ZY.LocalAuth = { create: createLocalAuth };
window.ZY.Sync = { create: createSupabaseSync };
