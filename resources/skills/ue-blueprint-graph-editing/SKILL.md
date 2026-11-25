---
name: ue-blueprint-graph-editing
description: Build or modify logic inside an existing Blueprint — write nodes, wiring, pin defaults and layout in one declarative call, repair from compile diagnostics, and manage the members that logic depends on (variables and their details-panel behaviour, event dispatchers, component events, function parameters, parent class, replication). Use when the user wants behaviour added to a Blueprint, or says things like "走进触发区就开门"、"点一下就捡起来"、"让策划能调这个参数"、"门开了通知别的东西"、"这个 BP 应该继承 Character"、"这个函数再加个参数", or works on an Animation Blueprint — AnimGraph, state machines, states and transition rules ("动画蓝图"、"状态机"、"站立走路跑步切换"、"速度大于 10 就切到跑"). Do not use for creating the Blueprint asset itself, for material graphs, or for Sequencer.
---

# Blueprint 图编辑

## 快速上手

```
blueprint_search_nodes      一两次调用查出你要用的所有函数
blueprint_apply_graph       一次写入所有节点 + 连线 + 引脚默认值
                            （它会替你布局并编译）
```

编辑已有内容和你修改源文件的流程一样：
`blueprint_get_graph` 返回的节点/连线结构，正是 `blueprint_apply_graph`
接受的结构。读出来，改，再写回去。

## 决定成败的两条规则

**1. 永远不要一次一个节点地搭图。** 刻意没有"加一个节点"的工具，也没有
"连一个引脚"的工具。一次一个节点的编辑，每个节点都要一次往返，
还会弄丢图里已有内容的状态。先想好整体形状，一次调用写入。
如果想"再加一个节点"，就把包含它的完整图重新发送一遍。

*删除*是例外：`blueprint_delete_node` 和
`blueprint_disconnect_pins` 各自只做一件事——`blueprint_comment` 也是，
它把一段逻辑框进注释框。见 `references/writing-graphs.md`。

**2. 永远不要猜函数名或引脚名。** `blueprint_search_nodes` 会返回准确的
`member_name` 以及每个引脚的名称、类型和方向，且不会创建任何东西：

```
blueprint_search_nodes { query: "print", blueprint_path: "/Game/BP_Door" }
→ member_name: "KismetSystemLibrary.PrintString"
  params: InString (FString, Input), bPrintToScreen (bool, Input), ...
```

传入 `blueprint_path`，这样父类的成员也会被搜到
（`SetActorLocation`、`K2_DestroyActor` 等）。一次调用能覆盖很多函数——写任何东西之前，
先把要用的都搜一遍。`is_pure: true` 表示没有执行引脚：只连数据。

**搜索唯一看不到的东西：其他类上的成员函数。** 它的范围是
函数库加上这个 Blueprint 自己的父类链。`TextBlock.SetText`、
`ProgressBar.SetPercent`、`StaticMeshComponent.SetStaticMesh` 不在其中，所以
搜出来是零匹配——但 `blueprint_apply_graph` 能正常解析它们，因为它
按名字查找类。写 `member_name: "TextBlock.SetText"`（类名去掉
`U`）就能用。

所以规则 2 的意思是*不要编造名字*，不是*只能用搜索返回过的*。当你要
设置某个控件或组件的东西，而搜索给出的是
`KismetSystemLibrary.SetXxxPropertyByName` 时，**不要用它**——那些函数通过反射
写字段，从不通知 Slate，值变了但屏幕不变。自己写出类名。

## 写入

```json
{
  "blueprint_path": "/Game/BP_Door",
  "nodes": [
    { "id": "begin", "class": "Event", "member_name": "ReceiveBeginPlay" },
    { "id": "say", "class": "Function",
      "member_name": "KismetSystemLibrary.PrintString",
      "pin_defaults": { "InString": "door ready", "bPrintToScreen": "true" } }
  ],
  "connections": [{ "from": "begin.then", "to": "say.execute" }]
}
```

- `id` 由你定，只在本次调用内有效。连线和诊断信息都用它。
- **字面量放进 `pin_defaults`。** 不要为了存一个常量而创建变量。
- `VariableGet`/`VariableSet` 用到的变量必须先存在
  （`blueprint_add_variable`）。函数里的循环累加器和临时值是
  局部变量：传 `function`，然后在该函数的图里使用这个名字。
- 省略 `position`，会按执行流程替你布局。

## 先定成员，再写图

图只是 Blueprint 的一半，有几类成员会改变图应有的样子。
按用户实际说的话来分流：

