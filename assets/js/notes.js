/* 知忆 · 我的思考：日记本式的个人笔记空间（纯本机，可关联资料、存草稿、公开分享） */
(function (Z) {
  const KEY = 'notes.list';
  const CATS = ['读书笔记', '疑问', '联想', '随想'];
  const VIS_LABEL = { private: '仅自己', public: '公开' };
  const STATUS_LABEL = { draft: '草稿', done: '已保存' };

  function load() {
    const list = Z.store.get(KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function save(list) { Z.store.set(KEY, list); }

  function seedOnce() {
    if (Z.store.get('notes.seeded', false)) return;
    const list = load();
    if (!list.length) {
      const now = Date.now();
      list.push({
        id: Z.uid('nt'),
        title: '读《劝学》：为什么“积累”比“聪明”更可靠',
        body: '荀子说「不积跬步，无以至千里；不积小流，无以成江海」，讲的其实不是努力，而是复利：\n\n'
          + '一、单次学习的收益很小，但会叠加在旧知识上；\n'
          + '二、遗忘是默认设置，所以复习的间隔要逐渐拉长；\n'
          + '三、真正记住的，往往是那些被自己重新表述过的内容。\n\n'
          + '这条思考可以删掉，换成你自己的第一条笔记。',
        cat: '读书笔记',
        vis: 'private',
        status: 'done',
        docId: '',
        createdAt: now,
        updatedAt: now
      });
      save(list);
    }
    Z.store.set('notes.seeded', true);
  }

  function words(s) { return String(s || '').replace(/\s+/g, '').length; }
  function dayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function stats(list) {
    const today = new Date();
    const set = new Set();
    let wordCount = 0;
    let week = 0;
    list.forEach((n) => {
      wordCount += words(n.body);
      [n.createdAt, n.updatedAt].forEach((ts) => { if (ts) set.add(dayKey(ts)); });
      if ((n.createdAt || 0) >= Date.now() - 6 * 86400000) week++;
    });
    // 写作连续天数
    let streak = 0;
    const probe = new Date(today);
    if (!set.has(dayKey(probe))) probe.setDate(probe.getDate() - 1);
    while (set.has(dayKey(probe))) { streak++; probe.setDate(probe.getDate() - 1); }
    return {
      total: list.length,
      words: wordCount,
      days: set.size,
      week,
      drafts: list.filter((n) => n.status === 'draft').length,
      publics: list.filter((n) => n.vis === 'public').length,
      streak,
      longest: list.reduce((m, n) => Math.max(m, words(n.body)), 0),
      linked: list.filter((n) => n.docId).length
    };
  }

  const ACHIEVEMENTS = [
    { id: 'first', name: '第一笔', desc: '写下第一条思考', cond: (s) => s.total >= 1 },
    { id: 'five', name: '小有积累', desc: '累计 5 条思考', cond: (s) => s.total >= 5 },
    { id: 'long', name: '千字成篇', desc: '单条超过 500 字', cond: (s) => s.longest >= 500 },
    { id: 'streak', name: '笔下生风', desc: '连续 3 天写作', cond: (s) => s.streak >= 3 },
    { id: 'link', name: '与资料连结', desc: '一条思考关联了资料', cond: (s) => s.linked >= 1 },
    { id: 'share', name: '大方分享', desc: '公开一条思考', cond: (s) => s.publics >= 1 }
  ];

  function mount(container, docs) {
    seedOnce();
    const allDocs = (docs || []).filter((d) => d && d.id);
    let cat = '全部';
    let keyword = '';
    let editing = null; // null | 'new' | noteId
    let draft = null;

    const beginNew = () => {
      editing = 'new';
      draft = { title: '', body: '', cat: cat === '全部' ? '读书笔记' : cat, vis: 'private', status: 'draft', docId: '' };
      paint();
    };
    const beginEdit = (id) => {
      const n = load().find((x) => x.id === id);
      if (!n) return;
      editing = id;
      draft = { title: n.title || '', body: n.body || '', cat: n.cat || '随想', vis: n.vis || 'private', status: n.status || 'done', docId: n.docId || '' };
      paint();
    };

    const persist = (status) => {
      if (!draft) return false;
      const title = draft.title.trim() || Z.truncate(draft.body.trim().split('\n')[0], 20);
      if (!title && !draft.body.trim()) { Z.toast('先写点什么再保存吧', 'info'); return false; }
      const now = Date.now();
      const list = load();
      const body = { ...draft, title, status, updatedAt: now };
      if (editing === 'new') {
        list.unshift({ id: Z.uid('nt'), createdAt: now, ...body });
      } else {
        const i = list.findIndex((x) => x.id === editing);
        if (i >= 0) list[i] = { ...list[i], ...body };
        else list.unshift({ id: Z.uid('nt'), createdAt: now, ...body });
      }
      save(list);
      editing = null;
      draft = null;
      paint();
      Z.toast(status === 'draft' ? '已存为草稿' : '思考已保存', 'ok');
      return true;
    };

    const docTitle = (id) => {
      const d = allDocs.find((x) => x.id === id);
      return d ? (d.title || '未命名资料') : '';
    };

    function paint() {
      const list = load();
      const s = stats(list);
      const counts = { 全部: list.length };
      CATS.forEach((c) => { counts[c] = list.filter((n) => (n.cat || '随想') === c).length; });

      container.innerHTML = `<div class="notes">
        <header class="notes-head">
          <span class="eyebrow">THINKING · 我的思考</span>
          <h1>读到的，写下来<em>才算数</em>。</h1>
          <p class="notes-lead">这里是你的私人笔记本：读书笔记、疑问、联想都能放进来。可以关联资料、先存草稿，写完再决定是否公开分享。</p>
        </header>

        <div class="notes-grid">
          <aside class="notes-cats">
            <h2>思考分类</h2>
            ${['全部', ...CATS].map((c) => `<button class="note-cat-btn ${c === cat ? 'on' : ''}" data-cat="${c}">
              <span>${c}</span><em>${counts[c] || 0}</em></button>`).join('')}
            <button class="btn primary small notes-new" data-new><span data-ico="plus"></span>新建思考</button>
          </aside>

          <section class="notes-main" id="notes-main"></section>

          <aside class="notes-side">
            <section class="ns-card">
              <h2>思考统计</h2>
              <dl class="ns-stats">
                <div><dt>思考</dt><dd>${s.total}</dd></div>
                <div><dt>总字数</dt><dd>${s.words}</dd></div>
                <div><dt>写作天数</dt><dd>${s.days}</dd></div>
                <div><dt>近 7 天</dt><dd>${s.week}</dd></div>
                <div><dt>草稿</dt><dd>${s.drafts}</dd></div>
                <div><dt>公开</dt><dd>${s.publics}</dd></div>
              </dl>
              <p class="ns-hint">${s.streak ? `已连续写作 ${s.streak} 天` : '今天写下第一条，就开始计数'}</p>
            </section>
            <section class="ns-card">
              <h2>成就</h2>
              <ul class="ns-ach">
                ${ACHIEVEMENTS.map((a) => {
                  const on = a.cond(s);
                  return `<li class="${on ? 'on' : ''}"><span class="ns-badge">${on ? '★' : '☆'}</span><div><strong>${a.name}</strong><em>${a.desc}</em></div></li>`;
                }).join('')}
              </ul>
            </section>
          </aside>
        </div>
      </div>`;

      paintMain(list);
      Z.hydrateIcons(container);
      Z.$$('[data-cat]', container).forEach((b) => b.addEventListener('click', () => {
        if (editing && draft && (draft.title.trim() || draft.body.trim())) {
          Z.confirm('正在编辑的内容还没保存，切换分类会丢弃它。继续吗？', { title: '放弃未保存的内容？', ok: '丢弃并切换', danger: true }).then((ok) => {
            if (!ok) return;
            editing = null; draft = null; cat = b.dataset.cat; paint();
          });
          return;
        }
        cat = b.dataset.cat;
        paint();
      }));
      Z.$('[data-new]', container).addEventListener('click', beginNew);
    }

    function paintMain(list) {
      const main = Z.$('#notes-main', container);
      if (editing != null) {
        paintEditor(main);
        return;
      }
      const kw = keyword.trim().toLowerCase();
      const shown = list
        .filter((n) => (cat === '全部' || (n.cat || '随想') === cat))
        .filter((n) => !kw || ((n.title || '') + ' ' + (n.body || '') + ' ' + (n.cat || '')).toLowerCase().includes(kw))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

      main.innerHTML = `<div class="notes-toolbar">
          <div class="search-box"><span data-ico="search"></span><input id="nt-q" placeholder="搜索标题或正文…" value="${Z.esc(keyword)}" autocomplete="off"></div>
          <span class="notes-count">${shown.length} 条</span>
        </div>
        ${shown.length ? `<div class="note-list">${shown.map((n) => {
          const d = n.docId ? docTitle(n.docId) : '';
          return `<button class="note-card" data-note="${n.id}">
            <span class="note-card-top">
              <span class="note-cat">${Z.esc(n.cat || '随想')}</span>
              <span class="note-status ${n.status === 'draft' ? 'draft' : ''}">${STATUS_LABEL[n.status] || '已保存'}</span>
              <span class="note-vis-tag ${n.vis === 'public' ? 'pub' : ''}">${VIS_LABEL[n.vis] || '仅自己'}</span>
            </span>
            <h3>${Z.esc(n.title || '未命名思考')}</h3>
            <p>${Z.esc(Z.truncate(n.body, 72))}</p>
            <span class="note-date">${Z.fmtDate(n.updatedAt || n.createdAt)} · ${words(n.body)} 字${d ? ' · 关联《' + Z.esc(d) + '》' : ''}</span>
          </button>`;
        }).join('')}</div>` : `<div class="notes-empty">
          <span class="notes-empty-ico">${Z.icon('note')}</span>
          <strong>${kw ? '没有匹配的思考' : '还没有思考'}</strong>
          <p>${kw ? '换个关键词，或者点右上角「新建思考」。' : '读完一段资料，把想到的那一句话写下来，就已经开始了。'}</p>
          ${kw ? '' : '<button class="btn primary small" data-new-empty><span data-ico="pen"></span>写第一条思考</button>'}
        </div>`}`;

      Z.hydrateIcons(main);
      Z.$('#nt-q', main)?.addEventListener('input', Z.debounce((e) => {
        keyword = e.target.value;
        paintMain(list);
        const inp = Z.$('#nt-q', container);
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 200));
      Z.$$('[data-note]', main).forEach((b) => b.addEventListener('click', () => beginEdit(b.dataset.note)));
      Z.$('[data-new-empty]', main)?.addEventListener('click', beginNew);
    }

    function paintEditor(main) {
      const isNew = editing === 'new';
      const docOptions = allDocs.map((d) => `<option value="${d.id}" ${d.id === draft.docId ? 'selected' : ''}>${Z.esc(d.title || '未命名资料')}</option>`).join('');
      main.innerHTML = `<div class="note-editor">
        <div class="note-editor-head">
          <span class="eyebrow">${isNew ? 'NEW · 新的思考' : (draft.status === 'draft' ? 'DRAFT · 草稿' : 'EDITING · 正在编辑')}</span>
          <span class="note-auto" id="nt-count">${words(draft.body)} 字</span>
        </div>
        <input class="note-title input" id="nt-title" placeholder="给这段思考起个标题…" value="${Z.esc(draft.title)}" maxlength="80">
        <div class="note-meta">
          <label class="note-field"><span>分类</span>
            <select class="input" id="nt-cat">${CATS.map((c) => `<option ${c === draft.cat ? 'selected' : ''}>${c}</option>`).join('')}</select>
          </label>
          <label class="note-field"><span>关联资料</span>
            <select class="input" id="nt-doc"><option value="">不关联</option>${docOptions}</select>
          </label>
          <div class="note-field"><span>可见范围</span>
            <div class="note-vis" role="group" aria-label="可见范围">
              <button data-vis="private" class="${draft.vis === 'private' ? 'on' : ''}">仅自己</button>
              <button data-vis="public" class="${draft.vis === 'public' ? 'on' : ''}">公开分享</button>
            </div>
          </div>
        </div>
        <textarea class="note-body input" id="nt-body" placeholder="今天读到了什么？哪一句让你停下来？&#10;可以直接写，也可以点下方「插入原文摘录」。">${Z.esc(draft.body)}</textarea>
        <div class="note-foot">
          <div class="note-extra">
            ${draft.docId ? `<button class="btn ghost small" data-excerpt><span data-ico="book"></span>插入原文摘录</button>` : ''}
            ${!isNew && draft.status === 'done' ? `<button class="btn ghost small" data-export><span data-ico="download"></span>导出分享卡</button>` : ''}
            <span class="note-hint">Ctrl / ⌘ + S 快速保存</span>
          </div>
          <div class="note-actions">
            <button class="btn ghost small" data-cancel>返回</button>
            ${!isNew ? '<button class="btn ghost small" data-del>删除</button>' : ''}
            <button class="btn ghost small" data-save="draft">保存草稿</button>
            <button class="btn primary small" data-save="done">保存</button>
          </div>
        </div>
        <p class="note-tip">${draft.vis === 'public'
          ? '设为公开：导出分享卡时标题与正文会出现在卡片里，方便发给同学；内容仍只保存在这台设备。'
          : '设为仅自己：只保存在本机浏览器，不会上传；清除浏览器数据会一并清空。'}</p>
      </div>`;

      Z.hydrateIcons(main);
      const titleEl = Z.$('#nt-title', main);
      const bodyEl = Z.$('#nt-body', main);
      const countEl = Z.$('#nt-count', main);
      const sync = () => {
        draft.title = titleEl.value;
        draft.body = bodyEl.value;
        countEl.textContent = words(draft.body) + ' 字';
      };
      titleEl.addEventListener('input', sync);
      bodyEl.addEventListener('input', sync);
      Z.$('#nt-cat', main).addEventListener('change', (e) => { draft.cat = e.target.value; });
      Z.$('#nt-doc', main).addEventListener('change', (e) => {
        draft.docId = e.target.value;
        paintEditor(main);
      });
      Z.$$('[data-vis]', main).forEach((b) => b.addEventListener('click', () => {
        draft.vis = b.dataset.vis;
        paintEditor(main);
        Z.$('#nt-body', container)?.focus();
      }));
      Z.$$('[data-save]', main).forEach((b) => b.addEventListener('click', () => persist(b.dataset.save)));
      Z.$('[data-cancel]', main).addEventListener('click', () => {
        if (draft.title.trim() || draft.body.trim()) {
          Z.confirm('返回会丢弃这次没保存的修改。', { title: '放弃修改？', ok: '丢弃并返回', danger: true }).then((ok) => {
            if (!ok) return;
            editing = null; draft = null; paint();
          });
          return;
        }
        editing = null; draft = null; paint();
      });
      Z.$('[data-del]', main)?.addEventListener('click', async () => {
        const ok = await Z.confirm('删除后无法恢复。', { title: '删除这条思考？', ok: '删除', danger: true });
        if (!ok) return;
        save(load().filter((n) => n.id !== editing));
        editing = null; draft = null; paint();
        Z.toast('已删除', 'ok');
      });
      Z.$('[data-excerpt]', main)?.addEventListener('click', () => {
        const doc = allDocs.find((d) => d.id === draft.docId);
        if (!doc) return;
        const text = (doc.blocks || []).map((b) => b.text || '').join(' ').replace(/\s+/g, ' ').trim();
        if (!text) { Z.toast('这份资料没有可摘录的正文', 'info'); return; }
        const quote = `\n> ${Z.truncate(text, 110)}（摘自《${doc.title || '未命名资料'}》）\n`;
        bodyEl.value = bodyEl.value + quote;
        sync();
        bodyEl.focus();
        bodyEl.setSelectionRange(bodyEl.value.length, bodyEl.value.length);
        Z.toast('已插入原文摘录', 'ok');
      });
      Z.$('[data-export]', main)?.addEventListener('click', () => exportShare(draft));

      bodyEl.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist(draft.status || 'done'); }
      });
      titleEl.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); persist(draft.status || 'done'); }
      });
      if (isNew || draft.status === 'draft') setTimeout(() => titleEl.focus(), 30);
    }

    function exportShare(n) {
      const d = n.docId ? docTitle(n.docId) : '';
      const lines = [
        `# ${n.title || '未命名思考'}`,
        '',
        `> 知忆 · 我的思考 · ${Z.fmtDate(n.updatedAt || Date.now())}${n.cat ? ' · ' + n.cat : ''}`,
        '',
        n.body || '',
        '',
        d ? `关联资料：《${d}》` : '',
        '',
        '—— 由知忆（ZHIYI · Recall Studio）导出'
      ].filter((x) => x !== '');
      Z.download(`zhiyi-thought-${dayKey(Date.now())}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
      Z.toast('分享卡已导出（Markdown）', 'ok');
    }

    paint();
    return () => {};
  }

  Z.Notes = { mount, stats, load };
})(window.ZY);
