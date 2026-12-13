/**
 * 活动面板的计划、改动、产出三块：把整条对话的回复汇总成一份。
 *
 * 每条回复下面本来就有自己那一轮的计划、改动、产出（`AIBubble.vue`），面板这份是
 * 整条对话的合计，长对话里不用往回翻。收集规则全部复用回复里那几个函数，不另写一套：
 * 两边口径一不一样，用户一眼就能看出来。
 */

import type { ChatMessage } from '@renderer/store/modules/chatMessages'
import type { PlanItem } from '@core/shared/agentTurnReport'
import { fileChangesInResult, mergeFileChanges, type FileChange } from '@core/shared/fileChange'
import { readLatestPlan } from './agentTurnReport'
import { groupChanges, type ChangeGroup } from './changeSummary'
import {
  collectGeneratedMediaFromAgentArtifacts,
  collectGeneratedMusic
} from './agentGeneratedMedia'

export interface SessionOutput {
  path: string
  kind: 'image' | 'video' | 'model' | 'audio'
}

export interface SessionActivity {
  /** 最近一条带计划的回复里的那份计划；没有就是空数组 */
  plan: PlanItem[]
  /** 那份计划是不是最后一条回复的（正在跑的那一轮） */
  planIsLatest: boolean
  changes: ChangeGroup[]
  /** 磁盘文件的逐次改动，点开改动审阅要用 */
  fileDiffs: FileChange[]
  outputs: SessionOutput[]
}

function parseResult(item: { data?: { changes?: unknown; result?: unknown } }): unknown {
  // 失败的 task：result 是错误文本，子任务写下的清单在 changes 上（同 AIBubble）
  let result: unknown = item.data?.changes ? { changes: item.data.changes } : item.data?.result
  if (typeof result === 'string') {
    try {
      result = JSON.parse(result)
    } catch {
      return undefined
    }
  }
  return result
}

export function collectSessionActivity(messages: readonly ChatMessage[]): SessionActivity {
  const replies = messages.filter((message) => message.role === 'assistant')

  let plan: PlanItem[] = []
  let planIsLatest = false
  for (let i = replies.length - 1; i >= 0; i--) {
    const items = readLatestPlan(replies[i].agentProcess)
    if (items.length) {
      plan = items
      planIsLatest = i === replies.length - 1
      break
    }
  }

  const changes = groupChanges(replies.flatMap((reply) => reply.responseMetadata?.changes ?? []))

  const diffs: FileChange[] = []
  for (const reply of replies) {
    for (const item of reply.agentProcess ?? []) {
      if (item.type !== 'tool-result') continue
      const data = item.data as
        | { toolName?: string; isError?: boolean; changes?: unknown; result?: unknown }
        | undefined
      const result = parseResult({ data })
      if (result === undefined) continue
      diffs.push(...fileChangesInResult(result, data?.toolName, data?.isError === true))
    }
  }

  const outputs: SessionOutput[] = []
  const seen = new Set<string>()
  const add = (source: string, kind: SessionOutput['kind']): void => {
    // 收集函数给的是显示用的 local-resource:// 地址，面板要的是能打开的本地路径
    const path = toLocalPath(source)
    if (seen.has(path)) return
    seen.add(path)
    outputs.push({ path, kind })
  }
  for (const reply of replies) {
    const source = { toolResults: reply.toolResults, agentProcess: reply.agentProcess }
    const media = collectGeneratedMediaFromAgentArtifacts(source)
    media.images.forEach((path) => add(path, 'image'))
    media.videos.forEach((path) => add(path, 'video'))
    media.models.forEach((path) => add(path, 'model'))
    collectGeneratedMusic(source).forEach((track) => add(track.path, 'audio'))
  }

  return { plan, planIsLatest, changes, fileDiffs: mergeFileChanges(diffs), outputs }
}

/**
 * 显示地址 → 本地路径。`toLocalResourceUrl` 的反方向：local-resource:// 和 file://
 * 还原成路径，网址原样返回。
 */
export function toLocalPath(url: string): string {
  const match = /^(local-resource|file):\/{2,3}(.*)$/i.exec(url)
  if (!match) return url
  const rest = match[2]
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
    .join('/')
  // 盘符开头的是 Windows 路径；其余按 POSIX 绝对路径还原
  return /^[A-Za-z]:/.test(rest) ? rest : `/${rest}`
}

/** 文件名，路径分隔符两种都认 */
export function basenameOf(path: string): string {
  return path.split(/[\\/]/).pop() || path
}
