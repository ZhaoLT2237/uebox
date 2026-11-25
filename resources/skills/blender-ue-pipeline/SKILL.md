---
name: blender-ue-pipeline
description: Connects Blender to Box, then refines UE static props or architectural meshes in Blender with reference-guided modeling and visual quality checks and returns an editable copy to UE. Use when the user requests Blender互联、DCC管道、送到Blender修改、回传UE、按参考图完善道具、提高Blender建模质量, or asks to connect, set up or troubleshoot Blender at all — "我装了 blender 连一下"、"接入 Blender"、"Blender MCP 连不上"、"blender 端口 9876". Do not use for skeletal characters, animation, complete scene synchronization, external image-to-3D generation services, or simple UE-only geometry edits.
---

# Blender ↔ Unreal 静态网格管线

这套流程保留原始 UE 资产，保存一份真实的 `work.blend` 源文件，
后续修改时更新同一个已映射的回传资产。它不承诺只要连上 Blender，Agent 就具备
专业雕刻或照片重建的能力。

## 前置条件

使用 **官方 Blender Lab** MCP，不要用名字相近的社区包。
连接设置和兼容的 Python SDK 限制见 [references/setup.md](references/setup.md)。

**Blender 还没连上时，让用户去 偏好设置 → MCP → 连接 Blender**，它会
安装官方 server 和 add-on 并填好配置。除非那个按钮报告了它做不到的事，
否则不要带用户走手动步骤，也不要自己运行 `setup_mcp.ps1`。
绝不要告诉用户这里无法连接 Blender——只需点一个按钮。

手动方式在 Windows 上用 `setup_mcp.ps1`，在 macOS 上用 `setup_mcp.py`。Mac 安装器
接受 Blender `.app` 并记录它的可执行文件路径；不涵盖 Linux 安装。
在目标机器上验证实际的 Blender bridge 和 UE 交换之后，才能说集成可用。
建模前先读 [references/modeling-quality.md](references/modeling-quality.md)。
它把 img2threejs 的参考图分析、分阶段构造形体和基于证据的修正，
改造成适用于 Blender 原生建模的做法。可编辑的 `.blend` 始终是建模的唯一真实来源。
在做任何修改之前，先确认实际连接的 Blender 实例和 UE 项目。
仅 MCP 握手成功并不能证明 Blender 可达：要执行一次查询，读取
`bpy.app.version_string`、`bpy.data.filepath` 和当前场景。
bridge 连接被拒绝时，不要停下来让用户打开 Blender：Box 会启动已配置的 Blender 并重试
一次该调用。如果重试后仍失败，就把失败报告出来，包括它给出的
补救办法。这种自动启动需要 server 环境里有 `BLENDER_PATH`，
没有它 Box 什么也启动不了——错误信息会点名说明。当错误要求设置该变量时，
不要继续重试 bridge 调用，也不要声称 Blender 正在启动；把错误转述给用户。
不需要视口的工作也可以通过
`execute_blender_code_for_cli(blend_file, code)` 运行，由官方 server 在它自己的
后台 Blender 里执行；两种方式下，保存的 `.blend` 都是建模的唯一真实来源。

官方的执行工具可能返回 MCP 成功的外层信封，里面却是
`{"status":"error","message":...}`。要求 MCP 成功且 `status == "ok"` 两者同时成立。
遇到错误、缺少输出、会话断开或超时，都不要继续。

UE 一侧需要 Python 和 Geometry Scripting。使用 `ue_run_python_script`；
不要引入新的 C++ 插件依赖。同一次交换内的请求要按顺序执行。

## 要执行的脚本

解析这些随 skill 附带文件的绝对路径。绝不要猜安装路径。

- [scripts/ue_exchange.py](scripts/ue_exchange.py)：在**已绑定的 UE Editor 中**用
  `runpy.run_path(script_path)` 执行。`send_asset(source, target, directory_path=None)` 导出
  源资产并记录映射。`return_asset(directory_path, preserve_bounds=True)` 暂存、
  校验、写入、读回并保存已映射的回传副本。
