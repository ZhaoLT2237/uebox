---
name: ue-actor-placement
description: Place, query, move, re-parameterise and delete actors in the open level — one at a time or in bulk by selector. Use when the user wants things put into or changed in the scene. Do not use for editing Blueprint assets, or for importing the meshes themselves.
---

# Actor 放置与场景编辑

已在 UE 5.5.4 + UnrealAgentLink 上验证：spawn → query → inspect → set property →
批量 transform → delete，验证方式是把场景读回来，而不是相信返回值。

## 单位：所有长度都是厘米

**1 米 = 100。** 13 米的建筑是 `1300`。两个相距 20 米的道具，数值相差 `2000`。
这适用于 `location`、`bounds`，以及其他所有长度。
`scale` 是倍数，`rotation` 是角度，这两个都不用换算。

任何来自 Blender、参考图、平面图，或者你自己推断「这东西该多大」的数字，都是**以米为单位，
必须乘以 100** 再传给工具。没有任何机制强制这一点。跳过这一步，每个工具仍然都会返回
`success`，只是场景整体小了 100 倍，堆在原点附近。

这种事真的发生过：23 个资产、72 个 Actor，整个参考场景按米来布置，
直接送了进去。好几轮「验证」都通过了，因为实际在跑的检查是
「读回来的和我写进去的一致吗？」它们确实一致。**自洽性检查发现不了单位错误**：
两边错得一模一样。只有外部参照才能发现。

所以要用一个外部参照：

1. **布置任何东西之前**，在原点生成一个 `cube` 预设，保持默认缩放。
   它每边正好是 100 cm。用 `return_bounds: true` 读回来，确认
   bounds 是 `100 × 100 × 100`。这就在本次会话剩下的时间里确定了单位。
2. **批量放置之后**，读消息末尾。`ue_spawn_actor`、`ue_set_transform` 和
   `ue_get_actor` 都会报告**换算成米**的放置跨度。把它和你想搭建的
   场景对比。跨度只有 0.4 米的城市街区，不是舍入误差。
3. 如果跨度差了两个数量级，就是米和厘米搞混了。一次调用就能修好：
   `{ filter: {} }` 配 `operation: { multiply: { location: { x: 100, y: 100, z: 100 } } }`，
   不要一个个去微调 Actor。

## 用户说看起来不对的时候

要相信用户，并且首先怀疑坐标系。用户看的是视口；
你看的是内部自洽的数字。两者矛盾时，数字是较弱的证据：
它们分辨不出正确的布局和整体偏了 100 倍的布局。

不要用数据来反驳视觉上的反馈。「transform 读回来是对的」
反驳不了「所有东西都很小，还堆在一起」：两者可以同时成立，而同时成立时，
错的就是单位约定。先检查以米为单位的跨度，或者请用户发截图，再提出其他任何推测。

也不要只靠 `ue_screenshot` 来下结论。先看它的 `camera_source` 字段：
`fallback` 表示它找不到编辑器视口，用了一个任意的相机，
所以画面构图无法说明场景里有什么、没有什么。用 `ue_focus_viewport` 对准
再拍一次，或者请用户发他们自己的截图。

## 选择器就是一切

除 `ue_spawn_actor` 外，每个工具都接受 `targets` 选择器。有四种形式：

```
{ selection: true }                        用户此刻选中的东西
{ names:  ["MyCube", "MySphere"] }        精确的 Actor label
{ paths:  ["/Game/.../PersistentLevel.X"] }
{ filter: { class: "PointLight" } }        还有：name_pattern、exclude_classes
```

**`selection: true` 能回答所有指示代词。**「这个」、「我选中的那个」、
"this one"：用户指的是视口或 World Outliner（两者是同一个
选择集）。不要写 Python 去调用 `EditorActorSubsystem` 来读它，也不要试图
根据上下文推断他们指哪个 Actor：传 `selection: true`，引擎会告诉
你。如果没选中任何东西，会得到 `count: 0` 和一条说明消息，这时请用户
先选中东西，不要退回去瞎猜。

