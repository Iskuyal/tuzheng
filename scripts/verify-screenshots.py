#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""截图结构与像素统计检查（不是目视复核）。

检查对象是 scripts/verify-ui-theme.mjs 生成的截图与同目录 manifest.json：
默认为 docs/evidence/national-finals-2026/03-materials/screenshots-current/。

本脚本只做文件级与像素级统计，全部可用 Python 3 + Pillow 复现：
- 文件存在、PNG 能完整解码、SHA-256 与清单记录一致；
- 像素宽高与清单记录的口径是否自洽：整页图宽 = 清单视口宽且属于 320/390/1440，
  元素图宽 <= 清单视口宽；整页图高不小于该档视口高；
- 是不是可疑空白页：去重颜色数 <= 2，或接近纯白（r、g、b 均 >= 250）像素占比 >= 0.995；
- 按 inkRatio（非背景像素占比）排出人工复核的优先队列，只排序不判定。

明确不做：不判断版式对不对、不判断文案是否正确、不做 OCR、不判断有无错别字、
不替代人看。退出码：0 通过；1 有可疑页或尺寸/哈希不一致；2 环境或文件缺失。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timedelta, timezone

from PIL import Image

DEFAULT_DIR = "docs/evidence/national-finals-2026/03-materials/screenshots-current"
DEFAULT_OUTPUT = "docs/evidence/national-finals-2026/03-materials/screenshot-structure-2026-11-28.json"

# 判据写进输出 JSON，便于逐项复算；改判据要同步 README 说明。
NEAR_WHITE_MIN_CHANNEL = 250
SUSPICIOUS_MAX_DISTINCT_COLORS = 2
SUSPICIOUS_MIN_NEAR_WHITE_RATIO = 0.995
VIEWPORT_WIDTHS = (320, 390, 1440)
VIEWPORT_HEIGHTS = {320: 844, 390: 844, 1440: 1000}

SCHEMA = "screenshot-structure/1"


def sha256_of(path: str) -> str:
    """按 1 MiB 分块算整文件 SHA-256，避免一次性读入内存。"""
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def measure_pixels(path: str) -> dict:
    """解码 PNG 并统计颜色。返回宽度、高度、去重颜色数与占比指标。"""
    with Image.open(path) as image:
        image.load()
        width, height = image.size
        mode = image.mode
        rgb = image.convert("RGB")
    pixels = width * height
    # 上限取像素总数时 getcolors 一定返回列表（颜色数不可能超过像素数）。
    colors = rgb.getcolors(maxcolors=max(pixels, 1))
    exact = colors is not None
    if colors is None:
        counts: dict = {}
        for pixel in rgb.getdata():
            counts[pixel] = counts.get(pixel, 0) + 1
        colors = [(count, color) for color, count in counts.items()]
    near_white = sum(
        count
        for count, color in colors
        if color[0] >= NEAR_WHITE_MIN_CHANNEL
        and color[1] >= NEAR_WHITE_MIN_CHANNEL
        and color[2] >= NEAR_WHITE_MIN_CHANNEL
    )
    # 背景色取出现次数最多的颜色；同票时按色值升序取第一个，保证结果稳定。
    background_count, background_color = sorted(colors, key=lambda item: (-item[0], item[1]))[0]
    return {
        "imageWidth": width,
        "imageHeight": height,
        "imageMode": mode,
        "pixels": pixels,
        "distinctColors": len(colors),
        "distinctColorsExact": exact,
        "nearWhiteRatio": round(near_white / pixels, 6),
        "backgroundColor": list(background_color),
        "backgroundRatio": round(background_count / pixels, 6),
        "inkRatio": round(1 - background_count / pixels, 6),
    }


def classify(record: dict) -> str:
    """按清单 clip 字段区分口径：非空为元素截图，空为整页长图。"""
    clip = record.get("clip")
    if isinstance(clip, str) and clip.strip():
        return "element"
    return "fullPage"


