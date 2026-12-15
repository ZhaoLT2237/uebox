/** 钢窗外的海湾。静景按布局和时段缓存，每帧只画水光、船和飞鸟。 */
import type { Layout } from '../officeSim'
import { BAY, C } from './artV2'

type Ctx = CanvasRenderingContext2D
type Phase = keyof typeof BAY
const HORIZON = 43
const HEIGHT = 56
const TOP = 8
interface BayWindow {
  left: number
  width: number
  bars: number[]
  sunX: number
}

const cache = new WeakMap<Layout, { phase: Phase; canvas: HTMLCanvasElement; bay: BayWindow }>()

function noise(n: number): number {
  const v = Math.sin(n * 33.317) * 15974
  return v - Math.floor(v)
}

/** 横跨休息区和工位，避开左边的咖啡架和右边的任务板。窗棂间距随面板宽度调整。 */
export function bayWindow(layout: Layout): BayWindow {
  const previous = cache.get(layout)
  if (previous) return previous.bay
  const left = layout.plantX + 6
  const width = layout.boardX - 7 - left
  const panes = Math.max(1, Math.round(width / 62))
  const bars = Array.from({ length: panes + 1 }, (_, i) => Math.round((width * i) / panes))
  // 日月放在一块玻璃中间，不会被立柱切成两半
  const sunPane = Math.floor((panes - 1) / 4)
  const sunX = Math.round((bars[sunPane]! + bars[sunPane + 1]!) / 2)
  return { left, width, bars, sunX }
}

function band(ctx: Ctx, color: string, x: number, y: number, w: number, h = 1): void {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

/** 逐行画云团，用同一条轮廓的亮边、暖色中层和冷色阴影表现体积。 */
function cloud(ctx: Ctx, x: number, y: number, size: number, phase: Phase): void {
  const [rim, core, shade] = BAY[phase].cloud
  for (let i = -size; i <= size; i++) {
    const u = i / size
    const ridge = Math.max(0, 1 - Math.abs(u + 0.15) * 1.7, 0.65 - Math.abs(u - 0.5) * 1.8)
    const h = Math.round(ridge * 9 + 1.8 * noise(Math.floor(i / 4)) + 1.3 * Math.sin(i * 0.5))
    if (h < 1) continue
    const shadow = Math.floor(h * 0.45 + Math.sin(i * 0.4))
    band(ctx, rim, x + i, y - h, 1, h)
    if (h > 2) band(ctx, core, x + i, y - h + 2, 1, h - 2)
    if (shadow > 0) band(ctx, shade, x + i, y - shadow, 1, shadow)
  }
  band(ctx, rim, x - size - 6, y - 2, 12)
  band(ctx, core, x + 3, y + 1, size + 7)
}

export function paintHarbor(ctx: Ctx, width: number, sunX: number, phase: Phase): void {
  const p = BAY[phase]
  const night = phase === 'night'
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON)
  p.sky.forEach((color, i) => sky.addColorStop(i / (p.sky.length - 1), color))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, HORIZON)
  if (night) {
    for (let i = 0; i < width / 3; i++) {
      const x = Math.floor(noise(i) * width)
      const y = Math.floor(noise(i + 500) * 29)
      if (i % 13 === 0) {
        band(ctx, C.skyDay, x - 1, y, 3)
        band(ctx, C.skyDay, x, y - 1, 1, 3)
      }
      band(ctx, i % 2 ? C.star : C.steelLight, x, y, 1)
    }
  }

  const sunY = phase === 'dusk' ? 31 : width < 100 ? 24 : 21
  for (const radius of [23, 16, 11, 7]) {
    ctx.globalAlpha = radius === 7 ? 1 : night ? 0.05 : 0.14
    for (let y = -radius; y <= radius; y++) {
      const half = Math.round(Math.sqrt(radius * radius - y * y))
      band(ctx, p.sun, sunX - half, sunY + y, half * 2 + 1)
    }
  }
  ctx.globalAlpha = 1

  // 错开的积云，留一片开阔的天空给太阳和飞鸟
  for (let x = -3; x < width + 24; x += 85) {
    const y = 13 + Math.round(noise(x) * 14)
    if (Math.abs(x - sunX) > 24) cloud(ctx, x, y, 20 + Math.round(noise(x + 7) * 15), phase)
    cloud(ctx, x + 30, 34 + Math.floor(noise(x + 2) * 4), 18, phase)
  }
  // 三重山脊，中间低下去露出海面
  p.hills.forEach((tone, layer) => {
    for (let x = 0; x < width; x++) {
      const v = x + layer * 77
      const ridge = 4 * Math.sin(v / 19) + 2 * Math.cos(v / 8) + Math.sin(v / 3)
      const h = Math.round(9 - layer * 4 + ridge + noise(x) + 5 * Math.cos(x / 54))
      if (h > 0) band(ctx, tone, x, HORIZON - h, 1, h)
    }
  })

  // 远岸高楼：向海湾中部逐渐疏落，屋顶的天线和亮窗给出尺度
  for (let layer = 0; layer < 2; layer++) {
    for (let x = layer; x < width; ) {
      const seed = x + layer * 99
      const w = 3 + Math.floor(noise(seed + 2) * 6)
      const mass = Math.max(0, 1 - Math.abs(x / width - 0.79) * 3, 0.5 - x / 90)
      const h = Math.round((5 + noise(seed + 5) * 18) * mass) - layer * 4
      if (h > 1) {
        const y = HORIZON - h
        const front = p.towers[layer]!
        const side = p.towers[layer + 1]!
        band(ctx, front, x, y, w, h)
        band(ctx, side, x + w - 2, y, 2, h)
        if (h > 11) {
          band(ctx, side, x + 1, y - 2, w - 2, 2)
          band(ctx, side, x + 2, y - 5, 1, 4)
          band(ctx, night ? C.neon : p.sun, x + 2, y - 5, 1)
        }
        for (let row = 2; row < h; row += 3) {
          const light = noise(seed * 3 + row)
          if (light > 0.38) {
            const color = phase === 'day' || light < 0.65 ? p.reflection : C.lamp
            band(ctx, color, x + 1, y + row, light > 0.8 ? w - 2 : 1)
          }
        }
      }
      x += w + layer
    }
  }
  p.water.forEach((color, i) => band(ctx, color, 0, HORIZON + i * 4, width, 5))
  for (let i = 0; i < width; i++) {
    const x = Math.floor(noise(i + 44) * width)
    const y = HORIZON + Math.floor(noise(i + 55) * (HEIGHT - HORIZON))
    band(ctx, p.water[i % 3]!, x, y, 1 + (i % 6))
  }
}

