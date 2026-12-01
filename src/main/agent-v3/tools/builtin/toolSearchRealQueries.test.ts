/**
 * 真实查询回放：固定清单模式下 `search_tools` 搜不搜得中。
 *
 * 查询取自本机 2026-09 ~ 11 的真实会话（73 个会话、159 次 `search_tools`），挑出意图
 * 明确的 54 条，`want` 是读意图后标的「这句话在要哪个工具」。另有一小份按任务说法写的
 * 补充集，分开算。
 *
 * 量两件事：要的工具有没有直接拿到完整定义，以及连 `related` / `suggestions` 里的
 * 名字算上有没有露面。2026-12-02 的数：改之前 72.8% / 80.2%，改之后 80.3% / 93.7%。
 * 门槛比实测低两个点，留给工具增减带来的抖动；掉到门槛以下就是排序退步了。
 *
 * 要改排序（`rank`、`FIXED_DEFINITIONS`）先跑这一份，别凭单条查询的手感改。
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { electronMock, servicesMock, targetContextMock } from '../../testSupport/toolMocks'

vi.mock('electron', () => electronMock())
vi.mock('../../../services', () => servicesMock())
vi.mock('../../core/projectTargetContext', async (importOriginal) =>
  targetContextMock(importOriginal)
)

import { resolveAgentTools, type SessionContext } from '../../core/createAgent'
import { createToolSearch } from './toolSearch'
import { createTaskTool } from './task'
import type { UnrealAgentTool } from '../defineTool'
import { discoverEnabledSkills } from '../../capabilities/skills'

const ctx: SessionContext = {
  sessionId: 'search-replay',
  ueConnected: true,
  shellAvailable: true,
  requestApproval: async () => 'reject',
  requestQuestion: async () => ({ action: 'cancel' }),
  onVoiceReport: () => undefined,
  sessionProjectControl: { listProjects: () => [], onChange: () => undefined }
}
const task = createTaskTool({
  getParentMessages: () => [],
  runSubAgent: async () => ({ text: '', messageCount: 0 })
}) as UnrealAgentTool<never>
let catalog: UnrealAgentTool<never>[]
beforeAll(async () => {
  const skills = await discoverEnabledSkills()
  catalog = resolveAgentTools(ctx, skills, task)
})

interface Case {
  query?: string
  names?: string[]
  want: string[]
}

/** 真实会话里模型发过的查询，want 是读意图后标的「这句话在要哪个工具」 */
const REAL: Case[] = [
  {
    query:
      'UE 场景视口截图、关卡 actor 查询、内容浏览器资产搜索 ue_screenshot ue_content_search ue_get_actor ue_get_level',
    want: ['ue_screenshot', 'ue_content_search', 'ue_get_actor']
  },
  { query: 'ue_get_levels ue_screenshot 引擎场景', want: ['ue_get_levels', 'ue_screenshot'] },
  {
    query:
      '在关卡中生成 actor、设置位置、保存关卡、运行 Python 脚本、视口截图、内容浏览器搜索资产、定序器 keyframe、蓝图图表编辑、PCG 图表',
    want: [
      'ue_spawn_actor',
      'ue_set_transform',
      'ue_save_level',
      'ue_run_python_script',
      'ue_screenshot',
      'ue_content_search',
      'sequence_camera_keys',
      'blueprint_apply_graph',
      'pcg_apply_graph'
    ]
  },
  { query: '打开已有虚幻工程 open_project project_manage', want: ['project_manage'] },
  { query: '运行游戏 PIE 试运行 playtest', want: ['ue_playtest'] },
  { query: '截图 视口 screenshot capture viewport', want: ['ue_screenshot'] },
  { query: '导入外部文件 FBX 到工程 import content', want: ['ue_content_import'] },
  { query: '查看当前关卡里的所有 actor 和灯光数量 ue_get_level actors', want: ['ue_get_actor'] },
  {
    query: '查看当前关卡名、搜索内容浏览器资产、新建关卡',
    want: ['ue_get_current_level', 'ue_content_search', 'ue_new_level']
  },
  {
    query: '搜索工程里的资产 按名字查找 asset search find assets list content',
    want: ['ue_content_search']
  },
  { query: '当前关卡名称 地图 level 信息 current map', want: ['ue_get_current_level'] },
  {
    query: 'start PIE play session keep running stop editor play input key testing',
    want: ['ue_playtest']
  },
  {
    query: '启动保持运行的 PIE 游戏用于连续真实键盘输入测试，结束手动停止，不要自动停止的playtest',
    want: ['ue_playtest', 'ue_inject_input']
  },
  { query: '读取蓝图资产的组件、可调参数和默认值，描述蓝图结构', want: ['blueprint_describe'] },
  {
    names: ['ue_get_project_settings'],
    query: '读取工程设置 DefaultEngine.ini 渲染配置 编辑器检查 项目设置',
    want: ['ue_get_config']
  },
  { names: ['list_projects'], want: ['project_list'] },
  {
    names: [
      'ue_get_current_level',
      'ue_content_search',
      'ue_open_level',
      'ue_create_level',
      'ue_content_import'
    ],
    want: ['ue_new_level', 'ue_get_current_level']
  },
  {
    names: ['widget_describe', 'widget_get_controls'],
    query: '读取 UMG 控件蓝图的控件树 Txt 控件是否为变量 widget tree controls',
    want: ['widget_get_hierarchy']
  },
  { names: ['ue_get_actor', 'ue_get_level_info'], want: ['ue_get_current_level', 'ue_get_actor'] },
  { query: 'sequencer 定序器 镜头 轨道 渲染 movie render queue', want: ['sequence_render'] },
  {
    query: '保存 撤销 历史 PIE 试跑 编译 C++ 配置 控制台命令 numpy',
    want: ['ue_save', 'ue_undo', 'ue_playtest', 'cpp_compile', 'ue_run_console_command']
  },
  { query: '给蓝图写逻辑 节点 连线 变量 编译 图', want: ['blueprint_apply_graph'] },
  { query: '创建蓝图资产 新建 内容浏览器 组件', want: ['blueprint_create'] },
  { query: '读取蓝图图表 节点 Event Tick blueprint_get_graph', want: ['blueprint_get_graph'] },
  { query: 'FAB 资产库 我的资产 UE5 账号 marketplace library', want: ['search_assets'] },
  {
    query: '定序器 轨道 关键帧 spawnable 曲线绑定 动画轨道 主体材质参数 sequence track binding',
    want: ['sequence_describe']
  },
  { query: '生成音乐 BGM 背景音乐 generate_task_music', want: ['generate_task_music'] },
  {
    query: 'UMG widget 读取控件树、获取 widget 的子控件 Txt_Score',
    want: ['widget_get_hierarchy']
  },
  { query: '打包项目 package project build cook run UAT', want: ['project_package'] },
  {
    query: '查询关卡里的 actor、按类名筛选、读取 actor 属性、统计关卡对象，世界大纲',
    want: ['ue_get_actor']
  },
  {
    query:
      '列出关卡里的 Actor、查询和移动 Actor；浏览工程资产内容、读取资产详情；读取蓝图图表节点、变量、变量详情、编辑蓝图逻辑',
    want: [
      'ue_get_actor',
      'ue_set_transform',
      'ue_content_search',
      'ue_content_describe',
      'blueprint_get_graph',
      'blueprint_apply_graph'
    ]
  },
  {
    query:
      '让 AI 自己操控角色玩一段游戏、按某个按键、走到某个 Actor、等待某句 PrintString，验证输入驱动的玩法',
    want: ['ue_autoplay']
  },
  {
    query: '打开 Unreal 工程 project open, 引擎会话健康检查, 列出已安装引擎',
    want: ['project_manage', 'ue_session_health', 'list_engines']
  },
  {
    query: '在编辑器里运行 Python 脚本, 执行控制台命令, 截图, 查询关卡actor',
    want: ['ue_run_python_script', 'ue_run_console_command', 'ue_screenshot', 'ue_get_actor']
  },
  {
    query: 'AI 生成音乐配乐, 生成音效 环境音, 搜索资产库',
    want: ['generate_task_music', 'generate_sound_effect', 'search_assets']
  },
  {
    query: '生成关卡与actor, 地形和城市搭建, 批量摆放建筑蓝图, 世界分区关卡, 关卡切换与保存',
    want: ['ue_spawn_actor', 'landscape_create', 'ue_new_level', 'ue_save_level']
  },
  { query: 'ue_get_config 设置配置项 切换 Lumen', want: ['ue_get_config', 'ue_set_config'] },
  {
    query: '材质图节点编辑 material_apply_graph, 设置节点参数, 连接引脚, 编译材质',
    want: ['material_apply_graph', 'material_set_node_value', 'material_compile']
  },
  {
    query: '创建关卡序列 Level Sequence, 相机关键帧, 渲染 MRQ',
    want: ['sequence_camera_keys', 'sequence_render']
  },
  {
    query: '打开浏览器窗口访问网页 读取网页内容 web search browser',
    want: ['browser_open', 'browser_read', 'web_search']
  },
  { query: '图生视频 生成视频 AI video 首尾帧', want: ['generate_video'] },
  {
    query: '查找项目里的资产和蓝图类，列出关卡里的actor，检索内容浏览器',
    want: ['ue_content_search', 'ue_get_actor']
  },
  {
    query: '获取当前打开的关卡和关卡世界设置，查看视口截图',
    want: ['ue_get_current_level', 'ue_screenshot']
  },
  {
    query: '查看蓝图结构 组件 变量 函数 blueprint describe，静态网格尺寸 mesh_describe',
    want: ['blueprint_describe', 'mesh_describe']
  },
  { query: '注入按键输入 inject input key press 模拟玩家操作', want: ['ue_inject_input'] },
  { query: 'list Unreal projects', want: ['project_list'] },
  { query: 'web_read web_search', want: ['web_read', 'web_search'] },
  {
    query: 'list_engines 查看已安装的 Unreal 引擎版本和正在运行的编辑器',
    want: ['list_engines']
  },
  {
    query: 'open embedded browser, navigate to a URL, read page text, click and type, screenshot',
    want: [
      'browser_open',
      'browser_navigate',
      'browser_read',
      'browser_interact',
      'browser_screenshot'
    ]
  },
  {
    query: '试玩 运行 PIE 截图 视口 聚焦 playtest screenshot viewport focus',
    want: ['ue_playtest', 'ue_screenshot', 'ue_focus_viewport']
  },
  {
    query: '动画 骨骼 重定向 测量 anim skeleton retarget measure',
    want: ['anim_retarget', 'anim_measure']
  },
  { query: '蓝图 编辑 节点连线 blueprint graph node wiring', want: ['blueprint_apply_graph'] },
  { query: '检查引擎会话连接状态 ue_session_health', want: ['ue_session_health'] },
  { query: '列出用户的 Unreal 工程 / 项目管理 project list', want: ['project_list'] }
]