它可以和其他形式组合；`{ selection: true, names: ["Floor"] }` 取并集。

**按 label 匹配，不要用内部对象名。** label 是 World Outliner
显示的名字，也是每个工具回报的名字。生成时叫 `UACube` 的 Actor，内部名可能是
`…PersistentLevel.UACube_1`：把这个内部名传给选择器，什么也找不到。

不确定准确的 label 时，用 `filter.name_pattern`（`"UA*"`），不要去猜
`names`。这就是调用成功和 404 的区别。

**没有匹配到的名字会出现在 `unmatched_targets` 里。** 传七个名字、其中六个存在：
调用仍然成功，对六个执行操作，并在消息里用 ⚠️ 列出第七个。这
不是可以略过的轻度警告：对 `ue_destroy_actor` 来说，它表示你想
删的一个 Actor 还在；对 `ue_focus_viewport` 来说，它表示你马上要拍的截图缺了东西。
把这一行转述给用户，不要只报告「完成」。

## 生成

`ue_spawn_actor` 的 schema 里**没有必填字段**，但会拒绝空调用。要提供
单个 Actor（`class` + `name`，可选 `mesh`、`location`、`rotation`、`scale`），
或者用 `instances` 一次提供多个。一次带 `instances` 数组的调用只需一次往返：
超过一个 Actor 时就用它，不要循环调用。

**每次调用最多 50 个实例。** 这是引擎侧的上限（`ual.MaxBatchCreate`），
超出会拒绝**整批**，而不只是多出来的部分。布置 200 个道具是 4 次每次 50 个，
而不是一次 200 个。

## 模块化套件：先读 pivot，再算任何坐标

> 对于一**排**物体：街道、栅栏、货架，完全跳过这里的算术，改用
> `ue_set_transform` 的 `arrange` 操作（见下面的「布置一排」）。它基于实测的
> 包围盒，所以 pivot 不会影响它。本节剩下的内容适用于单个物体，
> 以及「这条边必须落在这个坐标」的情况。

地板、四面墙和天花板，只有知道**每个 mesh 的原点相对于
它的几何体在哪里**，才能对齐。这个约定并不统一，同一个资产包里也不统一：
地板的 pivot 常在一个角上、向 +X/+Y 延伸，而墙和天花板
是居中的。把它们全当作「居中」，就会得到悬在墙外的天花板
和平躺在地上的门，一次真实的运行里就是这样，之后又花了八次往返
才反推出真相。

有两个地方能直接告诉你，都是只读的：

- **生成之前**：对资产调用 `mesh_describe`，会输出一行「原点」：哪些轴是
  居中的，哪些紧贴一端，以及资产空间中的两个角点。传给 `ue_spawn_actor` 的
  `location` 放置的是*原点*，所以贴着 -Z 的 mesh 在 `z: 0` 时就落在
  地面上，而居中的 mesh 需要 `z: height / 2`。
- **生成之后**：`ue_get_actor` 配 `return_bounds: true`，会在世界空间中额外给出 `bounds_min`、
  `bounds_max` 和 `pivot_offset`（= location − bounds_min）。

**不要用 `ue_focus_viewport` 来算这个。** 它会移动用户的相机、改变他们的
选择，而且只报告你传给它的所有东西的并集包围盒：为了一个
两个只读工具已经给你的数字，付出三个副作用。

用户想看到东西时，给 `mesh` 一个真实的资产路径（`/Engine/BasicShapes/Cube.Cube`）。
没有指定 mesh 的 `StaticMeshActor` 是不可见的，之后的材质
操作也会悄悄跳过它。

## 把场景读回来

`ue_get_actor` 配 `return_transform: true` 给你位置。**什么都没匹配到的查询
返回 `count: 0`，不是错误**，所以操作之前可以用它做存在性检查。

任何批量修改之后都要这样做。`ue_set_transform` 报告成功并不能证明 Actor
移动了；把 transform 读回来，确认数字按预期改变了。

