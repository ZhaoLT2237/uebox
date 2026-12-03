/** @vitest-environment node */
import { join, resolve } from 'path'
import { describe, expect, it, vi } from 'vitest'

import { affectedPathsFor, packageFile, type AffectedPathDeps } from './affectedPaths'

const ROOT = join('D:', 'Game')

const deps = (overrides: Partial<AffectedPathDeps> = {}): AffectedPathDeps => ({
  projectRoot: () => ROOT,
  dirtyPackages: async () => ({
    touched: [
      { package: '/Game/Maps/Arena', is_level: true },
      { package: '/Game/BP/BP_Door', is_level: false },
      { package: '/SomePlugin/Thing', is_level: false }
    ],
    other: [{ package: '/Game/Mine/M_Wip', is_level: false }]
  }),
  exists: () => false,
  ...overrides
})

describe('packageFile', () => {
  it('/Game 映射到 Content，关卡 .umap、其余 .uasset，去掉对象名', () => {
    const exists = (): boolean => false
    expect(packageFile(ROOT, '/Game/Maps/Arena', true, exists)).toBe(
      join(ROOT, 'Content', 'Maps', 'Arena.umap')
    )
    expect(packageFile(ROOT, '/Game/BP/BP_Door.BP_Door', false, exists)).toBe(
      join(ROOT, 'Content', 'BP', 'BP_Door.uasset')
    )
  })

  it('不知道是不是关卡时按盘上哪个在认；插件内容认不出就不给', () => {
    const umap = join(ROOT, 'Content', 'Maps', 'Arena.umap')
    expect(packageFile(ROOT, '/Game/Maps/Arena', undefined, (p) => p === umap)).toBe(umap)
    expect(packageFile(ROOT, '/SomePlugin/Thing', false, () => true)).toBeUndefined()
  })
})

describe('affectedPathsFor', () => {
  it('ue_save 默认只算自己改脏的包，all 连别的一起', async () => {
    const touched = await affectedPathsFor('ue_save', {}, deps())!()
    expect(touched).toEqual([
      join(ROOT, 'Content', 'Maps', 'Arena.umap'),
      join(ROOT, 'Content', 'BP', 'BP_Door.uasset')
    ])
    const all = await affectedPathsFor('ue_save', { scope: 'all' }, deps())!()
    expect(all).toHaveLength(3)
  })

  it('ue_save scope=list 按点名的资产算，不问插件', async () => {
    const dirtyPackages = vi.fn()
    const paths = await affectedPathsFor(
      'ue_save',
      { scope: 'list', assets: ['/Game/BP/BP_Door'] },
      deps({ dirtyPackages })
    )!()
    expect(paths).toEqual([join(ROOT, 'Content', 'BP', 'BP_Door.uasset')])
    expect(dirtyPackages).not.toHaveBeenCalled()
  })

  it('插件连不上、没开工程：算不出来', async () => {
    const offline = affectedPathsFor('ue_save', {}, deps({ dirtyPackages: async () => undefined }))
    expect(await offline!()).toBeUndefined()
    const noProject = affectedPathsFor('ue_save', {}, deps({ projectRoot: () => undefined }))
    expect(await noProject!()).toBeUndefined()
  })

  it('写文件的工具就是它的 path；认不出的工具不给', async () => {
    expect(await affectedPathsFor('edit_local_file', { path: 'a.txt' }, deps())!()).toEqual([
      resolve('a.txt')
    ])
    expect(affectedPathsFor('ue_spawn_actor', {}, deps())).toBeUndefined()
  })
})
