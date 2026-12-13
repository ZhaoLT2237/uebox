/**
 * 一次模型请求里，上下文由哪几类东西组成。
 *
 * 主进程在真正发请求前量一次（`core/streamFn.ts` 的 `send()`），经
 * `agent-v3:context-composition` 推给渲染层，活动面板的上下文块据此画进度条和表。
 *
 * ## 只给比例，不给 token 数
 *
 * 这里的数是按字符估的，而界面上的总数用的是 `compaction.ts` 那个数（厂商报的
 * 真实用量加尾巴估算），压缩判断用的也是它。两边各报一个 token 数，用户会看到
 * 「各行加起来不等于已使用」。所以这里只给比例，渲染层拿比例乘总数，各行之和
 * 一定等于总数。
 *
 * 例外是 `deferred`：按需加载的工具说明**不在**这次请求里，没有比例可言，给绝对数。
 *
 * 设计稿：`docs/上下文构成-2026-12-13.md` 第 4、5 节。
 */

/** 表里的行。前四个是「对话内容」，其余是「固定内容」 */
export type ContextPartKey =
  | 'messages'
  | 'toolResults'
  | 'injected'
  | 'images'
  | 'builtinTools'
  | 'system'
  | 'mcpTools'
  | 'mcpInstructions'
  | 'skills'
  | 'instructions'

export const DIALOG_PARTS: readonly ContextPartKey[] = [
  'messages',
  'toolResults',
  'injected',
  'images'
]

export const FIXED_PARTS: readonly ContextPartKey[] = [
  'builtinTools',
  'system',
  'mcpTools',
  'mcpInstructions',
  'skills',
  'instructions'
]

/** 「附带内容」的细分：盒子替用户塞进消息的东西 */
export type InjectedKey =
  | 'knowledge'
  | 'attachments'
  | 'editorSnapshot'
  | 'runtimeStatus'
  | 'hook'
  | 'team'
  | 'other'

export interface ContextComposition {
  /** 各类占这次请求的比例，0..1，加起来是 1。占 0 的类可以不出现 */
  shares: Partial<Record<ContextPartKey, number>>
  /** 可用但没进上下文的工具说明，token 数，不进总数 */
  deferred: { builtin: number; mcp: number }
  lists: {
    /** category 是 `shared/toolCategories.ts` 的大类 id；tools 是这一类进了上下文的工具个数 */
    builtin: { category: string; tools: number; share: number }[]
    mcp: { server: string; share: number; tools: { name: string; share: number }[] }[]
    skills: { name: string; share: number }[]
    injected: { key: InjectedKey; share: number }[]
  }
}

export const EMPTY_COMPOSITION: ContextComposition = {
  shares: {},
  deferred: { builtin: 0, mcp: 0 },
  lists: { builtin: [], mcp: [], skills: [], injected: [] }
}
