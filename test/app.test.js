import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

process.env.INTERVIEW_DATA = await fs.mkdtemp(path.join(os.tmpdir(), 'interview-'));
const { server } = await import('../server.js');
const { DEEPSEEK, RETRY } = await import('../lib/generate.js');
const { LEAF_IDS, Library } = await import('../lib/schema.js');

const leaf = (title) => ({ title, cards: [], items: [{ q: `${title}问题`, keywords: ['甲'], script: '讲稿', caution: '', source: 'JD' }] });
const library = Object.fromEntries(LEAF_IDS.map((id) => [id, leaf(id)]));

const line = { point: '点', quote: '我做过储能' };
const reviewed = {
  summary: '总评', priorities: [{ title: '改', why: '因', how: '法' }], strengths: [line], delivery: [{ point: '绕', quote: '编造的原话' }], conflicts: [],
  questions: [{ q: '做过什么？', level: '薄弱', answer: '答', quote: '我做过储能……还有调度', good: '', problems: ['短'], prepared: '', keywords: ['甲'], better: '改进稿' }],
};

// 假的模型接口：兼容模式，记录请求，按提示词里的 Schema 返回对应的页面。
const seen = [];
const hits = [];
let mode = 'ok';
let drops = 0;
const fake = http.createServer(async (req, res) => {
  let raw = '';
  for await (const c of req) raw += c;
  const body = JSON.parse(raw);
  seen.push(body);
  hits.push({ url: req.url, headers: req.headers });
  if (drops > 0) { drops--; res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': keep-alive\n\n'); return setTimeout(() => res.destroy(), 10); }
  if (mode === 'html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<!doctype html><p>官网首页</p>');
  }
  if (mode === '401') {
    res.writeHead(401, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bad key' } }));
  }
  const career = JSON.stringify(body.messages).includes('职业规划类问题，1 到 2 题');
  const out = career ? { intro: library.intro, behave: library.behave, intern: library.intern, research: library.research, works: library.works, career: leaf('规划').items } : { ...library, outline: [] };
  const text = JSON.stringify(JSON.stringify(body.messages).includes('<transcript>') ? reviewed : out);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  if (body.tools) {
    const last = { content: '', annotations: [{ type: 'url_citation', url_citation: { url: 'https://gw.example/annual', title: '年报' } }] };
    return res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: '公司简报正文' } }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: last, finish_reason: 'stop' }] })}\n\n`);
  }
  if (req.url.endsWith('/chat/completions')) {
    // 按字节切开发送，确认汉字和换行被切断也能拼回来
    const chunk = (delta, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`;
    const all = Buffer.from(chunk({ content: '<think>想一想 {}</think>' }) + chunk({ content: text }) + chunk({}, mode === 'cut' ? 'length' : 'stop') + 'data: [DONE]\n\n');
    for (let i = 0; i < all.length; i += 1001) { res.write(all.subarray(i, i + 1001)); await new Promise((r) => setImmediate(r)); }
    return res.end();
  }
  const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
  ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
  ev('content_block_stop', { index: 0 });
  ev('message_delta', { delta: { stop_reason: mode === 'cut' ? 'max_tokens' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } });
  ev('message_stop', {});
  res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/api/`;
test.after(async () => { server.close(); fake.close(); await fs.rm(process.env.INTERVIEW_DATA, { recursive: true }); });

const call = async (method, url, body, headers) => {
  const res = await fetch(base + url, { method, headers, body: typeof body === 'string' || body instanceof Uint8Array ? body : body && JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const fresh = async () => {
  const { data } = await call('POST', 'interviews', { company: '甲公司', role: '产品' });
  await call('POST', `interviews/${data.id}/files?kind=jd&name=jd.txt`, 'JD 正文');
  await call('POST', `interviews/${data.id}/files?kind=resume&name=cv.md`, '简历正文');
  return data.id;
};
const finish = async (id) => {
  for (let i = 0; i < 100; i++) {
    const { data } = await call('GET', `interviews/${id}`);
    if (data.job.state !== 'running') return data;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error('超时');
};

test('缺 JD 或简历时不能生成', async () => {
  const { data } = await call('POST', 'interviews', { company: '甲', role: '乙' });
  const r = await call('POST', `interviews/${data.id}/generate`);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /岗位 JD/);
});

test('自动生成：资料送达模型，职业规划并入动机页', async () => {
  await call('PUT', 'settings', { provider: 'anthropic', apiKey: 'k', model: 'm1', baseURL: `http://127.0.0.1:${fake.address().port}` });
  const id = await fresh();
  await call('POST', `interviews/${id}/generate`);
  const iv = await finish(id);
  assert.equal(iv.job.state, 'done', iv.job.error);
  assert.deepEqual(iv.job.steps.map((s) => s.state), ['skipped', 'done', 'done', 'done', 'done']);
  assert.ok(iv.library.motive.items.some((i) => i.q === '规划问题'));
  assert.equal(seen.length, 4);
  assert.ok(seen.every((b) => b.model === 'm1' && JSON.stringify(b).includes('简历正文') && JSON.stringify(b).includes('JD 正文')));
  assert.equal(JSON.stringify((await call('GET', 'settings')).data).includes('"k"'), false);
});

