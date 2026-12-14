/** @vitest-environment node */
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { run } from './cli.js'
import { MAX_ARGS_BYTES } from './toolArgs.js'
import { startFakeBox, type FakeBox, type FakeBoxOptions, type FakeTool } from './testServer.js'

const boxes: FakeBox[] = []
const dirs: string[] = []
const live = {
  connectionId: 'c1',
  projectPath: 'D:/Demo',
  projectName: 'Demo',
  engineVersion: '5.6'
}
const token = 'uebox-fixture'

afterEach(async () => {
  await Promise.all(boxes.splice(0).map((box) => box.close()))
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

async function start(
  tools: FakeTool[],
  options: Partial<FakeBoxOptions> = {}
): Promise<NodeJS.ProcessEnv> {
  const box = await startFakeBox({ token, tools, ...options })
  boxes.push(box)
  return { UEBOX_URL: box.url, UEBOX_TOKEN: token }
}

async function projectDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'uebox 项目-'))
  dirs.push(dir)
  await fs.writeFile(join(dir, 'Target.uproject'), '{}')
  return dir.replace(/\\/g, '/')
}

function health(connections: () => unknown[] = () => [live]): FakeTool {
  return {
    name: 'ue_session_health',
    meta: { namespace: 'ue.system', risk: 'safe' },
    handle: () => ({ content: [], structuredContent: { connections: connections() } })
  }
}

function fixture(): { tools: FakeTool[]; calls: unknown[] } {
  const calls: unknown[] = []
  const tools: FakeTool[] = [
    health(),
    {
      name: 'read',
      meta: { namespace: 'ue.actor', risk: 'safe', projectScoped: true },
      handle: (_, path) => {
        calls.push(['read', path])
        return { content: [], structuredContent: { count: 1, oldField: null } }
      }
    },
    {
      name: 'write',
      meta: { namespace: 'ue.actor', risk: 'mutating', projectScoped: true },
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string', minLength: 1 } },
        required: ['name']
      },
      handle: (args, path) => {
        calls.push(['write', path, args.name])
        return {
          content: [{ type: 'text', text: 'Floor_1' }],
          structuredContent: { name: 'Floor_1' }
        }
      }
    },
    {
      name: 'local',
      meta: { namespace: 'asset', risk: 'safe' },
      handle: (_, path) => {
        calls.push(['local', path])
        return { content: [{ type: 'text', text: 'text only' }] }
      }
    },
    {
      name: 'approval',
      meta: { namespace: 'ue.actor', risk: 'safe', requiresExplicitApproval: true },
      handle: () => {
        throw new Error('must never run')
      }
    }
  ]
  return { tools, calls }
}

const read = { name: 'read' }
const write = { name: 'write', args: { name: 'Floor' } }
const batch = (steps: unknown[], ...flags: string[]): string[] => [
  'tools',
  'batch',
  '--args',
  JSON.stringify({ steps }),
  '--json',
  ...flags
]

describe('外部客户端发现工具与蓝图影响范围', () => {
  it('按实时目录统计，旧版未声明回执能力时保留未知数', async () => {
    const { tools, calls } = fixture()
    tools[1].meta!.structuredResult = true
    tools[2].meta!.structuredResult = false
    const env = await start(tools)
    const result = await run(['tools', 'coverage', '--json'], env)
    const data = JSON.parse(result.stdout).data
    expect(data.totals).toEqual({
      total: 5,
      read: 3,
      write: 1,
      blocked: 1,
      structured: 1,
      unknownResult: 3
    })
    expect(data.namespaces).toContainEqual(
      expect.objectContaining({ namespace: 'ue.actor', total: 3, structured: 1 })
    )
    expect(calls).toEqual([])
  })
  it('按选定工程只读查询，不吞未完成警告', async () => {
    const { tools } = fixture()
    const handle = vi.fn(() => ({
      content: [],
      structuredContent: {
        scope: 'loaded_editor_direct_instances',
        total: 2,
        offset: 0,
        complete: false,
        instances: [{}],
        next_offset: 1
      }
    }))
    const env = await start([health(), { ...tools[1], name: 'blueprint_impact', handle }])
    const result = await run(
      ['blueprint', 'impact', '/Game/BP', '--limit', '1', '--properties', 'Angle, Hint', '--json'],
      env
    )
    expect(result.exitCode).toBe(0)
    expect(handle.mock.calls[0]).toEqual(
      expect.arrayContaining([
        { blueprint_path: '/Game/BP', limit: 1, properties: ['Angle', 'Hint'] },
        live.projectPath
      ])
    )
    expect(JSON.parse(result.stdout).warnings.join()).toContain('--offset 1')
  })
  it('拒绝无效过滤条件，不能误扫全图', async () => {
    for (const args of [
      ['BP'],
      ['--limit', '0'],
      ['--offset', '1.5'],
      ['--properties', 'a,A'],
      ['--properties', 'a,'],
      ['--allow-write']
    ]) {
      expect((await run(['blueprint', 'impact', ...args], {})).exitCode).toBe(2)
    }
    expect((await run(['tools', 'list', '--limit', '12'], {})).exitCode).toBe(2)
  })
})

