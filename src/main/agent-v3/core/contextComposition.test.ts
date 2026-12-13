import { tmpdir } from 'node:os'

import type { Context, Message, Tool } from '@earendil-works/pi-ai'
import { describe, expect, it, vi } from 'vitest'

import {
  COMPACTION_SUMMARY_FOOTER,
  COMPACTION_SUMMARY_HEADER,
  ENVIRONMENT_BLOCK,
  LIBRARY_CONTEXT_CLOSING,
  LIBRARY_CONTEXT_PREFIX,
  PM_CONTRACT_BLOCK,
  TEAM_NOTES_FOR_YOU,
  TURN_ATTACHMENTS_HEADER,
  UE_PROJECT_CONTEXT_CLOSING,
  UE_PROJECT_CONTEXT_PREFIX
} from '../../../shared/contextMarkers'
import type { InjectedKey } from '../../../shared/contextComposition'
import { estimateTokens } from '../../../shared/tokenBudget'

// 写入方里有几个顺手引了 electron / 服务层，测试里不需要它们真的在
vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
vi.mock('../../services', () => ({ serviceManager: {} }))
vi.mock('../../ai/store', () => ({ readSettings: vi.fn() }))
vi.mock('../../services/objectStorage/objectStorageService', () => ({
  isObjectStorageReady: vi.fn(),
  uploadMediaFile: vi.fn(),
  isObjectRemoved: vi.fn(),
  mediaUrlFor: vi.fn()
}))

const {
  IMAGE_TOKENS,
  measureContextComposition,
  splitSystemPrompt,
  splitToolDefinitions,
  splitUserText
} = await import('./contextComposition')
const { formatRuntimeEnvelope } = await import('./runtimeEnvelope')
const { formatHookContexts } = await import('../capabilities/hooks/engine')
const { formatUserDismissals } = await import('./team/dismissal')
const { formatBoardCarryOver, buildBoardNudge } = await import('./team/boardRecap')
const { buildCrashNotice } = await import('./team/editorWatch')
const { renderLiveMail } = await import('./team/teamLive')
const { buildTeamNudge } = await import('./team/teamSession')
const { buildProducerBrief } = await import('./team/teamPrompt')
const { formatEditorSnapshotBlock } = await import('./editorSnapshot')
const { formatAttachmentBlock } = await import('./promptAttachments')
const { describePromptMedia, mediaRefText } = await import('./promptMedia')
const { buildContinuationPrompt } = await import('./goalLoop')
const { createStopHookListener } = await import('./stopHook')
const { buildSkillsSection } = await import('../capabilities/skills')
const { buildUserInstructionsSection } = await import('../capabilities/userInstructions')
const { buildMcpSection } = await import('../capabilities/mcp/promptSection')
const { buildNotebookChatV2ContextMessage } = await import(
  '../../sqliteDataBase/services/notebookChatV2Service'
)

const USER_WORDS = '帮我把门做成走近自动打开'

// ---------------------------------------------------------------------------
// 每个写入方产出的块
// ---------------------------------------------------------------------------

