/** @vitest-environment node */
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'

import { parseHooksConfig, type HookConfig } from './config'
import {
  createHookEngine,
  type HookActivity,
  type HookEngine,
  type HookEngineDeps,
  type HookTrust
} from './engine'
import type { HookRunInput, HookRunResult } from './runner'

const USER_DATA = join('C:', 'userData')
const PROJECT = join('D:', 'Game')

type Script = (input: HookRunInput) => Partial<HookRunResult>

/** 每条命令一个脚本：按命令名决定它回什么 */
function setup(
  config: { personal?: unknown; project?: unknown },
  scripts: Record<string, Script>,
  options: { trust?: HookTrust; projectRoot?: string } = {}
): { engine: HookEngine; runs: HookRunInput[]; activities: HookActivity[] } {
  const runs: HookRunInput[] = []
  const activities: HookActivity[] = []
  const configs = new Map<string, HookConfig>()
  if (config.personal) {
    configs.set(
      join(USER_DATA, 'hooks.json'),
      parseHooksConfig(JSON.stringify(config.personal), 'personal', 'p')
    )
  }
  if (config.project) {
    configs.set(
      join(PROJECT, '.uebox', 'hooks.json'),
      parseHooksConfig(JSON.stringify(config.project), 'project', 'q')
    )
  }
  const deps: HookEngineDeps = {
    sessionId: 'sess',
    userDataDir: USER_DATA,
    projectRoot: () => ('projectRoot' in options ? options.projectRoot : PROJECT),
    trust: async () => options.trust,
    permissionMode: () => 'default',
    readConfig: async (path: string) => configs.get(path) ?? { hooks: [], errors: [] },
    run: vi.fn(async (input: HookRunInput): Promise<HookRunResult> => {
      runs.push(input)
      const script = scripts[input.command]
      return {
        exitCode: 0,
        stdout: '',
        stderr: '',
        timedOut: false,
        aborted: false,
        truncated: false,
        ...(script ? script(input) : {})
      }
    }),
    onActivity: (activity) => activities.push(activity)
  }
  return { engine: createHookEngine(deps), runs, activities }
}

const pre = (
  commands: Array<string | { command: string; failClosed?: boolean }>,
  matcher?: string
): unknown => ({
  hooks: {
    PreToolUse: [
      {
        ...(matcher ? { matcher } : {}),
        hooks: commands.map((entry) =>
          typeof entry === 'string'
            ? { type: 'command', command: entry }
            : { type: 'command', ...entry }
        )
      }
    ]
  }
})

const call = {
  toolName: 'ue_save',
  toolInput: { scope: 'touched' },
  toolUseId: 'call-1',
  runId: 'run',
  batchId: 'run:b1',
  assistantText: ''
}

const json =
  (value: unknown): Script =>
  () => ({ stdout: JSON.stringify(value) })
const decision = (permissionDecision: string, extra: Record<string, unknown> = {}): Script =>
  json({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, ...extra } })

