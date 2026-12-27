const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const $ = (sel, root = app) => root.querySelector(sel);
const $$ = (sel, root = app) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.textContent = ''; }, 5000);
}
async function api(method, url, body) {
  const raw = body instanceof Blob;
  const res = await fetch(`/api/${url}`, { method, body: raw ? body : body && JSON.stringify(body) })
    .catch(() => { throw new Error('连不上本地程序，请确认它还在运行'); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
/** 点击处理的统一包装：出错提示，执行中禁用按钮。 */
const act = (fn) => async (e) => {
  const btn = e?.currentTarget instanceof HTMLButtonElement ? e.currentTarget : null;
  if (btn) btn.disabled = true;
  try { await fn(e); } catch (err) { toast(err.message); } finally { if (btn) btn.disabled = false; }
};

const NAV = await api('GET', 'nav');
let leave = () => {}; // 离开当前页时的清理

// 从 API 页回到“面试”时，回到刚才那场
let lastHash = '#/';
const tabs = (cur) => `<div class="tabs"><b>面试资料台</b>
  <a href="${cur === 'api' ? esc(lastHash) : '#/'}" ${cur === 'list' ? 'aria-current="page"' : ''}>面试</a>
  <a href="#/api" ${cur === 'api' ? 'aria-current="page"' : ''}>大模型 API</a></div>`;

async function route() {
  leave();
  leave = () => {};
  const [, page, id] = location.hash.split('/');
  if (page !== 'api') lastHash = ['prepare', 'review'].includes(page) ? location.hash : '#/';
  try {
    if (page === 'prepare') await preparePage(id);
    else if (page === 'interview') await interviewPage(id);
    else if (page === 'review') await reviewPage(id);
    else if (page === 'side') sidePage(id);
    else if (page === 'api') await apiPage();
    else await listPage();
  } catch (e) {
    app.innerHTML = `<div class="page"><p class="err">${esc(e.message)}</p><p><a href="#/">回到面试列表</a></p></div>`;
  }
}
const go = (hash) => { location.hash = hash; };
const when = (t) => (t ? t.replace('T', ' ') : '时间未定');

/* ---------- 面试列表 ---------- */
async function listPage() {
  document.title = '面试资料台';
  const rows = await api('GET', 'interviews');
  app.innerHTML = `${tabs('list')}<div class="page">
    <header class="top"><h1>我的面试</h1></header>
    <form class="panel new">
      <label>公司<input name="company" required maxlength="100"></label>
      <label>岗位<input name="role" required maxlength="100"></label>
      <label>面试时间<input name="time" type="datetime-local"></label>
      <button class="primary">新建面试</button>
    </form>
    ${rows.length ? `<ul class="rows">${rows.map((r) => `<li>
      <div class="main"><b>${esc(r.company)}　${esc(r.role)}</b>
      <span>${esc(when(r.time))}　${r.ready ? '资料库已生成' : `已上传 ${r.fileCount} 份资料`}</span></div>
      <button class="quiet" data-del="${r.id}">删除</button>
      <button data-go="#/review/${r.id}">面试复盘</button>
      <button data-go="#/prepare/${r.id}">准备资料</button>
      ${r.ready ? `<button class="primary" data-enter="${r.id}">进入面试</button>` : ''}
    </li>`).join('')}</ul>` : '<p class="empty">收到面试邀请后，填写公司和岗位，新建第一场面试。</p>'}
  </div>`;
  $('form').onsubmit = act(async (e) => {
    e.preventDefault();
    const iv = await api('POST', 'interviews', Object.fromEntries(new FormData(e.target)));
    go(`#/prepare/${iv.id}`);
  });
  $$('[data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go); });
  $$('[data-enter]').forEach((b) => { b.onclick = () => enter(b.dataset.enter); });
  $$('[data-del]').forEach((b) => {
    b.onclick = act(async () => {
      if (!confirm('删除这场面试？资料会移到 data/trash 文件夹。')) return;
      await api('DELETE', `interviews/${b.dataset.del}`);
      await listPage();
    });
  });
}

/* ---------- 大模型 API ---------- */
const PROVIDERS = {
  openai: ['OpenAI 兼容接口', '大多数国内模型和中转平台都是这一种。地址通常以 /v1 结尾。DeepSeek 会联网查公司信息，其他服务商不联网。'],
  anthropic: ['Anthropic 兼容接口', '服务商说明里写着支持 Claude Code 或 Anthropic 格式时选这个。DeepSeek 会联网查公司信息，其他服务商不联网。'],
  claude: ['Claude 官方', '在 Claude Console 购买的 Key。生成时会联网查公司信息，只需要填 Key。'],
};

async function apiPage() {
  document.title = '大模型 API';
  let s = await api('GET', 'settings');
  app.innerHTML = `${tabs('api')}<div class="page narrow">
    <header class="top"><h1>大模型 API</h1></header>
    <form class="panel api">
      <fieldset><legend>接口类型</legend>${Object.entries(PROVIDERS).map(([k, [name, tip]]) => `<label class="pick">
        <input type="radio" name="provider" value="${k}"><span><b>${name}</b>${tip}</span></label>`).join('')}</fieldset>
      <label data-third>接口地址（URL）<input name="baseURL" type="url" autocomplete="off" spellcheck="false" placeholder="https://服务商给你的地址/v1"></label>
      <label>API Key<span class="with"><input name="apiKey" type="password" autocomplete="new-password" spellcheck="false"><button type="button" id="eye">显示</button></span></label>
      <label>模型名称<input name="model" autocomplete="off" spellcheck="false"></label>
      <label>单次最长输出（token，选填）<input name="maxTokens" type="number" min="1" step="1" placeholder="不填则用默认值"></label>
      <p>Key 只保存在这台电脑的 data/settings.json。生成资料库时，你上传的简历和资料会发给这里填的接口。</p>
      <div class="acts"><button class="primary" id="save">保存并测试</button><button type="button" class="quiet" id="clear">清除 Key</button></div>
      <p id="result" role="status"></p>
    </form></div>`;
  const form = $('form');
  const f = form.elements;
  const result = (text, cls = '') => { $('#result').textContent = text; $('#result').className = cls; };
  const sync = () => {
    const claude = f.provider.value === 'claude';
    $('[data-third]').hidden = claude;
    f.baseURL.disabled = claude;
    f.baseURL.required = f.model.required = !claude;
    f.model.placeholder = claude ? `不填则用 ${s.defaultModel}` : '照服务商文档里的模型名填写';
    f.apiKey.placeholder = s.hasKey && f.provider.value === s.provider ? '已保存，不修改就留空' : claude && s.envKey ? '正在使用环境变量里的 Key' : '粘贴购买的 Key';
    $('#clear').hidden = !s.hasKey;
  };
  // 还没配置过时，先选最常见的第三方接口
  f.provider.value = s.provider === 'claude' && !s.hasKey && !s.envKey ? 'openai' : s.provider;
  f.baseURL.value = s.baseURL;
  f.model.value = s.model;
  f.maxTokens.value = s.maxTokens ?? '';
  sync();
  $$('[name=provider]').forEach((r) => { r.onchange = () => { result(''); f.model.value = r.value === s.provider ? s.model : ''; sync(); }; });
  $('#eye').onclick = (e) => {
    const show = f.apiKey.type === 'password';
    f.apiKey.type = show ? 'text' : 'password';
    e.target.textContent = show ? '隐藏' : '显示';
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#save');
    btn.disabled = true;
    try {
      result('正在保存…');
      s = await api('PUT', 'settings', Object.fromEntries(new FormData(form)));
      if (!form.isConnected) return;
      f.apiKey.value = '';
      sync();
      result('已保存，正在测试连接，最多等 1 分钟…');
      const r = await api('POST', 'settings/test');
      if (!form.isConnected) return;
      if (r.ok) result(`连接成功，${r.model} 用 ${(r.ms / 1000).toFixed(1)} 秒回复。现在可以去生成资料库了。`, 'ok');
      else result(`已保存，但没有连通。${r.error}${r.url ? `\n实际请求地址：${r.url}` : ''}`, 'err');
    } catch (err) {
      if (form.isConnected) result(err.message, 'err');
    } finally { btn.disabled = false; }
  };
  $('#clear').onclick = act(async () => {
    if (!confirm('清除保存在这台电脑上的 API Key？')) return;
    s = await api('DELETE', 'settings/key');
    sync();
    result('Key 已清除。');
  });
}

/** 上传框：选择文件、粘贴文字、拖入文件。 */
const slotForm = (label, accept) => `<div class="paste" hidden><textarea rows="7" aria-label="粘贴${label}文字"></textarea></div>
  <div class="acts"><button data-pick>选择文件</button><button data-paste>粘贴文字</button>
  <input type="file" multiple hidden accept="${accept}"></div>`;
function bindSlot(el, label, upload) {
  const input = $('input[type=file]', el);
  const box = $('.paste', el);
  const area = $('textarea', el);
  $('[data-pick]', el).onclick = () => input.click();
  input.onchange = async () => { await upload([...input.files]); input.value = ''; };
  $('[data-paste]', el).onclick = act(async (e) => {
    const btn = e.currentTarget;
    if (box.hidden) { box.hidden = false; btn.textContent = '保存文字'; area.focus(); return; }
    const text = area.value.trim();
    if (text) await upload([new File([text], `${label}（粘贴）.txt`)]);
    area.value = '';
    box.hidden = true;
    btn.textContent = '粘贴文字';
  });
  el.ondragover = (e) => { e.preventDefault(); el.classList.add('over'); };
  el.ondragleave = () => el.classList.remove('over');
  el.ondrop = (e) => { e.preventDefault(); el.classList.remove('over'); upload([...e.dataTransfer.files]); };
}

/* ---------- 准备资料 ---------- */
const SLOTS = [
  ['jd', '岗位 JD', '必填', '官网或 BOSS 上的岗位描述，粘贴文字或上传截图'],
  ['posts', '面经', '选填', '小红书、牛客等平台的面经，文字或截图都可以'],
  ['resume', '简历', '必填', '勾选投这个岗位用的那一版，或上传新的'],
  ['project', '项目资料', '选填', '项目说明、写好的面试稿、事实口径。勾选这次要用的，也可以上传新的'],
];
// 这两类上传过一次就留在清单里，之后的面试直接勾选
const REUSABLE = ['resume', 'project'];
const ACCEPT = '.docx,.doc,.rtf,.pdf,.md,.txt,.png,.jpg,.jpeg,.webp,.gif';

async function preparePage(id) {
  let materials = await api('GET', 'materials'); // 先取清单，早先的文件会在这一步编入
  let iv = await api('GET', `interviews/${id}`);
  let timer;
  let alive = true;
  leave = () => { alive = false; clearTimeout(timer); };
  document.title = `${iv.company} 准备资料`;
  app.innerHTML = `${tabs('list')}<div class="page">
    <header class="top"><button class="quiet" id="back">返回</button>
      <h1>${esc(iv.company)}　${esc(iv.role)}<small>${esc(when(iv.time))}</small></h1></header>
    <div class="slots">${SLOTS.map(([k, t, need, tip]) => `<section class="panel slot" data-kind="${k}">
      <h2>${t}<em>${need}</em></h2><p>${tip}</p><ul></ul>
      ${slotForm(t, ACCEPT)}</section>`).join('')}</div>
    <section class="panel make">
      <label class="check option"><input type="checkbox" id="english"><span><b>准备英文问答</b>面试会用到英语时勾选。资料库会多一页“英文”，包括自我介绍、常见问题、专业术语和应急用语。</span></label>
      <div class="row"><p id="status"></p><button id="manualBtn">手动模式</button><button id="part">只更新基础知识和 AI</button><button id="onlyEnglish"></button><button id="gen"></button><button class="primary" id="enter">进入面试</button></div>
      <ol class="steps" hidden></ol>
      <div class="manual" hidden>
        <p>没有 API Key 时，可以借用任意一个大模型：复制提示词发给它，再把完整回答粘贴回来。</p>
        <div class="acts"><button id="copy">复制提示词</button></div>
        <label>大模型的回答<textarea id="reply" rows="6"></textarea></label>
        <div class="acts"><button class="primary" id="import">导入资料库</button></div>
      </div>
    </section></div>`;

  const size = (f) => (f.type === 'image' ? '图片' : `${f.chars} 字`);
  const drawChecks = (el, kind) => {
    const items = materials.filter((m) => m.kind === kind);
    const used = (m) => iv.files.find((f) => f.materialId === m.id);
    const rest = items.filter((m) => !used(m));
    $('ul', el).innerHTML = (kind === 'project' && rest.length > 1 ? '<li><button class="quiet all" data-all>全部勾选</button></li>' : '')
      + items.map((m) => `<li><label class="check"><input type="checkbox" data-use="${m.id}" ${used(m) ? 'checked' : ''}><span title="${esc(m.name)}">${esc(m.name)}</span></label>
        <small>${new Date(m.at).toLocaleDateString('sv')}　${size(m)}</small>${used(m) ? '' : `<button class="quiet" data-drop="${m.id}" aria-label="从清单删除 ${esc(m.name)}">删除</button>`}</li>`).join('')
      // 已从清单删除、但这场面试还在用的
      + iv.files.filter((f) => f.kind === kind && !items.some((m) => m.id === f.materialId)).map((f) => `<li><span title="${esc(f.name)}">${esc(f.name)}</span><small>${size(f)}</small><button class="quiet" data-rm="${f.id}">移除</button></li>`).join('');
    $$('[data-use]', el).forEach((box) => {
      box.onchange = async () => {
        const f = iv.files.find((x) => x.materialId === box.dataset.use);
        box.disabled = true;
        try {
          if (box.checked) iv = await api('POST', `interviews/${id}/materials/${box.dataset.use}`);
          else if (f) iv = await api('DELETE', `interviews/${id}/files/${f.id}`);
        } catch (e) { toast(e.message); }
        if (alive) draw();
      };
    });
    const all = $('[data-all]', el);
    if (all) all.onclick = act(async () => { for (const m of rest) iv = await api('POST', `interviews/${id}/materials/${m.id}`); if (alive) draw(); });
    $$('[data-drop]', el).forEach((b) => {
      b.onclick = act(async () => {
        if (!confirm('从清单里删除这份资料？已经用过它的面试不受影响，以后的面试不能再勾选。')) return;
        await api('DELETE', `materials/${b.dataset.drop}`);
        materials = materials.filter((m) => m.id !== b.dataset.drop);
        if (alive) draw();
      });
    });
  };

  const draw = () => {
    for (const el of $$('.slot')) {
      if (REUSABLE.includes(el.dataset.kind)) drawChecks(el, el.dataset.kind);
      else $('ul', el).innerHTML = iv.files.filter((f) => f.kind === el.dataset.kind).map((f) => `<li>
        <span title="${esc(f.name)}">${esc(f.name)}</span><small>${size(f)}</small>
        <button class="quiet" data-rm="${f.id}" aria-label="移除 ${esc(f.name)}">移除</button></li>`).join('');
      $$('[data-rm]', el).forEach((b) => {
        b.onclick = act(async () => { iv = await api('DELETE', `interviews/${id}/files/${b.dataset.rm}`); draw(); });
      });
    }
    const missing = SLOTS.filter(([k, , need]) => need === '必填' && !iv.files.some((f) => f.kind === k)).map((s) => s[1]);
    const running = iv.job?.state === 'running';
    const failed = iv.job?.state === 'error';
    const status = $('#status');
    status.className = failed ? 'err' : '';
    status.textContent = running ? '正在生成，通常需要几分钟。可以离开这个页面，不要关闭程序。'
      : failed ? iv.job.error
      : iv.library ? '资料库已生成。补充资料后可以重新生成，旧版会留在 data 文件夹里。'
      : missing.length ? `还缺${missing.join('和')}。` : '资料齐了，可以生成资料库。';
    $('#gen').textContent = iv.library ? '重新生成' : '生成资料库';
    $('#gen').className = iv.library ? '' : 'primary';
    $('#gen').disabled = running || missing.length > 0;
    $('#manualBtn').disabled = $('#copy').disabled = running || missing.length > 0;
    $('#enter').hidden = $('#part').hidden = !iv.library;
    $('#part').disabled = $('#onlyEnglish').disabled = running || missing.length > 0;
    $('#english').checked = Boolean(iv.english);
    $('#english').disabled = running;
    $('#onlyEnglish').hidden = !iv.library || !iv.english;
    $('#onlyEnglish').textContent = iv.library?.english.items.length ? '只更新英文' : '只生成英文';
    const ol = $('.steps');
    ol.hidden = !iv.job || iv.job.state === 'done';
    const word = { waiting: '等待', running: '进行中', done: '完成', error: '失败', skipped: '已跳过，这个接口没有接入联网搜索。可以把公司介绍粘贴到“项目资料”' };
    ol.innerHTML = (iv.job?.steps ?? []).map((s) => `<li class="${s.state}"><span>${esc(s.title)}</span><span>${word[s.state]}${s.state === 'running' && s.chars ? `，已写 ${s.chars} 字` : ''}</span></li>`).join('');
  };
  const poll = () => {
    clearTimeout(timer);
    if (!alive || iv.job?.state !== 'running') return;
    timer = setTimeout(async () => {
      try {
        const next = await api('GET', `interviews/${id}`);
        if (!alive) return;
        iv = next;
        draw();
        if (iv.job?.state === 'done') toast('资料库已生成');
      } catch (e) { toast(e.message); }
      poll();
    }, 1500);
  };
  const upload = async (kind, files) => {
    for (const f of files) {
      try { iv = await api('POST', `interviews/${id}/files?kind=${kind}&name=${encodeURIComponent(f.name)}`, f); } catch (e) { toast(`${f.name}：${e.message}`); }
      if (REUSABLE.includes(kind)) materials = await api('GET', 'materials').catch(() => materials);
      if (!alive) return;
      draw();
    }
  };

  for (const el of $$('.slot')) bindSlot(el, SLOTS.find((x) => x[0] === el.dataset.kind)[1], (files) => upload(el.dataset.kind, files));
  $('#back').onclick = () => go('#/');
  $('#enter').onclick = () => enter(id);
  const startGenerate = act(async () => {
    if (iv.library && !confirm('重新生成会替换现在的资料库，包括你手动改过的内容。继续？')) return;
    iv = await api('POST', `interviews/${id}/generate`);
    poll();
  });
  const startPart = act(async () => {
    if (!confirm('重写“基础知识”和“AI”两个板块，其他内容不变。旧版会留备份。继续？')) return;
    iv = await api('POST', `interviews/${id}/generate?part=knowledge`);
    poll();
  });
  $('#english').onchange = async (e) => {
    try { iv = await api('PATCH', `interviews/${id}`, { english: e.target.checked }); } catch (err) { toast(err.message); }
    if (alive) draw();
  };
  const startEnglish = act(async () => {
    if (iv.library.english.items.length && !confirm('重写“英文”这一页，其他内容不变。旧版会留备份。继续？')) return;
    iv = await api('POST', `interviews/${id}/generate?part=english`);
    poll();
  });
  $('#onlyEnglish').onclick = async (e) => { await startEnglish(e); if (alive) draw(); };
  $('#part').onclick = async (e) => { await startPart(e); if (alive) draw(); };
  $('#gen').onclick = async (e) => { await startGenerate(e); if (alive) draw(); };
  $('#manualBtn').onclick = () => { $('.manual').hidden = !$('.manual').hidden; };
  $('#copy').onclick = act(async () => {
    const { prompt, images } = await api('GET', `interviews/${id}/prompt`);
    await navigator.clipboard.writeText(prompt);
    toast(images.length ? `提示词已复制。还要把这些图片一起发过去：${images.join('、')}` : `提示词已复制，共 ${prompt.length} 字`);
  });
  $('#import').onclick = act(async () => {
    iv = await api('POST', `interviews/${id}/import`, { text: $('#reply').value });
    $('#reply').value = '';
    $('.manual').hidden = true;
    draw();
    toast('资料库已导入');
  });
  draw();
  poll();
}

/* ---------- 面试复盘 ---------- */
const LEVEL = { 扎实: 'good', 一般: 'mid', 薄弱: 'weak' };
const quote = (q) => (q ? `<blockquote>${esc(q)}</blockquote>` : '');
const section = (title, items, draw) => (items.length ? `<section class="part"><h2>${title}</h2>${items.map(draw).join('')}</section>` : '');

function reviewHtml(r) {
  const count = (level) => r.questions.filter((q) => q.level === level).length;
  return `<section class="part"><h2>总评</h2>${rich(r.summary)}</section>
    ${section('最该先改的', r.priorities, (p, i) => `<div class="point"><h3>${i + 1}. ${esc(p.title)}</h3><p>${esc(p.why)}</p><p><b>怎么改</b>${esc(p.how)}</p></div>`)}
    <section class="part"><h2>逐题分析</h2>
      <div class="filter" role="group" aria-label="按评级筛选">${['全部', ...Object.keys(LEVEL)].map((l) => `<button data-level="${l}" aria-pressed="${l === '全部'}">${l} ${l === '全部' ? r.questions.length : count(l)}</button>`).join('')}</div>
      ${r.questions.map((q) => `<details class="item" data-q="${q.level}"><summary><h3><em class="level ${LEVEL[q.level]}">${q.level}</em>${esc(q.q)}</h3></summary>
        <dl><dt>你的回答</dt><dd>${esc(q.answer)}${quote(q.quote)}</dd>
        ${q.good ? `<dt>答得好的</dt><dd>${esc(q.good)}</dd>` : ''}
        ${q.problems.length ? `<dt>薄弱点</dt><dd><ul>${q.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></dd>` : ''}
        ${q.better ? `<dt>改进后的回答</dt><dd class="better">${q.keywords.length ? `<div class="keys">${q.keywords.map(esc).join('<i>→</i>')}</div>` : ''}${rich(q.better)}</dd>` : ''}
        <dt>面试前的准备</dt><dd>${q.prepared ? `资料库里有：${esc(q.prepared)}` : '资料库里没有准备过'}</dd></dl></details>`).join('')}</section>
    ${section('和资料对不上的说法', r.conflicts, (c) => `<div class="point"><p><b>面试时说</b>${esc(c.said)}</p><p><b>资料里是</b>${esc(c.fact)}</p></div>`)}
    ${section('表达习惯', r.delivery, (d) => `<div class="point"><p>${esc(d.point)}</p>${quote(d.quote)}</div>`)}
    ${section('讲得好的', r.strengths, (d) => `<div class="point"><p>${esc(d.point)}</p>${quote(d.quote)}</div>`)}`;
}

async function reviewPage(id) {
  let iv = await api('GET', `interviews/${id}`);
  let timer;
  let alive = true;
  leave = () => { alive = false; clearTimeout(timer); };
  document.title = `${iv.company} 复盘`;
  app.innerHTML = `${tabs('list')}<div class="page review">
    <header class="top"><button class="quiet" id="back">返回</button>
      <h1>${esc(iv.company)}　${esc(iv.role)}<small>面试复盘</small></h1></header>
    <section class="panel slot"><h2>面试录音文字稿</h2>
      <p>从腾讯会议、飞书妙记或讯飞听见导出文字，支持 docx、pdf、txt、md、srt、vtt。几轮面试可以分开上传。分析时，文字稿、简历、项目资料和资料库会发给你设置的大模型接口。</p>
      <ul></ul>${slotForm('文字稿', '.docx,.doc,.rtf,.pdf,.md,.txt,.srt,.vtt')}
      <p id="status" role="status"></p></section>
    <div id="result"></div></div>`;
  const records = () => iv.files.filter((f) => f.kind === 'record');
  let cur = records().findLast((f) => iv.reviews?.[f.id])?.id;
  const showResult = () => {
    const r = iv.reviews?.[cur];
    $('#result').innerHTML = r ? `<h2 class="which">${esc(records().find((f) => f.id === cur)?.name)}</h2>${reviewHtml(r)}` : '';
    $$('[data-level]').forEach((b) => {
      b.onclick = () => {
        $$('[data-level]').forEach((x) => x.setAttribute('aria-pressed', x === b));
        $$('[data-q]').forEach((q) => { q.hidden = b.dataset.level !== '全部' && q.dataset.q !== b.dataset.level; });
      };
    });
  };
  const draw = () => {
    const job = iv.reviewJob;
    const running = job?.state === 'running';
    $('.slot ul').innerHTML = records().map((f) => `<li><span title="${esc(f.name)}">${esc(f.name)}</span><small>${f.chars} 字</small>
      ${iv.reviews?.[f.id] ? `<button class="quiet" data-see="${f.id}" ${f.id === cur ? 'disabled' : ''}>${f.id === cur ? '正在查看' : '查看分析'}</button>` : ''}
      <button data-run="${f.id}" class="${iv.reviews?.[f.id] ? '' : 'primary'}" ${running ? 'disabled' : ''}>${iv.reviews?.[f.id] ? '重新分析' : '开始分析'}</button>
      <button class="quiet" data-rm="${f.id}" ${running ? 'disabled' : ''} aria-label="移除 ${esc(f.name)}">移除</button></li>`).join('');
    const status = $('#status');
    status.className = job?.state === 'error' ? 'err' : '';
    status.textContent = running ? `正在分析，通常需要一两分钟${job.chars ? `，已写 ${job.chars} 字` : ''}。可以离开这个页面，不要关闭程序。` : job?.state === 'error' ? job.error : '';
    $$('[data-see]').forEach((b) => { b.onclick = () => { cur = b.dataset.see; draw(); showResult(); }; });
    $$('[data-run]').forEach((b) => {
      b.onclick = act(async () => {
        if (iv.reviews?.[b.dataset.run] && !confirm('重新分析会替换这份文字稿现在的分析结果。继续？')) return;
        iv = await api('POST', `interviews/${id}/review/${b.dataset.run}`);
        draw();
        poll();
      });
    });
    $$('[data-rm]').forEach((b) => {
      b.onclick = act(async () => {
        if (!confirm('移除这份文字稿和它的分析结果？移除后不能恢复。')) return;
        iv = await api('DELETE', `interviews/${id}/files/${b.dataset.rm}`);
        if (cur === b.dataset.rm) cur = records().findLast((f) => iv.reviews?.[f.id])?.id;
        draw();
        showResult();
      });
    });
  };
  const poll = () => {
    clearTimeout(timer);
    if (!alive || iv.reviewJob?.state !== 'running') return;
    timer = setTimeout(async () => {
      try {
        const next = await api('GET', `interviews/${id}`);
        if (!alive) return;
        iv = next;
        if (iv.reviewJob?.state === 'done') { cur = iv.reviewJob.fileId; showResult(); toast('复盘已完成'); }
        draw();
      } catch (e) { toast(e.message); }
      poll();
    }, 1500);
  };
  bindSlot($('.slot'), '文字稿', async (files) => {
    for (const f of files) {
      try { iv = await api('POST', `interviews/${id}/files?kind=record&name=${encodeURIComponent(f.name)}`, f); } catch (e) { toast(`${f.name}：${e.message}`); }
      if (!alive) return;
      draw();
    }
  });
  $('#back').onclick = () => go('#/');
  draw();
  showResult();
  poll();
}

/* ---------- 面试窗口 ---------- */
// 资料库在单独的窗口里靠右打开，屏幕左边留给会议软件自己的窗口。
const SIDE = 'interview-library';
const IS_SIDE = window.name === SIDE;
let sideWindow;
function enter(id) {
  const { availLeft = 0, availTop = 0, availWidth, availHeight } = screen;
  const width = Math.round(Math.min(availWidth, Math.max(480, Number(localStorage.getItem('sideWidth')) || availWidth * 0.55)));
  const w = window.open(`/?t=${Date.now()}#/interview/${id}`, SIDE, `popup,width=${width},height=${availHeight},left=${availLeft + availWidth - width},top=${availTop}`);
  sideWindow = w;
  if (w) { w.focus(); go(`#/side/${id}`); } else {
    go(`#/interview/${id}`);
    toast('浏览器拦截了新窗口，先在这里打开。允许 localhost 的弹出窗口后，可以靠右打开');
  }
}
function sidePage(id) {
  document.title = '面试资料台';
  app.innerHTML = `${tabs('list')}<div class="page narrow"><section class="panel guide">
    <h1>资料库已经在屏幕右边打开</h1>
    <ol><li>把腾讯会议的会议窗口拖到屏幕左边的空位。</li>
      <li>把现在这个浏览器窗口最小化，免得挡住会议。</li></ol>
    <p>资料库窗口的左边缘可以拖动，下次会按这个宽度打开。</p>
    <div class="acts"><button id="again">重新打开资料库</button><button class="quiet" id="back">返回准备资料</button>
      <button class="primary" id="end">结束面试，去复盘</button></div></section></div>`;
  $('#end').onclick = () => { sideWindow?.close(); go(`#/review/${id}`); };
  $('#again').onclick = () => enter(id);
  $('#back').onclick = () => go(`#/prepare/${id}`);
}

/* ---------- 面试中 ---------- */
function rich(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return String(text).split(/\n\s*\n/).filter((b) => b.trim()).map((block) => {
    const lines = block.trim().split('\n');
    return lines.every((l) => /^\s*[-•]\s+/.test(l))
      ? `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`
      : `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

async function interviewPage(id) {
  const iv = await api('GET', `interviews/${id}`);
  if (!iv.library) return go(`#/prepare/${id}`);
  const lib = iv.library;
  // 没有内容的知识方向和英文页不显示
  const nav = NAV.filter((s) => !s.optional || lib[s.leaves[0].id].items.length).map((s) => ({ ...s, leaves: s.leaves.filter((l, i) => l.title || i === 0 || lib[l.id].items.length) }));
  document.title = `${iv.company} 面试`;
  const leaves = nav.flatMap((s) => s.leaves.map((l) => ({ ...l, section: s.title, name: l.title ?? (s.leaves.length > 1 ? lib[l.id].title || '未命名' : s.title) })));
  let cur = 'jd';
  let editing = false;
  let allOpen = false;
  let size = Number(localStorage.getItem('size')) || 17;

  app.innerHTML = `<div class="desk">
    <section class="lib" aria-label="资料库">
      <div class="tools"><button class="quiet" id="exit">退出</button>
        <input class="find" type="search" placeholder="搜问题或关键词，按 /" aria-label="搜索资料库">
        <button class="quiet" id="small" aria-label="缩小文字">A−</button><button class="quiet" id="big" aria-label="放大文字">A+</button>
        <button class="quiet" id="open">全部展开</button><button class="quiet" id="edit">编辑</button>${IS_SIDE ? '' : '<button class="quiet" id="side">靠右打开</button>'}
        <div class="hits" hidden></div></div>
      <nav aria-label="资料导航">${nav.map((s, i) => {
        const kbd = `<kbd>${i + 1}</kbd>`;
        const head = `<button class="sec" data-leaf="${s.leaves[0].id}" data-sec="${i}">${s.title}${kbd}</button>`;
        return s.leaves.length === 1 ? `<section class="single">${head}</section>`
          : `<section>${head}<div class="leaves">${s.leaves.map((l) => `<button data-leaf="${l.id}">${esc(leaves.find((x) => x.id === l.id).name)}</button>`).join('')}</div></section>`;
      }).join('')}<button id="end">结束面试，去复盘</button></nav>
      <main class="body" tabindex="-1"></main></section></div>`;
  const desk = $('.desk');
  const body = $('.body');
  const find = $('.find');
  const hits = $('.hits');

  /* 保存 */
  let saveTimer;
  let dirty = false;
  const flush = async () => {
    clearTimeout(saveTimer);
    if (!dirty) return;
    dirty = false;
    try { await api('PATCH', `interviews/${id}`, { library: lib, libraryId: iv.libraryId }); } catch (e) { dirty = true; toast(`没有保存成功：${e.message}`); }
  };
  const changed = () => { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 600); };

  /* 内容 */
  const viewItem = (it, open) => `<details class="item" ${open ? 'open' : ''}><summary><h3>${esc(it.q)}</h3>
    ${it.keywords.length ? `<div class="keys">${it.keywords.map(esc).join('<i>→</i>')}</div>` : ''}</summary>
    <div class="script">${rich(it.script)}</div>
    ${it.source ? `<div class="src">依据：${esc(it.source)}</div>` : ''}</details>`;
  const editItem = (it, i) => `<div class="edit" data-i="${i}">
    <label>问题<input data-f="q" value="${esc(it.q)}"></label>
    <label>记忆点，用 / 分隔<input data-f="keywords" value="${esc(it.keywords.join(' / '))}"></label>
    <label>口播稿<textarea data-f="script" rows="${Math.min(18, Math.max(5, Math.ceil(it.script.length / 38)))}">${esc(it.script)}</textarea></label>
    <div class="acts"><button class="quiet" data-up ${i ? '' : 'disabled'}>上移</button><button class="quiet" data-drop>删除这一题</button></div></div>`;
  function show(leafId, openAt = 0) {
    cur = leafId;
    const page = lib[cur];
    const leaf = leaves.find((l) => l.id === cur);
    $$('nav [data-leaf]').forEach((b) => {
      const alone = b.dataset.sec === undefined || nav[b.dataset.sec].leaves.length === 1;
      b.toggleAttribute('aria-current', alone && b.dataset.leaf === cur);
      b.classList.toggle('in', !alone && nav[b.dataset.sec].leaves.some((l) => l.id === cur));
    });
    $('nav [aria-current]')?.scrollIntoView({ block: 'nearest' });
    const title = cur === 'jd' ? `${iv.company}　${iv.role}` : leaf.name === leaf.section ? leaf.section : `${leaf.section}：${leaf.name}`;
    body.innerHTML = `<h1>${esc(title)}</h1>
      ${page.cards.length && !editing ? `<div class="cards" style="--n:${Math.min(4, page.cards.length)}">${page.cards.slice(0, 4).map((c) => `<div class="card"><b>${esc(c.label)}</b><span>${esc(c.text)}</span></div>`).join('')}</div>` : ''}
      ${page.items.map((it, i) => (editing ? editItem(it, i) : viewItem(it, allOpen || cur === 'jd' || cur === 'ask' || i === openAt))).join('')}
      ${editing ? '<button id="add">加一题</button>' : page.items.length ? '' : '<p class="empty">这一页还没有内容，可以点“编辑”自己加。</p>'}`;
    body.scrollTop = 0;
    if (openAt) $$('.item')[openAt]?.scrollIntoView({ block: 'start' });
    if (editing) bindEdit(page);
  }
  function bindEdit(page) {
    for (const el of $$('.edit')) {
      const i = Number(el.dataset.i);
      $$('[data-f]', el).forEach((f) => {
        f.oninput = () => {
          page.items[i][f.dataset.f] = f.dataset.f === 'keywords' ? f.value.split('/').map((s) => s.trim()).filter(Boolean) : f.value;
          changed();
        };
      });
      $('[data-up]', el).onclick = () => { page.items.splice(i - 1, 0, page.items.splice(i, 1)[0]); changed(); show(cur); };
      $('[data-drop]', el).onclick = () => { if (confirm('删除这一题？')) { page.items.splice(i, 1); changed(); show(cur); } };
    }
    $('#add').onclick = () => {
      page.items.push({ q: '', keywords: [], script: '', source: '本人填写' });
      changed();
      show(cur);
      $$('.edit').at(-1).scrollIntoView();
      $('input', $$('.edit').at(-1)).focus();
    };
  }
  $$('nav [data-leaf]').forEach((b) => { b.onclick = () => show(b.dataset.leaf); });

  /* 搜索 */
  let found = [];
  let at = 0;
  const drawHits = () => {
    hits.innerHTML = found.length ? found.map((h, i) => `<button class="${i === at ? 'cur' : ''}" data-n="${i}"><small>${esc(h.name)}</small>${esc(h.q)}</button>`).join('') : '<p>没有找到</p>';
    $$('button', hits).forEach((b) => { b.onclick = () => pick(Number(b.dataset.n)); });
  };
  const closeFind = () => { find.value = ''; hits.hidden = true; find.blur(); };
  const pick = (n) => { const h = found[n]; if (h) { closeFind(); show(h.leaf, h.i); } };
  find.oninput = () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits.hidden = !words.length;
    at = 0;
    found = leaves.flatMap((l) => lib[l.id].items.map((it, i) => {
      const head = `${it.q} ${it.keywords.join(' ')} ${l.section} ${l.name}`.toLowerCase();
      const full = `${head} ${it.script.toLowerCase()}`;
      if (!words.every((w) => full.includes(w))) return null;
      return { leaf: l.id, name: l.name, i, q: it.q, score: words.filter((w) => head.includes(w)).length };
    })).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 12);
    if (words.length) drawHits();
  };
  find.onkeydown = (e) => {
    if (e.isComposing) return; // 中文输入法选词时的回车不算
    if (e.key === 'Enter') pick(at);
    else if (e.key === 'Escape') closeFind();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      at = Math.max(0, Math.min(found.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      drawHits();
      $('.cur', hits)?.scrollIntoView({ block: 'nearest' });
    }
  };

  /* 快捷键 */
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea')) return;
    if (e.key === '/') { e.preventDefault(); find.focus(); }
    const sec = nav[Number(e.key) - 1];
    if (sec) {
      // 同一个数字连按，在二级页之间轮换
      const i = sec.leaves.findIndex((l) => l.id === cur);
      show(sec.leaves[(i + 1) % sec.leaves.length].id);
    }
  };
  document.addEventListener('keydown', onKey);

  /* 工具栏 */
  const setSize = (n) => { size = Math.max(13, Math.min(28, n)); localStorage.setItem('size', size); desk.style.setProperty('--size', `${size}px`); };
  setSize(size);
  $('#small').onclick = () => setSize(size - 1);
  $('#big').onclick = () => setSize(size + 1);
  $('#open').onclick = (e) => { allOpen = !allOpen; e.target.textContent = allOpen ? '全部收起' : '全部展开'; e.target.classList.toggle('on', allOpen); show(cur, allOpen ? 0 : -1); };
  $('#edit').onclick = (e) => { editing = !editing; e.target.textContent = editing ? '完成编辑' : '编辑'; e.target.classList.toggle('on', editing); if (!editing) flush(); show(cur); };
  if (!IS_SIDE) $('#side').onclick = () => enter(id);
  $('#exit').onclick = async () => { await flush(); if (IS_SIDE) window.close(); else go(`#/prepare/${id}`); };

  // 关掉资料库窗口，让原来的窗口跳到复盘页；原来的窗口已经关了，就在这里打开
  $('#end').onclick = async () => {
    if (!confirm('结束面试？资料库会关闭，然后进入复盘。')) return;
    await flush();
    if (dirty) return;
    const main = IS_SIDE && window.opener && !window.opener.closed ? window.opener : null;
    if (!main) return go(`#/review/${id}`);
    main.location.href = `/?t=${Date.now()}#/review/${id}`; // 整页重新加载，原窗口开着旧版页面也能打开复盘
    main.focus();
    window.close();
  };

  const onUnload = (e) => { if (dirty) e.preventDefault(); };
  // 记住拖好的宽度，下次照这个宽度打开
  const onResize = () => { if (IS_SIDE) localStorage.setItem('sideWidth', window.outerWidth); };
  window.addEventListener('beforeunload', onUnload);
  window.addEventListener('resize', onResize);
  leave = () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('beforeunload', onUnload);
    window.removeEventListener('resize', onResize);
    flush();
  };
  show(cur);
}

window.addEventListener('hashchange', route);
route();
