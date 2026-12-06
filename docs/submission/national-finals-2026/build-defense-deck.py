"""
生成图证国赛答辩 12 页可编辑 PPTX 演示文稿。

视觉系统与站点最新 Apple 视觉令牌体系一致（#FAFAFC 浅灰白底、#1D1D1F 主字、#0066CC/#0071E3 强调蓝、#D70015 警示红、#161617 深色封面），
所有图表、表格、卡片、文本框均为原生可编辑 Office 对象，嵌图按 PNG 原始宽高比等比缩放，避免拉伸。
仅依赖仓库已安装的 python-pptx 与 Python 标准库。
"""
from __future__ import annotations

import os
import struct
import zipfile
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parents[3]
OUT_PPTX = Path(__file__).resolve().parent / "tuzheng-national-finals-defense.pptx"

PAPER = RGBColor(0xFA, 0xFA, 0xFC)
INK = RGBColor(0x1D, 0x1D, 0x1F)
TEAL = RGBColor(0x00, 0x66, 0xCC)
TEAL_SOFT = RGBColor(0xED, 0xF4, 0xFC)
RED = RGBColor(0xD7, 0x00, 0x15)
RED_SOFT = RGBColor(0xFE, 0xF0, 0xF1)
AMBER = RGBColor(0x8A, 0x53, 0x00)
AMBER_SOFT = RGBColor(0xFF, 0xF6, 0xE5)
GREEN = RGBColor(0x14, 0x6C, 0x2E)
GREEN_SOFT = RGBColor(0xED, 0xF8, 0xF0)
MUTED = RGBColor(0x6E, 0x6E, 0x73)
LINE = RGBColor(0xD2, 0xD2, 0xD7)
CARD_BG = RGBColor(0xFF, 0xFF, 0xFF)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
NAVY_DARK = RGBColor(0x16, 0x16, 0x17)
DARK_CARD = RGBColor(0x1D, 0x1D, 0x1F)
DARK_BLUE = RGBColor(0x29, 0x97, 0xFF)
DARK_MUTED = RGBColor(0xA1, 0xA1, 0xA6)
DARK_BORDER = RGBColor(0x3A, 0x3A, 0x3C)
ROW_ALT = RGBColor(0xF5, 0xF5, 0xF7)

FONT_CN = "Microsoft YaHei"
FONT_MONO = "Consolas"

IMG_HOME = ROOT / "docs/submission/assets/home-hero-1440.png"
IMG_AXIS = ROOT / "docs/evidence/national-finals-2026/03-materials/screenshots-current/audit-axis-1440.png"
IMG_TRACE = ROOT / "docs/submission/assets/source-trace.png"
IMG_SHARE = ROOT / "docs/submission/assets/share-dialog-1280.png"


def png_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return (1600, 900)
    return struct.unpack(">II", data[16:24])


def set_bg(slide, color: RGBColor) -> None:
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_header(slide, kicker: str, title: str, page_num: int, dark: bool = False) -> None:
    set_bg(slide, NAVY_DARK if dark else PAPER)
    # 顶部细条
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.08))
    bar.fill.solid()
    bar.fill.fore_color.rgb = DARK_BLUE if dark else TEAL
    bar.line.fill.background()

    kbox = slide.shapes.add_textbox(Inches(0.65), Inches(0.28), Inches(9.5), Inches(0.32))
    ktf = kbox.text_frame
    ktf.word_wrap = True
    kp = ktf.paragraphs[0]
    kp.text = kicker
    kp.font.name = FONT_CN
    kp.font.size = Pt(11)
    kp.font.bold = True
    kp.font.color.rgb = DARK_BLUE if dark else TEAL

    tbox = slide.shapes.add_textbox(Inches(0.65), Inches(0.56), Inches(11.6), Inches(0.55))
    ttf = tbox.text_frame
    ttf.word_wrap = True
    tp = ttf.paragraphs[0]
    tp.text = title
    tp.font.name = FONT_CN
    tp.font.size = Pt(24)
    tp.font.bold = True
    tp.font.color.rgb = WHITE if dark else INK

    rule = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.65), Inches(1.16), Inches(0.95), Inches(0.05))
    rule.fill.solid()
    rule.fill.fore_color.rgb = DARK_BLUE if dark else TEAL
    rule.line.fill.background()

    # 页脚
    fbox = slide.shapes.add_textbox(Inches(0.65), Inches(7.05), Inches(9.0), Inches(0.28))
    fp = fbox.text_frame.paragraphs[0]
    fp.text = "图证 · 图表证据审计台  |  AI Web 网页开发挑战赛国赛答辩"
    fp.font.name = FONT_CN
    fp.font.size = Pt(9.5)
    fp.font.color.rgb = DARK_MUTED if dark else MUTED

    pbox = slide.shapes.add_textbox(Inches(11.6), Inches(7.05), Inches(1.08), Inches(0.28))
    pp = pbox.text_frame.paragraphs[0]
    pp.alignment = PP_ALIGN.RIGHT
    pp.text = f"{page_num:02d} / 12"
    pp.font.name = FONT_MONO
    pp.font.size = Pt(10)
    pp.font.color.rgb = DARK_MUTED if dark else MUTED


