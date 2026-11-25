---
name: ue-material-authoring
description: Create a master material, wire and rewire its graph, compile it, create instances, apply it to actors, diagnose one that renders wrong or will not compile, and scale it up with parameter collections, material functions and reference lookups. Use when the user wants a new material, wants an existing material's graph, properties or parameters changed, or says things like "接错线了改一下"、"图里有一堆没用的节点"、"这个材质显示不对"、"草是紫的没颜色"、"材质编译不过"、"全场景下雨"、"按队伍改配色"、"这串节点想复用"、"这个材质被谁用了". Do not use for Substrate graphs (Slab, FrontMaterial, layering, colored glass), for Blueprint graphs, for importing textures, or for Sequencer.
---

# Material 制作

这里和 `references/` 里描述的限制，是当前引擎插件的真实限制，
不是风格建议。已在 UE 5.5.4 上验证，但实例/属性/值
这几部分除外——它们能编译，但还没有在真实编辑器上跑过。

## 快速上手

```
material_search_nodes  你要用的节点类型的引脚签名
material_create        master material
material_apply_graph   整张图一次调用写完——节点、连线、布局、编译
material_apply         把它放到关卡里的 Actor 上
```

**`material_apply_graph` 是添加节点或连线的唯一方式。** 你给节点起自己的
本地 id，用 `"myNode.Pin"` 连线；它会把这些映射成引擎里真实的节点 id，
布局并编译。刻意没有"加一个节点"的工具，也没有"连一个引脚"的工具——
那条路径从不做布局，所以用那种方式改过的图最后都是
节点互相重叠。零星的小修补也走这个工具；`nodes` 可以是空
数组。

```
nodes: [{ id: "base", node_type: "Constant3Vector", value: { r: 0.8, g: 0.1, b: 0.1 } }]
connections: [{ from: "base.Default", to: "Material.BaseColor" }]
```

它自己的输出里说明了一点注意事项：引擎没有原子化的图写入，所以
**它在第一次失败处停下，不会回滚**。读报告——里面列出了
已创建的 id——从那里继续，不要重新发送整张图。

编辑已存在的东西：先 `material_get_graph`（节点 id 猜不出来），
先 `material_describe`（它报告是 master 还是 instance、混合模式、着色
模型、是否双面、父级，以及每个参数的当前值）。连线的两端
都可以是真实的节点 id，所以 `material_apply_graph` 也能往已有的
图上追加。

在大型 master material（几百个节点）上，`material_get_graph` 只列出图的
一部分。要完整读取你关心的某个输入，用 `material_graph_slice`：
`from: ["OpacityMask"]`（或节点 id / guid）会向上游走 `depth` 层，跟随具名
reroute，并列出停下的那些节点，方便你从那里继续。

**修复渲染不对的材质，和编辑它是两种不同的工作。** 从
`material_compile` 开始，不要从图开始——编译不过的材质对你做的
任何实验都没有反应，所以在那之前验证的每个猜测都无法验证。
完整的操作顺序：**`references/diagnosing.md`**。

**编译通过不是终点。** `material_apply` 之后，对物体 `ue_screenshot`
并看一眼；零错误但画面不对，仍然没做完。游戏过程中会变化的值
（闪光、渐隐）要在 PIE 里检查，不是在图上。

**修改已存在的 master 之前，先 `material_get_referencers`。** 它下面的每个实例
和每个用到它的关卡也会跟着变；在报告里说明有多少个。要尝试
有风险的改动，先 `material_duplicate`，在副本上操作。

**这里没有任何东西会写入磁盘。** 材质做完后调用 `ue_save`。

**Substrate（UE 5.4+）。** 工程开启了 Substrate，并不是用 Substrate 构建的理由。
用户要普通材质，而材质输出仍然列出 BaseColor / Roughness / Opacity 时（5.6+ 会在后台转换它们），
按这里描述的传统方式构建。用户点名要 Substrate，
或要分层涂层、有色玻璃、绒毛或薄膜，或者
材质输出只提供 `FrontMaterial` 和少数几个别的输出时（5.4/5.5 开启 Substrate），
切换到技能 `ue-material-substrate`。

每个工具都用 `path` 表示它操作的资产，用 `destination_path` 表示新
资产的位置，用 `texture_path` / `function_path` / `collection_path` 表示仅仅
被引用的资产。没有需要背的表。

## 两件悄悄产生错误结果的事