- [scripts/blender_exchange.py](scripts/blender_exchange.py)：**通过 MCP 在 Blender 内**执行。
  `open_exchange(directory_path)` 导入到一个全新的专用实例并保存 `work.blend`。
  `export_exchange(directory_path)` 保存可编辑的源文件并导出求值后的几何体。
- [scripts/exchange.py](scripts/exchange.py)：两个脚本共同加载的文件约定；
  不要把它当作单独的操作调用。它校验资产路径、哈希、身份和包围盒。
- [scripts/setup_mcp.ps1](scripts/setup_mcp.ps1)：在 Windows PowerShell 中执行，**仅在
  设置用户要求的这个集成时使用**。要传入实际的 `-BlenderPath` 和 `-PythonPath`；
  它会在单独的环境里安装固定版本的官方 server，构建官方 add-on，
  安装并启用它，通过从 Blender 读回状态来验证两者，并写出
  `mcp-entry.json`。重新运行可以修复 add-on 那一步没有完成的安装。
  它不会覆盖 Box 的设置，在普通建模调用期间也不会下载任何东西。
- [scripts/setup_mcp.py](scripts/setup_mcp.py)：macOS 的设置入口，用 Python 3.11+ 运行，
  **仅在设置用户要求的这个集成时使用**。用 `--blender-path` 传入实际的
  `.app` 或可执行文件。它把同样固定版本的 server 和 add-on 安装到用户的 Application
  Support 目录，验证安装和启用，并写出供导入的 `mcp-entry.json`。
  它会拒绝无法识别或不完整的目录，并保持其中的文件原样。
- [assets/quality-plan.example.json](assets/quality-plan.example.json)：**在做建模修改之前**，复制并改写成
  交换目录里的 `quality-plan.json`，填入这个对象的实际特征、
  参考图、拓扑预期和性能预算。它是模板，不是通用的道具。
- [scripts/capture_review.py](scripts/capture_review.py)：导出之后，用一个**新的后台 Blender
  进程**执行，按计划里的视角渲染保存好的模型并写出
  `quality-captures.json`。它不会改动建模文件；这些是白模几何视图。
- [scripts/quality_review.py](scripts/quality_review.py)：查看截图并写好 `quality-review.json` 之后，
  用 Python 和交换目录的绝对路径执行。它检查
  几何体、逐特征的结论和证据是否过期。回传 UE 时会自动运行同样的检查。
  脚本通过只说明记录的证据成立；它不会独立判断相似度或自相交。

UE 调用示例，替换成实际找到的路径和用户想要的资产名：

```python
import runpy
bridge = runpy.run_path(ue_script_path)
output_data = bridge['send_asset'](source_package_path, new_return_package_path)
```

Blender 调用示例，使用上面返回的准确目录：

```python
import runpy
bridge = runpy.run_path(blender_script_path)
result = bridge['open_exchange'](exchange_directory)
```

## 工作流程

1. 找到要求的静态网格，确认已绑定的项目，并检查材质、源 LOD 数量、尺寸和
   碰撞。只有当预期的源资产有未保存改动时，才保存它。
   第一版只支持**一个源 LOD，且材质名各不相同、均已指派**。
   导出前就报告不支持的资产；绝不要为了通过而移除它们的 LOD 或材质槽。
2. 选一个未被占用的 `/Game/...` 回传路径，通常是源名称加上 `_DCC` 后缀。
   告诉用户第一次回传是一份新副本，之后的更新会复用这份副本。
   原资产仍然保留。不要悄悄把关卡里已有的实例替换成这份副本。
3. 运行 `send_asset`。默认的源文件放在 `.uproject` 旁边的
   `SourceArt/UnrealBox/<exchange-id>/` 下。目录里有 `manifest.json` 和 `source.fbx`；
   它们是创作数据，不是缓存。要和项目放在一起，或放在选定的 source-art 位置。
4. 在一个**全新的独立 Blender 实例**里运行 `open_exchange`。它会拒绝替换
   已在使用的文档。后续会话中，重新打开记录下来的 `work.blend`；不要再次导入
   `source.fbx`，也不要清掉用户已打开的场景。这是可编辑的建模源文件。