| 需求听起来像 | 需要什么 |
|---|---|
| "让策划能调这个速度" | `blueprint_set_variable_meta` —— 新变量**默认不是**实例可编辑的 |
| "走进触发区就开门"、"点一下就捡起来" | `blueprint_component_event` —— 绑定委托，**绝不要**在 Tick 里轮询 |
| "门开了通知别的东西" | `blueprint_event_dispatcher` —— 广播；不要让监听方轮询 |
| "这个函数再加个参数" | `blueprint_function_signature` |
| "这个 BP 应该继承 Character" | `blueprint_set_parent_class` —— 会编译并返回破坏的内容 |
| 联机同步一个变量 | `blueprint_set_variable_meta` 上的 `replication` |
| "战斗逻辑单独放一页"、需要一张空事件图 | `blueprint_create_event_graph` —— 事件只能放在事件图里 |
| "按 E 交互"、"空格跳"，但按键还没绑定 | `ue_input_add_mapping` —— 先绑定按键，再写输入事件节点 |

前三项会改变图的形状，所以先敲定它们。完整用法，
包括如何把绑定事件返回的 `node_id` 直接接进
`blueprint_apply_graph`，见 **`references/members-and-events.md`**。

## 修改别人已在使用的东西

重命名或改变变量类型、修改函数参数、移除成员和
更换父类，都会破坏所有使用这个 Blueprint 的东西——而 `blueprint_compile` /
`blueprint_set_parent_class` 只会编译这一个。先列出受影响的对象：

```
ue_content_dependencies { path: "/Game/BP_Door", direction: "referencers", recursive: false }
```

这份列表是按资产列的。要看其中哪些真正用到了你要改的变量、函数或事件——
以及查找 C++ 成员的调用者（那根本不是资产）——
用 `blueprint_find_usages { query: "OpenDoor" }` 按名字搜索所有图
（编辑器的 Find in Blueprints；不会加载任何东西）。它匹配的是名字，所以要检查每条命中的 `context`。
如果它说结果可能不完整，表示未建立索引的 Blueprint 没有被搜到：要如实说明。

改动之前先把这份列表告诉用户。改完后编译列表上的每个 Blueprint
（逐个 `blueprint_compile`——`blueprint_compile_all` 默认 `scope: "touched"`，
只覆盖你编辑过的）。列表里的关卡存有已放置的实例或关卡蓝图逻辑，
任何编译都检查不到；下面的 PIE 运行才能覆盖到它。

## 完成的标准是跑通了

编译干净只能证明图的结构合法，不能证明它做了什么。要在 PIE 里检查
用户要求的行为：

| 逻辑的触发方式 | 检查方法 |
|---|---|
| BeginPlay、Tick、定时器、物理，自己会动的东西 | `ue_playtest` |
| 按键、玩家走到某处、点击菜单 | 带 `goal` 的 `ue_autoplay`（实验性——要说明），或请用户自己按 Play |
| 服务端和客户端 | `ue_playtest` 加 `net_mode: "listen_server"`、`num_players: 2` —— 见 `references/members-and-events.md` 的 "Testing networked logic" |

在同一次写入里，在新逻辑末尾放一个 `PrintString`。它在
`print_strings` 里的那一行就是证据；零错误但没有那一行，说明逻辑根本没跑。
之后把 print 节点删掉。如果什么都没打印，先不要重写图——
`references/writing-graphs.md` 里的 "Compiled, but nothing happens" 会先找出断掉的那一跳。

## 出问题时

- 调用失败、带回了 `warnings`，或报告了编译错误 →
  **`references/writing-graphs.md`**（它是全有或全无：修好后重新发送
  *完整*的一套，不是只发剩下的）
- 某种节点类型或引脚名表现不对，或你要搜索刚写入的图 →
  **`references/node-types-and-traps.md`**（你写 `Branch`，读回来是
  `K2Node_IfThenElse`）

## Animation Blueprint

AnimGraph、状态机、状态内部和转换规则，各自是一页，
都用同一个 `blueprint_apply_graph` 写入，按路径寻址
（`graph_name: "AnimGraph/Locomotion/Idle->Walk"`）。在状态机那一页上，节点是
状态，连线是转换。写之前先读 **`references/anim-blueprints.md`**。

## 不可逆操作

`blueprint_remove_variable` 和 `blueprint_function_signature` 的 `remove_function`
会让所有引用它们的节点成为孤儿，这里两者都无法撤销。之后运行
`blueprint_compile`，并告诉用户哪些东西坏了。
