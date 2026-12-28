# 面试资料台

线上面试时，左边看会议，右边看资料库。程序在本机运行。

带截图的操作步骤见[使用手册（PDF）](Poise%E4%BD%BF%E7%94%A8%E6%89%8B%E5%86%8C.pdf)。

> 还在开发中，功能和数据格式可能会变。

- 上传 JD、面经、简历和项目资料，用你自己的大模型 API 生成一份能照着讲的资料库
- 面试时资料库靠在屏幕右边，按分类点开或搜索
- 可选英文问答；面试后上传录音文字稿，逐题分析回答

## 启动

需要 [Node.js](https://nodejs.org) 20.11 以上版本，建议用 Chrome。

```bash
git clone https://github.com/wjulien888-tech/interview-desk.git
cd interview-desk
npm install
npm start
```

然后打开 http://localhost:4860 ，在“大模型 API”页填写自己的 Key。

不用命令行的话，在 GitHub 页面点 Code → Download ZIP，解压后苹果电脑双击 `start.command`，Windows 双击 `start.bat`。苹果电脑第一次会提示无法验证，到“系统设置 → 隐私与安全性”点“仍要打开”。Windows 版还没有实测，遇到问题请提 issue。Windows 不能读 `.doc` 和 `.rtf`，请先另存为 `.docx`。

## 面试前

1. 新建面试，填公司和岗位。
2. 上传 JD、面经、简历、项目资料。支持 docx、doc、rtf、pdf、md、txt 和图片。JD 和简历必填。简历和项目资料上传一次就留在清单里，之后的面试勾选要用的就行。
3. 生成资料库，有两种方式：
   - **自动**：先在顶端的“大模型 API”标签页填好接口并测试，再点“生成资料库”。
   - **手动**：不需要 Key。点“手动模式”，把提示词复制给任意大模型，再把回答粘贴回来。
   “基础知识”会覆盖上传资料里的全部知识，不限于和岗位相关的部分。之后补传了知识资料，点“只更新基础知识和 AI”，其他内容不变。
   面试会用到英语时，先勾选“准备英文问答”，资料库会多一页“英文”。已经生成过的，勾选后点“只生成英文”。
4. 进入面试页，点“编辑”检查并修改，把模型写错的事实改掉。

“大模型 API”支持三种接口：OpenAI 兼容、Anthropic 兼容（这两种要填接口地址、Key 和模型名称；DeepSeek 会用它自带的联网搜索查公司信息，其他服务商不联网，可以把公司介绍粘贴到“项目资料”），以及 Claude 官方（默认 `claude-opus-5-6`，会联网搜索公司信息）。用 Claude 官方时，凭据也可以来自 `ant auth login` 或环境变量 `ANTHROPIC_API_KEY`，ant CLI 见 https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart 。如果提示回答被截断，把“单次最长输出”调到服务商允许的上限。

## 面试中

- 点“进入面试”，资料库会在单独的窗口里靠屏幕右边打开。把腾讯会议、飞书或 Zoom 的会议窗口放到左边，再把原来的浏览器窗口最小化。
- 资料库窗口的宽度可以拖动，下次按这个宽度打开。
- 数字键切换大类，连按同一个数字切换二级页；按 `/` 搜索，回车打开。

## 面试后

在资料库左侧最下面点“结束面试，去复盘”，资料库会关闭，原来的窗口跳到复盘页。之后也可以从面试列表的“面试复盘”进入。上传或粘贴录音文字稿（docx、doc、rtf、pdf、txt、md、srt、vtt），再点“开始分析”。结果包括总评、最该先改的三件事、逐题评级和改进后的回答、和资料对不上的说法、表达习惯。几轮面试可以分开上传。文字稿只用于复盘，不会用来生成资料库。

## 资料存在哪里

都在 `data/`，包括简历、资料库和 API Key，已加入 `.gitignore`。把文件夹转发给别人之前，先删掉 `data/`。生成和复盘时，上传的资料会发送给你设置的模型接口。简历和项目资料另存一份在 `data/materials`，删除面试不会删掉它，要在准备页的清单里删除。删除的面试会移到 `data/trash`，重新生成前的旧资料库保存在对应的面试文件夹里。

## 打包成安装包

`packaging/pack.py` 可以打包出自带 Node 的苹果 M 系列、苹果英特尔、Windows 三个版本，不含 `data/`：`python3 packaging/pack.py <M系列 node> <英特尔 node> <node.exe> <Node 的 LICENSE>`。

## 代码

- `lib/schema.js`：导航和资料库结构
- `lib/generate.js`：提示词和模型调用
- `lib/review.js`：复盘的提示词和分析
- `lib/extract.js`：读取上传的文件
- `lib/store.js`、`server.js`：本地存储和接口
- `public/`：页面

测试：`npm test`。生成资料库的提示词已定稿，有一项测试会在它们被改动时报错。

## 许可证

[MIT](LICENSE)
