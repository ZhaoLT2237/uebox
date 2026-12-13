/**
 * 盒子写进上下文的各种块的标记。写入方和识别方（`main/agent-v3/core/contextComposition.ts`）
 * 都从这里取。
 *
 * 这些标记原来写死在十几个文件里，改一处措辞，上下文构成那边就认不出了 ——
 * 认不出的块会被算成用户的话，界面上「附带内容」悄悄变少，没人发现。
 * 收在一处，再加往返测试（`contextComposition.test.ts`）：每个写入方产出的块都要被认出来。
 *
 * 这里只放字面量，不放逻辑。改字面量就是改模型看到的内容，按改提示词对待。
 *
 * 设计稿：`docs/上下文构成-2026-12-13.md` 第 5.3 节。
 */

/** 有开有闭的块。`open` 是前缀：后面可能跟属性（`<runtime-status scope="…">`） */
export interface ClosedBlockMarker {
  open: string
  close: string
}

// ---------------------------------------------------------------------------
// 系统提示词里的段落
// ---------------------------------------------------------------------------

/** 技能目录 */
export const SKILLS_BLOCK: ClosedBlockMarker = {
  open: '<available_skills>',
  close: '</available_skills>'
}

/** 用户写的常驻说明 */
export const USER_INSTRUCTIONS_BLOCK: ClosedBlockMarker = {
  open: '<user_instructions>',
  close: '</user_instructions>'
}

/** 常驻说明前面那段引子的开头。引子只在有常驻说明时出现，算进常驻说明 */
export const USER_INSTRUCTIONS_INTRO =
  'The user wrote the following standing description of themselves and how they work'

/** 系统提示词末尾的环境块 */
export const ENVIRONMENT_BLOCK: ClosedBlockMarker = {
  open: '<environment>',
  close: '</environment>'
}

/** 工作室 / 项目经理模式下制作人的交付标准 */
export const TEAM_MODE_BLOCK: ClosedBlockMarker = {
  open: '<team_mode>',
  close: '</team_mode>'
}

/** MCP 那一段的开头：连着 server 时 */
export const MCP_SECTION_CONFIGURED = 'MCP servers configured by the user'

/** MCP 那一段的开头：一个都没连上时（整句） */
export const MCP_SECTION_NONE = 'No MCP servers are connected right now.'

// ---------------------------------------------------------------------------
// 用户消息里盒子替用户塞的块（主进程写）
// ---------------------------------------------------------------------------

/** 运行状态信封，`<runtime-status scope="rt-…">` */
export const RUNTIME_STATUS_BLOCK: ClosedBlockMarker = {
  open: '<runtime-status',
  close: '</runtime-status>'
}

/** hook 补的话，`<hook_context source="…">` */
export const HOOK_CONTEXT_BLOCK: ClosedBlockMarker = {
  open: '<hook_context',
  close: '</hook_context>'
}

/** 用户在任务板上辞的人 */
export const TEAM_DISMISSALS_BLOCK: ClosedBlockMarker = {
  open: '<team_dismissals>',
  close: '</team_dismissals>'
}

/** 项目经理模式的确认单现状 */
export const PM_CONTRACT_BLOCK: ClosedBlockMarker = {
  open: '<pm_contract>',
  close: '</pm_contract>'
}

/** 开局摆给制作人的任务板旧账 */
export const TEAM_BOARD_CARRYOVER_BLOCK: ClosedBlockMarker = {
  open: '<team_board_carryover>',
  close: '</team_board_carryover>'
}

/** 编辑器快照，`<editor-snapshot captured_at="…" …>` */
export const EDITOR_SNAPSHOT_BLOCK: ClosedBlockMarker = {
  open: '<editor-snapshot',
  close: '</editor-snapshot>'
}

/** 贴的图落盘后的路径 */
export const ATTACHMENTS_BLOCK: ClosedBlockMarker = {
  open: '<attachments>',
  close: '</attachments>'
}