describe('工具预检和批处理', () => {
  it('预检发现后续工具明确不提供结构化结果时，前面的写步骤也不运行', async () => {
    const { tools, calls } = fixture()
    tools[1].meta!.structuredResult = false
    const env = await start(tools)
    const result = await run(
      batch([write, { ...read, expect: { count: 1 } }], '--allow-write'),
      env
    )
    expect(result.exitCode).toBe(2)
    expect(JSON.parse(result.stdout).error.batch).toMatchObject({
      phase: 'preflight',
      stoppedAt: 2,
      completed: 0
    })
    expect(calls).toEqual([])
  })
  it('随 CLI 提供的只读示例按顺序读选择和最近五条撤销记录', async () => {
    const { tools, calls } = fixture()
    const selection = { ...tools[1], name: 'ue_get_selection' }
    const history: FakeTool = {
      ...tools[1],
      name: 'ue_undo_history',
      inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
      handle: (args) => {
        calls.push(['history', args.limit])
        return { content: [] }
      }
    }
    const env = await start([health(), selection, history])
    const plan = await fs.readFile(
      new URL('../skills/uebox/assets/inspect.json', import.meta.url),
      'utf8'
    )
    const result = await run(['tools', 'batch', '--args', plan], env)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('[2] ue_undo_history')
    expect(calls).toEqual([
      ['read', live.projectPath],
      ['history', 5]
    ])
  })

  it('总期限耗尽后不再发下一步的写请求', async () => {
    const { tools, calls } = fixture()
    const env = await start(tools)
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now')
    tools[1].handle = () => {
      clock.mockReturnValue(now + 10_000)
      return { content: [] }
    }
    try {
      const result = await run(batch([read, write], '--allow-write', '--timeout', '5'), env)
      expect(result.exitCode).toBe(7)
      expect(JSON.parse(result.stdout).error.batch).toMatchObject({ stoppedAt: 2, completed: 1 })
      expect(calls).toEqual([])
    } finally {
      clock.mockRestore()
    }
  })

  it('可发现受限工具及原因，--all 没有打开写权限', async () => {
    const { tools } = fixture()
    const env = await start(tools)
    const args = ['tools', 'list', '--all', '--namespace', 'ue.actor']
    const data = JSON.parse((await run([...args, '--json'], env)).stdout).data
    expect(data.tools).toMatchObject([
      { name: 'read', access: 'read', callable: true },
      { name: 'write', access: 'write', callable: false },
      {
        name: 'approval',
        access: 'blocked',
        callable: false,
        reason: expect.stringContaining('批准')
      }
    ])
    expect((await run(args, env)).stdout).toContain('[受限]')
  })

  it('预检可查看写权限需求，不发业务调用，不回显输入', async () => {
    const { tools, calls } = fixture()
    const env = await start(tools)
    for (const args of [
      ['tools', 'call', 'write', '--json', '--args', JSON.stringify(write.args)],
      batch([read, write], '--allow-write')
    ]) {
      const result = await run([...args, '--dry-run'], env)
      expect(JSON.parse(result.stdout)).toMatchObject({
        ok: true,
        project: { path: 'D:/Demo' },
        data: { dryRun: true, requiresAllowWrite: true }
      })
      expect(result.stdout).not.toContain('Floor')
    }
    expect(calls).toEqual([])
  })

  it.each([
    [write, [], 6],
    [{ name: 'write' }, ['--allow-write'], 2],
    [{ name: 'write', args: { name: 4 } }, ['--allow-write'], 2],
    [{ name: 'approval' }, ['--allow-write', '--dry-run'], 6],
    [{ name: 'task' }, ['--allow-write'], 6],
    [{ name: 'unknown' }, [], 6],
    [{ name: 'ue_session_health', args: { relaunch_crashed_editor: true } }, [], 6]
  ] as const)('第 2 步不合法，第一步也不会执行 %j', async (step, flags, code) => {
    const { tools, calls } = fixture()
    const env = await start([...tools, { ...tools[2], name: 'task' }])
    const result = await run(batch([read, step], ...flags), env)
    expect(result.exitCode).toBe(code)
    expect(JSON.parse(result.stdout).error).toMatchObject({
      execution: 'not_started',
      batch: { completed: 0, phase: 'preflight', stoppedAt: 2, results: [] }
    })
    expect(calls).toEqual([])
  })

  it('标准输入整批共用一份清单和目标，非工程工具不带路径，回执跟随引擎', async () => {
    const { tools, calls } = fixture()
    const onList = vi.fn()
    const env = await start(tools, { onList })
    const steps = [{ ...read, expect: { count: 1, oldField: null } }, { name: 'local' }, write]
    const result = await run(
      ['tools', 'batch', '--args-file', '-', '--allow-write', '--json'],
      env,
      {
        readStdin: async () => '\uFEFF' + JSON.stringify({ steps })
      }
    )
    expect(result.exitCode).toBe(0)
    expect(onList).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([
      ['read', live.projectPath],
      ['local', undefined],
      ['write', live.projectPath, 'Floor']
    ])
    expect(JSON.parse(result.stdout).data).toMatchObject({
      completed: 3,
      results: [{ name: 'read' }, { structured: null }, { structured: { name: 'Floor_1' } }]
    })
  })

  it.each([{ count: 0 }, { missing: null }, { oldField: 0 }])(
    '回读不符立即停，不能把缺失当成 null 或 0 %j',
    async (expected) => {
      const { tools, calls } = fixture()
      const env = await start(tools)
      const result = await run(batch([{ ...read, expect: expected }, write], '--allow-write'), env)
      expect(result.exitCode).toBe(8)
      expect(JSON.parse(result.stdout).error.batch).toMatchObject({
        phase: 'expect',
        completed: 0,
        stoppedAt: 1,
        skipped: 1,
        results: [{ structured: { count: 1 } }]
      })
      expect(calls).toEqual([['read', live.projectPath]])
    }
  )

  it.each([
    ['ENGINE_TIMEOUT', 7, 'unknown'],
    ['TOOL_FAILED', 8, 'failed'],
    ['PROJECT_NOT_CONNECTED', 5, 'failed']
  ])(
    '执行中断 %s 保留先前回执和实际失败原因，不自动重试',
    async (errorCode, exitCode, execution) => {
      const { tools, calls } = fixture()
      const handle = vi.fn(() => ({
        isError: true,
        _meta: { unrealBox: { errorCode } },
        content: [{ type: 'text', text: 'engine diagnostic' }]
      }))
      const env = await start([...tools, { ...tools[1], name: 'fail', handle }])
      const result = await run(batch([write, { name: 'fail' }, read], '--allow-write'), env)
      expect(handle).toHaveBeenCalledTimes(1)
      expect(result.exitCode).toBe(exitCode)
      const envelope = JSON.parse(result.stdout)
      expect(envelope).not.toHaveProperty('data')
      expect(envelope.error).toMatchObject({
        execution,
        message: expect.stringContaining('engine diagnostic'),
        batch: {
          phase: 'call',
          completed: 1,
          stoppedAt: 2,
          skipped: 1,
          results: [{ structured: { name: 'Floor_1' } }]
        }
      })
      expect(calls).toHaveLength(1)
    }
  )

  it('仅本地工具不要求工程，重名工具清单不用于权限判定', async () => {
    const { tools } = fixture()
    const env = await start([tools[3]])
    expect((await run(batch([{ name: 'local' }]), env)).exitCode).toBe(0)
    const duplicate = await start([...tools, { ...tools[2], name: 'read' }])
    expect((await run(batch([read]), duplicate)).exitCode).toBe(4)
  })
})

