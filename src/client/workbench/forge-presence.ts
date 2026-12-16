/**
 * 官方实验性 Forge 插件包（代码审阅、改动、工作树）是否开着。
 *
 * 开着时它在浏览器侧挂上 `remote.forgePanel`；本包据此收起与它撞车的部分（「改动」标签、
 * Git 标签里的最近提交），没开时照旧显示我们自己的。插件页里随时开关，这里跟着变。
 */

import type { Context } from '@deepseek-ai/cordis'

/** Forge 在场与否的订阅源，给插槽注册和 React 组件共用。 */
export interface ForgePresence {
  /** 当前是否开着。 */
  readonly on: () => boolean
  /** 状态变了就调 `listener`；返回取消订阅。 */
  readonly subscribe: (listener: () => void) => () => void
}

/**
 * 盯住官方 Forge 的浏览器侧远程服务。
 * @param ctx - 浏览器侧插件上下文。
 * @returns 在场状态，随 Forge 开关而变。
 */
export function watchForge(ctx: Context): ForgePresence {
  let on = false
  const listeners = new Set<() => void>()
  const set = (next: boolean): void => {
    if (on === next) return
    on = next
    for (const listener of Array.from(listeners)) listener()
  }
  // Forge 不是本包的依赖，服务名只能按字符串给。
  ctx.inject(['remote.forgePanel'] as never, (scoped: Context) => {
    set(true)
    scoped.effect(() => () => { set(false) }, 'dsh-qol: forge presence')
  })
  return {
    on: () => on,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
