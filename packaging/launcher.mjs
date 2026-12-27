// 安装包的入口：确定资料位置、找可用端口、打开浏览器。
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const win = process.platform === 'win32';
// 资料放在用户目录，不放在程序文件夹：换新版本不丢，转发程序时也不会带出简历和 API Key。
process.env.INTERVIEW_DATA ||= win
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'InterviewDesk')
  : path.join(os.homedir(), 'Library', 'Application Support', 'InterviewDesk');

const FIRST = Number(process.env.PORT || 4860);
const open = (url) => {
  if (process.env.NO_OPEN) return;
  const [cmd, args] = win ? ['explorer.exe', [url]] : ['/usr/bin/open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};
const isOurs = async (port) => {
  try {
    const r = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1500) });
    return (await r.text()).includes('<title>面试资料台</title>');
  } catch { return false; }
};

const { server } = await import('./server.js');
const listen = (port) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); });
});

for (let port = FIRST; ; port++) {
  const url = `http://localhost:${port}`;
  try {
    await listen(port);
    console.log(`\n面试资料台已启动：${url}\n\n使用期间请不要关闭这个窗口，关闭后程序就会停止。\n浏览器没有自动打开的话，请把上面的地址复制到 Chrome 里。\n资料保存在：${process.env.INTERVIEW_DATA}\n`);
    open(url);
    break;
  } catch (e) {
    if (!['EADDRINUSE', 'EACCES'].includes(e.code) || port >= FIRST + 9) {
      console.error(`启动失败：${e.message}`);
      process.exit(1);
    }
    if (e.code === 'EADDRINUSE' && await isOurs(port)) {
      console.log(`面试资料台已经在运行：${url}`);
      open(url);
      process.exit(0);
    }
  }
}
