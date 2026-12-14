import type { ParsedArgs } from '../args.js'
import { success, type Envelope } from '../envelope.js'
import { UeboxError } from '../errors.js'
import * as runtime from '../runtime.js'
import { requireSupported } from '../tools.js'

function integer(value: string, min: number, max: number, flag: string): number {
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new UeboxError('INVALID_ARGUMENT', flag + ' 需要 ' + min + ' 到 ' + max + ' 之间的整数。')
  }
  return Number(value)
}

export async function runBlueprintImpact(
  parsed: ParsedArgs,
  shared: runtime.RuntimeOptions
): Promise<Envelope> {
  const path = parsed.command[2]?.trim()
  if (path !== undefined && !/^\/[^./\\:]+(?:\/[^./\\:]+)+$/.test(path)) {
    throw new UeboxError('INVALID_ARGUMENT', '请使用蓝图包路径，例如 /Game/Doors/BP_Door。')
  }
  const properties = parsed.properties?.split(',').map((name) => name.trim())
  if (
    properties &&
    (properties.length > 24 ||
      properties.some((name) => !name || name.length > 256) ||
      new Set(properties.map((name) => name.toLowerCase())).size !== properties.length)
  ) {
    throw new UeboxError(
      'INVALID_ARGUMENT',
      '--properties 需要 1 到 24 个不同的属性名，用逗号分隔。'
    )
  }
  const args = {
    ...(path ? { blueprint_path: path } : {}),
    ...(properties ? { properties } : {}),
    ...(parsed.limit ? { limit: integer(parsed.limit, 1, 100, '--limit') } : {}),
    ...(parsed.offset ? { offset: integer(parsed.offset, 0, 2147483647, '--offset') } : {})
  }
  const rt = await runtime.open(shared)
  try {
    const catalog = await runtime.catalog(rt)
    const tool = requireSupported(catalog, 'blueprint_impact', false)
    if (!tool.meta.projectScoped) {
      throw new UeboxError('INCOMPATIBLE_SERVER', '当前盒子不支持按工程查询蓝图实例。')
    }
    const project = await runtime.targetProject(rt, parsed.project, catalog)
    const { structuredContent: page, content } = await runtime.callTool(
      rt,
      tool.name,
      args,
      project.path
    )
    if (
      !page ||
      page.scope !== 'loaded_editor_direct_instances' ||
      !Array.isArray(page.instances) ||
      typeof page.complete !== 'boolean' ||
      typeof page.total !== 'number'
    ) {
      throw new UeboxError('TOOL_FAILED', '没有收到可核实的蓝图实例对照结果。')
    }
    // MCP already renders the same comparison for human readers. Avoid printing
    // every property twice or sending duplicate prose to JSON consumers.
    if (!parsed.json && content?.some((item) => item.type === 'text')) {
      return success({ project, data: { content, structured: null } })
    }
    const warnings = []
    if (!page.total) warnings.push('没有匹配的已加载实例，无法判断改动是否生效。')
    if (page.next_offset != null)
      warnings.push('还有实例未返回，继续使用 --offset ' + page.next_offset + '。')
    if (page.incomplete_instances)
      warnings.push('本页部分实例属性不可读或被截断，请核对属性名和查询范围。')
    return success({ project, data: page, warnings })
  } finally {
    await rt.close()
  }
}
