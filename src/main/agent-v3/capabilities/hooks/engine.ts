/**
 * Hook 引擎：找出这一刻该跑哪些 hook、并行跑、按协议解析结果、合并决定。
 *
 * 协议兼容 Claude Code hooks 的一个子集（字段名、退出码、`hookSpecificOutput`），
 * 盒子自己加的输入字段是 `run_id`、`batch_id`、`assistant_text`、`agent_id` / `agent_type`
 * 和 `failClosed`。差异逐条写在 `docs/Hook设计-2026-12-03.md` 第 4 节。
 *
 * 这里不碰 Electron、不碰 agent：路径、信任、起进程都由宿主注入，
 * 单测可以只换 runner 把每条协议分支跑一遍。
 */

import type { HookCommand, HookConfig, HookEvent, HookOrigin } from './config'
import { personalHooksPath, projectHooksPath } from './config'
import type { HookRunner, HookRunResult } from './runner'

/** 补给 agent 的一段话最多多长。hook 打了一大段日志不该把上下文灌满 */
export const HOOK_CONTEXT_LIMIT = 10_000

/** 交给 hook 的工具结果最多多长 */
export const HOOK_RESPONSE_LIMIT = 20_000

/** 盒子的审批档位 → Claude Code 的 `permission_mode` 名，脚本可以照它的文档判断 */
export type HookPermissionMode = 'default' | 'acceptEdits' | 'bypassPermissions' | 'plan'

export type HookTrust = 'trusted' | 'denied' | undefined

/** 时间线上一行要显示的事：哪个 hook 对哪个工具做了什么 */
export interface HookActivity {
  event: HookEvent
  label: string
  origin: HookOrigin
  kind: 'allow' | 'deny' | 'ask' | 'updated' | 'context' | 'error'
  toolName?: string
  toolUseId?: string
  /** 给人看的一句：拦下的原因、补的话、出错的原因 */
  detail?: string
}

export interface HookEngineDeps {
  sessionId: string
  /** `<userData>`：个人配置所在目录，也是个人 hook 的工作目录 */
  userDataDir: string
  /** 当前工程根。一轮里可能切工程，所以每次现取 */
  projectRoot: () => string | undefined
  /**
   * 这个工程的 hook 信任了没有。还没表过态时由宿主决定问不问（给它看要跑的命令）；
   * 问不了就回 undefined，工程 hook 不跑
   */
  trust: (projectRoot: string, hooks: readonly HookCommand[]) => Promise<HookTrust>
  permissionMode: () => HookPermissionMode
  /** 子任务、队员才有 */
  agent?: { id: string; type: 'task' | 'teammate' }
  readConfig: (path: string, origin: HookOrigin) => Promise<HookConfig>
  run: HookRunner
  /** 每件值得显示的事报一次 */
  onActivity?: (activity: HookActivity) => void
  baseEnv?: NodeJS.ProcessEnv
}

export interface ToolHookCall {
  toolName: string
  toolInput: unknown
  toolUseId: string
  runId: string
  batchId: string
  assistantText: string
  signal?: AbortSignal
}

export interface PreToolUseOutcome {
  decision?: 'allow' | 'deny' | 'ask'
  /** 拦下、强制确认时交给 agent / 审批卡片的原因 */
  reason?: string
  /** 替换整个参数对象 */
  updatedInput?: Record<string, unknown>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function clip(text: string, max: number): { text: string; truncated: boolean } {
  return text.length > max
    ? { text: text.slice(0, max), truncated: true }
    : { text, truncated: false }
}

/** 一条 hook 跑完的结果，按协议解读成盒子用得上的几样东西 */
interface HookReading {
  hook: HookCommand
  /** hook 自己出错（崩、超时、起不来、输出不合协议） */
  error?: string
  decision?: 'allow' | 'deny' | 'ask'
  reason?: string
  updatedInput?: Record<string, unknown>
  /** 要补给 agent 的话 */
  context?: string
}

/** 出错时的一句说明 */
function failureOf(result: HookRunResult, hook: HookCommand): string | undefined {
  if (result.spawnError) return `起不来：${result.spawnError}`
  if (result.timedOut) return `超过 ${Math.round(hook.timeoutMs / 1000)} 秒没结束，已终止`
  if (result.aborted) return '已停止'
  if (result.exitCode !== 0 && result.exitCode !== 2) {
    const tail = result.stderr.trim().split(/\r?\n/).slice(-3).join(' ')
    return `退出码 ${result.exitCode}${tail ? `：${tail}` : ''}`
  }
  return undefined
}

/** 退出码 0 时的标准输出。空的回 undefined；不是 JSON 的回 { text } */
function parseStdout(stdout: string): { json?: Record<string, unknown>; text?: string } {
  const trimmed = stdout.trim()
  if (!trimmed) return {}
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      if (isRecord(parsed)) return { json: parsed }
    } catch {
      // 落到下面按纯文本处理
    }
  }
  return { text: trimmed }
}

