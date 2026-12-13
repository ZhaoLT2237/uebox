/**
 * 渲染层写进用户消息的那几块，主进程的上下文构成要认得出来。
 *
 * 标记收在 `shared/contextMarkers.ts`，写入方和识别方都从那里取；这里拿写入方的真实
 * 产出喂给主进程的识别函数，改了一边忘了另一边就会红。主进程那几个写入方的往返测试在
 * `main/agent-v3/core/contextComposition.test.ts`。
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

import { splitUserText } from '@core/main/agent-v3/core/contextComposition'
import { estimateTokens } from '@core/shared/tokenBudget'

import { buildLibraryContextMessage } from './libraryChatContext'
import { mergeTurnContext } from './turnAttachments'
import { buildUEProjectContextForProject } from './ueProjectContext'

const USER_WORDS = '帮我把门做成走近自动打开'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('渲染层的块在主进程认得出来', () => {
  it('库详情页的上下文 → 其他', () => {
    const block = buildLibraryContextMessage({
      library: 'blueprint',
      entryId: 'bp-1',
      entryName: '自动门',
      overview: '一个 Actor 蓝图\n\n带两个组件',
      selectedNodes: [{ label: '打印字符串', code: 'PrintString' }]
    })!.content
    const split = splitUserText(`${block}\n\n${USER_WORDS}`)
    expect(split.injected.other).toBe(estimateTokens(block))
    expect(split.messages).toBe(estimateTokens(USER_WORDS))
  })

  it('当前 UE 工程的上下文 → 其他', async () => {
    vi.stubGlobal('window', {
      api: {
        websocket: {
          call: vi.fn(async () => ({
            success: true,
            result: { projectName: 'MyGame', engineVersion: '5.5', projectPath: 'D:/G/MyGame' }
          }))
        }
      }
    })
    const result = await buildUEProjectContextForProject({
      connectionId: 'c1',
      projectName: 'MyGame'
    })
    const block = result.contextMessage!.content
    const split = splitUserText(`${block}\n\n${USER_WORDS}`)
    expect(split.injected.other).toBe(estimateTokens(block))
    expect(split.messages).toBe(estimateTokens(USER_WORDS))
  })

  it('附件正文 → 附件；没有结尾标记，最后一段算用户的话', () => {
    const merged = mergeTurnContext(USER_WORDS, ['### 文件：a.xlsx\n\n| a | b |\n|---|---|'])
    expect(typeof merged).toBe('string')
    const split = splitUserText(merged as string)
    expect(split.injected.attachments).toBeGreaterThan(0)
    expect(split.messages).toBe(estimateTokens(USER_WORDS))
  })
})
