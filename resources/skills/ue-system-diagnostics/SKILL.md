---
name: ue-system-diagnostics
description: Run console commands and Python inside the editor, read performance numbers, check crash reports, inspect the local ZenServer cache, and enable or disable plugins. Use when the task needs something the dedicated tools cannot express, or when the user asks about performance, crashes, shader recompiles, cache disk usage or plugins. Do not use for ordinary asset, actor or Blueprint work — those have their own tools.
---

# 系统、Python 与诊断

已在 UE 5.5.4 + UnrealAgentLink 上验证。这是整套工具里权限最高的一组：
共六个工具，其中三个：`ue_run_console_command`、`ue_run_python_script` 和
`ue_manage_plugin`，被标记为不可逆，会向用户请求批准。

## Python 是兜底手段，而且现在会返回输出

`ue_run_python_script` 在编辑器内运行，可以使用完整的 `unreal` 模块。专用工具做不到的事，
它都能做，读和写都可以。

它会返回脚本打印的内容：

```python
import unreal
ar = unreal.AssetRegistryHelpers.get_asset_registry()
print("count:", len(ar.get_assets_by_path('/Game', recursive=True)))
```
→ `stdout: count: 42`

想读回的内容都用 `print()` 输出。需要结构化数据并据此继续操作时，给 `output_data` 赋值：

```python
output_data = {"total": 42, "sample": ["/Game/A", "/Game/B"]}
```

报错会带回真实的 Python 错误信息（`name 'foo' is not defined`），要读懂并修改脚本，
不要原样重跑。输出只保留最后 8000 个字符，所以要在脚本内部汇总，不要每个资产打印一行。

每次都会请求批准，因为 Python 脚本什么都能做。调用前先说明脚本要做什么：
「统计超过 10 万三角面的静态网格」可以审核，
「运行一个诊断脚本」不行。

批量修改的脚本要跑两遍：先跑一遍只读的，打印将要改什么、改多少个，再跑真正的那一遍；
之后把改过的值读回来核对。不要用 Python 删除、重命名或移动资产：`ue_content_delete` 和 `ue_content_move` 会先检查
谁引用了它们，脚本会跳过这一步。

### 「什么都能做」说的是能力，不是许可

批准是最后一道关，不是第一道。有专用工具就用专用工具。不要用
Python 悄悄做别的 skill 默认不建议的事，例如 `ue-sequencer`
默认不动用户已有的 sequence，除非用户同意具体的改动。

Skill 描述的是默认做法，不是对用户的否决权。用户明确要求 skill 不建议的做法时，
先说明一次具体风险，拿到明确的同意，再写脚本。
仅有批准弹窗不算这个同意：调用前要先说明脚本会改什么。

## 控制台命令会返回输出

`ue_run_console_command` 现在会报告命令打印的内容：

```
r.ScreenPercentage  →  r.ScreenPercentage = "100"   LastSetBy: Scalability
```

只切换屏幕叠加显示的命令（`stat unit`、`stat fps`）没有文本输出，结果里会说明，
这是正常现象，不是失败。有些命令只写入输出日志：
即 `Saved/Logs/<Project>.log` 文件，用 `grep_local_files` 搜索。它**不是**
Message Log：`ue_message_log` 读取的是编辑器的 Message Log 窗口（Blueprint 编译错误、
Map Check、PIE 运行时错误），控制台输出不会出现在那里。

PIE 运行期间，命令作用于**游戏世界**；否则作用于编辑器世界。
Cvar（`r.*`、`ShowFlag.*`）是全局的，所以这只影响读取或操作某个世界的命令：
`dumpticks`、对象查询。PIE 会复制关卡，所以两边是不同的 Actor。
要检查游戏运行状态，在 PIE 运行时执行命令；要检查关卡资产，在 PIE 结束后执行。旧版插件
始终使用编辑器世界：如果结果看起来像没运行时的关卡，原因就在这里。

设置过的 cvar 会在整个编辑器会话中保持（包括 PIE），直到你改回去。要
确认改动生效，不带值按名称查询该 cvar。结束前调用
`ue_run_console_command({ restore_all: true })`：它会还原这个工具设置过的数值型 `r.*`、`ShowFlag.*`、
`sg.*`（以及少数类似的）值；其他你设置的，要自己改回去。
试验时优先用 cvar，而不是 `ue_set_config`：cvar 重启后就没了，
配置写入则会进入项目。

## 性能数据要说明测量条件

`ue_get_performance_stats` 采样的是编辑器**此刻的状态**。后台的编辑器窗口会大幅降低自身运行频率，
实测：4.8 FPS，渲染线程和 GPU 都是零，这不是性能问题，
而是编辑器根本没在绘制。

工具会标记这种情况。出现标记时，不要报告帧率问题：请用户把
编辑器切到前台并进入 PIE，然后重新采样。即使采样正常，它测的也是编辑器，不是
打包后的版本：报告数字时要说明这一点。

## 崩溃：看数量，不要看有没有报告

没有崩溃报告时，`ue_get_crash_logs` 会退而返回当前运行日志的末尾部分。
读 `crash_report_count`：

