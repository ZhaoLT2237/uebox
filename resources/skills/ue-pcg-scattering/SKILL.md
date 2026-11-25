---
name: ue-pcg-scattering
description: Builds and debugs PCG graphs in Unreal - scattering meshes over landscape, authoring a whole graph in one call, reading nested spawner settings back, and working out why a graph produced zero instances. Use when the user wants trees, rocks, grass or props scattered procedurally, wants a PCG graph created or rewired, or says things like "在地形上撒一片森林"、"PCG 跑出来是 0 个实例"、"随机撒点石头"、"这张 PCG 图为什么不出东西"、"铺满整片大世界"、"混交林". Do not use for placing individual actors by hand, for Blueprint or material graphs, or for Sequencer.
---

# PCG 散布

已在 UE 5.5.4 上验证。PCG 从 UE 5.2 开始提供，5.4-5.6 为 Beta，5.7 起可用于生产。
它是可选插件，默认关闭。

## 快速开始

```
pcg_scene_report     ← 始终第一步：哪个关卡、什么地形、哪些 volume
pcg_apply_graph      一次调用写入整张图；资产不存在时会创建
pcg_spawn_volume     放置 volume，大小与要覆盖的区域一致
pcg_execute          运行；返回实际出现了多少实例
```

编辑已有的图还需要 `pcg_get_graph`（节点 id 由引擎生成）和 `pcg_describe_node`（完整读回嵌套设置）。
`pcg_graph_parameters` 用来添加用户在 details 面板里调节的参数。

没有任何东西会写入磁盘。完成后调用 `ue_save`。

关卡里没有 landscape（`pcg_scene_report` 显示 0）？散布之前先用 `landscape_create` 建一个，见技能 `ue-landscape`。它会像编辑器一样把 World Partition 关卡拆成 streaming proxy，这样 sampler 才能找到表面。

## 五个报告成功却什么都不产生的陷阱

**从图的 Input 取数据的 sampler 什么都采不到。** 它需要显式的 landscape 来源：

```
PCGGetLandscapeSettings -> SurfaceSampler.Surface -> StaticMeshSpawner -> Output
```

**图的端点 pin 名称是反的**：Input 的输出 pin 叫 `In`，Output 的输入 pin 叫 `Out`。完全省略 `from_pin` / `to_pin`；工具会选该方向上唯一可见的 pin，并通过读回图来确认连线。只有当错误提示某个节点有多个 pin 时才需要指定 pin 名，比如上面的 `Surface`。

**Spawner 的 mesh 在四层之下。** 使用路径语法；下标会让数组增长：

```
"MeshSelectorParameters.MeshEntries[0].Descriptor.StaticMesh": "/Game/Trees/SM_Oak"
"MeshSelectorParameters.MeshEntries[0].Weight": 5
```

**Attribute selector 写成一个字符串，不是对象。** `InputSource`、`TargetAttribute`、`ThresholdAttribute` 和 `OutputTarget` 有各自的文本格式：

```
"InputSource":        "PCGBegin(Distance)PCGEnd"    自定义 attribute
"TargetAttribute":    "PCGBegin($Density)PCGEnd"    point 属性，带 $
"ThresholdAttribute": "PCGBegin(@Last)PCGEnd"       上一个 attribute
```

`{"AttributeName": "Distance"}` 会被拒绝，错误信息会以上述格式显示当前值。之所以拒绝，是因为它以前只会应用一半：名称写进去了，但「是 attribute 还是 point 属性」的标志保持旧值，于是图生成 0 个实例且不报错。`pcg_describe_node` 也以同样的格式回显 selector，读一个照着写即可。

**`pcg_apply_graph` 默认 `mode: "replace"`**：除 Input 和 Output 外的所有节点会先被清空，清空失败则整个调用回滚。`mode: "merge"` 会保留未声明的节点；检查回复中的 `graph_nodes_after`，看是否有遗留。

Pin 表、节点类型名和可直接复制的图：**`references/wiring.md`**。

## 先估算规模，再铺满世界

实例数 ≈ `PointsPerSquaredMeter` × 面积（m²），未计过滤。2 km × 2 km 上取 0.01 是 40,000 棵树；1 km² 上草按每 m² 1 个就是一百万。大规模运行之前先把估算告诉用户，并按以下顺序进行：

1. **先在小 volume 上试跑。** 用 `pcg_spawn_volume`，`size` 约 5000 × 5000 cm，放在典型地形上，`pcg_execute`，读取 `instance_count` 和 `elapsed_seconds`。两者都按面积比例放大，就是完整尺寸的预估。
2. **每个 spawner entry 都设置 cull distance**，单位 cm。一直绘制到地平线的道具通常是主要开销：`"MeshSelectorParameters.MeshEntries[0].Descriptor.InstanceEndCullDistance": 20000`。
   每个 entry 都要重复设置；距离按 mesh 大小选取（草比树近得多）。
3. **再上完整尺寸。** 移除试跑 volume（`ue_destroy_actor`），放置真正的 volume。
   覆盖整个世界需要使用 partitioned component，见下面的 World Partition。

