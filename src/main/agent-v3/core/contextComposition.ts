/**
 * 一次模型请求的上下文由哪几类东西组成。
 *
 * 输入是 `streamFn.ts` 的 `send()` 里那份真正要发出去的上下文（压缩视图、预算闸、
 * 图片标签都已经套上）和这个会话能用的全部工具；输出 `ContextComposition`，
 * 活动面板的上下文块据此画进度条和表。纯函数，不碰网络、不碰磁盘。
 *
 * ## 只给比例
 *
 * 每一类按 `estimateTokens` 估一个数，除以各类之和得到比例。界面拿比例乘
 * `compaction.ts` 报的那个总数，各行加起来正好等于「已使用」。理由见
 * `shared/contextComposition.ts` 文件头。唯一的绝对数是 `deferred`：按需加载的工具
 * 不在这次请求里。
 *
 * ## 怎么认
 *
 * 结构上能分的按结构分（系统提示词、工具声明、assistant 块、工具结果、图片），
 * 其余按 `shared/contextMarkers.ts` 里的标记切。认不出的文字留在「消息」里 ——
 * 最坏结果是「附带内容」少算一点，不会算进别的类。
 *
 * 设计稿：`docs/上下文构成-2026-12-13.md` 第 5 节。
 */

import {
  getCurrentSystemPrompt,
  getCurrentTools,
  normalizeContext,
  type Context,
  type Tool
} from '@earendil-works/pi-ai'

import type {
  ContextComposition,
  ContextPartKey,
  InjectedKey
} from '../../../shared/contextComposition'
import {
  ATTACHMENTS_BLOCK,
  COMPACTION_SUMMARY_HEADER,
  EDITOR_SNAPSHOT_BLOCK,
  ENVIRONMENT_BLOCK,
  GOAL_REVIEW_PREFIX,
  HOOK_CONTEXT_BLOCK,
  KNOWLEDGE_CONTEXT_CLOSING,
  KNOWLEDGE_CONTEXT_PREFIX,
  LIBRARY_CONTEXT_CLOSING,
  LIBRARY_CONTEXT_PREFIX,
  MCP_SECTION_CONFIGURED,
  MCP_SECTION_NONE,
  MEDIA_REF_PREFIX,
  MEDIA_REF_SUFFIX,
  PM_CONTRACT_BLOCK,
  PROMPT_MEDIA_HEADER,
  RUNTIME_STATUS_BLOCK,
  SKILLS_BLOCK,
  STOP_HOOK_PERSONAL_PREFIX,
  STOP_HOOK_PROJECT_PREFIX,
  TEAM_BOARD_CARRYOVER_BLOCK,
  TEAM_DISMISSALS_BLOCK,
  TEAM_MAIL_PREFIX,
  TEAM_MODE_BLOCK,
  TEAM_MODE_NOTE_PREFIX,
  TURN_ATTACHMENTS_HEADER,
  UE_PROJECT_CONTEXT_CLOSING,
  UE_PROJECT_CONTEXT_PREFIX,
  USER_INSTRUCTIONS_BLOCK,
  USER_INSTRUCTIONS_INTRO,
  type ClosedBlockMarker
} from '../../../shared/contextMarkers'
import { estimateTokens } from '../../../shared/tokenBudget'
import { OTHER_TOOL_CATEGORY, toolCategoryId } from '../../../shared/toolCategories'

/** 每张图按这么多 token 算，和 pi 压缩时用的尺子一致 */
export const IMAGE_TOKENS = 1200

/** 工具池里的一条。`unrealBox.namespace` 用来分大类、认 MCP server */
export interface CompositionTool {
  name: string
  description: string
  parameters: unknown
  unrealBox?: { namespace: string }
}

// ---------------------------------------------------------------------------
// 工具说明
// ---------------------------------------------------------------------------

/**
 * 一条工具说明多少 token。和设置页「每次对话约增加 N token」同一种算法
 * （`tools/registry.ts` 的 `listToolCatalog`），验收时两边才对得上。
 *
 * 按对象缓存：工具声明挂在 system 消息上，一轮里每次请求都是同一批对象。
 */
const toolTokenCache = new WeakMap<object, number>()

