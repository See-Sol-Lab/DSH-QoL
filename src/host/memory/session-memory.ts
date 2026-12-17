/**
 * DeepSeekGUI guide and memory — host half (B5-P7 two flat files;
 * B7-P7 split).
 *
 * Two contexts now:
 * - `deepseekgui:guide` — the product guide (where the model runs, tools,
 *   paths, diagnostics, language), always injected.
 * - `deepseekgui:memory` — the memory: the two-file contract plus the files'
 *   text, `<DSH home>/memory.md` and `<project cwd>/<folder>.memory.md`,
 *   injected at the start of every window. The entry-based enhanced memory
 *   that could take its place was removed on 2026-09-29 (住户): the two
 *   Markdown files are the only memory again.
 *
 * The first assembly for a loaded Session captures both files. Subsequent
 * steps reuse that text until the Session is unloaded. Official context
 * snapshots record it in the Session log. Reopening the Session reads edits.
 *
 * Typing note: this module deliberately uses structural types only. The
 * plugin compiles its browser and host halves in one program, and importing
 * host packages that augment the plugin-runtime Context type (agent/session/
 * system-prompt) would collide with the client-side Context merges; the
 * runtime service names and provider shapes below are pinned by the official
 * seams they describe (system-prompt `context`,
 * `AssembleContext.agent.session`).
 *
 * @module @see-sol-lab/deepseekgui-workbench/host/memory
 */

