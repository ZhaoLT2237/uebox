import { ref, type Ref } from 'vue'

/**
 * 活动面板开着还是收起。
 *
 * 所有对话共用一个状态，默认开着：它放的是「这条对话现在怎么样」，每条对话都需要；
 * 按对话分开记的话，切到一条老对话面板就自己消失了，用户会以为坏了。
 *
 * 只记开关。固定成一列还是悬浮由窗口宽度定（见 `Welcome.vue`），不是用户的选择。
 */
const STORAGE_KEY = 'activity-panel-open'

function readInitial(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

/** 模块级：顶栏的开关和对话页的面板读写同一份 */
const open = ref(readInitial())

export function useActivityPanel(): { open: Ref<boolean>; toggle: () => void } {
  function toggle(): void {
    open.value = !open.value
    try {
      localStorage.setItem(STORAGE_KEY, open.value ? '1' : '0')
    } catch {
      // 存不下就只在这次运行里生效，不影响开关本身
    }
  }
  return { open, toggle }
}
