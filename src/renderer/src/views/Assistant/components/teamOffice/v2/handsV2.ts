import { C } from './artV2'
import type { Body } from './drawV2'

type Point = [x: number, y: number]

/** 先画整条手臂的轮廓再上色，肘部相接处不会多出一道黑线。 */
function sleeve(b: Body, ...joints: Point[]): void {
  const [hi, mid, lo] = b.shirt
  for (const outline of [true, false]) {
    for (let j = 1; j < joints.length; j++) {
      const [x, y] = joints[j - 1]!
      const [u, v] = joints[j]!
      const n = Math.max(1, Math.abs(u - x), Math.abs(v - y))
      for (let i = j === 1 ? 0 : 1; i <= n; i++) {
        const px = x + Math.round(((u - x) * i) / n)
        const py = y + Math.round(((v - y) * i) / n)
        if (outline) {
          b.P(px - 1, py, 4, 3, C.crewInk)
          b.P(px, py - 1, 2, 5, C.crewInk)
        } else {
          b.P(px, py, 2, 3, lo)
          b.P(px, py, 2, 2, mid)
        }
      }
    }
  }
  const [x, y] = joints[0]!
  b.P(x + 1, y, 1, 1, hi)
}

function palm(b: Body, x: number, y: number): void {
  b.P(x - 1, y, 4, 2, C.crewInk)
  b.P(x, y - 1, 2, 1, C.crewInk)
  b.P(x, y + 1, 2, 2, b.hand === b.skin ? b.skinLine : C.steelLight)
  b.P(x, y, 2, 2, b.hand)
}

function mug(b: Body, rise: number): void {
  const { P, g } = b
  const x = 11 - Math.floor(rise / 2)
  const y = 10 - Math.min(rise, 3)
  sleeve(b, [4, 11], [6, 12], [x - 2, y + 1])
  P(x - 1, y - 1, 6, 6, C.crewInk)
  P(x + 4, y, 2, 3, C.cream)
  P(x + 4, y + 1, 1, 1, C.crewInk)
  P(x, y, 4, 4, C.cream)
  P(x, y, 4, 1, rise === 4 ? C.glint : C.woodDark)
  if (rise !== 4) P(x + 1, y, 2, 1, C.woodDeep)
  P(x + 3, y + 1, 1, 2, C.glint)
  P(x + 1, y + 2, 2, 1, C.rose)
  palm(b, x - 2, y + 2)
  if (rise < 2) {
    const puff = Math.floor(g.t * 4) % 4
    P(x + 2, y - 2, 1, 1, C.creamDark)
    P(x + 1 + (puff > 1 ? 1 : 0), y - 3 - (puff % 2), 1, 1, C.creamMid)
  }
}

