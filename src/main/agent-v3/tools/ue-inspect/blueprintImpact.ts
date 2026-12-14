import { z } from 'zod'

import { PLUGIN_UPDATE_HINT } from '../adapted/project/pluginUpdateHint'
import { callUe } from '../defineUeTool'
import { defineTool, type UnrealAgentTool } from '../defineTool'
import { impactResult } from './impactResult'

const query = z
  .object({
    blueprint_path: z
      .string()
      .trim()
      .regex(/^\/[^./\\:]+(?:\/[^./\\:]+)+$/)
      .optional()
      .describe(
        '精确蓝图包路径，如 /Game/Doors/BP_Door。不含对象名或 _C。省略时搜索全部已加载的蓝图实例。'
      ),
    properties: z
      .array(z.string().trim().min(1).max(256))
      .min(1)
      .max(24)
      .optional()
      .describe('顶层可编辑标量名。省略时自动列出最多 24 个非引擎基础属性，含原生父类。'),
    limit: z.number().int().min(1).max(100).optional().describe('每次返回的实例上限，默认 25'),
    offset: z.number().int().min(0).max(2147483647).optional().describe('使用上一页的 next_offset')
  })
  .strict()

export function createBlueprintImpactTool(): UnrealAgentTool<ReturnType<typeof impactResult>> {
  return defineTool({
    name: 'blueprint_impact',
    namespace: 'ue.blueprint',
    risk: 'safe',
    concurrency: 'parallel',
    description:
      '只读对照蓝图类默认值和当前编辑器关卡已加载的直接实例。改默认值前记录原值，编译后再查实例是否生效。每项给出 default、actual（UE 文本）和引擎比较的 different。差异可能是有意设置或构造脚本的结果，不能据此批量覆盖。仅限编辑器，排除 PIE、未加载分区和子类实例（指定包时）。不同和不完整的实例数均按本页统计，complete 仅在单页覆盖全部匹配实例且没有缺项时成立。',
    input: query,
    execute: async (input: z.infer<typeof query>) => {
      let raw: unknown
      try {
        raw = await callUe('actor.blueprint_impact', input)
      } catch (error) {
        if (String(error).includes('Unknown method')) {
          throw new Error('当前插件还不支持蓝图实例对照。' + PLUGIN_UPDATE_HINT)
        }
        throw error
      }
      const data = impactResult(raw)
      if (
        data.offset !== (input.offset ?? 0) ||
        data.instances.length !==
          Math.min(input.limit ?? 25, Math.max(0, data.total - data.offset)) ||
        data.instances.some(
          (row) =>
            (input.blueprint_path &&
              row.blueprint_path.toLowerCase() !== input.blueprint_path.toLowerCase()) ||
            input.properties?.some(
              (name) =>
                !row.values.some((v) => v.name.toLowerCase() === name.toLowerCase()) &&
                !row.unavailable.includes(name)
            )
        )
      ) {
        throw new Error('引擎返回的蓝图、属性或页码与请求不一致，请重新查询。')
      }
      const lines = [
        data.map +
          ' 已加载的蓝图实例 ' +
          data.instances.length +
          '/' +
          data.total +
          '，本页与默认值不同 ' +
          data.different_instances +
          '，未完整读出 ' +
          data.incomplete_instances,
        '差异可能符合设计。仅比较编辑器中的当前值，请勿自动覆盖。'
      ]
      if (!data.total) lines.push('没有匹配的已加载实例，无法判断改动是否生效。')
      if (data.next_offset !== null) lines.push('下一页 offset=' + data.next_offset)
      for (const row of data.instances) {
        lines.push(row.name + ' ' + row.path + ' ← ' + row.blueprint_path)
        for (const v of row.values) {
          lines.push(
            '  ' +
              v.name +
              ' = ' +
              JSON.stringify(v.actual) +
              (v.different ? ' (默认 ' + JSON.stringify(v.default) + ')' : ' (同默认值)')
          )
        }
        if (row.unavailable.length) lines.push('  无法读取 ' + row.unavailable.join(', '))
        if (row.properties_truncated) lines.push('  属性已截断，请指定 properties。')
      }
      return { text: lines.join('\n'), details: data }
    }
  })
}
