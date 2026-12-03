/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }))

import { hookActivityNotice } from './hookUi'

describe('hookActivityNotice', () => {
  const base = { event: 'PreToolUse' as const, label: 'p4_checkout', origin: 'project' as const }

  it('拦下、出错是 warning，写清是哪个 hook 对哪个工具', () => {
    expect(
      hookActivityNotice({ ...base, kind: 'deny', toolName: 'ue_save', detail: 'P4 连接超时' })
    ).toEqual({ message: 'Hook p4_checkout 拦下了 ue_save：P4 连接超时', level: 'warning' })
    expect(hookActivityNotice({ ...base, kind: 'error', detail: '退出码 1' }).level).toBe('warning')
  })

  it('批准、改参数、补话是 info', () => {
    expect(hookActivityNotice({ ...base, kind: 'allow', toolName: 'ue_save' })).toEqual({
      message: 'Hook p4_checkout 批准了 ue_save',
      level: 'info'
    })
    expect(hookActivityNotice({ ...base, kind: 'updated', toolName: 'ue_save' }).level).toBe('info')
  })

  it('界面是英文就用英文', () => {
    expect(
      hookActivityNotice(
        { ...base, kind: 'deny', toolName: 'ue_save', detail: 'P4 offline' },
        'en-US'
      ).message
    ).toBe('Hook p4_checkout blocked ue_save: P4 offline')
  })
})

describe('hookActivityNotice · 会话类事件', () => {
  it('没有工具时说「这条消息」，Stop 说「要求继续」', () => {
    expect(
      hookActivityNotice({
        event: 'UserPromptSubmit',
        label: 'guard',
        origin: 'personal',
        kind: 'deny',
        detail: '下班了'
      }).message
    ).toBe('Hook guard 拦下了 这条消息：下班了')
    expect(
      hookActivityNotice({
        event: 'Stop',
        label: 'ci',
        origin: 'project',
        kind: 'continue',
        detail: '还没编译'
      }).message
    ).toBe('Hook ci 要求继续：还没编译')
    expect(
      hookActivityNotice({
        event: 'SessionStart',
        label: 'env',
        origin: 'personal',
        kind: 'context'
      }).message
    ).toBe('Hook env 补了一段说明')
  })
})