function toolTokens(tool: { name: string; description?: string; parameters?: unknown }): number {
  const cached = toolTokenCache.get(tool)
  if (cached !== undefined) return cached
  const tokens = estimateTokens(
    JSON.stringify({ name: tool.name, description: tool.description, parameters: tool.parameters })
  )
  toolTokenCache.set(tool, tokens)
  return tokens
}

// ---------------------------------------------------------------------------
// 系统提示词
// ---------------------------------------------------------------------------

interface SystemSplit {
  system: number
  instructions: number
  mcpInstructions: number
  skills: { name: string; tokens: number }[]
}

/** 标记只认行首：正文里引用到一个标记（「先看 `<editor-snapshot>` 块」）不算 */
function indexAtLineStart(text: string, marker: string, from = 0): number {
  let index = text.indexOf(marker, from)
  while (index > 0 && text[index - 1] !== '\n') index = text.indexOf(marker, index + 1)
  return index
}

/** 技能目录里每一条：`- 名字: 描述`，描述可能折行 */
function splitSkillLines(body: string): { name: string; tokens: number }[] {
  const entries: { name: string; text: string }[] = []
  for (const line of body.split('\n')) {
    if (line.startsWith('- ')) {
      const colon = line.indexOf(':')
      const name = (colon > 2 ? line.slice(2, colon) : line.slice(2)).trim()
      entries.push({ name, text: line })
    } else if (entries.length > 0 && line.trim()) {
      entries[entries.length - 1]!.text += `\n${line}`
    }
  }
  return entries.map((entry) => ({ name: entry.name, tokens: estimateTokens(entry.text) }))
}

export function splitSystemPrompt(prompt: string): SystemSplit {
  /** 切走的区间，剩下的算「系统提示词」 */
  const cuts: [number, number][] = []
  let instructions = 0
  let mcpInstructions = 0
  let skills: { name: string; tokens: number }[] = []

  // 技能目录：只切每一条，标签本身留在系统提示词里，清单加起来正好等于「技能」这一行
  const skillsOpen = indexAtLineStart(prompt, SKILLS_BLOCK.open)
  const skillsClose = skillsOpen >= 0 ? prompt.indexOf(SKILLS_BLOCK.close, skillsOpen) : -1
  let searchFrom = 0
  if (skillsOpen >= 0 && skillsClose > skillsOpen) {
    const bodyStart = skillsOpen + SKILLS_BLOCK.open.length
    skills = splitSkillLines(prompt.slice(bodyStart, skillsClose))
    cuts.push([bodyStart, skillsClose])
    searchFrom = skillsClose + SKILLS_BLOCK.close.length
  }

  // 常驻说明：引子 + 标签里用户写的那段
  const instructionsOpen = indexAtLineStart(prompt, USER_INSTRUCTIONS_BLOCK.open, searchFrom)
  const instructionsClose =
    instructionsOpen >= 0 ? prompt.indexOf(USER_INSTRUCTIONS_BLOCK.close, instructionsOpen) : -1
  let instructionsStart = -1
  if (instructionsOpen >= 0 && instructionsClose > instructionsOpen) {
    const intro = indexAtLineStart(prompt, USER_INSTRUCTIONS_INTRO, searchFrom)
    instructionsStart = intro >= 0 && intro < instructionsOpen ? intro : instructionsOpen
    const end = instructionsClose + USER_INSTRUCTIONS_BLOCK.close.length
    instructions = estimateTokens(prompt.slice(instructionsStart, end))
    cuts.push([instructionsStart, end])
  }

  // MCP 那一段：从固定开头到下一段（常驻说明、工作室、环境块）之前
  const mcpStart = [MCP_SECTION_CONFIGURED, MCP_SECTION_NONE]
    .map((marker) => indexAtLineStart(prompt, marker, searchFrom))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0]
  if (mcpStart !== undefined) {
    const ends = [
      instructionsStart,
      indexAtLineStart(prompt, TEAM_MODE_BLOCK.open, mcpStart),
      indexAtLineStart(prompt, ENVIRONMENT_BLOCK.open, mcpStart)
    ].filter((index) => index > mcpStart)
    const mcpEnd = ends.length > 0 ? Math.min(...ends) : prompt.length
    mcpInstructions = estimateTokens(prompt.slice(mcpStart, mcpEnd))
    cuts.push([mcpStart, mcpEnd])
  }

  cuts.sort((a, b) => a[0] - b[0])
  let rest = ''
  let at = 0
  for (const [start, end] of cuts) {
    if (start > at) rest += prompt.slice(at, start)
    at = Math.max(at, end)
  }
  rest += prompt.slice(at)

  return { system: estimateTokens(rest), instructions, mcpInstructions, skills }
}

