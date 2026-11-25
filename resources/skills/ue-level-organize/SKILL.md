---
name: ue-level-organize
description: Files actors in the open level into World Outliner folders. Use when the user wants the Outliner tidied, asks to group actors by type or by name, or says things like "把场景整理一下"、"把所有灯放到一个文件夹里". Do not use for optimisation analysis or asset size reports, for moving actors in the world, or for creating and deleting actors.
---

# World Outliner 整理

已在 UE 5.5.4 + UnrealAgentLink 上验证。只有一个工具。

本技能只改变**组织结构**。场景中的 Actor 位置不变，不创建也不删除任何东西，不会破坏玩法。
每次调用是一个撤销步骤（`ue_undo`）。

如果想了解关卡里*有什么*以及开销多大（三角面数、缺失碰撞、重型资产），用 `ue-project-audit`，不是本技能。

## `level_organize_actors`

把匹配的 Actor 移入某个 World Outliner 文件夹。两种选择方式：

```
class: "PointLight"                       简单情况
filter: { name_pattern: "SM_Rock*" }      与 ue_get_actor 相同的 filter 结构
```

`class` 按**子串**匹配：`"Light"` 也会匹配 `DirectionalLight` 和 `SkyLight`。两者都不传则匹配关卡中的所有 Actor。

返回 `total_found`，并列出每个 Actor 以及引擎实际设置的文件夹。
**把 `total_found` 与你之前告知用户的数量对比。** 匹配到的比预期多，是这里最常见的失败方式，而这个数字是唯一能看出问题的地方：本想匹配 12 块石头的 filter 实际匹配了 400 个 Actor，表面上和成功没有区别。拿不准时，先用同样的 filter 跑一次 `ue_get_actor` 看它会匹配什么。

## 「把场景整理一下」的流程

1. 用 `ue_get_actor` 看关卡里实际有什么，按 class 分组。
2. 向用户提出文件夹结构并附上数量：「灯光 12 个 → Lighting，
   静态网格 240 个 → Props/…」。
3. 用户同意后再整理。

自行设计文件夹方案并悄悄应用，会让用户得到一个不是自己设计的 Outliner，还得重新熟悉。先说明要把哪些 Actor 归到哪里。

## World Partition 和 One File Per Actor 关卡

这类关卡里每个 Actor 单独存成一个文件，所以归类 400 个 Actor 会让 400 个文件变脏：下次保存会全部写入，使用版本控制时用户还得全部签出。
在这类关卡里批量移动之前，先告知文件数量（`ue_get_levels` 会返回 `is_world_partition`）。
