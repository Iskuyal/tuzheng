# Liquid Glass 改造配方（照着抄，不要自创）

目标：把页面里的**交互控件**换成 liquid-glass 组件；面板/卡片/网格仍是普通元素（技能硬规则：玻璃只做在控件上）。

## 三个现成薄包装（都已落地、已验证）

| 用途 | 组件 | 关键 props |
| --- | --- | --- |
| 按钮 | `web/components/glass/GlassButtonIsland.vue` | `label`（必填）、`icon`（icons.tsx 的键）、`icon-position`、`size`（只允许 `lg`）、`material`（`clear`/`tinted`）、`disabled`、`type`、`@click` |
| 文本输入 | `web/components/glass/GlassInputIsland.vue` | `v-model`、`type`、`placeholder`、`disabled`、`required`、`autocomplete`、`inputmode`、`clearable` |
| 任意原生控件底板 | `web/components/glass/GlassSurfaceIsland.vue` | 默认插槽放原生 `<select>`/`<textarea>`；`class`、`material`、`tint`、`swell`、`pull` |

**可访问名与定位符必须保住**：用户/测试按 `getByRole("button", { name: "…" })`、`.confirm-button`、`data-testid`、`.settings-field select` 找元素。
- 按钮：把原来的 class / `data-testid` / `aria-*` 原样写到 `<GlassButtonIsland class="…" :testid="…" />` 上；`label` 必须与原来的可见文字逐字一致（含「正在保存…」这类动态文案，用 `:label="cond ? 'a' : 'b'"`）。
- 原生控件：**不要删掉原生元素**，用 `<GlassSurfaceIsland>` 包起来，元素本身留在里面（原生 select/textarea 的语义、`selectOption()`、`.x select` 定位符才不会断）。

## 硬约束（违反就返工）

1. 触控目标：`header/main` 内每个 `button/select/summary/input` 高度必须 ≥ 43.5px。玻璃按钮只能 `size="lg"`（48px）；**禁止** `sm`/`md`（32/40），**禁止**用 `h-*`/`scale-*` 覆盖控件高度。
2. 玻璃 host 必须能让引擎读到填充：`web/glass.css` 的 `@layer base` 已经统一 `[data-glass-host] { border: 0 solid transparent }`，**不要**再给玻璃 host 写 `border: 2px outset` 或 `background-image: linear-gradient(…)`（会让引擎判 `unpaintable` 整块不画）。
3. 取色：`material="tinted"` 会读 host 的 `background-color`；主操作用 `--sk-button-solid` + `--sk-on-accent`，次操作用 `--sk-bg` + `--sk-text-primary`，危险操作用 `--sk-red-fill` + `--sk-red`。**不写渐变**。
4. 两个独立玻璃按钮间距 ≥ 8px；成组动作进 `GlassButtonGroup`（组内只能用 `GlassButtonGroupItem`）。
5. 一屏最多 1 个 `GlassActionButton`（本仓库实测它不工作，别用）。
6. 不新增全局 CSS；只允许页面内的 `<style scoped>`，并对玻璃内部用 `:deep()`。
7. 不改 `web/components/liquid-glass/**`（逐字安装，一个字符都不能动）、不改 `server/`、`e2e/`、`scripts/`、`docs/`。

## 已有范例（直接照抄写法）

- `web/pages/HomePage.vue`：hero 两个 CTA（`glass-cta-primary` tinted / `glass-cta-secondary` clear）+ scoped 取色样式。
- `web/pages/SettingsPage.vue`：三个动作按钮 + 三个 GlassInput + 两个 GlassSurfaceIsland 包原生 select（含 `:deep()` 还原内层 input/select 的旧高度/边框、焦点环画在玻璃外面）。

## 自测（必须自己跑）

