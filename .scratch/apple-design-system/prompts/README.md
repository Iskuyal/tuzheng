# Apple 视觉提示词包（DeepSeek）

给 DeepSeek 使用的可复用 UI 设计、实现与评审提示词。适用于 Web 产品与原型；输出应保留产品本身的功能、交互和数据行为。

## 推荐用法

### 1. 最快开始
复制 00-master-prompt.md 全文，填产品、用户、页面、核心动作和交付格式，发送给 DeepSeek。适合快速做单页原型。

### 2. 稳定高保真
依次提供 00-master-prompt.md、01-tokens.md、02-layouts.md 中匹配的一套配方、03-components.md。要求模型先输出设计决定表，再生成代码和自检表。若只做工具 UI，保留 00 规定的 8 档；完整 01 表用于需要更丰富的营销/内容页，不要将两套层级混成一套。

### 3. 审查既有界面
提供页面截图与相关代码，先附 05-review-and-repair.md 评审，再根据 findings 修复；随后用 06-acceptance.md 验收。没有测过的项目须标记未测，不可将审查结果包装成测试通过。

## 文件索引

| 文件 | 用途 |
| --- | --- |
| 00-master-prompt.md | 主任务、视觉纪律、交付顺序与自检入口 |
| 01-tokens.md | 字号、字体、颜色、圆角、间距、尺寸、动效、断点的令牌唯一来源 |
| 02-layouts.md | Landing、Workbench、Result、Settings 四套页面骨架 |
| 03-components.md | 按钮、输入、卡片、表格、导航、状态与语义契约 |
| 04-copy.md | 文案声音、事实标注、状态文案与例句 |
| 05-review-and-repair.md | 五镜评审、分级 findings 与返修指令 |
| 06-acceptance.md | 视口、键盘、对比度、状态和实际交互验收 |

## 取值来源与适用边界

视觉数值来自对 Apple 官网 675 个页面 computed styles 的实测归纳，描述的是采样页面的设计特征，不是 Apple 官方通用强制规范，也不代表所有 Apple 页面。Apple Human Interface Guidelines 提供可访问性、布局、排版、颜色、动效、组件和文案等原则；将其用于 Web 时按 Web 平台语义与 CSS px 验证，不声称网页是原生 Apple app。

01 是令牌来源，其他文件只引用它。Apple 页面实测数据、项目现状和生成模型的设计建议要分开陈述；不得伪造来源、测试结果或业务事实。

## 使用顺序

1. 选一条页面路径，不一次要求模型重做整套产品。
2. 填 00 的槽位；缺失的业务信息留为待确认项，不编造。
3. 选用对应 02 配方，再附 03 与 04。
4. 先审设计决定表和信息层级，再让模型输出代码。
5. 用 05 评审，再按 06 的实际检查结果决定通过或返修。

所有文件路径相对仓库根目录：.scratch/apple-design-system/prompts/。
