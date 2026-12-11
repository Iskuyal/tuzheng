// React root 池：Vue 侧的玻璃薄包装只持有一个容器元素，React 树（玻璃组件）由这里管。
// 引擎在 liquid-glass/engine.ts 里是模块级单例，一份 WebGL2 上下文给全页共用，
// 所以同页开 N 个 island 是安全的：一个 root 一棵小树，卸载时各自 unmount。
import type { ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

export type GlassIsland = {
  /** 重渲染这棵小树（Vue 的 props / attrs 变化时调用）。 */
  render(element: ReactElement): void;
  /** 卸载 React root；重复调用是空操作。 */
  unmount(): void;
};

const islands = new Map<Element, GlassIsland>();

export function createGlassIsland(container: Element): GlassIsland {
  const existing = islands.get(container);
  if (existing) return existing;

  const root: Root = createRoot(container);
  let live = true;

  const island: GlassIsland = {
    render(element) {
      if (!live) return;
      root.render(element);
    },
    unmount() {
      if (!live) return;
      live = false;
      islands.delete(container);
      root.unmount();
    },
  };

  islands.set(container, island);
  return island;
}

/** 当前挂着的 island 数（调试与探针用，不进 UI）。 */
export function glassIslandCount(): number {
  return islands.size;
}