5. 写出针对这个对象的质量计划，然后通过 Blender MCP 编辑带标记的对象。
   分阶段并逐阶段审查：比例/轮廓 → 结构/连接 → 局部细节 →
   表面表现与交付。先修最早出错的阶段，再加更多细节。
   按需使用 Blender 修改器、网格工具和 UV 工具。
   通过官方 MCP 的文档工具查询可用的 Python API。
   保持对象的身份、原点和带编号的 `UBX_SLOT_...` 材质槽。
   操作只作用于这个对象。把构造决策和中间审查记录存在 `.blend` 旁边的磁盘上，
   这样恢复任务时不必依赖对话记忆。
6. 运行 `export_exchange`。它把修改器求值进 `edited.fbx`，同时在 `work.blend` 里
   保留修改器堆栈。截取前/右/后/左和一个斜视角，加上计划中的
   参考视角和细节特写。在给每个特征记录结论之前，先看实际的图像。运行质量检查。缺少关键特征或证据过期，
   都会阻止回传；
   三角面数和良好的整体评分都不能抵消视觉要求的不通过。
7. 在最初绑定的 UE 项目里运行 `return_asset`。它导入到一个暂存资产，
   检查数量、包围盒和材质身份，然后更新已映射的副本并读回。
   默认保持包围盒不变（容差 1 mm）；只有用户明确要求改尺寸时才用
   `preserve_bounds=False`，并在之后核对要求的最终尺寸。
8. 展示 UE 里的回传资产，并报告前后的数量和尺寸。在 UE 里检查材质
   指派、着色、UV/lightmap 表现和碰撞。沿用原来的 UE 材质；
   Blender 的 shader 图**不会**被转换。碰撞沿用源资产的，
   可能已不适合改动后的几何体：任务需要时，重建并测试。
9. 再次编辑时，回到 `work.blend`，重新导出，再回传到同一个已映射的资产。
   **该回传资产**在关卡里已有的实例必须保持它们的变换和引用。
   重新打开 UE 并重新读取才能证明已持久化；同一会话里单靠 `load_asset` 不行。

## 验证、成本顺序、影响范围、指标

- **在它运行的地方验证。** 回传读回和白模截图证明的是几何体；持久化需要
  重新打开 UE（第 9 步）。改过的碰撞是否还能让玩家通过一扇门，
  是 PIE 层面的问题，工具回答不了——让用户走一遍，在此之前要说明未验证。
- **先做成本最低的修改。** 简单的修复（减面、补洞、碰撞、UV 投影）留在 UE 里，
  用 `ue-geometry-editing`；Blender 用来改造形体。在 Blender 内部，先修最早出错的阶段。
- **影响范围。** 原资产绝不会被写入。之后的回传会就地更新已映射的副本，
  所以所有已经使用它的关卡和资产也会随之改变：这类回传之前，对副本运行
  `ue_content_dependencies`，`direction: "referencers"`，并告诉用户哪些东西会变。
- **正确的指标。** 1 mm 的包围盒检查是传输保护，不是质量评分。对
  Nanite 网格，三角面数不是运行时成本；报告它，但不要为它去优化。

## 失败处理

- 源/目标指纹变化、项目错误、manifest 格式错误、材质不匹配、
  几何体为空、包围盒异常，都会终止回传。绝不要改写 manifest 来绕过失败。
- 绝不要删除质量计划、丢掉未通过的特征、虚报分数或复用旧截图来
  过关。没有质量计划的已有交换仍然支持传输；它们
  不能证明建模质量被审查过。声称视觉验收之前，先补计划并重新导出。
- 回传超时意味着完成与否未知。检查目标和交换的修订版本；
  不要盲目重复写入。已成功记录的相同导出是空操作。
- 校验失败时，检查报告里指出的暂存资产。绝不要删除任意暂存文件夹
  或源文件。如果后续修订在写入时失败，脚本会恢复之前的几何体。
- 首次回传的副本在写入失败后可能保留下来供检查。如实报告；
  不要把它说成已成功交付的模型。
- 带 LOD 链、合并/拆分资产身份、新增材质槽、绑定骨骼、
  动画、毛发，或需要完整转换 UE/Blender 材质的源网格，需要单独的工作流。
