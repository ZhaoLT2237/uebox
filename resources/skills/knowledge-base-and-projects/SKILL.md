---
name: knowledge-base-and-projects
description: Read and add sources to the user's knowledge base, list and create Unreal projects from templates, tidy the project library into collections, import assets from the box's library into an Unreal project, and check or manage the box itself (its assistant's past conversations, stuck imports, skills, third-party MCP servers, backups). Use when the user wants researched material saved to a knowledge base, wants to recall material from the bound knowledge base, wants their projects grouped, sorted or pinned on the home screen, or wants assets moved from their library into an Unreal project, or asks about the box itself ("盒子里刚才那个对话", "导入卡住了", "关掉这个技能"). Do not use for a standalone note: notes are an internal knowledge-base source type and have no separate user-facing entrance.
---

# 知识库与项目

已在真实的盒子上验证。这里只有两件事需要 Unreal 在运行：导入外部文件
（FBX/PNG/OBJ）和在关卡里放置 Actor。其余所有操作，包括 `.uasset` 导入，
工程关闭时也能用。

## 知识库

文本来源是知识库内部的实现细节。保存调研内容应该放进知识库，不是放进笔记——
`create_note` 写的是资产或文件夹的"详细备注"，那是另一回事，入口也不同（资产库的详情面板）。

笔记是另一半，和知识库是分开的：

- `search_notes` —— 搜索或列出用户的笔记。
- `get_note` —— 完整读取一条。

用户提到自己写下的东西（"我之前记过"）时，用这两个，而不是用于他们收集的调研内容。
去知识库里搜会搜不到，读起来就像"你从没写过这个"，这比去对的地方找要糟。

存在已绑定对话的知识库时，知识库工具使用当前绑定的那个：

- `search_notebook_sources` 搜索其已有的来源。
- `add_notebook_source` 添加网页或文本来源。没有绑定知识库时，它会
  新建一个，让结果仍然有一个用户看得到的归宿。

在盒子之外（通过 MCP 连接的客户端）没有绑定的知识库。此时
`search_notebook_sources` 会搜索所有知识库，除非用 `notebook` 传入标题；
`add_notebook_source` 保存到标题与 `notebookTitle` 匹配的知识库，
没有匹配时才新建——用户说过资料放哪里，就一定要传它。

在盒子内部，如果用户指定了一个已有的知识库，但对话没有绑定它，
告诉他们先输入 `/wiki` 并选择该目标再保存。不要新建同名的重复项。
绝不要退而求其次改存成笔记、本地文件或聊天记录。

对网页来源，把 URL 交给 `add_notebook_source`，让工具自己抓取页面。对你写的
报告，给它清晰的标题和 Markdown 内容。工具成功之后才能说资料已保存，
并说出工具返回的知识库名称，让用户确切知道去哪里核对。

## 项目

按破坏力大小分成三类：

**`project_list`**（从不询问）—— `list_templates`、`list_projects`。

**`project_organize`**（整理项目库，不动任何工程文件）—— `group_projects`、
`ungroup_projects`、`pin_projects`、`update_collection`、`delete_collection`。

**`project_manage`**（每次都询问）—— `create_project`、`open_project`、`import_assets`、
`import_assets_to_scene`、`setup_level_sequence`。

如果调用了归错工具的 action，错误信息会指出有该 action 的工具。

### 整理项目库

"按虚幻版本帮我把项目分个组"用 `project_organize`，每组一次调用：

```
project_list(action: "list_projects")   → engineVersion, collection, pinned, plus collections
project_organize(action: "group_projects", collection: "UE 5.5", projects: [...])
```

先读 `list_projects`。它会报告每个项目已在哪个集合里，以及有哪些集合（空的也算），
这样不会重新整理已经分好组的项目，
也不会新建一个与现有名称重复的集合。

`group_projects` 在集合还不存在时会创建它，并在同一次调用里填入项目。
刻意没有"创建空集合"的 action：首页只渲染含有项目的集合，
所以空集合用户根本看不到。

**一个项目只属于一个集合。** 把它加进 B 就会把它从 A 里移出——回复里的
`left_collection` 说明它离开了哪个，这一点要告诉用户。

`delete_collection` 只解散分组。所有项目仍留在库里；回复会说明
有多少个回到了未分组状态。删除项目不是这个工具能做的。

集合的颜色、图标和描述是数据库里的列，没有任何界面渲染它们，
所以没有开放。用户要求带颜色的集合时，如实说做不到，
不要去写一个他们永远看不到的字段。

### 从资产库导入到工程

这是大家真正想要的："把我素材库里那两把椅子导进工程"。

```
search_assets(query: "chair")        → assetKeys
project_manage(action: "import_assets", assetKeys: [...])
```

`assetKeys` 只来自 `search_assets` 的结果，别处都不行——资产名无效，
也不能猜。

**不要先打开工程。** `.uasset` 导入是把文件复制进 `<project>/Content/` 并
解析它们的依赖；引擎不参与，所以工程不必在运行。
用 `projectKey`（来自 `list_projects`）或 `projectPath` 指定目标；两者都不给时，
导入到当前打开的那个工程。为了导入而打开工程，会让用户白等一次完整的编辑器启动，
对结果没有任何改变。

```
project_manage(action: "import_assets", projectKey: "<from list_projects>", folder: "SoStylized")
```

有两个例外仍然需要编辑器在运行。外部文件（FBX、PNG、OBJ——凡不是
`.uasset`/`.umap` 的）走引擎的导入 API。如果一批里两种都有而工程是关闭的，
`.uasset` 资产仍会导入，每个外部文件会在 `details` 里单独列出
——告诉用户哪些在等工程打开，不要把这一批汇报成完全成功。

**整个文件夹一次调用导入——不要逐个枚举。**

```
project_manage(action: "import_assets", folder: "SoStylized")
```

`folder` 接受文件夹名、完整路径（`/ALL/SoStylized`）或 folderKey，
默认包含子文件夹，除非传 `includeSubfolders: false`。通过
`search_assets` 翻页收集 776 个资产的 key 是白费功夫：文件夹本身就是选择范围。

每次调用最多导入 200 个资产。回复里的 `folder_selection` 说明文件夹里有多少个，
`hasMore` 为 true 时给出 `nextFolderOffset`——用
`folderOffset: <那个值>` 再调用一次，处理下一批。开始之前先告诉用户一共要跑几批；
导入几百个资产不是瞬间的事。

资产落在资产库里记录的路径（它的 `softPath`），不是你选的地方。
之后用 `ue_content_search` 确认，不要只信成功消息；
另外要注意，`.uasset` 带着自己的内部对象名，所以用不同
文件名导入的文件，在引擎里仍显示原来的名字。这是正常的，不是导入失败。

`import_assets_to_scene` 是第二个例外：它把 Actor 放进**当前打开的关卡**，
所以该工程必须在运行。动手前要明确说出来——用户打开的关卡
可能不希望被修改。

## 盒子本身

`box_status` 一次调用读取盒子的状态：运行中的 Unreal 编辑器、导入任务（包括卡住的、
等待决定的）、第三方 MCP 服务器及其是否连通、技能及各自是否
启用、知识库、备份。只需要其中一部分时传 `sections`。

`box_sessions` 读取盒子助手自己的对话——先 `list`，再 `read` 其中一个。用户提到
在盒子里做过的工作（"盒子里刚才让它做的那个"），或你要接着它停下的地方继续时用它。
它显示说过什么、跑过哪些工具，不显示磁盘上的结果：
告诉用户改了什么之前，先重新读引擎或资产库。

`box_manage` 修改盒子：`enable_skill` / `disable_skill`、`reconnect_mcp`、`remove_mcp_server`、
`resume_import` / `abandon_import`、`reimport_asset` / `reimport_folder`、`backup_database`。
目标取自 `box_status`，不要猜。`abandon_import` 会清空服务器的暂存区，
导入之后就无法恢复；动手前要说明。恢复或删除备份、修改
盒子的设置都做不了——告诉用户在盒子里哪里操作。

## 把用户指向某个界面

没有导航工具。如果下一步属于盒子的另一个部分——资产库、知识库、AI 创作——
用文字说明并写出界面名称。用户自己去点；你没有办法把他们带过去。