const runtimeStatus = formatRuntimeEnvelope({
  runtimeScopeId: 'rt-abc123',
  observedAt: '2026-12-13 10:00:00 UTC+08:00 (Saturday)',
  engineLink: 'target'
})
const hookBlock = formatHookContexts([
  { label: 'personal UserPromptSubmit', text: '记得先跑测试' },
  { label: 'project SessionStart', text: '工程用 UE 5.5' }
])
const dismissals = formatUserDismissals([
  {
    name: '程序',
    reason: '太慢',
    handover: { tasks: ['t1'] }
  } as unknown as Parameters<typeof formatUserDismissals>[0][number]
])
const board = formatBoardCarryOver(
  [{ id: 't1', title: '做门', status: 'blocked', updatedAt: 0 }],
  60_000
)
// `<pm_contract>` 是 `ipc/agentV3Team.ts` 里内联拼的（那个模块拖着整个 IPC 层），照它的写法拼
const pmContract = `${PM_CONTRACT_BLOCK.open}\nUnreal Box note, not the user: the confirmation sheet and stage results as they stand now.\n确认单：做一扇门\n${PM_CONTRACT_BLOCK.close}`
const snapshot = formatEditorSnapshotBlock({
  capturedAt: '2026-12-13T02:00:00.000Z',
  project: { projectName: 'MyGame', projectPath: 'D:/Games/MyGame', connectionId: 'c1' },
  focus: {}
} as Parameters<typeof formatEditorSnapshotBlock>[0])
const attachments = formatAttachmentBlock([{ path: 'C:/tmp/a.png', mimeType: 'image/png' }])
const media = describePromptMedia(
  [{ filePath: 'C:/v/clip.mp4', fileName: 'clip.mp4', kind: 'video' }],
  new Set()
)
const knowledge = buildNotebookChatV2ContextMessage(
  [{ title: '门的蓝图', content: '触发盒 + Timeline\n\n第二段' } as never],
  { notebookTitle: '关卡笔记' }
)!.content as string
// 渲染层那几个写入方（UE 工程、库详情页、附件正文）的往返测试在渲染层：
// `views/Assistant/composables/contextMarkers.roundtrip.test.ts`。这里照它们的写法拼一份，
// 只用来测「按真实顺序拼成一整段」
const ueProject = `${UE_PROJECT_CONTEXT_PREFIX}MyGame】\n工程名：MyGame\n引擎：5.5\n\n${UE_PROJECT_CONTEXT_CLOSING}`
const library = `${LIBRARY_CONTEXT_PREFIX}蓝图库里看一个条目，下面这些是他屏幕上的东西。\n\n条目：「自动门」\n\n${LIBRARY_CONTEXT_CLOSING}`
const turnFiles = `${TURN_ATTACHMENTS_HEADER}\n\n# 表格\n\n| a | b |\n\n${USER_WORDS}`

describe('往返：每个写入方的块都认得出来', () => {
  const blocks: [string, string, InjectedKey][] = [
    ['运行状态信封', runtimeStatus, 'runtimeStatus'],
    ['hook 补话', hookBlock, 'hook'],
    ['辞退通知', dismissals, 'team'],
    ['任务板旧账', board, 'team'],
    ['确认单', pmContract, 'team'],
    ['编辑器快照', snapshot, 'editorSnapshot'],
    ['贴图路径', attachments, 'attachments'],
    ['音视频', media, 'attachments'],
    ['知识库', knowledge, 'knowledge']
  ]

  for (const [label, block, key] of blocks) {
    it(`${label} → ${key}`, () => {
      expect(block.length).toBeGreaterThan(0)
      const split = splitUserText(`${block}\n\n${USER_WORDS}`)
      expect(split.injected[key]).toBe(estimateTokens(block))
      expect(split.messages).toBe(estimateTokens(USER_WORDS))
    })
  }

  it('主进程按真实顺序拼的整段：各块各归各位，剩下的是用户的话', () => {
    const rendererText = [knowledge, ueProject, library, turnFiles].join('\n\n')
    const mainText = [hookBlock, board, snapshot, attachments, media, rendererText].join('\n\n')
    const split = splitUserText(`${runtimeStatus}\n\n${mainText}`)
    expect(Object.keys(split.injected).sort()).toEqual(
      [
        'attachments',
        'editorSnapshot',
        'hook',
        'knowledge',
        'other',
        'runtimeStatus',
        'team'
      ].sort()
    )
    expect(split.messages).toBe(estimateTokens(USER_WORDS))
  })

  const followUps: [string, string, InjectedKey][] = [
    ['目标复核', buildContinuationPrompt('做一扇门', '门不会开', 2), 'other'],
    [
      '任务板提醒',
      buildBoardNudge([{ id: 't1', title: '做门', status: 'doing', updatedAt: 0 }], 1),
      'team'
    ],
    ['交付提醒', buildTeamNudge({ objective: '塔防', verdict: 'fail' } as never), 'team'],
    ['编辑器崩溃', buildCrashNotice({ kind: 'crashed', projectDir: 'D:/G', reason: null }), 'team'],
    [
      '队友来信',
      renderLiveMail({ id: 'm7', from: '美术', to: '制作人', text: '画好了', at: 0 }),
      'team'
    ],
    ['给你的留言', `${TEAM_NOTES_FOR_YOU}\n- 美术：画好了`, 'team']
  ]

  for (const [label, text, key] of followUps) {
    it(`自动插进来的「${label}」整条算附带内容`, () => {
      const split = splitUserText(text)
      expect(split.messages).toBe(0)
      expect(split.injected[key]).toBe(estimateTokens(text))
    })
  }

  for (const origin of ['personal', 'project'] as const) {
    it(`Stop hook 续跑（${origin}）整条算 hook`, async () => {
      const queued: { content: string }[] = []
      const listener = createStopHookListener({
        hooks: { stop: async () => ({ continueReason: '再跑一次测试', origin }) },
        hasQueued: () => false,
        followUp: (message) => queued.push(message as unknown as { content: string }),
        state: { active: false }
      })
      await listener({
        type: 'turn_end',
        toolResults: [],
        message: { role: 'assistant', content: [], stopReason: 'stop' }
      } as never)
      const text = queued[0]!.content
      expect(splitUserText(text)).toEqual({ messages: 0, injected: { hook: estimateTokens(text) } })
    })
  }
})

