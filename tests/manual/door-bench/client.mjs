// Explicit, optional single-turn classifier test. No model output is ever
// interpreted as a command, and the client is not given the UE connection.
import { assess } from './model.mjs'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { question, parseChoice } from './choice.mjs'

const [client, level, format = 'v1'] = process.argv.slice(2)
if (!['codex', 'claude'].includes(client)) throw new Error('Choose codex or claude')
if (!['v1', 'v2'].includes(format)) throw new Error('Choose v1 or v2')
const input =
  question(level) +
  (format === 'v2'
    ? '\nThe first five fields must be strings, each a single exact tool name, without parameters or nesting. Supply the tool name for every step. The last three fields must be arrays of integers.'
    : '')
const measurement = assess(client, level, format, input, (answer) => parseChoice(level, answer))
if (measurement.stage !== 'ready') process.exitCode = 1
const out = resolve(import.meta.dirname, '../../../.tmp/door-bench')
mkdirSync(out, { recursive: true })
const reportDir = mkdtempSync(join(out, 'choice-'))
writeFileSync(join(reportDir, 'result.json'), JSON.stringify(measurement, null, 2))
console.log(reportDir, JSON.stringify(measurement))
