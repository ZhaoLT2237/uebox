---
name: ue-editor-inspection
description: Look at the viewport, read project settings and .uproject metadata, check which levels make up the world, and change engine config values. Use when you need to see the scene, confirm a project setting, check which plugins and modules the project uses, or work out why the game looks different from the editor. Do not use for editing assets or actors.
---

# 编辑器检查

已在 UE 5.5.4 + UnrealAgentLink 上验证。

## 用户说「这个」时，先看再问

`ue_get_selection` 会报告用户当前打开和选中的内容。只要请求指向某个东西却没说名字——「改一下**这个**节点」「**这个** actor 太高了」「把**这些**重命名」——就调用它。它比问「是哪一个？」更省事也更准确。

它返回的内容：

- `focusedEditor` — 真正在最前面的资产编辑器（按最后激活时间），不是随便哪个打开的编辑器。
- `focusedGraph` — Blueprint 编辑器当前显示的 graph。
- `selectedNodes` — 该 graph 中选中的节点，每个都带 `node_id`，可以直接传给 `ue_bp_*` / `ue_material_*`。不用先取 graph 再去查 id。
- `selectedActors` — 在视口或 outliner 中选中的 actor。`label` 是用户看到、也是用户说的名字；`name` 是内部名字。
- `contentBrowser` — 在 Content Browser 中选中的资产和文件夹。

每个列表最多 50 条。当 `*_truncated` 为 true 时，随附的计数才是真实总数——不要把可见的条目当成全部。

**它看不到的：** 仅仅位于光标下的东西——按钮、菜单项、Details 面板里的一行。它读取的是选择和焦点，不是指针下面的控件。如果用户问「这个按钮是做什么的」，请他提供截图。

什么都没选中本身就是一个答案，不是缺口。不要自己挑一个看起来合理的资产——说明你看到了什么，然后询问。

## 截图会返回图片——要看

`ue_screenshot` 捕获视口，并把图像直接交还给你。只要改动有可见的结果——光照、材质、actor 摆放、关卡布局——就用它。

工具报告 `success` 只能证明调用成功，不能证明场景看起来对。截图后，看图，并描述你实际看到的内容。如果和用户的要求不符，继续之前先说出来。

`show_ui: false`（默认值）直接渲染场景，所以即使编辑器窗口被最小化、被遮挡或未获得焦点也能工作。画面里只有场景，没有 outliner、details 面板和对话框。

`show_ui: true` 则抓取整个编辑器窗口：面板、菜单，以及最上层的模态对话框。用户提到屏幕上的东西——错误弹窗、面板里的某个值、按钮在哪——时用这个。它是屏幕抓取，不是渲染，所以 `resolution`、`world` 和 `warmup_frames` 在这条路径上不起作用，也没有曝光漂移。

它抓取哪个窗口：如果有打开的模态对话框就抓它（即使你指定了窗口——对话框正在阻塞那个窗口），否则抓用户最后操作的窗口——浮动的 Blueprint 或 Material 编辑器也算。回复里的 `window_title` 会说明抓到的是哪个；得出结论前先看它，因为抓错窗口的截图看起来一切正常。要明确指定窗口，传 `window`，值为资产名或路径（`BP_Door`、`/Game/BP/BP_Door`），或传 `level` 指主关卡窗口；`window` 只能与 `show_ui: true` 一起使用。`window_source: fallback` 表示回退到了主窗口——不要把它当作用户正在看的内容。

### PIE 运行时，它捕获的是游戏

编辑器世界和运行中的游戏是两个独立的世界。PIE 运行时，捕获跟随游戏——从玩家视角看到的 play world——因为那是用户正在看的。回复会说明抓到的是哪个：`world` 是 `pie` 或 `editor`，`view` 是 `player` 或 `viewport`。根据图像得出运行时结论之前先看这两个字段。

传 `world: "editor"` 可以覆盖——只在 PIE 运行时，你又明确想检查编辑器场景本身时有用，例如关卡里 actor 的摆放。

### 操控运行中的游戏

看到游戏不等于玩游戏。有两个工具负责这件事，且只有在 `ue_playtest` 已经有东西在运行时才有意义：

- `ue_input_map` — 这个游戏能响应什么：input action 以及绑定到它们的按键。先读它；猜一个没有绑定的按键，看起来和功能坏了完全一样。
- `ue_inject_input` — 在**运行中的**游戏里模拟一次输入。没有东西在运行时会失败，而「按钮没反应」的报告，通常就是因为「游戏根本没在运行」。