describe('splitUserText 的边界', () => {
  it('压缩摘要整条算消息，里面转述的标记不切', () => {
    const summary = `${COMPACTION_SUMMARY_HEADER}\n\n之前 ${runtimeStatus} 里写着已连接\n\n${COMPACTION_SUMMARY_FOOTER}`
    const split = splitUserText(summary)
    expect(split.injected).toEqual({})
    expect(split.messages).toBe(estimateTokens(summary))
  })

  it('句中提到标记不算块', () => {
    const text = '我在说 <runtime-status> 这个东西</runtime-status>'
    expect(splitUserText(text)).toEqual({ messages: estimateTokens(text), injected: {} })
  })

  it('只有开头没有结尾的块认不出来，留在消息里', () => {
    const text = '<attachments>\n半截'
    expect(splitUserText(text).injected).toEqual({})
  })

  it('知识库缺了结尾句就不认', () => {
    const text = '【相关知识库上下文 - x】\n内容'
    expect(splitUserText(text).injected).toEqual({})
  })
})

// ---------------------------------------------------------------------------
// 系统提示词
// ---------------------------------------------------------------------------

const skillsSection = buildSkillsSection([
  { name: 'ue-door', description: '做门。Use when 用户说开门。', path: '/s/door' },
  { name: 'ue-light', description: '打光。Use when 用户说太暗。', path: '/s/light' }
])
const mcpSection = buildMcpSection(
  [
    {
      id: 'blender',
      connected: true,
      toolCount: 2,
      serverName: 'Blender'
    } as Parameters<typeof buildMcpSection>[0] extends (infer T)[] | undefined ? T : never
  ],
  [],
  true
)
const instructionsSection = buildUserInstructionsSection('我是策划，不懂 C++。')
const environment = `\n${ENVIRONMENT_BLOCK.open}\nPlatform: win32\n${ENVIRONMENT_BLOCK.close}\n`
const basePrompt = 'You are the AI assistant inside Unreal Box.\nGuidelines:\n- be careful'

describe('splitSystemPrompt', () => {
  it('按真实写入方拼的提示词切出技能、MCP、常驻说明', () => {
    const prompt = basePrompt + skillsSection + mcpSection + instructionsSection + environment
    const split = splitSystemPrompt(prompt)
    expect(split.skills.map((skill) => skill.name)).toEqual(['ue-door', 'ue-light'])
    expect(split.mcpInstructions).toBe(estimateTokens(mcpSection.trimStart()))
    // 常驻说明从引子开始，到结束标签为止
    const introAt = instructionsSection.indexOf('The user wrote')
    expect(split.instructions).toBe(
      estimateTokens(instructionsSection.slice(introAt, instructionsSection.lastIndexOf('>') + 1))
    )
    expect(split.system).toBeGreaterThan(estimateTokens(basePrompt) - 1)
  })

  it('工作室模式：MCP 那一段在 <team_mode> 之前结束', () => {
    const brief = buildProducerBrief({ objective: '塔防', workspaceDir: 'D:/w' })
    const prompt = basePrompt + mcpSection + brief + '\n' + environment
    const split = splitSystemPrompt(prompt)
    expect(split.mcpInstructions).toBe(estimateTokens(mcpSection.trimStart()))
    expect(split.instructions).toBe(0)
  })

  it('没连 MCP 时那句固定话也算 MCP 服务器说明', () => {
    const none = buildMcpSection([], ['Blender'], false)
    const split = splitSystemPrompt(basePrompt + none + environment)
    expect(split.mcpInstructions).toBeGreaterThan(0)
  })

  it('什么标记都没有就全是系统提示词', () => {
    expect(splitSystemPrompt(basePrompt)).toEqual({
      system: estimateTokens(basePrompt),
      instructions: 0,
      mcpInstructions: 0,
      skills: []
    })
  })
})

// ---------------------------------------------------------------------------
// 工具搜索（固定清单）带回来的工具说明
// ---------------------------------------------------------------------------