test('接口报错和截断都有明确提示，旧资料库保留', async () => {
  const id = await fresh();
  await call('POST', `interviews/${id}/import`, { text: JSON.stringify(library) });
  mode = '401';
  await call('POST', `interviews/${id}/generate`);
  let iv = await finish(id);
  assert.match(iv.job.error, /API Key 无效/);
  mode = 'cut';
  await call('POST', `interviews/${id}/generate`);
  iv = await finish(id);
  mode = 'ok';
  assert.match(iv.job.error, /截断/);
  assert.ok(iv.library);
});

test('手动导入：接受代码块，拒绝缺页的回答', async () => {
  const id = await fresh();
  const { data } = await call('GET', `interviews/${id}/prompt`);
  assert.match(data.prompt, /简历正文/);
  assert.equal((await call('POST', `interviews/${id}/import`, { text: `好的\n\`\`\`json\n${JSON.stringify(library)}\n\`\`\`` })).status, 200);
  const { intro, ...partial } = library;
  const bad = await call('POST', `interviews/${id}/import`, { text: JSON.stringify(partial) });
  assert.equal(bad.status, 422);
  assert.match(bad.data.error, /intro/);
});

test('旧页面的编辑不会盖掉新资料库', async () => {
  const id = await fresh();
  const a = (await call('POST', `interviews/${id}/import`, { text: JSON.stringify(library) })).data;
  const ok = await call('PATCH', `interviews/${id}`, { library, libraryId: a.libraryId });
  assert.equal(ok.status, 200);
  await call('POST', `interviews/${id}/import`, { text: JSON.stringify(library) });
  assert.equal((await call('PATCH', `interviews/${id}`, { library, libraryId: a.libraryId })).status, 409);
});

test('简历和项目资料：上传一次，之后的面试勾选；去重；删除互不影响', async () => {
  const first = await fresh();
  const resume = async () => (await call('GET', 'materials')).data.filter((m) => m.name === 'cv.md');
  assert.equal((await resume()).length, 1); // 之前的测试传过同样的内容，只留一份
  const [m] = await resume();
  assert.equal('text' in m || 'hash' in m, false);
  await call('POST', `interviews/${first}/files?kind=resume&name=again.md`, '简历正文');
  assert.equal((await call('GET', `interviews/${first}`)).data.files.filter((f) => f.kind === 'resume').length, 1);

  const id = (await call('POST', 'interviews', { company: '新', role: '岗' })).data.id;
  await call('POST', `interviews/${id}/materials/${m.id}`);
  const { data } = await call('POST', `interviews/${id}/materials/${m.id}`);
  assert.deepEqual(data.files.map((f) => [f.kind, f.chars, f.materialId]), [['resume', 4, m.id]]);
  await call('DELETE', `interviews/${id}/files/${data.files[0].id}`); // 取消勾选
  assert.equal((await resume()).length, 1);
  await call('POST', `interviews/${id}/materials/${m.id}`);

  await call('DELETE', `interviews/${first}`);
  assert.equal((await call('GET', `interviews/${first}`)).status, 404);
  assert.ok((await fs.readdir(path.join(process.env.INTERVIEW_DATA, 'trash')))[0].startsWith(first));
  assert.equal((await resume()).length, 1);
  await call('DELETE', `materials/${m.id}`);
  assert.equal((await resume()).length, 0);
  assert.equal((await call('GET', `interviews/${id}`)).data.files.length, 1);
  assert.equal((await call('POST', `interviews/${id}/materials/${m.id}`)).status, 404);
});

