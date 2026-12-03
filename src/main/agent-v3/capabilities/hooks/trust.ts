/**
 * 工程 hook 的信任记录：`<userData>/hook-trust.json`。
 *
 * 按工程信任，不按文件哈希：只记 `hooks.json` 的哈希挡不住同事改 `.py`，
 * 绑定每个脚本的哈希又会让每次 `git pull` 都弹窗（设计稿 5.2）。
 * 和 VS Code、Claude Code 的工作区信任同一个粒度。
 *
 * 信任与否跟权限档位无关：「全部放行」是用户对 agent 的授权，不等于信任每个拉下来的仓库。
 */

import { mkdir, readFile, writeFile } from 'fs/promises'
import { dirname, join, resolve } from 'path'

import type { HookTrust } from './engine'

type TrustFile = { projects: Record<string, 'trusted' | 'denied'> }

export function hookTrustPath(userDataDir: string): string {
  return join(userDataDir, 'hook-trust.json')
}

/** Windows 上路径大小写不敏感，同一个工程换个写法不该再问一次 */
function keyOf(projectRoot: string): string {
  const normalized = resolve(projectRoot)
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

async function readTrustFile(path: string): Promise<TrustFile> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, 'utf-8'))
    const projects = (parsed as { projects?: unknown })?.projects
    if (projects && typeof projects === 'object' && !Array.isArray(projects)) {
      return { projects: projects as TrustFile['projects'] }
    }
  } catch {
    // 没有或读坏了：当作一个都没信任过，下次照常问
  }
  return { projects: {} }
}

export async function readHookTrust(path: string, projectRoot: string): Promise<HookTrust> {
  const value = (await readTrustFile(path)).projects[keyOf(projectRoot)]
  return value === 'trusted' || value === 'denied' ? value : undefined
}

export async function writeHookTrust(
  path: string,
  projectRoot: string,
  value: 'trusted' | 'denied' | undefined
): Promise<void> {
  const file = await readTrustFile(path)
  if (value) file.projects[keyOf(projectRoot)] = value
  else delete file.projects[keyOf(projectRoot)]
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(file, null, 2), 'utf-8')
}