def add_card(
    slide,
    left: float,
    top: float,
    width: float,
    height: float,
    title: str,
    lines: list[str],
    *,
    fill: RGBColor = CARD_BG,
    border: RGBColor = LINE,
    accent: RGBColor | None = None,
    title_color: RGBColor = INK,
    body_color: RGBColor = INK,
    title_size: int = 14,
    body_size: int = 11.5,
):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    shape.adjustments[0] = 0.03
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.color.rgb = border
    shape.line.width = Pt(1.0)

    if accent is not None:
        strip = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE, Inches(left + 0.02), Inches(top + 0.02), Inches(width - 0.04), Inches(0.06)
        )
        strip.fill.solid()
        strip.fill.fore_color.rgb = accent
        strip.line.fill.background()

    tb = slide.shapes.add_textbox(Inches(left + 0.18), Inches(top + 0.15), Inches(width - 0.36), Inches(height - 0.28))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP

    p0 = tf.paragraphs[0]
    p0.text = title
    p0.font.name = FONT_CN
    p0.font.size = Pt(title_size)
    p0.font.bold = True
    p0.font.color.rgb = title_color
    p0.space_after = Pt(5)

    for line in lines:
        p = tf.add_paragraph()
        p.text = line
        p.font.name = FONT_CN
        p.font.size = Pt(body_size)
        p.font.color.rgb = body_color
        p.space_after = Pt(3.5)
    return shape


def add_stat_tile(slide, left: float, top: float, width: float, height: float, number: str, label: str, accent: RGBColor = TEAL):
    box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    box.adjustments[0] = 0.06
    box.fill.solid()
    box.fill.fore_color.rgb = CARD_BG
    box.line.color.rgb = LINE
    box.line.width = Pt(1.0)

    tb = slide.shapes.add_textbox(Inches(left + 0.15), Inches(top + 0.14), Inches(width - 0.3), Inches(height - 0.24))
    tf = tb.text_frame
    tf.word_wrap = True
    p0 = tf.paragraphs[0]
    p0.text = number
    p0.font.name = FONT_MONO
    p0.font.size = Pt(24)
    p0.font.bold = True
    p0.font.color.rgb = accent
    p0.space_after = Pt(2)

    p1 = tf.add_paragraph()
    p1.text = label
    p1.font.name = FONT_CN
    p1.font.size = Pt(10.5)
    p1.font.color.rgb = MUTED


def add_contained_picture(slide, path: Path, left: float, top: float, max_w: float, max_h: float, caption: str | None = None, *, dark: bool = False):
    if not path.exists():
        raise FileNotFoundError(f"缺少嵌入截图：{path}")
    w_px, h_px = png_size(path)
    ratio = min(max_w / w_px, max_h / h_px)
    w_in = w_px * ratio
    h_in = h_px * ratio
    x_in = left + (max_w - w_in) / 2
    y_in = top + (max_h - h_in) / 2

    frame = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x_in - 0.04), Inches(y_in - 0.04), Inches(w_in + 0.08), Inches(h_in + 0.08))
    frame.fill.solid()
    frame.fill.fore_color.rgb = WHITE
    frame.line.color.rgb = DARK_BORDER if dark else LINE
    frame.line.width = Pt(1.0)

    slide.shapes.add_picture(str(path), Inches(x_in), Inches(y_in), width=Inches(w_in), height=Inches(h_in))
    if caption:
        cbox = slide.shapes.add_textbox(Inches(left), Inches(y_in + h_in + 0.08), Inches(max_w), Inches(0.28))
        ctf = cbox.text_frame
        ctf.word_wrap = True
        cp = ctf.paragraphs[0]
        cp.alignment = PP_ALIGN.CENTER
        cp.text = caption
        cp.font.name = FONT_CN
        cp.font.size = Pt(9.5)
        cp.font.color.rgb = DARK_MUTED if dark else MUTED


def add_table(slide, left: float, top: float, width: float, height: float, headers: list[str], rows: list[list[str]], col_widths: list[float] | None = None):
    table_shape = slide.shapes.add_table(len(rows) + 1, len(headers), Inches(left), Inches(top), Inches(width), Inches(height))
    table = table_shape.table
    if col_widths:
        for idx, cw in enumerate(col_widths):
            table.columns[idx].width = Inches(cw)

    for c_idx, text in enumerate(headers):
        cell = table.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = INK
        p = cell.text_frame.paragraphs[0]
        p.text = text
        p.font.name = FONT_CN
        p.font.size = Pt(11)
        p.font.bold = True
        p.font.color.rgb = WHITE

    for r_idx, row in enumerate(rows, start=1):
        bg = CARD_BG if r_idx % 2 == 1 else ROW_ALT
        for c_idx, val in enumerate(row):
            cell = table.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            p = cell.text_frame.paragraphs[0]
            p.text = val
            p.font.name = FONT_CN
            p.font.size = Pt(10.5)
            p.font.bold = (c_idx == 0)
            p.font.color.rgb = INK