test('早先上传的文件自动编入清单', async () => {
  const id = await fresh();
  const file = path.join(process.env.INTERVIEW_DATA, 'interviews', id, 'interview.json');
  await call('POST', `interviews/${id}/files?kind=project&name=old.txt`, '旧项目资料');
  const iv = JSON.parse(await fs.readFile(file, 'utf8'));
  const m = iv.files.at(-1).materialId;
  for (const f of iv.files) delete f.materialId;
  await fs.writeFile(file, JSON.stringify(iv));
  await call('DELETE', `materials/${m}`);
  const { data } = await call('GET', 'materials');
  const old = data.find((x) => x.name === 'old.txt');
  assert.ok(old);
  assert.equal((await call('GET', `interviews/${id}`)).data.files.at(-1).materialId, old.id);
});

test('拒绝其他网站的请求和不支持的文件', async () => {
  assert.equal((await call('GET', 'interviews', undefined, { origin: 'https://evil.example' })).status, 403);
  const id = await fresh();
  assert.equal((await call('POST', `interviews/${id}/files?kind=jd&name=a.zip`, 'x')).status, 422);
  assert.equal((await call('POST', `interviews/${id}/files?kind=jd&name=a.pdf`, 'not a pdf')).status, 422);
});

test('Schema 能转成官方结构化输出格式', async () => {
  const { zodOutputFormat } = await import('@anthropic-ai/sdk/helpers/zod');
  assert.equal(zodOutputFormat(Library).type, 'json_schema');
});

test('OpenAI 兼容接口：测试连接、生成、图片、截断', async () => {
  const origin = `http://127.0.0.1:${fake.address().port}`;
  const put = await call('PUT', 'settings', { provider: 'openai', apiKey: 'k2', model: 'm2', baseURL: `${origin}/v1/chat/completions`, maxTokens: '8000' });
  assert.equal(put.status, 200, put.data.error);
  hits.length = seen.length = 0;
  const ping = (await call('POST', 'settings/test')).data;
  assert.equal(ping.ok, true, ping.error);
  assert.equal(hits[0].url, '/v1/chat/completions');
  assert.equal(hits[0].headers.authorization, 'Bearer k2');
  const id = await fresh();
  await call('POST', `interviews/${id}/files?kind=jd&name=a.png`, new Uint8Array([137, 80, 78, 71]));
  await call('POST', `interviews/${id}/generate`);
  let iv = await finish(id);
  assert.equal(iv.job.state, 'done', iv.job.error);
  const last = seen.at(-1);
  assert.equal(last.model, 'm2');
  assert.equal(last.max_tokens, 8000);
  assert.equal(last.messages[0].role, 'system');
  assert.ok(last.messages[1].content.some((p) => p.type === 'image_url' && p.image_url.url.startsWith('data:image/png;base64,')));
  mode = 'cut';
  await call('POST', `interviews/${id}/generate`);
  iv = await finish(id);
  mode = 'ok';
  assert.match(iv.job.error, /单次最长输出/);
});

test('测试连接：两种兼容格式都能认出错误地址和错误 Key', async () => {
  const origin = `http://127.0.0.1:${fake.address().port}`;
  for (const provider of ['openai', 'anthropic']) {
    await call('PUT', 'settings', { provider, apiKey: 'k3', model: 'm', baseURL: `${origin}/v1/` });
    hits.length = 0;
    assert.equal((await call('POST', 'settings/test')).data.ok, true);
    assert.equal(hits[0].url, provider === 'openai' ? '/v1/chat/completions' : '/v1/messages');
    assert.equal(hits[0].headers.authorization, 'Bearer k3');
    mode = 'html';
    assert.match((await call('POST', 'settings/test')).data.error, /不是模型接口/);
    mode = '401';
    assert.match((await call('POST', 'settings/test')).data.error, /API Key 无效/);
    mode = 'ok';
  }
  await call('PUT', 'settings', { provider: 'openai', apiKey: 'k3', model: 'm', baseURL: 'http://127.0.0.1:1/v1' });
  assert.match((await call('POST', 'settings/test')).data.error, /连不上/);
});

