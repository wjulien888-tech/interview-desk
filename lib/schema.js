import { z } from 'zod';

// 左侧导航，对应手绘稿。leaf.id 是资料库里的键。
export const NAV = [
  { title: 'JD', leaves: [{ id: 'jd' }] },
  { title: '自我介绍', leaves: [{ id: 'intro' }] },
  {
    title: '岗位特点',
    leaves: [
      { id: 'understand', title: '理解' },
      { id: 'ability', title: '能力' },
      { id: 'motive', title: '动机' },
      { id: 'behave', title: '行为面' },
    ],
  },
  { title: '实习', leaves: [{ id: 'intern' }] },
  {
    title: '项目',
    leaves: [
      { id: 'research', title: '实验' },
      { id: 'works', title: '作品' },
    ],
  },
  // 方向名由资料决定，用不到的方向留空，页面上不显示
  { title: '基础知识', leaves: ['basic1', 'basic2', 'basic3', 'basic4', 'basic5', 'basic6'].map((id) => ({ id })) },
  {
    title: 'AI',
    leaves: [
      { id: 'aiuse', title: '日常使用' },
      { id: 'aillm', title: '大模型' },
      { id: 'ainn', title: '神经网络' },
      { id: 'aihot', title: '热门概念' },
    ],
  },
  { title: '英文', optional: true, leaves: [{ id: 'english' }] }, // 勾选“准备英文问答”才有内容，空的时候不显示
  { title: '反问', leaves: [{ id: 'ask' }] },
];
export const LEAF_IDS = NAV.flatMap((s) => s.leaves.map((l) => l.id));

const Item = z.object({
  q: z.string().describe('陈述式短标题，说明这一题讲什么；只有反问页写问句'),
  keywords: z.array(z.string()).describe('3 到 6 个记忆点，每个不超过 12 个字，按讲述顺序，连起来就是口播稿的主线'),
  script: z.string().describe('可以直接说出口的口播稿，全部用肯定的陈述句，段落之间空一行；可用 **加粗** 标出必须说到的词'),
  source: z.string().describe('依据，例如 简历、JD、面经、网址；通用知识写 通用知识'),
});
const Leaf = z.object({
  title: z.string().describe('页面标题，不超过 8 个字'),
  cards: z.array(z.object({ label: z.string(), text: z.string() }))
    .describe('最多 4 张速览卡，label 不超过 6 个字，text 不超过 30 个字'),
  items: z.array(Item),
});

const pick = (ids) => z.object(Object.fromEntries(ids.map((id) => [id, Leaf])));
export const FromJD = pick(['jd', 'understand', 'ability', 'motive', 'ask']);
const BASICS = ['basic1', 'basic2', 'basic3', 'basic4', 'basic5', 'basic6'];
export const FromKnowledge = z.object({
  outline: z.array(z.object({ file: z.string(), point: z.string(), page: z.enum(BASICS) }))
    .describe('动笔前的清单：逐份资料列出全部知识点，以及各自写进哪一页'),
}).extend(pick(BASICS).shape);
export const FromEnglish = pick(['english']);
export const FromAI = pick(['aiuse', 'aillm', 'ainn', 'aihot']);
export const FromResume = pick(['intro', 'behave', 'intern', 'research', 'works']).extend({
  career: z.array(Item).describe('职业规划类问题，会并入“动机”页'),
});
export const emptyLeaf = () => ({ title: '', cards: [], items: [] });
// 用不到的知识方向可以省略
export const Library = pick(LEAF_IDS).extend(Object.fromEntries([...BASICS.slice(1), 'english'].map((id) => [id, Leaf.default(emptyLeaf)])));

const lastJson = (text) => {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  const candidates = [text, ...fenced.reverse(), start >= 0 ? text.slice(start, end + 1) : ''];
  for (const c of candidates) {
    try { return JSON.parse(c); } catch { /* 试下一种 */ }
  }
  throw new Error('没有找到完整的 JSON，可能是回答被截断了');
};

/** 解析并校验模型回答。报错信息直接给用户看。 */
export function parseReply(schema, text) {
  const result = schema.safeParse(lastJson(text));
  if (!result.success) {
    const where = result.error.issues.slice(0, 3).map((i) => i.path.join('.') || '根节点').join('、');
    throw new Error(`内容结构不完整，缺少或格式不对：${where}`);
  }
  return result.data;
}