function readResult(hook: HookCommand, event: HookEvent, result: HookRunResult): HookReading {
  const failure = failureOf(result, hook)
  if (failure) return { hook, error: failure }

  if (result.exitCode === 2) {
    const reason = result.stderr.trim() || `${hook.label} 拦下了这一步`
    // Post 类事件里动作已经发生，退出码 2 只把原因交给 agent
    return event === 'PreToolUse' ? { hook, decision: 'deny', reason } : { hook, context: reason }
  }

  const { json, text } = parseStdout(result.stdout)
  if (text !== undefined) {
    // 工具类事件的标准输出只认 JSON。脚本往标准输出打了日志，说清楚，不静默吞掉
    return {
      hook,
      error: `标准输出不是 JSON（日志请写到标准错误）：${clip(text, 200).text}`
    }
  }
  if (!json) return { hook }

  const specific = isRecord(json.hookSpecificOutput) ? json.hookSpecificOutput : undefined
  if (specific && typeof specific.hookEventName === 'string' && specific.hookEventName !== event) {
    return {
      hook,
      error: `hookSpecificOutput.hookEventName 是 ${specific.hookEventName}，这次是 ${event}`
    }
  }

  const reading: HookReading = { hook }
  const context =
    specific && typeof specific.additionalContext === 'string'
      ? specific.additionalContext.trim()
      : ''

  if (event === 'PreToolUse' && specific) {
    const decision = specific.permissionDecision
    if (decision === 'allow' || decision === 'deny' || decision === 'ask') {
      reading.decision = decision
    } else if (decision !== undefined) {
      return {
        hook,
        error: `permissionDecision 只能是 allow / deny / ask，收到 ${String(decision)}`
      }
    }
    if (typeof specific.permissionDecisionReason === 'string') {
      reading.reason = specific.permissionDecisionReason.trim()
    }
    if (specific.updatedInput !== undefined) {
      if (!isRecord(specific.updatedInput)) {
        return { hook, error: 'updatedInput 必须是对象' }
      }
      reading.updatedInput = specific.updatedInput
    }
  }

  // Post 类事件：顶层 decision=block 把 reason 交给 agent（Claude Code 同义）
  if (event !== 'PreToolUse' && json.decision === 'block' && typeof json.reason === 'string') {
    reading.context = [json.reason.trim(), context].filter(Boolean).join('\n')
  } else if (context) {
    reading.context = context
  }
  return reading
}

export interface HookEngine {
  preToolUse: (call: ToolHookCall) => Promise<PreToolUseOutcome>
  postToolUse: (
    call: ToolHookCall & { responseText: string; isError: boolean }
  ) => Promise<string[]>
}

