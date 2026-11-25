---
name: ue-project-audit
description: Audits an Unreal project or the open level for size, performance and asset problems, and turns the numbers into a ranked report with concrete fixes. Use when the user asks to analyse or review their project, wants optimisation advice, asks what is taking up space, which assets are heaviest, why the packaged build is large, or says things like "分析一下这个项目"、"给点优化建议"、"哪些资源最占地方"、"这个关卡为什么这么卡"、"帮我看看场景有什么问题". Do not use for organising the World Outliner, for editing or deleting the assets it finds, or for Sequencer and Blueprint work.
---

# 项目与关卡审计

已在 UE 5.5.4 + UnrealAgentLink 上验证。共八个只读工具。这里的操作都不会改动用户的项目——本技能产出的是报告，不是修改。

要把审计的一部分交给子 agent？用 `read_only: true` 发出去。能写入的子 agent 会去「修」它发现的问题——曾有一次真实会话，三个审查子任务移动了六个 actor 并保存了关卡，而 prompt 里已经明确写了不要动任何东西。

报告格式和示例：`references/report-format.md`。
哪些请求走本技能、哪些不走：`references/trigger-examples.md`。
完整的性能诊断方法——专业人员如何把「卡」逐步缩小到具体原因，并对应到下面的工具：`references/performance-diagnosis.md`。
把诊断变成证据——复制关卡、移除嫌疑项、测量差值：`references/experimental-verification.md`。

## 八个工具，各自回答什么问题

| 工具 | 回答 | 范围 |
|---|---|---|
| `ue_project_asset_ranking` | 哪些资产占空间 | 整个项目，任意类 |
| `ue_find_heavy_assets` | 哪些 mesh 在这里消耗帧时间 | 当前打开的关卡 |
| `ue_asset_size_map` | *这个*资产为什么大 | 一个资产及其依赖 |
| `ue_content_audit_optimization` | 项目配置得好不好 | 项目级设置 |
| `ue_get_performance_stats` | 现在快不快 | 此刻，这个编辑器 |
| `ue_capture_perf_trace` | 一段时间内快不快，瓶颈在哪 | N 秒，这个编辑器 |
| `ue_insights_trace` (`action: capture`) | 录制原始 Unreal Insights trace | N 秒，这个编辑器 |
| `ue_insights_trace` (`action: analyze`) | 每个线程（game / render / GPU）里哪个 timer 耗时最多 | 一个 `.utrace` 文件 |
| `ue_insights_trace` (`action: compare`) | 我的改动有没有变快，哪个 timer 变了 | 改动前后两个 `.utrace` 文件 |

`ue_project_asset_ranking` 读取 asset registry 的 tag 和文件大小，不加载任何资产，所以可以放心对整个 `/Game` 运行。`ue_capture_perf_trace` 和 `ue_insights_trace` 分别使用引擎原生的性能分析（CSV Profiler 和 Unreal Insights）——当单次 `ue_get_performance_stats` 快照不够用时，它们是专业级的路径，见下面专门的章节。

## 单次瞬时采样不够时

`ue_get_performance_stats` 是快照——是一个滚动平均值，单帧尖峰很容易被完全漏掉。当用户问「有没有卡顿」「能不能压测一下」，或者描述的问题只是偶尔出现时，改用时间窗口工具：

- **`ue_capture_perf_trace`** — 使用引擎内置的 CSV Profiler，在 `duration_seconds` 内逐帧采样 FrameTime / GameThreadTime / RenderThreadTime / GPUTime。返回每项 stat 的 avg/min/max/p50/p95/p99、最差那一帧的拆解，以及一个 `bottleneck` 结论。对于「一段时间内快不快」，这是合适的默认选择——开销小，不需要外部进程，一次调用就出结果。**调用会阻塞整个采样时长**——运行 60 秒以上的采样前要先告知用户。
- **`ue_insights_trace`**，先 `action: "capture"` 再 `action: "analyze"` — 用于问题比「哪个子系统」更细的情形——「具体哪个函数或渲染 pass」。`capture` 录制完整的 Unreal Insights trace（`.utrace`）；`analyze` 接收这个 `utrace_path`，以无界面方式启动 Unreal Insights，分别对 game thread、render thread 和 GPU 的 timer 排名，同时给出 game thread 的帧时间和它最长的单次调用（卡顿嫌疑）。
  通用的任务等待（`WaitForTasks` 之类）单独汇总，不参与排名——线程在等别的线程，并不是慢的那一环。当开头是加载或进入 PIE 时，用 `start_seconds` / `end_seconds` 把范围缩小到 trace 的某一段。`compare` 接收改动前（`baseline_utrace_path`）和改动后（`utrace_path`）两份 trace，列出每帧变化最大的项；只能比较同一操作的两次录制。速度较慢，而且 Insights CLI 的导出路径有已知的偶发空输出问题（不是本工具的 bug——发生时要如实说明，并提出重试）。先用 `ue_capture_perf_trace`；只有当用户需要 `ue_capture_perf_trace` 那五项 stat 给不出的事件级细节时，才用这个。

