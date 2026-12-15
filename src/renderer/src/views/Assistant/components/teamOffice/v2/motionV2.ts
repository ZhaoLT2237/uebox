import type { Actor, Pose } from '../officeSim'

/** 同一拍驱动身体、表情、手势和随身物。每项是一格关键帧，重复值是停顿。 */
const TRACKS: Record<Exclude<Pose, 'walk'>, [fps: number, keys: number[]]> = {
  stand: [4, [0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 2, 2, 2, 0]],
  sit: [4, [0, 0, 0, 1, 1, 0, 0, 0, 0, 2, 2, 2, 0, 0]],
  type: [10, [0, 1, 2, 3, 0, 1, 2, 3, 4, 4, 4, 4, 0, 1, 2, 3]],
  read: [6, [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 4, 3, 0]],
  lean: [5, [0, 1, 2, 3, 3, 3, 3, 3, 2, 1, 0, 0, 0]],
  look: [5, [0, 0, 1, 2, 2, 2, 2, 1, 0, 0, 0, 0]],
  play: [9, [0, 1, 0, 2, 2, 3, 1, 0, 0, 3, 2, 0]],
  sleep: [3, [0, 0, 1, 1, 2, 2, 2, 1, 1, 0, 0, 0]],
  cheer: [9, [0, 1, 2, 3, 3, 2, 1, 2, 3, 3, 2, 1, 0, 0, 0, 0]],
  drink: [8, [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 4, 3, 3, 4, 4, 3, 2, 1, 0, 0, 0, 0]],
  water: [6, [0, 0, 1, 2, 3, 3, 3, 2, 3, 3, 2, 1, 0, 0]],
  gaze: [3, [0, 0, 1, 2, 2, 2, 2, 2, 2, 1, 0, 0, 0]],
  write: [10, [0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 8, 7, 6]],
  facepalm: [6, [0, 1, 2, 3, 3, 3, 4, 3, 5, 3, 3, 3, 3, 2, 1, 0, 0, 0]],
  chat: [8, [0, 1, 2, 3, 2, 2, 3, 2, 1, 0, 1, 2, 1, 0, 0, 0, 0]],
  stretch: [6, [0, 1, 2, 3, 3, 3, 3, 3, 2, 1, 0, 0]]
}

export interface SpritePose {
  action: Pose
  seated: boolean
  key: number
  /** 走路每 12 格一轮，脚尖着地、蹬地、提膝、向前摆各一拍，左右脚错开半轮 */
  walk: number
  lift: number
  dx: number
  dy: number
  closed: boolean
  talking: boolean
  t: number
  seed: number
}

export function spritePose(
  actor: Pick<Actor, 'pose' | 'stride' | 'style' | 'seated'>,
  t: number,
  blink: boolean
): SpritePose {
  const { pose: action, style: seed, seated } = actor
  const walk = action === 'walk' ? Math.floor(actor.stride * 2) % 8 : -1
  let key = walk
  if (action !== 'walk') {
    const [fps, keys] = TRACKS[action]
    key = keys[Math.floor((t + seed * 0.71) * fps) % keys.length]!
  }
  let dx = 0
  let dy = 0
  let closed = blink
  let lift = 0
  switch (action) {
    case 'walk':
      lift = key % 4 >= 2 ? 1 : 0
      break
    case 'stand':
    case 'sit':
      dy = key === 1 ? 1 : 0
      dx = key === 2 ? -1 : 0
      break
    case 'type':
      dx = key === 4 ? 0 : 1
      dy = key === 4 ? 1 : 0
      break
    case 'read':
      dy = key === 1 || key === 2 ? 1 : 0
      dx = key === 2 ? 1 : 0
      break
    case 'lean':
      dx = -Math.min(2, key)
      break
    case 'look':
      dx = key
      dy = key === 2 ? 1 : 0
      break
    case 'play':
      dx = key === 2 ? 1 : key === 3 ? -1 : 0
      break
    case 'sleep':
      closed = true
      dx = seated ? 2 : 1
      dy = (seated ? 3 : 1) + (key > 0 ? 1 : 0)
      break
    case 'cheer':
      lift = !seated && key === 3 ? 1 : 0
      dy = key === 0 ? 1 : 0
      closed ||= key >= 2
      break
    case 'drink':
      dx = key >= 2 ? 1 : 0
      closed ||= key === 4
      break
    case 'water':
      dx = key >= 2 ? 1 : 0
      dy = key === 3 ? 1 : 0
      break
    case 'gaze':
      dx = key > 0 ? -1 : 0
      break
    case 'write':
      dx = key === 8 ? -1 : 0
      dy = key >= 4 && key < 7 ? 1 : 0
      break
    case 'facepalm':
      dx = key === 4 ? -1 : key === 5 ? 1 : 0
      dy = key >= 2 ? 1 : 0
      closed ||= key >= 2
      break
    case 'chat':
      dx = key === 3 ? 1 : 0
      dy = key === 1 ? 1 : 0
      break
    case 'stretch':
      dx = key === 3 ? -1 : 0
      closed ||= key === 3
      break
  }
  return {
    action,
    seated,
    key,
    walk,
    lift,
    dx,
    dy,
    closed,
    talking: action === 'chat' && (key === 1 || key === 3),
    t,
    seed
  }
}

// 着地那只脚每拍向后移 1.5 格，抵消人物的位移。另一只屈膝向前跨。
const STEP_X = [9, 8, 6, 5, 3, 4, 6, 8]
const STEP_UP = [0, 0, 0, 0, 0, 2, 3, 1]

export function foot(g: SpritePose, far: boolean): { x: number; y: number } {
  if (g.walk < 0)
    return { x: far ? 4 : 7, y: g.action === 'cheer' && g.lift ? (far ? 23 : 24) : 25 }
  const phase = (g.walk + (far ? 4 : 0)) % 8
  return { x: STEP_X[phase]!, y: 25 + g.lift - STEP_UP[phase]! }
}
