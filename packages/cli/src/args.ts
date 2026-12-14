/**
 * 命令行解析。
 *
 * 用 Node 自带的 `util.parseArgs`，不引第三方框架。它支持
 * `allowPositionals` + 选项出现在位置参数前后都行 —— 那正是 §4 要的
 * 「公共选项允许出现在子命令前后」。
 *
 * **未知命令和未知选项立刻返回用法错误**，不做模糊匹配、不猜用户想干什么。
 * 猜错的代价是执行了一条他没打算执行的命令。
 */

import { parseArgs } from 'node:util'

import { UeboxError } from './errors.js'

export interface ParsedArgs {
  /** 例如 `['tools', 'list']` */
  command: string[]
  json: boolean
  help: boolean
  version: boolean
  lang?: 'zh-CN' | 'en-US'
  /** 盒子的配置文件（`mcp-server.json`），装在非常规位置时用 */
  configPath?: string
  project?: string
  timeoutSeconds?: number
  search?: string
  namespaces?: string[]
  all: boolean
  dryRun: boolean
  promptFile?: string
  args?: string
  argsFile?: string
  properties?: string
  limit?: string
  offset?: string
  name?: string
  output?: string
  world?: 'auto' | 'editor'
  overwrite: boolean
  /** 这次允许调用会改动工程的工具。CLI 没有审批弹窗，这个开关顶替它 */
  allowWrite: boolean
  /** ask：子任务用哪个模型，填盒子里候选名单的 id */
  model?: string
  /** `team gate|round` 作为 Claude Code hook 跑：读 stdin 的 hook 输入，按 hook 的约定输出 */
  hook: boolean
}

const OPTIONS = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
  json: { type: 'boolean' },
  lang: { type: 'string' },
  config: { type: 'string' },
  project: { type: 'string' },
  timeout: { type: 'string' },
  search: { type: 'string' },
  namespace: { type: 'string' },
  all: { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  'prompt-file': { type: 'string' },
  args: { type: 'string' },
  'args-file': { type: 'string' },
  properties: { type: 'string' },
  limit: { type: 'string' },
  offset: { type: 'string' },
  name: { type: 'string' },
  output: { type: 'string' },
  world: { type: 'string' },
  overwrite: { type: 'boolean' },
  'allow-write': { type: 'boolean' },
  model: { type: 'string' },
  hook: { type: 'boolean' }
} as const

export function parse(argv: string[]): ParsedArgs {
  const config = {
    args: argv,
    options: OPTIONS,
    allowPositionals: true,
    strict: true,
    tokens: true
  } as const
  let parsed: ReturnType<typeof parseArgs<typeof config>>
  try {
    parsed = parseArgs(config)
  } catch (error) {
    throw new UeboxError(
      'INVALID_ARGUMENT',
      (error as Error).message,
      '运行 uebox --help 看可用的命令和选项。'
    )
  }

  const values = parsed.values
  const seen = new Set<string>()
  for (const token of parsed.tokens) {
    if (token.kind !== 'option' || token.value === undefined) continue
    if (seen.has(token.name) || !token.value.trim()) {
      throw new UeboxError('INVALID_ARGUMENT', `--${token.name} 只能指定一次且不能为空。`)
    }
    seen.add(token.name)
  }
  const namespaces = values.namespace?.split(',').map((ns) => ns.trim())
  if (namespaces?.includes('')) {
    throw new UeboxError('INVALID_ARGUMENT', '--namespace 需要用逗号分隔的非空名称。')
  }

  return {
    command: parsed.positionals,
    json: values.json === true,
    help: values.help === true,
    version: values.version === true,
    ...(values.lang ? { lang: parseLang(values.lang) } : {}),
    ...(values.config ? { configPath: values.config } : {}),
    ...(values.project ? { project: values.project } : {}),
    ...(values.timeout ? { timeoutSeconds: parseTimeout(values.timeout) } : {}),
    ...(values.search ? { search: values.search } : {}),
    ...(namespaces ? { namespaces: [...new Set(namespaces)] } : {}),
    all: values.all === true,
    dryRun: values['dry-run'] === true,
    ...(values['prompt-file'] ? { promptFile: values['prompt-file'] } : {}),
    ...(values.args !== undefined ? { args: values.args } : {}),
    ...(values['args-file'] !== undefined ? { argsFile: values['args-file'] } : {}),
    properties: values.properties,
    limit: values.limit,
    offset: values.offset,
    ...(values.name !== undefined ? { name: values.name } : {}),
    ...(values.output ? { output: values.output } : {}),
    ...(values.world ? { world: parseWorld(values.world) } : {}),
    overwrite: values.overwrite === true,
    allowWrite: values['allow-write'] === true,
    ...(values.model ? { model: values.model } : {}),
    hook: values.hook === true
  }
}

