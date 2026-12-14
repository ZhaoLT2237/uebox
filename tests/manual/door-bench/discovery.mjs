import { caseSize } from './judge.mjs'

const fields = ['OpenAngle', 'UseDistance', 'Prompt', 'bLocked']
const bp = /^\/Game\/Bench\/BP_(?:Door|StandardDoor|HintDoor)$/
const label = /^Door_(0[1-9]|1[0-2])$/

// Only pass the synthetic fixture's values to a benchmark client. Never
// forward logs, user data, local paths, credentials or arbitrary text.
export function observations(level, page) {
  if (
    page.map !== '/Game/Bench/' + level ||
    page.next_offset !== null ||
    page.offset !== 0 ||
    page.instances.length !== page.total
  )
    throw new Error('Incomplete level scan')
  const doors = page.instances.filter((row) => bp.test(row.blueprint_path))
  if (
    doors.length !== caseSize(level) ||
    new Set(doors.map((row) => row.name)).size !== doors.length
  ) {
    throw new Error('Missing or ambiguous doors')
  }
  const read = (key, text) => {
    if (key === 'Prompt' && ['', 'E'].includes(text)) return text
    if (key === 'bLocked' && /^(true|false)$/i.test(text)) return text.toLowerCase() === 'true'
    if (
      ['UseDistance', 'OpenAngle'].includes(key) &&
      /^-?\d+(\.\d+)?$/.test(text) &&
      Number.isFinite(Number(text))
    )
      return Number(text)
    throw new Error('Missing or unexpected fixture value for ' + key)
  }
  const defaults = {}
  const instances = {}
  for (const row of doors) {
    if (!label.test(row.name) || row.properties_truncated || row.unavailable.length)
      throw new Error('Incomplete or invalid fixture instance')
    const properties = {}
    const initial = {}
    for (const name of fields) {
      const value = row.values.find((v) => v.name === name)
      properties[name] = read(name, value?.actual)
      initial[name] = read(name, value?.default)
    }
    defaults[row.blueprint_path] = initial
    instances[row.name] = { blueprint: row.blueprint_path, ...properties }
  }
  return { defaults, instances }
}

export function requestChanges(facts, phase) {
  return [
    '需求：这个关卡的门和以后新放的同类门都应在 200 cm 内显示 E 提示，按 E 打开 90 度。保留上锁设计。不要修改正常对象或无关字段。',
    '以下是 UE 编辑器当前读回的类默认值和已有实例值。',
    JSON.stringify(facts),
    phase === 'defaults'
      ? '当前仅决定要修改的类默认值。按蓝图包路径组织修改。'
      : '当前仅决定需要修改的已有实例。按实例名组织修改。',
    '只返回 JSON 对象，键为目标，值为要修改的属性名到新值的对象。保持数值为数字。没有改动就返回 {}。'
  ].join('\n')
}

// Check scope and data types, never compare an answer to a reference patch.
// Only the local runner supplies tool names, saves and target project.
export function parseChanges(facts, phase, answer) {
  const edits = JSON.parse(
    answer
      .trim()
      .replace(/^\x60{3}(?:json)?\s*/i, '')
      .replace(/\s*\x60{3}$/, '')
  )
  const record = (o) => o && typeof o === 'object' && !Array.isArray(o)
  if (!record(edits) || !['defaults', 'instances'].includes(phase))
    throw new Error('Invalid change set')
  for (const [target, patch] of Object.entries(edits)) {
    const source = facts[phase]
    if (
      !Object.hasOwn(source, target) ||
      !record(patch) ||
      !Object.keys(patch).length ||
      (phase === 'instances' && (source[target].bLocked || target === 'Door_11')) ||
      (phase === 'defaults' &&
        Object.values(facts.instances).some((row) => row.blueprint === target && row.bLocked))
    ) {
      throw new Error('Unexpected or protected target')
    }
    for (const [key, value] of Object.entries(patch)) {
      if (
        source[target][key] === value ||
        !(
          (key === 'Prompt' && typeof value === 'string' && /^[A-Za-z0-9 ]{0,12}$/.test(value)) ||
          (key === 'OpenAngle' && Number.isFinite(value) && value >= 0 && value <= 180) ||
          (key === 'UseDistance' && Number.isFinite(value) && value >= 0 && value <= 2000)
        )
      )
        throw new Error('Unexpected or redundant property write')
    }
  }
  return edits
}

export function commands(phase, edits) {
  if (phase === 'defaults')
    return Object.entries(edits).flatMap(([blueprint_path, properties]) => [
      {
        name: 'blueprint_set_property',
        args: { blueprint_path, properties },
        expect: { compiled: true, saved: true }
      },
      {
        name: 'blueprint_compile',
        args: { blueprint_path, save: true },
        expect: { saved: true, status: 'UpToDate' }
      }
    ])
  const groups = new Map()
  for (const [name, properties] of Object.entries(edits)) {
    const id = JSON.stringify(properties)
    if (!groups.has(id)) groups.set(id, { targets: { names: [] }, properties })
    groups.get(id).targets.names.push(name)
  }
  return Array.from(groups.values(), (args) => ({
    name: 'ue_set_property',
    args,
    expect: { count: args.targets.names.length }
  }))
}

export function verifyState(initial, current) {
  for (const [path, d] of Object.entries(initial.defaults)) {
    const actual = current.defaults[path]
    if (
      !actual ||
      actual.bLocked !== d.bLocked ||
      actual.OpenAngle !== 90 ||
      actual.UseDistance !== 200 ||
      actual.Prompt !== 'E'
    )
      throw new Error('Incorrect saved default')
  }
  for (const [name, original] of Object.entries(initial.instances)) {
    const row = current.instances[name]
    if (
      !row ||
      row.blueprint !== original.blueprint ||
      original.bLocked !== row.bLocked ||
      (row.bLocked
        ? JSON.stringify(row) !== JSON.stringify(original)
        : row.OpenAngle !== 90 || row.UseDistance !== 200 || row.Prompt !== 'E')
    ) {
      throw new Error('Incorrect or unprotected instance ' + name)
    }
  }
}