两个采样工具都会像 `ue_get_performance_stats` 一样标记 `idle_sample`：如果整个采样期间 render thread 和 GPU 都接近零，说明编辑器视口实际上没有在绘制（在后台或未获得焦点）。绝不能把它当作性能发现报告。

这三个工具在采样前都会尝试把 Unreal Editor 窗口切到前台（Windows 上用 PowerShell `AppActivate`，macOS 上用定向的 AppKit 激活；不保证在所有 OS/窗口管理器配置下都能抢到焦点）。所以遇到 `idle_sample: true` 时，**自己立即重试一次**——不要先停下来让用户手动 alt-tab；那是在让用户做工具已经尝试过的事。只有重试后仍然空闲（少见，通常是多显示器焦点问题）才告诉用户，并且直接说你观察到的现象（「自动聚焦没有生效，请点一下 Unreal Editor 窗口并进入 PIE」），不要把整个机制再解释一遍。

## 像专业人员一样诊断「为什么慢」，而不只是报数字

只有一个瓶颈结论（「GPU-bound」）不算诊断——它只是第一步。专业的 UE 性能分析有固定顺序：**判断瓶颈在哪个线程 → 确认 → 在该线程内缩小到具体原因 → 修复 → 重新测量**，而不是「跑个工具，读一下它返回的字段，完事」。`references/performance-diagnosis.md` 有完整流程——来源于 Epic 自己的文档、AMD 的 GPUOpen 指南和 Epic 的 game thread 优化博客文章，并对应到我们的哪个工具承担哪个角色（也如实说明了有一个经典步骤——读屏幕上的 `stat gpu`/`stat game` 叠加层——是这套工具确实做不到的）。

在告诉用户「这是 GPU-bound」或「这是 CPU 问题」之前先读它——这句话应该带着*原因*，而不只是把结论字段原样复述。其中有两部分容易跳过，跳过的代价很高：§2（单次采样不是基线——要考虑预热、噪声、交替运行；进入 PIE 后紧接着传 `warmup_seconds`）和 §6（遇到 render thread 或 GPU 瓶颈时，先用 `ShowFlag.X 0` 整类关闭，再去动任何资产）。Show flag 和 console variable 会在多个 PIE 会话之间保留：每次诊断结束都要执行 `ue_run_console_command({ restore_all: true })`，它会还原工具改过的所有值。

结构性的诊断（「SM_Grass2 占了关卡 53% 的三角面，并且没开 Nanite」）仍然只是推断，不是证据。当用户追问「*真正*的原因是什么」或要你证明某个说法时，这是在要求证据，而不是对同一个猜测的更长解释——去看 `references/experimental-verification.md`：复制关卡、移除嫌疑项、测量前后差值。前后对比的数字用户可以自己验证；听起来很有把握的推断则不行。

## 工作流程

不要一开始就问用户想审计什么。先做第 1–3 步，出报告，再提出深入。一个具体的发现，比「你想让我看什么」更好。

**1. 先说明你在哪。** 用 `ue_get_project_info` 和 `ue_get_current_level`。在报告里写一行：哪个项目、哪个引擎版本、哪个关卡、多少个 actor。没有对象的数字，一周后就读不懂了。

**2. 整个项目按大小排名。** 不带参数运行 `ue_project_asset_ranking`（默认 `/Game`，按磁盘大小排序）。先看 `by_class`——「贴图占项目的 68%」比任何单个资产更能决定该往哪看。然后看前几行。磁盘大小回答的是「什么占满了仓库」，而不是用户实际会问的另外两个问题：

