---
name: ue-widget-umg-layout
description: Build or edit a UMG Widget Blueprint — create it, place controls with anchors and sizes, swap or delete controls in an existing UI, set text/colour/any editable property, bind button clicks, expose controls as variables, and render a preview to check the result. Use when the user wants a HUD, menu or any in-game UI, or wants to change one they already have. Do not use for editing Blueprint node graphs, or for placing actors in the level.
---

# UMG Widget 布局

已在 UE 5.5.4 上用 UnrealAgentLink 验证：完整做出了一个血条 HUD，
并查看了渲染结果。

## 操作链

```
widget_create          根容器：CanvasPanel / VerticalBox / ScrollBox / GridPanel / …
widget_add_child       每个控件一次调用，自带初始布局
widget_set_slot        移动/调整大小/对齐已存在的控件
widget_set_property    文本、百分比、颜色、可见性——或按名称设置任何可编辑属性
widget_replace         原地把控件换成另一种类型（保留 slot、名称、事件）
widget_remove          删除控件及其子级
widget_make_variable   暴露控件，让 Blueprint 能驱动它
blueprint_component_event   绑定按钮的 OnClicked（component_name = 控件名称）
widget_get_hierarchy   读回真实的结构和 slot 数据
widget_preview         渲染并亲自看一眼
```

## 控件类型不止那几个

`control_type` 和 `root_type` 接受引擎认识的任何 Widget 类。具名的有
`Button`、`TextBlock`、`RichTextBlock`、`Image`、`CanvasPanel`、`VerticalBox`、`HorizontalBox`、
`Overlay`、`Border`、`ScrollBox`、`SizeBox`、`Spacer`、`ProgressBar`、`Slider`、`CheckBox`、
`ComboBoxString`、`EditableText`、`EditableTextBox`、`SpinBox`、`GridPanel`、`WrapBox`、
`UniformGridPanel`。其他的也可以：原生类用去掉 `U` 的名字
（`CommonButtonBase`），工程自己的 Widget Blueprint 用资产名（`WB_Text_Button`）或路径
（`/Game/UI/WB_Text_Button`）。如果一个名字匹配到两个 Widget Blueprint，错误里会列出两个路径。

滚动列表用 `ScrollBox`，文本输入框用 `EditableTextBox`，物品栏格子用
`UniformGridPanel`。不要拿你碰巧记得的那四种容器去拼凑它们。

`widget_add_child` 上的 slot 参数只对 CanvasPanel / VerticalBox / HorizontalBox /
Overlay 父级生效。往 ScrollBox 或网格里添加是可以的，但子级会用默认的 slot
设置落下。

## Preview 直接返回真实图像——要用

`widget_preview` 渲染 Widget，并把图像直接交给你。这是 UI 工具集里
唯一能告诉你做出来的东西看起来对不对的工具。

任何布局改动之后都调用它，并且真的去看那张图：控件重叠、文字
超出边缘、进度条颜色不对——这些在
`widget_get_hierarchy` 里都看不出来，对一个坏掉的布局，它照样会报告一棵看起来完全合理的树。

然后告诉用户你看到了什么，不要只说调用成功了。它*好不好看*
由用户决定；重叠、裁切和溢出则由你来发现。

它以设计器模式渲染：PreConstruct 会运行，Construct 和事件图不会。
游戏在运行时填入的任何内容，都显示为它的设计时默认值。

用游戏里真正会放的最长内容来预览，不要用占位文字：用
`widget_set_property` 设置最长的文本（`"Score: 1,250,000"`、最长的翻译、16 个字符的玩家名），
预览，然后把默认值改回去。`"Score: 0"` 放哪儿都放得下。

### 其他屏幕尺寸：改变宽高比，不只是分辨率

`widget_preview` 会像游戏一样，对你要求的尺寸应用工程的 DPI 曲线，
并报告它用的 `dpi_scale`。默认情况下 UMG 按屏幕短边缩放，所以 16:9 下的 720p、
1080p 和 4K 排出来的布局几乎一样——三个都预览说明不了什么。
真正改变布局的是宽高比，所以保持高度不变，改变宽度：