describe('splitToolDefinitions', () => {
  const definition = { name: 'ue_spawn_actor', description: '放一个 Actor', parameters: {} }

  it('search_tools：整段就是 JSON', () => {
    const text = JSON.stringify({ definitions: [definition], seen: [], hint: 'x' })
    const split = splitToolDefinitions(text)!
    expect(split.definitions).toEqual([
      { name: 'ue_spawn_actor', tokens: estimateTokens(JSON.stringify(definition)) }
    ])
    expect(split.rest).not.toContain('放一个 Actor')
  })

  it('load_skill：正文后空一行接着 JSON', () => {
    const text = `# 技能正文\n\n第二段\n\n${JSON.stringify({ definitions: [definition], seen: [] })}`
    const split = splitToolDefinitions(text)!
    expect(split.definitions).toHaveLength(1)
    expect(split.rest.startsWith('# 技能正文\n\n第二段\n\n')).toBe(true)
  })

  it('普通结果不动', () => {
    expect(splitToolDefinitions('{"ok":true}')).toBeNull()
    expect(splitToolDefinitions('{"definitions":[坏的')).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 整份上下文
// ---------------------------------------------------------------------------

const tool = (name: string, description = `${name} 的说明`): Tool =>
  ({ name, description, parameters: { type: 'object', properties: {} } }) as Tool
const poolTool = (
  name: string,
  namespace: string,
  description?: string
): Tool & { unrealBox: { namespace: string } } => ({
  ...tool(name, description),
  unrealBox: { namespace }
})

const pool = [
  poolTool('blueprint_apply_graph', 'ue.blueprint'),
  poolTool('blueprint_get_graph', 'ue.blueprint'),
  poolTool('material_create', 'ue.material'),
  poolTool('web_search', 'web'),
  poolTool('pcg_execute', 'ue.pcg', 'PCG '.repeat(200)),
  poolTool('mcp_blender_render', 'mcp.blender'),
  poolTool('mcp_blender_scene', 'mcp.blender'),
  poolTool('mcp_my_srv_ping', 'mcp.my_srv'),
  poolTool('search_tools', 'core')
]

function contextWith(messages: Message[], tools: Tool[]): Context {
  return {
    systemPrompt: basePrompt + skillsSection + mcpSection + instructionsSection + environment,
    tools,
    messages
  }
}

const userTurn = {
  role: 'user',
  content: [
    {
      type: 'text',
      text: [runtimeStatus, hookBlock, snapshot, knowledge, USER_WORDS].join('\n\n')
    },
    {
      type: 'text',
      text: mediaRefText({ kind: 'image', key: 'k1', fileName: 'a.png', filePath: 'C:/a.png' })
    },
    { type: 'image', data: 'AAAA', mimeType: 'image/png' }
  ],
  timestamp: 1
} as Message

const assistantTurn = {
  role: 'assistant',
  content: [
    { type: 'thinking', thinking: '先看看蓝图' },
    { type: 'text', text: '我来看一下。' },
    { type: 'toolCall', id: 'c1', name: 'blueprint_get_graph', arguments: { path: '/Game/BP' } }
  ],
  timestamp: 2
} as unknown as Message

const resultTurn = {
  role: 'toolResult',
  toolCallId: 'c1',
  toolName: 'blueprint_get_graph',
  content: [
    { type: 'text', text: '{"nodes":[1,2,3]}' },
    { type: 'image', data: 'BBBB', mimeType: 'image/png' }
  ],
  isError: false,
  timestamp: 3
} as unknown as Message

const searchTurn = {
  role: 'toolResult',
  toolCallId: 'c2',
  toolName: 'search_tools',
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        definitions: [
          { name: 'material_create', description: '建材质', parameters: {} },
          { name: 'mcp_my_srv_ping', description: 'ping', parameters: {} }
        ],
        seen: []
      })
    }
  ],
  isError: false,
  timestamp: 4
} as unknown as Message