- `0`：没有崩溃。附带的日志行只是上下文。不要告诉用户他们的
  项目崩溃了。
- `> 0`：`Saved/Crashes` 里有真实的崩溃。Ensure、卡顿和被杀掉的进程在编辑器保持运行时也会写入
  同一个文件夹；工具把这些列在 `non_fatal` 下，
  不计入数量。相关时可以提一下，不要当作崩溃来分析。

`crash_type` 是引擎自己的分类标签。`GPUCrash` 会附带 `note`：调用栈只显示
CPU 在哪里提交了工作，所以不要据此解释崩溃原因，按 note 说的做。

### 阅读崩溃报告

1. **看第一行判断类型。** `EXCEPTION_ACCESS_VIOLATION reading address 0x0000000000000000`
   或类似 `0x0000000000000010` 的小地址是空指针（小数字是成员偏移）。看起来是乱码的地址指向已释放的内存，
   常见原因是 `UObject*` 成员没有加 `UPROPERTY()`，垃圾回收看不到它。`Assertion failed:` 是
   `check()` 失败；后面的表达式、文件和行号说明违反了什么。
   `EXCEPTION_STACK_OVERFLOW` 是失控的递归，找重复出现的栈帧。
2. **第一个属于项目自己代码的栈帧。** 沿调用栈往下，跳过引擎栈帧，找到
   第一个在项目模块（`cpp_list_modules` 会列出）或项目 `Source/` 下的栈帧。
   修复通常就落在这里；用 `read_local_file` 读那个文件和行。
3. **没有符号就不要猜。** `frames.unresolved` 等于 `frames.total`（每个栈帧都是
   `UnknownFunction`）表示缺少调试符号。不要根据 DLL 名称推断原因。本地编译的项目模块
   有符号；启动器安装的引擎，引擎栈帧的符号需要用户给引擎添加「Editor symbols for
   debugging」选项。
4. **原因往往在崩溃之前**：几秒前加载失败的资产、
   关于缺失引用的警告。每份报告的 `logSnippet` 是崩溃文件夹里日志副本
   （`log_file`）的末尾，也就是崩溃的那次会话；末尾不够时，到那个文件里往前读。
   编辑器重启之后，`Saved/Logs/<Project>.log` 是新的会话，里面没有崩溃的信息。

### 修复

复现 → 缩小范围 → 修复 → 再复现。

- **先复现。** 找到触发它的步骤：`ue_playtest`（带 `events`、`stop_on_error`）、
  `ue_autoplay`，或者用户自己的步骤。如果无法让它出现，任何修复都没有验证过，
  要如实说明。
- **缩小范围。** 在怀疑的路径上一次放多个日志点，只跑一次，
  不要每次只放一个。
- **修复根因。** 不知道指针为什么为空就在崩溃处加空指针检查，只是
  把 bug 挪到了更隐蔽的地方。
- **用同样的步骤再跑一遍。** 之前的错误行必须消失。这才是证明，编译通过不算。

## 本地缓存：问 ZenServer，不要翻文件系统

`ue_zen_server` 通过 ZenServer（引擎的派生数据缓存服务，默认
`127.0.0.1:8558`）自带的 HTTP 接口读取本地数据：命中率、缓存和 CAS 的磁盘占用，以及它为哪些
项目保存了数据。只读，不会清理任何东西。

用户说编辑器老在编译着色器、加载很慢或系统盘越来越满时，用它。
报告数字时要说明三点：

- 命中和未命中是从 **ZenServer 上次启动**起计的，不是历史总数。结果里出现
  `sample_too_small` 时，不要根据命中率下结论。
- 引擎升级、清空缓存或第一次打开项目之后命中率低是正常的，不是故障。
- `project_file_missing: true` 表示 `.uproject` 已经不存在；那份数据多半没人用了。
  把它当作事实告诉用户，而不是你要去做的清理：清缓存意味着下次要重新编译着色器，
  这由用户决定。

ZenServer 随编辑器启动和停止。如果工具连不上，说明编辑器已关闭、
项目的本地缓存没有使用 Zen，或者端口改过了。不要转去扫描磁盘上的
`Zen/Data`：CAS 文件夹里小文件极多，遍历一遍要几分钟。

## 插件

`ue_manage_plugin` 按名称查询、启用和停用插件。它会报告 `requires_restart`：为 true 时，
改动要等用户重启编辑器才生效，你必须告诉他们。启用用户没要求的插件不算修复，
要先提出建议。

停用之前，先查谁依赖它：用 `grep_local_files` 在项目的
`*.Build.cs`、`*.uplugin` 和 `.uproject` 里搜它的名称。基于它的类构建的资产也会无法加载，
而且没有工具能列出这些资产：动手前要把这个风险告诉用户。重启后，
用 `ue_get_project_info` 确认状态。

启用和停用会改写项目的 `.uproject`，工具会在报告成功前把文件读回来核对。
所以这里的 `success: false` 表示插件确实还是原来的状态，
调用失败时绝不要让用户重启。曾经出过这种事：工具说
"Plugin enabled. Restart required."，但条目根本没写进去，用户白白重启了两次。
