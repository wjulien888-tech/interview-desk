import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as store from './lib/store.js';
import { extract } from './lib/extract.js';
import { DEFAULT_MODEL, explain, stepsOf, STEPS, generate, manualPrompt, testConnection } from './lib/generate.js';
import { review } from './lib/review.js';
import { Library, NAV, parseReply } from './lib/schema.js';

const PORT = Number(process.env.PORT || 4860);
const PUBLIC = path.join(import.meta.dirname, 'public');
const KINDS = ['jd', 'posts', 'resume', 'project', 'record']; // record：面试录音文字稿，只用于复盘
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const jobs = new Map(); // 面试 id -> { state, steps, error }
const reviewing = new Map(); // 面试 id -> { state, fileId, chars, error }

const fail = (status, message) => Object.assign(new Error(message), { status });

async function readBody(req, limit = 30 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw fail(413, '文件超过 30 MB');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
const readJson = async (req) => {
  try { return JSON.parse((await readBody(req)).toString('utf8')); } catch (e) { throw e.status ? e : fail(400, '请求格式不对'); }
};
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

const view = (iv) => ({
  ...iv,
  files: iv.files.map(({ text, stored, ...f }) => ({ ...f, chars: text?.length ?? 0 })),
  job: jobs.get(iv.id) ?? null,
  reviewJob: reviewing.get(iv.id) ?? null,
});

async function addFile(id, kind, name, buffer) {
  if (!KINDS.includes(kind)) throw fail(400, '资料类别不对');
  const fid = randomUUID();
  const stored = fid + path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const dir = path.join(store.dirOf(id), 'files');
  await store.get(id);
  await fs.mkdir(dir, { recursive: true });
  const full = path.join(dir, stored);
  await fs.writeFile(full, buffer, { mode: 0o600 });
  let parsed;
  try {
    parsed = await extract(name, buffer, full);
    if (kind === 'record' && parsed.type !== 'text') throw new Error('复盘需要文字稿，图片读不了。请从会议软件导出文字');
  } catch (e) {
    await fs.rm(full, { force: true });
    throw fail(422, e.message);
  }
  const materialId = store.REUSABLE.includes(kind) ? (await store.addMaterial({ kind, name, buffer, ...parsed })).id : undefined;
  let same = false;
  const iv = await store.update(id, (iv) => {
    same = Boolean(materialId) && iv.files.some((f) => f.materialId === materialId);
    if (!same) iv.files.push({ id: fid, kind, name, stored, ...parsed, materialId });
  });
  if (same) await fs.rm(full, { force: true }); // 这场面试里已经有同一份
  return iv;
}

function startJob(iv, part) {
  if (part !== 'all' && !iv.library) throw fail(400, '还没有资料库，请先生成一次');
  if (jobs.get(iv.id)?.state === 'running') throw fail(409, '正在生成，请稍候');
  for (const [kind, label] of [['jd', '岗位 JD'], ['resume', '简历']]) {
    if (!iv.files.some((f) => f.kind === kind)) throw fail(400, `还缺${label}`);
  }
  const job = {
    state: 'running',
    steps: stepsOf(part, iv).map((title) => ({ title, state: 'waiting', chars: 0 })),
  };
  jobs.set(iv.id, job);
  generate(iv, job.steps, part)
    // 只更新部分板块时，合并到最新的资料库，保留生成期间的编辑
    .then((library) => store.setLibrary(iv.id, part === 'all' ? library : (now) => ({ ...now, ...library }), 'api'))
    .then(() => { job.state = 'done'; })
    .catch((e) => { console.error(e); job.state = 'error'; job.error = explain(e); });
}

function startReview(iv, fileId) {
  const file = iv.files.find((f) => f.id === fileId && f.kind === 'record');
  if (!file) throw fail(404, '找不到这份文字稿');
  if (reviewing.get(iv.id)?.state === 'running') throw fail(409, '正在分析，请稍候');
  const job = { state: 'running', fileId, chars: 0 };
  reviewing.set(iv.id, job);
  review(iv, file.text, (n) => { job.chars = n; })
    .then((result) => store.update(iv.id, (now) => {
      // 分析期间文字稿被移除，就不再保存结果
      if (now.files.some((f) => f.id === fileId)) now.reviews = { ...now.reviews, [fileId]: { ...result, at: new Date().toISOString() } };
    }))
    .then(() => { job.state = 'done'; })
    .catch((e) => { console.error(e); job.state = 'error'; job.error = explain(e).replace('，或改用手动模式', ''); }); // 复盘没有手动模式
}

const PROVIDERS = ['claude', 'openai', 'anthropic'];
const publicSettings = async () => {
  const { apiKey, ...s } = await store.getSettings();
  return { provider: 'claude', model: '', baseURL: '', maxTokens: null, ...s, hasKey: Boolean(apiKey), envKey: Boolean(process.env.ANTHROPIC_API_KEY), defaultModel: DEFAULT_MODEL };
};

async function saveSettings(b) {
  const old = await store.getSettings();
  const provider = b.provider;
  if (!PROVIDERS.includes(provider)) throw fail(400, '请选择接口类型');
  const s = { provider, model: str(b.model), baseURL: provider === 'claude' ? '' : str(b.baseURL, 500) };
  if (provider !== 'claude') {
    if (!/^https?:\/\//.test(s.baseURL) || !URL.canParse(s.baseURL)) throw fail(400, '请填写接口地址，以 https:// 开头');
    if (!s.model) throw fail(400, '请填写模型名称');
  }
  if (str(b.maxTokens)) {
    s.maxTokens = Number(b.maxTokens);
    if (!Number.isInteger(s.maxTokens) || s.maxTokens < 1) throw fail(400, '单次最长输出要填正整数');
  }
  const key = str(b.apiKey, 1000);
  // 旧 Key 只发给原来那家，换了服务商或域名就要重新填。
  const site = (x) => (x.baseURL ? new URL(x.baseURL).origin : 'claude');
  if (key) s.apiKey = key;
  else if (old.apiKey && site(old) === site(s)) s.apiKey = old.apiKey;
  else if (old.apiKey || provider !== 'claude') throw fail(400, old.apiKey ? '换了服务商，请重新填写 API Key' : '请填写 API Key');
  await store.saveSettings(s);
}

async function api(req, url) {
  const [, , root, id, action, sub] = url.pathname.split('/');
  const route = `${req.method} ${root}${id ? '/:id' : ''}${action ? `/${action}` : ''}${sub ? '/:sub' : ''}`;
  switch (route) {
    case 'GET nav': return NAV;
    case 'GET settings': return publicSettings();
    case 'PUT settings':
      await saveSettings(await readJson(req));
      return publicSettings();
    case 'POST settings/:id':
      if (id !== 'test') throw fail(404, '没有这个接口');
      return testConnection();
    case 'DELETE settings/:id': {
      if (id !== 'key') throw fail(404, '没有这个接口');
      const { apiKey, ...rest } = await store.getSettings();
      await store.saveSettings(rest);
      return publicSettings();
    }
    case 'GET materials':
      return (await store.materials()).map(({ text, stored, hash, ...m }) => ({ ...m, chars: text?.length ?? 0 }));
    case 'DELETE materials/:id':
      await store.removeMaterial(id);
      return {};
    case 'GET interviews':
      return (await store.list()).map(({ library, files, reviews, ...iv }) => ({ ...iv, ready: Boolean(library), fileCount: files.filter((f) => f.kind !== 'record').length }));
    case 'POST interviews': {
      const b = await readJson(req);
      if (!str(b.company) || !str(b.role)) throw fail(400, '请填写公司和岗位');
      return store.create({ company: str(b.company), role: str(b.role), time: str(b.time, 40) });
    }
    case 'GET interviews/:id': return view(await store.get(id));
    case 'PATCH interviews/:id': {
      const b = await readJson(req);
      let library;
      if (b.library) {
        const r = Library.safeParse(b.library);
        if (!r.success) throw fail(400, '资料库格式不对');
        library = r.data;
      }
      return view(await store.update(id, (iv) => {
        if (library && b.libraryId !== iv.libraryId) throw fail(409, '资料库已经重新生成，请刷新页面');
        for (const k of ['company', 'role', 'time']) if (k in b) iv[k] = str(b[k]) || (k === 'time' ? '' : iv[k]);
        if (library) iv.library = library;
        if ('english' in b) iv.english = b.english === true;
      }));
    }
    case 'DELETE interviews/:id':
      if ([jobs, reviewing].some((m) => m.get(id)?.state === 'running')) throw fail(409, '正在生成或分析，完成后再删除');
      await store.trash(id);
      return {};
    case 'POST interviews/:id/files': {
      const name = path.basename(str(url.searchParams.get('name')) || '未命名.txt');
      return view(await addFile(id, url.searchParams.get('kind'), name, await readBody(req)));
    }
    case 'DELETE interviews/:id/files/:sub': {
      let stored;
      const iv = await store.update(id, (iv) => {
        stored = iv.files.find((f) => f.id === sub)?.stored;
        iv.files = iv.files.filter((f) => f.id !== sub);
        if (iv.reviews) delete iv.reviews[sub];
      });
      if (stored) await fs.rm(path.join(store.dirOf(id), 'files', stored), { force: true });
      return view(iv);
    }
    case 'POST interviews/:id/materials/:sub': return view(await store.useMaterial(id, sub));
    case 'POST interviews/:id/generate': {
      const iv = await store.get(id);
      const part = url.searchParams.get('part') ?? 'all';
      if (!Object.hasOwn(STEPS, part)) throw fail(400, '没有这种生成方式');
      startJob(iv, part);
      return view(iv);
    }
    case 'POST interviews/:id/review/:sub': {
      const iv = await store.get(id);
      startReview(iv, sub);
      return view(iv);
    }
    case 'GET interviews/:id/prompt': {
      const iv = await store.get(id);
      return { prompt: manualPrompt(iv), images: iv.files.filter((f) => f.type === 'image').map((f) => f.name) };
    }
    case 'POST interviews/:id/import': {
      if (jobs.get(id)?.state === 'running') throw fail(409, '正在自动生成，完成后再导入');
      let library;
      try { library = parseReply(Library, String((await readJson(req)).text ?? '')); } catch (e) { throw fail(422, e.message); }
      jobs.delete(id);
      return view(await store.setLibrary(id, library, 'manual'));
    }
    default: throw fail(404, '没有这个接口');
  }
}

async function serveStatic(url, res) {
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) throw fail(404, '找不到页面');
  const body = await fs.readFile(file).catch(() => { throw fail(404, '找不到页面'); });
  res.writeHead(200, { 'Content-Type': `${MIME[path.extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-cache' });
  res.end(body);
}

export const server = http.createServer(async (req, res) => {
  try {
    // 只接受本机页面的请求，其他网站不能读写这里的简历。
    const port = server.address().port;
    const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
    const { host, origin } = req.headers;
    if (!hosts.includes(host) || (origin && !hosts.includes(origin.replace(/^http:\/\//, '')))) throw fail(403, '只允许本机访问');
    const url = new URL(req.url, `http://${host}`);
    if (!url.pathname.startsWith('/api/')) return await serveStatic(url, res);
    const out = JSON.stringify(await api(req, url));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(out);
  } catch (e) {
    if (!e.status) console.error(e);
    res.writeHead(e.status ?? 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: e.status ? e.message : '程序出错了，请看终端里的日志' }));
  }
});

if (process.argv[1] === import.meta.filename) {
  server.listen(PORT, '127.0.0.1', () => console.log(`面试资料台已启动：http://localhost:${PORT}`));
}