1. `npx vue-tsc --noEmit -p config/tsconfig.web.json` → exit 0
2. `node .cache/shot/preview.mjs .cache/preview/xxx`（`SHOTS='[["名字","/路由",宽,高]]'`、`THEME=light|dark`）→ 报告里 `glassReady` 应等于页面上玻璃 host 数，`scrollW === clientW`
3. 改到的每个按钮：`page.getByRole("button", { name: "原文案" }).count() === 1`，高度 ≥ 43.5
4. `npm run verify:ui` 全绿（failedScreens 0 / totalTouchViolations 0 / totalContrastFailures 0）
## 本轮新增的硬知识（照抄，别踩第二次）

### A. 给玻璃 host 写样式只能用 `:deep()`
玻璃 host 是 React `createElement` 建的，没有 Vue 的 `data-v-xxxx`。`<style scoped>` 里写 `.my-card` 打不到它 —— 而失效后果不是「没样式」：host 拿不到 `background-color` → 引擎判 `fill[3] < 0.02 && !nextBorder` → **unpaintable，整块不画，canvas 停在 300×150**。
写法：`.sample-list :deep(.sample-pill) { … }`。

### B. React host 组件必须是模块级稳定引用
把 `function GlassHost(){…}` 写在 `build()` 里 → 每次渲染都是新组件类型 → React 卸载重挂 → `GlassLayer` 的 effect 反复销毁 → 永远画不出来。三个 island 都按这条写。

### C. `data-glass-ready` 只在进入视口后出现（懒绘制）
「host 数 == ready 数」**不是**判据。只保证 `ready ⊆ host`，离屏未 ready 是正常行为。判据改成：滚动到该区域后 ready 必须出现，且 canvas 尺寸 ≈ host + 内边距。

### D. 深色实心玻璃 + 白字会被对比度门禁判 1:1
kit 在 `[data-glass-host][data-glass-ready]` 里用 `background: transparent !important` 抹掉 host 底色（画布负责上色），而 `scripts/verify-ui-theme.mjs` 的对比度只读 CSS 背景链、看不见画布 → 白字压在白页面上。
解法（已写进 `web/glass.css`，未分层 + 更高特异性 `(0,4,0)`）：
```css
[data-glass-host][data-glass-ready]:is(.glass-solid, .read-image-button, .confirm-button, .speech-readout-button:not(.secondary)) {
  background: var(--sk-button-solid) !important;
  border-color: transparent !important;
}
```
新的实心主操作玻璃：给 host 加 `.glass-solid` 即可，**不要**再发明新类名。

### E. `GlassInputIsland` 用 `material="tinted"` 会永不绘制
留默认材质（不传 `material`）。输入类也可以改用 `GlassSurfaceIsland` 包一层原生元素 —— 事件还是原生 Event，`(e.target as HTMLInputElement).value` 不用改。

### F. `GlassInputIsland` 的 `onValueChange` 给的是 `ChangeDetails`，不是原生 Event
现有 handler 若读 `event.target.value`，换组件时会拿到 `undefined`。这种地方用 `GlassSurfaceIsland` 包原生 `<input>`，事件链、`v-model`、模板 `ref` 全部零改动。

### G. 成组小胶囊要留 8px 间距
样例胶囊条原来 `gap: 6px`，玻璃会融成一片 → 改成 `8px`。

### H. 富内容多行按钮不要用 `GlassButtonIsland`
kit 有 `white-space: nowrap`，富文本卡片按钮会撑出横向溢出。改用 `GlassSurfaceIsland` 包**原生 button**，选中态用 `box-shadow: inset 0 0 0 2px` 画内环。

### I. 窄屏横向溢出：玻璃画布比 host 宽，必须 overflow: clip
引擎给软投影留白（glass-layer.tsx:890/896 的 padX 可达 61，画布 :944-947 写死 left:-padX、width:w+2*padX+spare），absolute 画布超出视口就算进文档可滚动宽度 → 390px 下 scrollWidth 变 419。
- overflow-clip-margin 不管用：clip-margin 之内的溢出照样计入可滚动区域，只有 0 才归零。
- overflow: hidden 归零但会裁掉投影。
- 已写进 web/glass.css，只在窄屏收紧、桌面保留完整投影：