/** 按任务说法写的补充集，和真实集分开报 */
const SYNTHETIC: Case[] = (
  [
    ['编译项目', 'cpp_compile'],
    ['编译 C++ 代码', 'cpp_compile'],
    ['网页搜索', 'web_search'],
    ['读一下这个网页', 'web_read'],
    ['截个图看看场景', 'ue_screenshot'],
    ['把游戏跑起来试一下', 'ue_playtest'],
    ['保存', 'ue_save'],
    ['撤销刚才的操作', 'ue_undo'],
    ['新建一个关卡', 'ue_new_level'],
    ['打包游戏', 'project_package'],
    ['导入 fbx', 'ue_content_import'],
    ['看崩溃日志', 'ue_get_crash_logs'],
    ['改按钮文字', 'widget_set_property'],
    ['生成一张图', 'generate_image'],
    ['素材库里找模型', 'search_assets'],
    ['重启编辑器', 'ue_restart_editor'],
    ['加个按键绑定', 'ue_input_add_mapping'],
    ['查帧率', 'ue_get_performance_stats'],
    ['删掉这个 actor', 'ue_destroy_actor']
  ] as const
).map(([query, want]) => ({ query, want: [want] }))

function surfaced(text: string): { direct: Set<string>; all: Set<string> } {
  const data = JSON.parse(text) as {
    definitions?: { name: string }[]
    alreadyInList?: string[]
    related?: { name: string }[]
    suggestions?: { similar: { name: string }[] }[]
  }
  const direct = new Set([
    ...(data.definitions ?? []).map((item) => item.name),
    ...(data.alreadyInList ?? [])
  ])
  const all = new Set([
    ...direct,
    ...(data.related ?? []).map((item) => item.name),
    ...(data.suggestions ?? []).flatMap((item) => item.similar.map((tool) => tool.name))
  ])
  return { direct, all }
}