test('API 设置：缺项被拒，旧 Key 不会发给新服务商', async () => {
  const ok = { provider: 'openai', apiKey: 'secret-key', model: 'm', baseURL: 'https://a.example/v1' };
  for (const k of ['model', 'baseURL']) assert.equal((await call('PUT', 'settings', { ...ok, [k]: '' })).status, 400);
  assert.equal((await call('PUT', 'settings', ok)).status, 200);
  const { apiKey, ...noKey } = ok;
  assert.equal((await call('PUT', 'settings', { ...noKey, model: 'm9' })).data.hasKey, true);
  assert.match((await call('PUT', 'settings', { ...noKey, baseURL: 'https://b.example/v1' })).data.error, /重新填写/);
  assert.equal((await call('PUT', 'settings', { provider: 'claude' })).status, 400);
  const got = (await call('GET', 'settings')).data;
  assert.equal(got.model, 'm9');
  assert.equal(JSON.stringify(got).includes('secret-key'), false);
  assert.equal((await call('DELETE', 'settings/key')).data.hasKey, false);
  assert.match((await call('POST', 'settings/test')).data.error, /还没有设置/);
});

test('DeepSeek 两种格式都联网查公司，搜索不发简历；断线自动重试', async () => {
  const host = `127.0.0.1:${fake.address().port}`;
  DEEPSEEK.host = host;
  RETRY.wait = 1;
  for (const [provider, url] of [['openai', `http://${host}`], ['anthropic', `http://${host}/anthropic`]]) {
    await call('PUT', 'settings', { provider, apiKey: 'k4', model: 'm4', baseURL: url });
    const id = await fresh();
    seen.length = hits.length = 0;
    drops = 2;
    await call('POST', `interviews/${id}/generate`);
    const iv = await finish(id);
    assert.equal(iv.job.state, 'done', iv.job.error);
    assert.deepEqual(iv.job.steps.map((s) => s.state), ['done', 'done', 'done', 'done', 'done']);
    const search = seen.filter((b) => b.tools);
    assert.equal(search.length, 3); // 断线两次后成功
    assert.deepEqual(search[0].tools, [{ type: 'deepseek_web_search' }]);
    assert.equal(hits[0].url, '/chat/completions');
    assert.equal(JSON.stringify(search).includes('简历正文'), false);
    const writing = seen.filter((b) => !b.tools);
    assert.equal(writing.length, 4);
    assert.equal(writing.filter((b) => /公司简报正文[\s\S]*gw\.example/.test(JSON.stringify(b))).length, 2);
  }
  const id = await fresh();
  drops = 3;
  await call('POST', `interviews/${id}/generate`);
  assert.match((await finish(id)).job.error, /连接中途断开/);
  drops = 0;
  DEEPSEEK.host = 'api.deepseek.com';
});

test('旧资料库的反问会挪到单独一页，导航放在最后', async () => {
  assert.equal(LEAF_IDS.at(-1), 'ask');
  const id = await fresh();
  await call('POST', `interviews/${id}/import`, { text: JSON.stringify(library) });
  const file = path.join(process.env.INTERVIEW_DATA, 'interviews', id, 'interview.json');
  const iv = JSON.parse(await fs.readFile(file, 'utf8'));
  delete iv.library.ask;
  iv.library.motive.items.push({ ...leaf('x').items[0], q: '面试结束前你想问什么？' });
  await fs.writeFile(file, JSON.stringify(iv));
  const got = (await call('GET', `interviews/${id}`)).data.library;
  assert.deepEqual(got.ask.items.map((i) => i.q), ['面试结束前你想问什么？']);
  assert.deepEqual(got.motive.items.map((i) => i.q), ['motive问题']);
});

test('只更新基础知识和 AI：其他页面和生成期间的编辑保留；旧库补空页', async () => {
  await call('PUT', 'settings', { provider: 'openai', apiKey: 'k5', model: 'm5', baseURL: `http://127.0.0.1:${fake.address().port}/v1` });
  const id = await fresh();
  assert.equal((await call('POST', `interviews/${id}/generate?part=knowledge`)).status, 400);
  const mine = structuredClone(library);
  mine.intro.items[0].script = '我改过的自我介绍';
  mine.basic1.items = mine.aihot.items = [];
  for (const k of ['basic4', 'basic5', 'basic6']) delete mine[k];
  assert.equal((await call('POST', `interviews/${id}/import`, { text: JSON.stringify(mine) })).status, 200);
  await call('POST', `interviews/${id}/generate?part=knowledge`);
  const iv = await finish(id);
  assert.equal(iv.job.state, 'done', iv.job.error);
  assert.equal(iv.job.steps.length, 2);
  assert.equal(iv.library.intro.items[0].script, '我改过的自我介绍');
  assert.equal(iv.library.basic1.items.length + iv.library.aihot.items.length, 2);
  assert.equal('outline' in iv.library, false);
  const file = path.join(process.env.INTERVIEW_DATA, 'interviews', id, 'interview.json');
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const k of ['aiuse', 'aillm', 'ainn', 'aihot', 'basic5']) delete raw.library[k];
  await fs.writeFile(file, JSON.stringify(raw));
  const got = (await call('GET', `interviews/${id}`)).data.library;
  assert.deepEqual(got.aiuse, { title: '', cards: [], items: [] });
  assert.equal((await call('PATCH', `interviews/${id}`, { library: got, libraryId: raw.libraryId })).status, 200);
});

