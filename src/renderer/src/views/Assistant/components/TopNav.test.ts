import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useChatSessionsStore } from '@renderer/store/modules/chatSessions'
import { useActivityPanel } from '../composables/useActivityPanel'
import TopNav from './TopNav.vue'

function mountTopNav(props: Record<string, unknown> = {}): ReturnType<typeof mount> {
  return mount(TopNav, { props, global: { stubs: { EditorStatusMonitor: true } } })
}

function seedContext(tokens: number, contextWindow = 100_000): void {
  const store = useChatSessionsStore()
  store.sessions = [
    { id: 'chat-1', title: '', createdAt: 0, updatedAt: 0 }
  ] as unknown as typeof store.sessions
  store.setContextUsage('chat-1', { tokens, contextWindow })
}

beforeEach(() => {
  setActivePinia(createPinia())
  // 开关状态是模块级的，每个用例从「开着」开始
  const { open } = useActivityPanel()
  open.value = true
})

describe('TopNav', () => {
  it('对话页给活动面板开关，是带名字的按钮', () => {
    const toggle = mountTopNav({ showActivityToggle: true }).get('.panel-toggle')
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.attributes('aria-label')).toBe('活动面板')
    expect(toggle.attributes('aria-pressed')).toBe('true')
  })

  it('欢迎页不给开关', () => {
    expect(mountTopNav().find('.panel-toggle').exists()).toBe(false)
  })

  it('点开关收起面板，再点打开', async () => {
    const wrapper = mountTopNav({ showActivityToggle: true })
    const { open } = useActivityPanel()
    await wrapper.get('.panel-toggle').trigger('click')
    expect(open.value).toBe(false)
    await wrapper.get('.panel-toggle').trigger('click')
    expect(open.value).toBe(true)
  })

  // 原来「⋯」按钮上的那个点：面板开着时上下文块就在眼前，不用再提醒
  it('面板收起且上下文用到 80% 时，开关上亮点', async () => {
    seedContext(85_000)
    const wrapper = mountTopNav({ showActivityToggle: true, chatSid: 'chat-1' })
    expect(wrapper.find('.toggle-dot').exists()).toBe(false)
    await wrapper.get('.panel-toggle').trigger('click')
    expect(wrapper.find('.toggle-dot').exists()).toBe(true)
  })

  it('用量不高时收起也不亮点', async () => {
    seedContext(8_300)
    const wrapper = mountTopNav({ showActivityToggle: true, chatSid: 'chat-1' })
    await wrapper.get('.panel-toggle').trigger('click')
    expect(wrapper.find('.toggle-dot').exists()).toBe(false)
  })

  it('顶栏不再有工程胶囊和「⋯」菜单', () => {
    const wrapper = mountTopNav({ showActivityToggle: true, chatSid: 'chat-1' })
    expect(wrapper.findComponent({ name: 'SessionProjectChip' }).exists()).toBe(false)
    expect(wrapper.find('.more-btn').exists()).toBe(false)
  })

  it('把 chatSid 透传给 EditorStatusMonitor', () => {
    const monitorStub = {
      name: 'EditorStatusMonitor',
      props: { chatSid: { type: String, default: '' } },
      template: '<div />'
    }
    const wrapper = mount(TopNav, {
      props: { chatSid: 'chat-7' },
      global: { stubs: { EditorStatusMonitor: monitorStub } }
    })
    expect(wrapper.findComponent(monitorStub).props('chatSid')).toBe('chat-7')
  })
})