def check_one(record: dict, directory: str) -> dict:
    """检查单条记录。所有失败都落在结果字段里，不抛异常，便于一次看全。"""
    file_name = record.get("file")
    record_width = record.get("width")
    kind = classify(record)
    result = {
        "file": file_name,
        "route": record.get("route"),
        "state": record.get("state"),
        "clip": record.get("clip"),
        "kind": kind,
        "recordWidth": record_width,
        "recordWidthIsViewport": record_width in VIEWPORT_WIDTHS,
        "recordHasHeight": "height" in record,
        "exists": False,
        "decoded": False,
        "imageWidth": None,
        "imageHeight": None,
        "widthMatchesRecord": False,
        "suspicious": False,
        "suspiciousReasons": [],
        "dimensionProblems": [],
        # 未比对成功前保持 None：文件缺失或解码失败时不能算作哈希不一致。
        "sha256Match": None,
        "sha256": None,
    }
    if not isinstance(file_name, str) or not file_name.strip():
        result["dimensionProblems"].append("清单记录缺少 file 字段")
        return result
    if not isinstance(record_width, int):
        result["dimensionProblems"].append("清单记录缺少整数 width 字段")
    path = os.path.join(directory, file_name)
    if not os.path.isfile(path):
        result["dimensionProblems"].append("文件不存在")
        return result
    result["exists"] = True
    try:
        stats = measure_pixels(path)
    except Exception as error:  # 解码失败要记录原因，不能当作通过
        result["dimensionProblems"].append(f"PNG 解码失败：{type(error).__name__}: {error}")
        return result
    result["decoded"] = True
    result.update(stats)
    expected_sha = record.get("sha256")
    if isinstance(expected_sha, str) and expected_sha:
        actual_sha = sha256_of(path)
        result["sha256"] = actual_sha
        result["sha256Match"] = actual_sha == expected_sha
        if not result["sha256Match"]:
            result["dimensionProblems"].append("文件 SHA-256 与清单记录不一致")
    else:
        result["sha256"] = sha256_of(path)
        result["sha256Match"] = None  # 清单没记哈希，不做判定

    width, height = stats["imageWidth"], stats["imageHeight"]
    if kind == "fullPage":
        if record_width in VIEWPORT_WIDTHS and width != record_width:
            result["dimensionProblems"].append(
                f"整页图宽 {width} 不等于清单视口宽 {record_width}"
            )
        if width not in VIEWPORT_WIDTHS:
            result["dimensionProblems"].append(
                f"整页图宽 {width} 不属于视口宽 320/390/1440"
            )
        expected_height = VIEWPORT_HEIGHTS.get(record_width)
        if expected_height is not None and height < expected_height:
            result["dimensionProblems"].append(
                f"整页图高 {height} 小于该档视口高 {expected_height}"
            )
        result["widthMatchesRecord"] = isinstance(record_width, int) and width == record_width
    else:
        if isinstance(record_width, int) and width > record_width:
            result["dimensionProblems"].append(
                f"元素图宽 {width} 大于清单视口宽 {record_width}"
            )
        result["widthMatchesRecord"] = isinstance(record_width, int) and width <= record_width

    flags = []
    if stats["distinctColorsExact"] and stats["distinctColors"] <= SUSPICIOUS_MAX_DISTINCT_COLORS:
        flags.append(
            f"去重颜色数 {stats['distinctColors']} <= {SUSPICIOUS_MAX_DISTINCT_COLORS}"
        )
    if stats["nearWhiteRatio"] >= SUSPICIOUS_MIN_NEAR_WHITE_RATIO:
        flags.append(
            f"接近纯白像素占比 {stats['nearWhiteRatio']} >= {SUSPICIOUS_MIN_NEAR_WHITE_RATIO}"
        )
    result["suspiciousReasons"] = flags
    result["suspicious"] = bool(flags)
    return result


