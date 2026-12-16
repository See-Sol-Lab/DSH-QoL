/**
 * 撤销官方沙箱留下的 Low 完整性标签（及同时加的能力 SID 授权、Everyone 拒绝删除子项）。
 *
 * 官方 sandbox-local 在一次运行里把「这个工作区已授权」记在内存里，运行期间撤掉会让
 * 后续命令报权限错误。所以只在官方不记得的时候撤：Host 启动时（沙箱还没跑命令），
 * 以及 Host 进程真正退出时（process 'exit'，不是插件卸载——插件被关掉或重装时 Host
 * 还在跑）。所有工作区共用一次 Windows PowerShell 子进程，见 assets/revoke-low-label.ps1。
 */

import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { EOL, tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import SCRIPT from '../assets/revoke-low-label.ps1'

/**
 * 收集要检查的工作区根目录：官方注册表里的工作区、官方会话投影缓存里出现过的会话工作
 * 目录（工作区被移出注册表后也还在），以及本插件以前见过的目录（只增不减，存在
 * `<home>/deepseekgui/low-label-roots.json`）。合并后写回记录。
 * @param home - DSH home。
 * @param registered - 注册表里当前的工作区路径。
 * @returns 去重后的目录（仍存在的）。
 */
function trimSeparators(path: string): string {
  let end = path.length
  while (end > 0 && (path[end - 1] === '/' || path[end - 1] === sep)) end -= 1
  return path.slice(0, end)
}

/** 在会话投影缓存的 JSON 里找第一个字符串型的 cwd 字段（结构是官方内部的，不依赖具体层级）。 */
function findCwd(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record['cwd'] === 'string') return record['cwd']
  for (const child of Object.values(record)) {
    const found = findCwd(child)
    if (found !== undefined) return found
  }
  return undefined
}

export function collectRoots(home: string, registered: readonly string[]): string[] {
  const seen = new Map<string, string>()
  const add = (path: unknown): void => {
    if (typeof path !== 'string' || path === '') return
    const trimmed = trimSeparators(path)
    const key = trimmed.toLowerCase()
    if (!seen.has(key)) seen.set(key, trimmed)
  }
  for (const path of registered) add(path)
  const cacheDir = join(home, 'storages', 'session_projcache', 'sessions')
  try {
    for (const name of readdirSync(cacheDir)) {
      if (!name.endsWith('.json')) continue
      try {
        add(findCwd(JSON.parse(readFileSync(join(cacheDir, name), 'utf8'))))
      } catch { /* 读不了的缓存跳过 */ }
    }
  } catch { /* 还没有缓存目录 */ }
  const memory = join(home, 'deepseekgui', 'low-label-roots.json')
  try {
    const remembered: unknown = JSON.parse(readFileSync(memory, 'utf8'))
    if (Array.isArray(remembered)) for (const path of remembered) add(path)
  } catch { /* 第一次 */ }
  const all = [...seen.values()]
  try {
    mkdirSync(join(home, 'deepseekgui'), { recursive: true })
    writeFileSync(memory, `${JSON.stringify(all, null, 2)}${EOL}`, 'utf8')
  } catch { /* 记录失败不影响清理 */ }
  return all.filter(path => existsSync(path))
}

/** 一个工作区的清理结果（脚本输出的那行 JSON）。 */
export interface LowLabelResult {
  root: string
  marked: boolean
  removedSids: string[]
  denyRemoved: number
  labelReset: boolean
  backup: string | null
  error: string | null
}

/** Windows PowerShell 5.1（系统自带，不依赖用户装的 pwsh）。 */
export const POWERSHELL = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

/**
 * 把随包脚本写到临时目录，返回 PowerShell 的启动参数。
 * @param name - 临时文件名。
 * @param text - 脚本内容。
 * @param args - 脚本参数。
 * @returns 传给 execFile 的参数。
 */
export function psArgs(name: string, text: string, args: readonly string[]): string[] {
  // 每次一个新的专属目录：同时跑的两个 Host 不会互相覆盖脚本，别的进程也没法预先占好这个路径。
  const script = join(mkdtempSync(join(tmpdir(), 'dsh-qol-')), name)
  // 必须带 BOM：Windows PowerShell 5.1 读无 BOM 的 .ps1 按系统 ANSI 代码页解码，
  // 中文系统（936）下中文注释会吞掉换行，脚本直接解析失败（#1）。
  writeFileSync(script, `﻿${text}`, 'utf8')
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args]
}

