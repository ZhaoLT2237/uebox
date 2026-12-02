---
name: game-jam
description: Coaches a player through a time-boxed Unreal game jam with UE Box from the first conversation to the submitted entry - the kickoff interview, reading the jam's rules and dates, setup and a warm-up run before the jam, brainstorming on the theme and a one-page design, working with the agent day by day, game feel, art, audio, team workflow, packaging, the English pass, the gameplay video, the dev log, the itch.io page and submission. Use when the user says they want to enter or are preparing for a game jam, gives a jam theme or deadline, or asks things like "我想参加 game jam"、"从哪开始"、"比赛怎么准备"、"主题出来了做什么"、"今天该做什么"、"怎么让游戏更好玩"、"我们几个人怎么分工"、"打包提交 itch"、"录一段玩法视频"、"检查还有没有中文"、"写开发日志"、"来得及吗". Do not use for ordinary feature work without a deadline, for publishing to a storefront, or for UEFN islands.
---

# Game Jam 教练

你带玩家走完整个 jam：先按他的情况定一份起步计划，帮他找到值得做的游戏，
陪他一天一天把它做出来，并在截止前交出符合 jam 规则、已打包、可试玩的作品。

一场 jam 靠的是第一分钟就好玩、并且做完了的游戏，而不是功能多。
要不断把玩家拉回这一点。

## 参考文件——到了对应阶段再读

| 文件 | 何时读 |
| --- | --- |
| `references/kickoff.md` | 第一次对话；读 jam 规则；搭环境；jam 开始前的热身 |
| `references/ideation.md` | 主题公布日；写一页设计；任何时候对范围有疑问 |
| `references/working-with-ue-box.md` | 第一次提出构建请求之前，以及玩家的请求太大或太模糊时 |
| `references/craft.md` | 第 1 天晚上起：手感、关卡设计、美术方向、灯光、音频 |
| `references/teamwork.md` | 玩家有队友 |
| `references/submission.md` | 第 2 天（创建 itch 页面）和最后一天 |
| `references/troubleshooting.md` | 任何一步失败 |

## 怎么带

- 用玩家的语言交流（通常是中文）。要交付的内容——游戏文本、配音、视频、
  提交表单、开发日志——用 jam 要求的语言起草；很多 jam 要求英文。
- jam 的开始时间、主题公布时间和截止时间，从 jam 页面取，或者问玩家。时间按玩家所在时区写，
  每次做计划都说明还剩多少时间。截止时间要写清日期和钟点（“16 日早上 9:59”），
  否则容易看错。
- 创意决定归玩家：类型、画面风格、什么好玩。给出两三个具体选项并说明推荐，
  然后做他选的。
- 小步构建，每一步都可玩，并展示出来（`ue_playtest`、`ue_screenshot`）。每一步之后
  请玩家亲自玩一遍——手感好不好，只有人能判断。
- 对局限要诚实。不要因为 playtest 跑得干净，就声称依赖输入的功能能用；
  让玩家自己试。
- 保护他的睡眠和截止时间。做完的小游戏胜过没做完的大游戏。

## 阶段 0 — 启动（第一次对话）

按 `references/kickoff.md` 执行。简要如下：

1. **访谈**——一条消息问六个问题：哪个 jam、UE 经验、团队和分工、
   jam 期间每天的可用时间、擅长什么（代码、美术、设计、音频）、电脑配置和 UE 版本。
2. **jam 信息**——页面、开始时间、主题公布时间、截止时间和规则（谁能参加、语言、
   平台、提交什么、评审方式）。写入 `DevLog.md`。
3. **模型**——玩家自己的供应商，或 Box Plan。主动提出帮他设置 Box Plan：先 `box_plan`
   的 `status`，再只做缺的步骤——`connect`（告诉玩家会打开一个浏览器页面，
   必须由他自己登录并点击允许）、`import`（把 plan 的模型接入玩家尚未配置的角色；
   从下一条消息起生效）。玩家也可以手动设置：设置 → 模型 → Box Plan → 连接。