检查「这个交互到底能不能用」的流程是：`ue_playtest` 启动，`ue_input_map` 了解绑定，`ue_inject_input` 执行操作，`ue_screenshot` 看结果。

当检查需要多个输入——走到某处，再按某个键，再等结果——时，`ue_autoplay`（实验性）会在它自己的 play session 里替你操作：给它一个目标（`reach_actor` / `press` / `until_log`），或一句话的 `objective`。在被测逻辑里放一个 PrintString，并把它作为 `until_log` 传入；那一行出现才是唯一的证明，bot 自己说完成了不算。它在平地和 navmesh 可达的目标上可靠，当路线需要跳上台阶或跨越缺口时常常失败，所以「没走到」更可能是地形问题，而不是 bug。它直接移动角色，绕过按键绑定，因此永远不能证明玩家的按键可用——那仍然要用 `ue_inject_input`。

### 一帧看不出一次运行

只在运行结束时截一张图，里面没有时间信息。角色有没有移动、门什么时候开的、屏幕在第几秒变黑、有没有东西生成后又消失——这些信息在一张图里都不存在，而这张图看起来仍然足够合理，足以支撑一个很有把握的错误答案。

`ue_playtest` 配合 `frames: 9` 会对运行过程采样，并返回**一张**拼接的时间线图，每个格子标有序号和秒数，从左到右、从上到下。用 `frame_times` 把采样点固定在某个事件周围，而不是平均分布。每个格子只有几百像素宽：足以看出东西在哪、是否移动、屏幕是否变暗；不足以看材质细节、小道具或任何文字。看不清时要明说。

### 亮度的可信度取决于曝光是否锁定

每次捕获都会报告该帧使用的曝光（`exposure`，以及 `message` 里的一行）。在谈论亮度之前先读它。

- **手动曝光**（未绑定的 PostProcessVolume，Metering Mode = Manual）：捕获、视口和运行中的游戏亮度一致。图像显示的就是玩家看到的——可以据此判断亮度、过曝和欠曝。
- **仅由编辑器视口锁定**（`exposure_source: viewport`）：在编辑器内成立，但 PIE 和打包版本仍然遵循项目和 post-process 设置。
- **自动曝光**：每个视图收敛到自己的亮度，变暗的场景会被拉回来。图像没有亮度基准。要判断或调整光照，先锁定曝光，再调 Exposure Compensation。

**绝不要把光照问题当作「截图偏差」结案。** 这是这里以前的建议，后来变成了借口：2026-09-26，一位关卡美术调了四轮灯光，每一帧都偏蓝发灰，最后却归咎于截图——而用户的视口同样亮。未锁定：先锁定，再调整。已锁定：问题就在场景本身。

无论曝光如何，位置、材质颜色、灯是否打开、阴影方向和构图都是可靠的。需要数字而不是印象——过曝/死黑、区域亮度、色板——传 `measure: true`（见下面「要测量，不要目测」）。

### 要测量，不要目测

仅凭一张图判断「光照对不对、好不好看」是你最薄弱的能力，而给自己做的场景打分会让你倾向于「已经很好看了」。当问题涉及光照、后处理或整体观感时，传 `measure: true`。回复会增加一个 **测光** 块，它是在本地根据保存的 PNG（玩家看到的 tonemapped 图像）算出来的，另外还有第二张图：

- 亮度均值及 5 / 50 / 95 百分位，以及 5–95 的跨度。
- 过曝纯白和死黑像素的占比。
- 画面上、中、下三等分：亮度、色度、冷暖（R − B）和色相。
- 最常见的五种颜色及其占比。
- 明度研究图：左边是灰度，右边是三个固定色调（暗 / 中 / 亮）。

使用方法：

- **⚠️ 开头的行在任何风格下都是缺陷**：高光过曝、暗部死黑、跨度窄到没有层次。要修。
- **三等分是几何划分，不是检测出的天空和地面。** 在平视的室外镜头里，上方通常是远景，通常比前景更亮、饱和度更低、更偏冷。室内、俯视镜头和刻意的风格可能打破这个规律。要和参考图比较，不要和某条规则比较。
- **看明度研究图中的三色调那一半。** 如果主体和背景落在同一个色调里，无论颜色怎样，它们在画面里都分不开。整帧都是中间调，就没有光线结构。
- **比较，不要打分。** 改动前后从同一个相机测量，报告差值。一对朝正确方向变化的数字，胜过一个形容词。
- 没有手动曝光时，亮度数字只描述这一帧（回复里会说明）。先锁定曝光。

