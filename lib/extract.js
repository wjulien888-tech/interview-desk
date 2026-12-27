import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

const run = promisify(execFile);
export const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const MAX_IMAGE = 5 * 1024 * 1024;

/** 返回 { type: 'text', text } 或 { type: 'image' }；读不了就抛出给用户看的错误。 */
export async function extract(name, buffer, filePath) {
  const ext = path.extname(name).toLowerCase();
  if (IMAGE_TYPES[ext]) {
    if (buffer.length > MAX_IMAGE) throw new Error('图片超过 5 MB，请压缩或裁剪后再传');
    return { type: 'image' };
  }
  let text;
  if (ext === '.docx') text = (await mammoth.extractRawText({ buffer })).value;
  else if (ext === '.pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    text = (await extractText(pdf, { mergePages: true })).text;
  } else if (ext === '.doc' || ext === '.rtf') {
    if (process.platform !== 'darwin') throw new Error('请另存为 .docx 后再传');
    text = (await run('/usr/bin/textutil', ['-convert', 'txt', '-stdout', filePath], { maxBuffer: 2e7 })).stdout;
  } else if (['.txt', '.md', '.markdown', '.srt', '.vtt'].includes(ext)) text = buffer.toString('utf8');
  else throw new Error('暂不支持这种格式，可用 docx、doc、pdf、md、txt、png、jpg、webp');

  text = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error('没有读到文字，可能是扫描件。请截图后按图片上传');
  return { type: 'text', text };
}