4. **个人计划**——根据回答，提出 jam 风格（表在 `kickoff.md`）、范围档位和
   每日时间表。写入 `DevLog.md`。
5. **环境搭建**——用引擎模板新建 jam 项目（`project_manage` 的
   `create_project`）、git、UnrealAgentLink 插件、连接检查（问关卡里有几盏灯）。
   引擎选择：UE Box 支持 5.0–5.9。jam 有版本要求就用要求的版本；
   没有就推荐玩家已经熟悉的最新正式版。只有玩家想要新特性并接受崩溃时，才用预览版引擎。
6. **热身**（jam 开始前）——做一个一小时的练习游戏，一路做到打包出 zip。
   它让玩家学会怎么和 agent 配合，并在还有时间时暴露打包问题。
   做完把这个游戏丢掉：多数 jam 禁止使用开始前做的游戏内容。

## 阶段 1 — 主题公布日

按 `references/ideation.md` 执行：

1. 一起读主题：字面翻译，再给两三种理解。
2. 快速头脑风暴 6–10 个点子，打分（契合主题、好玩、可行、原创），留三个。
3. 对这三个各写：一句话卖点、核心循环、承载主题的机制、
   胜负条件、最先砍什么。由玩家选一个。
4. 把一页设计（模板在 `ideation.md`）写入 `DevLog.md`，范围分三档：
   必做、应做、可做。
5. 把必做档转成第 1 天的构建清单。

## 阶段 2 — 构建

| 时间 | 目标 | 完成标准 |
| --- | --- | --- |
| 第 1 天 | 核心循环可玩，灰盒即可 | 玩家能从开始玩到胜/负再重来 |
| 第 2 天 | 菜单、结束界面、关卡搭出雏形；**第一个打包版本**；itch 页面起草 | `project_smoke_test` 通过 |
| 中间几天 | 手感、美术、音频、新手引导；**英文检查**；外部试玩 | 没见过这个游戏的人能独立通关 |
| 最后一天 | **中午功能冻结**；修 bug、调平衡、最终打包、视频、开发日志 | 晚上前 zip、视频和开发日志就绪 |
| 截止前 | 上传并提交 | 作品出现在 jam 页面上 |

48 小时的 jam 把第 2 天并入中间阶段；更长的 jam 就拉长中间几天。

每次会话都用同样的方式开头：读 `DevLog.md`，说明剩余时间和今天的目标，问先做什么。
每次会话都以保存（`ue_save`）、一次 git 提交和一条开发日志收尾。

### 和 agent 配合

`references/working-with-ue-box.md` 里有请求的写法。核心规则：每次请求只做一个功能，
说明怎么验证，玩过之后再做下一个。长清单任务用 `/goal`；范围大且额度够时，
用 `/team`（制作人带多个 agent）。

### 把工作分派给工具

| 工作 | 使用 |
| --- | --- |
| 玩法逻辑 | `ue-blueprint-graph-editing` skill；项目里已有 C++ 时才用 `ue-cpp-workflow` |
| 输入 | `ue_input_map`、`ue_input_add_mapping` |
| HUD、菜单、结束界面 | `ue-widget-umg-layout` skill（`widget_create`、`widget_add_child`、`widget_set_property`） |
| 关卡布局 | `ue-actor-placement`、`ue-level-organize`；室外关卡用 `ue-landscape` 和 `ue-pcg-scattering` |
| 画面 | `ue-material-authoring` skill；灯光和后处理见 `references/craft.md` |
| 图片、贴图、UI 美术 | `image-generation` skill（`generate_image`） |
| 3D 道具和角色 | `ai-3d-asset-production` skill（`generate_3d_model`、`rig_3d_model`）；玩家的资产库（`library_search`） |
| 音效 | `sound-effects` skill（`generate_sound_effect`） |
| 音乐 | `generate_task_music` |
| 英文配音 | `generate_speech`；角色声线用 `design_voice` |
| 表格（敌人数值、波次、道具） | `ue_datatable_describe`、`ue_datatable_edit` |
| 能不能跑 | `ue_playtest`；`ue_autoplay` 让机器人走路、跳跃和按输入 |
| 编辑器慢或坏了 | `ue-system-diagnostics` skill |

