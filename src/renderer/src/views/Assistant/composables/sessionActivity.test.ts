import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@renderer/store/modules/chatMessages'
import { basenameOf, collectSessionActivity } from './sessionActivity'

function toolResult(
  toolName: string,
  result: unknown
): NonNullable<ChatMessage['agentProcess']>[number] {
  return { type: 'tool-result', data: { toolName, result } } as unknown as NonNullable<
    ChatMessage['agentProcess']
  >[number]
}

function reply(agentProcess: NonNullable<ChatMessage['agentProcess']>): ChatMessage {
  return {
    id: Math.random().toString(),
    role: 'assistant',
    content: '',
    agentProcess
  } as unknown as ChatMessage
}

const user = { id: 'u', role: 'user', content: '做个门' } as unknown as ChatMessage

describe('collectSessionActivity', () => {
  it('计划取最近一条带计划的回复；最后一条回复没有计划时不算正在跑的那份', () => {
    const plan = [
      { content: '读蓝图', status: 'completed' },
      { content: '改按键', status: 'in_progress' }
    ]
    const withPlan = reply([toolResult('update_plan', { items: plan })])
    const later = reply([])

    const latest = collectSessionActivity([user, withPlan])
    expect(latest.plan).toEqual(plan)
    expect(latest.planIsLatest).toBe(true)

    const older = collectSessionActivity([user, withPlan, user, later])
    expect(older.plan).toEqual(plan)
    expect(older.planIsLatest).toBe(false)
  })

  it('没有回复时什么都没有', () => {
    const empty = collectSessionActivity([user])
    expect(empty).toEqual({
      plan: [],
      planIsLatest: false,
      changes: [],
      fileDiffs: [],
      outputs: []
    })
  })

  it('产出跨回复合并去重', () => {
    const image = toolResult('generate_image', {
      success: true,
      image_paths: ['D:\\out\\门把手 贴图.png']
    })
    const activity = collectSessionActivity([reply([image]), reply([image])])
    // 显示地址还原成能打开的本地路径（中文、空格都要还原）
    expect(activity.outputs).toEqual([{ path: 'D:/out/门把手 贴图.png', kind: 'image' }])
  })
})

describe('basenameOf', () => {
  it('两种分隔符都认', () => {
    expect(basenameOf('H:\\Proj\\Config\\DefaultInput.ini')).toBe('DefaultInput.ini')
    expect(basenameOf('/Game/Doors/BP_Door')).toBe('BP_Door')
  })
})
