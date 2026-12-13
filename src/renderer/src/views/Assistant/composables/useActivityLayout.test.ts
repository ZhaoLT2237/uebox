import { describe, expect, it } from 'vitest'
import { shouldFloat } from './useActivityLayout'

describe('shouldFloat', () => {
  it('聊天区还能留 480 就固定', () => {
    // 1040 对话区（1280 窗口扣掉 240 侧栏），没有内嵌页面：1040 - 300 = 740
    expect(shouldFloat(1040, 0)).toBe(false)
  })

  it('开着内嵌页面挤到聊天区不足 480 就悬浮', () => {
    // 同一个窗口再开 486 宽的浏览器：1040 - 486 - 300 = 254
    expect(shouldFloat(1040, 486)).toBe(true)
  })

  it('大窗口三栏都放得下', () => {
    expect(shouldFloat(1360, 580)).toBe(false)
  })

  it('还没量到宽度时当作放得下，不先闪一下浮框', () => {
    expect(shouldFloat(0, 0)).toBe(false)
  })
})