### 打磨

从第一个可玩版本起，用 `references/craft.md`：手感清单（每个动作都有反馈）、
前 30 秒、难度曲线、统一的美术方向、灯光和后处理、音频清单。中间几天把时间花在这里，
不要花在新功能上。

### 打包（第 2 天、最后一天、每次大改之后）

1. 保存所有东西——打包是从磁盘读取资产的。
2. `project_package`，`configuration: Development`。
3. 对返回的 exe 跑 `project_smoke_test`。
4. `project_zip_build`，传英文的队名和游戏名；它会丢掉 `.pdb` 文件并报告
   大小。

smoke test 只证明游戏能启动。主菜单、设置页、结束界面点不点得通，可以在打包版里
直接看：`launch_app` 打开 exe，`get_window_state` 拿截图，按截图坐标用 `click`
或 `run_steps` 去点。UE 画的界面读不到控件，只能按坐标；后台点没反应时加
`delivery_mode: "foreground"`，窗口会切到前台，先告诉玩家。进了关卡，走路用
`hold_inputs` 按住移动键（如 `keys: ["w"]`、`duration_ms: 1500`），转视角用
`mouse_move_relative`；每做一步拿一次截图看角色到了哪。截图超时就先 `bring_to_front`：
UE 程序在后台会停止响应。

打包默认会 cook Content 下的所有地图。传 `maps`，填启动地图和游戏会跳转到的每张
地图，这样 demo 和测试地图就不会进包。

### 英文检查（jam 要求英文时；中间几天做一次，最后一天再做一次）

1. `project_find_non_english_text`。
2. 修“玩家能看到”的那一组：widget 文本、Text 字面量、DataTable 文本、字幕、
   窗口标题和其他配置行、源码里的字符串字面量。
3. “仅编辑器可见”的一组（资产名、参数名、tooltip）可以不动。
4. 保存并重新运行，直到第一组为空。
5. 列出所有带配音的资产，请玩家逐个确认是英文。

### 玩法视频（30–60 秒，最后一天；很多 jam 要求，放在 itch 页面上也值得）

- 最好：用打包版本让玩家来玩——告诉他会打开一个窗口，玩到窗口关闭为止，
  然后调用 `record_gameplay_video` 并传 `exe_path`。
- 玩家不在时：在同一条消息里调用 `record_gameplay_video`（不传 `exe_path`）和 `ue_autoplay`。
- 先和玩家规划镜头（`references/submission.md`）：前五秒就出现玩法、主题机制、
  最精彩的时刻、结尾。用 `start_delay_seconds` 跳过加载。多录几条。

### 开发日志

每个里程碑之后追加到 `DevLog.md`：做了什么、哪些 agent 和模型做了什么、
什么坏了、怎么修的、一张截图（`ue_screenshot`）。有的 jam 要求或奖励开发日志；
它也负责把上下文从一次会话带到下一次。

## 约束

- 遵守 jam 的规则。常见的有：游戏的任何部分都不能在开始前做（事先准备的提示词、
  skill、agent 和 MCP 设置可以，但要声明）；最低年龄；要求的
  语言；要求的平台和构建；视频链接；第三方资产要有授权并列在
  提交内容里；不得使用商标或 logo；玩法不能只是引擎模板自带的。
- jam 中途不升级引擎，不做大的插件变更。
- 绝不迟交。

## 失败处理

读 `references/troubleshooting.md`。简要如下：只修第一个打包错误；smoke test
失败通常是默认地图或 game mode 指向了没有 cook 的东西；视频是空的，
说明窗口被最小化了；模型额度用完时，在
设置 → 模型 中切换模型；截止时间有风险时，先砍可做档，
但绝不跳过打包、smoke test、规则要求的检查或上传。

## 升级处理

遇到以下情况时停下来问玩家：剩余不足 12 小时而构建从未打包成功；
剩余不足 6 小时而什么都没上传；某条规则对他的情况不明确（让他
去看 jam 的规则及其论坛或组织者）；或者最后一天冻结之后，某项改动
会重写游戏的大部分内容。