`return_bounds: true` 给出的是**完整**的世界空间尺寸（长 × 宽 × 高，单位
厘米），不是半范围，也不是一对角点。把它翻倍来「得到完整
尺寸」，会得到一个比真实物体大一倍的物体。它已经包含了 Actor 的缩放
和旋转。

对于 Blueprint 实例，报告的 `class`（`BP_Door_C`）是类名，不是资产
路径。同一个结果里带有 `blueprint_path`（`/Game/PartyMVP/Props/BP_Door`）：直接
交给 `blueprint_describe`。去内容浏览器里搜一个看起来像
类名的东西，要多花两次往返，而且名字重复时会找到错误的资产。

## Transform

`ue_set_transform` 接受 `targets` 加一个 `operation`。它的两个参数在
schema 里的类型是 "any"，所以具体形状只存在于工具描述里：调用前先读它。

```
{ set:      { location: { z: 200 } } }     绝对值：200 cm = 2 m
{ add:      { location: { z: 50 } } }      相对值（0.5 m），可以为负
{ multiply: { scale: { x: 2, y: 2, z: 2 } } }        倍数，不是长度
{ multiply: { location: { x: 100, y: 100, z: 100 } } } 米→厘米的补救
{ space: "Local", add: { ... } }           默认空间是 World
{ snap_to_floor: true }                    写在 operation 本身上，绝不能放进 `set`
{ arrange: { axis, gap, start?, align? } } 把一组物体沿一个轴排开，不重叠
```

### 布置一排：不要自己算间距

`arrange` 就是用来做「把这 N 个东西排成一行」的操作：一条街的房子、栅栏、
一个货架的道具。

```
{ arrange: { axis: "y", gap: 200, start: -800,
             align: { axis: "x", edge: "min", value: -1310 } } }
```

`gap` 是**按真实包围盒算的边到边距离**，所以大小不同的物体既不会重叠，
也不会留下你没要求的缝隙。`align` 把每个物体的 `min`/`max`/`center` 钉在
第二个轴的一条线上，这样就能让一排物体紧贴马路或墙。不给
`start` 时，这一排原地布置，从当前最靠前的边开始。用 `targets.names` 时，
你写的顺序就是它们在地面上的顺序。

**对于一排物体，它取代了上一节的 pivot 算术。** 用 `mesh_describe` 的结果去算 `x += width +
gap`，正是放置真正出错的地方：每个资产的原点位置都不一样，所以这套算术
对你的一半套件是对的，对另一半悄悄出错。`arrange` 从不碰原点，它把每个物体实测的 `min` 边
推到游标位置，所以这一整类错误根本不会出现。单个物体和「这条边必须落在这个坐标」的情况，
读 pivot 那一节；排成一排就用 `arrange`。

调用前值得了解的限制：每次调用 100 个 Actor，和
`set`/`add`/`multiply`/`snap_to_floor` 互斥（先 arrange，再用第二次调用贴地），
而且它宁可拒绝也不会只做一半：有解析不了的名字，或者 `names` 与
`filter`/`paths` 混用，都会返回错误并指出它放不了什么。如果移动做到一半失败，
它会告诉你已经移动了多少个，并给出重试时要传的 `start`。

Undo 是**每个 Actor 一条记录**，不是每次调用一条，因为每个 Actor 是由各自的
命令移动的。arrange 20 栋建筑会在栈上放 20 条记录，`ue_undo` 配 `steps: 1`
只会恢复其中一条。

### 把东西放到地面上

`snap_to_floor` 从 Actor 包围盒的底部向正下方做射线检测，把这个
底部落在碰到的第一个表面上（先 `WorldStatic`，再 `Visibility`）。它可以是
operation 里唯一的字段，也可以和 `set`/`add` 一起用。

两点要注意，都在真实机器上白白多花过往返：

- **把它写在 `set` 里会被拒绝**（400）。它属于 operation 本身。
- **没命中时 Actor 保持原位**，回读会明确说出来
  （`⚠️ 贴地：… 位置没有变`）。地面 mesh 没有碰撞时就会这样。不要把
  单纯的 success 当成「它已经在地上了」：要读贴地那一行。