describe('measureContextComposition', () => {
  const inContext = [
    tool('blueprint_apply_graph'),
    tool('blueprint_get_graph'),
    tool('web_search'),
    tool('search_tools'),
    tool('mcp_blender_render'),
    tool('mcp_blender_scene')
  ]
  const composition = measureContextComposition(
    contextWith([userTurn, assistantTurn, resultTurn, searchTurn], inContext),
    pool
  )

  it('各类比例加起来是 1', () => {
    const sum = Object.values(composition.shares).reduce((a, b) => a + (b ?? 0), 0)
    expect(sum).toBeCloseTo(1, 10)
    for (const key of [
      'messages',
      'toolResults',
      'injected',
      'images',
      'builtinTools',
      'system',
      'mcpTools',
      'mcpInstructions',
      'skills',
      'instructions'
    ] as const) {
      expect(composition.shares[key], key).toBeGreaterThan(0)
    }
  })

  it('图片每张 1200：用户贴的、多媒体引用、工具截图', () => {
    const { shares } = composition
    const totalFromImages = (3 * IMAGE_TOKENS) / shares.images!
    const totalFromMessages =
      (estimateTokens(USER_WORDS) +
        estimateTokens('先看看蓝图') +
        estimateTokens('我来看一下。') +
        estimateTokens('blueprint_get_graph{"path":"/Game/BP"}')) /
      shares.messages!
    expect(totalFromImages).toBeCloseTo(totalFromMessages, 6)
  })

  it('内置工具按大类分，工具结果里带回的说明也算进来', () => {
    const byCategory = Object.fromEntries(
      composition.lists.builtin.map((row) => [row.category, row.tools])
    )
    expect(byCategory).toEqual({ blueprint: 2, box: 1, other: 1, material: 1 })
    const listSum = composition.lists.builtin.reduce((sum, row) => sum + row.share, 0)
    expect(listSum).toBeCloseTo(composition.shares.builtinTools!, 10)
  })

  it('MCP 工具按 server 分，server 名里带下划线也认得', () => {
    expect(composition.lists.mcp.map((row) => row.server).sort()).toEqual(['blender', 'my_srv'])
    const blender = composition.lists.mcp.find((row) => row.server === 'blender')!
    expect(blender.tools.map((t) => t.name).sort()).toEqual([
      'mcp_blender_render',
      'mcp_blender_scene'
    ])
    const sum = composition.lists.mcp.reduce((s, row) => s + row.share, 0)
    expect(sum).toBeCloseTo(composition.shares.mcpTools!, 10)
  })

  it('按需加载 = 池子减去已进上下文的（含工具结果里带回的）', () => {
    const pcg = pool.find((t) => t.name === 'pcg_execute')!
    expect(composition.deferred).toEqual({
      builtin: estimateTokens(
        JSON.stringify({ name: pcg.name, description: pcg.description, parameters: pcg.parameters })
      ),
      mcp: 0
    })
  })

  it('技能、附带内容清单', () => {
    expect(composition.lists.skills.map((s) => s.name).sort()).toEqual(['ue-door', 'ue-light'])
    const skillSum = composition.lists.skills.reduce((s, row) => s + row.share, 0)
    expect(skillSum).toBeCloseTo(composition.shares.skills!, 10)
    expect(composition.lists.injected.map((row) => row.key).sort()).toEqual(
      ['editorSnapshot', 'hook', 'knowledge', 'runtimeStatus'].sort()
    )
    const injectedSum = composition.lists.injected.reduce((s, row) => s + row.share, 0)
    expect(injectedSum).toBeCloseTo(composition.shares.injected!, 10)
  })

  it('清单按占比从大到小排', () => {
    const shares = composition.lists.injected.map((row) => row.share)
    expect([...shares].sort((a, b) => b - a)).toEqual(shares)
  })

  it('工具声明在 transcript 的 system 消息上（pi 1.0 的做法）也认', () => {
    const viaSystemMessage = measureContextComposition(
      {
        messages: [
          {
            role: 'system',
            content: basePrompt + skillsSection,
            toolsAdded: inContext,
            timestamp: 0
          } as unknown as Message,
          userTurn
        ]
      },
      pool
    )
    expect(viaSystemMessage.shares.builtinTools).toBeGreaterThan(0)
    expect(viaSystemMessage.shares.skills).toBeGreaterThan(0)
    expect(viaSystemMessage.lists.mcp.map((row) => row.server)).toEqual(['blender'])
  })

  it('空上下文：没有比例，只有按需加载', () => {
    const empty = measureContextComposition({ messages: [] }, [pool[0]!])
    expect(empty.shares).toEqual({})
    expect(empty.deferred.builtin).toBeGreaterThan(0)
  })

  it('同一批消息对象量两次结果一样（缓存不串）', () => {
    const again = measureContextComposition(
      contextWith([userTurn, assistantTurn, resultTurn, searchTurn], inContext),
      pool
    )
    expect(again).toEqual(composition)
  })
})
