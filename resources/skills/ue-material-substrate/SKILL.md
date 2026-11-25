---
name: ue-material-substrate
description: Author Substrate materials (UE 5.4+) - Slab BSDFs, layering and blending operators, coverage, clear coat, fuzz, thin film, colored glass, and the dedicated UI / post-process / decal / light-function nodes - and switch a project to Substrate when it is off. Use when the user mentions Substrate or Strata, wants layered or physically combined materials, or says things like "用 Substrate 做个车漆"、"做一个 Substrate 材质"、"彩色玻璃"、"清漆层"、"湿润层 / 灰尘层叠上去"、"丝绒布料"、"肥皂泡 / 油膜彩虹色"、"Front Material 怎么接"、"开启 Substrate"、"这个 Substrate 材质编译不过". Do not use for ordinary PBR materials in a project that has Substrate off, for material instances and parameters, for Blueprint graphs, or for importing textures.
---

# Substrate 材质

以下内容已对照 UE 5.4 到 5.8 的引擎源码核对过，并通过这些工具在 5.8 的
在线编辑器里实际运行过。节点引脚名来自引擎，所以写图之前仍要调用
`material_search_nodes`；`references/` 里的表格只用于规划。

## 一段话讲清模型

Substrate 材质由 **Slab** 搭成，每个 Slab 是一层按物理描述的结构（表面反射加上它下面的东西）。
**Operator** 负责组合 Slab：通过遮罩并排放置、像涂层一样叠放，或者按 coverage 淡入淡出。
搭好的树接到材质输出上的**唯一**一个输入 `FrontMaterial`。`FrontMaterial` 一旦接上，
传统输出引脚（BaseColor、Metallic、Roughness、Normal、Emissive 等）就不再生效。

## 快速开始

```
1. material_search_nodes  query "Substrate"   → 节点可用吗？引脚和属性
2. material_create                             → 母材质
3. material_set_property  (仅当不是 Opaque)    → 混合模式，见下表
4. material_apply_graph   nodes + connections  → 最后一根线接到 Material.FrontMaterial
5. 读它回复里的编译结果，然后 ue_save
```

编译通过不等于结果正确：用 `ue_screenshot` 在关卡光照下拍这个物体，
和用户的要求对比（从侧面看玻璃，掠射角看涂层）。
要改已有的材质？先 `material_get_referencers`；用到它的每个实例
和关卡都会跟着变，用 `material_duplicate` 可以得到一份副本来做试验。

最小图（蓝色电介质）：

```
nodes: [
  { id: "albedo", node_type: "Constant3Vector", value: { r: 0.1, g: 0.3, b: 0.8 } },
  { id: "slab",   node_type: "SubstrateSlabBSDF" }
]
connections: [
  { from: "albedo.RGB", to: "slab.Diffuse Albedo" },
  { from: "slab.Out",   to: "Material.FrontMaterial" }
]
```

引脚名里有空格（`Diffuse Albedo`、`Top Thickness`），照搜索结果打印的写法来写。
每个 Substrate BSDF 和 operator 都只有一个输出 `Out`。

不是引脚的节点**设置**，例如 Slab 的 `SubSurfaceType` 或 operator 的
`bUseParameterBlending`，在 `material_apply_graph` 里写进节点的 `properties`，
已存在的节点则用 `material_set_node_value`。
`material_search_nodes` 会列出每个设置及其默认值，回复里会
报告引擎实际存下的值。

## 第 1 步决定一切：Substrate 开了吗？

用 `material_search_nodes` 查询 "Substrate" 就知道了：

- **列出了节点，且顶部没有警告**：Substrate 已开启。继续。
- **顶部有一行警告，说 Substrate 未启用**：项目运行的是传统渲染器，
  所有 Substrate 节点和 `FrontMaterial` 连线都会被拒绝。不要
  绕过。先告诉用户切换的代价：要重启编辑器、重新编译项目里
  所有着色器，而且已有材质的处理方式会变。要问用户。如果他们同意：
  用 `ue_set_config`，config 填 Engine，section 填 `/Script/Engine.RendererSettings`，key 填
  `r.Substrate`，value 填 `True`，然后 `ue_restart_editor`。它只在启动时读取，
  所以重启之前什么都不会变。