// ---------------------------------------------------------------------------
// user 消息里的附带内容
// ---------------------------------------------------------------------------

interface Span {
  start: number
  end: number
  key: InjectedKey
}

type Matcher = (text: string, from: number) => Span | null

/** `<tag …>…</tag>`。open 后面必须紧跟 `>` 或空格，`<attachments-x>` 不算 */
function closedBlock(marker: ClosedBlockMarker, key: InjectedKey): Matcher {
  const bare = marker.open.endsWith('>') ? marker.open.slice(0, -1) : marker.open
  return (text, from) => {
    for (let start = indexAtLineStart(text, bare, from); start >= 0; ) {
      const next = text[start + bare.length]
      if (next === '>' || next === ' ') {
        const close = text.indexOf(marker.close, start)
        if (close < 0) return null
        return { start, end: close + marker.close.length, key }
      }
      start = indexAtLineStart(text, bare, start + 1)
    }
    return null
  }
}

/** 固定开头到固定结尾句。没有结尾句就不认 */
function prefixToClosing(prefix: string, closing: string, key: InjectedKey): Matcher {
  return (text, from) => {
    const start = indexAtLineStart(text, prefix, from)
    if (start < 0) return null
    const close = text.indexOf(closing, start)
    return close < 0 ? null : { start, end: close + closing.length, key }
  }
}

/** 一段：到下一个空行为止 */
function paragraph(prefix: string, key: InjectedKey): Matcher {
  return (text, from) => {
    const start = indexAtLineStart(text, prefix, from)
    if (start < 0) return null
    const blank = text.indexOf('\n\n', start)
    return { start, end: blank < 0 ? text.length : blank, key }
  }
}

/**
 * 没有结尾标记的块（附件正文）：算到最后一段之前，最后一段当成用户的话。
 * 渲染层把附件放在用户原话前面（`turnAttachments.ts` 的 `mergeTurnContext`），
 * 用户打了好几段时前几段会被算进附件 —— 少见，偏差也只在「消息」和「附带内容」之间。
 */
function openEnded(prefix: string, key: InjectedKey): Matcher {
  return (text, from) => {
    const start = indexAtLineStart(text, prefix, from)
    if (start < 0) return null
    const lastBreak = text.lastIndexOf('\n\n')
    return { start, end: lastBreak > start + prefix.length ? lastBreak : text.length, key }
  }
}

const MATCHERS: readonly Matcher[] = [
  closedBlock(RUNTIME_STATUS_BLOCK, 'runtimeStatus'),
  closedBlock(HOOK_CONTEXT_BLOCK, 'hook'),
  closedBlock(TEAM_DISMISSALS_BLOCK, 'team'),
  closedBlock(PM_CONTRACT_BLOCK, 'team'),
  closedBlock(TEAM_BOARD_CARRYOVER_BLOCK, 'team'),
  closedBlock(EDITOR_SNAPSHOT_BLOCK, 'editorSnapshot'),
  closedBlock(ATTACHMENTS_BLOCK, 'attachments'),
  paragraph(PROMPT_MEDIA_HEADER, 'attachments'),
  prefixToClosing(KNOWLEDGE_CONTEXT_PREFIX, KNOWLEDGE_CONTEXT_CLOSING, 'knowledge'),
  prefixToClosing(UE_PROJECT_CONTEXT_PREFIX, UE_PROJECT_CONTEXT_CLOSING, 'other'),
  prefixToClosing(LIBRARY_CONTEXT_PREFIX, LIBRARY_CONTEXT_CLOSING, 'other'),
  openEnded(TURN_ATTACHMENTS_HEADER, 'attachments')
]

