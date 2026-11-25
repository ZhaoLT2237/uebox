---
name: local-files
description: Work with files and programs on the user's own computer — list a directory, find files by glob, search contents, read text or images, write and edit files, run shell commands where a shell exists, and connect a third-party MCP server the user has installed. Use when the user names a path outside the Unreal project, wants source or config files changed, asks to import files from disk, or says they installed an MCP server and wants it connected. Do not use for assets already inside the Unreal project.
---

# 用户电脑上的文件

七个工具，都不需要连接 Unreal。它们存在的原因是：盒子里其他所有工具处理的都是*已经*在工程里的资产——
没有任何东西能查看用户真正存放源文件的那块磁盘。

读：`list_local_dir`、`find_local_files`、`grep_local_files`、`read_local_file`。
写：`write_local_file`、`edit_local_file`。运行：`run_shell_command`（仅在存在 shell 的机器上）。

## `list_local_dir` —— 对文件夹动手之前，先看里面有什么

```
list_local_dir(path: "D:/素材/建筑")
list_local_dir(path: "D:/素材/建筑", pattern: ".fbx")
```

目录排在前面并标记为 `[目录]`；文件显示大小。

用户说"把这个文件夹里的模型导进来"时，先列出它的内容。不要从
文件夹名称推断内容，也不要猜文件路径交给 `ue_content_import`——那个工具要的是
具体路径，猜出来的路径只会失败。

上限 200 条。超过时表头会说明——要告诉用户，不要
悄悄只处理前 200 个。先用 `pattern` 缩小范围，再考虑做汇总。

## `read_local_file` —— 文本和图片

```
read_local_file(path: "I:/Proj/Saved/Logs/Proj.log")
read_local_file(path: "I:/Proj/Config/DefaultEngine.ini", offset: 40, limit: 30)
read_local_file(path: "C:/Users/me/Desktop/reference.png")
```

**图片会以你真正能看到的图像形式返回。** 用户说"参考这张图"并给出
路径时，先读它并描述你看到的内容，再提方案——不要让他们描述
自己的参考图。

长文件会被截断，并附一条说明告诉你从哪个 offset 继续。读你需要的部分，
不要把 200 MB 的日志拉进对话里。

这个工具读的是磁盘上的文件。`.uasset` 文件是二进制——要查看工程资产，用
`ue_content_describe` 或 Material 和 Blueprint 工具，不要用这个。

## 禁区

凭据和浏览器数据所在位置会被拒绝：盒子自己的密钥存储、`.ssh`、`.aws`、
`.gnupg`、Chrome 和 Firefox 的配置目录。如果任务似乎需要这些地方的东西，请用户
自己去看再告诉你——不要换一种路径写法去绕过。

磁盘上其余的东西都可以读。用户说出路径就是授权；但文件在他们的
Unreal 工程之外时，打开前仍要说明是哪个文件。

## `find_local_files` —— 跨目录定位文件

```
find_local_files(path: "D:/素材", pattern: "**/*.fbx")
find_local_files(path: "I:/MyProject", pattern: "**/Default*.ini")
```

文件可能在任意深度时，用它，不要用 `list_local_dir` 一层层往下走。
pattern 是 glob，相对于 `path`；跨目录的 pattern 需要以 `**/` 开头。

有四个 Unreal 目录始终被跳过：`DerivedDataCache`、`Intermediate`、`Binaries`、
`Saved`——另外还有 `.git` 和 `node_modules`。它们存放引擎生成的产物（编译
中间文件、着色器缓存、日志），没人会去搜这些，而且体量远超真正的内容。
如果用户确实要从构建输出目录里拿东西，直接按路径读取。

## `grep_local_files` —— 在文件内部搜索

```
grep_local_files(path: "I:/MyProject", pattern: "Nanite", glob: "**/*.ini")
```

先用 `glob` 缩小范围，再扩大搜索。含 NUL 字节的文件（`.uasset`、`.fbx` 等
二进制）会被跳过——搜索工程资产要用 `ue_content_search`，不要用这个。

无效的正则会连同解析器的原始错误一起报告。读懂它并修正 pattern，
不要换种写法重复同一个错误。

两个工具都限制了结果数量，达到上限时会在表头说明。要转告用户："找到前
200 个"和"找到 200 个"是不同的答案。

## 写入与编辑

`write_local_file` 创建文件或**整体替换**一个文件。`edit_local_file` 替换精确的
片段，一次调用可以做多处互不重叠的修改。

文件已存在、只需要改其中一部分时，一律用 `edit_local_file`。
`write_local_file` 会丢弃你没有包含的所有内容——包括你从没读过的部分。

关于编辑：

