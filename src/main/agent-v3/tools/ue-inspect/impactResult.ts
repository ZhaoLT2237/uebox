import { z } from 'zod'

// The same whitelist protects both MCP and the built-in tool's textual output.
// Exported UE values stay strings (including "", enum names and 64-bit integers).
const valueSchema = z.object({
  name: z.string().min(1),
  type: z.string(),
  default: z.string(),
  actual: z.string(),
  different: z.boolean()
})

const instanceSchema = z.object({
  name: z.string(),
  path: z.string().min(1),
  blueprint_path: z.string().min(1),
  values: z.array(valueSchema),
  unavailable: z.array(z.string()),
  properties_truncated: z.boolean()
})

const pageSchema = z.object({
  map: z.string().min(1),
  total: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
  instances: z.array(instanceSchema)
})

type ImpactResult = z.infer<typeof pageSchema> & {
  scope: 'loaded_editor_direct_instances'
  next_offset: number | null
  different_instances: number
  incomplete_instances: number
  complete: boolean
}

export function impactResult(raw: unknown): ImpactResult {
  const page = pageSchema.parse(raw)
  const end = page.offset + page.instances.length
  if (
    page.instances.length > Math.max(0, page.total - page.offset) ||
    (page.offset < page.total && !page.instances.length) ||
    new Set(page.instances.map((row) => row.path)).size !== page.instances.length
  ) {
    throw new Error('引擎返回的蓝图实例分页信息不一致，请重新查询。')
  }
  const incomplete = page.instances.filter(
    (row) => !row.values.length || row.unavailable.length || row.properties_truncated
  )
  return {
    ...page,
    scope: 'loaded_editor_direct_instances' as const,
    next_offset: end < page.total ? end : null,
    different_instances: page.instances.filter((row) => row.values.some((value) => value.different))
      .length,
    incomplete_instances: incomplete.length,
    complete: page.total > 0 && page.offset === 0 && end === page.total && incomplete.length === 0
  }
}
