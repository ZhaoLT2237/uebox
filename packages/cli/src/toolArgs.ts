/**
 * `tools call`、`tools batch` 的 JSON 和 `ask` 的任务文件。
 *
 * ## 为什么力推参数文件
 *
 * PowerShell、cmd、bash 对引号和 `{}` 的处理各不相同，同一段 JSON 在三个 shell
 * 里要写三遍。文件绕开这件事，代价只是多一个文件。
 *
 * ## 这一层只校验语法，不校验业务
 *
 * 这里只校验语法。预检按盒子给的 schema 验证，业务判定仍在服务端。
 */

import { createReadStream } from 'node:fs'

import { stripBom } from './config.js'
import { UeboxError } from './errors.js'

/** 文件和标准输入的上限。超过它多半是喂错了东西，不是真有这么大的参数 */
export const MAX_ARGS_BYTES = 1024 * 1024

export interface ArgsInput {
  args?: string
  argsFile?: string
  readStdin?: () => Promise<string>
}

/**
 * 解出这次调用的参数对象。
 *
 * 两种输入都不给时返回 `{}` —— 不少工具本来就不需要参数。
 */
export async function readToolArgs(input: ArgsInput): Promise<Record<string, unknown>> {
  if (input.args !== undefined) return parseObject(checkSize(input.args, '--args'), '--args')

  if (input.argsFile !== undefined) {
    const text = await readInputFile(input.argsFile, input.readStdin)
    return parseObject(text, input.argsFile === '-' ? '标准输入' : input.argsFile)
  }

  return {}
}

function checkSize(text: string, where: string): string {
  if (Buffer.byteLength(text) > MAX_ARGS_BYTES) {
    throw new UeboxError('INVALID_ARGUMENT', `${where} 超过 ${MAX_ARGS_BYTES} 字节。`)
  }
  return stripBom(text)
}

export async function readInputFile(
  path: string,
  readStdin?: () => Promise<string>
): Promise<string> {
  const where = path === '-' ? '标准输入' : path
  try {
    if (path === '-' && readStdin) return checkSize(await readStdin(), where)
    if (path === '-' && process.stdin.isTTY) {
      throw new UeboxError('INVALID_ARGUMENT', '请用管道传入标准输入，或指定文件路径。')
    }
    return await readCapped(path === '-' ? process.stdin : createReadStream(path), where)
  } catch (error) {
    if (error instanceof UeboxError) throw error
    throw new UeboxError('INVALID_ARGUMENT', `无法读取 ${where}。`)
  }
}

async function readCapped(stream: NodeJS.ReadableStream, where: string): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > MAX_ARGS_BYTES) {
      throw new UeboxError('INVALID_ARGUMENT', `${where} 超过 ${MAX_ARGS_BYTES} 字节。`)
    }
    chunks.push(buffer)
  }

  return stripBom(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
}

function parseObject(text: string, where: string): Record<string, unknown> {
  const trimmed = text.trim()
  if (!trimmed) {
    throw new UeboxError('INVALID_ARGUMENT', `${where} 是空的。不需要参数就整个别给。`)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    // JSON.parse 的异常可能含原始输入（令牌等），不写进日志。
    throw new UeboxError('INVALID_ARGUMENT', `${where} 不是合法 JSON。请检查引号和逗号。`)
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new UeboxError(
      'INVALID_ARGUMENT',
      `${where} 必须是一个 JSON 对象，收到 ${Array.isArray(parsed) ? '数组' : typeof parsed}。`
    )
  }

  return parsed as Record<string, unknown>
}
