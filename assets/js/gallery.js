/* 知忆 · 知识馆：名言轮播 + 精选知识卡（搜索 / 主题筛选 / 详情） */
(function (Z) {
  const QUOTES = [
    { t: '学而不思则罔，思而不学则殆。', a: '孔子《论语》' },
    { t: '知是行之始，行是知之成。', a: '王阳明《传习录》' },
    { t: '不积跬步，无以至千里；不积小流，无以成江海。', a: '荀子《劝学》' },
    { t: '纸上得来终觉浅，绝知此事要躬行。', a: '陆游《冬夜读书示子聿》' },
    { t: '读书百遍，其义自见。', a: '《三国志》注' },
    { t: '想象力比知识更重要。', a: '爱因斯坦' },
    { t: '我唯一知道的，就是我一无所知。', a: '苏格拉底（转述）' }
  ];
  const THEMES = ['全部', '人文', '科学', '语言', '思维', '生活'];

  const cards = () => (Array.isArray(window.ZY_KCARDS) ? window.ZY_KCARDS : []);
  let timer = 0;

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function mount(container) {
    const all = cards();
    let theme = '全部';
    let keyword = '';
    let qi = 0;

    container.innerHTML = `<div class="gallery">
      <section class="quote-card">
        <div class="quote-top"><span class="eyebrow">GALLERY · 知识馆</span><span class="quote-count">${all.length} 张知识卡</span></div>
        <blockquote id="quote-text"></blockquote>
        <cite id="quote-by"></cite>
        <div class="quote-nav">
          <button class="ghost-icon tiny" data-q="prev" aria-label="上一条">${Z.icon('back')}</button>
          <span class="quote-dots" id="quote-dots"></span>
          <button class="ghost-icon tiny" data-q="next" aria-label="下一条">${Z.icon('forward')}</button>
        </div>
      </section>

      <section class="gal-tools">
        <div class="search-box"><span data-ico="search"></span><input id="gal-search" placeholder="搜索知识卡：人物、概念、出处…" autocomplete="off"></div>
        <div class="gal-chips" id="gal-chips">
          ${THEMES.map((t) => `<button data-theme="${t}" class="${t === '全部' ? 'on' : ''}">${t}</button>`).join('')}
        </div>
      </section>

      <div class="gal-grid" id="gal-grid"></div>
      <p class="gal-empty" id="gal-empty" hidden>没有匹配的知识卡，换个关键词试试。</p>

      <section class="gal-cta">
        <div><strong>今天的题答了吗？</strong><span>每日一问，30 秒一张知识卡。</span></div>
        <a class="btn primary small" href="#/home">去答今日一问</a>
      </section>
    </div>`;

    Z.hydrateIcons(container);

    const grid = Z.$('#gal-grid', container);
    const empty = Z.$('#gal-empty', container);

    const paintQuotes = () => {
      const q = QUOTES[qi];
      Z.$('#quote-text', container).textContent = '「' + q.t + '」';
      Z.$('#quote-by', container).textContent = '—— ' + q.a;
      Z.$('#quote-dots', container).innerHTML = QUOTES.map((_, i) => `<i class="${i === qi ? 'on' : ''}"></i>`).join('');
    };
    const step = (dir) => { qi = (qi + dir + QUOTES.length) % QUOTES.length; paintQuotes(); };
    paintQuotes();
    timer = setInterval(() => step(1), 6500);

    Z.$$('[data-q]', container).forEach((b) => b.addEventListener('click', () => step(b.dataset.q === 'next' ? 1 : -1)));

    const paintCards = () => {
      const kw = keyword.trim().toLowerCase();
      const list = all.filter((c) => {
        if (theme !== '全部' && c.theme !== theme) return false;
        if (!kw) return true;
        return (c.q + c.tag + c.why + c.src).toLowerCase().includes(kw);
      });
      grid.innerHTML = list.map((c) => `<button class="gal-card" data-k="${c.id}">
        <span class="gal-tag t-${c.theme}">${Z.esc(c.tag)}</span>
        <h3>${Z.esc(c.q)}</h3>
        <p>${Z.esc(Z.truncate(c.why, 46))}</p>
        <span class="gal-src">${Z.icon('book')} ${Z.esc(c.src)}</span>
      </button>`).join('');
      empty.hidden = list.length > 0;
      Z.$$('.gal-card', grid).forEach((b) => b.addEventListener('click', () => openDetail(b.dataset.k)));
    };

    Z.$$('[data-theme]', container).forEach((b) => b.addEventListener('click', () => {
      theme = b.dataset.theme;
      Z.$$('[data-theme]', container).forEach((x) => x.classList.toggle('on', x === b));
      paintCards();
    }));
    Z.$('#gal-search', container).addEventListener('input', Z.debounce((e) => {
      keyword = e.target.value;
      paintCards();
    }, 180));

    function openDetail(id) {
      const c = all.find((x) => x.id === id);
      if (!c) return;
      const el = document.createElement('div');
      el.className = 'peek';
      el.innerHTML = `<div class="peek-card" role="dialog" aria-modal="true" aria-label="${Z.esc(c.q)}">
        <button class="ghost-icon peek-x" aria-label="关闭">${Z.icon('close')}</button>
        <span class="gal-tag t-${c.theme}">${Z.esc(c.tag)} · ${Z.esc(c.theme)}</span>
        <h3 class="gal-detail-q">${Z.esc(c.q)}</h3>
        <p class="gal-detail-a">答案：<strong>${Z.esc(c.opts[c.a])}</strong></p>
        <p class="gal-detail-why">${Z.esc(c.why)}</p>
        <div class="daily-source"><span>${Z.icon('book')} ${Z.esc(c.src)}</span></div>
        <div class="peek-actions">
          <a class="btn primary" href="#/home">去答今日一问</a>
          <button class="btn ghost" data-copy>复制要点</button>
        </div>
        <p class="peek-foot">按 Esc 或点击蒙版关闭</p>
      </div>`;
      document.body.appendChild(el);
      document.body.classList.add('peek-open');
      const close = () => {
        document.body.classList.remove('peek-open');
        document.removeEventListener('keydown', onKey);
        el.classList.add('out');
        setTimeout(() => el.remove(), 240);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
      Z.$('.peek-x', el).addEventListener('click', close);
      Z.$('[data-copy]', el).addEventListener('click', async () => {
        const ok = await copyText(`${c.q}\n答案：${c.opts[c.a]}\n${c.why}\n—— ${c.src}`);
        Z.toast(ok ? '知识卡已复制' : '复制失败，可手动选择文字', ok ? 'ok' : 'error');
      });
      el.addEventListener('click', (e) => { if (e.target === el) close(); });
      document.addEventListener('keydown', onKey);
    }

    paintCards();

    return () => { clearInterval(timer); timer = 0; };
  }

  Z.Gallery = { mount, quotes: QUOTES };
})(window.ZY);
