/**
 * 海湾工作室的委托板。沿用钢窗、灯光和海水的颜色，和办公室共用一套像素画风。
 * 小字在面板上至少 4.5:1，正文至少 7:1。
 *
 * 以 CSS 变量的形式挂在委托板根上（`--q-*`），样式里只用变量。
 */

export const QUEST_PALETTE = {
  bg: '#111625',
  panel: '#20293d',
  'panel-hi': '#293750',
  edge: '#3a4a66',
  'edge-hi': '#637d9f',
  ink: '#0c1020',
  'ink-soft': '#151c30',
  paper: '#f3f4ed',
  muted: '#beccdf',
  dim: '#9aadc7',
  sea: '#75e3cf',
  'sea-deep': '#254958',
  'sea-edge': '#417681',
  gold: '#ffda86',
  brass: '#efa957',
  'brass-dark': '#a96a39',
  'brass-deep': '#754735',
  red: '#ff9f9a',
  'red-deep': '#613548',
  'red-edge': '#b15762',
  green: '#8ae0ac',
  'green-edge': '#429172',
  bubble: '#fff4d9',
  rule: '#32425b',
  'banner-edge': '#425879',
  banner: '#222f47',
  'lead-edge': '#a37b48',
  'lead-panel': '#353042',
  'alert-bubble': '#f3c9c0',
  'alert-ink': '#5a1f1a',
  parchment: '#f3e2b5',
  'parch-rule': '#d6c28f',
  'parch-ink': '#3b2f1e',
  'parch-link': '#8a5a1c',
  'parch-meta': '#7a6845',
  'parch-quote': '#c9a35a',
  'parch-quote-ink': '#5a4a30',
  'parch-code': 'rgba(122, 82, 56, 0.14)',
  // 屏幕边缘的高光和头像脚下的阴影
  stripe: 'rgba(148, 203, 255, 0.05)',
  shade: 'rgba(0, 0, 0, 0.3)'
} as const

/** 绑到委托板根元素的 style 上 */
export const QUEST_VARS: Record<string, string> = Object.fromEntries(
  Object.entries(QUEST_PALETTE).map(([name, value]) => [`--q-${name}`, value])
)