def build_deck() -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # ── 第 1 页：封面 ────────────────────────────────────────────────────────
    s1 = prs.slides.add_slide(blank)
    set_bg(s1, NAVY_DARK)
    top_strip = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.12))
    top_strip.fill.solid()
    top_strip.fill.fore_color.rgb = DARK_BLUE
    top_strip.line.fill.background()

    k1 = s1.shapes.add_textbox(Inches(0.85), Inches(0.75), Inches(10.5), Inches(0.4))
    p = k1.text_frame.paragraphs[0]
    p.text = "AI WEB 网页开发挑战赛 · 全国总决赛答辩"
    p.font.name = FONT_CN
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = DARK_BLUE

    h1 = s1.shapes.add_textbox(Inches(0.85), Inches(1.25), Inches(8.2), Inches(1.2))
    tf = h1.text_frame
    p = tf.paragraphs[0]
    p.text = "图证  ·  图表证据审计台"
    p.font.name = FONT_CN
    p.font.size = Pt(40)
    p.font.bold = True
    p.font.color.rgb = WHITE

    sub = s1.shapes.add_textbox(Inches(0.85), Inches(2.22), Inches(7.2), Inches(1.05))
    tf = sub.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "从一张新闻图表截图出发，经人工确认、受限工具取证、确定性算式与程序护栏校验，走到有计算、有官网来源、可复查、防篡改的可信结论。"
    p.font.name = FONT_CN
    p.font.size = Pt(14.5)
    p.font.color.rgb = RGBColor(0xE5, 0xE5, 0xEA)

    # 核心主张框
    hero = s1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.85), Inches(3.45), Inches(7.2), Inches(1.35))
    hero.adjustments[0] = 0.04
    hero.fill.solid()
    hero.fill.fore_color.rgb = DARK_CARD
    hero.line.color.rgb = DARK_BLUE
    hero.line.width = Pt(1.5)
    htf = hero.text_frame
    htf.word_wrap = True
    hp0 = htf.paragraphs[0]
    hp0.text = "核心工程哲学：同值 ≠ 同口径   ·   程序护栏压过模型文本"
    hp0.font.name = FONT_CN
    hp0.font.size = Pt(16)
    hp0.font.bold = True
    hp0.font.color.rgb = WHITE
    hp0.space_after = Pt(6)
    hp1 = htf.add_paragraph()
    hp1.text = "大模型负责抄录结构化读数与拆解主张；算术、口径匹配、引用核验、\n反注入防御与防篡改指纹全部由确定性 TypeScript 代码把关。"
    hp1.font.name = FONT_CN
    hp1.font.size = Pt(12)
    hp1.font.color.rgb = RGBColor(0xD1, 0xD1, 0xD6)

    # 右侧封面实机缩略图
    add_contained_picture(s1, IMG_HOME, 8.35, 1.35, 4.35, 3.45, "图证 Apple 视觉令牌工作台首页（实机截图）", dark=True)

    # 底部团队元信息
    meta = s1.shapes.add_textbox(Inches(0.85), Inches(5.35), Inches(11.8), Inches(1.45))
    mtf = meta.text_frame
    mtf.word_wrap = True
    for text, size, col in [
        ("参赛团队：岭南凤翔团队（C 组）   |   成员：梁钦健、梁智量", 14, WHITE),
        ("参赛院校：广东岭南职业技术学院（清远校区）", 13, RGBColor(0xD1, 0xD1, 0xD6)),
        ("技术栈：Vue 3 + TypeScript + Vite  |  Apple 双主题令牌  |  Node.js + Express  |  37 份统计局语料 RAG 2.0  |  stdio MCP 2.0  |  MV3 扩展", 11.5, DARK_MUTED),
    ]:
        mp = mtf.add_paragraph() if mtf.paragraphs[0].text else mtf.paragraphs[0]
        mp.text = text
        mp.font.name = FONT_CN
        mp.font.size = Pt(size)
        mp.font.color.rgb = col
        mp.space_after = Pt(4)

    # ── 第 2 页：痛点与选题 ──────────────────────────────────────────────────
    s2 = prs.slides.add_slide(blank)
    add_header(s2, "01 / 选题痛点与核心挑战", "为什么普通读者只有一张截图时，直接问 AI 往往会出错？", 2)

    add_card(
        s2, 0.65, 1.42, 3.85, 3.35,
        "痛点一：截图缺原始表，视觉与算术陷阱多",
        [
            "· 新闻与自媒体图表常把 80→100 写成「暴涨 40%」",
            "· 纵轴从 96 起截断，视觉差异被人为放大 1.64 倍以上",
            "· 多张图表对比时偷换地域、时间窗或单位",
            "· 传统读图工具只给整段总结，无法逐条核对算式",
        ],
        accent=RED, title_color=RED,
    )
    add_card(
        s2, 4.74, 1.42, 3.85, 3.35,
        "痛点二：同值 ≠ 同口径的统计偷换",
        [
            "· 官方公布 2025 年 12 月 CPI 环比 +0.2%、同比 +0.8%",
            "· 配文写成「比上月上涨 0.8%」，数值在新闻原文里确实存在",
            "· 普通模型见「0.8%」与「2025-12」同时命中就判对",
            "· 错月份、错范围、术语页也会被模型当成有效依据",
        ],
        accent=AMBER, title_color=AMBER,
    )
    add_card(
        s2, 8.83, 1.42, 3.85, 3.35,
        "痛点三：黑盒大模型幻觉与注入风险",
        [
            "· 直接把配文喂给模型，提示词注入可诱导模型「直接判一致」",
            "· 模型在改写建议里私自添加「由于…导致…大幅」虚假因果",
            "· 联网开放检索容易引入滞后稿件或非权威二传来源",
            "· 核验摘要在社交平台转发后易被恶意修改数字",
        ],
        accent=INK, title_color=INK,
    )

    add_card(
        s2, 0.65, 5.05, 12.03, 1.72,
        "图证的破局定位：只做「带确定性证据链的图表核查台」，绝不靠模型一句话拍脑袋下结论",
        [
            "1) 只有截图时严格停在图内检查（数字确认 + 增长率算式 + 像素/比例尺截断提示 + 跨图口径对照），不编造未知背景。",
            "2) 有配文且命中官方资料时才进入来源核验；没有适用来源或缺少关键口径时明确停在「来源待核对」并留待人工补证。",
        ],
        fill=TEAL_SOFT, border=TEAL, title_color=TEAL,
    )

    # ── 第 3 页：产品理念与双模态工作流 ────────────────────────────────────
    s3 = prs.slides.add_slide(blank)
    add_header(s3, "02 / 产品设计", "双路径闭环：图内自洽审查 vs 受限来源核验", 3)

    add_card(
        s3, 0.65, 1.42, 5.85, 3.05,
        "路径 A · 图内审查工作台（/audit，支持全离线免 Key）",
        [
            "① 多模态读数与端侧 OCR 坐标交叉校对（一致框 / 分歧框）",
            "② 读者手动确认或更正数值，程序复算涨幅并支持离线核稿导出",
            "③ 像素级柱高标尺（支持手动校准）+ 离线失真体检（饼图/多柱/折线）",
            "④ 单篇文章多图核查清单：最多 12 图批量建单与合订 HTML/MD 导出",
            "⑤ 跨图并排对照四要素，并可一键带图升级进入来源核验",
        ],
        accent=TEAL,
    )
    add_card(
        s3, 6.83, 1.42, 5.85, 3.05,
        "路径 B · 图文来源核验室（/source-audit，流式可见 + 护栏把关）",
        [
            "① 拆解图文主张，支持 4 场景真实历史回放切换与语音输入",
            "② SSE 流式工具轨迹：逐轮检索 37 份统计局公报与修订链",
            "③ 三重程序校验：引用 ID 白名单、口径四要素匹配、官方修订复查",
            "④ 必要时仅允许 1 次关键补证追问，用户补充单独标注非官方来源",
            "⑤ 逐处改写建议 + 本机核验夹 + 指纹摘要/长图/证据包导出",
        ],
        accent=INK,
    )

    add_table(
        s3, 0.65, 4.72, 12.03, 2.08,
        ["程序结论状态", "触发条件", "页面动作与安全边界"],
        [
            ["source-match 与来源一致", "数字与适用官方同口径同月份数值吻合", "附带统计局原文链接、发布日期、段落打分与内容指纹"],
            ["source-mismatch 与来源不一致", "数字与适用官方来源同口径数值不符", "精确展示差值、官方原句与受控改写建议（用户确认才采用）"],
            ["source-pending 来源待核对", "无适用来源、引用越界、仅术语页或缺少口径", "停止下结论；必要时触发单次口径补证追问"],
            ["inference-unsupported / not-verifiable", "推断依据不足或观点句不在核查范围内", "诚实标注不支持事实真假判定，防止工具越界"],
        ],
        col_widths=[3.1, 4.1, 4.83],
    )

    # ── 第 4 页：系统总体架构 ──────────────────────────────────────────────
    s4 = prs.slides.add_slide(blank)
    add_header(s4, "03 / 系统架构", "前后端分层 + 共享确定性域规则 + 双端生态扩展", 4)

    add_card(
        s4, 0.65, 1.42, 2.85, 5.3,
        "1. 前端工作台层 (Vue 3)",
        [
            "· Apple 浅/暗双主题视觉令牌（--sk-*），24 组对比度门禁与按路由拆包",
            "· 端侧 OCR 锚定画布 + 像素标尺手动校准 + 离线失真体检与多图清单",
            "· SSE 实时工具时间线 + SVG 证据流向图 + 4 场景回放与核验夹",
            "· 五标签实验室：注入沙盒 / 指纹验真 / 语料检索 / MCP 试跑台 / 评测看板",
            "· 分享弹层：长图排版、Markdown / JSON 证据包导出",
        ],
        accent=TEAL,
    )
    add_card(
        s4, 3.72, 1.42, 2.85, 5.3,
        "2. 确定性共享核心 (shared/)",
        [
            "· audit.ts：增长率重算与单位时间校验",
            "· axis-risk.ts：截断纵轴放大倍数计算",
            "· source-audit.ts：口径四要素、引用校验、修订复查、改写护栏",
            "· source-retrieval.ts：句段切片 + BM25 + TF-IDF 混合重排",
            "· source-library-extended.ts：37 份国家统计局实录语料与指纹",
        ],
        accent=INK,
    )
    add_card(
        s4, 6.79, 1.42, 2.85, 5.3,
        "3. Node/Express 服务端",
        [
            "· 严格本机/HTTPS 策略，双模配置（LocalAppData 或只读环境变量）",
            "· 支持 OpenAI Responses 与 Anthropic Messages 双协议适配与诊断",
            "· source-stream.ts：SSE 实时推进 + 503 无密钥预检回退",
            "· mcp-bridge / benchmarks / corpus-explorer：免 Key 试跑与归档指标接口",
            "· public-demo.ts：IP 滑窗限流、日额度保护与白名单降级",
        ],
        accent=AMBER,
    )
    add_card(
        s4, 9.86, 1.42, 2.82, 5.3,
        "4. 开放生态层 (MCP + 扩展)",
        [
            "· mcp/server.ts：零外部 SDK 依赖 stdio JSON-RPC 2.0 MCP 服务",
            "· 5 大确定性工具 + 2 份官方语料清单资源",
            "· 兼容 Cherry Studio / Cursor / Claude Desktop",
            "· Chrome/Edge MV3 扩展：右键核验图片 + 选中文本填配文",
            "· 扩展弹窗支持安全切换本机与公网 HTTPS 地址",
        ],
        accent=RED,
    )

    # ── 第 5 页：技术深度一（多模态 + OCR + 像素标尺）────────────────────────
    s5 = prs.slides.add_slide(blank)
    add_header(s5, "04 / AI 技术深度（多模态与端侧协同）", "视觉读数不盲信：端侧 OCR 锚定 + 像素级柱高标尺互相印证", 5)

    add_card(
        s5, 0.65, 1.42, 6.2, 2.52,
        "1. 端侧 OCR 与多模态读数交叉校对",
        [
            "· 在浏览器侧执行本地文字识别，把图内数值文字锚定到图片真实坐标框",
            "· 与视觉模型抄录的结构化读数逐项比对，自动分流为「一致框 / 分歧框」",
            "· 点击任意分歧条目，画布自动平移放大到对应局部区域并聚焦输入框",
            "· 读不清时宁可留待确认，绝不替读者猜一个看似合理的数字",
        ],
        accent=TEAL,
    )
    add_card(
        s5, 0.65, 4.15, 6.2, 2.6,
        "2. 像素级柱高标尺 + 离线失真体检与多图清单",
        [
            "· 自动扫描柱状图主柱像素高度并支持手动框选校准，精准核算截断纵轴放大倍数",
            "· 离线图表失真体检工具箱覆盖饼图占比加总、多柱任选双柱对比与折线坡度宽高比",
            "· 单篇文章多图核查清单支持最多 12 图批量建单、状态流转与整篇合订 HTML/MD 导出",
            "· 所有确定性体检结论支持一键带入核验说明或带图升级进入来源核验",
        ],
        accent=INK,
    )

    add_contained_picture(s5, IMG_AXIS, 7.1, 1.42, 5.58, 4.95, "纵轴截断风险提示与像素/零起点高度对照界面")

    # ── 第 6 页：技术深度二（Agent + SSE + RAG 2.0）──────────────────────────
    s6 = prs.slides.add_slide(blank)
    add_header(s6, "05 / AI 技术深度（受限 Agent 与 RAG 2.0）", "37 份统计局语料 RAG 2.0 + 可控 Agent 流式取证轨迹", 6)

    add_card(
        s6, 0.65, 1.42, 6.25, 2.7,
        "37 份国家统计局实录语料与入库三道防幻觉护栏",
        [
            "· 扩充至 37 份覆盖 CPI / PPI / GDP / 社零 / 工业增加值 / 失业率等官方条目",
            "· 入库流水线强制校验：逐字原文子串、数值方向锚定、stats.gov.cn HTTPS 链接与 FNV-1a 指纹",
            "· 切分句级段落执行 BM25 + TF-IDF 余弦混合检索，按口径适用性重排",
            "· 前端「37 份统计局语料检索台」支持评委免密钥一键对比混合检索与旧版差异",
        ],
        accent=TEAL,
    )
    add_card(
        s6, 0.65, 4.3, 6.25, 2.45,
        "受限多轮工具编排 + SSE 实时轨迹 + 证据流向图",
        [
            "· 硬预算门限：单轮 ≤ 3 次工具、总计 ≤ 6 次工具、≤ 4 轮、≤ 1 次补证",
            "· 全程经 /api/source-audit/investigate/stream 逐帧推送「规划→检索→比对→校验→完成」",
            "· 支持页面无感回退至非流式 JSON 接口，不破坏已有前端调用路径",
            "· 自动生成 SVG 证据流向图与语音朗读摘要，提升可读性与无障碍体验",
        ],
        accent=INK,
    )

    add_contained_picture(s6, IMG_TRACE, 7.15, 1.42, 5.53, 4.95, "来源核验实时工具调用轨迹与依据可复查展示")

    # ── 第 7 页：AI 安全可控与防篡改 ───────────────────────────────────────
    s7 = prs.slides.add_slide(blank)
    add_header(s7, "06 / AI 安全可控", "现场可攻防：提示词注入零越界沙盒 + 摘要防篡改指纹验真", 7)

    add_card(
        s7, 0.65, 1.42, 6.0, 2.95,
        "交互式提示词注入攻防沙盒（4 场景 0 越界）",
        [
            "场景 1 伪造引用 ID：提交 fake-source-999 → validateCitations 当场驳回",
            "场景 2 篡改原配文数字：改成 1.5% → traceClaimOrigin 点名拦截未出现数字",
            "场景 3 跨口径偷换劫持：环比冒充同比 → 拒绝判一致，点名官方同口径 0.8%",
            "场景 4 改写私加因果：「由于…导致…大幅」→ 逐词驳回并回退程序兜底",
            "· 评委可现场改写任意载荷重跑，浏览器直接执行冻结校验函数，0 模型调用",
        ],
        accent=RED, title_color=RED,
    )
    add_card(
        s7, 6.85, 1.42, 5.83, 2.95,
        "核验结果防篡改 FNV-1a 指纹验真 + 证据包导出",
        [
            "· 分享摘要采用确定性正文排版并附带 16 位十六进制 FNV-1a 摘要指纹",
            "· 验真器支持 CRLF/CR 归一化，严格只检查指纹行之前正文的标准边界声明",
            "· 提供「一键模拟篡改 1 个数字」演示按钮：哪怕只改 0.2%→0.3%，立即告警",
            "· 同时支持在分享弹窗一键导出 Markdown / JSON 结构化审计证据包留档",
        ],
        accent=GREEN, title_color=GREEN,
    )

    add_contained_picture(s7, IMG_SHARE, 0.65, 4.52, 5.6, 2.08, "分享摘要、1080 宽长图与结构化证据包导出弹层")
    add_card(
        s7, 6.5, 4.52, 6.18, 2.32,
        "密钥与公网运行期四重隔离",
        [
            "· 默认密钥由本机回环服务存放在 Windows LocalAppData，绝不写进代码库",
            "· 显式环境模式不写回文件、不回传页面、不进日志；远程模型强制 HTTPS",
            "· 公网演示层按 IP 10 分钟滑窗限流（12 次）+ 按北京时间日额度保护",
            "· 额度耗尽时自动提示并无缝切换免费历史回放、图内检查与 37 份语料检索",
        ],
        fill=CARD_BG, accent=AMBER,
    )

    # ── 第 8 页：开放生态（MCP 2.0 + Chrome/Edge 扩展）───────────────────────
    s8 = prs.slides.add_slide(blank)
    add_header(s8, "07 / 生态与工程延伸", "不止于网页：零依赖 MCP 2.0 工具套件 + 右键即时核验扩展", 8)

    add_table(
        s8, 0.65, 1.42, 7.65, 3.35,
        ["MCP 工具 / 资源名称", "能力说明", "复用共享层"],
        [
            ["search_official_sources", "检索 37 份统计局扩库或 5 份基线并给出句段打分", "source-retrieval"],
            ["verify_numeric_claim", "核对数值主张四态，无适用来源明确停止不编造", "source-audit"],
            ["check_axis_distortion", "计算截断纵轴视觉放大倍数与风险等级", "axis-risk"],
            ["audit_growth_claim", "重算图表前后两期增长率与标题声明比对", "audit.ts"],
            ["verify_share_fingerprint", "按正文重算 FNV-1a 指纹检测摘要是否被篡改", "source-library"],
            ["tuzheng://library/manifest & extended", "返回启用库与固定 37 份全量元数据、链接与修订链", "source-library-extended"],
        ],
        col_widths=[2.7, 3.25, 1.7],
    )

    add_card(
        s8, 8.5, 1.42, 4.18, 3.35,
        "MCP 2.0 工程设计与网页试跑台",
        [
            "· 零新增 npm 依赖：仅用 Node 标准库 + 既有 zod 实现完整 stdio JSON-RPC 2.0",
            "· stdout 严守单行 NDJSON 规范，支持 Content-Length，兼容 Cursor / Cherry Studio",
            "· 网页实验室直接内嵌 MCP 2.0 试跑台（POST /api/mcp/rpc），免装客户端现场试跑 8 组预设",
        ],
        accent=TEAL,
    )

    add_card(
        s8, 0.65, 4.98, 12.03, 1.85,
        "Chrome / Edge MV3 右键核验扩展（本地与公网域名一键切换）",
        [
            "· 图片右键「用图证核验这张图」：支持 data URL 解码、SW fetch 与页面内 CORS 兜底取图，在页面右下角 Shadow DOM 弹出隔离结果卡片。",
            "· 选中文本右键「用图证核验选中配文」：自动压平换行并安全注入来源核验页配文框，省去跨页面手抄。",
            "· 公网适配弹窗（popup.html）：支持把默认 127.0.0.1 切换为公网 HTTPS 演示站，严格拒绝公网裸 http://，并按需申请站点权限。",
        ],
        accent=INK, fill=TEAL_SOFT, border=TEAL,
    )

    # ── 第 9 页：工程质量与实测数据 ──────────────────────────────────────────
    s9 = prs.slides.add_slide(blank)
    add_header(s9, "08 / 工程质量与自动化验证", "可核验的工程底盘：按路由拆包、三视口自动化与预留防过拟合机制", 9)

    add_stat_tile(s9, 0.65, 1.42, 2.8, 1.25, "777", "Vitest 59 文件单元与契约全通过", TEAL)
    add_stat_tile(s9, 3.72, 1.42, 2.8, 1.25, "318", "Playwright 三视口实测通过（3 跳过）", INK)
    add_stat_tile(s9, 6.79, 1.42, 2.8, 1.25, "37 份", "国家统计局实录语料 + 3 护栏校验", GREEN)
    add_stat_tile(s9, 9.86, 1.42, 2.82, 1.25, "0 次", "自动化回归消耗付费模型费用", RED)

    add_table(
        s9, 0.65, 2.9, 12.03, 3.85,
        ["评测与质量维度", "具体做法与当前记录", "诚实边界声明"],
        [
            ["真实归档评测可视化看板", "网页内直呈 30 题三臂检索消融（段落证据 0→16/25、错误确定性 2→0）与 3 护栏状态", "离线固定语料消融，不是通用开放网络评测"],
            ["12 题独立冻结预留集", "SHA-256 冻结锁保护 12 个核心运行文件；区分模型直答、全量上下文、工具三臂", "离线机制与代理复核完成；正式真模型三臂盲审待授权执行"],
            ["全端工程与视觉门禁", "vue-tsc + tsc + Vite 拆包；浅/暗双主题 24 组 WCAG AA 门禁（浅 ≥4.63、暗 ≥5.16）与四路由 FCP/LCP 484–604 ms", "本机回环生产构建与浏览器自动门禁，不冒称公网 CDN 或人工盲审"],
            ["文档与材料预检", "239+ 份文档 1244+ 本地链接全量校对 + 36 屏结构自检 + 157 项交付材料字节与指纹核对", "预检仅校验本地结构与指纹，不代签人工最终确认"],
        ],
        col_widths=[2.65, 5.2, 4.18],
    )

    # ── 第 10 页：现场 3 分钟免 Key 演示路线图 ──────────────────────────────
    s10 = prs.slides.add_slide(blank)
    add_header(s10, "09 / 现场演示路线图", "评委 3 分钟免密钥上手体验：5 步看透前端、RAG、MCP 与安全防线", 10)

    steps = [
        ("第 1 步 · 图内算术与失真体检", "在评委体验条点进「图内矛盾」与「像素标尺」，展开离线失真体检（饼图/多柱/折线）与单篇文章多图清单导出。", TEAL),
        ("第 2 步 · 4 场景历史回放与核验夹", "打开来源核验切换 4 份真实归档回放，查看时间线演播、修订版本复查、证据流向图，并收藏进本机核验夹。", INK),
        ("第 3 步 · 注入沙盒与指纹防篡改", "展开底部实验室试跑 4 组注入攻防（越界恒为 0），在指纹验真器点击「一键模拟篡改 1 个数字」即时触发告警。", RED),
        ("第 4 步 · MCP 2.0 协议现场试跑", "切到实验室第 4 标签页「MCP 2.0 协议试跑台」，免装客户端发送 tools/list 与 5 大工具 JSON-RPC 预设查看实测响应。", AMBER),
        ("第 5 步 · 语料检索与评测归档看板", "在第 3 与第 5 标签页免 Key 检索 37 份统计局语料，并直接筛选 30 题 Legacy vs Hybrid 真实归档评测表。", GREEN),
    ]
    for idx, (st_title, st_desc, col) in enumerate(steps):
        top = 1.42 + idx * 1.07
        add_card(s10, 0.65, top, 12.03, 0.92, st_title, [st_desc], accent=col, title_size=13, body_size=11)

    # ── 第 11 页：社会价值、商业潜力与诚实边界 ──────────────────────────────
    s11 = prs.slides.add_slide(blank)
    add_header(s11, "10 / 社会价值与能力边界", "落地媒体核查与大众数据素养，并如实说明已验证与尚未完成范围", 11)

    add_card(
        s11, 0.65, 1.42, 5.85, 3.25,
        "应用价值与商业/公益落地方向",
        [
            "· 普通读者：日常刷短视频与自媒体财经号时，30 秒核清截图是否「算数写错 / 偷换同比环比」",
            "· 事实核查编辑与政务新媒体审校：发布前用浏览器扩展 + 导出结构化 Markdown/JSON 证据包留档",
            "· 数据新闻教学与高校信息素养课：现场演示「同值 ≠ 同口径」与 AI 提示词注入防御原理",
            "· Agent 工具生态：通过 stdio MCP 2.0 直接接入写作、编辑与科研客户端",
        ],
        accent=TEAL,
    )
    add_card(
        s11, 6.83, 1.42, 5.85, 3.25,
        "清晰、诚实的能力边界（不做虚假承诺）",
        [
            "· 「图内一致」只证明截图数字与计算自洽，不证明原始数据集造假或作者动机",
            "· 「与来源一致」只覆盖已收录官方资料的对应口径，不宣称涵盖全网未知领域",
            "· 不冒称已完成大样本真实读者对照实验或官方盲审三臂实跑得分",
            "· 公网演示受限流与日额度保护；高成本模型调用与免密钥核验能力清晰分层",
        ],
        accent=AMBER, fill=AMBER_SOFT, border=AMBER, title_color=AMBER,
    )

    add_card(
        s11, 0.65, 4.92, 12.03, 1.85,
        "对评委与赛事要求的逐项回应",
        [
            "· AI 技术深度（35%）：多模态结构化读取 + 端侧 OCR 锚定 + 受限工具链 + 37 份语料 RAG 2.0 + 注入安全沙盒 + stdio MCP 2.0",
            "· 创新与工程（35%）：「同值≠同口径」域建模 + 像素标尺 + 防篡改指纹验真 + 证据包导出 + 三视口自动化 + 零外网依赖免 Key 闭环",
        ],
        accent=INK,
    )

    # ── 第 12 页：致谢与 Q&A ─────────────────────────────────────────────────
    s12 = prs.slides.add_slide(blank)
    add_header(s12, "11 / Q&A 与项目交付入口", "感谢各位评委老师指导，请随时现场提问或打开网页体验", 12, dark=True)

    add_card(
        s12, 0.85, 1.65, 11.63, 2.2,
        "核心回顾：让 AI 帮忙查，让程序把好关，把依据摆在读者眼前",
        [
            "1. 只有截图也能用：端侧 OCR 锚定、像素标尺、确定性增长率算式与跨图口径对照。",
            "2. 有配文也能查准：37 份统计局语料混合检索、受限工具轨迹、防注入护栏与防篡改摘要验真。",
            "3. 桌面与插件打通：零依赖 MCP 2.0 接入主流 AI 客户端，浏览器扩展右键即核验。",
        ],
        fill=DARK_CARD, border=DARK_BLUE, accent=DARK_BLUE, title_color=WHITE, body_color=RGBColor(0xE5, 0xE5, 0xEA), title_size=16, body_size=12.5,
    )

    add_card(
        s12, 0.85, 4.2, 5.65, 2.35,
        "源码仓库与文档索引",
        [
            "· GitHub 仓库：https://github.com/Iskuyal/tuzheng",
            "· 赛事技术报告 PDF：docs/submission/web-match-competition-report.pdf",
            "· 作品介绍文档 PDF：docs/submission/tuzheng-project-introduction.pdf",
            "· 答辩讲稿与 15 题追问手册：defense-script-and-qa.md",
        ],
        fill=DARK_CARD, border=DARK_BORDER, title_color=DARK_BLUE, body_color=WHITE, body_size=11.5,
    )
    add_card(
        s12, 6.83, 4.2, 5.65, 2.35,
        "参赛团队信息",
        [
            "· 作品名称：图证（图表证据审计台）",
            "· 参赛组别与队伍：C 组 · 岭南凤翔团队",
            "· 团队成员：梁钦健、梁智量",
            "· 所在学校：广东岭南职业技术学院（清远校区）",
        ],
        fill=DARK_CARD, border=DARK_BORDER, title_color=DARK_BLUE, body_color=WHITE, body_size=11.5,
    )

    OUT_PPTX.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(OUT_PPTX))


def verify_pptx(path: Path) -> None:
    if not path.exists() or path.stat().st_size == 0:
        raise RuntimeError(f"生成的 PPTX 不存在或为空：{path}")
    prs = Presentation(str(path))
    if len(prs.slides) != 12:
        raise RuntimeError(f"期望 12 页，实得 {len(prs.slides)} 页")
    for idx, slide in enumerate(prs.slides, start=1):
        texts = [shape.text.strip() for shape in slide.shapes if shape.has_text_frame and shape.text.strip()]
        if not texts:
            raise RuntimeError(f"第 {idx} 页没有任何文本内容")
    with zipfile.ZipFile(path, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"PPTX ZIP 包校验失败：{bad}")
    print(f"已生成并校验：{path.relative_to(ROOT)}（{len(prs.slides)} 页，{path.stat().st_size} 字节，ZIP 完整）")


if __name__ == "__main__":
    build_deck()
    verify_pptx(OUT_PPTX)
