// Isolated benchmark clients. No editor connection, shell, tools or project files.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function assess(client, level, format, input, parseAnswer) {
  if (!['codex', 'claude'].includes(client)) throw new Error('Unknown benchmark client')
  const codex = client === 'codex'
  const modules = join(process.env.APPDATA, 'npm/node_modules')
  const exe = codex ? process.execPath : join(modules, '@anthropic-ai/claude-code/bin/claude.exe')
  const head = codex ? [join(modules, '@openai/codex/bin/codex.js')] : []
  const args = codex
    ? [
        'exec',
        '--ephemeral',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '--ignore-user-config',
        '--disable',
        'shell_tool',
        '--disable',
        'apps',
        '--disable',
        'multi_agent',
        '--disable',
        'multi_agent_v2',
        '-c',
        'web_search="disabled"',
        '--json',
        '-'
      ]
    : [
        '-p',
        ...(format === 'discovery' ? ['--model', 'claude-opus-5-5'] : []),
        '--tools',
        '',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--disable-slash-commands',
        '--setting-sources',
        'user',
        '--output-format',
        'json',
        '--max-budget-usd',
        format === 'discovery' ? '0.50' : '0.25',
        '--system-prompt',
        'Return only the requested JSON, no tool use.'
      ]
  const cwd = mkdtempSync(join(tmpdir(), 'door-choice-'))
  const opts = {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 90000,
    maxBuffer: 2 * 1024 * 1024
  }
  const version = spawnSync(exe, [...head, '--version'], opts).stdout?.trim()
  const measurement = { client, version, level, format, model: null, costUsd: null, usage: null }
  const begin = Date.now()
  const result = spawnSync(exe, [...head, ...args], { ...opts, input })
  measurement.ms = Date.now() - begin
  measurement.exitCode = result.status
  try {
    let answer
    if (codex) {
      const events = result.stdout
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line))
      const completed = events.find((e) => e.type === 'turn.completed')
      measurement.usage = completed?.usage ?? null
      answer = events.findLast(
        (e) => e.item?.type === 'agent_message' && e.type === 'item.completed'
      )?.item.text
      if (events.some((e) => e.item && !['agent_message', 'reasoning'].includes(e.item.type)))
        throw new Error('Unexpected tool activity')
    } else {
      const response = JSON.parse(result.stdout)
      measurement.costUsd = response.total_cost_usd ?? null
      measurement.model = Object.keys(response.modelUsage ?? {})[0] ?? null
      const { input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens } =
        response.usage ?? {}
      measurement.usage = {
        input_tokens,
        output_tokens,
        cache_creation_input_tokens,
        cache_read_input_tokens
      }
      if (!response.is_error) answer = response.result
    }
    if (result.status !== 0 || !answer) throw new Error('No answer')
    measurement.stage = 'selection'
    measurement.choice = parseAnswer(answer)
    measurement.stage = 'ready'
  } catch (e) {
    measurement.stage ??= 'connection'
    measurement.error =
      result.error?.code ??
      (measurement.stage === 'selection' &&
      e.message.startsWith('Unexpected ') &&
      !(e instanceof SyntaxError)
        ? e.message
        : 'No valid response')
  }

  return measurement
}
