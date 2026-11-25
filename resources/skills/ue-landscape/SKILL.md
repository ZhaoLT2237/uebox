---
name: ue-landscape
description: Creates Unreal landscapes (flat or from a heightmap file) and sets up landscape runtime virtual textures - colour RVT and height RVT - and diagnoses why an RVT shows nothing. Use when the user wants a terrain created, a heightmap imported as a landscape, RVT added to a landscape, or says things like "建一块地形"、"用这张高度图生成地形"、"给地形配 RVT"、"RVT 是黑的"、"草和地面融合没效果"、"地形边缘发黑". Do not use for scattering trees or rocks over a landscape (that is PCG), for sculpting or painting landscape layers, or for editing the landscape material graph itself.
---

# Landscape 与 Landscape RVT

三个工具：

```
landscape_list        现有哪些 landscape、实际尺寸，以及 RVT 五项检查
landscape_create      新建 landscape：平地（尺寸单位为米）或从高度图文件创建
landscape_setup_rvt   为现有 landscape 配置颜色和/或高度 RVT
```

触发与不触发的示例：`references/trigger-examples.md`。

## 快速开始

「建一块 1 公里的地形，材质用 M_Ground，配上 RVT」：

1. `landscape_list`：是否已有 landscape？关卡是否为 World Partition？
2. 调用 `landscape_create`，参数 `size_x_m: 1000`、`material`、`rvt: { color: true, height: true }`。
3. 阅读回执。回执中的尺寸、分辨率和范围都是从引擎读回的。
4. 如果回执列出了未满足的 RVT 项，告诉用户是哪几项以及原因（见下文）。

## 尺寸会被取整，要告知用户

Landscape 只能用编辑器 New Landscape 面板里固定的几种组合来构建。
`size_x_m: 1000` 会变成 1008 m。回执会写明请求的尺寸和实际构建的尺寸，两个数字都要转告用户。不要把请求的尺寸当成结果重复一遍。

`height_range_m` 是高度图中纯黑到纯白之间的落差（默认 512 m，中灰 = 0）。它不是地形的实际高度。平地不用传。

如果高度图尺寸不是合法的 landscape 尺寸，会被重采样到最接近的合法尺寸，回执会说明。`.raw` / `.r16` 文件没有文件头：如果回执说引擎在几种尺寸之间做了猜测，优先请用户提供 16 位 PNG。

## RVT 要五项条件同时满足才生效

缺任何一项都不会报错，只会出现黑块或没有融合效果。

| # | 内容 | 谁来处理 |
|---|---|---|
| 1 | 项目设置：Enable virtual texture support | 影响整个项目且需要重启编辑器，所以先问用户。用户同意后：`ue_set_config`（Engine，`/Script/Engine.RendererSettings`，`r.VirtualTextures=True`），保存，然后 `ue_restart_editor` |
| 2 | 类型正确的 RVT 资产 | `landscape_setup_rvt` |
| 3 | Landscape 及其所有 streaming proxy 都向它绘制 | `landscape_setup_rvt` |
| 4 | 覆盖整个 landscape 的 RVT volume（高度 RVT：高度也要完全覆盖） | `landscape_setup_rvt` |
| 5 | Landscape 材质里有 Runtime Virtual Texture Output 节点，并连接了 BaseColor（颜色）或 WorldHeight（高度） | 材质工具，加载 `ue-material-authoring` |

`landscape_setup_rvt` 负责第 2-4 项，并检查第 1 和第 5 项。回执若说设置已写入但仍有未满足的项，意味着 **RVT 还不能用**，不要报告为完成。五项全部满足也只说明连线没问题，不代表画面正确：在声明融合有效之前，先用 `ue_screenshot` 看网格与地面相接处以及 landscape 边缘附近的效果。

第 5 项要修改 landscape 材质，而该材质常常被多个 landscape 和关卡共用。先对它调用 `material_get_referencers`，并告诉用户还有什么会受影响。

遇到「RVT 是黑的」/「融合没效果」：先调用 `landscape_list`，它会指出未满足的项。
第 5 项的检查会搜索材质图和 Material Function，但不会搜索 Material Layers；如果材质使用了 layer stack，要说明检查看不到其内部。

## 限制

- 两个写入工具在 PIE 运行时都会拒绝执行，且都可以用 Ctrl+Z 撤销。
- 每边最多 8,160 个 quad。更大的地形：增大 `quad_size_m` 或拆分。
- 不支持雕刻，也不支持绘制 layer。要改变地形形状，用新的高度图重建。
- 新建的 RVT 资产和 landscape 和其他创建类工具一样不会保存。用户要求时再保存。

## 失败处理

- `landscape_setup_rvt` 返回 `There is no landscape in the current level`：先创建一个，或用 `ue_get_current_level` 确认打开的是正确的关卡。
- 高度图被拒绝：消息会列出支持的格式。8 位 PNG 可以导入，但会有警告且出现明显的梯田状台阶，告诉用户 16 位源文件才能得到平滑的坡面。
- UE 5.0-5.4 的 World Partition 关卡中 volume 没有覆盖 landscape：引擎只测量了已加载的 cell。请用户加载整个 landscape（World Partition 窗口 → 全选 → Load），然后再次运行 `landscape_setup_rvt`。

## 升级处理

需要手工制作 landscape 材质的情况（layer 混合、按坡度自动分层的材质）归 `ue-material-authoring`。在地形上散布物体归 `ue-pcg-scattering`。