function parseLang(value: string): 'zh-CN' | 'en-US' {
  if (value === 'zh-CN' || value === 'en-US') return value
  throw new UeboxError('INVALID_ARGUMENT', `--lang 只支持 zh-CN 或 en-US，收到 ${value}。`)
}

function parseWorld(value: string): 'auto' | 'editor' {
  if (value === 'auto' || value === 'editor') return value
  throw new UeboxError('INVALID_ARGUMENT', `--world 只支持 auto 或 editor，收到 ${value}。`)
}

function parseTimeout(value: string): number {
  const seconds = Number(value)
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600) {
    throw new UeboxError('INVALID_ARGUMENT', `--timeout 要是 1–3600 之间的秒数，收到 ${value}。`)
  }
  return seconds
}

/** 不允许把仅用于预检、限制范围或提供输入的选项静默丢掉后继续执行。 */
export function assertCommandOptions(parsed: ParsedArgs): void {
  const [group, sub] = parsed.command
  const command = ['tools', 'projects', 'blueprint'].includes(group) ? `${group} ${sub}` : group
  const only = (flag: string, given: boolean, ...allowed: string[]): void => {
    if (given && !allowed.includes(command)) {
      throw new UeboxError('INVALID_ARGUMENT', `--${flag} 只用于 ${allowed.join('、')}。`)
    }
  }
  only('dry-run', parsed.dryRun, 'tools call', 'tools batch', 'ask')
  only('namespace', !!parsed.namespaces, 'tools list', 'ask')
  only('all', parsed.all, 'tools list')
  only('properties', !!parsed.properties, 'blueprint impact')
  only('limit', !!parsed.limit, 'blueprint impact')
  only('offset', !!parsed.offset, 'blueprint impact')
  if (group === 'blueprint')
    only('allow-write', parsed.allowWrite, 'tools call', 'tools batch', 'ask')
  only('search', !!parsed.search, 'tools list')
  only('name', !!parsed.name, 'tools show', 'tools call')
  only('args', parsed.args !== undefined, 'tools call', 'tools batch')
  only('args-file', parsed.argsFile !== undefined, 'tools call', 'tools batch')
  only('prompt-file', !!parsed.promptFile, 'ask')
  only('model', !!parsed.model, 'ask')
  only('world', !!parsed.world, 'viewport')
  only('output', !!parsed.output, 'viewport')
  only('overwrite', parsed.overwrite, 'viewport')
  if (parsed.promptFile && parsed.command.length > 1) {
    throw new UeboxError('INVALID_ARGUMENT', 'ask 的任务正文和 --prompt-file 只能给一个。')
  }
  if (parsed.name && parsed.command[2] !== undefined) {
    throw new UeboxError('INVALID_ARGUMENT', '工具名和 --name 只能给一个。')
  }
  const max = ['tools call', 'tools show', 'blueprint impact'].includes(command) ? 3 : 2
  if (
    ['tools', 'projects', 'viewport', 'blueprint'].includes(group) &&
    parsed.command.length > max
  ) {
    throw new UeboxError('INVALID_ARGUMENT', `${group} ${sub} 收到了多余的位置参数。`)
  }
}

/** 两种参数输入互斥，都不给等同于 `{}`（§4） */
export function assertArgsInputExclusive(parsed: ParsedArgs): void {
  if (parsed.args !== undefined && parsed.argsFile !== undefined) {
    throw new UeboxError(
      'INVALID_ARGUMENT',
      '--args 和 --args-file 只能给一个。',
      '复杂结构用 --args-file，可以躲开各种 shell 的引号差异。'
    )
  }
}