/** 窗框和玻璃都裁在窗洞内，船驶到尽头时自然消失。 */
export function drawBay(ctx: Ctx, layout: Layout, phase: Phase, time: number): void {
  const bay = bayWindow(layout)
  const { left, width, bars, sunX } = bay
  let view = cache.get(layout)
  if (!view || view.phase !== phase) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = HEIGHT
    const sky = canvas.getContext('2d')
    if (!sky) return
    paintHarbor(sky, width, sunX, phase)
    view = { phase, canvas, bay }
    cache.set(layout, view)
  }
  ctx.save()
  ctx.translate(left, TOP)
  ctx.beginPath()
  ctx.rect(0, 0, width, HEIGHT)
  ctx.clip()
  ctx.drawImage(view.canvas, 0, 0)
  const p = BAY[phase]
  if (phase === 'night') {
    // 星星错开闪烁，减少动效时固定在同一帧。
    for (let i = 0; i < width / 3; i += 7) {
      if (Math.sin(time * 1.3 + i) < 0.65) continue
      const x = Math.floor(noise(i) * width)
      const y = Math.floor(noise(i + 500) * 29)
      band(ctx, C.star, x - 1, y, 3)
      band(ctx, C.star, x, y - 1, 1, 3)
    }
  } else {
    const drift = Math.floor((time * 0.9 + width * 0.6) % (width + 36)) - 18
    band(ctx, p.cloud[0], drift, 17, 15)
    band(ctx, p.cloud[0], drift + 4, 16, 7)
    band(ctx, p.cloud[1], drift + 12, 18, 12)
  }
  const tick = Math.floor(time * 3)
  for (let i = 0; i < 32; i++) {
    const y = i % 12
    const x = Math.round(sunX + (noise(i * 20 + (tick % 5)) - 0.5) * (10 + y * 2))
    band(ctx, p.reflection, x, HORIZON + y, 2 + (i % 4))
  }
  const boat = Math.floor((width * 0.46 + time * 2) % (width + 22)) - 10
  band(ctx, p.towers[2], boat, 49, 11)
  band(ctx, p.towers[2], boat + 2, 50, 7)
  band(ctx, p.reflection, boat - 6, 51, 11)
  band(ctx, p.towers[2], boat + 5, 39, 1, 10)
  for (let row = 0; row < 8; row++) {
    const w = 1 + Math.floor(row / 2)
    band(ctx, p.sun, boat + 5 - w, 40 + row, w)
    if (row > 2) band(ctx, C.neon, boat + 6, 40 + row, w - 1)
  }
  if (phase !== 'night') {
    for (let i = 0; i < 4; i++) {
      const x = Math.round(((width * 0.41 + time * 4) % (width + 40)) - 36 + i * 8)
      const y = Math.round(21 + Math.sin(i * 3.7 + time * 0.6) * 3)
      const up = Math.floor(time * 3 + i) % 3 === 0 ? 0 : 1
      band(ctx, p.towers[2], x, y, 1)
      band(ctx, p.towers[2], x - 2, y - up, 2)
      band(ctx, p.towers[2], x + 1, y - up, 2)
    }
  }
  for (const x of bars) {
    band(ctx, C.steelDark, x - 2, 0, 4, HEIGHT)
    band(ctx, C.steelMid, x - 1, 0, 2, HEIGHT)
    band(ctx, C.steelLight, x + 1, 0, 1, HEIGHT)
    ctx.globalAlpha = 0.12
    for (let y = 0; y < HEIGHT; y++) {
      const edge = x + 22 - Math.floor(y / 2)
      band(ctx, C.glint, edge, y, 1)
      band(ctx, C.glint, edge + 3, y, 4)
    }
    ctx.globalAlpha = 1
  }
  band(ctx, C.steel, 0, 6, width, 2)
  band(ctx, C.steelLight, 0, 8, width)
  ctx.restore()
}