| 宽高比 | `width` × `height` |
|---|---|
| 16:9 | 1920 × 1080 |
| 21:9 | 2520 × 1080 |
| 16:10 | 1728 × 1080 |
| 4:3 | 1440 × 1080 |

如果结果里没有 `dpi_scale`，说明插件较旧，是按缩放 1 绘制的：此时只有
上面高度为 1080 的几行与游戏一致。

## 布局：添加时设好，用 `widget_set_slot` 修正

位置、大小、锚点和对齐都是 `widget_add_child` 的参数，所以添加控件时
就要定好。预览显示位置不对时，`widget_set_slot` 可以修改
已存在的控件——**绝不要为了微调位置而删掉再重新添加**，那样会丢掉
控件的属性、事件绑定和变量标记。

`widget_set_slot` 只接受一组参数，由父级决定是哪一组：

- 在 CanvasPanel 中：`anchors`、`position`、`size`、`alignment`、`z_order`
- 在 VerticalBox 中：`size_rule`、`padding`、`h_align`、`v_align`

两组都传是错误，不会替你猜。单独写 `anchors: "Center"` 会把控件的
*左上角*放在中心；真正居中还需要 `alignment: { x: 0.5, y: 0.5 }`。

```
anchors:  "TopLeft" | "Center" | "BottomRight" | "Stretch" | …
position: { x: 40, y: 40 }        ← x / y
size:     { width: 300, height: 24 }   ← width / height, NOT x / y
padding:  { left, top, right, bottom }
h_align / v_align: Fill | Left/Top | Center | Right/Bottom
```

`position` 和 `size` 用的键名不同。写错会得到明确的校验错误，不是
静默失败，所以可以修了重试——但第一次就要写对。

锚点决定屏幕形状改变时控件的行为。固定在角落的 HUD 元素要用那个角的锚点
（血条用 `TopLeft`，快捷栏用 `BottomCenter`）；
背景用 `Stretch`。全部选 `TopLeft` 会得到一个在任何
其他宽高比下都会错位的布局——用"Preview 直接返回真实图像"那一节的宽度表检查。

## 可以设置的属性

`Text`、`Visibility`、`IsEnabled`、`ToolTipText`、`Percent`、`FontSize`、`Justification`，以及
三个颜色属性：`FillColorAndOpacity`（ProgressBar）、`ColorAndOpacity`（TextBlock / Image）、
`BrushColor`（Border）。

颜色值是 **0..1 的浮点数**，不是 0..255：

```
{ "r": 0.85, "g": 0.12, "b": 0.12, "a": 1 }
```

`FontSize` 是数字，对 `TextBlock` / `RichTextBlock` 有效；它只改大小，
不动字体。`Justification` 在任何文本控件上接受 `Left` / `Center` / `Right`。

控件 Details 面板里的其他任何东西，都可以按属性名设置；插件通过反射找到它。
结构体的值传一个只含你要改的字段的对象，资产引用传
对象路径：

```
property_name: "Background"     (a Border)
value: { "DrawAs": "RoundedBox",
         "OutlineSettings": { "RoundingType": "FixedRadius", "CornerRadii": { "X": 8, "Y": 8, "Z": 8, "W": 8 } } }
```

放在这个 Widget 里的工程 Widget（如 `WB_Text_Button`）会暴露其作者
勾选了 **Instance Editable** 的变量——它的标签就是这样设置的（`InText` 之类）。
如果名字不对，错误里会列出该控件能接受的名字；从中选择。存在但
没有勾 Instance Editable 的变量会被拒绝并说明原因：告诉用户去勾选，不要绕过。

调用失败时，读返回里的 `error` 和 `hint`：它们会说明是控件
没找到、值类型不对，还是该控件类型根本没有这个属性。换个
属性名重试不是修复办法。