- **警告说引擎版本低于 5.4**：不能使用 Substrate。用传统引脚
  做出效果，并说明这会损失请求中的哪一部分。

**Substrate 开着，不等于每个材质都必须用它。** 用户要的是
普通材质（"普通的"、"传统做法"、普通塑料、金属、半透明），而且
材质输出列出了 BaseColor / Roughness / Opacity（**5.6 及以后**在
`FrontMaterial` 为空时就是这样），就用这些传统引脚来做：引擎会在后台
转换它们，Opacity 照常工作。不要因为项目开了 Substrate，就告诉用户
传统引脚不能用了。当效果需要分层、涂层、绒毛（fuzz）、薄膜或带颜色的透射，
或者输出只提供 `FrontMaterial` 和少数几个其他引脚时（5.4/5.5 开启 Substrate，
传统引脚不受支持），才用 Substrate 节点。版本细节：**`references/versions.md`**。

## 选择构建块

| 用户想要 | 构建 | 配方 |
|---|---|---|
| 普通表面，金属或电介质 | `SubstrateSlabBSDF`（金属度工作流再加 `SubstrateMetalnessToDiffuseAlbedoF0`） | R1 |
| 车漆、清漆 | `SubstrateSimpleClearCoatBSDF`，或者两个 Slab 放进 `SubstrateVerticalLayering` | R2 |
| 皮肤、蜡、玉 | 带 SSS 的 Slab（`SubsurfaceProfile` 或 `SSS MFP`），仅限 Opaque | R3 |
| 丝绒、布料光泽 | Slab 的 `Fuzz Amount` / `Fuzz Color` | R4 |
| 彩色玻璃、液体 | Slab + `SubstrateTransmittanceToMFP`，`SubSurfaceType=MSS_SimpleVolume`（5.6+），`SubstrateWeight`，混合模式 `TranslucentColoredTransmittance` | R5 |
| 肥皂泡、油膜 | `SubstrateThinFilm` 接入 Slab 的 `F0` / `F90` | R6 |
| 用遮罩混合两种材质 | `SubstrateHorizontalMixing` | R7 |
| 湿润 / 灰尘 / 积雪涂层 | `SubstrateVerticalLayering`，顶层涂层用 `SubstrateWeight` 淡化 | R8 |
| 发光、无光照 | `SubstrateUnlitBSDF` 或 Slab 的 `Emissive Color` | R9 |
| 水、头发、眼睛 | 对应的专用 BSDF，单独放在根部 | R10-R12 |
| UI、后处理、光照函数、贴花、体积雾 | 对应的专用节点，直接接到 `FrontMaterial` | R13 |

每一行的图：**`references/recipes.md`**。每个节点的引脚、默认值和
设置：**`references/nodes.md`**。

## 引擎强制的规则

- **`FrontMaterial` 只接受 Substrate 数据。** 接进去的颜色或数值会被
  拒绝。中间要放一个 BSDF。
- **`FrontMaterial` 接上后，传统输出引脚会被忽略**，连接它们也会被
  拒绝。仍然生效的引脚：`WorldPositionOffset`、`AmbientOcclusion`、
  `OpacityMask`（Masked）、`Refraction`（带扭曲的半透明）、`PixelDepthOffset`、
  `Displacement`（曲面细分）。`material_get_graph` 只列出生效的引脚，
  并把剩下的连线标记为不生效。
- **在 Substrate 材质里，不透明度就是 coverage。** 用 `SubstrateWeight` 淡化 BSDF
  （`A` = BSDF，`Weight` = 0 透明 … 1 实心）。`FrontMaterial` 一旦接上，
  输出的 `Opacity` 引脚只在 AlphaComposite 下起作用。传统材质（`FrontMaterial` 上没有
  连线）则继续使用 `Opacity` 引脚。