**引脚名因节点而异，猜不出来。** `Sine` 用 `Input`，`Lerp` 用
`A`/`B`/`Alpha`，`TextureSample` 的 UV 输入是 `Coordinates` 而不是 `UVs`。写图之前
调用 **`material_search_nodes`**——一次调用就能返回十几种节点类型的完整签名。
对你面前图里已有的节点，用 `material_get_graph`。绝不要为了读回引脚名
而创建临时节点或整个探测用材质。通道名、`ComponentMask` 和材质输出引脚列表：
**`references/wiring.md`**。

**参数名从不校验。** `material_set_param` 传了拼错的名字，
会存下一条没人读的记录，并报告成功。名字要取自
`material_create_instance` 的 `available_params` 或 `material_describe`——绝不能凭
记忆。

另外：`TextureSample` 节点直接接受 `texture_path`。一次调用搞定，不要先添加再设置。

## 按用户实际要什么来分流

| 需求听起来像 | 去哪里 |
|---|---|
| "想调粗糙度"、"三个颜色的同一种塑料" | instance —— **`references/instances-and-apply.md`** |
| 改混合模式 / 着色模型、上到场景物体 | 同一个文件 |
| "接错线了"、"图里一堆没用的节点" | **`references/graph-editing.md`** |
| "这个材质显示不对"、"草是紫的"、编译不过 | **`references/diagnosing.md`** |
| "全场景下雨"、"受击闪白"、"按队伍改配色"、"这串节点想复用"、"这个材质被谁用了" | **`references/reuse-and-scale.md`** —— parameter collection 是全局的，所以按物体区分的效果不适用它 |

要事先做对的一点：**变体是 instance，不是复制品。** 三个 master
material 意味着三份编译好的 shader。正确做法是一个 master，带 `ScalarParameter` /
`VectorParameter` 节点，每个变体一个 instance，而且只有参数
节点才能调整——接到 `Roughness` 上的 `Constant` 是写死的。

`material_duplicate` 用于另一种情况：把一个材质分叉成真正不同的
另一个，或在改接一张可能弄坏的图之前留一份副本。它复制整个资产，
所以副本有自己可编辑的图——这正是 instance 给不了你的。
用于"改一版但原来那份留着"，绝不要用于"同一种材质来五个颜色"。重名会加
后缀，所以要信回复里的 `new_path`，不要信你请求的名字。

## 看起来成功的失败

- **打包的遮罩贴图仍然是 sRGB。** ORM / ARM / roughness / metallic / AO 贴图存的是
  数据，不是颜色。开着 sRGB 时，一切都能编译，但数值比存储的暗，
  所以表面通常显得太光滑。对贴图用 `ue_content_describe` 会报告 `srgb`；修复方法是
  `ue_content_set_properties`，传 `{"SRGB": false, "CompressionSettings": "TC_Masks"}`，
  而采样它的材质需要后续处理——见 `references/diagnosing.md`。
- **半透明是两步。** 设置了 `blend_mode: "Translucent"` 但没有接
  `Opacity`，材质仍是完全不透明，而且不会报任何错误。
- **没有 `function_path` 的 `MaterialFunctionCall`，或没有
  `collection_path` + `node_name` 的 `CollectionParameter`，仍然会被创建**——
  灰显，或者根本没有引脚。响应里带 `collection_applied: false`；不要接线越过它。
  （没有 `value` 的 `ComponentMask` 是同一类陷阱，但那个会在创建时
  被拒绝，不会留在图里——它的通道位默认关闭，
  编译成常量零，而在图上看起来完全正常。）
- **`material_get_referencers` 只能看到已保存的包。** 存在未保存的包时，
  "没有东西引用它"不能作为删除任何东西的可靠依据。响应里会
  这么说；先保存，不要无视它。

## 开销——读编译的 `stats`

一次干净的 `material_compile` 还会报告 Material 编辑器 Stats 里的数字：像素和顶点
shader 指令数、相对于平台上限的 sampler 数、贴图采样数，以及静态
开关参数。用户问某个材质是否太重，或某次改动加了一串
节点时，改动前后对比这些数字；不要拿你编出来的数字当标准。

它们是按编辑器自己的 shader 平台统计的，不是移动端或主机。显示为 n/a 的
指令数表示引擎没有报告，不表示免费。有错误的编译
没有 stats。旧版插件完全不返回——此时通过 `ue_run_python_script` 读取，
用 `unreal.MaterialEditingLibrary.get_statistics(material)`（它会阻塞到 shader 完成）。

超过 sampler 上限，材质就不再能编译（通过 `properties` 把贴图节点的 `SamplerSource`
设为 `SSM_Wrap_WorldGroupSettings`）。列出的每个静态开关都可能让
shader 排列翻倍：各 instance 之间每一种不同的开关值组合，都要多编译、多发布一份
shader——再加一个开关之前，先查有多少 instance 覆盖了开关。