/** 自动插进来的整条消息：开头认出来，整条算附带内容 */
const FOLLOW_UPS: readonly [string, InjectedKey][] = [
  [GOAL_REVIEW_PREFIX, 'other'],
  [STOP_HOOK_PERSONAL_PREFIX, 'hook'],
  [STOP_HOOK_PROJECT_PREFIX, 'hook'],
  [TEAM_MODE_NOTE_PREFIX, 'team'],
  [TEAM_MAIL_PREFIX, 'team']
]

export interface UserTextSplit {
  messages: number
  injected: Partial<Record<InjectedKey, number>>
}

/** 一段 user 文字里哪些是用户的话、哪些是盒子替他塞的 */
export function splitUserText(text: string): UserTextSplit {
  const head = text.trimStart()
  // 压缩摘要整条算消息：摘要里转述的标记不能再被当成块切出去
  if (head.startsWith(COMPACTION_SUMMARY_HEADER)) {
    return { messages: estimateTokens(text), injected: {} }
  }
  for (const [prefix, key] of FOLLOW_UPS) {
    if (head.startsWith(prefix)) return { messages: 0, injected: { [key]: estimateTokens(text) } }
  }

  const injected: Partial<Record<InjectedKey, number>> = {}
  let rest = ''
  let at = 0
  for (;;) {
    let best: Span | null = null
    for (const match of MATCHERS) {
      const span = match(text, at)
      if (span && (!best || span.start < best.start)) best = span
    }
    if (!best) break
    rest += text.slice(at, best.start)
    injected[best.key] =
      (injected[best.key] ?? 0) + estimateTokens(text.slice(best.start, best.end))
    at = best.end
  }
  rest += text.slice(at)
  return { messages: estimateTokens(rest.trim()), injected }
}

// ---------------------------------------------------------------------------
// 消息
// ---------------------------------------------------------------------------

interface MessageTally {
  messages: number
  toolResults: number
  images: number
  injected: Partial<Record<InjectedKey, number>>
  /** 工具结果里带回来的工具说明（工具搜索的固定清单模式） */
  definitions: { name: string; tokens: number }[]
}

const emptyTally = (): MessageTally => ({
  messages: 0,
  toolResults: 0,
  images: 0,
  injected: {},
  definitions: []
})

function addInjected(tally: MessageTally, add: Partial<Record<InjectedKey, number>>): void {
  for (const [key, tokens] of Object.entries(add) as [InjectedKey, number][]) {
    tally.injected[key] = (tally.injected[key] ?? 0) + tokens
  }
}

const DEFINITIONS_HEAD = '{"definitions":['

/**
 * 工具搜索（固定清单）下，`search_tools` / `load_skill` / `read_skill_resource` 的结果
 * 以 JSON 的 `definitions` 字段带回工具说明：整段就是这个 JSON，或者正文后空一行接着它。
 * 这些算工具说明，不算工具结果（设计稿 5.4）。
 */
export function splitToolDefinitions(text: string): {
  rest: string
  definitions: { name: string; tokens: number }[]
} | null {
  let start = text.startsWith(DEFINITIONS_HEAD) ? 0 : text.lastIndexOf(`\n\n${DEFINITIONS_HEAD}`)
  if (start < 0) return null
  if (start > 0) start += 2
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start))
  } catch {
    return null
  }
  const list = (parsed as { definitions?: unknown }).definitions
  if (!Array.isArray(list)) return null
  const definitions = list
    .filter((item): item is { name: string } => typeof item?.name === 'string')
    .map((item) => ({ name: item.name, tokens: estimateTokens(JSON.stringify(item)) }))
  const rest = text.slice(0, start) + JSON.stringify({ ...(parsed as object), definitions: [] })
  return { rest, definitions }
}

type Block = { type?: string; text?: string; thinking?: string; name?: string; arguments?: unknown }

function mediaRefKind(text: string): string | null {
  if (!text.startsWith(MEDIA_REF_PREFIX) || !text.endsWith(MEDIA_REF_SUFFIX)) return null
  try {
    const ref = JSON.parse(text.slice(MEDIA_REF_PREFIX.length, -MEDIA_REF_SUFFIX.length))
    return typeof ref?.kind === 'string' ? ref.kind : null
  } catch {
    return null
  }
}