def build_report(args) -> dict:
    directory = args.dir
    manifest_path = args.manifest or os.path.join(directory, "manifest.json")
    report = {
        "schema": SCHEMA,
        "generatedAt": datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds"),
        "script": "scripts/verify-screenshots.py",
        "python": sys.version.split()[0],
        "pillow": getattr(Image, "__version__", "unknown"),
        "screenshotsDir": directory.replace(os.sep, "/"),
        "manifestPath": manifest_path.replace(os.sep, "/"),
        "thresholds": {
            "nearWhiteMinChannel": NEAR_WHITE_MIN_CHANNEL,
            "suspiciousMaxDistinctColors": SUSPICIOUS_MAX_DISTINCT_COLORS,
            "suspiciousMinNearWhiteRatio": SUSPICIOUS_MIN_NEAR_WHITE_RATIO,
            "viewportWidths": list(VIEWPORT_WIDTHS),
            "viewportHeights": {str(key): value for key, value in VIEWPORT_HEIGHTS.items()},
            "inkRatioDefinition": "1 - 出现次数最多的颜色（背景色）占总像素的比例",
            "nearWhiteRatioDefinition": "r、g、b 三个通道均 >= 250 的像素占总像素的比例",
        },
        "scope": {
            "proves": [
                "36 张文件存在且 PNG 能完整解码",
                "像素宽高与清单记录的口径自洽（整页图宽等于视口宽，元素图宽不超过视口宽）",
                "没有可量化的空白页（去重颜色数 > 2 且接近纯白像素占比 < 0.995）",
            ],
            "doesNotProve": [
                "版式、对齐、间距是否正确",
                "文案、数字、状态名是否正确",
                "有无错别字、有无文字被截断或遮挡",
                "颜色对比度是否可读",
                "截图内容是否与其声称的状态相符",
            ],
        },
    }
    if not os.path.isdir(directory):
        report["environmentError"] = f"截图目录不存在：{directory}"
        return report
    if not os.path.isfile(manifest_path):
        report["environmentError"] = f"清单不存在：{manifest_path}"
        return report
    try:
        with open(manifest_path, "r", encoding="utf-8") as handle:
            manifest = json.load(handle)
    except Exception as error:
        report["environmentError"] = f"清单不是合法 JSON：{type(error).__name__}: {error}"
        return report
    records = manifest.get("records")
    if not isinstance(records, list) or not records:
        report["environmentError"] = "清单缺少非空 records 数组"
        return report

    report["manifest"] = {
        "version": manifest.get("version"),
        "recordCount": len(records),
        "failedScreens": manifest.get("failedScreens"),
        "pageErrors": len(manifest.get("pageErrors") or []),
        "realModelRequests": manifest.get("realModelRequests"),
        "hasHeightField": any("height" in record for record in records),
        "hasClipField": any("clip" in record for record in records),
    }

    screens = [check_one(record, directory) for record in records]
    report["screens"] = screens

    missing = [item["file"] for item in screens if not item["exists"]]
    undecodable = [
        item["file"] for item in screens if item["exists"] and not item["decoded"]
    ]
    suspicious = [item["file"] for item in screens if item["suspicious"]]
    dimension = [
        {"file": item["file"], "kind": item["kind"], "reasons": item["dimensionProblems"]}
        for item in screens
        if item["dimensionProblems"]
    ]
    sha_mismatch = [item["file"] for item in screens if item["sha256Match"] is False]

    decoded = [item for item in screens if item["decoded"]]
    ordered = sorted(decoded, key=lambda item: (item["inkRatio"], item["file"] or ""))
    low = [
        {
            "file": item["file"],
            "inkRatio": item["inkRatio"],
            "width": item["imageWidth"],
            "height": item["imageHeight"],
        }
        for item in ordered[: args.top]
    ]
    high = [
        {
            "file": item["file"],
            "inkRatio": item["inkRatio"],
            "width": item["imageWidth"],
            "height": item["imageHeight"],
        }
        for item in reversed(ordered[-args.top:])
    ]

    environment_broken = bool(missing) or bool(undecodable)
    failing = bool(suspicious) or bool(dimension) or bool(sha_mismatch)
    exit_code = 2 if environment_broken else (1 if failing else 0)

    report["summary"] = {
        "checked": len(screens),
        "decoded": len(decoded),
        "fullPageScreens": sum(1 for item in screens if item["kind"] == "fullPage"),
        "elementScreens": sum(1 for item in screens if item["kind"] == "element"),
        "suspicious": len(suspicious),
        "dimensionMismatch": len(dimension),
        "sha256Mismatch": len(sha_mismatch),
        "missing": len(missing),
        "undecodable": len(undecodable),
        "recordHeightFieldAvailable": report["manifest"]["hasHeightField"],
        "exitCode": exit_code,
    }
    report["suspiciousFiles"] = suspicious
    report["dimensionMismatches"] = dimension
    report["missingFiles"] = missing
    report["undecodableFiles"] = undecodable
    report["sha256Mismatches"] = sha_mismatch
    report["lowestInk"] = low
    report["highestInk"] = high
    return report


