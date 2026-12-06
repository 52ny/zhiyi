/* 知忆 · 每日一问：一天一题，答完给一张知识卡（离线、纯本地） */
(function (Z) {
  const KEY_LOG = 'daily.log';       // { dates: [], total: 0 }
  const KEY_ANSWER = 'daily.answer'; // { 'YYYY-MM-DD': { pick, ok } }

  const BANK = [
    { q: '「落霞与孤鹜齐飞，秋水共长天一色」出自哪篇作品？', opts: ['王勃《滕王阁序》', '李白《蜀道难》', '杜甫《登高》', '苏轼《赤壁赋》'], a: 0,
      tag: '语文', why: '这是《滕王阁序》中最著名的写景句，动静结合、色彩对照，也成了后世写秋景的模板。', src: '王勃《滕王阁序》' },
    { q: '「三人行，必有我师焉」出自哪部典籍？', opts: ['《孟子》', '《论语》', '《庄子》', '《礼记》'], a: 1,
      tag: '语文', why: '出自《论语·述而》，强调学习对象不分贵贱，善者学之、不善者改之。', src: '《论语·述而》' },
    { q: '太阳系中自转方向与公转方向相反的行星是？', opts: ['火星', '木星', '金星', '水星'], a: 2,
      tag: '地理', why: '金星自转逆行，且自转极慢，一天比一年还长。', src: '行星运动常识' },
    { q: '「光年」是什么单位？', opts: ['时间单位', '长度单位', '速度单位', '亮度单位'], a: 1,
      tag: '物理', why: '光年是光在真空中一年走过的距离，约 9.46 万亿公里，属于长度单位。', src: '天文学基本量' },
    { q: '标准大气压下，纯水的沸点是多少？', opts: ['90 ℃', '100 ℃', '110 ℃', '120 ℃'], a: 1,
      tag: '物理', why: '海拔越高气压越低，沸点越低，所以高原上水不到 100 ℃ 就开了。', src: '热学常识' },
    { q: '《史记》的作者是？', opts: ['班固', '司马光', '司马迁', '左丘明'], a: 2,
      tag: '历史', why: '《史记》为西汉司马迁所著，是我国第一部纪传体通史。', src: '《史记》' },
    { q: '「熵增原理」对应热力学第几定律？', opts: ['第零定律', '第一定律', '第二定律', '第三定律'], a: 2,
      tag: '物理', why: '热力学第二定律指出，孤立系统的熵不会自发减少，这也是时间箭头的来源之一。', src: '热力学第二定律' },
    { q: '农历中「朔」指的是？', opts: ['满月', '新月（初一）', '上弦月', '下弦月'], a: 1,
      tag: '文化', why: '朔为新月，农历初一；望为满月，多在十五前后。', src: '中国传统历法' },
    { q: '英文单词 library 的意思是？', opts: ['书店', '图书馆', '实验室', '档案馆'], a: 1,
      tag: '英语', why: 'library 指图书馆；书店是 bookstore，实验室是 laboratory。', src: '英语常用词' },
    { q: '二进制 1010 等于十进制多少？', opts: ['8', '9', '10', '12'], a: 2,
      tag: '计算机', why: '1×2³ + 0×2² + 1×2¹ + 0×2⁰ = 8 + 2 = 10。', src: '进制转换' },
    { q: '光合作用主要发生在植物细胞的哪个结构？', opts: ['线粒体', '叶绿体', '细胞核', '液泡'], a: 1,
      tag: '生物', why: '叶绿体中的叶绿素吸收光能，把二氧化碳和水合成有机物并放出氧气。', src: '细胞生物学' },
    { q: '圆周率 π 的近似值是？', opts: ['2.718', '3.142', '1.618', '1.414'], a: 1,
      tag: '数学', why: 'π≈3.14159；2.718 是自然常数 e，1.618 是黄金比，1.414 是 √2。', src: '数学常数' },
    { q: '《红楼梦》前八十回的作者通常认为是？', opts: ['高鹗', '曹雪芹', '吴承恩', '蒲松龄'], a: 1,
      tag: '语文', why: '前八十回一般署名曹雪芹，后四十回多认为由高鹗整理续成。', src: '《红楼梦》' },
    { q: '「先天下之忧而忧，后天下之乐而乐」出自？', opts: ['《醉翁亭记》', '《岳阳楼记》', '《小石潭记》', '《滕王阁序》'], a: 1,
      tag: '语文', why: '出自范仲淹《岳阳楼记》，是北宋士大夫政治理想的代表句。', src: '范仲淹《岳阳楼记》' },
    { q: '声音在下列哪种介质中传播得最快？', opts: ['空气', '水', '钢铁', '真空'], a: 2,
      tag: '物理', why: '一般固体中声速最大、液体次之、气体最小；真空中不能传声。', src: '声学常识' },
    { q: '人体面积最大的器官是？', opts: ['肝脏', '皮肤', '肺', '小肠'], a: 1,
      tag: '生物', why: '皮肤覆盖全身，是人体最大的器官，也承担屏障、体温调节等功能。', src: '人体解剖常识' },
    { q: 'DNA 双螺旋结构模型的提出者是？', opts: ['达尔文与孟德尔', '沃森与克里克', '居里夫妇', '巴斯德与科赫'], a: 1,
      tag: '生物', why: '1953 年沃森与克里克提出 DNA 双螺旋模型，奠定了分子生物学基础。', src: '分子生物学史' },
    { q: 'GDP 指的是？', opts: ['国民总收入', '国内生产总值', '居民消费价格指数', '工业增加值'], a: 1,
      tag: '经济', why: 'GDP 即国内生产总值；CPI 才是居民消费价格指数，用来衡量通胀。', src: '宏观经济学' },
    { q: '成语「七月流火」的原意是？', opts: ['天气炎热', '天气转凉', '战火纷飞', '流星划过'], a: 1,
      tag: '文化', why: '「火」指大火星，农历七月它向西下沉，表示暑热渐退、天气转凉。', src: '《诗经·豳风·七月》' },
    { q: '世界上面积最大的热带沙漠是？', opts: ['塔克拉玛干沙漠', '撒哈拉沙漠', '戈比沙漠', '阿塔卡马沙漠'], a: 1,
      tag: '地理', why: '撒哈拉横贯北非，是世界最大的热带沙漠；塔克拉玛干是我国最大沙漠。', src: '世界地理' },
    { q: '汉字「日」在六书中属于？', opts: ['象形', '指事', '会意', '形声'], a: 0,
      tag: '语文', why: '「日」描摹太阳的轮廓，是象形字；「上、下」是指事，「休」是会意。', src: '汉字六书' },
    { q: '牛顿第一定律又被称为？', opts: ['惯性定律', '万有引力定律', '作用力与反作用力定律', '能量守恒定律'], a: 0,
      tag: '物理', why: '第一定律说明物体在不受外力时保持原有运动状态，因此又叫惯性定律。', src: '牛顿运动定律' },
    { q: '在地球上，经度每相差 15°，地方时相差？', opts: ['15 分钟', '30 分钟', '1 小时', '2 小时'], a: 2,
      tag: '地理', why: '地球 24 小时自转 360°，即每小时 15°，所以 15° 对应 1 小时。', src: '地球自转' },
    { q: '「碳达峰、碳中和」的目标年份分别是？', opts: ['2025 / 2050', '2030 / 2060', '2035 / 2070', '2040 / 2080'], a: 1,
      tag: '时事', why: '我国提出二氧化碳排放力争 2030 年前达到峰值，2060 年前实现碳中和。', src: '双碳目标' }
  ];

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
