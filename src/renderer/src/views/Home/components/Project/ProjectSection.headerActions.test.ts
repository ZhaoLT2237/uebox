import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(
  resolve(process.cwd(), 'src/renderer/src/views/Home/components/Project/ProjectSection.vue'),
  'utf8'
)

describe('ProjectSection header actions', () => {
  it('uses a storefront icon for the template market action', () => {
    expect(source).toMatch(
      /:title="t\('page\.home\.project\.createFromTemplate'\)"[\s\S]*?@click="handleClickCreateProject"[\s\S]*?<PhStorefront\s*\/>/
    )
  })

  it('uses a plus icon for importing an existing project', () => {
    expect(source).toMatch(
      /id="project-import-entry"[\s\S]*?:title="t\('page\.home\.project\.importExisting'\)"[\s\S]*?<PhPlus\s*\/>/
    )
  })

  // 新建的项目没在虚幻编辑器里打开过时，侧边栏还没有它；卡片菜单是能直接开对话的入口
  it('offers a project-scoped new chat in the card menu', () => {
    expect(source).toMatch(/key: 'new-chat', label: t\('page\.home\.project\.menu\.newChat'\)/)
    expect(source).toMatch(/key === 'new-chat'[\s\S]*?projectChatRoute\(/)
  })
})
