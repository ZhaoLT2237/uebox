/**
 * `uebox tools list / show`。单步和批量调用见 invoke.ts。
 *
 * ## list 只给名字和简述，show 才给完整 schema
 *
 * 清单有五十来个工具，每个的完整 JSON Schema 加起来是几万 token。列表那一步
 * 调用方要的是「有没有我想要的那个」，把 schema 全塞进去只会让它更难找。
 *
 * ## 不为没验证过的工具编示例
 *
 * `show` 回的是服务端给的真实描述和参数定义。**不根据工具名字自动生成
 * 「示例参数」** —— 那种示例看着能直接抄，但没有人验证过它能跑，
 * 抄了跑不通比没有示例更浪费时间。只有维护并验证过的快捷命令才带固定示例。
 */

import { success, type Envelope } from '../envelope.js'
import * as runtime from '../runtime.js'
import { requireSupported, search, supportedTools, type CatalogTool } from '../tools.js'

export interface ToolsOptions {
  configPath?: string
  timeoutSeconds?: number
  env?: NodeJS.ProcessEnv
  /** 这次允许调用会改动工程的工具 */
  allowWrite?: boolean
}

function openOptions(options: ToolsOptions): runtime.RuntimeOptions {
  return {
    ...(options.configPath ? { configPath: options.configPath } : {}),
    ...(options.timeoutSeconds ? { timeoutSeconds: options.timeoutSeconds } : {}),
    ...(options.env ? { env: options.env } : {})
  }
}

/** 描述截断到一行，给列表用。完整描述去 `show` 拿 */
function brief(tool: CatalogTool): string {
  const firstLine = tool.description.split('\n')[0]?.trim() ?? ''
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}…` : firstLine
}

// Count only what this live host advertised. No calls to UE or write probes.
export async function runToolsCoverage(options: ToolsOptions): Promise<Envelope> {
  const rt = await runtime.open(openOptions(options))
  try {
    const catalog = await runtime.catalog(rt)
    const groups = new Map<string, CatalogTool[]>()
    for (const tool of catalog) {
      const group = groups.get(tool.meta.namespace) ?? []
      group.push(tool)
      groups.set(tool.meta.namespace, group)
    }
    const counts = (tools: CatalogTool[]): Record<string, number> => ({
      total: tools.length,
      read: tools.filter((t) => t.readOnly).length,
      write: tools.filter((t) => t.write).length,
      blocked: tools.filter((t) => !t.readOnly && !t.write).length,
      structured: tools.filter((t) => t.meta.structuredResult === true).length,
      unknownResult: tools.filter((t) => t.meta.structuredResult === undefined).length
    })
    return success({
      data: {
        source: 'host_catalog',
        totals: counts(catalog),
        namespaces: [...groups.keys()].sort().map((namespace) => ({
          namespace,
          ...counts(groups.get(namespace)!)
        }))
      },
      warnings: ['仅统计当前盒子公开的工具和结构化回执声明，未执行引擎验证。']
    })
  } finally {
    await rt.close()
  }
}

export async function runToolsList(
  options: ToolsOptions & { search?: string; all?: boolean; namespaces?: string[] }
): Promise<Envelope> {
  const allowWrite = options.allowWrite === true

  const rt = await runtime.open(openOptions(options))
  try {
    const all = await runtime.catalog(rt)
    const matching = search(all, options.search).filter(
      (tool) => !options.namespaces || options.namespaces.includes(tool.meta.namespace)
    )
    const visible = options.all ? matching : supportedTools(matching, allowWrite)
    const hiddenWrites = matching.filter((tool) => tool.write && !allowWrite && !options.all)
    const writable = all.filter((tool) => tool.write)

    return success({
      data: {
        tools: visible.map((tool) => ({
          name: tool.name,
          structuredResult: tool.meta.structuredResult ?? null,
          brief: brief(tool),
          namespace: tool.meta.namespace,
          risk: tool.meta.risk,
          projectScoped: tool.meta.projectScoped,
          // 调用方要能分辨哪些会改东西。写工具一律要 --allow-write
          mutatesProject: tool.readOnly || tool.write ? tool.write : null,
          access: tool.readOnly ? 'read' : tool.write ? 'write' : 'blocked',
          requiresExplicitApproval: tool.meta.requiresExplicitApproval,
          callable: tool.readOnly || (allowWrite && tool.write),
          ...(tool.unsupportedReason ? { reason: tool.unsupportedReason } : {})
        })),
        returnedCount: visible.length,
        // 服务端开放的总数，和 CLI 能调的那部分不是一回事 —— 说清楚，
        // 免得用户以为盒子里只有这几个工具
        exposedByHost: all.length,
        // 「够不着」和「这次没开」是两回事，分开报：前者没有下一步，
        // 后者加一个开关就有。混在一个数字里，调用方读不出该干什么
        outOfScope: all.filter((tool) => !tool.readOnly && !tool.write).length,
        writeToolCount: writable.length
      },
      warnings: [
        ...(visible.length === 0 && (options.search || options.namespaces)
          ? ['当前范围内没有匹配的工具。用 uebox tools list --all 查看完整清单。']
          : []),
        /*
         * 不说的话，用户会以为盒子只开了只读工具，而实际上是 CLI 这头没开。
         *
         * 只报个数不再逐个列名：放开范围之后写工具是几十个量级，列出来会把
         * 这条提示变成一屏刷不完的噪音，而调用方真要看清单，加上开关重跑一次
         * 就有 —— 那才是它下一步该做的事。
         */
        ...(hiddenWrites.length > 0
          ? [
              `另有 ${hiddenWrites.length} 个写工具没有列出来。用 --all 查看，调用需要 --allow-write。`
            ]
          : [])
      ]
    })
  } finally {
    await rt.close()
  }
}

export async function runToolsShow(options: ToolsOptions & { name: string }): Promise<Envelope> {
  const rt = await runtime.open(openOptions(options))
  try {
    const all = await runtime.catalog(rt)
    /*
     * 看参数定义不需要 `--allow-write`。
     *
     * 这里原来跟着 call 一起判开关，于是「我想知道这个工具怎么调」也会被
     * 一句「这条命令没有开写操作」挡回去 —— 而调用方正是要先看懂 schema
     * 才拼得出那条带开关的命令。放开范围之后这道坎会落在几十个工具上，
     * 等于把发现能力一起关掉了。真正会改东西的是 call，开关留在那一步。
     */
    const tool = requireSupported(all, options.name, true)

    return success({
      data: {
        name: tool.name,
        // 原文照给，不做翻译 —— 这些描述是给模型看的，转述一手只会丢信息
        description: tool.description,
        structuredResult: tool.meta.structuredResult ?? null,
        inputSchema: tool.inputSchema,
        namespace: tool.meta.namespace,
        risk: tool.meta.risk,
        projectScoped: tool.meta.projectScoped,
        requiresAllowWrite: tool.write,
        ...(tool.meta.projectScoped
          ? { projectRequirement: '这个工具要操作具体的 UE 工程，调用时需要能定下目标工程。' }
          : {})
      },
      warnings: tool.write ? ['这个工具会改动东西，调用时要加 --allow-write。'] : []
    })
  } finally {
    await rt.close()
  }
}