- **次表面散射需要 Opaque 或 Masked。** 在半透明材质上，引擎会把混合模式
  强制改回 Opaque。
- **一个 BSDF 的输出只能接一个地方。** 把同一个 Slab 的 `Out` 接到两个 operator
  会编译失败。再加一个 Slab。
- **operator 和 BSDF 总共最多 15 个，不同的法线/切线
  输入最多 4 个。** 让多个 Slab 共用同一个法线来源。
- **材质域由图决定。** 根部是 `SubstrateUI`、`SubstratePostProcess`、
  `SubstrateLightFunction`、`SubstrateConvertToDecal` 或 `SubstrateVolumetricFogCloudBSDF`
  时，就确定了材质域。UI 材质的根部放 Slab，会把它变回
  表面材质。
- **一个材质只能代表一种 BSDF。** 不要把 Hair、Eye 或水和 Slab 混用。
  在 5.8 中，Horizontal、Vertical 和 Add 只接受 Slab；更早的版本接受其他类型，
  但渲染结果仍然是错的。

## 混合模式

| 外观 | blend_mode |
|---|---|
| 实心、SSS | Opaque（默认） |
| 镂空（树叶、栅栏） | Masked，并连接 `Material.OpacityMask` |
| 彩色玻璃、带色液体 | `TranslucentColoredTransmittance`，coverage 用 `SubstrateWeight` |
| 灰色调透明，更省 | Translucent |
| 只发光 | Additive |

`TranslucentColoredTransmittance` 只有在 Substrate 开启时才可用。

## 开销

每个没有开启参数混合的 operator 都会多出一个 closure，大致相当于每个像素多一整遍
光照计算。游戏资产保持一个 closure：在 Horizontal / Vertical / Add operator 上设置
`bUseParameterBlending: true`。效果会变成参数的混合，而不是两层光照，
通常也过得去。真正的多层结果留给主打资产和影视。各向异性、闪点（glints）、高光 profile、
Fuzz、SSS 扩散和 F90 都会把 Slab 推到更贵的级别。通过统计 closure 数量
和这些功能来判断开销；着色器指令数看不出额外的
光照开销。细节和超出预算时的表现：**`references/pitfalls.md`**。

## 失败处理

- **编译结果在 `material_apply_graph` 的回复里。** 把报错文本
  对照 **`references/pitfalls.md`** 里的表：表里每一行都写明了修法。
- **Substrate 节点被拒绝，提示 "not enabled"**：说明你跳过了第 1 步。回到
  第 1 步。
- **连线时出现 "is ignored for this material"**：说明你在使用
  `FrontMaterial` 的同时接了传统引脚。把这个输入移到 Slab 上（BaseColor 对应
  `Diffuse Albedo`，Roughness 对应 `Roughness`，Normal 对应 `Normal`，Emissive 对应
  `Emissive Color`，Metallic 通过 `SubstrateMetalnessToDiffuseAlbedoF0`，Opacity 接到
  `SubstrateWeight` 的 `Weight`）。
- **属性被拒绝**，提示 "no field ..."：回复会列出可设置的名称。
  用其中之一。
- **能编译但看起来不对。** 先对照上面的表检查混合模式，再
  看 SSS 或 coverage 的规则是否适用，最后才去改数值。

## 升级处理

这些事情通过工具做不到。如实说明，并交给用户：

- 创建 Subsurface Profile 或 Specular Profile 资产。工具可以通过 `properties`
  让 Slab 指向已有的 profile。
- 编辑器里对现有传统材质做的单向「Convert To Substrate」。工具侧的替代做法是用
  `material_apply_graph` 以 Slab 重建这张图。
- Material layer stack（`r.Substrate.EnableLayerSupport`，实验性）。
- 各平台的预算 cvar，例如 `r.Substrate.BytesPerPixel` 或每像素 closure 数。
  改动会影响整个项目的性能，所以由用户决定。

触发边界和失败回复的完整示例：**`references/trigger-examples.md`**。
