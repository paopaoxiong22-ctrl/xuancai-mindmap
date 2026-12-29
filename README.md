# 炫彩导图

颜色多、会动、能接 AI 的思维导图软件，可以装在 Windows、Mac 和安卓手机上，也能装进 Obsidian。

![炫彩导图的主画面](docs/images/1-mindmap.jpg)

## 下载

| 设备 | 下载 |
|---|---|
| Windows 10 / 11 | [下载安装包](https://github.com/paopaoxiong22-ctrl/xuancai-mindmap/releases/latest/download/xuancai-mindmap-windows.exe) |
| Mac（苹果芯片和英特尔都行） | [下载安装包](https://github.com/paopaoxiong22-ctrl/xuancai-mindmap/releases/latest/download/xuancai-mindmap-mac.dmg) |
| 安卓手机（安卓 10 以上） | [下载安装包](https://github.com/paopaoxiong22-ctrl/xuancai-mindmap/releases/latest/download/xuancai-mindmap-android.apk) |
| Obsidian 插件（电脑版 1.8.7 以上） | [下载插件](https://github.com/paopaoxiong22-ctrl/xuancai-mindmap/releases/latest/download/xuancai-mindmap-obsidian.zip) |

## 为什么会制作这个

我平时用思维导图记录自己的想法，想要一个类似 XMind、但更合自己心意的软件：颜色更多，画面更炫，还能接上 AI 帮我往下想。

所以我找了开源的 SimpleMindMap 做底子，和 Claude 一起做了炫彩导图。里面的很多功能，都是我一边用、一边提出来改的，比如外框能把几个节点拉在一起，连线从粗到细，每个节点都能单独调色。

现在把它放出来，需要的人可以直接下载来用。

## 能做什么

- **画图快：** 选中节点直接打字，Tab 加下级，回车加同级，双击空白处放一个独立主题。
- **颜色多：** 八套会动的炫彩外观，五套简洁外观，分支、节点、文字、连线和背景都能单独调色。
- **排得开：** 节点能拖到任何地方，外框能框住几个节点，还能加标注和连线。
- **记得住：** 边打边存，每张图自动留历史版本，能一次搜所有导图。
- **待办勾选：** 节点前能打勾，上级会显示做完几条。
- **带得走：** 能打开 XMind 和 Markdown 文件，能导出 XMind、图片、PDF、SVG 和 Markdown，没有水印。
- **AI 画图：** 一句话画出整张图，也能从一个节点继续往下想。

![换外观](docs/images/2-looks.jpg)

![待办和外框](docs/images/3-todo-frame.jpg)

![每个节点都能调色](docs/images/4-colors.jpg)

手机版用手指操作：一指移动画布，两指放大缩小，点两下改字，按住节点再拖就能挪位置。

<p>
<img src="docs/images/phone-1.jpg" width="31%" alt="手机版画图">
<img src="docs/images/phone-2.jpg" width="31%" alt="手机版调色">
<img src="docs/images/phone-3.jpg" width="31%" alt="手机版换外观">
</p>

## 在 Obsidian 里用

![在 Obsidian 里画导图，再放进笔记](docs/images/5-obsidian.jpg)

- **每张导图是一份 MD 文档：** 点开就能画，改名、移动、同步都和笔记一样。没装插件时，也能当笔记看到里面的文字。
- **和笔记互相关联：** 节点里写 `[[笔记名]]`，反向链接、关系图谱和搜索都认得。也可以点节点小条上的“…”，选**连到一篇笔记**。
- **笔记变导图：** 在文件列表里右键一篇笔记，点**变成炫彩导图**。原来的笔记不会动。
- **放进笔记：** 打开命令面板，搜“在笔记里放一张导图”。笔记里会直接显示这张图，点一下就能改。
- **导出：** XMind、图片、PDF、SVG 和 Markdown 都能导出，存进笔记库的“炫彩导图/导出”文件夹。

想直接改文字，点右上角的三个点，选**当成文字打开**，改了大纲，图会跟着变。最下面那段导图数据请不要动；万一改坏了，文字还在，图会按文字重画。

现在只支持电脑版的 Obsidian，手机版还不能用。

## 怎么安装

这几个安装包没有买苹果和微软的开发者签名，所以第一次打开时系统会提醒一次。请只从这个页面下载。

**Windows**

1. 双击下载的安装包。
2. 如果出现“Windows 已保护你的电脑”，点**更多信息**，再点**仍要运行**。

**Mac**

1. 双击下载的文件，把炫彩导图拖进“应用程序”。
2. 第一次打开会被拦住，先点**完成**。
3. 打开**系统设置**，进**隐私与安全性**，往下找到炫彩导图，点**仍要打开**。

**安卓手机**

1. 在手机上点开下载的文件。
2. 手机会问能不能安装这个来源的应用，允许后再点**安装**。

**Obsidian 插件**

1. 解压下载的压缩包，得到文件夹 `xuancai-mindmap`。
2. 打开 Obsidian 的**设置**，点**第三方插件**。看到**退出受限模式**就点一下。
3. 在**已安装插件**右边点小文件夹图标，把刚才的文件夹整个放进去。
4. 点旁边的刷新图标，再打开**炫彩导图**的开关。

从 1.0.0 换到新版：用新的文件夹取代旧的，把开关关掉再打开。以前的 xcmap 导图照样能打开；在插件的设置里点**都换成 MD**，就能一次换成 MD 文档，笔记里的链接会跟着变，原文件会留一份。

## 怎么接上 AI

不接 AI，其他功能照样能用。要用 AI 的话：

1. 在 [platform.claude.com](https://platform.claude.com) 生成一个自己的 API 密钥。它按用量收费，和 Claude 会员是分开的。
2. 在软件里点 **AI 画图**，粘贴密钥，点**接上**。
3. 以后想换或删掉密钥，点**问号**，再点 **AI 设置**。

密钥只存在自己的设备上，Obsidian 里的密钥也不会进笔记库。用 AI 时，相关的导图文字会发给 Claude。

## 图存在哪里

- **Windows：** “文档”里的“炫彩导图”文件夹。
- **Mac：** “文稿”里的“炫彩导图”文件夹。
- **安卓：** 存在应用里，卸载应用就会没有。请在**我的导图**里点**全部导图存成一个文件**，留一份备份。这个文件电脑版也能打开。
- **Obsidian：** 笔记库里的 MD 文档，新导图默认放在“炫彩导图”文件夹。

这几个版本之间不会自动同步。

## 来源和许可

画图的底子来自 [SimpleMindMap（思绪思维导图，wanglin2/mind-map）](https://github.com/wanglin2/mind-map)，按 MIT 许可证使用，原文在 [web/vendor](web/vendor)。外观、动效、AI 和文件管理是另外做的。

XMind 是它的公司的商标，这个软件和 XMind 没有关系，只是能打开和导出它的文件。

<details>
<summary>给会编程的人</summary>

- `web/` 是软件本身，`desktop/` 是 Windows 和 Mac 的外壳（Electron），`android/` 是安卓的外壳，`obsidian/` 是 Obsidian 插件，`host/` 把外壳的能力接给软件。
- 本机运行桌面版：`npm ci && node tools/build.mjs mac`（Windows 用 `win`），再到 `desktop/` 里 `npm ci && npm start`。
- 打包 Obsidian 插件：`npm ci && node tools/build-obsidian.mjs`，成品在 `obsidian/xuancai-mindmap/`。导图和 MD 怎么互转写在 `obsidian/md.js`。
- 在 Actions 里运行“打包三个版本”，填上版本号，就会打包并放到下载页。
- `android/debug.keystore` 是公开的安装签名，只为让新版能盖着旧版装，不能证明安装包是谁做的。

</details>
