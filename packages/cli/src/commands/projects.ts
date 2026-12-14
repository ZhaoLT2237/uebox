/**
 * `uebox projects list` —— 现在有哪些 UE 工程能操作。
 *
 * 没有工程时**成功返回空数组**，不是失败（§4）。「我问一下有没有」和
 * 「我要用但没有」是两回事：前者的正确答案就是「零个」，把它报成错会让
 * 脚本里一句普通的探测变成需要 try/catch 的东西。
 *
 * 判断「能不能干活」是 `doctor` 的职责，那一头零个工程会如实报失败。
 */

import { setTimeout as delay } from 'node:timers/promises'

import { requireContract } from '../connection.js'
import { success, type Envelope } from '../envelope.js'
import { UeboxError } from '../errors.js'
import { interruptSignal } from '../interrupt.js'
import { projectHint, selectProject } from '../project.js'
import * as runtime from '../runtime.js'

export interface ProjectsOptions {
  configPath?: string
  timeoutSeconds?: number
  env?: NodeJS.ProcessEnv
}

export async function runProjectsList(options: ProjectsOptions): Promise<Envelope> {
  const rt = await runtime.open({
    ...(options.configPath ? { configPath: options.configPath } : {}),
    ...(options.timeoutSeconds ? { timeoutSeconds: options.timeoutSeconds } : {}),
    ...(options.env ? { env: options.env } : {})
  })

  try {
    const projects = await runtime.registeredProjects(rt)

    return success({
      data: {
        projects: projects.map((project) => ({
          name: project.name,
          path: project.path,
          // connectionId 一并给出来，但它是**一次连接**的 id：编辑器每重启一次
          // 就换一个。脚本里要长期指代一个工程，用 path。
          connectionId: project.connectionId,
          engineVersion: project.engineVersion
        })),
        count: projects.length
      },
      warnings:
        projects.length === 0
          ? ['当前没有 UE 工程连着。打开工程并等 UnrealAgentLink 握手完成后再试。']
          : []
    })
  } finally {
    await rt.close()
  }
}

/** 等插件握手，不启动编辑器，也不把旁边另一个在线工程当作成功。 */
export async function runProjectsWait(
  options: ProjectsOptions & { project?: string }
): Promise<Envelope> {
  const hint = await projectHint(options.project)
  const rt = await runtime.open(options)
  const started = Date.now()
  try {
    if (!requireContract(rt.session).projectTargeting) {
      throw new UeboxError('INCOMPATIBLE_SERVER', '当前盒子不支持指定工程，请升级虚幻盒子。')
    }
    const catalog = await runtime.catalog(rt)
    while (rt.remainingMs() > 0) {
      // 没有连接时让盒子在内存里等，避免反复扫描编辑器进程。另一个工程
      // 在线时它会立即返回，此时由 CLI 降低轮询频率并重新核对目标路径。
      const wait = Math.min(180, Math.floor(rt.remainingMs() / 1000))
      const projects = await runtime.registeredProjects(rt, catalog, wait)
      try {
        const { name, path, source } = selectProject(hint, projects)
        const connection = projects.find((p) => p.path === path)!
        return success({
          project: { name, path },
          data: {
            source,
            connectionId: connection.connectionId,
            engineVersion: connection.engineVersion,
            waitedMs: Date.now() - started
          }
        })
      } catch (error) {
        if (!(error instanceof UeboxError) || error.code !== 'PROJECT_NOT_CONNECTED') throw error
      }
      const pause = rt.remainingMs() < 4_000 ? 500 : 2_000
      await delay(Math.min(pause, Math.max(1, rt.remainingMs())), undefined, {
        signal: interruptSignal()
      })
    }
  } catch (error) {
    if (!(error instanceof UeboxError) || error.code !== 'TIMEOUT') throw error
  } finally {
    await rt.close()
  }
  throw new UeboxError(
    'TIMEOUT',
    `等待工程连接超时（${hint?.path ?? '唯一在线工程'}）。`,
    '用 uebox doctor 检查编辑器和插件连接。此次等待没有启动或改动工程。'
  )
}