/** 收到工作进度时，卡片上的人也能看出在翻页、敲键盘或试玩。 */
export function arms(b: Body): void {
  const { P, g } = b
  const { action, key: k } = g
  const [hi, mid, lo] = b.shirt
  const reach = (elbow: Point, wrist: Point, hand: Point): void => {
    sleeve(b, [4, 11], elbow, wrist)
    palm(b, ...hand)
  }
  switch (action) {
    case 'type': {
      // 手腕落在键盘上方，左右交替敲两组，停下读一下屏幕。
      const y = g.seated ? 9 : 12
      const right = k === 0 || k === 2 ? 0 : 1
      const left = k === 1 || k === 3 ? 0 : 1
      sleeve(b, [9, 11], [13, y + right])
      palm(b, 14, y - 1 + right)
      reach([6, 12], [10, y + left], [11, y - 1 + left])
      if (!g.seated) {
        // 卡片里没有桌面，补上键盘前沿，按下的键在指尖下亮起。
        P(7, y + 3, 11, 3, C.crewInk)
        for (let x = 8; x <= 16; x += 2) P(x, y + 3, 1, 1, C.steelLight)
        if (k !== 4) P(left ? 12 : 14, y + 3, 1, 1, C.glint)
        P(9, y + 4, 7, 1, C.screenGlow)
      }
      break
    }
    case 'read': {
      if (b.carrying !== 'book') {
        // 工位上跟着屏幕逐行读，手在鼠标上滚动。
        reach([6, 12], [10, 10], [12, k === 3 ? 8 : 9])
        P(14, 10, 2, 1, C.bezelLight)
        P(14, 9, 1, 1, C.screenGlow)
        break
      }
      const y = k === 2 ? 10 : 9
      P(7, y, 10, 6, C.crewInk)
      P(8, y, 8, 5, C.cream)
      P(7, y + 4, 10, 1, C.teal)
      P(11, y, 1, 5, C.creamDark)
      for (const line of [1, 3]) {
        P(8, y + line, 2, 1, C.creamDark)
        P(13, y + line, 2, 1, C.creamDark)
      }
      if (k >= 3) {
        P(k === 3 ? 12 : 10, y - 1, 2, 5, C.cloud)
        P(11, y - 2, 1, 1, C.creamMid)
      }
      palm(b, 15, y + 3)
      reach([4, 13], [6, y + 3], [7, y + 3])
      break
    }
    case 'look': {
      // 向前凑，手搭在额前挡光。
      const x = 12 + k
      reach([10, 11], [x, 6 - k], [x, 5 - k])
      P(x - 1, 5 - k, 2, 1, b.hand)
      break
    }
    case 'lean':
      // 靠在椅背上，屈臂枕着后脑。
      reach([0, 10], [-1, 8 - k], [-1, 7 - k])
      break
    case 'play': {
      const y = k === 2 ? 9 : 10
      sleeve(b, [4, 11], [7, y + 1])
      P(7, y, 9, 4, C.crewInk)
      P(8, y, 7, 3, C.steelLight)
      P(10, y, 1, 3, C.crewInk)
      P(9, y + 1, 3, 1, C.crewInk)
      palm(b, 6, y + (k === 3 ? 0 : 1))
      palm(b, 15, y + (k === 1 ? 0 : 1))
      P(12, y + 1, 1, 1, k === 1 ? C.glint : C.roseLight)
      P(13, y, 1, 1, k === 3 ? C.glint : C.screenGlow)
      break
    }
    case 'sleep': {
      const y = g.seated ? 13 : 11
      P(5, y, 9, 2, lo)
      P(6, y, 7, 1, mid)
      P(4, y + 1, 8, 2, mid)
      P(5, y + 1, 5, 1, hi)
      palm(b, k === 2 ? 10 : 11, y + 1)
      break
    }
    case 'drink':
      mug(b, k)
      break
    case 'stretch':
    case 'cheer': {
      const high = action === 'stretch'
      const y = (high ? [9, 6, 2, 0] : [11, 8, 4, 1])[k]!
      const x = (high ? [1, 0, 0, 1] : [1, -1, -2, -2])[k]!
      for (const far of [true, false]) {
        const u = far ? x : 11 - x
        const v = far || high ? y : y + (k === 3 ? 1 : -1)
        const elbow: Point = [far ? 0 : 11, Math.round((v + 12) / 2)]
        sleeve(b, [far ? 3 : 9, 11], elbow, [u, v + 1])
        palm(b, u, v)
      }
      if (!high && k === 3) {
        P(15, -2, 1, 3, C.sun)
        P(14, -1, 3, 1, C.star)
        P(-4, 2, 1, 1, C.sun)
      }
      break
    }
    case 'water': {
      const y = 11 - Math.min(k, 2)
      reach([6, 13], [8, 12], [9, 11])
      P(10, y - 1, 4, 3, C.tealLight)
      P(11, y, 2, 1, C.crewInk)
      P(9, y + 1, 6, 4, C.tealDark)
      P(10, y + 1, 4, 3, C.teal)
      P(10, y + 1, 3, 1, C.screenGlow)
      P(14, y + 2, 2, 1, C.tealLight)
      P(15, y + 1, 1, k + 1, C.tealLight)
      P(16, y + 1 + k, 1, 1, C.tealLight)
      if (k >= 2) {
        const drop = Math.floor(g.t * 12) % 6
        P(16, y + 2 + k + drop, 1, 2, C.skyDayLight)
        P(17, y + 5 + k + drop, 1, 1, C.skyDay)
      }
      break
    }
    case 'write': {
      // 写满两行后收笔看一眼。纸面在手后，笔尖一直跟随笔迹。
      const x = 10 + (k % 4)
      const y = k < 4 ? 10 : 12
      P(8, 8, 8, 9, C.crewInk)
      P(9, 9, 6, 7, C.cream)
      P(10, 8, 4, 1, C.brass)
      P(10, 10, Math.min(4, k + 1), 1, C.tealDark)
      if (k >= 4) P(10, 12, Math.min(4, k - 3), 1, C.tealDark)
      P(10, 14, 3, 1, C.creamDark)
      palm(b, 14, 13)
      if (k === 8) reach([4, 13], [6, 10], [6, 9])
      else reach([5, 13], [x - 3, y + 1], [x - 2, y + 1])
      const px = k === 8 ? 7 : x
      const py = k === 8 ? 8 : y
      for (let i = 0; i < 4; i++) {
        P(px - i, py + i, 2, 1, C.crewInk)
        P(px - i, py + i, 1, 1, i === 0 ? C.steel : i === 3 ? C.rose : C.sun)
      }
      break
    }
    case 'facepalm': {
      const x = 6 + g.dx
      const y = 12 - 2 * Math.min(k, 3)
      reach([4, 13], [x - 1, y + 2], [x, y])
      P(x + 1, y - 1, 2, 3, b.hand)
      P(x, y + 1, 3, 1, b.skinShade)
      P(x + 2, y - 2, 1, 2, b.skinLine)
      if (k >= 3) {
        P(x - 1, y, 1, 2, b.hand)
        P(x + 5, 3, 1, 2, C.codeC)
        P(x + 5, 4, 1, 1, C.glint)
      }
      break
    }
    case 'chat':
      reach([7, 13], [10 + k, 11 - k], [11 + k, 10 - k])
      if (k >= 2) P(11 + k, 9 - k, 1, 1, b.hand)
      break
    case 'gaze':
      reach([2, 13], [1, 14 - k], [0, 15 - k])
      break
    case 'walk': {
      if (b.carrying === 'cup') {
        mug(b, 0)
        break
      }
      const swing = [-3, -2, 0, 2, 4, 3, 1, -1][k]!
      const x = 4 + swing
      const y = 16 - Math.round(Math.abs(swing) / 2)
      reach([4 + Math.round(swing / 2), 13], [x, y - 1], [x, y])
      break
    }
    case 'sit':
      reach([6, 12], [9, 11], [11, 10 + (k === 2 ? 1 : 0)])
      break
    case 'stand':
      reach([3, 13], [3, 14], [3, k === 1 ? 16 : 15])
      break
  }
}