## 运行时更新文本：用 `TextBlock.SetText`，绝不用 `SetTextPropertyByName`

游戏运行中要变化的分数，是在 Blueprint 图里设置的，不是在这里。用
控件自己的成员函数——`TextBlock.SetText`、`ProgressBar.SetPercent`、
`Border.SetBrushColor`——直接写进 `blueprint_apply_graph`，
写成 `member_name: "TextBlock.SetText"`。

`blueprint_search_nodes` **找不到这些**。它的范围是函数库加上
Blueprint 自己的父类链，而控件类两者都不是。搜 `SetText` 返回的
是 `KismetSystemLibrary.SetTextPropertyByName`——那个节点是陷阱：它通过反射写
字段，不通知 Slate，值变了，但**屏幕永远不会重绘**。
变量读回来是对的，用户却盯着旧数字。

搜索里没找到某个函数，不代表它不存在。自己写出类名。

## 让它在游戏里显示出来

Widget Blueprint 在有东西创建它并把它加到视口之前，什么都不会显示。
把这一步写进玩家的 Blueprint（玩家 Character 或 PlayerController），放在 BeginPlay 上：

```json
{
  "blueprint_path": "/Game/Blueprints/BP_PlayerCharacter",
  "nodes": [
    { "id": "begin", "class": "Event", "member_name": "ReceiveBeginPlay" },
    { "id": "pc", "class": "Function", "member_name": "GameplayStatics.GetPlayerController",
      "pin_defaults": { "PlayerIndex": "0" } },
    { "id": "make", "class": "CreateWidget", "target_class": "WBP_HUD" },
    { "id": "show", "class": "Function", "member_name": "UserWidget.AddToViewport" }
  ],
  "connections": [
    { "from": "begin.then", "to": "make.execute" },
    { "from": "pc.ReturnValue", "to": "make.OwningPlayer" },
    { "from": "make.then", "to": "show.execute" },
    { "from": "make.ReturnValue", "to": "show.self" }
  ]
}
```

- `target_class` 设定 Widget 类，并给返回引脚那个确切的类型，这样后面的节点
  可以调用该 Widget 自己的函数。它必须是 Widget Blueprint；Actor 用 `SpawnActor`。
- `AddToViewport` 需要 `UserWidget.` 前缀；没有的话，查找只会在
  Blueprint 自己的类里搜。
- `blueprint_compile` 之后，运行 `ue_playtest` 并看截图：Widget 应当
  显示在屏幕上。编译只能证明图是合法的。
- 之后有东西要更新或关闭它的话，把返回值存进变量
  （`Widget.RemoveFromParent`）。
- 菜单还需要把输入路由给它：用 `WidgetBlueprintLibrary.SetInputMode_UIOnlyEx`（或
  `SetInputMode_GameAndUIEx`）加上 player controller，再用 `VariableSet`
  把 `PlayerController.bShowMouseCursor` 设为 true。关闭时两者都要还原
  （`SetInputMode_GameOnly`）。没有这一步，菜单能画出来，但鼠标仍被游戏占着。

## 检查它确实显示在屏幕上

`widget_preview` 渲染的是 Widget 资产，用来检查布局、颜色和尺寸是对的。

对于"我的 HUD 在游戏里真的出来了吗"，`ue_screenshot` 和 `ue_playtest` 的**默认**方式
没用：它们渲染的是场景，而 UMG 是画在场景上面的一层。一张看起来干净、
没有 HUD 的截图什么也证明不了。三种有效的办法：

- `ue_screenshot` 加 `show_ui: true` —— 抓取用户看到的编辑器窗口，
  包括 PIE 视口和 HUD。
- `ue_playtest` 加 `frame_mode: "window"` 和 `frames: 6` —— 同样的像素，但在
  整个运行过程中采样，拼成一张时间线图像。这是看到*游戏运行期间*
  出现、变化或消失的 HUD 的唯一办法——单帧无法区分"从未出现"
  和"出现过又消失了"。这些帧里也包含编辑器的面板，所以游戏区域
  只占每个格子的一部分；只有数字很大时才从图里读数。
