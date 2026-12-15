import { describe, expect, it } from 'vitest'

import { MODEL_LOOKS, modelLook } from '../modelLook'
import { computeLayout, minSceneWidth, OfficeSim, seededRandom, type Pose } from '../officeSim'
import { BAY, C, V2_PROFILE } from './artV2'
import { drawPortraitV2, PORTRAIT_BLEED, PORTRAIT_H, PORTRAIT_W } from './drawV2'
import { bayWindow, paintHarbor } from './harbor'
import { foot, spritePose } from './motionV2'
import { findHoles } from './spritesV2'

describe('素材里的洞', () => {
  it('被不透明像素围住的透明区才算洞，连着边的不算，一两个像素的毛边不算', () => {
    const map = [
      '..........',
      '.########.',
      '.#..#...#.',
      '.#..#...#.',
      '.########.',
      '.#.######.',
      '.########.'
    ]
    const holes = findHoles((x, y) => (map[y]![x] === '#' ? 255 : 0), map[0]!.length, map.length)
    // 左边 2×2 和下面那 1 格太小，算毛边
    expect(holes).toEqual([{ x: 5, y: 2, w: 3, h: 2 }])
  })
})

describe('办公室的几何', () => {
  it('海湾钢窗始终在咖啡角和任务板之间，窄面板的立柱也不会切到日月', () => {
    for (const count of [0, 1, 3, 8]) {
      const ids = Array.from({ length: count }, (_, i) => String(i))
      for (const extra of [0, 40, 160, 480]) {
        const layout = computeLayout(minSceneWidth(count, V2_PROFILE) + extra, ids, V2_PROFILE)
        const bay = bayWindow(layout)
        expect(bay.left).toBeGreaterThan(layout.coolerX)
        expect(bay.left + bay.width).toBeLessThan(layout.boardX)
        expect(bay.bars[0]).toBe(0)
        expect(bay.bars.at(-1)).toBe(bay.width)
        expect(bay.bars.every((x) => Math.abs(bay.sunX - x) > 9)).toBe(true)
      }
    }
  })

  it('海湾在三个时段各用自己的天色和海色，重绘时楼和山不会跳动', () => {
    const frame = (phase: keyof typeof BAY): string[] => {
      const colors: string[] = []
      const ctx = {
        fillStyle: '',
        createLinearGradient: () => ({
          addColorStop: (_k: number, color: string) => colors.push(color)
        }),
        fillRect(x: number, y: number, w: number, h: number) {
          colors.push(`${this.fillStyle}:${x},${y},${w},${h}`)
        }
      }
      paintHarbor(ctx as unknown as CanvasRenderingContext2D, 300, 90, phase)
      return colors
    }
    for (const phase of ['day', 'dusk', 'night'] as const) {
      const commands = frame(phase)
      expect(commands.slice(0, 5)).toEqual(BAY[phase].sky)
      expect(commands.some((s) => s.startsWith(BAY[phase].water[1]))).toBe(true)
      expect(frame(phase)).toEqual(commands)
    }
  })

  it('最窄时工位不重叠、不压到白板，制作人站得下', () => {
    for (const count of [1, 3, 5, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `m${i}`)
      const layout = computeLayout(minSceneWidth(count, V2_PROFILE), ids, V2_PROFILE)
      const desks = [...layout.desks.values()]
      desks.forEach((desk, i) => {
        expect(desk.deskX + desk.deskW).toBeLessThanOrEqual(desk.x + desk.width)
        if (i > 0)
          expect(desk.seatX).toBeGreaterThanOrEqual(desks[i - 1]!.deskX + desks[i - 1]!.deskW)
      })
      expect(desks.at(-1)!.x + desks.at(-1)!.width).toBeLessThanOrEqual(layout.boardX)
      expect(desks[0]!.x).toBeGreaterThanOrEqual(V2_PROFILE.deskStart)
      expect(layout.producerX + V2_PROFILE.spriteW).toBeLessThanOrEqual(layout.width)
    }
  })

  it('开工的人坐回自己的工位', () => {
    const sim = new OfficeSim(320, { random: seededRandom(1), profile: V2_PROFILE })
    sim.sync(
      [{ id: 'a', name: 'a', style: 0, crew: 0, mode: { kind: 'idle' } }],
      { kind: 'idle' },
      { fresh: true }
    )
    for (let t = 0; t < 3; t += 1 / 30) sim.step(1 / 30)
    sim.sync([{ id: 'a', name: 'a', style: 0, crew: 0, mode: { kind: 'work', tool: 'write' } }], {
      kind: 'idle'
    })
    for (let t = 0; t < 12; t += 1 / 30) sim.step(1 / 30)
    const a = sim.actors.get('a')!
    expect(a.seated).toBe(true)
    expect(a.x).toBe(sim.layout.desks.get('a')!.seatX)
    expect(sim.headOf(a).y).toBe(V2_PROFILE.floorY - V2_PROFILE.spriteH + 1 + V2_PROFILE.sitDrop)
  })
})

