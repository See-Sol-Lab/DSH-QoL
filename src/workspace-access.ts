/**
 * 工作区沙箱授权自动修复（移植 DeepSeekGUI 172c348eff 的修法）。
 *
 * 官方沙箱第一次授权工作区时要给文件夹打 Low 标签，这需要当前用户对它有「更改所有者」
 * 权限。非系统盘（D:、E: …）下的文件夹默认只继承到「修改」，于是授权报 Win32 5、
 * 沙箱命令全部失败，官方只能让用户手动跑诊断修复。GUI 当年在官方授权代码里补了
 * 「被拒就先给用户完全控制再试」；插件改不了官方代码，所以提前做：DSH 启动时检查
 * 注册表里的全部工作区，之后发现新工作区再查，缺完全控制的给当前用户补上（继承到子项）。
 * 每个工作区一次 Windows PowerShell 子进程，见 assets/grant-workspace-access.ps1。
 */

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, parse, resolve } from 'node:path'
import SCRIPT from '../assets/grant-workspace-access.ps1'
import { dropScript, lastJsonLine, POWERSHELL, psArgs } from './low-label.ts'

/** 兼容 0.3.x（workspace.path）与 0.4.0+（environments 多目录）的工作区注册表最小视图。 */
export interface WorkspaceDirectoryRegistry {
  list(): readonly {
    readonly path?: unknown
    readonly defaultEnvironmentId?: unknown
  }[]
  readonly environments?: {
    get?(id: never): { readonly resources?: readonly { readonly kind?: unknown; readonly path?: unknown }[] } | undefined
    mainDirectory?(id: never): string
  }
}

/**
 * 读取注册表里全部工作区的本地目录。
 * 0.4.0 移除 Workspace.path、改为多目录环境后，优先读环境里的全部 dir 资源（兜底 mainDirectory），
 * 同时保留 0.3.x 的 workspace.path 回退，让同一份包在两个大版本下都能正常工作。
 * @param registry - 官方 workspaceRegistry 服务。
 * @returns 去重后的工作区本地目录列表。
 */
export function workspaceDirectories(registry: WorkspaceDirectoryRegistry): string[] {
  const roots: string[] = []
  const seen = new Set<string>()
  const push = (value: unknown): void => {
    if (typeof value !== 'string' || value === '') return
    const key = value.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    roots.push(value)
  }
  for (const workspace of registry.list()) {
    let found = false
    const envId = workspace.defaultEnvironmentId
    if (typeof envId === 'string' && envId !== '' && registry.environments !== undefined) {
      try {
        const env = registry.environments.get?.(envId as never)
        if (Array.isArray(env?.resources)) {
          for (const resource of env.resources) {
            if (resource?.kind === 'dir' && typeof resource.path === 'string' && resource.path !== '') {
              push(resource.path)
              found = true
            }
          }
        }
      } catch { /* 单条环境异常时不拖垮其余工作区 */ }
      if (!found && typeof registry.environments.mainDirectory === 'function') {
        try {
          const main = registry.environments.mainDirectory(envId as never)
          if (typeof main === 'string' && main !== '') {
            push(main)
            found = true
          }
        } catch { /* 环境记录缺失时跳过 */ }
      }
    }
    if (!found) push(workspace.path)
  }
  return roots
}

/** 一个工作区的修复结果（脚本输出的那行 JSON）。 */
export interface WorkspaceAccessResult {
  root: string
  changed: boolean
  error: string | null
}

/** 不存在的目录、盘符根目录和系统目录不碰：给整个盘或系统目录补完全控制太重了。 */
function skipped(root: string): boolean {
  if (!existsSync(root)) return true
  const full = resolve(root).toLowerCase()
  if (full === parse(full).root) return true
  const system = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData]
  return system.some(dir => dir !== undefined && dir !== '' && (full + '\\').startsWith(resolve(dir).toLowerCase() + '\\'))
}

function runOne(root: string): Promise<WorkspaceAccessResult> {
  return new Promise((done) => {
    const args = psArgs('dsh-qol-grant-workspace-access.ps1', SCRIPT, ['-Root', root])
    execFile(POWERSHELL, args,
      { timeout: 10 * 60_000, windowsHide: true }, (error, stdout) => {
        dropScript(args)
        const parsed = lastJsonLine<WorkspaceAccessResult>(String(stdout), error ?? undefined)
        done('value' in parsed ? parsed.value : { root, changed: false, error: parsed.error })
      })
  })
}

/**
 * 依次检查并修复一组工作区（异步，大文件夹首次补权限要传播一会儿）。
 * @param roots - 工作区根目录。
 * @param home - DSH home（结果记在 `<home>/deepseekgui/workspace-access.json`）。
 * @returns 每个工作区的结果。
 */
export async function fixWorkspaceAccess(roots: readonly string[], home: string): Promise<WorkspaceAccessResult[]> {
  const results: WorkspaceAccessResult[] = []
  for (const root of roots) if (!skipped(root)) results.push(await runOne(root))
  if (results.length === 0) return results
  try {
    const dir = join(home, 'deepseekgui')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'workspace-access.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2) + '\n', 'utf8')
  } catch { /* 记录失败不影响修复 */ }
  return results
}
