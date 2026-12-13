import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useChatSessionsStore } from '@renderer/store/modules/chatSessions'
import type { ContextComposition } from '@core/shared/contextComposition'
import ContextBlock from './ContextBlock.vue'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

const composition: ContextComposition = {
  shares: { messages: 0.25, toolResults: 0.15, builtinTools: 0.5, system: 0.1 },
  deferred: { builtin: 0, mcp: 0 },
  lists: {
    builtin: [{ category: 'blueprint', tools: 38, share: 0.3 }],
    mcp: [],
    skills: [],
    injected: []
  }
}

function seed(tokens = 200_000, withComposition = true): void {
  const store = useChatSessionsStore()
  store.sessions = [
    { id: 'chat-1', title: '', createdAt: 0, updatedAt: 0 }
  ] as unknown as typeof store.sessions
  store.setContextUsage('chat-1', { tokens, contextWindow: 1_000_000, compactAt: 850_000 })
  if (withComposition) store.setContextComposition('chat-1', composition)
}

function mountBlock(props: Record<string, unknown> = {}): ReturnType<typeof mount> {
  return mount(ContextBlock, { props: { chatSid: 'chat-1', ...props } })
}

function button(
  wrapper: ReturnType<typeof mount>,
  text: string
): ReturnType<ReturnType<typeof mount>['find']> {
  return wrapper.findAll('button').find((b) => b.text() === text)!
}

beforeEach(() => {
  setActivePinia(createPinia())
  push.mockClear()
})

describe('ContextBlock', () => {
  it('第一次请求之前没有数，整块不出现', () => {
    const store = useChatSessionsStore()
    store.sessions = [
      { id: 'chat-1', title: '', createdAt: 0, updatedAt: 0 }
    ] as unknown as typeof store.sessions
    expect(mountBlock().find('.context-block').exists()).toBe(false)
  })

  it('已使用按窗口算，两组带小计，组内按大小排', () => {
    seed()
    const wrapper = mountBlock()
    expect(wrapper.get('.used-line').text()).toContain('20.0%')
    expect(wrapper.get('.used-line').text()).toContain('200k / 1M')
    const heads = wrapper.findAll('.group-head').map((h) => h.text())
    expect(heads[0]).toContain('对话内容')
    expect(heads[0]).toContain('80k')
    expect(heads[1]).toContain('固定内容')
    expect(heads[1]).toContain('120k')
    const names = wrapper.findAll('.row:not(.group-head):not(.dim) .name').map((n) => n.text())
    expect(names).toEqual(['消息', '工具结果', '内置工具', '系统提示词'])
  })

  it('压缩缓冲区和可用空间按压缩线算', () => {
    seed()
    const dims = mountBlock()
      .findAll('.row.dim')
      .map((r) => r.text())
    expect(dims[0]).toContain('压缩缓冲区')
    expect(dims[0]).toContain('150k')
    expect(dims[1]).toContain('可用空间')
    expect(dims[1]).toContain('650k')
  })

  it('还没有比例时只画总数，不出两组', () => {
    seed(200_000, false)
    const wrapper = mountBlock()
    expect(wrapper.find('.group-head').exists()).toBe(false)
    expect(wrapper.find('.used-plain').exists()).toBe(true)
  })

  // 下面几条是原来「⋯」菜单的规则，挪过来一条没改
  it('跑着的时候压缩、清空不能点，侧边提问能点', () => {
    seed()
    const wrapper = mountBlock({ running: true, freshable: true })
    expect(button(wrapper, '压缩').attributes('disabled')).toBeDefined()
    expect(button(wrapper, '清空').attributes('disabled')).toBeDefined()
    expect(button(wrapper, '侧边提问').attributes('disabled')).toBeUndefined()
  })

  it('嵌在别的页面里（不可清空）时没有「清空」', () => {
    seed()
    expect(
      mountBlock()
        .findAll('button')
        .some((b) => b.text() === '清空')
    ).toBe(false)
  })

  it('点清空、侧边提问发出对应事件', async () => {
    seed()
    const wrapper = mountBlock({ freshable: true })
    await button(wrapper, '清空').trigger('click')
    await button(wrapper, '侧边提问').trigger('click')
    expect(wrapper.emitted('fresh-context')).toHaveLength(1)
    expect(wrapper.emitted('side-question')).toHaveLength(1)
  })

  it('内置工具清单按分类列，末尾的「工具设置」跳到设置页工具', async () => {
    seed()
    const wrapper = mountBlock()
    await wrapper
      .findAll('.list-head')
      .find((h) => h.text().includes('内置工具'))!
      .trigger('click')
    expect(wrapper.text()).toContain('蓝图')
    await button(wrapper, '工具设置').trigger('click')
    expect(push).toHaveBeenCalledWith({ path: '/preferences', query: { tab: 'tools' } })
  })
})