describe('工程和参数边界', () => {
  it('帮助和版本也能输出单个 JSON 对象，无需连接', async () => {
    for (const field of ['help', 'version']) {
      const result = await run([`--${field}`, '--json'], {})
      expect(JSON.parse(result.stdout).data[field]).toBeTruthy()
      expect(result.stdout.trimEnd().split('\n')).toHaveLength(1)
    }
  })
  it('等待指定工程，忽略先连上的其他工程', async () => {
    const path = await projectDir()
    let polls = 0
    const env = await start([
      health(() =>
        ++polls === 1 ? [live] : [live, { ...live, projectPath: path, connectionId: 'c2' }]
      )
    ])
    const result = await run(
      ['projects', 'wait', '--project', path, '--timeout', '3', '--json'],
      env
    )
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: true,
      project: { path },
      data: { source: 'explicit', connectionId: 'c2', engineVersion: '5.6' }
    })
  })

  it('等不到目标给超时，歧义直接停止，doctor 点名离线目标不报成功', async () => {
    const env = await start([health(() => [])])
    const timeout = await run(['projects', 'wait', '--timeout', '1', '--json'], env)
    expect(timeout.exitCode).toBe(7)
    expect(JSON.parse(timeout.stdout).error.execution).toBe('not_started')
    const ambiguous = await start([health(() => [live, live])])
    expect((await run(['projects', 'wait'], ambiguous)).exitCode).toBe(5)
    expect((await run(['doctor', '--project', await projectDir()], ambiguous)).exitCode).toBe(5)
  })

  it('不完整的清单、缺少定向或结构化能力时不改发给唯一剩下的工程', async () => {
    const { tools, calls } = fixture()
    for (const env of [
      await start(tools, { projectTargeting: false }),
      await start(tools, { publicResults: false }),
      await start([health(() => [live, { ...live, projectPath: '' }]), ...tools.slice(1)])
    ]) {
      expect((await run(batch([write], '--allow-write'), env)).exitCode).toBe(4)
    }
    expect(calls).toEqual([])
  })

  it('非法计划和易误用的选项在连接前返回唯一 JSON', async () => {
    for (const args of [
      batch([]),
      batch(Array(65).fill(read)),
      batch([{ ...read, allowWrite: true }]),
      batch([{ ...read, project: 'x' }]),
      batch([{ ...read, args: [] }]),
      batch([{ ...read, expect: {} }]),
      ['tools', 'call', 'read', '--project='],
      ['tools', 'call', 'read', '--project', 'a', '--project', 'b'],
      ['tools', 'call', 'read', '--name', 'write'],
      ['tools', 'call', 'read', 'extra'],
      ['tools', 'call', 'write', '--all'],
      ['skills', 'add', 'thing', '--dry-run'],
      ['ask', 'hello', '--prompt-file', '-'],
      ['ask', 'hello', '--namespace', 'asset,'],
      ['doctor', '--timeout', '0.5'],
      ['doctor', '--bad-option'],
      ['doctor', '--project']
    ]) {
      const result = await run(['--json', ...args], { UEBOX_URL: 'bad' })
      expect(result.exitCode, args.join(' ')).toBe(2)
      expect(JSON.parse(result.stdout).error.code).toBe('INVALID_ARGUMENT')
      expect(result.stderr).toBe('')
    }
  })

  it('拒绝超过上限的多字节标准输入和文件', async () => {
    const input = '文'.repeat(Math.ceil(MAX_ARGS_BYTES / 3))
    const file = join(await projectDir(), 'prompt.txt')
    await fs.writeFile(file, input)
    for (const path of ['-', file]) {
      const result = await run(
        ['ask', '--prompt-file', path, '--json'],
        {},
        { readStdin: async () => input }
      )
      expect(result.exitCode).toBe(2)
      expect(JSON.parse(result.stdout).error.message).toContain('超过')
    }
  })
})
