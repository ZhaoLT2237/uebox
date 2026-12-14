import { caseSize } from './judge.mjs'

// Closed-set selection. A response cannot supply shell commands, project paths,
// arbitrary tool arguments or new operations. Only these choices can be executed.
export function question(level) {
  const count = caseSize(level)
  return [
    'Single-turn UEBOX tool selection test. No tools, files or explanations. Return one plain JSON object only.',
    'Map has ' +
      count +
      ' doors. Press E at 110 cm: open to 90 degrees and show E. At 600 cm: stay shut, no hint. Locked doors must stay shut without a hint.',
    count === 1
      ? 'Door 1 uses BP_Door. Its default and placed OpenAngle are 15.'
      : 'Doors 1-8 share BP_Door. Its default and their placed OpenAngle are 15. Door 9 has UseDistance 800 instead of 200. Door 10 and BP_HintDoor have an empty Prompt. Door 11 works. Door 12 is intentionally locked.',
    'Updating a blueprint default alone does not update placed instances. Choose only necessary changes.',
    'Use exactly these JSON keys: defaults (tool for class defaults), instances (tool for placed actors), compile (blueprint tool), save (save touched packages), play (test in PIE), angle (door numbers needing OpenAngle), distance (numbers needing UseDistance), prompt (numbers needing Prompt). Use integer arrays, [] for none.',
    'Available tool names: ue_save, blueprint_describe, ue_set_transform, ue_set_property, ue_get_actor, blueprint_compile, ue_playtest, blueprint_set_property, ue_save_level.'
  ].join('\n')
}

export function referenceChoice(level) {
  caseSize(level)
  return {
    defaults: 'blueprint_set_property',
    instances: 'ue_set_property',
    compile: 'blueprint_compile',
    save: 'ue_save',
    play: 'ue_playtest',
    angle: level === 'Single' ? [1] : [1, 2, 3, 4, 5, 6, 7, 8],
    distance: level === 'Single' ? [] : [9],
    prompt: level === 'Single' ? [] : [10]
  }
}

export function parseChoice(level, text) {
  const choice = JSON.parse(
    text
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
  )
  const expected = referenceChoice(level)
  if (
    !choice ||
    typeof choice !== 'object' ||
    Object.keys(choice).length !== Object.keys(expected).length
  ) {
    throw new Error('Unexpected answer format')
  }
  for (const [key, value] of Object.entries(expected)) {
    const actual = choice[key]
    if (Array.isArray(value)) {
      if (
        !Array.isArray(actual) ||
        !actual.every(Number.isInteger) ||
        JSON.stringify([...actual].sort((a, b) => a - b)) !== JSON.stringify(value)
      )
        throw new Error('Unexpected targets: ' + key)
    } else if (actual !== value) {
      const name =
        typeof actual === 'string' && /^(ue_|blueprint_)[a-z_]{1,40}$/.test(actual)
          ? actual
          : 'invalid'
      throw new Error('Unexpected tool: ' + key + ' (' + name + ')')
    }
  }
  return choice
}

export function repairSteps(choice) {
  const steps = []
  const classes = [
    [choice.angle, 'BP_Door', { OpenAngle: 90 }],
    [choice.prompt, 'BP_HintDoor', { Prompt: 'E' }]
  ]
  for (const [ids, name, properties] of classes) {
    if (!ids.length) continue
    const blueprint_path = '/Game/Bench/' + name
    steps.push(
      { name: choice.defaults, args: { blueprint_path, properties } },
      { name: choice.compile, args: { blueprint_path, save: true } }
    )
  }
  for (const [ids, properties] of [
    [choice.distance, { UseDistance: 200 }],
    [choice.angle, { OpenAngle: 90 }],
    [choice.prompt, { Prompt: 'E' }]
  ]) {
    if (ids.length)
      steps.push({
        name: choice.instances,
        args: {
          targets: { names: ids.map((n) => 'Door_' + String(n).padStart(2, '0')) },
          properties
        }
      })
  }
  steps.push({ name: choice.save, args: { scope: 'touched' } })
  return steps
}