function tallyUser(content: unknown, tally: MessageTally): void {
  if (typeof content === 'string') {
    const split = splitUserText(content)
    tally.messages += split.messages
    addInjected(tally, split.injected)
    return
  }
  if (!Array.isArray(content)) return
  for (const block of content as Block[]) {
    if (block?.type === 'image') {
      tally.images += IMAGE_TOKENS
    } else if (block?.type === 'text' && typeof block.text === 'string') {
      // 多媒体引用：图片按图算；音视频不知道厂商怎么计，按引用本身记成附件
      const kind = mediaRefKind(block.text)
      if (kind === 'image') tally.images += IMAGE_TOKENS
      else if (kind) addInjected(tally, { attachments: estimateTokens(block.text) })
      else {
        const split = splitUserText(block.text)
        tally.messages += split.messages
        addInjected(tally, split.injected)
      }
    }
  }
}

function tallyAssistant(content: unknown, tally: MessageTally): void {
  if (typeof content === 'string') {
    tally.messages += estimateTokens(content)
    return
  }
  if (!Array.isArray(content)) return
  for (const block of content as Block[]) {
    if (block?.type === 'text') tally.messages += estimateTokens(block.text ?? '')
    else if (block?.type === 'thinking') tally.messages += estimateTokens(block.thinking ?? '')
    else if (block?.type === 'toolCall') {
      tally.messages += estimateTokens(
        `${block.name ?? ''}${JSON.stringify(block.arguments ?? {})}`
      )
    }
  }
}

function tallyToolResult(content: unknown, tally: MessageTally): void {
  if (typeof content === 'string') {
    tally.toolResults += estimateTokens(content)
    return
  }
  if (!Array.isArray(content)) return
  for (const block of content as Block[]) {
    if (block?.type === 'image') {
      tally.images += IMAGE_TOKENS
    } else if (block?.type === 'text' && typeof block.text === 'string') {
      const split = splitToolDefinitions(block.text)
      if (split) {
        tally.toolResults += estimateTokens(split.rest)
        tally.definitions.push(...split.definitions)
      } else {
        tally.toolResults += estimateTokens(block.text)
      }
    }
  }
}

/** 按消息对象缓存：一轮里每次请求，前面那些消息大多还是同一批对象 */
const messageTallyCache = new WeakMap<object, MessageTally>()

function tallyMessage(message: { role?: string; content?: unknown }): MessageTally {
  const cached = messageTallyCache.get(message)
  if (cached) return cached
  const tally = emptyTally()
  if (message.role === 'user') tallyUser(message.content, tally)
  else if (message.role === 'assistant') tallyAssistant(message.content, tally)
  else if (message.role === 'toolResult') tallyToolResult(message.content, tally)
  else tally.messages += estimateTokens(JSON.stringify(message.content ?? ''))
  messageTallyCache.set(message, tally)
  return tally
}

// ---------------------------------------------------------------------------
// 汇总
// ---------------------------------------------------------------------------

/**
 * 量一次。
 *
 * @param context 要发出去的上下文。系统提示词和工具既可能在 `systemPrompt` / `tools` 上，
 *   也可能是 transcript 里的 system 消息（pi 1.0 起的做法），两种都认
 * @param pool 这个会话能用的全部工具。没进上下文的算「按需加载」
 */
