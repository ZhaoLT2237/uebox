/**
 * `affected_paths`：这次工具调用会动到哪些磁盘文件。盒子自己加的字段（Claude Code 没有）。
 *
 * ## 为什么要盒子来算
 *
 * P4 签出这类 hook 要的是文件路径，可很多工具的参数里根本没有：`ue_save` 默认
 * `scope=touched`、参数可以是 `{}`，存哪些包由插件那边的账决定。脚本自己算不出来，
 * 只有盒子能去问插件。
 *
 * 只认得出来的才给：认不出的工具不给这个字段，脚本按「没有」处理，不能给一份猜的。
 * 只在有 `PreToolUse` hook 匹配时才算（见 engine 的 `runMatching`），没人要就不问插件。
 */

import { join, resolve } from 'path'

export interface DirtyPackage {
  package: string
  is_level: boolean
}

export interface AffectedPathDeps {
  /** 当前工程根 */
  projectRoot: () => string | undefined
  /** 问插件：现在有哪些脏包。连不上回 undefined */
  dirtyPackages: () => Promise<{ touched: DirtyPackage[]; other: DirtyPackage[] } | undefined>
  /** 点名保存时不知道是不是关卡，按盘上有哪个文件认 */
  exists: (path: string) => boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * 包名 → 磁盘文件。只认 `/Game/`（工程 Content 目录）；插件内容的挂载点
 * 要问插件才知道，认不出就不给。
 *
 * @param isLevel 不知道时传 undefined，按盘上哪个存在来认，都不在按 `.uasset`
 */
export function packageFile(
  projectRoot: string,
  packageName: string,
  isLevel: boolean | undefined,
  exists: (path: string) => boolean
): string | undefined {
  // `/Game/Maps/Level.Level` 这种对象路径去掉对象名那半
  const name = packageName.replace(/\.[^/]*$/, '')
  if (!name.startsWith('/Game/')) return undefined
  const base = join(projectRoot, 'Content', ...name.slice('/Game/'.length).split('/'))
  if (isLevel === true) return `${base}.umap`
  if (isLevel === false) return `${base}.uasset`
  return exists(`${base}.umap`) ? `${base}.umap` : `${base}.uasset`
}

/** 这个工具认得出要动哪些文件就回一个算法，认不出回 undefined */
export function affectedPathsFor(
  toolName: string,
  args: unknown,
  deps: AffectedPathDeps
): (() => Promise<string[] | undefined>) | undefined {
  const input = isRecord(args) ? args : {}

  if (toolName === 'write_local_file' || toolName === 'edit_local_file') {
    const path = input.path
    return typeof path === 'string' && path ? async () => [resolve(path)] : undefined
  }

  if (toolName === 'ue_save') {
    return async () => {
      const root = deps.projectRoot()
      if (!root) return undefined
      if (input.scope === 'list') {
        const assets = Array.isArray(input.assets) ? input.assets : []
        return assets
          .filter((asset): asset is string => typeof asset === 'string')
          .map((asset) => packageFile(root, asset, undefined, deps.exists))
          .filter((path): path is string => !!path)
      }
      const dirty = await deps.dirtyPackages()
      if (!dirty) return undefined
      const packages = input.scope === 'all' ? [...dirty.touched, ...dirty.other] : dirty.touched
      return packages
        .map((entry) => packageFile(root, entry.package, entry.is_level, deps.exists))
        .filter((path): path is string => !!path)
    }
  }

  return undefined
}