/** 随消息带的音视频说明。一段，块内没有空行，到下一个空行为止 */
export const PROMPT_MEDIA_HEADER = '【用户附带的音视频】'

/** 多媒体引用的文本形态，`[[uebox-media {…}]]`。发请求时换成厂商认的多媒体块 */
export const MEDIA_REF_PREFIX = '[[uebox-media '
export const MEDIA_REF_SUFFIX = ']]'

// ---------------------------------------------------------------------------
// 用户消息里盒子替用户塞的块（渲染层和知识库服务写，拼成一整段发给主进程）
// ---------------------------------------------------------------------------

/**
 * 附件正文。后面跟的是文件内容，**没有结尾标记**：识别时一直算到最后一段之前，
 * 最后一段当成用户的话。
 */
export const TURN_ATTACHMENTS_HEADER = '【用户这条消息附带的文件】'

/** 知识库命中：`【相关知识库上下文 - <标题>】` 到固定结尾句 */
export const KNOWLEDGE_CONTEXT_PREFIX = '【相关知识库上下文'
export const KNOWLEDGE_CONTEXT_CLOSING =
  '请结合以上参考知识回答我的问题；引用时请在句尾使用 [x] 标注来源。'

/** 当前打开的 UE 工程：`【当前打开的 UE 工程上下文 - <名字>】` 到固定结尾句 */
export const UE_PROJECT_CONTEXT_PREFIX = '【当前打开的 UE 工程上下文 - '
export const UE_PROJECT_CONTEXT_CLOSING =
  '以上信息来自当前已打开并连接的 Unreal Engine 工程。请在回答时结合这些实时工程信息与知识库内容；如果两者冲突，请明确区分“知识库资料”和“当前工程状态”。'

/** 库详情页的上下文：开头一句到固定结尾句 */
export const LIBRARY_CONTEXT_PREFIX = '[当前上下文] 用户正在虚幻盒子的'
export const LIBRARY_CONTEXT_CLOSING =
  '注意：库里的条目是**离线文本**，不是用户工程里那个活的资产。' +
  '要看活的工程或者动它，用你手上的引擎工具；' +
  '要把这段逻辑放进工程，用库的放回工具，别让用户自己复制粘贴。'

// ---------------------------------------------------------------------------
// 自动插进来的整条 user 消息
// ---------------------------------------------------------------------------

/** 目标模式的复核结果，`[automatic goal review · round N]` */
export const GOAL_REVIEW_PREFIX = '[automatic goal review · round '

/** Stop hook 续跑：用户自己配的 */
export const STOP_HOOK_PERSONAL_PREFIX = '（用户自己配置的 Stop hook'
/** Stop hook 续跑：工程里的 */
export const STOP_HOOK_PROJECT_PREFIX = '（工程里的 Stop hook'

/** 工作室模式的自动提醒：`[team mode · automatic check]`、`[team mode · editor watch]` … */
export const TEAM_MODE_NOTE_PREFIX = '[team mode · '
export const TEAM_AUTOMATIC_CHECK = `${TEAM_MODE_NOTE_PREFIX}automatic check] This is not the user speaking.`
export const TEAM_EDITOR_WATCH = `${TEAM_MODE_NOTE_PREFIX}editor watch] This is not the user speaking.`
export const TEAM_NOTES_FOR_YOU = `${TEAM_MODE_NOTE_PREFIX}notes for you] This is not the user speaking.`

/** 队友来信，`[team mail m12 · from …]` */
export const TEAM_MAIL_PREFIX = '[team mail '

// ---------------------------------------------------------------------------
// 压缩摘要
// ---------------------------------------------------------------------------

/** 压缩后放回最前面的那条摘要，整条算「消息」 */
export const COMPACTION_SUMMARY_HEADER = '【此前对话的摘要】'
export const COMPACTION_SUMMARY_FOOTER = '【摘要结束，以下是最近的对话】'