**包围盒的顶面不是可行走的表面。** 一个 bounds 顶面是
`+36` 的道路 mesh，仍然可以在 `z≈0` 上行走；差值来自道路表面以上的几何体
（路缘、标志牌）把包围盒撑大了。从 `bounds_max.z` 推算地面高度，
会让角色悬在半空。优先用 `snap_to_floor`；如果没命中，读一个明显已经落在地上的
道具（木桶、路灯杆）的 `bounds_min.z` 来用。

一个 operation 会作用于选择器匹配到的每个 Actor，所以「把所有
灯抬高 50」才能一次调用完成。这也意味着选择器草率就会改到比预期更多的东西：
先用同样的选择器跑 `ue_get_actor`，在修改前把数量告诉用户。

## 凡是游戏逻辑会移动的，必须是 Movable

门、升降机、上下浮动的拾取物：只要运行时由逻辑移动它，它的根组件必须是
`Movable`。`Static` 的就是不会动，什么都不会报错，唯一的痕迹是
**PIE** Message Log 里一条 "has to be 'Movable'" 的警告。预设 mesh（`cube`、`sphere` 等）
生成为 `StaticMeshActor`，初始是 `Static`。

- 已放置的 Actor：`ue_set_property`，`properties: { "Mobility": "Movable" }`
- Blueprint Actor：`blueprint_set_property`，`component_name` 填会移动的那个组件，
  这会修正所有没有覆盖该值的实例
- 读回来：`ue_inspect_components`，`properties: ["Mobility"]`
- 在应该让它移动的试玩之后：`ue_message_log { action: "get", category: "PIE" }`
  里没有 Movable 警告

只改会动的部分。烘焙光照只适用于 `Static`；为了「保险」把整个关卡都翻成
`Movable`，会把它丢掉。

## 旋转：不要心算 pitch 的正负号

UE 的旋转是 `{ pitch, yaw, roll }`，单位是度。局部 **+X 是「正面」**；灯光、
相机和 scene capture 都沿 +X 方向照射。容易坑人的约定：

- **pitch：正值是抬头。** 要朝*下*照的方向光需要
  **负的** pitch：黄昏 `-5…-15`，正午 `-60…-90`。`pitch: +30` 会从
  地下照亮场景，整个画面发灰。
- **yaw：** 0 朝向 +X，90 朝向 +Y，180 朝向 -X，-90 朝向 -Y。
- **roll：** 正值向右倾斜。对方向光没有意义，保持 0。
  平面或雾卡要站直，用 `roll: ±90`。
- **`(pitch, yaw, roll)` 这个顺序只适用于 JSON 参数。** 在 UE Python 里，
  `unreal.Rotator` 的*位置*参数是 `(roll, pitch, yaw)`，和
  `MakeRotator` 一致。`unreal.Rotator(0, 90, 0)` 得到的是 pitch=90，不是 yaw=90：5 米的墙
  会平躺，视口相机朝向天空，而且不会报任何错误。始终写
  `unreal.Rotator(roll=0, pitch=0, yaw=90)`；`ue_run_python_script` 会直接拒绝
  位置参数的写法。放置之后用 `ue_get_actor` 读回来，它会把旋转翻译成文字
  （「正面朝 +Y」），而不是三个光秃秃的数字。

这种事真的发生过：太阳设成了 `(pitch 30, yaw 180, roll -135)`，花了好几轮
去调雾和曝光来解决「场景发灰」，最后是用户指出
灯光朝上照。没有任何东西拒绝它；每次调用都返回 `success`。

所以不要自己推算 rotator：说出你的意图，让工具去换算：

```
{ set: { sun: { elevation: 8, azimuth: 300 } } }   方向光：太阳有多高
                                                   （0 地平线 … 90 头顶）以及它在哪个方向
                                                   （0 = +X，90 = +Y）。与 set.rotation
                                                   互斥。
{ set: { face_direction: { x: -1, y: 0, z: 0 } } } 让 +X 指向一个世界空间向量，roll = 0。
                                                   「面向相机」 = camera - self。
```