## 拍之前先对准相机

视口显示的是编辑器相机恰好对着的地方。画面为空或全黑，几乎总是因为相机没有对着你改的东西——这**不**代表改动失败。不要仅凭空画面就报告失败。

`ue_focus_viewport` 解决这个问题：给它 `names`（World Outliner 里显示的 label，不是类名或资产路径），相机会对这些 actor 取景，就像有人选中它们再按 F 一样。然后截图。

```
ue_focus_viewport  names: ["BP_Chair"]
ue_screenshot
```

### 要看物体的一部分，用 `region`

只给 `names` 会对**整个** actor 取景。想看一棵树的树干却这样做，得到的是整棵树占满画面，树干只有几个像素高。

```
ue_focus_viewport  names: ["SM_OakTree2"], region: "bottom"
ue_screenshot
```

`region` 把包围盒按纵向分成三等分：树干 / 柱子 / 底座 → `bottom`；树冠 / 屋顶 → `top`；箱子的主体 → `middle`。

当 `region` 不是 `whole` 时，相机还会调整为**水平**视角，而不是保持视口原有的向下倾斜——看物体的某一部分，是走到它面前，而不是悬在它上方。

**不要**退回去自己计算相机坐标再用 Python 设置。这条路有个陷阱：`unreal.Rotator` 的位置参数顺序是 `(roll, pitch, yaw)`，所以传入 `(pitch, yaw, roll)` 会悄悄把你的 yaw 放进 pitch 的位置，把相机对准地面。没有任何报错；每一步都报告成功；只有看图才会发现。如果确实需要自定义角度，改为向本工具传 `direction` 和 `distance`。如果必须用脚本控制相机，请用关键字写 `unreal.Rotator(roll=…, pitch=…, yaw=…)`——`ue_run_python_script` 会拒绝位置参数的写法。只要是你的某个工具移动了视口，下一次 `ue_screenshot` 会说明（「the viewport was last moved 12 s ago by `ue_run_python_script`」）：出现这一行后如果画面只有天空，说明是你的相机调用有问题，不是场景缺失。

`direction` 可以是 `current`（默认）、`horizontal` 或 `top`。故意没有 `front`/`left`/`right`——引擎不知道道具的哪一面是正面，所以这些值大约一半时候是猜错的。

### 截图之前先检查这些

- `aim.on_target: false` — 相机实际上没有对准目标（`aim.error_degrees` 表示偏了多少）。截图之前先修正取景。
- `occluded_by` — 相机和目标之间有东西。`occluded_by_self: true` 表示目标自己的几何体挡住了，正是树冠遮住树干的情形。**没有结果不代表可见**：植被和装饰性 mesh 往往完全没有碰撞，所以射线会直接穿过去。
- `bounds` — 目标的 `center` / `extent` / `min` / `max` / `height`，每次 focus 都会返回。用它来规划镜头，或推断形状（「这个树冠又宽又低，所以从上面看不到树干」）。不需要另外再查询。
- `moved: false` — 相机没有移动。
- `transition_settled: false` — 相机还在移动；现在截图会拍到移动中途。
- `hidden_in_editor: [...]` — 对准了，但这些 actor 被隐藏，所以画面会是空的。不要去找一个并不存在的 bug。
- `distance` 远大于物体应有的距离 — 它的包围盒被某个巨大的不可见组件（trigger volume、landscape）撑大了。主体在画面里可能只是一个小点。

有一个值得知道的限制：**它会改变用户正在看的内容**，并且会替换他的选择（选中就是 focus 的工作方式）。用它来验证视觉结果，或向别人展示东西——不要条件反射式地使用。

## 读取某个组件，而不是第一个匹配项

`ue_get_actor(properties)` 接收顶层名称，读取第一个拥有该属性的组件。当一个 actor 有两个 mesh——一个旧的隐藏的和一个新的可见的——有一半时候读到的是错的那个。`ue_inspect_components` 按组件读取：每个 slot 实际渲染使用的材质、overlay 材质、Custom Depth 和 stencil（描边）、可见性、mesh 和 anim blueprint，以及任意带点的属性路径（`BodyInstance.CollisionProfileName`）。传 `blueprint_path` 时，则读取 class defaults 和组件模板（`object_properties` 用于 CDO 字段，例如 montage 映射）。它是只读的，所以只读子任务也可以用——不需要 Python。

