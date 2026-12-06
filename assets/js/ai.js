/* 知忆 · AI 能力（可选，用户自带 Key） */
(function (Z) {
  const PRESETS = {
    agent: { label: '内置智能体（免下载、免 Key）', baseUrl: 'https://api.llm7.io/v1', model: 'gpt-oss:20b' },
    online: { label: '在线知识库（免下载、免 Key）', baseUrl: '', model: 'baike+moegirl' },
    local: { label: '本地模型（浏览器内）', baseUrl: '', model: 'onnx-community/Qwen2.5-0.5B-Instruct' },
    deepseek: { label: 'DeepSeek（需自己的 Key）', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    openai: { label: 'OpenAI（需自己的 Key）', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    custom: { label: '自定义兼容接口', baseUrl: '', model: '' }
  };

  function cfg() {
    const c = Z.store.get('ai', {});
    const provider = c.provider || 'agent';
    const preset = PRESETS[provider] || PRESETS.agent;
    const fixed = provider === 'agent' || provider === 'online' || provider === 'local';
    return {
      provider,
      baseUrl: fixed ? preset.baseUrl : (c.baseUrl || preset.baseUrl),
      model: fixed
        ? (provider === 'agent' && c.model && c.model !== 'openai' ? c.model : preset.model)
        : (c.model || preset.model),
      apiKey: c.apiKey || '',
      temperature: c.temperature == null ? 0.4 : c.temperature
    };
  }

  function save(patch) {
    const next = Object.assign(cfg(), patch);
    Z.store.set('ai', next);
    return next;
  }

  function isAgent() { return cfg().provider === 'agent'; }
  function isLocal() { return cfg().provider === 'local'; }
  function isOnline() { return cfg().provider === 'online'; }

  function isReady() {
    if (isAgent() || isOnline()) return true;
    if (isLocal()) return !!(Z.LocalAI && Z.LocalAI.ready);
    const c = cfg();
    return !!(c.apiKey && c.baseUrl && c.model);
  }

  /** 是否能做自由对话（在线知识库只能拆解知识点） */
  function isChat() {
    if (isOnline()) return false;
    return isReady();
  }

  /** 需要对话能力时，若当前模式不支持，自动切到内置智能体 */
  function ensureAgent() {
    if (isAgent()) return true;
    if (isOnline() || (isLocal() && !isReady())) {
      save({ provider: 'agent', model: PRESETS.agent.model });
      try { Z.toast('已自动切换到内置智能体', 'info', 2400); } catch (e) {}
      return true;
    }
    return isReady();
  }

  function endpoint() {
    const base = cfg().baseUrl.trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/.test(base)) return base;
    return base + '/chat/completions';
  }

  function parseJSON(text) {
    let s = String(text || '').trim();
    s = s.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const start = s.search(/[[{]/);
    if (start < 0) throw new Error('AI 返回内容不是 JSON');
    let depth = 0, inStr = false, esc = false, end = -1;
    const open = s[start];
    const close = open === '{' ? '}' : ']';
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) { depth--; if (depth === 0) { end = i + 1; break; } }
    }
    if (end < 0) throw new Error('AI 返回的 JSON 不完整');
    return JSON.parse(s.slice(start, end));
  }

  // 免费公共通道的健康状态（限流时短期跳过，避免每次请求都白等）
  const HEALTH_KEY = 'ai.health';
  function health() {
    const h = Z.store.get(HEALTH_KEY, {});
    return h && typeof h === 'object' ? h : {};
  }
  function markDown(key, seconds, reason) {
    const h = health();
    h[key] = { until: Date.now() + Math.max(5, seconds) * 1000, reason: reason || '限流' };
    Z.store.set(HEALTH_KEY, h);
  }
  function downFor(key) {
    const h = health()[key];
    if (!h || !h.until) return 0;
    const left = Math.ceil((h.until - Date.now()) / 1000);
    return left > 0 ? left : 0;
  }

  function flattenMessages(messages) {
    return (messages || []).map((m) => (m.role === 'system' ? '【要求】' : '') + (m.content || '')).join('\n\n').slice(0, 1500);
  }

  async function agentChat(messages, opts = {}) {
    const c = cfg();
    const llm7Model = !c.model || c.model === 'openai' || c.model === 'gpt-oss:20b' ? 'gpt-oss:20b' : c.model;
    // 免费通道：先 Pollinations（通常 1 秒内返回），再 llm7；最后用 Pollinations 的 GET 兜底
    const plan = [
      { key: 'pollinations', url: 'https://text.pollinations.ai/openai', model: 'openai', wait: 0 },
      { key: 'llm7', url: 'https://api.llm7.io/v1/chat/completions', model: llm7Model, wait: 0 },
      { key: 'pollinations', url: 'https://text.pollinations.ai/openai', model: 'openai', wait: 2500 },
      { key: 'llm7', url: 'https://api.llm7.io/v1/chat/completions', model: llm7Model, wait: 2000 },
      { key: 'pollinations', get: true, model: 'openai', wait: 1200 }
    ];
    const errors = [];
    let retryIn = 0;
    for (const ep of plan) {
      const down = downFor(ep.key);
      if (down) { retryIn = Math.max(retryIn, down); errors.push('限流'); continue; }
      if (ep.wait) await new Promise((r) => setTimeout(r, ep.wait));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeout || 45000);
      try {
        const url = ep.get
          ? 'https://text.pollinations.ai/' + encodeURIComponent(flattenMessages(messages)) + '?model=openai'
          : ep.url;
        const res = await fetch(url, ep.get
          ? { method: 'GET', signal: controller.signal }
          : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: ep.model,
              messages,
              temperature: opts.temperature == null ? 0.5 : opts.temperature,
              max_tokens: opts.maxTokens || 2000
            }),
            signal: controller.signal
          });
        const raw = await res.text();
        let data = {};
        if (!ep.get) { try { data = JSON.parse(raw); } catch (e) {} }
        if (!res.ok) {
          const limited = res.status === 429 || res.status === 402 || res.status === 503;
          const msg = (data && data.error && (data.error.message || data.error)) || raw.slice(0, 80);
          if (limited) {
            const sec = Number(data && data.error && data.error.retry_after) || (res.status === 402 ? 45 : 60);
            markDown(ep.key, Math.min(sec, 600), '限流');
            retryIn = Math.max(retryIn, Math.min(sec, 600));
            errors.push('限流');
          } else if (res.status === 403 && String(msg).includes('Turnstile')) {
            errors.push('域名未授权');
          } else {
            errors.push('HTTP ' + res.status);
          }
          continue;
        }
        const text = ep.get ? raw : ((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '');
        if (!text.trim()) { errors.push('空响应'); continue; }
        return text.trim();
      } catch (e) {
        errors.push(e.name === 'AbortError' ? '超时' : (e.message || '失败'));
      } finally { clearTimeout(timer); }
    }
    const secs = retryIn || 45;
    const err = new Error(`内置智能体暂时不可用：免费公共通道正在限流，约 ${secs} 秒后恢复。可以稍后重试，或在「设置 → AI 增强」启用本地模型 / 填写自己的接口 Key。`);
    err.code = retryIn ? 'rate_limited' : 'unavailable';
    err.retryAfter = retryIn;
    err.detail = errors.join('；');
    throw err;
  }

  async function chat(messages, opts = {}) {
    // 测试/扩展注入点：优先使用外部 Provider
    if (Z.AI.__provider && typeof Z.AI.__provider.chat === 'function') {
      return Z.AI.__provider.chat(messages, opts);
    }
    const c = cfg();
    // 用户选的是在线知识库/未加载的本地模型时，自动切回内置智能体，避免“不可用”
    if ((isOnline() || (isLocal() && !isReady())) && opts.autoAgent !== false) {
      save({ provider: 'agent', model: PRESETS.agent.model });
      try { Z.toast('已自动切换到内置智能体', 'info', 2400); } catch (e) {}
      return agentChat(messages, opts);
    }
    if (isAgent()) return agentChat(messages, opts);
    if (isOnline()) throw new Error('当前是「在线知识库」模式，只支持知识点拆解；翻译、出题请切换内置智能体或本地/云端接口');
    if (!isReady()) throw new Error(isLocal() ? '本地模型尚未加载：请到「设置 → AI 增强」点“加载模型”' : '尚未配置 AI：请到「设置 → AI 增强」填写 API Key');
    if (isLocal()) {
      const msgs = opts.json
        ? [{ role: 'system', content: '你只输出严格 JSON，不要输出解释、不要用 Markdown 代码块。' }, ...messages]
        : messages;
      return Z.LocalAI.chat(msgs, { maxTokens: opts.maxTokens || 900, temperature: opts.temperature == null ? c.temperature : opts.temperature });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeout || 60000);
    try {
      const res = await fetch(endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.apiKey },
        body: JSON.stringify({
          model: c.model,
          messages,
          temperature: opts.temperature == null ? c.temperature : opts.temperature,
          max_tokens: opts.maxTokens || 2200,
          ...(opts.json ? { response_format: { type: 'json_object' } } : {})
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        let msg = `请求失败 (${res.status})`;
        try { const j = await res.json(); msg = j.error?.message || j.message || msg; } catch (e) {}
        throw new Error(msg);
      }
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content || '';
      return text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('AI 请求超时，请稍后重试');
      if (/Failed to fetch|NetworkError|load failed/i.test(e.message)) {
        throw new Error('无法连接 AI 接口（可能是网络或跨域限制），可换用自定义兼容接口');
      }
      throw e;
    } finally { clearTimeout(timer); }
  }

  async function test() {
    if (isOnline()) {
      const d = await Z.WebKB.baike('勾股定理');
      return '在线知识库可用（' + d.source + '）';
    }
    const txt = await chat([
      { role: 'system', content: '你是测试助手，只回复两个字：正常' },
      { role: 'user', content: '请回复：正常' }
    ], { maxTokens: 20, temperature: 0 });
    return txt.trim();
  }
  async function translate(texts, from, to) {
    const chunks = [];
    let batch = [];
    let len = 0;
    texts.forEach((t, i) => {
      if (len + t.length > 2600 && batch.length) { chunks.push(batch); batch = []; len = 0; }
      batch.push({ i, t });
      len += t.length;
    });
    if (batch.length) chunks.push(batch);

    const out = new Array(texts.length).fill('');
    for (const chunk of chunks) {
      const payload = chunk.map((x) => `[${x.i}] ${x.t}`).join('\n');
      const raw = await chat([
        { role: 'system', content: `你是专业翻译。将用户提供的每一段编号文本从${from || '原文语言'}翻译成${to}。保持编号，逐段输出，每段格式为「[编号] 译文」，不要合并、不要解释、不要遗漏。术语准确，语气自然。` },
        { role: 'user', content: payload }
      ], { temperature: 0.2, maxTokens: 3000 });
      raw.split(/\n+/).forEach((line) => {
        const m = line.match(/^\s*\[(\d+)\]\s*(.+)$/);
        if (m) {
          const idx = Number(m[1]);
          if (idx >= 0 && idx < out.length) out[idx] = m[2].trim();
        }
      });
      // 兜底：若模型未按编号输出，则按行顺序填充
      if (out.filter(Boolean).length === 0) {
        const lines = raw.split(/\n+/).map((x) => x.replace(/^\s*\[?\d+\]?\s*/, '').trim()).filter(Boolean);
        chunk.forEach((x, k) => { if (lines[k]) out[x.i] = lines[k]; });
      }
    }
    return out;
  }

  async function explain(concept, subject, extra) {
    if (isOnline()) {
      if (!Z.WebKB) throw new Error('在线知识库未加载');
      const sub = !subject || subject === '自动' ? '综合' : subject;
      return Z.WebKB.explain(concept, sub);
    }
    try {
      return await explainByChat(concept, subject, extra);
    } catch (e) {
      // 智能体返回被截断时，重试一次更紧凑的输出
      if (isAgent()) {
        try {
          return await explainByChat(concept, subject, extra, true);
        } catch (e2) {
          if (Z.WebKB) {
            Z.toast('智能体暂不可用，已改用在线知识库', 'info', 3600);
            const sub = !subject || subject === '自动' ? '综合' : subject;
            return Z.WebKB.explain(concept, sub);
          }
          throw e2;
        }
      }
      throw e;
    }
  }

  async function explainByChat(concept, subject, extra, compact) {
    const raw = await chat([
      { role: 'system', content: '你是一位善于把复杂概念讲透的老师。请用中文输出严格 JSON，不要输出 JSON 以外的内容。' },
      { role: 'user', content: `请解释知识点「${concept}」${subject ? '（学科：' + subject + '）' : ''}。
${extra ? '补充信息：' + extra : ''}
${compact ? '本次为精简输出：points/conditions/mistakes/variants/extensions/quiz 每项最多 2 条，句子尽量短。' : ''}
要求：
- formula 必须写出可用的具体式子（符号、单位、适用形式），不要写「核心公式」「定义式」这类占位词；确实无公式时才留空数组。
- quiz 每题的 hint 要给可操作的提示（先想什么、用哪个条件），a 要给出完整答案。
- variants 的 hint 必须写出第一步解题动作。
- extensions 要落到具体结论或应用，不要泛泛而谈。
输出 JSON 结构：
{
 "essence": "一句话本质（不超过40字，抓住核心）",
 "definition": "严谨但不堆砌术语的定义（80-150字）",
 "intuition": "生活化类比或直观解释（80-150字）",
 "points": ["关键要点1", "关键要点2", "关键要点3"],
 "formula": ["F = ma（F 牛顿，m 千克，a 米每二次方秒）"],
 "conditions": ["适用条件/前提1", "条件2"],
 "mistakes": [{"wrong":"常见错误理解","right":"正确理解"}],
 "variants": [{"q":"变式题或变形问法","hint":"第一步：……"}],
 "extensions": ["具体拓展结论或应用1", "拓展2"],
 "relations": [{"name":"相关概念","why":"关系说明"}],
 "quiz": [{"q":"自测问题","hint":"思路提示","a":"完整参考答案"}]
}` }], { json: true, temperature: compact ? 0.3 : 0.5, maxTokens: compact ? 1400 : 3000 });
    return parseJSON(raw);
  }

  async function feynman(concept, explanation) {
    const raw = await chat([
      { role: 'system', content: '你是一位费曼学习法教练。请用中文输出严格 JSON。' },
      { role: 'user', content: `学习者在用自己的话解释「${concept}」：
"""
${explanation}
"""
请评估这段解释，输出 JSON：
{"score": 0-100的整数, "kept": ["讲对的地方"], "gaps": ["含糊或缺失的地方"], "fix": ["具体改进建议"], "question": "追问一个问题，检验是否真正理解"}
` }], { json: true, temperature: 0.4, maxTokens: 1000 });
    return parseJSON(raw);
  }

  async function mindmap(text, title) {
    const raw = await chat([
      { role: 'system', content: '你是知识结构化专家。把材料整理成思维导图树，用中文输出严格 JSON。' },
      { role: 'user', content: `材料标题：${title}
材料内容：
${text.slice(0, 6000)}

输出 JSON：{"root":"中心主题（不超过14字）","children":[{"text":"一级分支（不超过18字）","children":[{"text":"二级节点（不超过24字）","children":[]}]}]}
要求：2-5 个一级分支；每个分支 2-5 个二级节点；保留关键术语与因果/分类关系；总节点不超过 45 个。` }], { json: true, temperature: 0.3, maxTokens: 2000 });
    return parseJSON(raw);
  }

  async function cards(text, count = 8) {
    const raw = await chat([
      { role: 'system', content: '你是记忆卡片设计师。请用中文输出严格 JSON。' },
      { role: 'user', content: `根据以下材料生成 ${count} 张主动回忆卡片（问答式，问题具体、答案简洁）：
${text.slice(0, 5000)}
输出：{"cards":[{"front":"问题","back":"答案","tag":"所属主题"}]}` }], { json: true, temperature: 0.4, maxTokens: 1800 });
    return parseJSON(raw);
  }

  Z.AI = {
    PRESETS, cfg, save, isReady, isChat, isAgent, isLocal, isOnline, ensureAgent, chat, test, translate, explain, feynman, mindmap, cards, parseJSON,
    useProvider(p) { Z.AI.__provider = p; },
    label() {
      const c = cfg();
      if (c.provider === 'agent') return '内置智能体 · GPT-OSS 20B';
      if (c.provider === 'online') return '在线知识库 · 百度百科/萌娘百科';
      if (c.provider === 'local') {
        const s = Z.LocalAI?.snapshot?.();
        return s?.ready ? '浏览器内 · ' + (s.model?.name || '本地模型') : '浏览器内 · 未加载';
      }
      if (c.provider === 'custom') return c.model || '自定义 AI';
      return PRESETS[c.provider].label + ' · ' + c.model;
    }
  };
})(window.ZY);

// ESM 出口（渐进迁移）
export const AI = window.ZY.AI;