async function recall(cases: Case[]): Promise<{ direct: number; all: number }> {
  const known = new Set(catalog.map((tool) => tool.name))
  let direct = 0
  let all = 0
  for (const item of cases) {
    for (const name of item.want)
      expect(known.has(name), `标注里的工具已改名或删除：${name}`).toBe(true)
    const search = createToolSearch(catalog, () => catalog, {}, { fixed: true })
    const result = await search.tool.execute('replay', {
      ...(item.query ? { query: item.query } : {}),
      ...(item.names ? { names: item.names } : {})
    } as never)
    const text = result.content.find((block) => block.type === 'text')
    if (!text || text.type !== 'text') throw new Error('missing search result')
    const got = surfaced(text.text)
    direct += item.want.filter((name) => got.direct.has(name)).length / item.want.length
    all += item.want.filter((name) => got.all.has(name)).length / item.want.length
  }
  return { direct: direct / cases.length, all: all / cases.length }
}

describe('真实查询回放（固定清单）', () => {
  it('真实会话里的查询', async () => {
    const score = await recall(REAL)
    if (process.env.TOOL_SEARCH_MEASURE === '1')
      console.info('TOOL_SEARCH_REAL_QUERIES', JSON.stringify(score))
    expect(score.direct, '要的工具直接拿到定义的比例').toBeGreaterThan(0.78)
    expect(score.all, '连候选名字算上的比例').toBeGreaterThan(0.91)
  })

  it('按任务说法写的补充集', async () => {
    const score = await recall(SYNTHETIC)
    expect(score.all).toBe(1)
    expect(score.direct).toBeGreaterThan(0.94)
  })
})