describe('照模型画的小人', () => {
  /** 只记画到了哪儿、画了什么的假画布 */
  function recorder(): { ctx: CanvasRenderingContext2D; rects: string[]; out: string[] } {
    const rects: string[] = []
    const out: string[] = []
    const ctx = {
      fillStyle: '',
      globalAlpha: 1,
      clearRect: () => undefined,
      fillRect(x: number, y: number, w: number, h: number) {
        rects.push(`${x},${y},${w},${h},${this.fillStyle}`)
        if (x < 0 || y < 0 || x + w > PORTRAIT_W || y + h > PORTRAIT_H)
          out.push(`${x},${y},${w},${h}`)
      }
    }
    return { ctx: ctx as unknown as CanvasRenderingContext2D, rects, out }
  }

  const POSES: Pose[] = [
    'stand',
    'walk',
    'sit',
    'type',
    'read',
    'lean',
    'look',
    'play',
    'sleep',
    'cheer',
    'drink',
    'water',
    'gaze',
    'write',
    'facepalm',
    'chat',
    'stretch'
  ]

  it('认得出小米的 MiMo，别家的照旧', () => {
    expect(modelLook({ modelId: 'xiaomi/mimo-v2.6-pro' })).toBe('mimo')
    expect(modelLook({ modelId: 'MiniMax-M3' })).toBe('minimax')
    expect(modelLook({ modelId: 'doubao-seed-2.1-pro' })).toBe('doubao')
    expect(modelLook({ modelId: 'some-unknown-model' })).toBeUndefined()
  })

  it('名片上的每个动作都画在画布里：耳朵、尾巴、甩起来的头发不被裁掉', () => {
    for (const look of [...MODEL_LOOKS, undefined]) {
      for (const pose of POSES) {
        // 走一整圈相位、摇一整圈尾巴
        for (let time = 0; time < 5; time += 0.17) {
          const { ctx, out } = recorder()
          drawPortraitV2(ctx, { crew: 0, style: 1, look, producer: true }, pose, time)
          expect(out, `${look} ${pose} t=${time.toFixed(2)}`).toEqual([])
        }
      }
    }
  })

  it('迈步跟着位移，左右脚各有一拍提膝，支撑脚始终踩在地面上', () => {
    const steps = Array.from({ length: 8 }, (_, i) => {
      const actor = { pose: 'walk' as const, stride: i / 2, style: 1, seated: false }
      const g = spritePose(actor, 0, false)
      expect(spritePose(actor, 10, false).walk).toBe(g.walk)
      const left = foot(g, true)
      const right = foot(g, false)
      expect(Math.max(left.y, right.y) - g.lift).toBe(25)
      return [left.x, left.y, right.x, right.y].join(',')
    })
    expect(new Set(steps).size).toBe(8)
  })

  it('每个姿势自身都有动作，不靠眨眼或发梢摆动凑帧', () => {
    for (const pose of POSES) {
      const frames = new Set<string>()
      for (let i = 0; i < 48; i++) {
        const t = i / 12
        const g = spritePose({ pose, stride: t * 6, style: 0, seated: false }, t, false)
        const { ctx, rects } = recorder()
        // 默认短发没有尾巴、飘带和耳朵。排除定时眨眼的时段。
        if (t % 3.6 < 0.14) continue
        drawPortraitV2(ctx, { crew: 0, style: 0 }, pose, t)
        frames.add(rects.join('|'))
        if (pose === 'drink' && g.key === 4) expect(g.closed).toBe(true)
      }
      expect(frames.size, pose).toBeGreaterThanOrEqual(3)
    }
  })

  it('人物卡的按键和灯带不会被袖子覆盖', () => {
    for (const pose of ['type', 'play'] as const) {
      for (let i = 0; i < 24; i++) {
        const { ctx, rects } = recorder()
        drawPortraitV2(ctx, { crew: 0, style: 0, look: 'deepseek' }, pose, i / 12)
        const pixels = new Map<number, string>()
        for (const command of rects) {
          const [x, y, w, h, color] = command.split(',')
          for (let row = Number(y); row < Number(y) + Number(h); row++) {
            for (let col = Number(x); col < Number(x) + Number(w); col++) {
              pixels.set(row * PORTRAIT_W + col, color!)
            }
          }
        }
        const visible = [...pixels.values()]
        if (pose === 'type') expect(visible.filter((c) => c === C.screenGlow)).toHaveLength(7)
        else expect(visible.some((c) => c === C.screenGlow || c === C.roseLight)).toBe(true)
      }
    }
  })

  it('只有制作人戴金冠，所有模型和默认造型的皇冠都在头饰上方且不被裁掉', () => {
    for (const look of [...MODEL_LOOKS, undefined]) {
      for (const pose of ['write', 'chat', 'stand', 'walk'] as const) {
        const who = { crew: -1, style: 6, look }
        const boss = recorder()
        const member = recorder()
        drawPortraitV2(boss.ctx, { ...who, producer: true }, pose, 0.2)
        drawPortraitV2(member.ctx, who, pose, 0.2)
        expect(boss.out, `${look} ${pose}`).toEqual([])
        const aboveHead = (r: string): boolean => Number(r.split(',')[1]) < PORTRAIT_BLEED.top
        const crown = boss.rects.filter(aboveHead)
        expect(crown.some((r) => r.endsWith(C.sun))).toBe(true)
        expect(member.rects.filter(aboveHead)).toEqual([])
        if (look) expect(boss.rects.filter((r) => !aboveHead(r))).toEqual(member.rects)
      }
    }
  })

  it('同一个时刻画出来是同一帧；过一会儿会动', () => {
    const frame = (time: number): string => {
      const { ctx, rects } = recorder()
      drawPortraitV2(ctx, { crew: 0, style: 1, look: 'gemini' }, 'stand', time)
      return rects.join('|')
    }
    expect(frame(1)).toBe(frame(1))
    const frames = new Set(Array.from({ length: 30 }, (_, i) => frame(i * 0.17)))
    expect(frames.size).toBeGreaterThan(2)
  })
})