export function measureContextComposition(
  context: Context,
  pool: readonly CompositionTool[] = []
): ContextComposition {
  const all = normalizeContext(context).messages
  const poolByName = new Map(pool.map((tool) => [tool.name, tool]))

  const serverOf = (name: string): string | undefined => {
    const namespace = poolByName.get(name)?.unrealBox?.namespace
    if (namespace) return namespace.startsWith('mcp.') ? namespace.slice(4) : undefined
    if (!name.startsWith('mcp_')) return undefined
    const rest = name.slice(4)
    const cut = rest.indexOf('_')
    return cut > 0 ? rest.slice(0, cut) : rest
  }
  const categoryOf = (name: string): string => {
    const namespace = poolByName.get(name)?.unrealBox?.namespace
    return namespace ? toolCategoryId(namespace) : OTHER_TOOL_CATEGORY
  }

  const parts: Record<ContextPartKey, number> = {
    messages: 0,
    toolResults: 0,
    injected: 0,
    images: 0,
    builtinTools: 0,
    system: 0,
    mcpTools: 0,
    mcpInstructions: 0,
    skills: 0,
    instructions: 0
  }
  const builtin = new Map<string, { tools: Set<string>; tokens: number }>()
  const mcp = new Map<string, Map<string, number>>()
  const injected = new Map<InjectedKey, number>()
  const inContext = new Set<string>()

  const addTool = (name: string, tokens: number): void => {
    inContext.add(name)
    const server = serverOf(name)
    if (server !== undefined) {
      parts.mcpTools += tokens
      const tools = mcp.get(server) ?? new Map<string, number>()
      tools.set(name, (tools.get(name) ?? 0) + tokens)
      mcp.set(server, tools)
    } else {
      parts.builtinTools += tokens
      const id = categoryOf(name)
      const bucket = builtin.get(id) ?? { tools: new Set<string>(), tokens: 0 }
      bucket.tools.add(name)
      bucket.tokens += tokens
      builtin.set(id, bucket)
    }
  }

  // 系统提示词
  const system = splitSystemPrompt(getCurrentSystemPrompt(all))
  parts.system += system.system
  parts.instructions += system.instructions
  parts.mcpInstructions += system.mcpInstructions
  for (const skill of system.skills) parts.skills += skill.tokens

  // 系统消息上声明的工具
  for (const tool of getCurrentTools(all) as Tool[]) addTool(tool.name, toolTokens(tool))

  // 对话
  for (const message of all) {
    if ((message as { role?: string }).role === 'system') continue
    const tally = tallyMessage(message as { role?: string; content?: unknown })
    parts.messages += tally.messages
    parts.toolResults += tally.toolResults
    parts.images += tally.images
    for (const [key, tokens] of Object.entries(tally.injected) as [InjectedKey, number][]) {
      parts.injected += tokens
      injected.set(key, (injected.get(key) ?? 0) + tokens)
    }
    for (const definition of tally.definitions) addTool(definition.name, definition.tokens)
  }

  // 按需加载：能用、但这次请求里没有它的说明
  const deferred = { builtin: 0, mcp: 0 }
  for (const tool of pool) {
    if (inContext.has(tool.name)) continue
    if (serverOf(tool.name) !== undefined) deferred.mcp += toolTokens(tool)
    else deferred.builtin += toolTokens(tool)
  }

  const total = Object.values(parts).reduce((sum, tokens) => sum + tokens, 0)
  if (total <= 0) {
    return { shares: {}, deferred, lists: { builtin: [], mcp: [], skills: [], injected: [] } }
  }
  const share = (tokens: number): number => tokens / total
  const byShare = <T extends { share: number }>(a: T, b: T): number => b.share - a.share

  const shares: ContextComposition['shares'] = {}
  for (const [key, tokens] of Object.entries(parts) as [ContextPartKey, number][]) {
    if (tokens > 0) shares[key] = share(tokens)
  }

  return {
    shares,
    deferred,
    lists: {
      builtin: [...builtin]
        .map(([category, bucket]) => ({
          category,
          tools: bucket.tools.size,
          share: share(bucket.tokens)
        }))
        .sort(byShare),
      mcp: [...mcp]
        .map(([server, tools]) => {
          const list = [...tools]
            .map(([name, tokens]) => ({ name, share: share(tokens) }))
            .sort(byShare)
          return { server, share: list.reduce((sum, tool) => sum + tool.share, 0), tools: list }
        })
        .sort(byShare),
      skills: system.skills
        .filter((skill) => skill.tokens > 0)
        .map((skill) => ({ name: skill.name, share: share(skill.tokens) }))
        .sort(byShare),
      injected: [...injected]
        .filter(([, tokens]) => tokens > 0)
        .map(([key, tokens]) => ({ key, share: share(tokens) }))
        .sort(byShare)
    }
  }
}