然后**读朝向那一行**。`ue_set_transform`、`ue_spawn_actor` 和 `ue_get_actor`
会把引擎回报的旋转翻译成文字：*「方向光：太阳高度角 8°（黄昏），光往
+X 偏 -Y 30° 照下来」*，或者雾卡的*「正面(+X)朝 -X 方向，水平；顶面(+Z)朝 -Y（竖立着）」*。
朝上的方向光会在那一行里用 ⚠️ 标出来。这一行是根据
引擎当前的状态算出来的，不是根据你发送的内容，所以它是唯一不会
和你自己的错误一致的检查。`ue_focus_viewport` 和 `ue_screenshot` 对相机也会说同样的话：
「仰视 34°」配上一整屏天空，表示相机漂移了，而不是场景消失了。

## 角色的脸朝哪边？

Actor 的旋转告诉你 Actor 的 **+X** 指向哪里。它不会告诉你
**mesh 的脸**朝哪里：骨骼网格可能按朝向 +X、+Y 或其他任何方向制作，
这个偏移就是角色横着走（「螃蟹步」）而你读到的每个数字看起来都正确的原因。截图在这里
是很差的检查手段：视口显示的是 T-pose，游戏里显示的是动画姿势，而且在任何
距离上，脸都只有几个灰色像素。

应该去问。对骨骼网格调用 `mesh_describe`，会报告一行根据参考骨架的
左右骨骼对推算出的朝向：

> 朝向：正面偏离网格 +X 轴 -90.0°（依据 foot_l / foot_r 两根骨骼）

然后 `actor yaw = 你想让它行进的方向 − 那个偏移`。沿 +X 行走、
偏移为 `-90`，就是 `yaw = 90`。当骨架使用了无法识别的骨骼名时，那一行会直接
说明，只有这时才退回到正面视角的试玩画面。

把这个补偿放在 **Actor 的旋转**上，并把它保存为可编辑的变量，而不是
字面量，这样「方向反了」就是改一个值，而不是重做。

**不要**试图用 **root** 组件上的 `SetRelativeRotation` 来修正朝向。
`AActor::SetActorRotation` 的实现就是 `RootComponent->MoveComponent(...)`：Actor 的
旋转*就是* root 组件的世界旋转，只有一个存储位置。任何同样会驱动
Actor 旋转的东西（你的行走逻辑、移动组件、定时器里的 `SetActorRotation`）
都会覆盖你的补偿，而图看起来依然连得正确、编译也干净。
非 root 的 mesh 组件是另一个存储位置，确实可行，但运行时没有读回
组件 transform 的办法，你就等于盲飞：所以用 Actor 的旋转。

## 删除

`ue_destroy_actor` 不可逆，会请求用户批准。它使用和 `ue_get_actor` 相同的
选择器，所以一次调用会删掉选择器匹配的所有东西。调用前要按 label 和数量说明将删除什么：「删除 3 个 Actor：
UACube、UASphere、UALight」可以审核；「删除匹配的 Actor」不行。

**被引用的 Actor 会被拦下。** 删除之前，工具会检查 Level Blueprint 和
其他每个 Actor 的属性（开这扇门的开关、跟随它的相机）。
被引用的目标不会被删除：它们会出现在「skipped」下，并列出是谁指向它们，
同一次调用里没被引用的目标照常删除。告诉用户哪些东西会坏；只有
他们同意之后，才带 `force: true` 再调用一次，回执里会列出
现在变成 None 的引用。

不检查的：Level Sequence 的绑定（`sequence_describe` 会列出：删除
sequence 里有动画的东西之前先看一眼），以及关卡之外的资产对它的引用。在 PIE 中
什么都不检查（`references_checked: false`）。

删除之后，用同样的选择器跑 `ue_get_actor` 来确认：空结果现在
属于正常成功，所以这是证明场景处于你所说状态的干净办法。如果有任何东西
可能引用过它，跑一次 `ue_playtest`：`errors` 里的 "Accessed None" 会指出
丢了目标的那个 Blueprint。