describe('PreToolUse', () => {
  it('交给 hook 的输入照 Claude Code 字段，外加盒子的 run_id / batch_id / assistant_text', async () => {
    const { engine, runs } = setup({ personal: pre(['a']) }, {})
    await engine.preToolUse({ ...call, assistantText: '先存一下' })
    const input = JSON.parse(runs[0].stdin)
    expect(input).toMatchObject({
      session_id: 'sess',
      hook_event_name: 'PreToolUse',
      permission_mode: 'default',
      cwd: USER_DATA,
      tool_name: 'ue_save',
      tool_input: { scope: 'touched' },
      tool_use_id: 'call-1',
      run_id: 'run',
      batch_id: 'run:b1',
      assistant_text: '先存一下'
    })
    expect(runs[0].env.UEBOX_PROJECT_DIR).toBe(PROJECT)
    expect(runs[0].env.CLAUDE_PROJECT_DIR).toBe(PROJECT)
  })

  it('没有 hook 匹配就什么都不做', async () => {
    const { engine, runs } = setup({ personal: pre(['a'], 'cpp_.*') }, {})
    expect(await engine.preToolUse(call)).toEqual({})
    expect(runs).toHaveLength(0)
  })

  it('退出码 2 拦下，标准错误当原因', async () => {
    const { engine } = setup(
      { personal: pre(['a']) },
      { a: () => ({ exitCode: 2, stderr: 'P4 连接超时\n' }) }
    )
    expect(await engine.preToolUse(call)).toEqual({ decision: 'deny', reason: 'P4 连接超时' })
  })

  it('合并：有 deny 就拦，否则 ask 优先于 allow', async () => {
    const both = setup(
      { personal: pre(['a', 'b', 'c']) },
      {
        a: decision('allow'),
        b: decision('ask', { permissionDecisionReason: '动 Config 要问' }),
        c: () => ({})
      }
    )
    expect(await both.engine.preToolUse(call)).toEqual({
      decision: 'ask',
      reason: '动 Config 要问'
    })

    const denied = setup(
      { personal: pre(['a', 'b']) },
      { a: decision('allow'), b: decision('deny', { permissionDecisionReason: '禁写目录' }) }
    )
    expect(await denied.engine.preToolUse(call)).toEqual({ decision: 'deny', reason: '禁写目录' })
  })

  it('allow 加改参数一起交回，并各记一笔给时间线', async () => {
    const { engine, activities } = setup(
      { personal: pre(['a']) },
      { a: decision('allow', { updatedInput: { scope: 'list', assets: ['/Game/A'] } }) }
    )
    expect(await engine.preToolUse(call)).toEqual({
      decision: 'allow',
      updatedInput: { scope: 'list', assets: ['/Game/A'] }
    })
    expect(activities.map((activity) => activity.kind)).toEqual(['allow', 'updated'])
  })

  it('两条 hook 都改参数算冲突，拦下', async () => {
    const { engine } = setup(
      { personal: pre(['a', 'b']) },
      {
        a: decision('allow', { updatedInput: { scope: 'all' } }),
        b: json({
          hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { scope: 'list' } }
        })
      }
    )
    const outcome = await engine.preToolUse(call)
    expect(outcome.decision).toBe('deny')
    expect(outcome.reason).toContain('同时改了')
  })

  it('hook 出错默认放行，failClosed 时拦下', async () => {
    const crash = (): Partial<HookRunResult> => ({
      exitCode: 1,
      stderr: 'Traceback ...\nModuleNotFoundError: p4'
    })
    const open = setup({ personal: pre(['a']) }, { a: crash })
    expect(await open.engine.preToolUse(call)).toEqual({})
    expect(open.activities[0]).toMatchObject({ kind: 'error' })
    expect(open.activities[0].detail).toContain('ModuleNotFoundError')

    const closed = setup({ personal: pre([{ command: 'a', failClosed: true }]) }, { a: crash })
    expect((await closed.engine.preToolUse(call)).decision).toBe('deny')

    const slow = setup(
      { personal: pre([{ command: 'a', failClosed: true }]) },
      { a: () => ({ exitCode: null, timedOut: true }) }
    )
    const outcome = await slow.engine.preToolUse(call)
    expect(outcome.decision).toBe('deny')
    expect(outcome.reason).toContain('没结束')
  })

  it('标准输出不是 JSON（脚本打了日志）报错，不静默吞掉', async () => {
    const { engine, activities } = setup(
      { personal: pre(['a']) },
      { a: () => ({ stdout: 'checking out...' }) }
    )
    expect(await engine.preToolUse(call)).toEqual({})
    expect(activities[0].kind).toBe('error')
    expect(activities[0].detail).toContain('标准错误')
  })

  it('非法的 permissionDecision、hookEventName 对不上都算出错', async () => {
    const bad = setup({ personal: pre(['a']) }, { a: decision('maybe') })
    expect(await bad.engine.preToolUse(call)).toEqual({})
    expect(bad.activities[0].kind).toBe('error')

    const wrong = setup(
      { personal: pre(['a']) },
      {
        a: json({
          hookSpecificOutput: { hookEventName: 'PostToolUse', permissionDecision: 'deny' }
        })
      }
    )
    expect(await wrong.engine.preToolUse(call)).toEqual({})
  })

  it('工程 hook 信任了才跑，工作目录是工程根', async () => {
    const config = { personal: pre(['mine']), project: pre(['theirs']) }
    const untrusted = setup(config, {}, { trust: undefined })
    await untrusted.engine.preToolUse(call)
    expect(untrusted.runs.map((run) => run.command)).toEqual(['mine'])

    const denied = setup(config, {}, { trust: 'denied' })
    await denied.engine.preToolUse(call)
    expect(denied.runs.map((run) => run.command)).toEqual(['mine'])

    const trusted = setup(config, {}, { trust: 'trusted' })
    await trusted.engine.preToolUse(call)
    expect(trusted.runs.map((run) => [run.command, run.cwd])).toEqual([
      ['mine', USER_DATA],
      ['theirs', PROJECT]
    ])
  })
})

describe('PostToolUse / PostToolUseFailure', () => {
  const post = (event: string): unknown => ({
    hooks: { [event]: [{ hooks: [{ type: 'command', command: 'a' }] }] }
  })

  it('成功走 PostToolUse：additionalContext 标明来源接在结果后面', async () => {
    const { engine, runs } = setup(
      { personal: post('PostToolUse') },
      {
        a: json({
          hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: '编译通过' }
        })
      }
    )
    const notes = await engine.postToolUse({
      ...call,
      responseText: '已保存 3 个包',
      isError: false
    })
    expect(notes).toEqual(['（hook a：编译通过）'])
    expect(JSON.parse(runs[0].stdin).tool_response).toEqual({
      text: '已保存 3 个包',
      truncated: false
    })
  })

  it('失败只走 PostToolUseFailure，输入里是 error', async () => {
    const { engine, runs } = setup(
      { personal: post('PostToolUseFailure') },
      {
        a: () => ({ exitCode: 2, stderr: '换个路径再试' })
      }
    )
    expect(await engine.postToolUse({ ...call, responseText: 'ok', isError: false })).toEqual([])
    expect(runs).toHaveLength(0)

    const notes = await engine.postToolUse({ ...call, responseText: '文件只读', isError: true })
    expect(notes).toEqual(['（hook a：换个路径再试）'])
    expect(JSON.parse(runs[0].stdin)).toMatchObject({
      hook_event_name: 'PostToolUseFailure',
      error: '文件只读'
    })
  })

  it('顶层 decision=block 的 reason 也交给 agent', async () => {
    const { engine } = setup(
      { personal: post('PostToolUse') },
      { a: json({ decision: 'block', reason: '你还没汇报进度' }) }
    )
    expect(await engine.postToolUse({ ...call, responseText: '', isError: false })).toEqual([
      '（hook a：你还没汇报进度）'
    ])
  })
})