## 看起来自然的分布

默认输出是在悬崖上等间距排列、长得一模一样的树。三种修正，都是放在 sampler 和 spawner 之间的节点（图见 `references/wiring.md`）：

- **坡度。** `PCGNormalToDensitySettings` 把每个点的 density 设为其坡度的余弦；然后用 `PCGDensityFilterSettings`，`LowerBound` 取 0.87 保留约 30° 以下的坡，取 0.71 保留约 45° 以下的坡。
- **间距。** `PCGSelfPruningSettings` 移除 bounds 重叠的点。bounds 来自 sampler 的 `PointExtents`（半尺寸，cm），所以要把 X/Y 设为 mesh 的占地大小（树冠约 300），否则它强制的间距与 mesh 毫无关系。剪除会减少数量；试跑能看出减少了多少。
- **Seed。** 每个随机节点都有 `Seed`；同一个 seed 每次运行布局都相同。「换一种分布」应改 seed，而不是改 density。两个设置完全相同的 sampler 会产生同样的点，树和石头会落在同一位置，给它们不同的 seed。

## 在关卡里检查，不要只看数量

`instance_count > 0` 只能证明生成了东西，不能证明效果正确。用 `ue_screenshot` 从大约人眼高度看，查找悬空或埋进地里的 mesh、空白区域和可见的网格行。要判断「现在是不是变卡了」，对比生成前后的 `ue_get_performance_stats`，这是编辑器快照，要如实说明。

**一次修改会影响哪些地方。** 一张图可以挂在多个 volume 上：`pcg_scene_report` 会列出本关卡中使用它的 volume，`ue_content_dependencies`（`direction: "referencers"`）能找到其他关卡。修改这张图会改变它们每一个生成的内容，先告知用户。
`pcg_execute` 还会在重新生成前清除该 volume 之前的输出。

## 「我想在 details 面板里调这些值」

这就是图的 **user parameters**，`pcg_graph_parameters` 就是全部接口：读取、创建、防止改类型、设置、移除，一次调用完成：

```
pcg_graph_parameters  graph_path, parameters: [{name, type, value}]
```

类型：`bool int32 int64 float double name string text object softobject class`。
创建时需要 `type`；修改值时不需要。用不同的 `type` 指定一个已存在的参数名会被拒绝，而不是悄悄改类型，需要先移除它。

用一个 `PCGUserParameterGetSettings` 节点连到目标节点的 **Overrides** pin，把参数接入图中。之后在 component 上修改值就会重新生成。

**先创建参数，再调用 `pcg_spawn_volume`，不要反过来。** 已放置的 PCG component 保留自己的一份参数包拷贝。2026-09-18 实测：参数存在之前生成的 volume 停在 `is_overridden=true` 且值是旧的，之后对图的修改都没有传到它（三次修改，结果 20 → 20 → 20）。正确顺序：创建参数，接线，然后生成 volume。如果 volume 已经放好，直接修改 component 上的值，或删除后重新生成 volume，改图没有用。

不要另建一个带实例可编辑变量的「参数 Actor」再用 `PCGGetActorPropertySettings` 来模拟这个功能。它能工作，但调节界面会出现在一个无关的 Actor 上，而不是 PCG component 上，这不是用户要的。
唯一的例外是 UE 5.2-5.4，那里 `pcg_graph_parameters` 返回 501：property bag 位于一个实验性插件中，该插件在这些版本默认关闭，所以只能走 Actor 方案，应直接说明，不要重试。

## 实例为 0：按这个顺序排查

1. `pcg_execute` 回复中的 `engine_log`，引擎会在那里说明原因
2. 用 `verbose: true` 重新运行，每个节点都会报告它的 pin 收到了什么
3. `pcg_diagnose`：Output 未连接、Input 未连接、Surface pin 没有输入、孤立节点、spawner 没有 mesh、World Partition
4. 最后才看关卡：volume 是否真的与地形有重叠

要区分是图坏了还是关卡本身是空的，运行一张 `PCGCreatePointsGridSettings` 图。它凭空生成点，所以出现实例就说明管线正常。

`instance_count` 统计的是 volume 上的 mesh。Partitioned component 会把它们放在 `PCGPartitionActor` 上，单独以 `partitioned_instance_count` 报告。

## World Partition

未加载的 cell 里根本没有 landscape proxy Actor，所以 sampler 找不到表面是正确的。生成之前先加载该区域。

要覆盖整个世界，用户需在 PCG component 上勾选 **Is Partitioned**；之后 PCG 会按 grid cell 生成。这些工具无法设置它：登记该改动的引擎函数没有被反射，而且本插件有意不链接 PCG，以便能在没有 PCG 的环境中安装。烘焙所有 cell 是 World Partition PCG Builder commandlet 的工作；游戏运行时使用 hierarchical generation 做 runtime generation。

## 代码 501

插件缺失或被禁用，不是请求有误。用 `pcg_status` 区分：5.2 之前的引擎没有 PCG；否则由用户在 Edit > Plugins 中启用并重启。`node_type_count` 大于零说明 PCG 正常运行。