- `oldText` 必须与文件**逐字符一致**，包括缩进和换行。
  只要有一处对不上，整个调用就失败，不会只应用一半。
- 每个 `oldText` 都是对**原始**文件匹配的，不是对同一次调用里你前面编辑之后的结果。
  不要写重叠或嵌套的编辑。
- 每个 `oldText` 只要长到足够唯一即可。用没改动的周边行去填充它，
  会浪费上下文，也更容易出现差一点点就不匹配的失败。
- 先读文件。凭对"通常长什么样"的印象去编辑，
  就会得到精确匹配失败，白白浪费一轮。

在默认审批设置下，两者都不会请求确认：每次写入都会做快照，
并逐行显示在本轮的改动里。只有把审批切到「请求批准」
（"ask"）的用户才会收到提示。用户要的就是这个文件时，直接写——不要先停下来问。
事后要明确说出改了哪个文件、改了什么。

## 运行命令

`run_shell_command` 运行 bash。**只有机器上确实有 shell 时才存在**（通常是 Git
for Windows）——如果没看到这个工具，说明这台机器没有 shell，
办法是改用文件工具，或请用户自己运行命令。

有专用工具适用时优先用它们：`list_local_dir`、`find_local_files`、
`grep_local_files`、`read_local_file`。它们更快、输出更整洁，
而且在每台机器上都能用。

专门针对 Unreal C++：

- 用 UnrealBuildTool 构建，不要直接调用编译器。
- **编辑器会占用模块 DLL。** 它运行时，重新构建会在链接步骤失败。
  不要在 shell 里自己拼这个流程：`cpp_compile` 会构建进正在运行的编辑器，
  `cpp_full_rebuild` 会关闭编辑器（有任何未保存内容就拒绝）、为正确的引擎和目标运行 UnrealBuildTool，
  然后重新打开工程。优先用它们（或 `ue_restart_editor`），
  不要杀编辑器。只有它卡死且用户同意丢掉未保存的工作时，才用
  `taskkill` 结束它。
- Live Coding 可能固定在一个已不再安装的 MSVC 工具集上，这时
  热重载会失败，只能用 `cpp_full_rebuild`。读错误信息，不要
  重试同样的构建。

## `inspect_uasset_file` —— 不打开引擎就读 .uasset

`read_local_file` 给你的是文本。`.uasset` / `.umap` 不是文本——直接读只会得到
二进制乱码。`inspect_uasset_file` 直接从磁盘解析包头，告诉你里面
实际是什么：类、引用的包、基本属性。

编辑器已关闭、工程打不开，或只需要回答
"这是个什么文件"而不想付出加载工程的代价时用它。编辑器*正在*运行、
需要实时状态时，引擎自己的工具知道得更多——这个只能看到写入磁盘的内容。

## `connect_mcp_server` —— 把用户安装的东西接入盒子

MCP 服务器是这台机器上的另一个程序（或其上的一个服务），对外提供它自己的工具。
`connect_mcp_server` 先和它握手，只有成功了才会把它写进盒子的
配置。有两种形式，按用户那个服务器的文档选择：

```
connect_mcp_server(id: "filesystem", command: "npx",
                   args: ["-y", "@modelcontextprotocol/server-filesystem", "D:/assets"])
connect_mcp_server(id: "something", url: "9876")
```

大多数服务器是第一种形式——本地进程，由命令启动。`url` 用于少数
以 HTTP 服务形式运行的服务器；只给端口就够了，它会先试 `/mcp`，再试根路径。

有三点要做对：

- **向用户要启动命令，不要自己编。** "我装了 xxx MCP"不足以让你去猜。
  服务器的 README 里有确切的那一行；编出来的命令会以 `ENOENT` 失败，
  用户会理解成"这个服务器坏了"。
- **端口有响应，不代表那是 MCP 端点。** 很多工具的端口属于它们自己的
  插件通道，不是说 MCP 的服务器。
- **它的工具在下一条消息里才会出现，不是本轮。** 工具列表每条
  消息只组装一次。告诉用户已连接，让他们发下一条消息；
  在同一轮调用 `mcp_<id>_*` 只会得到"no such tool"。

Blender 和 Unreal 官方自带的服务器不在这里处理——设置 → MCP 里一键安装，
脚本和环境变量都包含在内。把用户指向那个按钮即可。

## 刻意缺失的东西

没有专用的删除工具，你也绝不能主动删除、重命名或移动用户的文件。
用户明确要求时，通过 `run_shell_command` 来做，它会请求用户审批。
先点明具体路径，并对任何不明显属于用户可以丢弃的东西（整个文件夹、
他们所指文件夹之外的文件）再做确认。在 Unreal 工程的 `Content` 内部，
改用内容工具——在磁盘上移动 `.uasset` 文件会破坏引用。