- **「包体为什么这么大」** — 没有被任何东西引用的资产通常根本不会被 cook（地图和项目的 always-cook 目录除外）。先运行 `ue_content_dependencies`，用 `path: "/Game"`、`direction: "unreferenced"`，把这些资产先放到一边（要说明：从代码或配置里按路径加载的资产不会显示为被引用）。
- **「内存 / 显存吃紧」** — 用 `sort_by: "TextureMemory"` 排名，不要按磁盘大小。建议的修复是调整贴图的 `MaxTextureSize` 或它的 texture group（LOD group）：源文件保持不变，而且可以撤销。不要建议用更低分辨率重新导入。用户同意后，每张贴图一次 `ue_content_set_properties` 调用（`{"MaxTextureSize": 2048}` 或 `{"LODGroup": "TEXTUREGROUP_World"}`），不要写 Python 脚本。

**3. 当前关卡按成本排名。** 用 `ue_find_heavy_assets`，按 `TotalTriangles` 排序。看 `finding_counts`，先报告 `breaks_gameplay`：在追帧率的用户，也想知道自己的地板没有碰撞。然后是 `costs_frame_time`。

三角面数只衡量**没有 Nanite** 的 mesh。Nanite 按屏幕像素绘制，所以 Nanite mesh 的原始三角面数几乎不能说明它的帧开销——它的开销在材质里（masked、WPO、半透明使它脱离快速路径）和 overdraw 里。三角面排名已经把它们排除在外：`assets` 里只有非 Nanite mesh，三角面最多的 Nanite mesh 单独放在 `nanite_assets` 里返回（`ranking_note` 有说明）。对于 `assets` 靠前的几行，`mesh_describe` 能显示是否有 LOD、LOD 是否逐级递减，以及每个实例绘制多少个材质 section（实例数 × section 数就是 CPU 提交的量）。对于 `nanite_assets`，要指向它们的材质（`material_describe` 会报告 blend mode），不要指向三角面数。

**4. 然后针对第 2 或 3 步发现的问题深入**，一次处理一条线：

- 排名里最大的资产 → 对它用 `ue_asset_size_map`，看它拖进来了什么
- 大量没开 Nanite 的高面数 mesh → 用 `ue_content_audit_optimization` 查配置方面
- 用户说*现在*感觉慢 → `ue_get_performance_stats`
- 用户说卡顿、要求压测，或问*为什么*慢 → 在一段真实的时间内用 `ue_capture_perf_trace`，然后按 `references/performance-diagnosis.md` 把结论缩小到具体原因，不要停在「GPU-bound」
- 结论是 render thread 或 GPU → 用 `ue_light_census` 查灯光：对每个投射阴影的 point / spot / rect light，统计其半径内有多少 movable、WPO 和 Nanite 阴影投射体，以及是否设置了最大绘制距离。只是引擎事实——这个数量是线索，不是证据

## 约束

**不要自己编阈值。** `min_triangles` 没有默认值，也不能给它加一个。「高面数」是项目自己的决定——手游和建筑可视化渲染在这点上毫无共同之处。要么问用户什么算重，要么传一个数字，并在报告里说明用了哪个数字、是你自己选的。没有阈值时，`ue_find_heavy_assets` 不会产出 `high_triangles_no_nanite` 这项发现，这是有意为之。

**三种不同的「大小」——绝不能混用。**

- `disk_size` — 磁盘上压缩后的包，即实际发布的大小。Nanite mesh 和 BC7 贴图加载后会膨胀到远大于此。
- `resource_bytes` — 引擎对该资产常驻内存的估算。
- `texture_bytes` — 一个 mesh 引入的那些贴图的估算贴图内存。

只说「这个 mesh 用了 40 MB」而不说是三者中的哪一个，用户就会去优化错的东西。

**缺失的字段不等于零。** Asset registry 的 tag 是在资产被*保存*时写入的。由旧版引擎最后保存的资产，可能完全没有 `triangles` 或 `nanite` tag，所以响应里没有这个字段。没有，就是未知。把缺失的 tag 报成「0 个三角面」，会得出相反的结论。

**报告没有被排名的部分。** `ue_find_heavy_assets` 会返回 `not_ranked_by_class`——灯光、skeletal mesh、decal、Niagara。它们也有开销，只是没有能和三角面数比较的指标。要说「另有 240 盏灯和 12 个 skeletal mesh，不在这个排名范围内」，用户想看这些时，用 `ue_project_asset_ranking` 配合 `class_filter`。

**编辑器里的数字不是发布后的数字。** 这里的一切都是在编辑器里测的。在报告中说明一次即可。对 `ue_get_performance_stats` 影响最大。

**引擎和临时内容不属于用户的项目。** 关于用户资产的报告里，不应出现 `/Engine/…` 和 `/Temp/…` 的行。

