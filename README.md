# Poise

**线上面试辅助工具：会议在左，答案在右。**

从拿到面邀的那一刻起，Poise 帮你完成岗位分析、线上面试页面生成和面后复盘。程序在你自己的电脑上运行，用你自己的大模型 API。

[使用手册（带截图，PDF）](Poise%E4%BD%BF%E7%94%A8%E6%89%8B%E5%86%8C.pdf) · [快速开始](#快速开始) · [资料存在哪里](#资料存在哪里)

> 还在开发中，功能和数据格式可能会变。程序界面里目前显示的名字是“面试资料台”，和 Poise 是同一个东西。

## 做 Poise 的起源-用户痛点

你是不是还在这样准备线上面试？

- **准备时**：收到面邀，搜集了一大堆信息，简历、项目资料、面经、岗位 JD，一股脑全扔给大模型。结果拿到的面试稿又臭又长，改起来费时又麻烦。
- **面试时**：打开一大堆文件，面试官一问起某个项目的细节，却手忙脚乱，怎么也找不到。

Poise 解决的就是远程面试时的文件查找问题：把所有资料整理成一个能点、能搜的页面，放在会议窗口旁边。

| | 以前 | 用 Poise |
|---|---|---|
| 准备 | 每次重新整理资料、写提示词 | 上传 JD，勾选以前传过的简历和项目资料 |
| 得到的内容 | 一篇很长的面试稿 | 按八个维度分好的页面，每题有关键词和口播稿 |
| 面试中 | 在一堆文件里翻找 | 点标签，或者搜关键词 |
| 面试后 | 凭记忆回想 | 上传录音文字稿，逐题分析 |

## 产品页面

上传岗位 JD 和个人资料，就能生成一个线上面试页面。
<img width="1219" height="810" alt="c91b0e43423ebba09ddd5f6f19e67464" src="https://github.com/user-attachments/assets/af1f12da-8722-4650-bcb4-ed1ca24fdfcf" />
<img width="1834" height="1073" alt="1cad81aff1a04196458fd3c3d7f0e4af" src="https://github.com/user-attachments/assets/31edc9e3-21f8-4523-baec-d0a0e376f042" />


### 八个维度的回答标签页

| 标签 | 内容 |
|---|---|
| JD | 岗位职责、任职要求，公司的业务方向、产品和战略定位 |
| 自我介绍 | 90 秒版和 30 秒版 |
| 岗位特点 | 对岗位的理解、能力匹配、求职动机、行为面问题 |
| 实习 | 每段实习的完整介绍，加上最可能的追问 |
| 项目 | 科研、课程、竞赛项目，以及自己做的作品 |
| 基础知识 | 覆盖你上传资料里的全部专业知识，最多分成六个方向 |
| AI | 日常使用、大模型、神经网络、热门概念 |
| 反问 | 3 到 4 个可以问面试官的问题 |

面试会用到英语的话，可以勾选“准备英文问答”，多生成一页“英文”，包括自我介绍、常见问题、专业术语和应急用语。

除了供查阅的 JD 页，每道题一般有三部分：

- **标题**：一眼看出这题讲什么
- **红色关键词**：按讲述顺序排好的记忆点，忘词的时候照着往下说
- **口播稿**：可以直接说出口的完整回答，并注明依据来自哪份资料
<img width="2276" height="1280" alt="6e67f7400eacfb6532fd8825cc228e0e" src="https://github.com/user-attachments/assets/e0db5dac-3e5e-4d05-b9f7-3b234170cdc7" />



### 交互方式

- **适配不同页宽**：窗口拉宽、收窄都不影响阅读，下次按你上次的宽度打开。
- **答案可以收起**：点标题收起或展开一题，也可以一次“全部展开”“全部收起”。暂时不需要的答案不会挡住视线。
- **顶端搜索**：输入关键词，点击结果直接跳到那一题。
- **随时修改**：点“编辑”，在页面上直接改，也可以自己加题。
- **字号可调**：点 A− 和 A+。
<img width="1280" height="1371" alt="e1fe60de65c0c5a2ce594389a44523fb" src="https://github.com/user-attachments/assets/300038c7-d25b-4874-a7fa-4b4644f4eeb4" />
<img width="1280" height="1371" alt="c85bba4e10b6ffc55fad736fb3536143" src="https://github.com/user-attachments/assets/37eeb25c-a5a3-4b8c-86ca-f32cb4516a74" />


## 面试中：会议在左，答案在右

点“进入面试”，资料库会在单独的窗口里靠屏幕右边打开。把腾讯会议、飞书或 Zoom 的窗口放到左边，再把原来的浏览器窗口最小化。

面试官问到某个项目的细节，点对应的标签，答案就在眼前。一边浏览，一边从容应答。

用键盘更快：

| 按键 | 作用 |
|---|---|
| 数字键 | 切换大类，连按同一个数字切换二级页 |
| `/` | 搜索 |
| 回车 | 打开选中的搜索结果 |
<img width="1280" height="1371" alt="f023261004cc542013b5b4ab560acfc8" src="https://github.com/user-attachments/assets/82116d92-693c-4e54-a4a5-3034170c8988" />



## 面后复盘

面试结束，点左侧最下面的“结束面试，去复盘”，资料库会关闭，原来的窗口跳到复盘页。之后也可以从面试列表的“面试复盘”进入。

上传或粘贴录音文字稿，点“开始分析”，会得到：

- 总评，以及最该先改的三件事
- 每一题的评级（扎实、一般、薄弱）、答得好的地方、薄弱点和改进后的回答
- 和你的简历、资料对不上的说法
- 口头禅、绕弯、没有先给结论等表达习惯

支持 docx、doc、rtf、pdf、txt、md、srt、vtt，几轮面试可以分开上传。文字稿只用于复盘，不会用来生成资料库。

## 下一次面试：换个岗位，重新定制

简历和项目资料上传一次就留在清单里。下一次面试，填好新的公司和岗位，传入新的 JD，勾选要用的历史文件就行。
<img width="1067" height="926" alt="bf77fd49f61d340de08de1dbc50fb3ce" src="https://github.com/user-attachments/assets/9fcb82a8-f459-4c35-8d29-6e30ee0687f7" />



Poise 会从新的 JD 里找出这个岗位最看重什么，再用你自己的经历，生成针对这个岗位的回答。提示词要求经历和数字只能来自你上传的资料，但模型仍然可能写错，**面试前请自己检查一遍**。

## 快速开始

需要 [Node.js](https://nodejs.org) 20.11 以上版本，建议用 Chrome。

```bash
git clone https://github.com/wjulien888-tech/interview-desk.git
cd interview-desk
npm install
npm start
```

然后打开 http://localhost:4860 。

不用命令行的话，在 GitHub 页面点 Code → Download ZIP，解压后苹果电脑双击 `start.command`，Windows 双击 `start.bat`（同样需要先装好 Node.js）。苹果电脑第一次会提示无法验证，到“系统设置 → 隐私与安全性”点“仍要打开”。Windows 版还没有实测，遇到问题请提 issue。

### 第一次使用

1. **设置大模型**：在顶端的“大模型 API”页填好接口和 Key，点“保存并测试”。没有 Key 也能用，见下面的手动模式。
2. **新建面试**：填公司、岗位和面试时间。
3. **上传资料**：JD 和简历必填，面经和项目资料选填。支持 docx、doc、rtf、pdf、md、txt 和图片。Windows 不能读 `.doc` 和 `.rtf`，请先另存为 `.docx`。
4. **生成资料库**：点“生成资料库”，等它完成。
5. **检查修改**：进入面试页，点“编辑”，把模型写错的事实改掉。

**手动模式**：不需要 Key。点“手动模式”，把提示词复制给任意大模型，再把回答粘贴回来。

**只更新一部分**：之后补传了知识资料，点“只更新基础知识和 AI”，其他内容不变。已经生成过资料库、后来才需要英文的，勾选“准备英文问答”后点“只生成英文”。

### 支持的大模型接口

| 接口 | 需要填写 | 联网查公司信息 |
|---|---|---|
| OpenAI 兼容 | 接口地址、Key、模型名称 | 仅 DeepSeek |
| Anthropic 兼容 | 接口地址、Key、模型名称 | 仅 DeepSeek |
| Claude 官方 | Key（默认模型 `claude-opus-5-6`） | 支持 |
<img width="1267" height="719" alt="81f18ec61d5c199b10d617b36f1fb6fb" src="https://github.com/user-attachments/assets/c9124c01-23eb-44ff-93ff-a6c6ed1c95da" />


- 不能联网的接口，可以把公司介绍粘贴到“项目资料”。
- 用 Claude 官方时，凭据也可以来自 `ant auth login` 或环境变量 `ANTHROPIC_API_KEY`，ant CLI 见 https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart 。
- 如果提示回答被截断，把“单次最长输出”调到服务商允许的上限。

## 资料存储位置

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

## 参与

欢迎激情试用。遇到问题或有想法，请提 [issue](https://github.com/wjulien888-tech/interview-desk/issues)。觉得有用的话，点个免费的 star 就是最大的支持，感谢！

## 许可证

[MIT](LICENSE)
