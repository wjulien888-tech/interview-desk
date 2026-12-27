import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { LEAF_IDS, emptyLeaf } from './schema.js';

export const DATA = process.env.INTERVIEW_DATA || path.join(import.meta.dirname, '..', 'data');
const ROOT = path.join(DATA, 'interviews');
const SETTINGS = path.join(DATA, 'settings.json');
const ID = /^[0-9a-f-]{36}$/;

export const dirOf = (id) => {
  if (!ID.test(id)) throw Object.assign(new Error('找不到这场面试'), { status: 404 });
  return path.join(ROOT, id);
};

async function writeJson(file, value, mode = 0o600) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), { mode });
  await fs.rename(tmp, file);
}

// 早先生成的资料库缺后来加的页面，读取时补空页；反问原来放在“动机”里，挪到单独一页。
function upgrade(iv) {
  if (!iv.library) return iv;
  const hadAsk = Boolean(iv.library.ask);
  for (const id of LEAF_IDS) iv.library[id] ??= emptyLeaf();
  if (hadAsk) return iv;
  const { motive } = iv.library;
  const isAsk = (it) => /反问|想问|问我们|问面试官/.test(it.q);
  iv.library.ask = { title: '反问', cards: [], items: motive.items.filter(isAsk) };
  motive.items = motive.items.filter((it) => !isAsk(it));
  return iv;
}

export async function get(id) {
  try {
    return upgrade(JSON.parse(await fs.readFile(path.join(dirOf(id), 'interview.json'), 'utf8')));
  } catch (e) {
    if (e.code === 'ENOENT') throw Object.assign(new Error('找不到这场面试'), { status: 404 });
    throw e;
  }
}

// 同一场面试的读改写排队执行，避免上传和自动保存互相覆盖。
const queues = new Map();
export function update(id, fn) {
  const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const iv = await get(id);
    const result = await fn(iv);
    iv.updatedAt = new Date().toISOString();
    await writeJson(path.join(dirOf(id), 'interview.json'), iv);
    return result ?? iv;
  });
  queues.set(id, next);
  return next;
}

export async function create({ company, role, time }) {
  const now = new Date().toISOString();
  const iv = { id: randomUUID(), company, role, time, createdAt: now, updatedAt: now, files: [], library: null };
  await writeJson(path.join(dirOf(iv.id), 'interview.json'), iv);
  return iv;
}

export async function list() {
  const ids = await fs.readdir(ROOT).catch(() => []);
  const all = await Promise.all(ids.filter((id) => ID.test(id)).map((id) => get(id).catch(() => null)));
  return all.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 移到 data/trash，不直接删除。 */
export async function trash(id) {
  await get(id);
  await fs.mkdir(path.join(DATA, 'trash'), { recursive: true });
  await fs.rename(dirOf(id), path.join(DATA, 'trash', `${id}-${Date.now()}`));
}

/** 覆盖资料库前留一份旧版。 */
export async function setLibrary(id, library, origin) {
  return update(id, async (iv) => {
    if (iv.library) await writeJson(path.join(dirOf(id), `library-${Date.now()}.json`), iv.library);
    iv.library = typeof library === 'function' ? library(iv.library) : library;
    iv.libraryId = randomUUID(); // 防止旧页面的编辑盖掉新资料库
    iv.origin = origin;
  });
}

/* 用过的资料：简历和项目资料另存一份，之后的面试可以直接勾选。
   面试文件夹里仍有自己的副本，从清单删除不影响已经用过它的面试。 */
export const REUSABLE = ['resume', 'project'];
const MATERIALS = path.join(DATA, 'materials');
const INDEX = path.join(MATERIALS, 'index.json');
let materialQueue = Promise.resolve();
const inLine = (fn) => (materialQueue = materialQueue.catch(() => {}).then(fn));
const readIndex = async () => {
  try { return JSON.parse(await fs.readFile(INDEX, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
};

async function put(all, { kind, name, buffer, at, type, text }) {
  const hash = createHash('sha256').update(buffer).digest('hex');
  const same = all.find((m) => m.kind === kind && m.hash === hash);
  if (same) return same;
  const id = randomUUID();
  const m = { id, kind, name, stored: id + path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, ''), hash, at, type, text };
  await fs.mkdir(MATERIALS, { recursive: true });
  await fs.writeFile(path.join(MATERIALS, m.stored), buffer, { mode: 0o600 });
  all.push(m);
  await writeJson(INDEX, all);
  return m;
}
export const addMaterial = (file) => inLine(async () => put(await readIndex(), { at: new Date().toISOString(), ...file }));

/** 清单，新的在前。早先上传、还没进清单的文件在这里补进来。 */
export const materials = () => inLine(async () => {
  const all = await readIndex();
  for (const iv of await list()) {
    const ids = new Map();
    for (const f of iv.files.filter((f) => REUSABLE.includes(f.kind) && !f.materialId)) {
      const buffer = await fs.readFile(path.join(dirOf(iv.id), 'files', f.stored)).catch(() => null);
      if (buffer) ids.set(f.id, (await put(all, { ...f, buffer, at: iv.createdAt })).id);
    }
    if (ids.size) await update(iv.id, (now) => { for (const f of now.files) if (ids.has(f.id)) f.materialId = ids.get(f.id); });
  }
  return all.sort((a, b) => b.at.localeCompare(a.at));
});

export const removeMaterial = (id) => inLine(async () => {
  const all = await readIndex();
  const m = all.find((x) => x.id === id);
  if (!m) return;
  await writeJson(INDEX, all.filter((x) => x !== m));
  await fs.rm(path.join(MATERIALS, m.stored), { force: true });
});

/** 把清单里的一份资料用到这场面试。 */
export async function useMaterial(id, materialId) {
  const m = (await readIndex()).find((x) => x.id === materialId);
  if (!m) throw Object.assign(new Error('这份资料已经从清单里删除，请刷新页面'), { status: 404 });
  return update(id, async (iv) => {
    if (iv.files.some((f) => f.materialId === m.id)) return;
    const fid = randomUUID();
    const stored = fid + path.extname(m.stored);
    await fs.mkdir(path.join(dirOf(id), 'files'), { recursive: true });
    await fs.copyFile(path.join(MATERIALS, m.stored), path.join(dirOf(id), 'files', stored));
    iv.files.push({ id: fid, kind: m.kind, name: m.name, stored, type: m.type, text: m.text, materialId: m.id });
  });
}

export const getSettings = async () => JSON.parse(await fs.readFile(SETTINGS, 'utf8').catch(() => '{}'));
export const saveSettings = (s) => writeJson(SETTINGS, s);