- 请用户按 Play，并告诉你屏幕上写的是什么。

读回 TextBlock 的 `Text` 属性**不是**文字已经显示在屏幕上的证据——
那正是 `SetTextPropertyByName` 产生的误报。说清楚你验证了什么、
怎么验证的；不要仅凭读了一个属性，就把运行时 UI 汇报为已确认。

## 修改用户已有的 UI

大多数请求针对的是已有界面，不是新界面："让登录按钮看起来像
导航按钮"、"把那个面板删掉"。先用 `widget_get_hierarchy` 读取，再原地
修改。不要在旧控件旁边再加一个新的，把旧的留给用户处理。

**把控件换成另一种类型**用 `widget_replace`。名称、slot（位置、锚点、大小、
对齐、内边距）、可见性和启用状态都保留；新类型装得下的话，子级会一起移过去。
绑定在旧控件上的事件会转移到新类的事件上，接在它们后面的逻辑
保持连接。新类没有同名事件时，插件会拒绝，
并列出它能绑定的事件——此时传 `event_map`：

```
widget_replace  path: "/Game/UI/WB_StartScreen", widget_name: "Btn_Login",
                new_type: "WB_Text_Button",
                event_map: { "OnClicked": "OnButtonBaseClicked" },
                drop_children: true
```

普通 `Button` 把标签作为子级 `TextBlock` 存放；CommonUI 按钮通常没有放它的
slot，所以替换会被拒绝，直到你传 `drop_children: true`。回执会给出
被丢弃的标签文本，以及新控件的 `editable_properties`：用
`widget_set_property` 在那里设置标签（`InText` 或列表里写的任何名字）。然后
`blueprint_compile`——调用了只有旧类才有的函数的节点会显示为编译错误——再
`widget_preview`。

被拒绝的调用不会改变任何东西；补上它要求的内容，再调用一次。

**删除控件**用 `widget_remove`。它的子级一并删除。如果图里仍在使用其中任何一个，
它会拒绝并列出这些节点；`force: true` 会把这些节点也一起删掉（接在被
删事件后面的逻辑会留在图里，处于断开状态）。

## 按钮点击

`blueprint_component_event` 负责绑定：`blueprint_path` 是 Widget Blueprint，`component_name`
是控件的名称。`action: "list"` 显示该控件能绑定什么；普通 `Button` 有
`OnClicked`，CommonUI 按钮是 `OnButtonBaseClicked`。`action: "add"` 返回事件节点和
它的引脚——用 `blueprint_apply_graph` 把 `then` 接到逻辑上。该控件会自动
成为变量。

## 把控件暴露给 Blueprint

控件只有成为变量，才能从 Widget Blueprint 的图里访问到。
`widget_make_variable` 负责这件事；`widget_get_hierarchy` 会报告 `is_variable`，方便你检查。

游戏在运行时需要更新的任何控件——血条的 `Percent`、分数 `TextBlock`——
都必须暴露。`variable_name` 像编辑器一样重命名控件：读写它的节点
和绑定在它上面的事件都会跟着用新名字。名字已被占用会被拒绝——换一个。如果
回执里写 `graph_references_updated: false`，它列出的节点仍在用旧名字；去修好它们。
用 `widget_set_property` 设置的值只是设计时默认值；
是用户在编辑器里看到的，不是游戏运行时会显示的。

## 读回结构

`widget_get_hierarchy` 返回每个控件的 `slot_data`，其中有解析后的 `position`、`size`
和 `anchors`——用它确认布局确实生效了。

`visibility` 是设计时的 `ESlateVisibility` 值（`Visible`、
`SelfHitTestInvisible`、`Hidden`、`Collapsed`）。CanvasPanel 根通常报告
`SelfHitTestInvisible`——这是正确的，不需要修。
