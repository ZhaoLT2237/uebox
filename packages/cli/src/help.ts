/**
 * 帮助文本，中英两份。
 *
 * 命令名、选项名、字段名和错误码**固定为英文**（§4）—— 它们是接口，翻译过去
 * 就成了两套接口。只有解释性的话有两个版本。
 *
 * `--help` / `--version` 不读凭据、不连服务：用户想知道怎么用的时候，
 * 不该被「先去配置一下」挡住。
 *
 * ## 写这份文本的四条约束（`helpText` 上的测试逐条钉住）
 *
 * 1. **不许出现 Markdown。** 终端不渲染 `**`，用户看见的就是两个星号。
 *    要强调就靠措辞和位置，不靠标记。
 * 2. **每行不超过 80 列（CJK 按 2 列算）。** 超了会在 80 列终端上回绕，
 *    把对齐好的两栏排版拧成一团 —— 那比不对齐更难读。
 * 3. **陈述行为，不论证行为。** 「为什么这么设计」属于源码注释；
 *    帮助里只说它会怎么做。
 * 4. **例子必须是能照抄的。** 尤其 `--args`：PowerShell 5.1 和 cmd 会吃掉
 *    裸 JSON 里的引号（实测：`'{"k":"v"}'` 到进程里变成 `{k:v}`），
 *    所以这里给的是两个 shell 各自验证过的转义形式。
 *
 * ## 只有一层
 *
 * 以前分 `--help` 和 `--help --all` 两层，因为包装命令各带一串专属选项，
 * 全摆出来一百多行。包装命令删掉之后选项只剩十来个，一屏放得下，
 * 分层反而让人多猜一次「是不是还有没看到的」。
 */

export type Lang = 'zh-CN' | 'en-US'

const ZH = `虚幻盒子 CLI —— 从终端调用虚幻引擎能力

用法：
  uebox <命令> [选项]

  虚幻盒子开着就能直接用；连不上就跑 uebox doctor。

命令：
  ask "<要做的事>"          把一件事交给盒子的 Agent 做完，拿回结论
  doctor                    逐层体检：连接、接口契约、工具范围、工程注册
  acp                       给虚幻编辑器的 Agent 面板当 Agent（ACP，stdio）
  projects list             列出在线工程和引擎版本
  projects wait             等目标工程连上，超时返回 7
  tools list                默认列只读工具，--all 显示全部和限制原因
  tools coverage            按领域统计只读、写、禁用和结构化回执
  blueprint impact [包路径] 实例对照  --properties A,B --limit 25 --offset 0
  tools show <name>         某个工具的完整描述和参数定义
  tools call <name>         调用一个工具
  tools batch               顺序执行 1–64 步，失败即停，不回滚
  viewport screenshot       把视口画面存成 PNG 文件
  skills add <技能>         从官网共享库安装技能，盒子里确认后才装
  team list / team status [id]  列出外部团队 / 看某个团队的交付闸
  team use <id>             把当前目录绑到这个外部团队
  team gate / team round    收尾检查 / 新一轮清零；Claude Code hook 里加 --hook

示例：
  uebox blueprint impact /Game/BP_Door --properties OpenAngle
  uebox tools list --all --namespace ue.actor
  uebox tools call search_assets --args-file args.json
  uebox tools call ue_set_transform --args-file move.json --allow-write
  uebox tools batch --args-file plan.json --dry-run
  plan.json 示例  {"steps":[{"name":"ue_get_selection"}]}
  uebox viewport screenshot --output shot.png --overwrite

  --args 里直接写 JSON 要按所在 shell 转义，裸 JSON 两边都会被吃掉引号：
    PowerShell   --args '{\\"name\\":\\"Floor\\"}'
    cmd          --args "{""name"":""Floor""}"
  嫌绕就用 --args-file <文件>，或 --args-file - 从标准输入读。

选项（写在命令前面或后面都行）：
  --json                    stdout 只输出一个 JSON 对象；诊断走 stderr
  --project <path>          目标工程，.uproject 文件或其所在目录都行
  --allow-write             允许这条命令改动工程
  --model <id>              ask 用哪个模型，盒子里配了多个模型时才能选
  --prompt-file <path>      ask 从文件读任务，写 - 从标准输入读
  --namespace <a,b>         筛选 tools list，或缩小 ask 的工具范围
  --dry-run                 预检 tools call、tools batch 或 ask，不执行
  --search <text>           tools list 按名字、命名空间或描述筛选
  --args <JSON>             工具参数或批处理计划
  --args-file <path>        从文件读参数；写 - 表示从标准输入读
  --name <tool>             工具名，位置参数不好传时用
  --output <path>           截图存到哪，只接受 .png，相对路径按当前目录算
  --world auto|editor       截图拍哪个世界，默认 auto：PIE 在跑就拍游戏
  --overwrite               截图允许覆盖已存在的文件
  --hook                    team gate/round、team guard 按 hook 约定读写
  --config <path>           盒子的配置文件，装在别处时用；或设 UEBOX_HOST_CONFIG
  --timeout <seconds>       整条命令的期限，默认 120
  --lang zh-CN|en-US        帮助与提示用哪种语言
  -h, --help 查看帮助       -v, --version 查看版本号

ask：
  默认用盒子里配置的模型，费用记在实际用的模型上。子任务只碰引擎、
  素材库和工程库；shell、本地文件、浏览器、第三方 MCP 一律不给。
  不加 --allow-write 时它只能查，不能改。进度打在 stderr 上；
  --timeout 对它算的是多久没有任何进度，不是总时长。

写操作：
  写工具需 --allow-write。逐次审批工具禁用，task 只能通过 ask 调用。
  超时不要直接重发：请求可能已经生效，先用只读工具查清楚再决定。
  撤销用 tools call ue_undo --allow-write，args 一定带 {"steps":1}，
  不带 steps 会把整条栈全撤；编辑器里按 Ctrl+Z 碰不到这一步。

目标工程按这个顺序定：--project，从当前目录往上最近的 .uproject，
恰好只有一个工程在线时用它。前两步定出的工程没连着就直接失败。

截图的明暗只在场景锁了手动曝光时可信，看 data.exposure；自动曝光时先锁再判断。

退出码：
  0     成功
  2     参数或输出位置要改
  3     配置或认证
  4     盒子不可达，或版本不支持
  5     定不下唯一的目标工程
  6     工具超出范围，或是写工具但没加 --allow-write
  7     超时。请求可能已经到引擎，结果不明，先核实再重发
  8     引擎操作失败，或文件没交付
  130   用户中断。不代表引擎已经撤销操作

  不会返回 1。真收到 1 说明进程在 CLI 接手之前就崩了。
引擎类命令要求 UE 编辑器已打开并完成插件握手，列工具不要求。`

