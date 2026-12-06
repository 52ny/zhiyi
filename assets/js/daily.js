/* 知忆 · 每日一问：一天一题，答完给一张知识卡（离线、纯本地） */
(function (Z) {
  const KEY_LOG = 'daily.log';       // { dates: [], total: 0 }
  const KEY_ANSWER = 'daily.answer'; // { 'YYYY-MM-DD': { pick, ok } }

  const BANK = Array.isArray(window.ZY_KCARDS) ? window.ZY_KCARDS : [];

  function todayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function dayIndex() {
    const d = new Date();
    const start = new Date(d.getFullYear(), 0, 1);
    return Math.floor((d - start) / 86400000);
  }

  function pickQuestion() {
    const key = todayKey();
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    return BANK[Math.abs(h) % BANK.length];
  }

  // 用日期做种子打乱选项，保证同一天所有人看到同一顺序
  function shuffled(q) {
    const seedBase = todayKey() + q.q;
    let s = 0;
    for (let i = 0; i < seedBase.length; i++) s = (s * 131 + seedBase.charCodeAt(i)) >>> 0;
    const idx = q.opts.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      const t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    return { opts: idx.map((i) => q.opts[i]), a: idx.indexOf(q.a) };
  }

  function log() { return Z.store.get(KEY_LOG, { dates: [], total: 0 }) || { dates: [], total: 0 }; }
  function answered() { return (Z.store.get(KEY_ANSWER, {}) || {})[todayKey()] || null; }

  function streak() {
    const set = new Set(log().dates || []);
    let n = 0;
    const d = new Date();
    if (!set.has(todayKey(d))) d.setDate(d.getDate() - 1);
    while (set.has(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  function saveAnswer(pick, ok) {
    const key = todayKey();
    const logData = log();
    if (!logData.dates.includes(key)) logData.dates.push(key);
    logData.dates = logData.dates.slice(-180);
    logData.total = (logData.total || 0) + 1;
    Z.store.set(KEY_LOG, logData);
    const all = Z.store.get(KEY_ANSWER, {}) || {};
    all[key] = { pick, ok };
    Object.keys(all).sort().slice(0, -90).forEach((k) => delete all[k]);
    Z.store.set(KEY_ANSWER, all);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function mount(container) {
    if (!container) return;
    const q = pickQuestion();
    const view = shuffled(q);

    const resultHTML = (pick) => {
      const ok = pick === view.a;
      return `<div class="daily-result ${ok ? 'ok' : 'no'}">
        <p class="daily-verdict">${ok ? '答对了 · 今天也记住了一点新东西' : `差一点 · 正确答案是 ${'ABCD'[view.a]}`}</p>
        <div class="daily-card">
          <span class="daily-tag">${Z.esc(q.tag)}</span>
          <p>${Z.esc(q.why)}</p>
          <div class="daily-source">
            <span>${Z.icon('book')} ${Z.esc(q.src)}</span>
            <button class="link-btn" data-daily-copy>复制要点</button>
          </div>
        </div>
      </div>`;
    };

    const paint = () => {
      const rec = answered();
      const st = streak();
      container.innerHTML = `<section class="daily" aria-labelledby="daily-q">
        <div class="daily-top">
          <span class="eyebrow">DAILY · 每日一问</span>
          <span class="daily-meta">${log().total || 0} 题已答${st ? ` · 连续 ${st} 天` : ''}</span>
        </div>
        <h2 class="daily-q" id="daily-q">${Z.esc(q.q)}</h2>
        ${rec
          ? resultHTML(rec.pick)
          : `<div class="daily-opts" role="group" aria-label="选项">
              ${view.opts.map((o, i) => `<button class="daily-opt" data-pick="${i}"><b>${'ABCD'[i]}</b><span>${Z.esc(o)}</span></button>`).join('')}
            </div>
            <p class="daily-hint">30 秒一题 · 答对答错都会给一张知识卡</p>`}
      </section>`;

      Z.$$('[data-pick]', container).forEach((b) => b.addEventListener('click', () => {
        if (answered()) return;
        const pick = Number(b.dataset.pick);
        saveAnswer(pick, pick === view.a);
        Z.$$('.daily-opt', container).forEach((x) => {
          const i = Number(x.dataset.pick);
          x.disabled = true;
          x.classList.add(i === view.a ? 'right' : i === pick ? 'wrong' : 'dim');
        });
        setTimeout(paint, 760);
      }));

      Z.$('[data-daily-copy]', container)?.addEventListener('click', async () => {
        const text = `${q.q}\n答案：${view.opts[view.a]}\n${q.why}\n—— ${q.src}`;
        const ok = await copyText(text);
        Z.toast(ok ? '知识卡已复制' : '复制失败，可手动选择文字', ok ? 'ok' : 'error');
      });
    };

    paint();
  }

  Z.Daily = { mount, today: pickQuestion, bank: BANK };
})(window.ZY);
