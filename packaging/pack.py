"""打包三个安装包到 dist/。用法：python3 packaging/pack.py <M系列 node> <英特尔 node> <node.exe> <Node 的 LICENSE>"""
import pathlib, sys, time, zipfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
PK, DIST = ROOT / 'packaging', ROOT / 'dist'
arm, x64, win, lic = map(pathlib.Path, sys.argv[1:5])
SKIP = {'.ts', '.mts', '.cts', '.map'}  # 只在开发时有用

# 只收下面列出的文件，data/ 里的简历和 Key 不会进来
app = [ROOT / 'server.js', ROOT / 'package.json']
for d in ('lib', 'public', 'node_modules'):
    app += [p for p in sorted((ROOT / d).rglob('*')) if p.is_file() and not p.is_symlink()
            and p.suffix not in SKIP and 'mammoth/test' not in p.as_posix() and p.name not in ('.DS_Store', '.package-lock.json')]

def pack(label, node, node_name, start, start_name, note, data):
    top = '面试资料台'
    out = DIST / f'面试资料台-{label}.zip'
    now = time.localtime()[:6]
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        def add(name, body, mode=0o644):
            i = zipfile.ZipInfo(f'{top}/{name}', now)
            i.create_system, i.external_attr, i.compress_type = 3, (0o100000 | mode) << 16, zipfile.ZIP_DEFLATED
            z.writestr(i, body)
        body = start.read_bytes()
        crlf = lambda b: b.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
        text = (PK / note).read_text('utf8') + (PK / '说明-通用.txt').read_text('utf8').replace('@DATA@', data)
        is_win = node_name.endswith('.exe')
        add(start_name, crlf(body) if is_win else body, 0o755)
        add('使用说明.txt', crlf(text.encode('utf-8-sig')) if is_win else text.encode('utf8'))
        add(f'app/{node_name}', node.read_bytes(), 0o755)
        add('app/NODE-LICENSE.txt', lic.read_bytes())
        add('app/launcher.mjs', (PK / 'launcher.mjs').read_bytes())
        for p in app:
            add(f'app/{p.relative_to(ROOT).as_posix()}', p.read_bytes())
    print(out.name, f'{out.stat().st_size / 1e6:.0f} MB')

DIST.mkdir(exist_ok=True)
mac_data = '在访达里按 Shift + Command + G，输入 ~/Library/Application Support/InterviewDesk'
pack('苹果M系列', arm, 'node', PK / 'start.command', '启动面试资料台.command', '说明-mac.txt', mac_data)
pack('苹果英特尔', x64, 'node', PK / 'start.command', '启动面试资料台.command', '说明-mac.txt', mac_data)
pack('Windows', win, 'node.exe', PK / 'start.bat', '启动面试资料台.bat', '说明-win.txt', '在文件资源管理器的地址栏输入 %LOCALAPPDATA%\\InterviewDesk')
