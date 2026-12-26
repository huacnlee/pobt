<p align="center"><img src="icon.png" width="128" height="128" alt="POBT"></p>

<h1 align="center">POBT</h1>

<p align="center">
  <b>POB 构筑的多语言翻译</b><br>
  <a href="README.md">English</a> | 简体中文 · <a href="https://huacnlee.github.io/pobt/zh-CN/">官网</a>
</p>

<p align="center"><img src="website/public/screenshots/launcher.webp" alt="POBT 启动界面" width="800"></p>

<p align="center">
  <img src="website/public/screenshots/tree-zh.webp" alt="天赋树" width="49%">
  <img src="website/public/screenshots/skills-zh.webp" alt="技能" width="49%">
  <img src="website/public/screenshots/items-zh.webp" alt="物品" width="49%">
  <img src="website/public/screenshots/calcs-zh.webp" alt="计算" width="49%">
</p>

POBT 直接运行你电脑上已有的 [Path of Building Community](https://pathofbuilding.community/)（流放之路 1 和 2），
并把整个界面翻译成中文：技能、物品、天赋、计算结果，一应俱全。支持简体中文、繁體中文和한국어。

- 不修改任何 Path of Building 文件，你的 BD 仍在原来的位置。
- 随时按 **Ctrl+Shift+T** 切换中文 / 英文。
- 按 **Ctrl+Shift+P** 或 **Ctrl+K**（macOS 上为 Cmd）打开命令面板：一个搜索框搜遍 Tab、命令、已保存的 Build，以及打开的 Build 里的天赋（中文名或英文名）、物品、技能、配置和计算结果。
- 翻译是 `POBT.exe` 旁边 `trs` 文件夹里的 CSV 文件，可以自己修改或补充（POBT 更新时会覆盖这个文件夹，改过的内容请自己备份）。
- 有新版本时自动更新；翻译在两次发版之间也会自动更新：翻译的修正几小时内就会送到，无需新版本，存放在 POBT 的设置目录（`%APPDATA%\pobt\trs`），之后 POBT 改读这里而不是 `POBT.exe` 旁边的 `trs`。
- Path of Building 自己的更新（游戏数据与计算规则）和在 Path of Building 里一样：它下载好更新后，Build 列表会出现“更新 Path of Building”按钮。
- **一条标题栏通到底**：标题栏上的 Tab（首页、POB、角色导入、市场、物价补丁、剧情、异界天赋树）随时切换，各自保持原样；游戏（流放之路或流放之路 2）、市场的服务器和界面语言也在标题栏上选，对整个应用生效。
- **角色导入**：从账号导入角色，复制 POB 代码或保存到 Path of Building，见下文。
- **热门 BD**：构筑列表的 **热门** 显示赛季里玩得最多的 BD，来自 [poe.ninja](https://poe.ninja/builds)（每个职业和技能的占比与趋势）。点一个，就在 POBT 的窗口里打开 poe.ninja 上玩这个 BD 的角色；在角色页按 **在 POBT 中打开**，它的 BD 就在编辑器里打开。poe.ninja 的 BD 搜索和角色数据只给它自己的网站用，所以 POBT 只像浏览器一样显示它的页面：数据由页面自己请求，POBT 的脚本把页面上角色的 Path of Building 代码转交给 POBT。
- **AI 构筑分析**：在构筑编辑器的 **分析** 页，调用你电脑上已安装的 Claude Code 或 Codex 从伤害、防御、恢复、异常状态、功能、装备六个方面给当前构筑打分，并给出优先改进项。POBT 不保存任何密钥，AI 以你已登录的身份运行。
- **构筑编辑器的工具**：总览、天赋树上的节点强度与永恒珠宝、辅助宝石优化和配置场景。见下文。
- **网络代理**：启动器上设置 POBT 访问 poe.ninja、交易网站和下载时用的代理：**自动（系统代理）**（Clash、v2rayN 等设置的代理）、**不使用**或**手动**（填 `http://` 或 `socks5://` 地址）。修改后重启 POBT 生效。

- **一键复制买装备**：构筑里每件物品、每颗技能石都有复制按钮，复制的是游戏里的名称（传奇复制名字，其他物品复制底材，技能石复制宝石名；简体中文用腾讯服译名），粘贴到游戏的交易搜索里就能找。
- **市场**（流放之路、流放之路 2，国际服和腾讯服）：价格从贵到便宜排行并可搜索、市场在发生什么、物品走势、现在买卖什么能赚、带提醒的自选和记录交易的账本。见下文。
- **查价**（市场 Tab 里）：在游戏里指着物品按快捷键（打开后默认 Ctrl+D），或直接复制它：所选服务器交易网站最便宜的实时挂单显示在游戏上方的小窗里，可调整搜索条件（词缀、连线、等级）后重新搜索。见下文。
- **物价补丁**（流放之路、流放之路 2）：单独一个 Tab，把当前价格写进游戏的物品名，地上、物品说明和仓库里都能直接看到（`神圣石 ‹172C›`）。见下文。
- **过滤器**（流放之路、流放之路 2）：单独一个 Tab，管理游戏的物品过滤器。NeverSink 的 7 档一次装好并保持更新，可选默认样式或其他样式；也可以导入自己的 `.filter` 文件，例如从 [poe2filter.com](https://poe2filter.com/presets) 或 [poe1filter.com](https://poe1filter.com/presets) 保存的（导入的过滤器不会自动更新）。已安装的游戏还没有的物品名会自动去掉，保证游戏能加载。
- **剧情**（流放之路、流放之路 2，国际服和腾讯服）：单独一个 Tab，边玩边从游戏日志跟踪剧情进度：所在区域和它给你的经验、每一章的用时与最佳记录对比、本章路线，以及打开的构筑里的宝石从哪里拿。见下文。

<p align="center"><img src="website/public/screenshots/ai-zh.webp" alt="AI 构筑分析" width="800"></p>

## 角色导入

打开 **角色导入** Tab，列出账号下的角色，一键复制 POB 代码，或保存到
Path of Building 的构筑列表。

- **流放之路**：国际服（PC、Xbox、PS）填写账号名，私密资料再加 POESESSID；腾讯服在 POBT 的窗口里用 QQ 或微信登录（Windows），或填写 POESESSID。腾讯服的中文物品
  会先翻译回英文再导入。
- **流放之路 2**：国际服像 Path of Building 2 一样，在浏览器里登录 pathofexile.com 授权；腾讯服粘贴 WeGame 角色
  分享链接：在 WeGame 的流放之路 2 助手里打开角色数据，点右上角「一键分享」。


## 市场

**市场** Tab 显示标题栏上所选游戏和服务器的市场：价格从贵到便宜排行（可按分类筛选、按名字搜索），市场在发生什么（热力图、
涨跌榜、异动，每个物品的价格和走势）；流放之路 1 国际服还会给出现在买卖什么能赚（机会：通货交易所上的低吸和套利环，
每个都标风险、列步骤）。中文下物品名用腾讯服的译名。

- 国际服（韩服是同一个市场）的价格来自 [poe.ninja](https://poe.ninja)；只有流放之路 1 国际服有按天的成交数据，其他市场
  没有机会页。腾讯服的价格来自 [poecurrency.top](https://poecurrency.top)，每小时从腾讯服交易所采集；它没有的价格（主要是
  传奇）借用国际服的，按神圣石换算，前面带 `~`，仅供参考。流放之路 2 的价格以崇高石计。

- 唯一的数据来源是 [poe.ninja](https://poe.ninja) 的公开接口：当前赛季、20 个总览页和约 25 个物品的逐日成交。
  所有计算都在你的电脑上完成，没有服务器，也没有账号。
- 每小时最多请求一次，一次一页，而且只在 POBT 打开、并且打开过市场之后；50 分钟内取过的页面不再请求，更早的按条件
  请求。离线时显示本机保存的行情和它有多旧。
- 保存的东西（价格、60 天历史、poe.ninja 的原始页面、物品图片）在 POBT 的数据文件夹里，市场的设置页显示位置和大小，
  也可以清除。
- 价格随时变化，以游戏内实时价格为准；机会是估算，不保证盈利。

## 查价

市场 Tab 里的**查价**：打开快捷键（Ctrl+D，可以改成任意按键），在游戏里
指着物品按下，POBT 会像你一样复制它（游戏自己的 Ctrl+C），并在游戏上方的小窗里显示价格。也可以设为复制即查价。物品文字
支持英文、腾讯服简体中文、繁体中文和韩文。

- 价格是标题栏所选游戏和服务器的交易网站实时挂单（国际服、腾讯服、台服、韩服）：传奇按
  名称和基底，宝石按等级和品质，稀有物品按类型和词缀（识别为交易网站的词缀，取数值的九成），连线、物品等级、是否腐化也可作为
  条件。小窗里可勾选、取消和修改这些条件并重新搜索；显示最便宜的挂单（各自的通货，以及同价的数量），并可在网站打开搜索。
  通货和命运卡用交易网站的通货交易查价。腾讯服的交易网站需要先登录腾讯服（和角色页共用）。
- 物品一打开就按默认条件搜索（默认只看一口价挂单）；「快速」和「精确」可以一键重搜，也可以关闭打开时自动搜索。
- 腾讯客户端以管理员身份运行，而 Windows 不让普通程序向它发送按键：所以在 Windows 上，安装版 POBT 启动时也会请求管理员权限，
  每次由 Windows 询问。选「否」或使用非管理员账户时，除快捷键外都能用：打开复制即查价，自己按 Ctrl+C。以管理员运行时，由 POBT
  打开的程序（浏览器、AI 命令行）也会带着管理员权限。
- 两者默认都关闭。快捷键只在游戏位于最前面时占用。

## 物价补丁

**物价补丁** Tab 参照 [poe2_price](https://github.com/weixiao030/poe2_price) 的做法，把价格写进本机游戏的物品名里：
通货、命运卡、碎片等按价格标注，传奇按挂单最多的版本标注，用它值得上的最大单位显示（`0.14C`、`172C`、`2.6D`；
流放之路 2 里 `E` 是崇高石）。会自动找常见位置的游戏（Steam、官方客户端、WeGame），也可以手动添加文件夹。

- 每个客户端用它自己市场的价格：腾讯服用 [poecurrency.top](https://poecurrency.top)（借用国际服的价格前面带 `~`），其他用
  poe.ninja。可以选择标注范围：通货与传奇，或只标其中一种。
- 打补丁前先关闭游戏。想要更新的价格就再打一次；游戏更新或修复后，名字会恢复原样。
- 只改写游戏的索引，再加一个 POBT 自己的资源包：原来的索引保存在 POBT 的文件夹里，点「还原」就写回去。修改游戏文件
  不受 Grinding Gear Games 或腾讯认可，风险自负。

## 剧情

**剧情** Tab 在你游戏时从游戏日志（游戏目录下的
`logs/Client.txt`）知道你在哪，并告诉你接下来怎么走。会自动找常见位置的游戏（Steam、官方客户端、腾讯 WeGame），找不到时
可以手动添加日志；有多个日志时每个一个 Tab。

- **当前**：所在区域、章节和等级、第几次到达、城镇或传送点。
- **攻略**：区域攻略（英文、简体中文（腾讯服译名）、繁体中文和韩文）：要做什么、往哪走、按出生点
  判断布局、注意事项；按你第几次到达该区域、进度（到过的区域、遇到的首领）以及第 3、8 章选择的路线给出。
- **地图**：区域可能出现的几种布局（游戏随机选一种）：先看开局时小地图的样子判断是哪种布局，再看整张布局图和出口、传送点。点击放大。
- **章节地图**：按剧情顺序排出本章要走的路，随窗口宽度换行：你在哪、去过哪、下一站、漏掉了哪里；可跳过的区域挂在它的入口区域下面。
  每个区域标出等级（对你来说过高会提示）、传送点、首领，和你选择显示的奖励种类（天赋点、宝石、永久增益、升华试炼、工艺配方……），
  鼠标停上去可看首领、任务和奖励。实线是直接走过去，虚线是从前面的区域或传送点前往；流放之路 2 的赛季任务区域单独列在下方。
  电脑上有流放之路 2 客户端时，会显示游戏自己的图标和场景画（只读取，不修改游戏文件）。点一个区域，或按名字
  选择，就看它的页面。
- **区域页面**：任何区域都能看上面的攻略；以后回来要做的事写在它的前提下面（「进入以下区域后：水声之渊」「第 2 次到达时」）；
  任务（可选的有标签）和各自的奖励，首领，流放之路 2 世界地图上的标记，工艺配方，以及通往哪里。文字里的区域名点一下就去
  那个区域的页面；在它之前还没去过的区域会先说出来。城镇列出本章的任务。
- **我的笔记**写在每个区域上，悬浮窗也会显示；**路线预设**保存你的笔记和选择的路线，可以复制成文字分享，也可以粘贴别人的。
- **流派攻略**：选择职业和流派，再选「赛季开荒」或「有通货」，就是一份从第一个区域到异界的完整攻略：每个阶段的宝石按插槽
  连线画出，新宝石标明来源，还有要点的那段天赋树、装备栏、在哪个区域做什么、继续之前要备好什么和常见问题；之后是按键顺序、
  为什么这么搭、先弄什么。打开时直接显示你角色所处的阶段和下一步要做的事，点区域名可以跳到它的页面，做完的步骤可以勾选，鼠标停在
  游戏术语上就有解释。**整套配置**把一个阶段放在一屏里，可以复制宝石连线、带交易链接的装备，或者整份攻略的 Path of Building 代码。宝石和装备可以在标题栏所选区服的交易网站上搜索。目前有两个流派：
  锐眼冰射（流放之路）和佣兵冰喷（流放之路 2）。[如何添加](src/leveling/builds/README.md)。
- **流程**：每一章的区域按遇到的顺序排列，标出你在哪、去过哪，以及区域等级。
- **悬浮窗**：游戏上方半透明的小窗，显示区域、简要攻略、方向箭头、区域的奖励、你的笔记和区域地图（地图可以收起），跑图时
  瞄一眼即可；在 Windows 上可以设为仅在游戏上显示（其他程序在游戏前面时隐藏）。
  **语音播报攻略**在进入区域时用系统对应语言的语音读出简要攻略。
- **帝王试炼**（流放之路）：当天某个难度的布局，来自 [poelab](https://www.poelab.com)。**打开 poelab 迷宫布局**会在 POBT 的窗口里显示 poelab
  当天的帝王试炼页面，和在 poelab.com 上一样（广告照常显示）：页面上的 compass 文件（布局图下方链接的 `.json`）由页面
  自己取得，就像你下载它一样，然后窗口关闭。下载好的 compass 文件也可以打开或拖到卡片上，或粘贴它的 JSON。跑的时候，你所在的房间画得
  很大（页面和悬浮窗里都有，悬浮窗里代替区域地图）：它的门按 compass 给的方位（东北、西……）画在四边和四角，每扇门标出通往
  的房间和那个房间里有什么，去伊泽洛最短的那扇门标绿色并写「下一步」，上方也用文字说「下一步：走东北门，去……」。房间本身的
  形状没有画：没有可自由使用的房间图，所以房间画成一个方框、门在四周。下面是整张布局：每个房间用你的语言命名（腾讯服按该
  难度的译名），钥匙、金门银门、黑影祭坛、阿格斯和陷阱用图标标出，还有升华试炼、伊泽洛、去伊泽洛的路、你在哪和去过哪。
  载入的布局不是你正在跑的难度时会明确说出来，一键去载入正确的那份。日志按区域 ID 记下游戏生成的每个房间，各客户端、各语言都一样；它在游戏里的英文名
  （data/labyrinth.json，取自游戏文件）就是 compass 上的名字，同名的房间取挨着上一个房间的那个（走回头路的按种子认出）。
  认不出时，点一下你所在的房间。布局保留到换日（UTC 零点）。请支持 poelab：跑帝王试炼时保持它的页面打开，并关闭广告拦截。

区域按 ID 识别（`Generating level 12 area "1_1_7_1"`），各客户端、各语言都一样，所以腾讯服和其他客户端一样能用；
名字以你的语言显示（简体中文用腾讯服的译名）。它只在本机读取：游戏日志，以及流放之路 2 客户端里章节地图用的图片；不修改游戏文件，不碰运行中的游戏和内存，也不发送任何东西。区域
数据来自 [exile-leveling](https://github.com/HeartofPhos/exile-leveling)（流放之路）和游戏自身的文件（流放之路 2），
流放之路各语言的名字来自 [poedb](https://poedb.tw)；任务、奖励、首领和区域相连来自 poedb 和 [poe2db](https://poe2db.tw)
（`scripts/leveling-facts.mjs`）。

## 构筑编辑器

除了 Path of Building 自己的页面，构筑编辑器还有下面这些。页面上的每个数字都由 Path of Building 在打开的构筑上计算，
POBT 只负责摆放。

- **总览**：构筑一览（职业、等级、主技能、Path of Building 的主要数值），它的数据指出的问题（闲置的武器套装、空的珠宝
  插槽、未满的抗性、没点的天赋点、Path of Building 自己的警告），装备、技能和基石天赋，以及分享：构筑代码，或用
  Path of Building 的分享上传到网站。
- **天赋树**：Path of Building 的 **显示节点强度**（热力图、最有价值节点的报告，以及和构筑里另一棵天赋树 **比较**），
  和它的永恒珠宝工具（仅流放之路）：一颗珠宝、征服者和种子放进插槽的效果，以及按权重搜索种子，每个结果都带交易搜索。
- **技能**：**优化辅助宝石** 把能连到该组技能的每个辅助都试一遍（加入该组，或替换其中一个），按增益排序；**召唤物**
  列出幽魂（流放之路 2 是同伴的野兽）或技能自己的召唤物，按各自给构筑带来的变化排序。
- **配置**：**场景** 就是 Path of Building 的配置集：切换、新建、复制、删除，从预设开始（打木桩、刷图、打 Boss、打巅峰
  首领、打超级巅峰首领），复制为 JSON 和导入，以及 **场景对比**：在每个场景下计算构筑。
- **分析**：构筑当前样子的 AI 分析（见上文）。

需要选构筑的地方，构筑列表有 **最近**（所有构筑，最近保存或打开的在前）和 **目录**（和 Path of Building 的构筑列表一样
按文件夹），以及搜索。

## MCP：让 AI 打理你的构筑

POBT 启动后就通过 [Model Context Protocol](https://modelcontextprotocol.io) 把你的构筑交给本机的 AI（Claude Code、
Codex、Cursor…），地址 `http://127.0.0.1:49271/mcp`（Streamable HTTP，只对本机开放）。标题栏的 **MCP** 打开接入引导：
服务地址、各客户端的命令或配置（Claude Code 和 Codex 可一键添加）、用 curl 测试，以及关闭它的开关。Claude Code：

```sh
claude mcp add --transport http pobt http://127.0.0.1:49271/mcp
```

其他客户端把同一地址作为 HTTP 服务器添加即可；只能启动 stdio 服务器的客户端（Claude Desktop）可以通过
`npx -y mcp-remote http://127.0.0.1:49271/mcp` 连接。AI 操作的是构筑编辑器里打开的构筑，用的是 Path of Building 自己的
计算，它做的每个改动都立刻显示在编辑器里：

- **读取**：供分析的构筑摘要、POB 计算的各项数值、计算页及其明细、技能、装备、天赋树、配置和场景、笔记。
- **修改**：打开、新建和保存构筑；添加技能组和宝石，装备物品（先试装，看 POB 的对比），点天赋和专精，设置配置和笔记。
- **优化**：Path of Building 的节点强度、辅助宝石搜索，以及各配置场景的对比。
- **维护构筑**：列出、重命名、复制、移动和删除构筑与文件夹；从账号重新导入角色更新对应的构筑，保留每个构筑的笔记和配置。

提示词（`analyze_build`、`optimize_build`、`update_character_builds`）可以直接发起这些任务；打开的构筑也作为资源提供
（`pobt://build/digest`、`pobt://build/code`）。

## POBT Pro

POBT Pro 是 POBT 的增值组件，面向交易和更深入的构筑拆解：通过浏览器扩展在构筑上试交易网站的物品、成装清单、槽位的替代
装备与传奇、加权市集搜索和所在服务器的价格；伤害乘区、技能深度拆解、词缀收益、防御实验室和增强的 AI 分析；天梯匹配、
差距诊断和多构筑对比。它运行在你已安装的 POBT 上，在标题栏的 **Pro** 登录 Pro 账号后安装。上面列出的功能都保持免费。

## 两代界面：Lua 经典版与 NSH 重绘版

POBT 先后有过两代界面。

**经典版（POBT 0.1–0.4）**：POBT 最初是 Path of Building 原窗口的翻译器。Path of Building 用 Lua 编写，界面经由一个
小型图形运行时绘制。POBT 用自己的程序替换了这个运行时，运行同一套 Lua 代码，在文字上屏前完成翻译。布局、控件和字体
仍是 Path of Building 原来的样子。

<p align="center"><img src="website/public/screenshots/classic-zh.webp" alt="经典版：翻译后的 Path of Building 原 Lua 界面" width="800"></p>

**新版（POBT 0.5 起）**：构建界面全部用 [Native Shell](https://nsh.dev) 重新绘制：天赋树、技能、物品、计算、配置与
备注，文字、输入框、菜单和滚动都是真正的界面控件，不再是翻译后的位图界面。所有计算仍由 Path of Building 的 Lua 代码
完成：它在后台无窗口运行，结果准确，并随 Path of Building 的每次更新自动跟进。构建列表读取 Path of Building 的构建
文件夹，保存时写回同一个文件，两边共享所有构建。

经典版窗口仍然可用：在首页勾选 **经典版 PoB**，POB Tab 就会显示它。

## 性能

POBT 可以代替 Path of Building 自带的程序使用：它运行的是 Path of Building 自己的代码，只是用 POBT 自己的程序代替了
`Path of Building.exe` 和它的图形运行时。在同一台电脑上，打开同一个 BD、停在天赋树页实测：

| | POBT 0.2.0 | Path of Building 2.68.1 |
| --- | ---: | ---: |
| 启动到看到 BD | **2.70 秒** | 3.38 秒 |
| 启动到看到 BD 列表 | **1.51 秒** | 1.87 秒 |
| 空闲时 CPU | **单核的 8.0%** | 单核的 46.4% |
| 私有内存 | **893 MB** | 1,011 MB |
| 加载 BD 时的私有内存峰值 | **1,007 MB** | 1,507 MB |
| 工作集内存 | 725 MB | **517 MB** |
| 运行需要的原生文件 | 50 MB（压缩后 20 MB） | **28 MB**（压缩后 11 MB） |

测量方法：

- **版本**：官方发布的 POBT 0.2.0 安装包。
- **次数**：每项 5 次热启动取中位数。
- **测试机**：i7-13700KF、32 GB 内存、RTX 3060 Ti、Windows 11。
- **窗口**：两个窗口都是 1600×1000，且都在前台。
- **POBT**：显示中文。
- **启动时间**：以屏幕上出现 Path of Building 界面为终点。POBT 的时间等于打开启动器的时间，加上点击「启动」到出现
  Path of Building 界面的时间。
- **CPU 和内存**：在 BD 打开、加载平稳后测 30 秒，CPU 取这 30 秒的平均占用。
- **原生文件**：各自运行需要的全部原生文件。Path of Building：exe、全部 DLL（图形、C++ 运行库、Lua 及其模块）和
  `SimpleGraphic` 及字体。POBT：自己的程序，加上它加载的 5 个 Path of Building 的 Lua DLL。两者共用的 Lua 代码和数据、
  POBT 的翻译文件都不计入。
- **工作集内存**：POBT 把天赋树的贴图放在内存里，Path of Building 放在显存里（POBT 只用一半显存）；翻译词典约占
  45 MB。其中大部分处于闲置状态：清空工作集后，两者都只用回约 70 MB。

## 下载

**[下载 POBT Windows 版（zip）](https://github.com/huacnlee/pobt/releases/latest/download/pobt-windows-x86_64.zip)**

1. 把压缩包解压到任意位置（右键 → 全部解压缩）。
2. 运行 `POBT.exe`。Windows 提示新程序时，点 **更多信息**，再点 **仍要运行**。
3. POBT 会自动找到 Path of Building；找不到时手动选择它的文件夹，或点「安装」从 GitHub 下载最新版。
4. 选好游戏和语言，点 **启动**。

也可以用 PowerShell 安装（会创建开始菜单和桌面快捷方式，再次运行即可更新）：

```powershell
irm https://huacnlee.github.io/pobt/install.ps1 | iex
```

macOS（Apple 芯片）或 Linux（x86_64、arm64）用下面的命令安装或更新：

```bash
curl -fsSL https://huacnlee.github.io/pobt/install.sh | bash
```

脚本会校验 checksum；macOS 把 `POBT.app` 放进「应用程序」，Linux 安装到 `~/.local/share/pobt`，并添加 `pobt` 命令和启动器入口。

## 运行需要

- 64 位 Windows 10 或 11
- 已安装 [Path of Building Community](https://pathofbuilding.community/)（流放之路 1、2 任一或全部）

## 常见问题

**Path of Building 更新了，POBT 跟得上吗？** 跟得上：POBT 运行的就是你安装的 Path of Building，照常更新即可。

**发现翻译错误或缺失？** 翻译是 [`trs/`](trs) 下的 CSV 文件，欢迎提 Issue 或 Pull Request，参见
[CONTRIBUTING.md](CONTRIBUTING.md)。

## 致谢

- [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding)：POBT 运行的构筑工具。
- [PoeCharm2](https://github.com/Chuanhsing/PoeCharm2)：翻译数据由其贡献者整理（[`trs/SOURCE.md`](trs/SOURCE.md)）。
- [Native Shell](https://nsh.dev)：POBT 使用的框架。
- [poenavi](https://github.com/buri34/poenavi)（MIT，作者 Buri）：剧情 Tab 的攻略（已翻译）；[Exile UI](https://github.com/Lailloken/Exile-UI)（MIT，作者 Lailloken）：剧情的区域布局图；[poelab](https://www.poelab.com)：帝王试炼的每日布局（来自你载入的 compass 文件）；[exile-leveling](https://github.com/HeartofPhos/exile-leveling)（MIT）：剧情的区域、任务和宝石数据。
- [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)（MIT，作者 SnosMe）：查价的部分内容。

Path of Exile（流放之路）是 Grinding Gear Games 的商标。POBT 与 Grinding Gear Games 及 Path of Building Community
无关。POBT 以 [Apache License 2.0](LICENSE) 开源。