```css
@media (max-width: 430px) {
  [data-glass-host] { overflow: clip; overflow-clip-margin: 0px; }
}
```

### J. GlassToaster 会多造两个 role=alert／role=status
@ui-sdk/core 的 prepareAnnouncements 在挂载时插 data-ui-sdk-announcer 两个播报区，getByRole("alert") 立刻严格模式双元素；setAnnouncer 没有从包根导出，关不掉。本项目不用玻璃 toast（反馈走页面自己那块），所以 web/components/glass/glass-shell.tsx 只保留 GlassStyles。要用 toast 的页面得先想清楚这个冲突。

### K. 焦点环必须画在被测的那个元素上
E2E 量的是 .settings-field select 自己（toHaveCSS("outline-style", "solid")）。把环画在玻璃 host 上（:has(select:focus-visible)）并给 select outline:none 会直接红。正确做法：环画在内层原生控件上，用 outline-offset:-5px 收进药丸内部。

### L. 取消类用例会被「更重的 UI」改写时序（不是布局问题）
source-entry.spec.ts 里「运行 → 取消」只统计一次性接口的请求数。页面现在先探测 /investigate/stream，取消若在探测往返之内发生，就不再回退到一次性接口 → 计数从 1 变 0。用例改成把两条通道都挂住、合并计一次提交（submissions === 1），断言「取消不重复提交」的本意不变，也不再依赖机器快慢。教训：给按钮换成 WebGL 玻璃后，几十毫秒级的交互时序断言要重新审视，别默认它还是原来那个读法。

### M. 全局胶囊化：999px 只能给「短盒子」，长面板会被压成椭圆
用户要求「所有方形 UI 改成胶囊状」。做法不是把所有元素写死 999px —— CSS 会把圆角按 min(999, 宽/2, 高/2) 夹紧，于是 700×900 的设置面板变成一个大椭圆，白底盖不住角落里的字（第一版截图就是这个样子）。
- 分两层：控件一律 999px（web/apple-system.css 的 --sk-r-pill），容器用同族大圆头 —— --sk-r-block 20px、--sk-r-media 20px、--sk-r-card/--sk-r-panel 28px。短条（48px 的行、chip）在 20px 下已经是视觉胶囊，长面板保持正常圆角。
- 多行字段单独给 --sk-r-field: 24px。999px 的 textarea（478×129）同样是椭圆；.glass-textarea 底板和内层 textarea 都要换成它。
- 图片不能用 999px（.chart-frame img、.room-sample img）会变椭圆，改用 --sk-r-media。
- 旧版令牌全是 6/9/11/12/14/8px，几乎没有人直接写 px 圆角（全站只剩 9 处字面量，且都是 999px/inherit/0），所以改令牌就等于全站换圆角；脚本只补了 12 处散落值。
- 一个自动体检脚本值得留着（.cache/shot/radiusaudit.mjs）：遍历全部元素，取 computed border-radius ≥ 60 且盒子高 > 80 或宽 > 520 的，就是「被压成椭圆」的候选。改完跑一遍，只剩 48px 高的 select 合法命中。
- 视觉确认：面板 28px 时，1800px 宽的全宽条（.table-rule、header）仍然是 0px 圆角 —— 那是版式分隔，不是控件，没有胶囊化。
- 漏网的图片：第一遍只回退了 .chart-frame img / .room-sample img，用户实际看到的是「来源核验」页 .room-source .source-image-stage img（web/evidence-room.css:875，原为 --sk-r-tight = 999px），3:2 截图被压成一个大椭圆。同类还有 .batch-thumb（72×54）。教训：图片/缩略图**永不吃 --sk-r-tight/--sk-r-pill**，一律 --sk-r-media。
- 复检脚本 .cache/shot/radiusaudit2.mjs：四条路由 × 明暗，找「radius ≥ 100 且 height > 60」的元素 —— 真正的胶囊高度都 ≤ 56px，所以这条能一次抓出所有被夹成椭圆的长盒子；收尾全 clean。
