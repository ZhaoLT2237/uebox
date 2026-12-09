/** @vitest-environment node */
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createModels } from '@earendil-works/pi-ai'
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall
} from '@earendil-works/pi-ai/providers/faux'
import { z } from 'zod'
import type { StreamFn } from '@earendil-works/pi-agent-core'
import { defineTool } from '../tools/defineTool'

const userData = vi.hoisted(() => ({ dir: '' }))
const resolveModel = vi.hoisted(() => vi.fn())
const buildTools = vi.hoisted(() => vi.fn(() => [] as unknown[]))
const runHook = vi.hoisted(() => vi.fn())
vi.mock('./streamFn', () => ({ resolveAgentModel: resolveModel }))
vi.mock('../tools/registry', () => ({ buildAllTools: buildTools }))
vi.mock('../tools/builtin/browser', () => ({ createBrowserTools: () => [] }))
vi.mock('../capabilities/skills', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../capabilities/skills')>()),
  applySkillLearningMode: (skills: unknown[]) => skills,
  discoverEnabledSkills: async () => [],
  buildSkillsSection: () => '',
  buildSkillLearningSection: () => ''
}))
vi.mock('../../appSettingsManager', () => ({
  appSettingsManager: { getSettings: () => ({ agentToolSearchEnabled: false }) }
}))
vi.mock('electron', () => ({ app: { getPath: () => userData.dir } }))
vi.mock('../capabilities/hooks/runner', () => ({ runHookCommand: runHook }))
vi.mock('./compactionCheckpoint', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./compactionCheckpoint')>()),
  loadCheckpoint: async () => null
}))

import { createUnrealAgent } from './createAgent'
import { MAX_IDENTICAL_FAILURES } from './loopBreaker'

const faux = fauxProvider({ tokensPerSecond: 100000 })
const models = createModels()
models.setProvider(faux.provider)
const write = vi.fn(async () => ({ text: 'written' }))

beforeEach(() => {
  userData.dir = mkdtempSync(join(tmpdir(), 'hook-breaker-'))
  writeFileSync(
    join(userData.dir, 'hooks.json'),
    JSON.stringify({
      hooks: {
        PreToolUse: [
          { matcher: 'write_state', hooks: [{ type: 'command', command: 'node deny.js' }] }
        ]
      }
    })
  )
  runHook.mockReset()
  runHook.mockResolvedValue({
    exitCode: 2,
    stdout: '',
    stderr: '这个目录不许写',
    timedOut: false,
    aborted: false,
    truncated: false
  })
  write.mockClear()
  buildTools.mockReturnValue([
    defineTool({
      name: 'write_state',
      namespace: 'ue.material',
      risk: 'mutating',
      description: '修改材质',
      input: z.object({ path: z.string() }),
      execute: write
    })
  ])
  resolveModel.mockResolvedValue({
    selection: {
      providerId: 'faux',
      modelId: faux.getModel().id,
      role: 'agent',
      model: faux.getModel()
    },
    models,
    summaryModel: faux.getModel(),
    streamFn: ((model, context, options) =>
      models.streamSimple(model, context, options)) as StreamFn
  })
})

describe('hook 拦下的调用计入熔断', () => {
  it('同一组参数被 hook 拦到上限后由熔断接手，不再跑 hook', async () => {
    const { agent } = await createUnrealAgent({
      sessionId: 'hook-breaker',
      ueConnected: true,
      skills: []
    })
    const attempts = MAX_IDENTICAL_FAILURES + 2
    faux.setResponses([
      ...Array.from({ length: attempts }, (_, i) =>
        fauxAssistantMessage([fauxToolCall('write_state', { path: '/Game/A' }, { id: `w${i}` })])
      ),
      fauxAssistantMessage('done')
    ])
    await agent.prompt('改材质')

    expect(write).not.toHaveBeenCalled()
    expect(runHook).toHaveBeenCalledTimes(MAX_IDENTICAL_FAILURES)
    const results = agent.state.messages
      .filter((m) => m.role === 'toolResult')
      .map((m) => JSON.stringify(m.content))
    expect(results).toHaveLength(attempts)
    expect(results[0]).toContain('这个目录不许写')
    expect(results[MAX_IDENTICAL_FAILURES]).toContain('不要再用这组参数重试')
  })
})