**限制输出量。** 正式项目有成千上万个资产。报告你实际看过的前几行，说明总共有多少个，并提出可以深入。不要把 200 行贴进对话里。

## 失败处理

- **没有连接引擎** — 这里每个工具的失败方式都一样。告诉用户启动装有 UnrealAgentLink 插件的 Unreal；不要重试。
- **`ue_asset_size_map` 返回 404** — 路径错了，通常是在该填路径的地方传了资产*名字*。先用 `ue_content_search` 按名字搜索，再用真实路径重试。
- **帧率接近零，且 render thread 和 GPU 都是 0** — 编辑器窗口在后台，没有在绘制。这不是性能问题。让用户把编辑器切到前台并进入 PIE，然后重新采样。绝不能把这次采样当作发现报告。
- **`truncated: true`** — 你看到的是前缀，不是全集。你从中引用的任何总数都是下限，必须标明。
- **`ue_insights_trace`（`analyze`）报告导出为空** — 这是 Insights CLI 导出路径上已知但原因尚未完全查明的偶发问题，不是本工具的 bug。如实说明，并提出重新采样，不要凭空猜数字。
- **`ue_insights_trace`（`analyze`）找不到匹配的引擎安装** — 它会查找已连接项目报告的引擎版本，并在已安装的引擎中搜索完全相同的版本。如果引擎在非标准路径，用户需要先在 Preferences 里把它注册为自定义引擎路径。

## 升级路径——这些工具仍然做不到的事

直接说明，不要用近似值蒙混：

- **真实的运行时内存** — 在编辑器控制台执行 `memreport -full`，会把完整报告写入 `Saved/Profiling/MemReports/`。这是引擎计算的内存数字的唯一来源，没有被封装成工具。`ue_run_console_command` 可以触发它，`read_local_file` 可以读取该文件，但这些数字反映的是*编辑器*，编辑器加载的内容远多于游戏。
- **Draw call、shader 复杂度、overdraw** — 优化 viewmode 和 `stat gpu` / `stat scenerendering` 是以 Slate 叠加层的形式渲染在视口里的，agent 读不到。`ue_screenshot` 在这里没用：它的默认路径直接渲染场景（SceneCapture），不包含那个叠加层。用户需要这些时，改用什么见 `references/performance-diagnosis.md` §10（Insights 的 timer 排名，或资产结构线索）。
- **Insights 的内存和资产加载数据** — `ue_insights_trace`（`analyze`）只导出每个线程的 timer 统计，别无其他。引擎没有 Memory Insights 或 Asset Loading Insights 的命令行导出：`memory` / `loadtime` channel 可以录制，但要读取只能由用户在 Unreal Insights 界面里打开 `.utrace`。如实说明，不要从 timer 名字去猜内存数字。
- **RenderDoc 帧捕获** — 需要另外安装 UE4RenderDocPlugin 和独立的 RenderDoc；`renderdoc.CaptureFrame` 会打开交互式 GUI，不会返回数据。不在本技能范围内；用户需要 draw call 级别的 GPU 调试时，告诉他直接使用它。

推荐合适的外部工具就是完整的回答。用手头的信息去近似其中任何一个数字，则不是。

## 诊断方法的来源

`references/performance-diagnosis.md` 不是凭空编的——它是 Epic 和更广泛的工程社区自己记录的工作流程，对应到这套工具上：

- [Introduction to Performance Profiling and Configuration in Unreal Engine](https://dev.epicgames.com/documentation/en-us/unreal-engine/introduction-to-performance-profiling-and-configuration-in-unreal-engine) — Epic
- [How to improve game thread CPU performance in Unreal Engine](https://www.unrealengine.com/en-US/blog/how-to-improve-game-thread-cpu-performance) — Epic
- [Common Memory and CPU Performance Considerations in Unreal Engine](https://dev.epicgames.com/documentation/en-us/unreal-engine/common-memory-and-cpu-performance-considerations-in-unreal-engine) — Epic
- [Virtual Shadow Maps in Unreal Engine](https://dev.epicgames.com/documentation/unreal-engine/virtual-shadow-maps-in-unreal-engine) — Epic
- [Unreal Engine Performance Guide](https://gpuopen.com/learn/unreal-engine-performance-guide/) — AMD GPUOpen
- [UE5 Performance Profiling 101: Finding and Fixing Bottlenecks](https://www.strayspark.studio/blog/ue5-performance-profiling-101) — StraySpark Studio
- [DumpTicks tip](https://unrealdirective.com/tips/dumpticks/) — Unreal Directive