test('复盘：分析文字稿、去掉编造的引用；文字稿不混进资料库生成', async () => {
  const id = await fresh();
  const up = (name, body) => call('POST', `interviews/${id}/files?kind=record&name=${name}`, body);
  assert.equal((await up('a.png', 'x')).status, 422);
  const { data } = await up('a.srt', '面试官：做过什么？\n我：我做过储能，嗯，还有调度。');
  const file = data.files.find((f) => f.kind === 'record').id;
  assert.equal((await call('POST', `interviews/${id}/review/${data.files[0].id}`)).status, 404);
  seen.length = 0;
  await call('POST', `interviews/${id}/review/${file}`);
  let iv;
  do { await new Promise((r) => setTimeout(r, 20)); iv = (await call('GET', `interviews/${id}`)).data; } while (iv.reviewJob.state === 'running');
  assert.equal(iv.reviewJob.state, 'done', iv.reviewJob.error);
  assert.equal(iv.reviews[file].questions[0].quote, '我做过储能……还有调度');
  assert.equal(iv.reviews[file].delivery[0].quote, '');
  assert.match(JSON.stringify(seen[0]), /面试教练[\s\S]*简历正文|简历正文[\s\S]*面试教练/);
  seen.length = 0;
  await call('POST', `interviews/${id}/generate`);
  assert.equal((await finish(id)).job.state, 'done');
  assert.equal(JSON.stringify(seen).includes('还有调度'), false);
  const row = (await call('GET', 'interviews')).data.find((x) => x.id === id);
  assert.equal(row.fileCount, 2);
  assert.equal('reviews' in row, false);
  assert.deepEqual((await call('DELETE', `interviews/${id}/files/${file}`)).data.reviews, {});
});

test('生成提示词已定稿：改动要先经过使用者同意，再更新这里的指纹', async () => {
  const { manualPrompt, researchTask } = await import('../lib/generate.js');
  const { createHash } = await import('node:crypto');
  const iv = { company: '甲', role: '乙', files: [] };
  assert.equal(createHash('sha256').update(manualPrompt(iv) + researchTask(iv)).digest('hex'), 'f48c1b5762bde5826205c3aea3d53c7498d5003a0f383443afe2c72b27ff9ba3');
});

test('英文问答由使用者选择：不勾不写，勾上多一步，也能单独补', async () => {
  const id = await fresh();
  const run = async (q = '') => { seen.length = 0; const r = await call('POST', `interviews/${id}/generate${q}`); return r.status === 200 ? finish(id) : r; };
  let iv = await run();
  assert.equal(iv.job.steps.length, 5);
  assert.equal(iv.library.english.items.length, 0);
  assert.equal(JSON.stringify(seen).includes('英文自我介绍'), false);
  assert.equal((await call('GET', `interviews/${id}/prompt`)).data.prompt.includes('english'), false);
  assert.equal((await call('PATCH', `interviews/${id}`, { english: true })).data.english, true);
  assert.match((await call('GET', `interviews/${id}/prompt`)).data.prompt, /英文自我介绍[\s\S]*"english"/);
  iv = await run();
  assert.equal(iv.job.state, 'done', iv.job.error);
  assert.deepEqual([iv.job.steps.at(-1).title, iv.job.steps.at(-1).state], ['撰写英文问答', 'done']);
  assert.equal(iv.library.english.items.length, 1);
  iv.library.english.items = [];
  iv.library.intro.items[0].script = '改过';
  await call('PATCH', `interviews/${id}`, { library: iv.library, libraryId: iv.libraryId });
  iv = await run('?part=english');
  assert.equal(seen.length, 1);
  assert.equal(iv.library.english.items.length, 1);
  assert.equal(iv.library.intro.items[0].script, '改过');
  assert.equal((await run('?part=xx')).status, 400);
});