/** 跑完删掉 psArgs 建的临时目录。 */
export function dropScript(args: readonly string[]): void {
  const script = args[args.indexOf('-File') + 1]
  if (script !== undefined) rmSync(dirname(script), { recursive: true, force: true })
}

/**
 * 脚本输出的最后一行 JSON；解析不了时给出错误说明。
 * @param stdout - 脚本输出。
 * @param failure - 进程层的失败（超时、退出码）。
 * @returns 解析结果，或错误说明。
 */
export function lastJsonLine<T>(stdout: string, failure?: unknown): { value: T } | { error: string } {
  const line = stdout.trim().split(/\r?\n/u).at(-1) ?? ''
  try {
    return { value: JSON.parse(line) as T }
  } catch {
    return { error: failure instanceof Error ? failure.message : (line === '' ? 'no output' : line) }
  }
}

function argsFor(roots: readonly string[], home: string): string[] {
  return psArgs('dsh-qol-revoke-low-label.ps1', SCRIPT, ['-BackupDir', join(home, 'deepseekgui', 'acl-backups'), ...roots])
}

/**
 * 脚本按 roots 的顺序每个工作区输出一行 JSON；按顺序对回去（不按 root 字段对：中文路径
 * 经过控制台编码可能变样），没有输出的（超时、进程失败）记成错误。
 * @param roots - 传给脚本的工作区。
 * @param stdout - 脚本输出（失败时是已输出的部分）。
 * @param failure - 进程层的失败。
 * @returns 与 roots 同序的结果。
 */
export function parseAll(roots: readonly string[], stdout: string, failure?: unknown): LowLabelResult[] {
  const lines: LowLabelResult[] = []
  for (const line of stdout.split(/\r?\n/u)) {
    try {
      const result = JSON.parse(line) as LowLabelResult
      if (typeof result?.root === 'string') lines.push(result)
    } catch { /* 不是结果行 */ }
  }
  const error = failure instanceof Error ? failure.message : 'no output'
  return roots.map((root, index) => {
    const result = lines[index]
    return result === undefined
      ? { root, marked: false, removedSids: [], denyRemoved: 0, labelReset: false, backup: null, error }
      : { ...result, root }
  })
}

/** 把这一轮结果写进 `<home>/deepseekgui/low-label-cleanup.json`，方便查问题。 */
function record(home: string, reason: string, results: LowLabelResult[]): void {
  try {
    const dir = join(home, 'deepseekgui')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'low-label-cleanup.json'), JSON.stringify({ at: new Date().toISOString(), reason, results }, null, 2) + '\n', 'utf8')
  } catch { /* 记录失败不影响清理 */ }
}

/**
 * 清理一组工作区（异步，用于启动时）。全部工作区一个 PowerShell 进程。
 * @param roots - 工作区根目录。
 * @param home - DSH home（备份与记录放在这里）。
 * @returns 每个工作区的结果。
 */
export async function revokeLowLabels(roots: readonly string[], home: string): Promise<LowLabelResult[]> {
  const results = roots.length === 0 ? [] : await new Promise<LowLabelResult[]>((resolve) => {
    const args = argsFor(roots, home)
    execFile(POWERSHELL, args, { timeout: roots.length * 10 * 60_000, windowsHide: true }, (error, stdout) => {
      dropScript(args)
      resolve(parseAll(roots, String(stdout), error ?? undefined))
    })
  })
  record(home, 'startup', results)
  return results
}

/**
 * 同步清理（用于进程退出时，'exit' 回调里只能做同步的事）。全部工作区一个 PowerShell
 * 进程：Host 多活的时间越短，官方更新器拉起的安装器越不容易撞上目录占用。
 * @param roots - 工作区根目录。
 * @param home - DSH home。
 * @returns 每个工作区的结果。
 */
export function revokeLowLabelsSync(roots: readonly string[], home: string): LowLabelResult[] {
  let results: LowLabelResult[] = []
  if (roots.length > 0) {
    const args = argsFor(roots, home)
    try {
      results = parseAll(roots, execFileSync(POWERSHELL, args, { timeout: roots.length * 2 * 60_000, windowsHide: true, encoding: 'utf8' }))
    } catch (error) {
      results = parseAll(roots, String((error as { stdout?: unknown }).stdout ?? ''), error)
    } finally {
      dropScript(args)
    }
  }
  record(home, 'exit', results)
  return results
}