const EN = `Unreal Box CLI — drive Unreal Engine from your terminal

Usage:
  uebox <command> [options]
  Works while Unreal Box is running; run uebox doctor when it can't connect.

Commands:
  ask "<task>"              Hand a task to the box's own agent, get the result
  doctor                    Layered check: connection, contract, scope, projects
  acp                       Serve the Unreal Editor agent panel (ACP over stdio)
  projects list             List online UE projects with engine versions
  projects wait             Wait for the target connection, exit 7 on timeout
  tools list                Read tools by default, --all includes restrictions
  tools coverage            Read, write, blocked and structured counts by domain
  blueprint impact [path]   Compare  --properties A,B --limit 25 --offset 0
  tools show <name>         Full description and input schema for one tool
  tools call <name>         Call one tool
  tools batch               Run 1–64 steps in order, stop on error, no rollback
  viewport screenshot       Save the viewport image to a PNG file
  skills add <skill>        Install a shared skill; confirm it in UE Box first
  team list / team status [id] / team use <id>  List, inspect, bind cwd
  team gate / team round    Finish check / new round; add --hook in hooks

Examples:
  uebox blueprint impact /Game/BP_Door --properties OpenAngle
  uebox tools list --all --namespace ue.actor
  uebox tools call search_assets --args-file args.json
  uebox tools call ue_set_transform --args-file move.json --allow-write
  uebox tools batch --args-file plan.json --dry-run
  Sample plan.json  {"steps":[{"name":"ue_get_selection"}]}
  uebox viewport screenshot --output shot.png --overwrite

  Inline JSON in --args must be escaped for your shell; both eat bare quotes:
    PowerShell   --args '{\\"name\\":\\"Floor\\"}'
    cmd          --args "{""name"":""Floor""}"
  Or skip it: --args-file <file>, or --args-file - to read stdin.

Options (before or after the command):
  --json                    Emit one JSON object on stdout; diagnostics stderr
  --project <path>          Target project; .uproject or its directory
  --allow-write             Let this command change the project
  --model <id>              ask: which of the box's models to run on
  --prompt-file <path>      Read an ask prompt from a file or - for stdin
  --namespace <a,b>         Filter tools list or narrow the scope of ask
  --dry-run                 Preview tools call, tools batch or ask
  --search <text>           Filter by tool name, namespace or description
  --args <JSON>             Tool arguments or batch plan
  --args-file <path>        Read arguments from a file; - means stdin
  --name <tool>             Tool name, when a positional is awkward to pass
  --output <path>           Screenshot file, .png only, relative to cwd
  --world auto|editor       Which world to capture; auto captures PIE if running
  --overwrite               Let the screenshot replace an existing file
  --hook                    team gate/round, team guard: Claude Code hook format
  --config <path>           Box config file, also via UEBOX_HOST_CONFIG
  --timeout <seconds>       Deadline for the whole command, default 120
  --lang zh-CN|en-US        Language for help and CLI-generated messages
  -h, --help  Show help     -v, --version  Show the version

ask:
  Default model unless --model picks another. The subtask only touches the
  engine and the asset and project libraries; no shell, local files, browser
  or third-party MCP. Without --allow-write it can look, not change. Progress
  goes to stderr; --timeout means time without progress, not total time.

Writes:
  Writes need --allow-write. No per-call approvals. Use ask for task.
  Never blind-retry after a timeout: it may have taken effect; check first.
  Undo with tools call ue_undo --allow-write and args {"steps":1};
  without steps it undoes the whole stack. Editor Ctrl+Z won't reach it.

The target project is: --project, else the nearest .uproject above the current
directory, else the one online project if there is exactly one. A project from
the first two that is not connected fails the command.

Screenshot brightness is reliable only with manual exposure; see data.exposure.

Exit codes:
  0     ok
  2     fix the arguments or the output location
  3     config or auth
  4     box unreachable, or incompatible version
  5     no single target project
  6     tool out of scope, or --allow-write missing
  7     timeout. The request may have reached the engine; verify before retry
  8     engine operation failed, or the file was not delivered
  130   interrupted. Does not mean the engine rolled anything back

  1 is never returned. Seeing 1 means the process died before the CLI ran.
Engine commands need a connected editor. Listing tools does not.`

export function helpText(lang: Lang): string {
  return lang === 'en-US' ? EN : ZH
}