/** 造一个会话（一个 agent 实例）用的 hook 引擎 */
export function createHookEngine(deps: HookEngineDeps): HookEngine {
  const warnedUntrusted = new Set<string>()
  const reportedConfigErrors = new Set<string>()

  /** 这一刻生效的全部 hook：个人的在前，工程的在后（信任了才算） */
  async function activeHooks(): Promise<Array<{ hook: HookCommand; cwd: string }>> {
    const personal = await deps.readConfig(personalHooksPath(deps.userDataDir), 'personal')
    const list = personal.hooks.map((hook) => ({ hook, cwd: deps.userDataDir }))
    reportConfigErrors(personal.errors)

    const root = deps.projectRoot()
    if (root) {
      const project = await deps.readConfig(projectHooksPath(root), 'project')
      if (project.hooks.length) {
        const trust = await deps.trust(root, project.hooks)
        if (trust === 'trusted') {
          list.push(...project.hooks.map((hook) => ({ hook, cwd: root })))
          reportConfigErrors(project.errors)
        } else if (trust === undefined && !warnedUntrusted.has(root)) {
          // 没人能问（没有界面的场景）：不跑，记一笔
          warnedUntrusted.add(root)
          console.log(`[Hooks] 工程 ${root} 带了 ${project.hooks.length} 个 hook，尚未信任，不运行`)
        }
      }
    }
    return list
  }

  function reportConfigErrors(errors: string[]): void {
    for (const error of errors) {
      if (reportedConfigErrors.has(error)) continue
      reportedConfigErrors.add(error)
      console.warn(`[Hooks] ${error}`)
    }
  }

  /** `CLAUDE_PROJECT_DIR` 一并给：照 Claude Code 文档写的脚本不用改就能跑 */
  function env(): NodeJS.ProcessEnv {
    const root = deps.projectRoot()
    return {
      ...(deps.baseEnv ?? process.env),
      UEBOX_SESSION_ID: deps.sessionId,
      ...(root ? { UEBOX_PROJECT_DIR: root, CLAUDE_PROJECT_DIR: root } : {})
    }
  }

  async function runMatching(
    event: HookEvent,
    toolName: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<HookReading[]> {
    const hooks = (await activeHooks()).filter(
      ({ hook }) => hook.event === event && (!hook.matcher || hook.matcher.test(toolName))
    )
    if (!hooks.length) return []
    const base = {
      session_id: deps.sessionId,
      hook_event_name: event,
      permission_mode: deps.permissionMode(),
      ...(deps.agent ? { agent_id: deps.agent.id, agent_type: deps.agent.type } : {})
    }
    // 同一事件匹配到的多条并行跑（同 Claude Code）
    return Promise.all(
      hooks.map(async ({ hook, cwd }) => {
        const stdin = JSON.stringify({ ...base, cwd, ...payload })
        const result = await deps.run({
          command: hook.command,
          cwd,
          env: env(),
          stdin,
          timeoutMs: hook.timeoutMs,
          ...(signal ? { signal } : {})
        })
        return readResult(hook, event, result)
      })
    )
  }

  const report = (activity: HookActivity): void => {
    try {
      deps.onActivity?.(activity)
    } catch {
      // 显示失败不影响执行
    }
  }

  function toolPayload(call: ToolHookCall): Record<string, unknown> {
    return {
      tool_name: call.toolName,
      tool_input: call.toolInput,
      tool_use_id: call.toolUseId,
      run_id: call.runId,
      batch_id: call.batchId,
      assistant_text: call.assistantText
    }
  }

  return {
    /**
     * 工具执行前。决定合并：有 `deny` 就拦；否则有 `ask` 就问；否则有 `allow` 就放。
     * 不止一条改了参数算冲突，拦下。
     */
    async preToolUse(call: ToolHookCall): Promise<PreToolUseOutcome> {
      const readings = await runMatching(
        'PreToolUse',
        call.toolName,
        toolPayload(call),
        call.signal
      )
      if (!readings.length) return {}

      const denies: string[] = []
      const asks: string[] = []
      let allowed = false
      const updates: HookReading[] = []

      for (const reading of readings) {
        const { hook } = reading
        const base = {
          event: 'PreToolUse' as const,
          label: hook.label,
          origin: hook.origin,
          toolName: call.toolName,
          toolUseId: call.toolUseId
        }
        if (reading.error) {
          report({ ...base, kind: 'error', detail: reading.error })
          if (hook.failClosed) denies.push(`hook ${hook.label} 出错，按配置拦下：${reading.error}`)
          continue
        }
        if (reading.decision === 'deny') {
          denies.push(reading.reason || `hook ${hook.label} 拦下了这一步`)
          report({ ...base, kind: 'deny', ...(reading.reason ? { detail: reading.reason } : {}) })
        } else if (reading.decision === 'ask') {
          asks.push(reading.reason || hook.label)
          report({ ...base, kind: 'ask', ...(reading.reason ? { detail: reading.reason } : {}) })
        } else if (reading.decision === 'allow') {
          allowed = true
          report({ ...base, kind: 'allow', ...(reading.reason ? { detail: reading.reason } : {}) })
        }
        if (reading.updatedInput) updates.push(reading)
      }

      if (updates.length > 1) {
        const names = updates.map((reading) => reading.hook.label).join('、')
        denies.push(`hook ${names} 同时改了这次调用的参数，无法决定用哪一份，已拦下。`)
      }
      if (denies.length) return { decision: 'deny', reason: denies.join('\n') }

      const updated = updates[0]
      if (updated) {
        report({
          event: 'PreToolUse',
          label: updated.hook.label,
          origin: updated.hook.origin,
          kind: 'updated',
          toolName: call.toolName,
          toolUseId: call.toolUseId,
          detail: clip(JSON.stringify(updated.updatedInput), 300).text
        })
      }
      const outcome: PreToolUseOutcome = updated?.updatedInput
        ? { updatedInput: updated.updatedInput }
        : {}
      if (asks.length) return { ...outcome, decision: 'ask', reason: asks.join('\n') }
      if (allowed) return { ...outcome, decision: 'allow' }
      return outcome
    },

    /**
     * 工具执行后。返回要接在工具结果后面交给 agent 的几段话。
     * 成功走 `PostToolUse`，失败走 `PostToolUseFailure`（同 Claude Code）。
     */
    async postToolUse(
      call: ToolHookCall & { responseText: string; isError: boolean }
    ): Promise<string[]> {
      const event: HookEvent = call.isError ? 'PostToolUseFailure' : 'PostToolUse'
      const response = clip(call.responseText, HOOK_RESPONSE_LIMIT)
      const payload = {
        ...toolPayload(call),
        ...(call.isError
          ? { error: response.text }
          : { tool_response: { text: response.text, truncated: response.truncated } })
      }
      const readings = await runMatching(event, call.toolName, payload, call.signal)
      const notes: string[] = []
      for (const reading of readings) {
        const { hook } = reading
        const base = {
          event,
          label: hook.label,
          origin: hook.origin,
          toolName: call.toolName,
          toolUseId: call.toolUseId
        }
        if (reading.error) {
          report({ ...base, kind: 'error', detail: reading.error })
          continue
        }
        if (!reading.context) continue
        const context = clip(reading.context, HOOK_CONTEXT_LIMIT)
        report({ ...base, kind: 'context', detail: clip(context.text, 300).text })
        // 标明来源：模型分得清这是宿主规则，不是用户改了要求
        notes.push(
          `（hook ${hook.label}：${context.text}${context.truncated ? '…（已截断）' : ''}）`
        )
      }
      return notes
    }
  }
}