## 「编辑器里看着对，一运行就不对」——先查关卡

一个 world 通常不止一个关卡。子关卡有**两个互相独立的开关**：在编辑器中可见，以及在游戏中加载。两者的默认值不同，所以一个子关卡在视口里显示得好好的、运行时却从不加载，是一种普通、不起眼的状态——不是内容里任何地方的 bug。

背景、地面、灯光设置和 post-process volume 经常被打包成一个子关卡。当那个关卡没有加载时，游戏会一片漆黑或平淡无光，而日志干净，每个工具都报告成功。

`ue_get_levels` 一次调用就能回答这个问题。先读 `editor_only_levels`——这些在编辑器中可见，在游戏中不可见。`mismatch_reason` 说明是两种问题中的哪一种，它们需要不同的修复：`not_loaded` 表示游戏从不加载该关卡（`always_loaded: true`），而 `loaded_but_hidden` 表示它已加载并在 tick，但不渲染（`should_be_visible: true`）。对第二种情况去设置 `always_loaded` 没有用——那个开关不会触及可见性标志。

**在检查材质、`bHidden` 或 construction script 之前，先来这里。** 这三个是通常最先想到的猜测，而对这种症状它们通常是错的；2026-09-07 的一次真实会话，大部分时间都花在逐一排除这三项上，最后答案却是一个运行时从未加载的子关卡。

用 `ue_set_level_streaming` 应用修复。执行时有三件事要明确告知用户：

- 修改 streaming 方式**不能**用 Ctrl+Z 撤销——要还原，用原来的值再调用一次工具，然后用 `ue_get_levels` 确认确实改回去了；
- 如果该关卡没有加载，在同一次调用里传 `visible_in_editor: true`——这会先加载它；
- streaming 设置存放在 persistent level 里，所以之后要 `ue_save_level`，否则会丢失。

回复里的 `changed` 只列出实际变化的字段。`changed` 为空表示什么都没应用——不要据此报告成功。

`is_world_partition: true` 且子关卡数为零是正常的。World Partition 按空间网格划分内容，运行时加载什么取决于距离和 data layer——上面的子关卡标志不适用。游戏运行期间它还会生成 runtime cell；它们被单独计为 `world_partition_runtime_cells`，并且有意不放进不匹配列表，因为它们是编辑器世界里不存在的临时对象。

`ue_playtest` 也会返回它实际运行的 world 的 `levels`，所以一次 playtest 就能告诉你有没有东西没有进入游戏。

## 项目信息

- `ue_get_project_info` — 名称、路径、引擎版本、当前关卡、Lumen/Nanite 状态、模块、已启用的插件和目标平台。开销小；需要了解项目的整体情况时调用它，不要猜。它回答「这个项目用了什么」。
- 做插件清单时传 `include_disabled_plugins: true`——默认只列出已启用的。

## 读取和写入 config

`config_name` 是 `Engine`、`Game`、`Editor`、`EditorPerProjectUserSettings` 之一——**不是**文件名。传 `DefaultEngine` 会被拒绝并返回有效值列表，所以读错误信息然后重试。

```
config_name: "Engine"
section:     "/Script/Engine.RendererSettings"
key:         "r.Nanite.ProjectEnabled"
```

空值表示该 key 没有写入那个 ini——通常意味着使用引擎默认值，**不**表示该功能被关闭。不要仅凭一个空字符串就报告「Nanite 已禁用」；用 `ue_get_project_info` 或 console command 确认。

`ue_set_config` 写入项目级设置，值以字符串形式传入（`"True"`、`"1"`）。大多数渲染设置需要重启编辑器才生效——告诉用户，并且优先提出建议，而不是未经要求就修改。

它写入的是项目的 `Config/Default*.ini`（`EditorPerProjectUserSettings` 除外），所以改动会影响每个关卡、每个同步该项目的队友，以及打包后的游戏。写入之前：

- 当 key 是 cvar（`r.*` 之类）时，**先实时试一下**：用 `ue_run_console_command` 设置，观察，再还原——不会改动磁盘。只在启动时生效的 cvar 无法这样试。
- 用 `ue_get_config` **读取当前值**，这样你可以说出原来是什么，并能改回去。
- **写入之后**，回复里的 `applied_live: false` 表示运行中的编辑器仍在使用旧值；要在用户重启之后再检查效果，而不是之前。