import { closeSync, openSync, readSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
// A pure function from a type-only module: no Context augmentation crosses over.
import { AREA_BEGIN, AREA_END, projectMemoryFileName } from '../workbench-inspector/types.ts'
import { dshHome } from '../home.ts'
// DSH-QoL：两份文案编进产物（esbuild text loader），不再随包带 assets 文件。
import GUIDE_TEXT from '../../../assets/qol-guide.md'
import MEMORY_CONTRACT_TEXT from '../../../assets/qol-memory-files.md'

/** Memory context section name owned by this plugin. */
const MEMORY_SECTION_NAME = 'deepseekgui:memory'

/** Product guide context section name owned by this plugin. */
const GUIDE_SECTION_NAME = 'deepseekgui:guide'

/** Sort position: after every contributed guidance section. */
const MEMORY_SECTION_ORDER = 1_000_000

/** The guide sits right before the memory section. */
const GUIDE_SECTION_ORDER = MEMORY_SECTION_ORDER - 1

/**
 * Per-file cap (bytes) protecting the assembly from runaway files. 64 KB
 * holds the 20,000 characters the guide asks the model to stay under even
 * when every one of them is CJK (three UTF-8 bytes each).
 */
const MEMORY_FILE_CAP = 64 * 1024

/** Both memory file paths for one home/cwd pair. */
export interface MemoryFiles {
  readonly globalPath: string
  readonly projectPath: string
}

/** Resolve the global memory file under the DSH home directory. */
export function globalMemoryPathOf(home: string): string {
  return join(home, 'memory.md')
}

/** Resolve the two flat memory files (project: `<folder>.memory.md`, D20 2026-09-06). */
export function memoryFilesOf(home: string, cwd: string): MemoryFiles {
  return {
    globalPath: globalMemoryPathOf(home),
    projectPath: join(cwd, projectMemoryFileName(cwd)),
  }
}

/** One file's injected view: its full text, or an explicit absent/empty status. */
export interface MemoryFileView {
  readonly path: string
  readonly status: 'present' | 'absent' | 'empty' | 'truncated' | 'unreadable'
  readonly text: string
  /** Project memory only: whether the archive-notes area rides along in full. */
  readonly autoArea?: 'included' | 'absent'
}

/**
 * How far the project file is read before the injection budget is applied:
 * enough to find the archive-notes area at the end of a long file.
 */
const PROJECT_READ_LIMIT = 1024 * 1024

/** The first `bytes` UTF-8 bytes of `text`, never splitting a character. */
function headBytes(text: string, bytes: number): string {
  const buffer = Buffer.from(text, 'utf8')
  if (buffer.length <= bytes) return text
  return new TextDecoder().decode(buffer.subarray(0, Math.max(0, bytes)), { stream: true })
}

/**
 * Read the project memory within the same cap, but keep the archive-notes
 * area whole (Phase 2, Sol P2-05): the area is appended at the end of the
 * file, so a plain head-cut of a long file would drop exactly the notes the
 * archive step just saved. When the file exceeds the cap, the person's own
 * text is cut from its end instead and the area follows in full; the person's
 * text is never deleted from disk, only shortened in this injection.
 * @param path - project memory file.
 * @param cap - injection cap in bytes.
 * @returns the injected view.
 */
export function readProjectMemoryFile(path: string, cap = MEMORY_FILE_CAP): MemoryFileView {
  const whole = readMemoryFile(path, PROJECT_READ_LIMIT)
  if (whole.status === 'absent' || whole.status === 'empty' || whole.status === 'unreadable') return whole
  const begin = whole.text.indexOf(AREA_BEGIN)
  const end = whole.text.indexOf(AREA_END)
  const area = begin >= 0 && end > begin ? whole.text.slice(begin, end + AREA_END.length) : ''
  if (Buffer.byteLength(whole.text, 'utf8') <= cap && whole.status === 'present') {
    return { ...whole, autoArea: area === '' ? 'absent' : 'included' }
  }
  if (area === '') return { path, status: 'truncated', text: headBytes(whole.text, cap), autoArea: 'absent' }
  // 归档区自己就超了上限：只能整体截头，上限是硬的。
  if (Buffer.byteLength(area, 'utf8') > cap) return { path, status: 'truncated', text: headBytes(area, cap), autoArea: 'included' }
  const human = whole.text.slice(0, begin) + whole.text.slice(end + AREA_END.length)
  const marker = '\n…（以上为节选 / excerpt above）…\n'
  const room = cap - Buffer.byteLength(area, 'utf8') - Buffer.byteLength(marker, 'utf8')
  return { path, status: 'truncated', text: `${headBytes(human, room)}${marker}${area}`, autoArea: 'included' }
}

/** Read one memory file within the cap; never throws. */
export function readMemoryFile(path: string, cap = MEMORY_FILE_CAP): MemoryFileView {
  let text = ''
  let truncated = false
  try {
    const fd = openSync(path, 'r')
    try {
      const buffer = Buffer.alloc(cap + 1)
      let size = 0
      while (size < buffer.length) {
        const read = readSync(fd, buffer, size, buffer.length - size, null)
        if (read === 0) break
        size += read
      }
      truncated = size > cap
      text = new TextDecoder().decode(buffer.subarray(0, Math.min(size, cap)), { stream: truncated })
    } finally { closeSync(fd) }
  } catch (error) {
    return { path, status: (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'unreadable', text: '' }
  }
  if (text.trim() === '') return { path, status: 'empty', text: '' }
  if (truncated) {
    return { path, status: 'truncated', text }
  }
  return { path, status: 'present', text }
}

/**
 * The DeepSeekGUI product guide (D20, 2026-09-06): where the model is
 * running, how the DeepSeekGUI tools are meant to be used, how to write
 * paths, diagnostics, language. It is the product's fixed "house rules" — no
 * user-facing entry, shipped and upgraded with the package — and the user's
 * own AGENTS.md files (loaded by the official agent-instructions plugin)
 * arrive after it, so the user's rules win.
 *
 * The text is `assets/qol-guide.md`, compiled into the bundle.
 * @returns The guide, trimmed of the trailing newline.
 */
export function productGuide(): string {
  return GUIDE_TEXT.trimEnd()
}

/**
 * The two-file memory contract (B5-P7), injected with the file texts
 * (`assets/qol-memory-files.md`, compiled into the bundle).
 * @returns The contract, trimmed of the trailing newline.
 */
export function memoryContract(): string {
  return MEMORY_CONTRACT_TEXT.trimEnd()
}

/**
 * Read both memory files once and build the injected section text.
 * @param files - the two memory files.
 * @returns the section text.
 */
export function memorySectionText(files: MemoryFiles): string {
  return sectionTextOf(files, readMemoryFile(files.globalPath), readProjectMemoryFile(files.projectPath))
}

/**
 * Read only the global memory file for sessions without a workspace (or Chat
 * preset, which has no filesystem tools). Returns empty when no global memory
 * text is present so minimal Chat prompts stay quiet.
 * @param globalPath - `<DSH home>/memory.md`.
 * @returns the global-only section text, or `''` when absent/empty/unreadable.
 */
export function globalMemorySectionText(globalPath: string): string {
  const globalView = readMemoryFile(globalPath)
  if (globalView.text === '') return ''
  const globalBody = `\`\`\`memory\n${globalView.text}\n\`\`\``
  return [
    '## DeepSeekGUI global memory (injected once per session window)',
    `Global memory (facts about the user across conversations; user-edited, model read-only): ${globalView.path}`,
    globalView.status === 'truncated'
      ? `(file exceeded the injection cap; truncated)\n${globalBody}`
      : globalBody,
  ].join('\n\n')
}

function sectionTextOf(files: MemoryFiles, globalView: MemoryFileView, projectView: MemoryFileView): string {
  const statusText = (view: MemoryFileView): string => {
    if (view.status === 'absent') return '(file does not exist yet)'
    if (view.status === 'empty') return '(file is empty)'
    if (view.status === 'unreadable') return '(file could not be read; do not overwrite it)'
    if (view.status === 'truncated') {
      return view.autoArea === 'included'
        ? '(file exceeded the injection cap; the handwritten part was shortened, the archive-notes area is complete)'
        : '(file exceeded the injection cap; truncated)'
    }
    return ''
  }
  const globalBody = globalView.text === ''
    ? statusText(globalView)
    : `\`\`\`memory\n${globalView.text}\n\`\`\``
  const projectBody = projectView.text === ''
    ? statusText(projectView)
    : `\`\`\`memory\n${projectView.text}\n\`\`\``
  return [
    memoryContract(),
    '## DeepSeekGUI memory (injected once per session window)',
    `Global memory (user-edited, model read-only): ${files.globalPath}`,
    globalView.status === 'truncated' ? `${statusText(globalView)}\n${globalBody}` : globalBody,
    `Project memory (model-maintained via fs tools): ${files.projectPath}`,
    projectView.status === 'truncated' ? `${statusText(projectView)}\n${projectBody}` : projectBody,
  ].join('\n\n')
}

/** The official system-prompt seam, narrowed to what memory registers. */
interface SystemPromptSeam {
  variable(name: string, provider: (context: MemoryAssembleContext) => string): () => void
  context(section: {
    readonly name: string
    readonly order: number
    readonly text: string | ((context: MemoryAssembleContext) => string)
    readonly interpolate?: boolean
    readonly required?: boolean
  }): () => void
}

/** The prompt-assembly context the seam passes to text providers. */
export type MemoryAssembleContext = {
  /** 官方 0.3.0 起文档里的写法。 */
  readonly session?: MemorySession
  /** 旧写法；0.3.0 实测仍给，但官方已不再写进类型，留着兼容。 */
  readonly agent?: { readonly session?: MemorySession }
}

type MemorySession = {
  readonly header?: {
    readonly cwd?: string
    readonly id?: string
    readonly agentPreset?: string
  }
}

/** 工作区会话：带 cwd 且不是只开网页工具的 Chat 预设。 */
function isWorkspaceSession(session: MemorySession | undefined): boolean {
  return session?.header?.cwd !== undefined && session.header.agentPreset !== 'chat'
}

/**
 * Register the product guide and the memory context in the plugin scope.
 * The guide applies to workspace sessions; the memory section is marked
 * `required` so Chat preset (`includeRuntimeContext: false`) still receives
 * global memory while skipping project memory and workspace-only guidance.
 * @param ctx - plugin host context.
 */
export function registerMemoryContext(ctx: Context): void {
  const systemPrompt = (ctx as unknown as { systemPrompt: SystemPromptSeam }).systemPrompt
  const captured = new WeakMap<object, string>()
  const guide: Parameters<SystemPromptSeam['context']>[0] = {
    name: GUIDE_SECTION_NAME,
    order: GUIDE_SECTION_ORDER,
    interpolate: false,
    text: (context) => {
      const session = context.session ?? context.agent?.session
      if (session !== undefined && !isWorkspaceSession(session)) return ''
      return productGuide()
    },
  }
  const provider: Parameters<SystemPromptSeam['context']>[0] = {
    name: MEMORY_SECTION_NAME,
    order: MEMORY_SECTION_ORDER,
    required: true,
    text: '{{deepseekgui_memory}}',
  }
  ctx.effect(() => {
    const disposeVariable = systemPrompt.variable('deepseekgui_memory', (context) => {
      // A bare assemble (tests/diagnostics) has no session; do not inject.
      const home = dshHome()
      // 两种都认：哪天旧写法被删，记忆也不会悄悄不注入。
      const session = context.session ?? context.agent?.session
      if (session === undefined) return ''
      let text = captured.get(session)
      if (text === undefined) {
        const cwd = session.header?.cwd
        text = isWorkspaceSession(session) && cwd !== undefined
          ? memorySectionText(memoryFilesOf(home, cwd))
          : globalMemorySectionText(globalMemoryPathOf(home))
        captured.set(session, text)
      }
      return text
    })
    const disposeGuide = systemPrompt.context(guide)
    const dispose = systemPrompt.context(provider)
    return () => { dispose(); disposeGuide(); disposeVariable() }
  }, 'deepseekgui: guide and memory contexts')
}
