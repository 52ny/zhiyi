/* 知忆 · 路由与页面 */
(function (Z) {
  let docs = [];
  let cleanup = null;
  let currentDocId = null;
  let homeFilter = { q: '', type: 'all' };
  let dragDepth = 0;

  function parseRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, qs] = raw.split('?');
    const parts = (path || 'home').split('/');
    return { name: parts[0] || 'home', id: parts[1] || '', query: new URLSearchParams(qs || '') };
  }

  async function loadDocs() {
    docs = await Z.DB.allDocs();
    docs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const s = Z.Review.stats(docs);
    const badge = Z.$('#nav-due');
    if (badge) {
      badge.textContent = s.due > 99 ? '99+' : s.due;
      badge.hidden = !s.due;
    }
    const mini = Z.$('#streak-mini');
    if (mini) {
      const streak = Z.Review.streak();
      mini.innerHTML = `<span class="streak-dot ${streak ? 'hot' : ''}"></span><span>${streak ? streak + ' 天连续复习' : '今天还未复习'}</span>`;
    }
    return docs;
  }

  const PALETTES = [
    { id: 'ink', name: '墨绿', c: '#176b5b' },
    { id: 'mist', name: '雾蓝', c: '#3a7391' },
    { id: 'clay', name: '陶土', c: '#a1613f' },
    { id: 'lilac', name: '藕紫', c: '#7a6b9e' },
    { id: 'stone', name: '素墨', c: '#5b6660' }
  ];

  function applyTheme() {
    const t = Z.store.get('theme', 'paper');
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.palette = Z.store.get('palette', 'ink');
    const btn = Z.$('#theme-toggle');
    if (btn) btn.innerHTML = Z.icon(t === 'dark' ? 'sun' : 'moon');
  }

  function setTheme(t) { Z.store.set('theme', t); applyTheme(); }
  function setPalette(p) { Z.store.set('palette', p); applyTheme(); }

  // 站点内置连接配置（assets/js/config.js）优先；本机保存的值作为覆盖
  function sbCfg() {
    const built = window.ZY_CONFIG || {};
    const local = Z.store.get('supabase', {}) || {};
    const url = String(built.supabaseUrl || local.url || '').trim();
    const key = String(built.supabaseAnonKey || local.key || '').trim();
    return { url, key, builtin: !!(built.supabaseUrl && built.supabaseAnonKey) };
  }

  // 已配置连接用云端账号，否则回落到本机账号（无需任何配置）
  function authClient() {
    const c = sbCfg();
    if (c.url && c.key) return Z.Auth.create(c);
    return Z.LocalAuth ? Z.LocalAuth.create() : Z.Auth.create(c);
  }

  /** 侧栏登录入口：显示当前账号或“登录 / 注册” */
  function updateAuthEntry() {
    const s = authClient().session();
    const text = s && s.user ? (s.user.email || '').split('@')[0] : '登录 / 注册';
    const rail = Z.$('#rail-auth-label');
    if (rail) rail.textContent = text;
    const top = Z.$('#top-auth');
    if (top) top.textContent = text;
  }

  /** 演示模式：补齐示例资料 + 顶部提示，答辩/离线演示用 */
  async function setDemoMode(on) {
    Z.store.set('demoMode', !!on);
    document.body.classList.toggle('demo-mode', !!on);
    const bar = Z.$('#demo-bar');
    if (bar) bar.hidden = !on;
    if (on) {
      await Z.Demo.seed(true);
      try { refresh(); } catch (e) {}
      Z.toast('演示模式已开启：示例资料已补齐', 'ok', 2600);
    }
  }

  function localStatusText(snap) {
    const s = snap || Z.LocalAI.snapshot();
    if (s.error) return s.error;
    if (s.loading) return s.status || '加载中…';
    if (s.ready) return (s.device === 'webgpu' ? 'GPU 加速' : 'CPU 推理') + ' · ' + (s.model?.name || '模型') + ' 已就绪';
    return '未加载 · 首次需下载模型';
  }

  function paintLocal(snap) {
    const fill = Z.$('#local-fill');
    if (!fill) return;
    fill.style.width = (snap.ready ? 100 : snap.progress || 0) + '%';
    const st = Z.$('#local-status');
    if (st) st.textContent = localStatusText(snap);
    const btn = Z.$('#local-load');
    if (btn) {
      btn.disabled = !!snap.loading;
      btn.textContent = snap.loading ? '加载中…' : snap.ready ? '重新加载' : '加载模型';
    }
    const ai = Z.$('#ai-status');
    if (ai && Z.AI.isLocal()) ai.textContent = snap.ready ? '可用 · ' + Z.AI.label() : '未就绪';
  }

  /* ---------- AI 助手（默认内置智能体，无需下载） ---------- */
  function updateAiUI(snap) {
    const s = snap || Z.LocalAI.snapshot();
    const cfg = Z.AI.cfg();
    const ready = Z.AI.isReady();
    const online = cfg.provider === 'online';
    const localPending = cfg.provider === 'local' && !s.ready;
    const btn = Z.$('#rail-ai');
    const label = Z.$('#rail-ai-label');
    const fill = Z.$('#rail-ai-fill');
    if (btn && label) {
      btn.classList.toggle('loading', !!s.loading && localPending);
      btn.classList.toggle('ready', ready);
      btn.disabled = !!s.loading && localPending;
      label.textContent = localPending
        ? (s.loading ? '下载中 ' + (s.progress || 0) + '%' : s.error ? '下载失败 · 重试' : '下载离线 AI')
        : online ? '在线知识库' : ready ? 'AI 已就绪' : '启用 AI';
      if (fill) fill.style.width = (ready ? 100 : s.progress || 0) + '%';
      btn.title = ready
        ? 'AI 已就绪，点击去知识工坊'
        : localPending ? (s.status || '下载中…') : '启用内置智能体（免下载、免 Key）';
    }
    const hero = Z.$('#home-ai');
    if (hero) {
      hero.textContent = ready ? 'AI 已就绪' : s.loading ? '下载中 ' + (s.progress || 0) + '%' : '启用 AI 助手';
      hero.disabled = !!s.loading && localPending;
    }
  }

  async function enableAI() {
    const s = Z.LocalAI.snapshot();
    if (s.loading && Z.AI.cfg().provider === 'local') { openAiModal(); return; }
    if (Z.AI.isReady()) { location.hash = '#/lab'; return; }
    openAiModal();
  }

  function openAiModal() {
    const current = Z.AI.label();
    const m = Z.modal({
      title: 'AI 助手',
      sub: '默认使用内置智能体：免下载、免 Key，打开即用',
      body: `<div class="ai-dl">
        <div class="ai-dl-top">
          <span class="ai-dl-ico">${Z.icon('sparkle')}</span>
          <div>
            <strong>内置智能体 · GPT-OSS 20B</strong>
            <span>由公共推理服务提供 · 不需要下载、不需要 Key</span>
          </div>
        </div>
        <div class="ai-dl-status" id="ai-dl-status">当前：${Z.esc(current)}</div>
        <div class="ai-dl-actions">
          <button class="btn primary small" id="ai-use-agent">立即使用</button>
          <button class="btn ghost small" id="ai-test-btn">测试连接</button>
          <button class="btn ghost small" id="ai-use-online">在线知识库</button>
          <button class="btn ghost small" id="ai-download">下载离线模型</button>
        </div>
        <div class="ai-dl-bar" id="ai-dl-bar" hidden><i id="ai-dl-fill"></i></div>
        <div class="ai-dl-actions" id="ai-dl-local-actions" hidden>
          <button class="btn ghost small" id="ai-dl-retry" hidden>重试下载</button>
          <button class="btn primary small" id="ai-dl-go" hidden>去知识工坊</button>
        </div>
        <details class="ai-dl-adv">
          <summary>下载离线模型失败？换模型源</summary>
          <div class="local-row">
            <input class="input" id="ai-dl-mirror" value="${Z.esc(Z.LocalAI.mirrorHost())}" placeholder="https://hf-mirror.com">
            <button class="btn ghost small" id="ai-dl-mirror-save">保存并重试</button>
          </div>
          <p class="set-hint">离线模型约 480MB，仅在需要断网使用时才下载；日常用内置智能体即可。</p>
        </details>
      </div>`,
      footer: null
    });
    const st = (t) => { const el = Z.$('#ai-dl-status', m.root); if (el) el.textContent = t; };
    const paint = (snap) => {
      const fill = Z.$('#ai-dl-fill', m.root);
      const bar = Z.$('#ai-dl-bar', m.root);
      const re = Z.$('#ai-dl-retry', m.root);
      const go = Z.$('#ai-dl-go', m.root);
      const act = Z.$('#ai-dl-local-actions', m.root);
      if (!fill) return;
      if (snap.loading || snap.ready || (snap.progress > 0 && Z.AI.cfg().provider === 'local')) {
        bar.hidden = false; act.hidden = false;
      }
      fill.style.width = (snap.ready ? 100 : snap.progress || 0) + '%';
      fill.classList.toggle('done', !!snap.ready);
      if (Z.AI.cfg().provider !== 'local') return;
      st(snap.ready ? '离线模型已就绪' : (snap.status || (snap.loading ? '下载中…' : '未加载')));
      if (re) re.hidden = !(snap.error && !snap.loading);
      if (go) go.hidden = !snap.ready;
    };
    const un = Z.LocalAI.subscribe(paint);
    paint(Z.LocalAI.snapshot());
    const origClose = m.close;
    m.close = () => { un(); origClose(); };

    Z.$('#ai-use-agent', m.root).onclick = () => {
      Z.AI.save({ provider: 'agent', model: 'openai' });
      m.close();
      updateAiUI();
      Z.toast('已启用内置智能体', 'ok');
      location.hash = '#/lab';
    };
    Z.$('#ai-test-btn', m.root).onclick = async () => {
      st('测试中…');
      try {
        const r = await Z.AI.test();
        st('连接正常：' + r);
        Z.toast('AI 可用', 'ok');
      } catch (e) {
        st('失败：' + e.message);
      }
    };
    Z.$('#ai-use-online', m.root).onclick = () => {
      Z.AI.save({ provider: 'online' });
      m.close();
      updateAiUI();
      Z.toast('已切到在线知识库，免下载', 'ok');
      route();
    };
    Z.$('#ai-download', m.root).onclick = async () => {
      Z.AI.save({ provider: 'local', model: 'onnx-community/Qwen2.5-0.5B-Instruct' });
      Z.$('#ai-dl-bar', m.root).hidden = false;
      Z.$('#ai-dl-local-actions', m.root).hidden = false;
      st('开始下载…');
      paint(Z.LocalAI.snapshot());
      await Z.LocalAI.load('onnx-community/Qwen2.5-0.5B-Instruct');
      updateAiUI();
    };
    Z.$('#ai-dl-retry', m.root).onclick = () => Z.LocalAI.load(Z.LocalAI.snapshot().modelId);
    Z.$('#ai-dl-go', m.root).onclick = () => { m.close(); location.hash = '#/lab'; };
    Z.$('#ai-dl-mirror-save', m.root).onclick = () => {
      const v = Z.$('#ai-dl-mirror', m.root).value.trim();
      Z.store.set('local.mirror', v || Z.LocalAI.MIRROR);
      Z.toast('模型源已更新，正在重试', 'ok');
      Z.LocalAI.load(Z.LocalAI.snapshot().modelId);
    };
    m.root.addEventListener('click', (e) => {
      if (e.target.closest('.modal-x') || e.target === m.root) m.close();
    });
  }

  function setCrumb(html) { Z.$('#crumb').innerHTML = html; }
  function setTopActions(html) {
    const el = Z.$('#top-actions');
    el.innerHTML = html;
    Z.hydrateIcons(el);
  }
  function navTo(name) {
    Z.$$('#nav .nav-item').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
    Z.$('#rail').classList.remove('open');
  }

  async function route() {
    const r = parseRoute();
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    Z.TTS.stop();
    document.body.classList.remove('focus-mode');
    const pop = Z.$('#popover');
    if (pop) pop.hidden = true;
    Z.$('#rail').classList.remove('open');
    await loadDocs();
    const view = Z.$('#view');

    if (r.name === 'doc' && r.id) {
      navTo('');
      const doc = docs.find((d) => d.id === r.id) || await Z.DB.getDoc(r.id);
      if (!doc) { Z.toast('资料不存在或已删除', 'error'); location.hash = '#/home'; return; }
      renderDoc(view, doc, r);
      return;
    }
    if (r.name === 'map') { navTo('map'); setCrumb('<span>功能地图</span>'); setTopActions(''); renderMap(view); return; }
    if (r.name === 'gallery') { navTo('gallery'); setCrumb('<span>知识馆</span>'); setTopActions(''); cleanup = Z.Gallery.mount(view); return; }
    if (r.name === 'notes') { navTo('notes'); setCrumb('<span>我的思考</span>'); setTopActions(''); cleanup = Z.Notes.mount(view, docs); return; }
    if (r.name === 'review') { navTo('review'); renderReview(view); return; }
    if (r.name === 'insights') { navTo('insights'); renderInsights(view, r); return; }
    if (r.name === 'lab') { navTo('lab'); setCrumb('<span>知识工坊</span>'); setTopActions(''); Z.Lab.mount(view); return; }
    if (r.name === 'chat') { navTo('chat'); setCrumb('<span>问 AI</span>'); setTopActions(''); Z.ChatPage.mount(view, docs); return; }
    if (r.name === 'settings') { navTo('settings'); setCrumb('<span>设置</span>'); setTopActions(''); renderSettings(view); return; }
    if (r.name === 'auth') { setCrumb('<span>账号</span>'); setTopActions(''); renderAuth(view); return; }
    navTo('home');
    renderHome(view);
  }

  async function refresh() {
    await loadDocs();
    await route();
  }

  /* ================= 首页 ================= */
  function renderHome(view) {
    setCrumb('<span>文库</span>');
    setTopActions(`<button class="btn primary small" data-import><span data-ico="upload"></span>导入资料</button>`);
    const s = Z.Review.stats(docs);
    const highlights = docs.reduce((n, d) => n + (d.highlights || []).length, 0);
    const noteCount = Z.Notes ? Z.Notes.load().length : 0;
    const filtered = docs.filter((d) => {
      if (homeFilter.type !== 'all' && d.type !== homeFilter.type) return false;
      if (homeFilter.q && !((d.title + ' ' + (d.blocks || []).slice(0, 4).map((b) => b.text).join(' ')).toLowerCase().includes(homeFilter.q.toLowerCase()))) return false;
      return true;
    });

    view.innerHTML = `<div class="home">
      <section class="hero">
        <div class="hero-copy">
          <span class="eyebrow">LOCAL-FIRST · SPACED MEMORY</span>
          <h1>把资料，<em>变成记得住的知识</em>。</h1>
          <p>导入文件即得导图、双语与卡片。全部保存在本机。</p>
          <div class="hero-actions">
            <button class="btn primary" data-import><span data-ico="upload"></span>导入第一份资料</button>
            <button class="btn ghost" id="home-ai" data-download-ai><span data-ico="sparkle"></span>启用 AI 助手</button>
          </div>
          <div class="hero-chips">
            <span>双语对照</span><span>点词朗读</span><span>思维导图</span><span>手绘批注</span><span>主动回忆</span><span>间隔复习</span>
          </div>
          <div class="skin-row"><span>皮肤</span><button data-skin="nebula">星云</button><button data-skin="forest">森林</button><button data-skin="paper">纸墨</button></div>
        </div>
        <div class="hero-ring">
          <div class="ring-wrap">
            <svg viewBox="0 0 140 140">
              <circle class="ring-track" cx="70" cy="70" r="60" stroke-width="11"/>
              <circle class="ring-fill" cx="70" cy="70" r="60" stroke-width="11" stroke-linecap="round"
                stroke-dasharray="${2 * Math.PI * 60}" stroke-dashoffset="${2 * Math.PI * 60 * (1 - Math.min(1, s.due / Math.max(1, s.cards)))}" transform="rotate(-90 70 70)"/>
            </svg>
            <div class="ring-center"><strong>${s.due}</strong><span>张到期</span></div>
          </div>
          <div class="ring-caption"><span>今日记忆环</span><em>${s.streak ? s.streak + ' 天连续' : '从今天开始'}</em></div>
          <button class="btn ${s.due ? 'primary' : 'ghost'} small" id="home-review" ${s.due ? '' : 'disabled'}>${s.due ? '开始复习' : '今日已完成'}</button>
        </div>
      </section>

      <section class="stat-row">
        <div class="stat"><strong>${docs.length}</strong><span>份资料</span></div>
        <div class="stat"><strong>${highlights}</strong><span>处高亮</span></div>
        <div class="stat"><strong>${s.cards}</strong><span>张卡片</span></div>
        <div class="stat"><strong>${s.mastered}</strong><span>已掌握</span></div>
        <div class="stat"><strong>${s.streak}</strong><span>连续复习天数</span></div>
      </section>
      <a class="home-ins" href="#/insights">${Z.icon('chart')} 复盘：未来 7 天到期、最该回看的资料与今日目标 <span>→</span></a>
      <a class="home-ins" href="#/notes">${Z.icon('note')} 我的思考：${noteCount ? '已有 ' + noteCount + ' 条笔记' : '写下第一条读书笔记'}，可存草稿、可公开分享 <span>→</span></a>

      <section class="daily-slot" id="daily-slot"></section>

      <section class="study-space">
        <div class="ss-card">
          <h3>今天感觉怎么样？</h3>
          <div class="mood-row">${['平静', '放松', '专注', '焦虑'].map((m, i) => `<button data-mood="${i}">${m}</button>`).join('')}</div>
          <p class="muted small" id="mood-note">记录心情，帮助调整学习节奏</p>
        </div>
        <div class="ss-card">
          <h3>专注计时</h3>
          <strong id="focus-time">25:00</strong>
          <div class="ss-actions"><button class="btn ghost small" data-focus="start">开始</button><button class="btn ghost small" data-focus="stop">停止</button></div>
        </div>
        <div class="ss-card">
          <h3>成就</h3>
          <div class="badge-row">${[
            { on: s.streak >= 3, label: '连续 3 天' },
            { on: s.mastered >= 10, label: '掌握 10 张' },
            { on: docs.length >= 3, label: '三份资料' },
            { on: s.cards >= 20, label: '20 张卡片' }
          ].map((b) => `<span class="badge ${b.on ? 'on' : ''}">${b.on ? '★' : '☆'} ${b.label}</span>`).join('')}</div>
        </div>
        <div class="ss-card">
          <h3>分享卡片</h3>
          <p class="muted small">把资料标题与要点生成图片。</p>
          <button class="btn ghost small" data-share>生成图片</button>
        </div>
      </section>

      <section class="library-head">
        <div><h2>你的文库</h2><p>${docs.length ? '共 ' + docs.length + ' 份资料，按最近打开排序' : '还没有资料'}</p></div>
        <div class="lib-tools">
          <div class="search-box"><span data-ico="search"></span><input id="home-search" placeholder="搜索标题或内容…" value="${Z.esc(homeFilter.q)}"></div>
          <div class="seg">
            <button data-ft="all" class="${homeFilter.type === 'all' ? 'on' : ''}">全部</button>
            <button data-ft="knowledge" class="${homeFilter.type === 'knowledge' ? 'on' : ''}">知识型</button>
            <button data-ft="text" class="${homeFilter.type === 'text' ? 'on' : ''}">课文型</button>
          </div>
        </div>
      </section>

      <section class="doc-grid">
        <button class="doc-add" data-import>
          <span class="add-ico">${Z.icon('plus')}</span>
          <strong>拖入或点击导入</strong>
          <em>PDF · 图片 · DOCX · PPTX · MD · TXT</em>
        </button>
        ${filtered.map((d, i) => docCard(d, i)).join('')}
      </section>
      ${!filtered.length && docs.length ? '<p class="muted center pad">没有匹配的资料，换个关键词试试。</p>' : ''}
    </div>`;

    Z.hydrateIcons(view);
    Z.Daily?.mount(Z.$('#daily-slot', view));
    Z.$$('[data-import]', view).forEach((b) => b.addEventListener('click', openImport));
    Z.$('#home-review', view)?.addEventListener('click', () => {
      Z.Review.startSession(docs);
    });
    Z.$('#home-search', view)?.addEventListener('input', Z.debounce((e) => {
      homeFilter.q = e.target.value;
      renderHome(view);
      const input = Z.$('#home-search');
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }, 220));
    view.querySelectorAll('[data-ft]').forEach((b) => b.addEventListener('click', () => {
      homeFilter.type = b.dataset.ft;
      renderHome(view);
    }));
    updateAiUI();
    view.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del-doc]');
      if (del) {
        e.stopPropagation();
        const doc = docs.find((d) => d.id === del.dataset.delDoc);
        if (!doc) return;
        if (!(await Z.confirm(`删除「${doc.title}」及其卡片与批注？`, { danger: true, ok: '删除' }))) return;
        await Z.DB.deleteDoc(doc);
        if (doc.sourceBlobId) await Z.DB.deleteBlob(doc.sourceBlobId);
        Z.toast('已删除', 'ok');
        refresh();
        return;
      }
      const card = e.target.closest('[data-doc]');
      if (card) {
        const doc = docs.find((d) => d.id === card.dataset.doc);
        if (doc) openDocPeek(doc, card);
      }
    });
    view.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('[data-doc]');
      if (!card) return;
      e.preventDefault();
      const doc = docs.find((d) => d.id === card.dataset.doc);
      if (doc) openDocPeek(doc, card);
    });
  }

  /* ================= 资料卡二级展开：蒙版推进 + 详情卡 ================= */
  let peekEl = null;

  function closeDocPeek() {
    if (!peekEl) return;
    const el = peekEl;
    peekEl = null;
    document.removeEventListener('keydown', el._key);
    document.body.classList.remove('peek-open');
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      if (el._back && document.contains(el._back)) el._back.focus();
    }, 240);
  }

  function openDocPeek(doc, fromEl) {
    closeDocPeek();
    const cards = doc.cards || [];
    const due = cards.filter((c) => (c.due || 0) <= Date.now()).length;
    const mastered = cards.filter((c) => (c.interval || 0) >= 21).length;
    const pct = cards.length ? Math.round((mastered / cards.length) * 100) : 0;
    const highlights = doc.highlights || [];
    const block = (doc.blocks || []).find((b) => (b.text || '').length > 24);
    const excerpt = block ? Z.truncate(block.text, 120) : '这份资料还没有可预览的正文，打开即可继续阅读。';
    const langMap = { zh: '中文', en: '英文', ja: '日文', wenyan: '文言文' };
    const typeName = doc.type === 'knowledge' ? '知识型' : '课文型';

    const el = document.createElement('div');
    el.className = 'peek';
    el.innerHTML = `<div class="peek-card" role="dialog" aria-modal="true" aria-label="${Z.esc(doc.title || '资料')}">
      <button class="ghost-icon peek-x" aria-label="关闭">${Z.icon('close')}</button>
      <div class="peek-head">
        <span class="peek-cover" ${doc.cover ? `style="background-image:url('${doc.cover}')"` : ''}>${doc.cover ? '' : Z.esc((doc.title || '知')[0])}</span>
        <div>
          <h3>${Z.esc(doc.title || '未命名')}</h3>
          <p>${typeName} · ${langMap[doc.lang] || doc.lang || '未标注'} · ${doc.meta?.words || 0} 字词 · ${Z.relTime(doc.updatedAt)}</p>
        </div>
      </div>
      <div class="peek-stats">
        <div><strong>${cards.length}</strong><span>张卡片</span></div>
        <div><strong>${pct}%</strong><span>已掌握</span></div>
        <div><strong>${highlights.length}</strong><span>处高亮</span></div>
      </div>
      <p class="peek-quote">${Z.esc(excerpt)}</p>
      <div class="peek-actions">
        <button class="btn primary" data-act="read">继续阅读</button>
        ${due ? `<button class="btn ghost" data-act="review">复习 ${due} 张</button>` : '<button class="btn ghost" data-act="review" disabled>暂无到期</button>'}
      </div>
      <p class="peek-foot">按 Esc 或点击蒙版关闭</p>
    </div>`;
    document.body.appendChild(el);
    document.body.classList.add('peek-open');
    peekEl = el;
    el._back = fromEl;

    Z.$('.peek-x', el).addEventListener('click', closeDocPeek);
    Z.$('[data-act="read"]', el).addEventListener('click', () => {
      closeDocPeek();
      location.hash = '#/doc/' + doc.id;
    });
    const rev = Z.$('[data-act="review"]', el);
    if (rev && !rev.disabled) rev.addEventListener('click', () => { closeDocPeek(); location.hash = '#/review'; });
    el.addEventListener('click', (e) => { if (e.target === el) closeDocPeek(); });
    el._key = (e) => { if (e.key === 'Escape') { e.preventDefault(); closeDocPeek(); } };
    document.addEventListener('keydown', el._key);
    setTimeout(() => Z.$('[data-act="read"]', el)?.focus(), 80);
  }

  function docCard(d, i) {
    const cards = d.cards || [];
    const mastered = cards.filter((c) => (c.interval || 0) >= 21).length;
    const pct = cards.length ? Math.round(mastered / cards.length * 100) : 0;
    const typeName = d.type === 'knowledge' ? '知识型' : '课文型';
    const lang = d.lang === 'zh' ? '中文' : d.lang === 'en' ? '英文' : d.lang === 'ja' ? '日文' : d.lang === 'wenyan' ? '文言文' : d.lang || '';
    return `<article class="doc-card fade-up" style="animation-delay:${Math.min(i * 40, 320)}ms" data-doc="${d.id}" tabindex="0">
      <div class="doc-cover ${d.cover ? 'has-img' : ''}" ${d.cover ? `style="background-image:url('${d.cover}')"` : ''}>
        ${d.cover ? '' : `<span class="cover-glyph">${Z.esc((d.title || '知')[0])}</span>`}
        <span class="type-badge ${d.type}">${typeName}</span>
        ${d.source === 'demo' ? '<span class="demo-badge">示例</span>' : ''}
      </div>
      <div class="doc-body">
        <h3>${Z.esc(d.title)}</h3>
        <div class="doc-meta"><span>${lang}</span><span>${d.meta?.words || 0} 字词</span><span>${Z.relTime(d.updatedAt)}</span></div>
        <div class="doc-foot">
          <div class="mini-progress"><i style="width:${pct}%"></i></div>
          <span>${cards.length ? `${cards.length} 卡片 · ${pct}% 掌握` : '尚未生成卡片'}</span>
          <button class="ghost-icon tiny del-doc" data-del-doc="${d.id}" title="删除">${Z.icon('trash')}</button>
        </div>
      </div>
    </article>`;
  }

  /* ================= 资料页 ================= */
  function fixDocLang(doc) {
    if (!doc || !doc.blocks || !doc.blocks.length) return doc;
    const t = doc.blocks.map((b) => b.text || '').join(' ');
    if (doc.lang === 'zh' && Z.isClassical && Z.isClassical(t)) {
      doc.lang = 'wenyan';
      // 之前按「中→英」生成的译文无效，清空以便重新译为白话
      doc.translations = {};
      Z.DB.putDoc(doc);
      return doc;
    }
    if (doc.lang && doc.lang !== 'zh') return doc;
    if (!/[\u4e00-\u9fff]/.test(t) && /[A-Za-z]{12,}/.test(t)) {
      doc.lang = Z.langOf(t) || 'en';
      Z.DB.putDoc(doc);
    }
    return doc;
  }

  function renderDoc(view, doc, routeInfo) {
    fixDocLang(doc);
    currentDocId = doc.id;
    doc.lastOpenedAt = Date.now();
    const queryTab = routeInfo.query.get('tab');
    const defaultTab = doc.type === 'knowledge' ? 'mindmap' : 'reader';
    let tab = queryTab || Z.store.get('lastTab.' + doc.id, defaultTab);
    if (!['reader', 'mindmap', 'cards', 'draw'].includes(tab)) tab = defaultTab;

    setCrumb(`<a href="#/home">文库</a><span class="crumb-sep">/</span><span>${Z.esc(Z.truncate(doc.title, 24))}</span>`);
    setTopActions(`<button class="btn ghost small" id="doc-export">${Z.icon('download')}导出</button><button class="btn ghost small" id="doc-delete">${Z.icon('trash')}</button>`);

    const langLabel = doc.lang === 'zh' ? '中文' : doc.lang === 'en' ? '英文' : doc.lang === 'wenyan' ? '文言文' : '外文';
    view.innerHTML = `<div class="doc-page">
      <header class="doc-head">
        <a class="back-link" href="#/home">${Z.icon('back')}文库</a>
        <div class="doc-title-wrap">
          <div class="doc-title-line">
            <span class="type-badge ${doc.type}">${doc.type === 'knowledge' ? '知识型' : '课文型'}</span>
            <h1 id="doc-title">${Z.esc(doc.title)}</h1>
            <button class="ghost-icon tiny" id="doc-rename" title="重命名">${Z.icon('edit')}</button>
          </div>
          <div class="doc-meta"><span>${doc.source === 'image' ? '图片 OCR' : doc.source === 'pdf' ? 'PDF' : doc.source.toUpperCase()}</span><span>${langLabel}</span><span>${doc.meta?.words || 0} 字词</span><span>${Z.relTime(doc.createdAt)}</span></div>
        </div>
        <div class="doc-head-actions">
          <label class="switch-label">类型
            <select id="doc-type">
              <option value="knowledge" ${doc.type === 'knowledge' ? 'selected' : ''}>知识型</option>
              <option value="text" ${doc.type === 'text' ? 'selected' : ''}>课文型</option>
            </select>
          </label>
        </div>
      </header>
      ${doc.lang !== 'zh' && !Object.keys(doc.translations || {}).length ? `<div class="hint-banner" id="lang-hint">${Z.icon('translate')}<span>${doc.lang === 'wenyan' ? '检测到文言文：开启「双语」可逐段译为白话文。' : '外文资料：开启双语，点词可朗读查义。'}</span><button class="btn ghost small" id="hint-bilingual">开启双语</button><button class="ghost-icon tiny" id="hint-close">${Z.icon('close')}</button></div>` : ''}
      <nav class="doc-tabs">
        ${tabBtn('reader', 'book', '阅读')}
        ${tabBtn('mindmap', 'mindmap', '思维导图')}
        ${tabBtn('cards', 'cards', '卡片')}
        ${tabBtn('draw', 'pen', '手绘')}
      </nav>
      <div id="doc-body" class="doc-body"></div>
    </div>`;

    Z.hydrateIcons(view);

    const save = Z.debounce(async () => {
      doc.updatedAt = Date.now();
      await Z.DB.putDoc(doc);
      const idx = docs.findIndex((d) => d.id === doc.id);
      if (idx >= 0) docs[idx] = doc;
    }, 350);

    const body = Z.$('#doc-body', view);
    function switchTab(name) {
      if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
      Z.TTS.stop();
      document.body.classList.remove('focus-mode');
      Z.$$('.doc-tabs button', view).forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
      Z.store.set('lastTab.' + doc.id, name);
      body.innerHTML = '';
      if (name === 'reader') {
        const api = Z.Reader.mount(body, doc, { onChange: save });
        cleanup = api.destroy;
      } else if (name === 'mindmap') {
        if (!doc.mindmap) {
          doc.mindmap = { root: Z.Mindmap.buildFromBlocks(doc) };
          save();
        }
        const api = Z.Mindmap.mount(body, doc, {
          onChange: save,
          onJump: (i) => { switchTab('reader'); setTimeout(() => Z.scrollIntoViewSoft(Z.$(`.blk[data-i="${i}"]`)), 200); }
        });
        cleanup = api.destroy;
      } else if (name === 'cards') {
        Z.Review.renderDeck(body, doc, { onChange: save });
      } else if (name === 'draw') {
        const api = Z.Annotate.mount(body, doc, { onChange: save });
        cleanup = api.destroy;
      }
    }
    Z.$$('.doc-tabs button', view).forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    switchTab(tab);

    Z.$('#doc-rename', view)?.addEventListener('click', async () => {
      const t = await Z.promptText('重命名资料', doc.title);
      if (!t) return;
      doc.title = t;
      await Z.DB.putDoc(doc);
      Z.$('#doc-title').textContent = t;
      setCrumb(`<a href="#/home">文库</a><span class="crumb-sep">/</span><span>${Z.esc(Z.truncate(t, 24))}</span>`);
      Z.toast('已重命名', 'ok');
    });
    Z.$('#doc-type', view)?.addEventListener('change', async (e) => {
      doc.type = e.target.value;
      await Z.DB.putDoc(doc);
      Z.toast('类型已更新', 'ok');
      renderDoc(view, doc, { query: new URLSearchParams() });
    });
    Z.$('#doc-delete', view)?.addEventListener('click', async () => {
      if (!(await Z.confirm(`删除「${doc.title}」？高亮、卡片与批注都会一并删除。`, { danger: true, ok: '删除' }))) return;
      if (cleanup) cleanup();
      await Z.DB.deleteDoc(doc);
      if (doc.sourceBlobId) await Z.DB.deleteBlob(doc.sourceBlobId);
      Z.toast('已删除', 'ok');
      location.hash = '#/home';
      refresh();
    });
    Z.$('#doc-export', view)?.addEventListener('click', () => exportDoc(doc));
    Z.$('#hint-close', view)?.addEventListener('click', () => Z.$('#lang-hint')?.remove());
    Z.$('#hint-bilingual', view)?.addEventListener('click', () => {
      const btn = Z.$('.reader [data-act="bilingual"]');
      if (btn) btn.click();
      else { tab = 'reader'; switchTab('reader'); setTimeout(() => Z.$('.reader [data-act="bilingual"]')?.click(), 150); }
      Z.$('#lang-hint')?.remove();
    });

    function tabBtn(id, icon, label) {
      return `<button data-tab="${id}" class="${tab === id ? 'on' : ''}">${Z.icon(icon)}${label}</button>`;
    }
  }

  function exportDoc(doc) {
    const lines = [`# ${doc.title}`, ''];
    doc.blocks.forEach((b, i) => {
      const t = b.t || 'p';
      if (t === 'h1') lines.push('# ' + b.text, '');
      else if (t === 'h2') lines.push('## ' + b.text, '');
      else if (t === 'h3') lines.push('### ' + b.text, '');
      else if (t === 'li') lines.push('- ' + b.text);
      else if (t === 'quote') lines.push('> ' + b.text);
      else if (t === 'code') lines.push('```', b.text, '```');
      else lines.push(b.text, '');
      if (doc.translations[i]) lines.push('> 译：' + doc.translations[i], '');
    });
    if ((doc.highlights || []).length) {
      lines.push('', '## 高亮与笔记');
      doc.highlights.forEach((h) => lines.push(`- ${h.text}${h.note ? '　—— ' + h.note : ''}`));
    }
    if (doc.journal) lines.push('', '## 我的笔记', doc.journal);
    if ((doc.cards || []).length) {
      lines.push('', '## 记忆卡片');
      doc.cards.forEach((c) => lines.push(`- Q：${c.front}`, `  A：${(c.back || '').replace(/\n/g, '；')}`));
    }
    Z.download(doc.title.replace(/[\\/:*?"<>|]/g, '_') + '.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    Z.toast('已导出 Markdown', 'ok');
  }

  /* ================= 复习页 ================= */
  function renderReview(view) {
    setCrumb('<span>复习</span>');
    setTopActions('');
    Z.Review.mount(view, docs);
  }

  /* ================= 功能地图 ================= */
  const MAP_TILES = [
    { k: 'import', zone: '导入', icon: 'upload', name: '多格式导入', go: '#/home', goLabel: '去导入资料', tags: ['PDF/图片/Word', '本机解析'],
      desc: 'PDF、图片、Word、PPT、Markdown、TXT 拖进来就能用，解析全部在本机完成，不上传。' },
    { k: 'ocr', zone: '导入', icon: 'image', name: 'OCR 纠错', go: '#/home', goLabel: '试试图片导入', tags: ['灰度增强', '典籍纠错'],
      desc: '扫描件先放大、灰度、拉对比度再识别；孟武伯、子曰这类典籍错字会自动纠正，仍可手动改。' },
    { k: 'wanted', zone: '导入', icon: 'target', name: '按需提取', go: '#/home', goLabel: '描述提取需求', tags: ['只要题目', '只要公式'],
      desc: '先告诉它要提取什么，清洗规则就按你的意图筛选，去掉页码、页眉与广告。' },
    { k: 'read', zone: '理解', icon: 'book', name: '结构化阅读', go: '#/home', goLabel: '打开文库', tags: ['分块排版', '续读'],
      desc: '长文自动分块排版，字号行距自适应；离开后回来还能从上次位置继续读。' },

    { k: 'mind', zone: '理解', icon: 'mindmap', name: '思维导图', go: '#/home', goLabel: '生成导图', tags: ['知识树', '回看原文'],
      desc: '一键把资料拆成知识树，点节点弹出原文，总览节点聚合全文要点。' },
    { k: 'bi', zone: '理解', icon: 'translate', name: '双语 · 文言', go: '#/home', goLabel: '看双语对照', tags: ['自动识别', '文言转白话'],
      desc: '自动判断语言，英文走双语对照；文言文用专用提示词转白话，不会误翻成英文。' },
    { k: 'word', zone: '理解', icon: 'volume', name: '点词朗读', go: '#/home', goLabel: '点词试试', tags: ['音标释义', '整段朗读'],
      desc: '选词即查音标、释义与例句，也能整段朗读，适合跟读与听写。' },
    { k: 'mark', zone: '理解', icon: 'highlighter', name: '手绘批注', go: '#/home', goLabel: '开始批注', tags: ['高亮', '手写笔迹'],
      desc: '高亮、笔记、手写笔迹都叠在原文上，标注随资料一起保存与导出。' },

    { k: 'card', zone: '记忆', icon: 'cards', name: '间隔复习', go: '#/review', goLabel: '进入复习', tags: ['到期提醒', '掌握度'],
      desc: '从高亮与知识点生成记忆卡片，按到期时间排复习，今天只看该复习的那几张。' },
    { k: 'lab', zone: '记忆', icon: 'lab', name: '知识工坊', go: '#/lab', goLabel: '打开知识工坊', tags: ['68 条知识点', '自测'],
      desc: '内置知识点含本质、公式、易错与变式，配自测题，可反复练到会。' },
    { k: 'stat', zone: '记忆', icon: 'target', name: '学习统计', go: '#/home', goLabel: '看学习统计', tags: ['热力图', '连续天数'],
      desc: '番茄时长、在线时长、30 天热力图与连续复习天数，掌握度一眼看清。' },

    { k: 'ai', zone: '智能', icon: 'sparkle', name: 'AI 诊断', go: '#/chat', goLabel: '问 AI', tags: ['知识点层', '真题层'],
      desc: '卡壳时按“知识点层 / 真题层”给出诊断，也能带着当前资料自由提问。' },

    { k: 'insights', zone: '复盘', icon: 'chart', name: '学习分析', go: '#/insights', goLabel: '打开复盘', tags: ['趋势', '掌握度'],
      desc: '把卡片、到期与遗忘次数放在一张账本里，先说结论，再给明细。' },
    { k: 'forecast', zone: '复盘', icon: 'clock', name: '到期预测', go: '#/insights?focus=forecast', goLabel: '看未来 7 天', tags: ['逾期', '排期'],
      desc: '按下次到期日统计未来一周的复习量，避免某天突然堆成山。' },
    { k: 'goal', zone: '复盘', icon: 'target', name: '今日目标', go: '#/insights?focus=goal', goLabel: '设定每日上限', tags: ['每日上限', '进度环'],
      desc: '给自己定一个每天复习多少张的上限，进度环会告诉你还差几张。' },
    { k: 'report', zone: '复盘', icon: 'download', name: '报告导出', go: '#/insights?focus=export', goLabel: '导出报告', tags: ['Markdown', 'CSV'],
      desc: '一键导出复盘报告与卡片清单，交给老师或自己留档，数字都可追溯。' }
  ];

  function renderMap(view) {
    setCrumb('<span>功能地图</span>');
    setTopActions('');
    const ZONES = ['导入', '理解', '记忆', '智能', '复盘'];
    view.innerHTML = `<div class="map-page">
      <div class="map-head">
        <span class="eyebrow">FEATURE MAP · 功能地图</span>
        <h1>把资料变成记得住的知识，<em>一共分几步</em>？</h1>
        <p>点击任意功能块看它解决什么问题；拖动地图可以旋转，双击复位。</p>
      </div>
      <div class="map-layout">
        <div class="map-stage" id="map-stage">
          <div class="map-board" id="map-board">
            <div class="map-floor"></div>
            ${MAP_TILES.map((t, i) => `<button class="map-tile" data-k="${t.k}" data-zone="${t.zone}" style="--i:${i}" aria-label="${t.name}">
              <span class="mt-lift"><span class="mt-flip">
                <span class="mt-face f"><span class="mt-ico">${Z.icon(t.icon)}</span><b>${t.name}</b><em>${t.zone}</em></span>
                <span class="mt-face b"><b>${t.name}</b><span>见右侧 →</span></span>
              </span></span>
            </button>`).join('')}
          </div>
          <div class="map-fx" id="map-fx"></div>
          <div class="map-tools">
            <button class="ghost-icon tiny" data-map-rot="-18" title="左转">${Z.icon('undo')}</button>
            <button class="ghost-icon tiny" data-map-rot="18" title="右转">${Z.icon('refresh')}</button>
            <button class="ghost-icon tiny" data-map-reset title="复位">${Z.icon('target')}</button>
          </div>
          <div class="map-legend">${ZONES.map((z) => `<button data-zone-filter="${z}">${z}</button>`).join('')}</div>
          <div class="map-hint">拖动旋转 · 双击复位</div>
        </div>
        <aside class="map-panel" id="map-panel"></aside>
      </div>
    </div>`;

    const stage = Z.$('#map-stage', view);
    const board = Z.$('#map-board', view);
    const fx = Z.$('#map-fx', view);
    const panel = Z.$('#map-panel', view);
    const tiles = Z.$$('.map-tile', view);
    const HOME_ROT = -34;
    let rot = Number(Z.store.get('map.rot', HOME_ROT)) || HOME_ROT;
    let drag = null;
    let moved = 0;
    let dragged = false;

    const apply = () => board.style.setProperty('--rot', rot + 'deg');
    apply();

    const paint = (t) => {
      panel.classList.remove('in');
      panel.innerHTML = `<span class="mp-zone" data-zone="${t.zone}">${t.zone}</span>
        <h3>${t.name}</h3>
        <p>${t.desc}</p>
        <div class="mp-tags">${t.tags.map((x) => `<span>${x}</span>`).join('')}</div>
        <a class="btn primary small" href="${t.go}">${t.goLabel}</a>
        <div class="mp-foot">${Z.icon('info')} 点其他方块对比 · 再点一次直接进入</div>`;
      requestAnimationFrame(() => panel.classList.add('in'));
    };

    const burst = (x, y) => {
      for (let i = 0; i < 16; i++) {
        const s = document.createElement('i');
        const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.45;
        const d = 46 + Math.random() * 92;
        s.style.setProperty('--dx', Math.cos(a) * d + 'px');
        s.style.setProperty('--dy', Math.sin(a) * d + 'px');
        s.style.left = x + 'px';
        s.style.top = y + 'px';
        s.style.animationDelay = Math.random() * 80 + 'ms';
        fx.appendChild(s);
        setTimeout(() => s.remove(), 1100);
      }
    };

    const select = (tile, ev) => {
      const t = MAP_TILES.find((x) => x.k === tile.dataset.k);
      tiles.forEach((x) => x.classList.toggle('on', x === tile));
      paint(t);
      if (ev) {
        const r = stage.getBoundingClientRect();
        burst(ev.clientX - r.left, ev.clientY - r.top);
      }
    };

    const setRot = (v) => {
      rot = Z.clamp(v, -78, 78);
      board.style.transition = '';
      apply();
      Z.store.set('map.rot', rot);
    };

    tiles.forEach((tile) => tile.addEventListener('click', (e) => {
      if (dragged) return; // 只在“刚结束的那次拖动”里忽略点击，下一次轻点立即生效
      const t = MAP_TILES.find((x) => x.k === tile.dataset.k);
      // 已选中的方块再点一次，直接进入对应页面
      if (t && tile.classList.contains('on')) { location.hash = t.go; return; }
      select(tile, e);
    }));

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      drag = e.clientX;
      moved = 0;
      board.style.transition = 'none';
      stage.classList.add('grabbing');
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    });
    stage.addEventListener('pointermove', (e) => {
      if (drag === null) return;
      const dx = e.clientX - drag;
      drag = e.clientX;
      moved += Math.abs(dx);
      rot = Z.clamp(rot + dx * 0.32, -78, 78);
      apply();
    });
    const endDrag = () => {
      if (drag === null) return;
      drag = null;
      stage.classList.remove('grabbing');
      board.style.transition = '';
      if (moved > 8) {
        dragged = true;
        // 点击事件紧随 pointerup 派发，清空放到下一轮事件循环，既挡住拖动带来的误触，又不影响下一次轻点
        setTimeout(() => { dragged = false; }, 0);
      }
      moved = 0;
      Z.store.set('map.rot', rot);
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('lostpointercapture', endDrag);
    stage.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      setRot(HOME_ROT);
    });

    Z.$$('[data-map-rot]', view).forEach((b) => b.addEventListener('click', () => setRot(rot + Number(b.dataset.mapRot))));
    Z.$('[data-map-reset]', view).addEventListener('click', () => setRot(HOME_ROT));
    Z.$$('[data-zone-filter]', view).forEach((b) => b.addEventListener('click', () => {
      const z = b.dataset.zoneFilter;
      const off = board.dataset.zoneFocus === z;
      board.dataset.zoneFocus = off ? '' : z;
      Z.$$('[data-zone-filter]', view).forEach((x) => x.classList.toggle('on', !off && x === b));
    }));

    paint(MAP_TILES[0]);
  }

  /* ================= 复盘：学习数据 ================= */
  const INS_DAY = 86400000;

  function insightsData(docs) {
    const s = Z.Review.stats(docs);
    const cards = Z.Review.allCards(docs);
    const now = Date.now();
    const log = Z.Review.log() || {};
    const counts = log.counts || {};

    // 未来 7 天到期：逾期 + 今天 + 后 6 天
    const buckets = [{ key: 'over', label: '逾期', n: 0 }, { key: '0', label: '今天', n: 0 }];
    for (let i = 1; i <= 6; i++) {
      const d = new Date(now + i * INS_DAY);
      buckets.push({ key: String(i), label: `${d.getMonth() + 1}/${d.getDate()}`, n: 0 });
    }
    cards.forEach(({ card }) => {
      const due = card.due || 0;
      if (due <= now) { buckets[0].n++; return; }
      const days = Math.ceil((due - now) / INS_DAY);
      if (days > 6) return; // 只看未来 7 天
      const b = buckets[days + 1];
      if (b) b.n++;
    });

    const byDoc = docs.map((doc) => {
      const cs = doc.cards || [];
      const reps = cs.reduce((n, c) => n + (c.reps || 0), 0);
      const lapses = cs.reduce((n, c) => n + (c.lapses || 0), 0);
      const ease = cs.length ? cs.reduce((n, c) => n + (c.ease || 2.5), 0) / cs.length : 0;
      return { doc, cards: cs.length, reps, lapses, ease };
    }).filter((x) => x.cards > 0)
      .sort((a, b) => (b.lapses - a.lapses) || (a.ease - b.ease))
      .slice(0, 5);

    // 近 14 天复习量（有记录的日期才算）
    const recent = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * INS_DAY);
      const key = Z.Review.todayKey(d);
      recent.push({ key, n: counts[key] || 0, day: d.getDate() });
    }

    const goal = Z.store.get('study.goal', { daily: 20 });
    return { s, cards, buckets, byDoc, recent, goal, log, counts };
  }

  function renderInsights(view, routeInfo) {
    setCrumb('<span>复盘</span>');
    setTopActions('');
    const d = insightsData(docs);
    const { s, buckets, byDoc, recent, goal } = d;
    const maxBar = Math.max(1, ...buckets.map((b) => b.n));
    const todayRate = Math.min(1, s.todayReviews / Math.max(1, goal.daily));
    const activeDays = d.log.dates ? d.log.dates.length : 0;
    const lead = s.cards
      ? `你有 ${s.cards} 张卡片，今天复习了 ${s.todayReviews} 张，还有 ${buckets[0].n + buckets[1].n} 张已到期或今天到期。`
      : '还没有卡片。先导入一份资料，知忆会从高亮与知识点生成记忆卡片。';

    view.innerHTML = `<div class="insights">
      <header class="ins-head">
        <span class="eyebrow">REVIEW · 复盘</span>
        <h1>今天的学习账本</h1>
        <p class="ins-lead">${lead}</p>
        <dl class="ins-metrics">
          <div><dt>资料</dt><dd>${docs.length}</dd></div>
          <div><dt>卡片</dt><dd>${s.cards}</dd></div>
          <div><dt>已掌握</dt><dd>${s.mastered}</dd></div>
          <div><dt>累计复习</dt><dd>${s.totalReviews}</dd></div>
          <div><dt>活跃天数</dt><dd>${activeDays}</dd></div>
        </dl>
      </header>

      <div class="ins-grid">
        <section class="ins-card ins-bars-card" id="ins-forecast">
          <div class="ins-card-head">
            <h2>未来 7 天到期</h2>
            <span>按下次到期日统计 · 共 ${buckets.reduce((n, b) => n + b.n, 0)} 张</span>
          </div>
          <div class="ins-bars" role="img" aria-label="未来七天到期卡片数量">
            ${buckets.map((b) => `<div class="ins-bar ${b.key === 'over' ? 'is-over' : ''}">
              <span class="ins-bar-n">${b.n || ''}</span>
              <i style="height:${b.n ? Math.max(6, Math.round((b.n / maxBar) * 100)) : 2}%"></i>
              <em>${b.label}</em>
            </div>`).join('')}
          </div>
        </section>

        <section class="ins-card ins-goal-card" id="ins-goal">
          <div class="ins-card-head"><h2>今日目标</h2><span>${goal.daily} 张 / 天</span></div>
          <div class="ins-goal">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle class="g-track" cx="60" cy="60" r="50" stroke-width="10"/>
              <circle class="g-fill" cx="60" cy="60" r="50" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${2 * Math.PI * 50}" stroke-dashoffset="${2 * Math.PI * 50 * (1 - todayRate)}" transform="rotate(-90 60 60)"/>
            </svg>
            <div class="ins-goal-num"><strong>${s.todayReviews}</strong><span>/ ${goal.daily}</span></div>
          </div>
          <div class="ins-goal-set">
            ${[10, 20, 30].map((n) => `<button data-goal="${n}" class="${goal.daily === n ? 'on' : ''}">${n}</button>`).join('')}
            <label class="ins-goal-custom">自定<input id="goal-custom" type="number" min="5" max="200" step="5" value="${goal.daily}" inputmode="numeric"></label>
          </div>
          <p class="ins-hint">${s.todayReviews >= goal.daily ? '今天的目标已达成，可以去休息。' : `再复习 ${Math.max(0, goal.daily - s.todayReviews)} 张就达成今天的目标。`}</p>
        </section>
      </div>

      <section class="ins-card">
        <div class="ins-card-head">
          <h2>最近 14 天复习量</h2>
          <span>没有记录的日期显示为 0，不代表没有学习</span>
        </div>
        <div class="ins-spark" role="img" aria-label="近十四天复习次数">
          ${recent.map((r) => `<div class="ins-spark-col" title="${r.key} · ${r.n} 次">
            <i style="height:${r.n ? Math.max(8, Math.round((r.n / Math.max(1, ...recent.map((x) => x.n))) * 100)) : 3}%"></i>
            <em>${r.day}</em>
          </div>`).join('')}
        </div>
      </section>

      <section class="ins-card" id="ins-weak">
        <div class="ins-card-head">
          <h2>最需要回看的资料</h2>
          <span>按遗忘次数排序，其次看平均难度</span>
        </div>
        ${byDoc.length ? `<table class="ins-table">
          <thead><tr><th>资料</th><th>卡片</th><th>复习</th><th>遗忘</th><th>平均难度</th></tr></thead>
          <tbody>${byDoc.map((x) => `<tr>
            <td><a href="#/doc/${x.doc.id}">${Z.esc(x.doc.title || '未命名')}</a></td>
            <td>${x.cards}</td>
            <td>${x.reps}</td>
            <td class="${x.lapses ? 'warn' : ''}">${x.lapses}</td>
            <td>${x.ease ? x.ease.toFixed(2) : '—'}</td>
          </tr>`).join('')}</tbody>
        </table>` : '<p class="ins-empty">还没有复习记录。复习几张卡片后，这里会按遗忘次数排出最该回看的资料。</p>'}
      </section>

      <section class="ins-card ins-note" id="ins-export">
        <div class="ins-card-head"><h2>数据口径</h2><span>这些数字怎么来的</span></div>
        <ul>
          <li>复习次数来自每次卡片评分，数据只存在本机；清除浏览器数据会一并清空。</li>
          <li>“已掌握”指复习间隔 ≥ 21 天；“遗忘”指评分时选了“忘记”，会降低难度权重。</li>
          <li>近 14 天与活跃天数只统计有记录的日期，缺记录不等于没有学习。</li>
        </ul>
        <div class="ins-actions">
          <button class="btn primary small" id="ins-md"><span data-ico="download"></span>导出复盘报告（.md）</button>
          <button class="btn ghost small" id="ins-csv"><span data-ico="download"></span>导出卡片清单（.csv）</button>
        </div>
      </section>
    </div>`;

    Z.hydrateIcons(view);

    const saveGoal = (n) => {
      const daily = Z.clamp(Math.round(n) || 20, 5, 200);
      Z.store.set('study.goal', { daily });
      Z.toast(`今日目标已设为 ${daily} 张`, 'ok');
      renderInsights(view);
    };
    Z.$$('[data-goal]', view).forEach((b) => b.addEventListener('click', () => saveGoal(Number(b.dataset.goal))));
    Z.$('#goal-custom', view)?.addEventListener('change', (e) => saveGoal(Number(e.target.value)));

    Z.$('#ins-md', view)?.addEventListener('click', () => {
      const lines = [
        `# 知忆 · 学习复盘（${Z.Review.todayKey()}）`, '',
        `- 资料 ${docs.length} 份 / 卡片 ${s.cards} 张 / 已掌握 ${s.mastered} 张`,
        `- 今日复习 ${s.todayReviews} / 目标 ${goal.daily}；累计 ${s.totalReviews} 次；活跃 ${activeDays} 天；连续 ${s.streak} 天`, '',
        '## 未来 7 天到期', '', '| 日期 | 到期卡片 |', '| --- | --- |',
        ...buckets.map((b) => `| ${b.label} | ${b.n} |`), '',
        '## 最需要回看的资料', '', '| 资料 | 卡片 | 复习 | 遗忘 | 平均难度 |', '| --- | --- | --- | --- | --- |',
        ...byDoc.map((x) => `| ${x.doc.title || '未命名'} | ${x.cards} | ${x.reps} | ${x.lapses} | ${x.ease.toFixed(2)} |`), '',
        '> 口径：复习次数来自卡片评分记录，仅保存在本机；缺记录的日期不代表没有学习。'
      ];
      Z.download(`zhiyi-review-${Z.Review.todayKey()}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
      Z.toast('复盘报告已导出', 'ok');
    });

    Z.$('#ins-csv', view)?.addEventListener('click', () => {
      const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['资料', '卡片正面', '类型', '复习次数', '遗忘次数', '间隔(天)', '难度', '下次到期']];
      d.cards.forEach(({ doc, card }) => rows.push([
        doc.title || '未命名', card.front || '', card.kind || 'qa', card.reps || 0, card.lapses || 0,
        card.interval || 0, (card.ease || 2.5).toFixed(2),
        card.due ? new Date(card.due).toISOString().slice(0, 10) : ''
      ]));
      Z.download(`zhiyi-cards-${Z.Review.todayKey()}.csv`, '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
      Z.toast('卡片清单已导出', 'ok');
    });

    // 从功能地图带 ?focus= 进入时，直接定位到对应区块
    const focus = routeInfo?.query?.get('focus');
    const target = focus && Z.$('#ins-' + focus, view);
    if (target) {
      target.classList.add('ins-focus');
      setTimeout(() => target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
      setTimeout(() => target.classList.remove('ins-focus'), 2400);
    }
  }

  /* ================= 导入 ================= */
  function openImport() {
    const m = Z.modal({
      title: '导入资料',
      sub: '仅在本机解析，不上传',
      body: `<div class="import-modal">
        <div class="dropzone" id="dropzone">
          <span class="dz-ico">${Z.icon('upload')}</span>
          <strong>拖入文件，或点击选择</strong>
          <em>PDF · 图片 · DOCX · PPTX · MD · TXT</em>
          <input type="file" id="file-input" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.md,.markdown,.txt,.html,.htm">
        </div>
        <label class="wanted-box">希望提取什么（可选）
          <input class="input" id="wanted-input" placeholder="例如：只要题目和选项、只提取公式与定义、去掉页眉页脚">
        </label>
        <div class="wanted-chips">
          <button type="button" data-w="只保留正文，去掉页眉页脚、页码和广告">只要正文</button>
          <button type="button" data-w="只提取题目、选项和答案解析">只要题目</button>
          <button type="button" data-w="只提取公式、定理、定义与适用条件">只要公式定义</button>
          <button type="button" data-w="只提取英文单词、音标和例句">只要单词</button>
        </div>
        <div class="or-line"><span>或粘贴文本</span></div>
        <input class="input" id="paste-title" placeholder="标题（可选）">
        <textarea class="input area" id="paste-text" rows="6" placeholder="粘贴课文、知识点或笔记…"></textarea>
        <div class="paste-foot">
          <span class="muted small">导入前可校对识别结果</span>
          <button class="btn primary" id="paste-import">导入文本</button>
        </div>
        <div class="import-note">${Z.icon('info')}图片会先做灰度增强再 OCR；识别不准时可在下一步直接改字。</div>
      </div>`,
      footer: null
    });

    const dz = Z.$('#dropzone', m.root);
    const input = Z.$('#file-input', m.root);
    const wantedOf = () => (Z.$('#wanted-input', m.root)?.value || '').trim();
    dz.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      if (!input.files?.length) return;
      const wanted = wantedOf();
      m.close();
      await importFiles(input.files, wanted);
    });
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', async (e) => {
      if (e.dataTransfer.files?.length) { const w = wantedOf(); m.close(); await importFiles(e.dataTransfer.files, w); }
    });
    Z.$$('.wanted-chips button', m.root).forEach((b) => b.addEventListener('click', () => {
      Z.$('#wanted-input', m.root).value = b.dataset.w;
      Z.$$('.wanted-chips button', m.root).forEach((x) => x.classList.toggle('on', x === b));
    }));
    Z.$('#paste-import', m.root).addEventListener('click', async () => {
      const text = Z.$('#paste-text', m.root).value.trim();
      if (!text) { Z.toast('粘贴内容为空', 'error'); return; }
      const title = Z.$('#paste-title', m.root).value.trim();
      const wanted = wantedOf();
      m.close();
      const doc = Z.Import.fromPlain(text, title, { wanted });
      openPreview(doc, wanted);
    });
    setTimeout(() => Z.$('#paste-text', m.root)?.focus(), 100);
  }

  /* 提取结果校对：直接在导入前改错字 */
  function openPreview(doc, wanted) {
    const toText = (d) => d.blocks
      .map((b) => {
        if (b.t && b.t[0] === 'h') return '#'.repeat(Math.min(3, Number(b.t[1] || 2))) + ' ' + b.text;
        return b.t === 'li' ? '- ' + b.text : b.text;
      })
      .join('\n\n');
    const conf = doc.meta?.ocrConfidence;
    const m = Z.modal({
      title: '确认提取结果',
      sub: '可先修改识别错误的文字，再导入',
      wide: true,
      body: `<div class="preview">
        <div class="preview-meta">
          <input class="input" id="pv-title" value="${Z.esc(doc.title)}" placeholder="标题">
          <span class="muted small">${doc.blocks.length} 段${conf ? ' · OCR 置信度 ' + conf + '%' + (conf < 85 ? '（偏低，建议校正）' : '') : ''}${wanted ? ' · 要求：' + Z.esc(wanted) : ''}</span>
        </div>
        <textarea class="input area" id="pv-text" rows="15">${Z.esc(toText(doc))}</textarea>
        <div class="paste-foot">
          ${Z.AI.isChat() ? '<button class="btn ghost small" id="pv-fix"><span data-ico="sparkle"></span>AI 校正错字</button>' : ''}
          <button class="btn ghost small" id="pv-undo" hidden>撤销校正</button>
          ${Z.AI.isChat() ? '<button class="btn ghost small" id="pv-ai"><span data-ico="sparkle"></span>按描述重新整理</button>' : ''}
          <span class="muted small" id="pv-status"></span>
          <button class="btn ghost" id="pv-cancel">取消</button>
          <button class="btn primary" id="pv-ok">确认导入</button>
        </div>
      </div>`,
      footer: null
    });
    Z.hydrateIcons(m.root);
    Z.$('#pv-cancel', m.root).addEventListener('click', () => m.close());

    let originalText = null;
    const status = (t) => { const el = Z.$('#pv-status', m.root); if (el) el.textContent = t || ''; };
    const runFix = async (silent) => {
      const btn = Z.$('#pv-fix', m.root);
      if (btn && btn.disabled) return;
      if (btn) btn.disabled = true;
      status('AI 校正中…');
      try {
        const src = Z.$('#pv-text', m.root).value;
        const fixed = await Z.Import.aiFixOcr(src);
        if (!m.root.isConnected) return;
        if (!originalText) originalText = src;
        Z.$('#pv-text', m.root).value = fixed;
        Z.$('#pv-undo', m.root).hidden = false;
        status('已校正，请核对');
        if (!silent) Z.toast('已校正，请再核对一遍', 'ok');
      } catch (e) {
        status('校正失败：' + e.message);
        if (!silent) Z.toast(e.message, 'error', 4000);
      } finally {
        if (btn) btn.disabled = false;
      }
    };
    Z.$('#pv-fix', m.root)?.addEventListener('click', () => runFix(false));
    Z.$('#pv-undo', m.root)?.addEventListener('click', () => {
      if (originalText == null) return;
      Z.$('#pv-text', m.root).value = originalText;
      Z.$('#pv-undo', m.root).hidden = true;
      status('已撤销校正');
    });
    if (conf && conf < 85 && Z.AI.isChat()) setTimeout(() => runFix(true), 350);
    Z.$('#pv-ai', m.root)?.addEventListener('click', async () => {
      const busy = Z.busy('正在按描述整理…', wanted || '整理成通顺正文');
      try {
        const next = await Z.Import.aiRefine(Object.assign({}, doc, { blocks: doc.blocks.slice() }), wanted);
        Z.$('#pv-text', m.root).value = toText(next);
        Z.toast('已重新整理，可继续校对', 'ok');
      } catch (e) {
        Z.toast(e.message, 'error', 4000);
      } finally { busy.close(); }
    });
    Z.$('#pv-ok', m.root).addEventListener('click', async () => {
      const text = Z.$('#pv-text', m.root).value.trim();
      const title = Z.$('#pv-title', m.root).value.trim();
      if (!text) { Z.toast('内容为空：可以粘贴文字或取消后重新导入', 'error'); return; }
      const finalDoc = Z.Import.fromEdited(text, doc, title);
      await Z.Import.saveDocs([finalDoc]);
      m.close();
      await loadDocs();
      Z.toast('已导入「' + finalDoc.title + '」', 'ok');
      location.hash = '#/doc/' + finalDoc.id + '?tab=' + (finalDoc.type === 'knowledge' ? 'mindmap' : 'reader');
    });
  }

  async function importFiles(files, wanted = '') {
    const added = await Z.Import.extractFiles(files, { wanted });
    if (!added.length) return;
    if (added.length === 1) { openPreview(added[0], wanted); return; }
    await Z.Import.saveDocs(added);
    await loadDocs();
    Z.toast(`已导入 ${added.length} 份资料`, 'ok');
    location.hash = '#/home';
    refresh();
  }

  Z.openImport = openImport;
  Z.importFiles = importFiles;

  /* ================= 独立登录页 ================= */
  function renderAuth(view) {
    const sb = sbCfg();
    const cloud = !!(sb.url && sb.key);
    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    let mode = 'login';
    let captcha = '';

    const readCfg = () => {
      const c = sbCfg();
      return { url: c.url, key: c.key };
    };
    const status = (t) => { const el = Z.$('#auth-status', view); if (el) el.textContent = t || ''; };

    function drawCaptcha() {
      const cv = Z.$('#cap-canvas', view);
      if (!cv) return;
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      captcha = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
      const css = getComputedStyle(document.documentElement);
      const bg = css.getPropertyValue('--surface-2').trim() || '#f1eee6';
      const ink = css.getPropertyValue('--ink').trim() || '#2a3138';
      const accent = css.getPropertyValue('--accent').trim() || '#176b5b';
      const g = cv.getContext('2d');
      const w = cv.width, h = cv.height;
      g.clearRect(0, 0, w, h);
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = .18;
        g.strokeStyle = i % 2 ? accent : ink;
        g.beginPath();
        g.moveTo(Math.random() * w, Math.random() * h);
        g.lineTo(Math.random() * w, Math.random() * h);
        g.stroke();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(20 + i * 27, h / 2 + 8);
        g.rotate((Math.random() - 0.5) * 0.45);
        g.font = 'bold 22px "Microsoft YaHei", sans-serif';
        g.fillStyle = i % 2 ? accent : ink;
        g.fillText(captcha[i], 0, 0);
        g.restore();
      }
      g.fillStyle = 'rgba(0,0,0,.12)';
      for (let i = 0; i < 22; i++) g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
    }

    async function run(fn) {
      const c = readCfg();
      if (!c.url || !c.key) {
        status('尚未配置云端连接，请到「设置」填写 Supabase URL 与 anon key');
        Z.toast('请先到设置页配置云端连接', 'error', 4200);
        return;
      }
      if (!/^https?:\/\//i.test(c.url)) {
        status('项目 URL 需以 https:// 开头，请到设置页检查');
        return;
      }
      try {
        await fn(Z.Auth.create(c));
        updateAuthEntry();
      } catch (e) {
        status('失败：' + e.message);
        Z.toast(e.message, 'error', 4200);
      }
    }

    const paint = () => {
      let sess = null;
      try { sess = authClient().session(); } catch (e) { sess = null; }
      const signed = !!(sess && sess.user);
      const title = mode === 'signup' ? '注册账号' : mode === 'forgot' ? '找回密码' : '登录';
      const sub = signed
        ? `${Z.esc(sess.user.email || '')} · ${cloud ? '资料将同步到你的云端' : '本机账号'}`
        : cloud
          ? (mode === 'signup' ? '用邮箱注册，注册后即可跨设备同步'
            : mode === 'forgot' ? '填写注册邮箱，我们会发送重置链接'
              : '登录后可跨设备同步资料与复习进度')
          : (mode === 'signup' ? '注册后即可在本机使用，数据只存在这个浏览器'
            : mode === 'forgot' ? '填写注册邮箱并设置新密码，仅影响本机账号'
              : '本机账号 · 无需任何配置，数据只存在这个浏览器');
      const action = mode === 'signup' ? '注册' : mode === 'forgot' ? (cloud ? '发送重置邮件' : '重设本机密码') : '登录';

      view.innerHTML = `<div class="auth-page"><div class="auth-card">
        <a class="back-link" href="#/home">← 返回首页</a>
        <span class="eyebrow">ZHIYI ACCOUNT</span>
        <h1>${title}</h1>
        <p class="auth-sub">${sub}</p>

        ${mode === 'forgot' ? '' : `<div class="auth-tabs" role="tablist">
          <button type="button" data-mode="login" class="${mode === 'login' ? 'on' : ''}">登录</button>
          <button type="button" data-mode="signup" class="${mode === 'signup' ? 'on' : ''}">注册</button>
        </div>`}

        <label>账号（邮箱）<input class="input" id="auth-email" type="email" autocomplete="email" placeholder="you@example.com"></label>
        ${mode === 'forgot' ? '' : `<label>密码<input class="input" id="auth-pass" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="至少 6 位"></label>`}
        ${mode === 'forgot' && !cloud ? '<label>新密码<input class="input" id="auth-newpass" type="password" autocomplete="new-password" placeholder="至少 6 位"></label>' : ''}
        ${mode === 'signup' ? `<label>图形验证码
          <div class="cap-row">
            <canvas id="cap-canvas" width="132" height="44" role="img" aria-label="图形验证码，点击可换一张"></canvas>
            <button type="button" class="link-btn" id="cap-refresh">换一张</button>
          </div>
          <input class="input" id="auth-cap" maxlength="4" autocomplete="off" placeholder="输入右侧 4 位字符">
        </label>` : ''}

        <button class="btn sage" id="auth-submit">${action}</button>
        <div class="auth-links">
          ${mode === 'login' ? '<button type="button" id="auth-forgot">忘记密码？</button><span></span>' : '<button type="button" id="auth-back">← 返回登录</button><span></span>'}
        </div>
        <div class="auth-status" id="auth-status">${signed ? '已登录' : '未登录'}</div>
        ${cloud ? '' : '<div class="auth-note">本机账号无需配置；如需跨设备同步，可到 <a href="#/settings">设置</a> 填写云端连接。</div>'}

        ${signed ? '<button class="btn ghost small" id="auth-logout" style="width:100%;margin-top:10px">退出登录</button>' : ''}
      </div></div>`;

      Z.$$('[data-mode]', view).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; paint(); }));
      Z.$('#auth-forgot', view)?.addEventListener('click', () => { mode = 'forgot'; paint(); });
      Z.$('#auth-back', view)?.addEventListener('click', () => { mode = 'login'; paint(); });
      Z.$('#cap-canvas', view)?.addEventListener('click', drawCaptcha);
      Z.$('#cap-refresh', view)?.addEventListener('click', drawCaptcha);

      Z.$('#auth-submit', view)?.addEventListener('click', async () => {
        const email = (Z.$('#auth-email', view)?.value || '').trim();
        const pass = Z.$('#auth-pass', view)?.value || '';
        if (!EMAIL_RE.test(email)) { status('请填写正确的邮箱'); Z.toast('请填写正确的邮箱', 'error'); return; }
        if (mode !== 'forgot' && pass.length < 6) { status('密码至少 6 位'); Z.toast('密码至少 6 位', 'error'); return; }
        if (mode === 'signup') {
          const typed = (Z.$('#auth-cap', view)?.value || '').trim().toUpperCase();
          if (!typed || typed !== captcha) {
            status('图形验证码不正确');
            Z.toast('验证码不正确，已换一张', 'error');
            drawCaptcha();
            Z.$('#auth-cap', view).value = '';
            return;
          }
        }
        // 未配置云端连接：使用本机账号，注册/登录都不需要任何配置
        if (!cloud) {
          const local = Z.LocalAuth.create();
          try {
            if (mode === 'login') {
              const s = await local.signIn(email, pass);
              updateAuthEntry();
              status('已登录：' + (s.user?.email || ''));
              Z.toast('登录成功（本机账号）', 'ok');
              location.hash = '#/home';
              return;
            }
            if (mode === 'signup') {
              await local.signUp(email, pass);
              await local.signIn(email, pass);
              updateAuthEntry();
              status('注册成功，已登录');
              Z.toast('注册成功，已登录', 'ok');
              location.hash = '#/home';
              return;
            }
            const np = Z.$('#auth-newpass', view)?.value || '';
            if (np.length < 6) { status('新密码至少 6 位'); Z.toast('新密码至少 6 位', 'error'); return; }
            await local.resetPassword(email, np);
            mode = 'login';
            paint();
            status('本机密码已重设，请用新密码登录');
            Z.toast('本机密码已重设', 'ok');
          } catch (e) {
            status('失败：' + e.message);
            Z.toast(e.message, 'error', 3800);
            if (mode === 'signup') drawCaptcha();
          }
          return;
        }
        if (mode === 'login') {
          await run(async (a) => {
            const s = await a.signIn(email, pass);
            status('已登录：' + (s.user?.email || ''));
            Z.toast('登录成功', 'ok');
            location.hash = '#/home';
          });
          return;
        }
        if (mode === 'signup') {
          await run(async (a) => {
            await a.signUp(email, pass);
            status('注册成功，请查看邮箱确认，或直接登录');
            Z.toast('注册成功', 'ok');
            mode = 'login';
            paint();
            status('注册成功，请查看邮箱确认，或直接登录');
          });
          return;
        }
        await run(async (a) => {
          await a.resetPassword(email);
          status('重置邮件已发送，请查收邮箱');
          Z.toast('重置邮件已发送', 'ok');
        });
      });

      Z.$$('#auth-email, #auth-pass, #auth-cap, #auth-newpass', view).forEach((el) => {
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter') Z.$('#auth-submit', view)?.click(); });
      });

      Z.$('#auth-logout', view)?.addEventListener('click', () => {
        try { authClient().signOut(); } catch (e) {}
        updateAuthEntry();
        paint();
        status('已退出登录');
      });

      if (mode === 'signup') drawCaptcha();
      setTimeout(() => Z.$('#auth-email', view)?.focus(), 80);
    };

    paint();
  }

  /* ================= 设置 ================= */
  function renderSettings(view) {
    const ai = Z.AI.cfg();
    const target = Z.store.get('translate.target', 'auto');
    const rate = Z.TTS.getRate();
    const zhVoice = Z.store.get('tts.voice.zh', '');
    const enVoice = Z.store.get('tts.voice.en', '');
    const voices = Z.TTS.voices;
    const zhVoices = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('zh'));
    const enVoices = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('en'));
    const demoMode = Z.store.get('demoMode', false);
    const sb = sbCfg();
    const authSession = authClient().session();

    view.innerHTML = `<div class="settings">
      <div class="settings-head"><span class="eyebrow">SETTINGS</span><h1>设置</h1></div>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('moon')}</span><div><h3>外观</h3><p>选择底色与主色。</p></div></div>
        <div class="set-grid">
          <label>主题
            <div class="seg theme-seg">
              <button data-theme-set="paper" class="${document.documentElement.dataset.theme !== 'dark' ? 'on' : ''}">纸白</button>
              <button data-theme-set="dark" class="${document.documentElement.dataset.theme === 'dark' ? 'on' : ''}">夜色</button>
            </div>
          </label>
          <label>色系
            <div class="palette-row">
              ${PALETTES.map((p) => `<button class="palette-dot ${Z.store.get('palette', 'ink') === p.id ? 'on' : ''}" data-palette="${p.id}" style="--c:${p.c}" title="${p.name}"><i></i><span>${p.name}</span></button>`).join('')}
            </div>
          </label>
        </div>
      </section>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('sparkle')}</span><div><h3>AI 增强</h3><p>浏览器内模型免费、离线；也可接云端接口。</p></div></div>
        <div class="set-grid">
          <label class="span2">模型来源
            <select id="ai-provider">
              ${Object.entries(Z.AI.PRESETS).map(([k, v]) => `<option value="${k}" ${ai.provider === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
          </label>
          <div class="span2 local-panel" id="agent-panel" ${ai.provider === 'agent' ? '' : 'hidden'}>
            <div class="local-status">内置智能体（GPT-OSS 20B）：免下载、免 Key，直接讲解、出题与翻译。</div>
            <div class="local-status">由公共推理服务提供；若网络无法访问，会自动退回在线知识库。</div>
          </div>
          <div class="span2 local-panel" id="online-panel" ${ai.provider === 'online' ? '' : 'hidden'}>
            <div class="local-status">免下载、免 Key：检索百度百科与萌娘百科，整理成定义、公式、条件、变式与自测，并保留来源链接。</div>
            <div class="local-status">需要联网。若检索不到或网络受限，可切换到本地模型或云端接口。</div>
          </div>
          <div class="span2 local-panel" id="local-panel" ${ai.provider === 'local' ? '' : 'hidden'}>
            <div class="local-row">
              <select id="local-model">
                ${Z.LocalAI.MODELS.map((m) => `<option value="${m.id}" ${Z.LocalAI.snapshot().modelId === m.id ? 'selected' : ''}>${m.name} · ${m.size}</option>`).join('')}
              </select>
              <button class="btn primary small" id="local-load">加载模型</button>
              <button class="btn ghost small" id="local-unload">卸载</button>
            </div>
            <div class="local-bar"><i id="local-fill"></i></div>
            <div class="local-status" id="local-status">${localStatusText()}</div>
            <div class="local-row">
              <input class="input" id="local-mirror" value="${Z.esc(Z.LocalAI.mirrorHost())}" placeholder="模型源地址">
              <button class="btn ghost small" id="local-mirror-save">保存源</button>
            </div>
          </div>
          <div class="span2 api-fields" id="api-fields" ${['local', 'online', 'agent'].includes(ai.provider) ? 'hidden' : ''}>
            <div class="set-grid">
              <label>模型
                <input class="input" id="ai-model" value="${Z.esc(ai.model)}" placeholder="deepseek-chat">
              </label>
              <label>API Key（只存本机）
                <input class="input" id="ai-key" type="password" value="${Z.esc(ai.apiKey)}" placeholder="sk-...">
              </label>
              <label class="span2">接口地址（OpenAI 兼容）
                <input class="input" id="ai-base" value="${Z.esc(ai.baseUrl)}" placeholder="https://api.deepseek.com/v1">
              </label>
            </div>
          </div>
        </div>
        <div class="set-actions">
          <button class="btn primary small" id="ai-save">保存</button>
          <button class="btn ghost small" id="ai-test">测试</button>
          <span class="set-status" id="ai-status">${Z.AI.isReady() ? '可用 · ' + Z.esc(Z.AI.label()) : '未就绪'}</span>
        </div>
        <p class="set-hint" id="ai-hint">${ai.provider === 'agent'
          ? '内置智能体：无需下载与 Key，联网即用。'
          : ai.provider === 'local'
            ? '首次加载需下载模型（约 480MB），之后缓存在本机，可离线使用。'
            : ai.provider === 'online'
              ? '在线知识库：不下载模型、不需要 Key，直接检索公开百科。'
              : '浏览器直连需服务商允许跨域。'}</p>
      </section>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('volume')}</span><div><h3>语音朗读</h3><p>点词或整段朗读。</p></div></div>
        <div class="set-grid">
          <label>中文语音
            <select id="voice-zh">${zhVoices.length ? `<option value="">自动选择</option>${zhVoices.map((v) => `<option value="${Z.esc(v.voiceURI)}" ${zhVoice === v.voiceURI ? 'selected' : ''}>${Z.esc(v.name)}</option>`).join('')}` : '<option value="">未发现中文语音</option>'}</select>
          </label>
          <label>英文语音
            <select id="voice-en">${enVoices.length ? `<option value="">自动选择</option>${enVoices.map((v) => `<option value="${Z.esc(v.voiceURI)}" ${enVoice === v.voiceURI ? 'selected' : ''}>${Z.esc(v.name)}</option>`).join('')}` : '<option value="">未发现英文语音</option>'}</select>
          </label>
          <label class="span2">语速 <input type="range" id="tts-rate" min="0.6" max="1.4" step="0.05" value="${rate}"><span id="tts-rate-label">${rate}×</span></label>
        </div>
        <div class="set-actions">
          <button class="btn ghost small" id="tts-test-en">试听英文</button>
          <button class="btn ghost small" id="tts-test-zh">试听中文</button>
          <span class="set-status">${Z.TTS.available() ? '系统语音可用' : '当前浏览器不支持语音'}</span>
        </div>
      </section>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('translate')}</span><div><h3>翻译</h3><p>未配置 AI 时用免费翻译，结果本地缓存。</p></div></div>
        <div class="set-grid">
          <label>翻译方向
            <select id="tr-target">
              <option value="auto" ${target === 'auto' ? 'selected' : ''}>自动（外文→中文，中文→英文）</option>
              <option value="wenyan" ${target === 'wenyan' ? 'selected' : ''}>文言文 → 白话文</option>
              <option value="zh" ${target === 'zh' ? 'selected' : ''}>始终译为中文</option>
              <option value="en" ${target === 'en' ? 'selected' : ''}>始终译为英文</option>
            </select>
          </label>
        </div>
        <div class="set-actions"><span class="set-status">${ai.apiKey ? '优先使用 AI 翻译' : '使用免费翻译 + 本地缓存'}</span></div>
      </section>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('key')}</span><div><h3>账号与同步（可选）</h3><p>${sb.builtin ? '站点已内置云端连接，无需填写。' : '在此填写项目 URL 与 anon key；未配置时保持纯本地。'}</p></div></div>
        <div class="set-grid">
          ${sb.builtin ? `<div class="auth-note span2">已内置连接：${Z.esc(sb.url.replace(/^https?:\/\//, ''))} · 登录后自动同步</div>` : `
          <label>项目 URL<input class="input" id="sb-url" value="${Z.esc(sb.url || '')}" placeholder="https://xxx.supabase.co"></label>
          <label>项目密钥（anon key）<input class="input" id="sb-key" type="password" value="${Z.esc(sb.key || '')}" placeholder="eyJhbGciOi..."></label>`}
          <label>邮箱<input class="input" id="auth-email" placeholder="you@example.com"></label>
          <label>密码<input class="input" id="auth-pass" type="password" placeholder="至少 6 位"></label>
          <label>验证码<input class="input" id="auth-code" placeholder="邮箱收到的 6 位数字"></label>
        </div>
        <div class="set-actions">
          ${sb.builtin ? '' : `<button class="btn ghost small" id="sb-save">${Z.icon('key')}保存连接配置</button>`}
          <button class="btn ghost small" id="auth-signup">注册</button>
          <button class="btn primary small" id="auth-login">登录</button>
          <button class="btn ghost small" id="auth-send-code">发送验证码</button>
          <button class="btn ghost small" id="auth-verify-code">验证码登录</button>
          <button class="btn ghost small" id="auth-sync">立即同步</button>
          <button class="btn ghost small danger" id="auth-logout">退出</button>
          <span class="set-status" id="auth-status">${authSession ? '已登录：' + Z.esc(authSession.user?.email || '') : '未登录'}</span>
        </div>
      </section>

      <section class="set-card">
        <div class="set-title"><span class="set-ico">${Z.icon('key')}</span><div><h3>数据与隐私</h3><p>资料只存在本机，换设备请手动导出。</p></div></div>
        <div class="set-actions">
          <button class="btn ghost small" id="data-export">${Z.icon('download')}导出数据</button>
          <button class="btn ghost small" id="data-import-btn">${Z.icon('upload')}导入数据</button>
          <button class="btn ghost small danger" id="data-clear">清空全部数据</button>
          <input type="file" id="data-file" accept=".json" hidden>
          <span class="set-status" id="storage-status"></span>
        </div>
        <div class="set-actions">
          <label class="check-line"><input type="checkbox" id="demo-toggle" ${demoMode ? 'checked' : ''}> 演示模式：自动补齐示例资料，答辩时一键可用</label>
        </div>
      </section>

      <section class="set-card about">
        <div class="about-brand"><span class="brand-mark">知</span><div><strong>知忆 ZHIYI</strong><em>把资料变成记得住的知识</em></div></div>
        <p>纯静态、本地优先。没有账号，资料不上传。</p>
        <p class="muted small">界面版本 20261103 · 学习空间与皮肤在首页</p>
        <p class="muted small">快捷键：U 导入 · Space 翻卡 · 1–4 评分 · Esc 退出</p>
      </section>
    </div>`;

    Z.hydrateIcons(view);

    Z.$$('[data-theme-set]', view).forEach((b) => b.addEventListener('click', () => {
      setTheme(b.dataset.themeSet);
      Z.$$('[data-theme-set]', view).forEach((x) => x.classList.toggle('on', x === b));
    }));
    Z.$$('[data-palette]', view).forEach((b) => b.addEventListener('click', () => {
      setPalette(b.dataset.palette);
      Z.$$('[data-palette]', view).forEach((x) => x.classList.toggle('on', x === b));
    }));

    Z.$('#ai-provider').addEventListener('change', (e) => {
      const v = e.target.value;
      const isLocal = v === 'local';
      const isOnline = v === 'online';
      const isAgent = v === 'agent';
      Z.$('#local-panel').hidden = !isLocal;
      Z.$('#online-panel').hidden = !isOnline;
      Z.$('#agent-panel').hidden = !isAgent;
      Z.$('#api-fields').hidden = isLocal || isOnline || isAgent;
      const hint = Z.$('#ai-hint');
      if (hint) hint.textContent = isAgent
        ? '内置智能体：无需下载与 Key，联网即用。'
        : isLocal
          ? '首次加载需下载模型（约 480MB），之后缓存在本机，可离线使用。'
          : isOnline
            ? '在线知识库：不下载模型、不需要 Key，直接检索公开百科。'
            : '浏览器直连需服务商允许跨域。';
      const p = Z.AI.PRESETS[v];
      if (p && !isLocal && !isOnline && !isAgent) {
        Z.$('#ai-base').value = p.baseUrl;
        Z.$('#ai-model').value = p.model;
      }
      if (isLocal) paintLocal(Z.LocalAI.snapshot());
    });
    Z.$('#local-model').addEventListener('change', (e) => {
      Z.AI.save({ provider: 'local', model: e.target.value });
      Z.$('#ai-hint').textContent = e.target.value.includes('1.5B')
        ? '首次加载需下载约 1.2GB，建议在有独显或高性能核显的设备上使用。'
        : '首次加载需下载模型（约 480MB），之后缓存在本机，可离线使用。';
    });
    Z.$('#local-mirror-save').addEventListener('click', () => {
      const v = Z.$('#local-mirror').value.trim();
      Z.store.set('local.mirror', v || Z.LocalAI.MIRROR);
      Z.$('#local-mirror').value = Z.LocalAI.mirrorHost();
      Z.toast('模型源已更新，重新加载生效', 'ok');
    });
    Z.$('#local-load').addEventListener('click', async () => {
      const model = Z.$('#local-model').value;
      Z.AI.save({ provider: 'local', model });
      Z.LocalAI.setProgressHandler(paintLocal);
      paintLocal(Z.LocalAI.snapshot());
      const snap = await Z.LocalAI.load(model);
      paintLocal(snap);
      if (snap.ready) Z.toast('本地模型已就绪', 'ok');
      else if (snap.error) Z.toast(snap.status || '加载失败', 'error', 5000);
    });
    Z.$('#local-unload').addEventListener('click', async () => {
      await Z.LocalAI.unload();
      paintLocal(Z.LocalAI.snapshot());
      Z.toast('已卸载，模型文件仍缓存', 'ok');
    });
    Z.$('#ai-save').addEventListener('click', () => {
      const provider = Z.$('#ai-provider').value;
      const patch = { provider };
      if (provider === 'local') {
        patch.model = Z.$('#local-model')?.value || Z.AI.PRESETS.local.model;
      } else if (provider === 'online') {
        patch.model = Z.AI.PRESETS.online.model;
      } else if (provider === 'agent') {
        patch.model = Z.AI.PRESETS.agent.model;
      } else {
        patch.model = Z.$('#ai-model').value.trim();
        patch.baseUrl = Z.$('#ai-base').value.trim();
        patch.apiKey = Z.$('#ai-key').value.trim();
      }
      Z.AI.save(patch);
      Z.$('#ai-status').textContent = Z.AI.isReady()
        ? '已保存 · ' + Z.AI.label()
        : provider === 'local' ? '已保存（模型未加载）' : '已保存（尚未填写 Key）';
      Z.toast('AI 设置已保存', 'ok');
    });
    Z.$('#ai-test').addEventListener('click', async () => {
      Z.$('#ai-save').click();
      if (!Z.AI.isReady()) {
        Z.toast(Z.AI.isLocal() ? '先点“加载模型”' : '请先填写 API Key', 'error');
        return;
      }
      const st = Z.$('#ai-status');
      st.innerHTML = '<span class="spinner small"></span> 测试中…';
      try {
        const r = await Z.AI.test();
        st.textContent = '正常：' + r;
        Z.toast('AI 可用', 'ok');
      } catch (e) {
        st.textContent = '失败：' + e.message;
        Z.toast(e.message, 'error', 4200);
      }
    });

    Z.$('#voice-zh').addEventListener('change', (e) => { Z.TTS.setVoice('zh', e.target.value); });
    Z.$('#voice-en').addEventListener('change', (e) => { Z.TTS.setVoice('en', e.target.value); });
    Z.$('#tts-rate').addEventListener('input', (e) => {
      Z.TTS.setRate(Number(e.target.value));
      Z.$('#tts-rate-label').textContent = e.target.value + '×';
    });
    Z.$('#tts-test-en').addEventListener('click', () => Z.TTS.speak('Memory is the residue of thought.', { lang: 'en' }));
    Z.$('#tts-test-zh').addEventListener('click', () => Z.TTS.speak('记忆是思考留下的痕迹。', { lang: 'zh' }));
    Z.$('#tr-target').addEventListener('change', (e) => {
      Z.store.set('translate.target', e.target.value);
      Z.toast('翻译方向已更新', 'ok');
    });

    Z.$('#data-export').addEventListener('click', async () => {
      const all = await Z.DB.allDocs();
      const clean = all.map((d) => {
        const c = JSON.parse(JSON.stringify(d));
        delete c.cover;
        return c;
      });
      Z.download(`zhiyi-backup-${Z.fmtDate()}.json`, JSON.stringify({ version: 1, docs: clean }, null, 2), 'application/json');
      Z.toast('已导出数据（不含封面图片）', 'ok');
    });
    Z.$('#data-import-btn').addEventListener('click', () => Z.$('#data-file').click());
    Z.$('#demo-toggle')?.addEventListener('change', (e) => setDemoMode(e.target.checked));
    // 账号：站点内置连接优先，未内置时才读取本页表单
    const cfgFromForm = () => {
      const b = sbCfg();
      if (b.builtin) return { url: b.url, key: b.key };
      return { url: Z.$('#sb-url')?.value.trim() || '', key: Z.$('#sb-key')?.value.trim() || '' };
    };
    const readSb = () => {
      const cfg = cfgFromForm();
      if (!sbCfg().builtin) Z.store.set('supabase', cfg);
      return Z.Auth.create(cfg);
    };
    const authStatus = (t) => { const el = Z.$('#auth-status'); if (el) el.textContent = t; };
    const syncNow = async (auth, cfgBase) => {
      const session = auth.session();
      if (!session || !session.user) throw new Error('请先登录');
      const s = Z.Sync.create({ url: cfgBase.url, anonKey: cfgBase.key, token: session.accessToken });
      const remote = await s.pull(session.user.id);
      const merged = s.merge(await Z.DB.allDocs(), remote);
      for (const d of merged) await Z.DB.putDoc(d);
      await s.push(session.user.id, merged);
      refresh();
      return merged.length;
    };
    const authRun = async (fn) => {
      try { const cfgBase = cfgFromForm(); await fn(Z.Auth.create(cfgBase), cfgBase); Z.toast('操作成功', 'ok'); updateAuthEntry(); refresh(); }
      catch (e) { authStatus('失败：' + e.message); Z.toast(e.message, 'error', 4000); }
    };
    Z.$('#sb-save')?.addEventListener('click', () => {
      const b = sbCfg();
      if (b.builtin) { Z.toast('站点已内置连接，无需配置', 'ok'); return; }
      const cfg = cfgFromForm();
      if (!cfg.url || !cfg.key) { authStatus('URL 与 anon key 都需要填写'); Z.toast('两项都需要填写', 'error'); return; }
      if (!/^https?:\/\//i.test(cfg.url)) { authStatus('项目 URL 需以 https:// 开头'); return; }
      Z.store.set('supabase', cfg);
      authStatus('连接配置已保存，可在登录页使用');
      Z.toast('连接配置已保存', 'ok');
    });
    Z.$('#auth-signup')?.addEventListener('click', () => authRun(async (a) => { await a.signUp(Z.$('#auth-email').value.trim(), Z.$('#auth-pass').value); authStatus('注册成功，请查收确认邮件或直接登录'); }));
    Z.$('#auth-login')?.addEventListener('click', () => authRun(async (a, cfgBase) => { const s = await a.signIn(Z.$('#auth-email').value.trim(), Z.$('#auth-pass').value); authStatus('已登录：' + (s.user?.email || '')); await syncNow(a, cfgBase); authStatus('已登录并同步：' + (s.user?.email || '')); }));
    Z.$('#auth-send-code')?.addEventListener('click', () => authRun(async (a) => { await a.sendCode(Z.$('#auth-email').value.trim()); authStatus('验证码已发送，请查收邮箱'); }));
    Z.$('#auth-verify-code')?.addEventListener('click', () => authRun(async (a, cfgBase) => { const s = await a.verifyCode(Z.$('#auth-email').value.trim(), Z.$('#auth-code').value.trim()); authStatus('已登录：' + (s.user?.email || '')); await syncNow(a, cfgBase); authStatus('已登录并同步：' + (s.user?.email || '')); }));
    Z.$('#auth-sync')?.addEventListener('click', () => authRun(async (a, cfgBase) => { const n = await syncNow(a, cfgBase); authStatus('同步完成，共 ' + n + ' 份资料'); }));
    Z.$('#auth-logout')?.addEventListener('click', () => { authClient().signOut(); authStatus('已退出'); updateAuthEntry(); refresh(); });
    Z.$('#data-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        let n = 0;
        for (const d of data.docs || []) {
          d.id = d.id || Z.uid('doc');
          await Z.DB.putDoc(d);
          n++;
        }
        Z.toast(`已导入 ${n} 份资料`, 'ok');
        refresh();
      } catch (err) { Z.toast('导入失败：' + err.message, 'error'); }
    });
    Z.$('#data-clear').addEventListener('click', async () => {
      if (!(await Z.confirm('清空所有资料、卡片与批注？此操作不可恢复。', { danger: true, ok: '全部清空' }))) return;
      await Z.DB.clear();
      Z.toast('已清空', 'ok');
      location.hash = '#/home';
      refresh();
    });

    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => {
        const el = Z.$('#storage-status');
        if (el) el.textContent = `已用 ${Z.bytes(est.usage || 0)} / 可用约 ${Z.bytes(est.quota || 0)}`;
      });
    }
  }

  /* ================= 全局事件 ================= */
  function bindGlobal() {
    let focusTimer = null;
    document.addEventListener('click', (e) => {
      const mood = e.target.closest('[data-mood]');
      if (mood) {
        const labels = ['平静', '放松', '专注', '焦虑'];
        const d = new Date().toISOString().slice(0, 10);
        Z.store.set('mood.log', Object.assign(Z.store.get('mood.log', {}), { [d]: labels[+mood.dataset.mood] }));
        const note = Z.$('#mood-note');
        if (note) note.textContent = '今天：' + labels[+mood.dataset.mood];
        Z.toast('已记录今天的心情', 'ok');
        return;
      }
      const skin = e.target.closest('button[data-skin]');
      if (skin) {
        Z.store.set('skin', skin.dataset.skin);
        document.documentElement.dataset.skin = skin.dataset.skin;
        Z.toast('已切换皮肤', 'ok');
        return;
      }
      const focus = e.target.closest('[data-focus="start"], [data-focus="stop"]');
      if (focus) {
        const el = Z.$('#focus-time');
        if (focus.dataset.focus === 'stop') { clearInterval(focusTimer); focusTimer = null; if (el) el.textContent = '25:00'; return; }
        if (focusTimer) return;
        let left = 25 * 60;
        if (el) el.textContent = '25:00';
        focusTimer = setInterval(() => {
          left--;
          if (el) el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
          if (left <= 0) { clearInterval(focusTimer); focusTimer = null; Z.toast('专注完成，休息一下', 'ok', 5000); }
        }, 1000);
        Z.toast('开始 25 分钟专注', 'ok');
        return;
      }
      if (e.target.closest('[data-share]')) {
        const d = docs[0];
        if (!d) { Z.toast('先导入一份资料', 'error'); return; }
        const c = document.createElement('canvas');
        c.width = 900; c.height = 1200;
        const g = c.getContext('2d');
        const grd = g.createLinearGradient(0, 0, 900, 1200);
        grd.addColorStop(0, '#1a1f4a'); grd.addColorStop(1, '#5b4b8a');
        g.fillStyle = grd; g.fillRect(0, 0, 900, 1200);
        g.fillStyle = '#fff'; g.font = 'bold 52px serif';
        g.fillText((d.title || '知忆学习卡片').slice(0, 18), 60, 130);
        g.font = '26px sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)';
        (d.blocks || []).filter((b) => b.t === 'p').slice(0, 6).forEach((b, i) => {
          const line = b.text.slice(0, 30);
          g.fillText(line, 60, 220 + i * 120);
        });
        g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '22px sans-serif';
        g.fillText('知忆 ZHIYI · 把资料变成记得住的知识', 60, 1120);
        const a = document.createElement('a');
        a.href = c.toDataURL('image/png');
        a.download = 'zhiyi-card.png';
        a.click();
        Z.toast('已生成分享图片', 'ok');
      }
    });
    Z.$('#rail-import')?.addEventListener('click', openImport);
    Z.$('#theme-toggle')?.addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme === 'dark' ? 'paper' : 'dark';
      Z.store.set('theme', cur);
      applyTheme();
    });
    Z.$('#menu-btn')?.addEventListener('click', () => Z.$('#rail').classList.toggle('open'));
    Z.$('#app')?.addEventListener('click', (e) => {
      const link = e.target.closest('a[href^="#/"]');
      if (!link) return;
      if (link.getAttribute('href') === location.hash) route();
    });

    // AI 助手：侧栏与首页共用
    document.addEventListener('click', (e) => {
      const dl = e.target.closest('[data-download-ai]');
      if (!dl) return;
      e.preventDefault();
      enableAI();
    });

    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if (!typing && (e.key === 'u' || e.key === 'U')) {
        if (!Z.$('#modal-root .modal')) { e.preventDefault(); openImport(); }
      }
      if (!typing && (e.key === 'a' || e.key === 'A')) {
        if (!Z.$('#modal-root .modal')) { e.preventDefault(); enableAI(); }
      }
      if (e.key === 'Escape') document.body.classList.remove('focus-mode');
    });

    document.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepth++;
      Z.$('#drop-veil').hidden = false;
    });
    document.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) Z.$('#drop-veil').hidden = true;
    });
    document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', async (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      dragDepth = 0;
      Z.$('#drop-veil').hidden = true;
      await importFiles(e.dataTransfer.files);
    });

    window.addEventListener('hashchange', route);
    const goAuth = () => { location.hash = '#/auth'; };
    Z.$('#rail-auth')?.addEventListener('click', goAuth);
    Z.$('#top-auth')?.addEventListener('click', goAuth);
  }

  /* ================= 开场欢迎页（纯本地 Canvas，离线可动） ================= */
  function initWelcome() {
    const q = new URLSearchParams(location.search);
    const force = q.get('welcome') === '1';
    const demo = q.get('demo') === '1' || Z.store.get('demoMode', false);
    if (!force && !demo && Z.store.get('welcome.seen', false)) return;

    const wrap = document.createElement('div');
    wrap.className = 'welcome';
    wrap.id = 'welcome';
    wrap.innerHTML = `<canvas id="welcome-canvas" aria-hidden="true"></canvas>
      <div class="welcome-inner">
        <span class="welcome-kicker">ZHIYI · RECALL STUDIO</span>
        <h1>把资料，<em>变成记得住的知识</em>。</h1>
        <p>导入 → 理解 → 练习 → 复习，全部留在本机。</p>
        <button class="welcome-enter" id="welcome-enter">进入文库 <span>→</span></button>
        <div class="welcome-foot">按 Esc 或点击空白处跳过</div>
      </div>
      <i class="welcome-bar"><b></b></i>`;
    document.body.appendChild(wrap);
    document.body.classList.add('welcome-open');

    const cv = Z.$('#welcome-canvas', wrap);
    const ctx = cv.getContext('2d');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, raf = 0, start = performance.now(), closed = false;
    let px = 0, py = 0;
    const parts = Array.from({ length: 64 }, () => ({
      x: Math.random(), y: Math.random(), r: .4 + Math.random() * 1.5,
      s: .00004 + Math.random() * .0001, a: .08 + Math.random() * .3
    }));

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = wrap.clientWidth; H = wrap.clientHeight;
      cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ease = (x) => 1 - Math.pow(1 - x, 3);

    function draw(now) {
      const t = now - start;
      const open = reduce ? 1 : ease(Math.min(1, Math.max(0, (t - 180) / 1250)));
      const small = W < 720;
      const cx = (small ? W * 0.5 : W * 0.66) + px;
      const cy = (small ? H * 0.34 : H * 0.5) + py;
      const R = Math.min(W, H) * (small ? 0.3 : 0.235);

      ctx.clearRect(0, 0, W, H);

      // 底层网格（缓慢漂移）
      ctx.save();
      ctx.globalAlpha = .14;
      ctx.strokeStyle = '#7fe0c3';
      ctx.lineWidth = .6;
      const gap = 64;
      const drift = reduce ? 0 : (t * 0.006) % gap;
      for (let x = -drift; x < W; x += gap) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = -drift; y < H; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.restore();

      // 漂浮微粒
      parts.forEach((p) => {
        const y = ((p.y - (reduce ? 0 : t * p.s)) % 1 + 1) % 1;
        ctx.globalAlpha = p.a;
        ctx.fillStyle = '#c8ffe9';
        ctx.beginPath();
        ctx.arc(p.x * W, y * H, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // 光圈叶片
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(reduce ? 0 : t * 0.00006);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ctx.strokeStyle = 'rgba(127,224,195,.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * R * 1.18, Math.sin(a) * R * 1.18);
        ctx.lineTo(Math.cos(a) * R * 1.42, Math.sin(a) * R * 1.42);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(127,224,195,.2)';
      ctx.beginPath(); ctx.arc(0, 0, R * 1.12, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // 眼形：上下眼睑之间的光
      const lidW = R * 1.5;
      const upY = -R * (0.10 + open * 0.62);
      const loY = R * (0.10 + open * 0.52);
      const eyePath = () => {
        ctx.beginPath();
        ctx.moveTo(cx - lidW, cy);
        ctx.quadraticCurveTo(cx, cy + upY, cx + lidW, cy);
        ctx.quadraticCurveTo(cx, cy + loY, cx - lidW, cy);
        ctx.closePath();
      };
      eyePath();
      const g = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
      g.addColorStop(0, 'rgba(127,224,195,.20)');
      g.addColorStop(.5, 'rgba(200,255,233,.09)');
      g.addColorStop(1, 'rgba(23,107,91,.15)');
      ctx.fillStyle = g;
      ctx.fill();

      // 眼内细节
      ctx.save();
      ctx.clip();
      for (let i = 1; i <= 5; i++) {
        const rr = R * (0.14 + i * 0.055);
        const rot = reduce ? 0 : t * 0.00015 * (i % 2 ? 1 : -1);
        ctx.strokeStyle = `rgba(127,224,195,${0.34 - i * 0.045})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, rot, rot + Math.PI * 1.55);
        ctx.stroke();
      }
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2 + (reduce ? 0 : t * 0.00008);
        const r1 = R * 0.6, r2 = R * (i % 4 === 0 ? 0.68 : 0.64);
        ctx.strokeStyle = 'rgba(200,255,233,.2)';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }
      if (!reduce) {
        const sy = cy - R + ((t * 0.05) % (R * 2));
        const sg = ctx.createLinearGradient(cx - lidW, sy, cx + lidW, sy);
        sg.addColorStop(0, 'rgba(127,224,195,0)');
        sg.addColorStop(.5, 'rgba(200,255,233,.32)');
        sg.addColorStop(1, 'rgba(127,224,195,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(cx - lidW, sy, lidW * 2, 1.4);
      }
      const pulse = reduce ? 1 : 1 + Math.sin(t * 0.002) * 0.05;
      ctx.shadowColor = 'rgba(200,255,233,.85)';
      ctx.shadowBlur = 34;
      ctx.fillStyle = 'rgba(224,255,244,.94)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, R * 0.052 * pulse, Math.max(2, R * 0.3 * open) * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();

      // 眼睑描边
      ctx.strokeStyle = 'rgba(127,224,195,.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - lidW, cy);
      ctx.quadraticCurveTo(cx, cy + upY, cx + lidW, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - lidW, cy);
      ctx.quadraticCurveTo(cx, cy + loY, cx + lidW, cy);
      ctx.stroke();

      // 四角 HUD
      ctx.strokeStyle = 'rgba(127,224,195,.22)';
      ctx.lineWidth = 1;
      const m = 26, L = 16;
      [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * L);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * L, y);
        ctx.stroke();
      });

      if (!reduce && !closed) raf = requestAnimationFrame(draw);
    }

    function close() {
      if (closed) return;
      closed = true;
      Z.store.set('welcome.seen', true);
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      wrap.classList.add('out');
      document.body.classList.remove('welcome-open');
      setTimeout(() => wrap.remove(), 520);
    }

    wrap.addEventListener('click', (e) => { if (!e.target.closest('.welcome-enter')) close(); });
    Z.$('#welcome-enter', wrap).addEventListener('click', close);
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); close(); }
    };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousemove', (e) => {
      px = (e.clientX / W - .5) * 16;
      py = (e.clientY / H - .5) * 12;
    });
    window.addEventListener('resize', resize);
    resize();
    raf = requestAnimationFrame(draw);
    if (reduce) draw(performance.now());
    setTimeout(close, 3800);
  }

  async function init() {
    applyTheme();
    document.documentElement.dataset.skin = Z.store.get('skin', 'nebula');
    // 默认进入文库，避免残留 #/auth 让用户以为网站只有登录页
    if (!location.hash || location.hash === '#/' || location.hash === '#') {
      history.replaceState(null, '', '#/home');
    }
    // ?demo=1 一键进入答辩演示模式；?demo=0 退出
    const q = new URLSearchParams(location.search);
    if (q.get('demo') === '1') Z.store.set('demoMode', true);
    if (q.get('demo') === '0') Z.store.set('demoMode', false);
    // 旧用户默认切到免下载的内置智能体；仍可在设置里改回
    if (!Z.store.get('aiMigrated', false)) {
      const cur = Z.store.get('ai', {});
      if (!cur.provider || cur.provider === 'local' || cur.provider === 'online') {
        Z.AI.save({ provider: 'agent', model: Z.AI.PRESETS.agent.model });
      }
      Z.store.set('aiMigrated', true);
    }
    Z.hydrateIcons(document);
    bindGlobal();
    initWelcome();
    Z.LocalAI.subscribe(updateAiUI);
    updateAiUI();
    updateAuthEntry();
    await Z.Demo.seed();
    if (Z.store.get('demoMode', false)) {
      document.body.classList.add('demo-mode');
      const bar = Z.$('#demo-bar');
      if (bar) bar.hidden = false;
      await Z.Demo.seed(true);
    }
    Z.$('#demo-exit')?.addEventListener('click', () => setDemoMode(false));
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    await route();
  }

  Z.App = { init, refresh, route, openImport, enableAI, get docs() { return docs; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.ZY);