def print_summary(report: dict, output: str) -> None:
    if "environmentError" in report:
        print(f"环境错误：{report['environmentError']}")
        print(f"退出码 2（未写出 {output}）")
        return
    summary = report["summary"]
    manifest = report["manifest"]
    print(
        f"清单 {report['manifestPath']}：{manifest['recordCount']} 条记录，"
        f"failedScreens={manifest['failedScreens']}，pageErrors={manifest['pageErrors']}，"
        f"realModelRequests={manifest['realModelRequests']}"
    )
    if not manifest["hasHeightField"]:
        print("清单无 height 字段：宽度按 clip 口径比对，高度只做下限检查（整页图高 >= 视口高）")
    print(
        f"checked {summary['checked']} / suspicious {summary['suspicious']} / "
        f"dimensionMismatch {summary['dimensionMismatch']} / "
        f"sha256Mismatch {summary['sha256Mismatch']} / "
        f"missing {summary['missing']} / undecodable {summary['undecodable']}"
    )
    print(f"口径：整页 {summary['fullPageScreens']} 张，元素 {summary['elementScreens']} 张")
    if report["suspiciousFiles"]:
        print("可疑空白页：")
        for name in report["suspiciousFiles"]:
            print(f"  - {name}")
    if report["dimensionMismatches"]:
        print("尺寸或哈希不一致：")
        for item in report["dimensionMismatches"]:
            print(f"  - {item['file']}：{'；'.join(item['reasons'])}")
    print("inkRatio 最低（最接近空白，优先复核）：")
    for item in report["lowestInk"]:
        print(f"  - {item['file']}  {item['inkRatio']:.6f}  {item['width']}x{item['height']}")
    print("inkRatio 最高（最密，其次复核）：")
    for item in report["highestInk"]:
        print(f"  - {item['file']}  {item['inkRatio']:.6f}  {item['width']}x{item['height']}")
    print(f"输出：{output.replace(os.sep, '/')}")
    print(f"退出码 {summary['exitCode']}")


def main(argv) -> int:
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except AttributeError:
        pass
    parser = argparse.ArgumentParser(
        description="截图结构与像素统计检查；只证明图不是空白、尺寸与清单自洽，不替代人看。"
    )
    parser.add_argument("--dir", default=DEFAULT_DIR, help="截图目录，含 manifest.json")
    parser.add_argument("--manifest", default=None, help="清单路径，默认取 <dir>/manifest.json")
    parser.add_argument(
        "--output",
        default=None,
        help=f"输出 JSON 路径；默认 {DEFAULT_OUTPUT}，改用 --dir 时默认写 <dir>/screenshot-structure.json",
    )
    parser.add_argument("--top", type=int, default=5, help="inkRatio 排序队列条数，默认 5")
    args = parser.parse_args(argv)
    if args.top < 1:
        parser.error("--top 必须 >= 1")

    if args.output:
        output = args.output
    elif args.dir == DEFAULT_DIR:
        output = DEFAULT_OUTPUT
    else:
        # 换目录时默认写进该目录，避免临时用例覆盖正式证据文件。
        output = os.path.join(args.dir, "screenshot-structure.json")

    report = build_report(args)
    code = 2 if "environmentError" in report else report["summary"]["exitCode"]
    if "environmentError" not in report:
        parent = os.path.dirname(output)
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(output, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2, sort_keys=False)
            handle.write("\n")
    print_summary(report, output)
    return code


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
