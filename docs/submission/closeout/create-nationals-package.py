"""从已冻结材料生成图证国赛提交包；只在本机打包，不上传、不提交表单、不调用模型。

包内八个文件的命名沿用 docs/submission/national-finals-2026/upload-checklist.md 第 5 节
（命名是团队整理方式，官方未规定统一格式）。期望字节数与 SHA-256 一律从
docs/submission/materials.json 与 docs/evidence/national-finals-2026/03-materials/manifest.json
读取，脚本内不重复硬编任何哈希。

三种模式：
  --build       默认模式。要求 git status --porcelain 为空，产出可上传的完整包。
  --local-test  工作区不干净时也允许构建，但校验清单写 localTest 与 readyForCloudUpload: false。
  --check 目录  只校验已生成的包：文件名集合、CRC、逐项 SHA-256、源码提交是否仍为当前 HEAD。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CACHE_DIR = '.cache'
REGISTRY = 'docs/submission/materials.json'
MANIFEST = 'docs/evidence/national-finals-2026/03-materials/manifest.json'
INTRO = 'docs/submission/tuzheng-project-introduction.pdf'
MANUAL = 'docs/submission/tuzheng-project-manual.pdf'

KIND = 'tuzheng-national-submission-package'
GUIDE = '05_运行与提交说明.md'
FEEDBACK = '06_评审意见落实说明.md'
CHECK = '07_文件校验.json'
SOURCE = '04_图证完整源码.zip'
SIDECAR = 'ZIP-SHA256.txt'
DEFAULT_NAME = '图证_国赛作品材料_{date}.zip'
BT = chr(96)
TZ8 = timezone(timedelta(hours=8))
REPO = 'https://github.com/Iskuyal/tuzheng'

# 包内顺序即写入顺序：04 由 git archive 生成，05/06/07 由本脚本生成。
ORDER = (
    '01_图证作品介绍.pdf',
    '02_图证技术报告.pdf',
    '03_图证演示视频.mp4',
    SOURCE,
    GUIDE,
    FEEDBACK,
    CHECK,
    '08_图证作品说明书.pdf',
)
PAYLOAD = tuple(name for name in ORDER if name != CHECK)

# 源码包不得包含这些前缀；.git 由 git archive 语义天然排除，其余靠跟踪状态保证，这里再核一遍。
FORBIDDEN = ('.git/', 'node_modules/', 'dist/', 'dist-server/', '.cache/', 'coverage/', 'test-results/')


class BuildError(Exception):
    """打包或校验的可预期失败；由 main 打印中文原因并以退出码 1 结束。"""


class ChineseParser(argparse.ArgumentParser):
    """参数非法时打印中文用法并 exit 1（argparse 默认 exit 2）。"""

    def error(self, message):
        print(self.format_usage().rstrip(), file=sys.stderr)
        print('参数错误：' + message, file=sys.stderr)
        raise SystemExit(1)


def git(*arguments):
    """在仓库根目录执行只读 git 命令，按 UTF-8 解码并去掉首尾空白。"""
    try:
        result = subprocess.run(['git', '-c', 'core.quotepath=false', *arguments], cwd=ROOT,
                                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except FileNotFoundError:
        raise BuildError('未找到 git 命令；本脚本必须从 git 仓库内运行。')
    except subprocess.CalledProcessError as error:
        detail = (error.stderr.decode('utf-8', 'replace').strip()
                  or error.stdout.decode('utf-8', 'replace').strip())
        raise BuildError('git ' + ' '.join(arguments) + ' 执行失败：' + detail)
    return result.stdout.decode('utf-8', 'replace').strip()


def git_paths(*arguments):
    """读取以 NUL 分隔的 git 路径列表，避免中文路径被转义。"""
    try:
        result = subprocess.run(['git', '-c', 'core.quotepath=false', *arguments], cwd=ROOT,
                                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except FileNotFoundError:
        raise BuildError('未找到 git 命令；本脚本必须从 git 仓库内运行。')
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode('utf-8', 'replace').strip()
        raise BuildError('git ' + ' '.join(arguments) + ' 执行失败：' + detail)
    return [item for item in result.stdout.decode('utf-8', 'replace').split('\0') if item]


def read_json(relative):
    path = ROOT / relative
    try:
        with path.open('r', encoding='utf-8') as stream:
            return json.load(stream)
    except FileNotFoundError:
        raise BuildError('缺少必需文件：' + relative)
    except json.JSONDecodeError as error:
        raise BuildError('JSON 解析失败：' + relative + '（' + str(error) + '）')


def sha256_file(path):
    checksum = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            checksum.update(block)
    return checksum.hexdigest()


def sha256_stream(stream):
    checksum = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b''):
        checksum.update(block)
    return checksum.hexdigest()


def as_entry(item, where):
    """校验清单条目形状：仓库相对路径 + 正整数字节数 + 64 位小写 SHA-256。"""
    path = str(item.get('path') or '').replace('\\', '/')
    size = item.get('bytes')
    digest = str(item.get('sha256') or '')
    if not path or path.startswith('/') or '..' in path.split('/'):
        raise BuildError(where + ' 的路径不是仓库相对路径：' + repr(path))
    if not isinstance(size, int) or isinstance(size, bool) or size <= 0:
        raise BuildError(where + ' 缺少有效字节数：' + path)
    if len(digest) != 64 or any(char not in '0123456789abcdef' for char in digest):
        raise BuildError(where + ' 缺少有效 SHA-256：' + path)
    return {'path': path, 'bytes': size, 'sha256': digest}


def expectations():
    """从注册表与冻结清单读出 01/02/03/08 的真实路径、字节数与 SHA-256。"""
    registry = read_json(REGISTRY)
    frozen = {}
    for item in read_json(MANIFEST).get('files', []):
        entry = as_entry(item, MANIFEST)
        frozen[entry['path']] = entry

    def from_manifest(relative, label):
        if relative not in frozen:
            raise BuildError(MANIFEST + ' 未收录 ' + relative + '，无法核对 ' + label + ' 的字节与哈希。')
        entry = dict(frozen[relative])
        entry['source'] = MANIFEST + '#files'
        return entry

    technical_path = str((registry.get('technicalReport') or {}).get('path') or '').replace('\\', '/')
    if technical_path not in frozen:
        raise BuildError(REGISTRY + ' 的技术报告不在 ' + MANIFEST + ' 中，无法核对字节与哈希。')
    technical = dict(frozen[technical_path])
    technical['source'] = REGISTRY + '#technicalReport + ' + MANIFEST + '#files'

    video = registry.get('formalVideo') or {}
    video_path = str(video.get('path') or '').replace('\\', '/')
    verification_rel = str(video.get('verification') or '').replace('\\', '/')
    if not verification_rel:
        raise BuildError(REGISTRY + ' 的 formalVideo 缺少 verification 记录。')
    verification = read_json(verification_rel)
    if str(verification.get('path') or '').replace('\\', '/') != video_path:
        raise BuildError(verification_rel + ' 记录的视频路径与 ' + REGISTRY + ' 不一致。')
    video_entry = as_entry({'path': video_path, 'bytes': verification.get('bytes'),
                            'sha256': verification.get('sha256')}, verification_rel)
    video_entry['source'] = REGISTRY + '#formalVideo + ' + verification_rel

    return [
        dict(name='01_图证作品介绍.pdf', **from_manifest(INTRO, '01_图证作品介绍.pdf')),
        dict(name='02_图证技术报告.pdf', **technical),
        dict(name='03_图证演示视频.mp4', **video_entry),
        dict(name='08_图证作品说明书.pdf', **from_manifest(MANUAL, '08_图证作品说明书.pdf')),
    ]


def write_guide(date_text, package_name, source_sha, rows, local_test):
    """生成 05：运行方式、包内文件与边界；不写任何截止日期。"""
    table = ['| 包内文件 | 字节数 | SHA-256 |', '| --- | --- | --- |']
    for row in rows:
        table.append('| ' + BT + row['path'] + BT + ' | ' + str(row['bytes']) + ' | ' + BT + row['sha256'] + BT + ' |')
    lines = [
        '# 图证国赛提交包 · 运行与提交说明',
        '',
        '本文件由 ' + BT + 'docs/submission/closeout/create-nationals-package.py' + BT + ' 在打包时生成，',
        '内容与本次提交、包内文件字节一起落档；它不新增任何评测结论或评分。',
        '',
        '## 一、本包对应的源码',
        '',
        '- 提交：' + BT + source_sha + BT,
        '- 完整历史：' + REPO,
        '- 本提交页面：' + REPO + '/commit/' + source_sha,
        '- ' + BT + SOURCE + BT + ' 由 ' + BT + 'git archive --format=zip HEAD' + BT + ' 生成，内容就是该提交的源码树；',
        '  不含 ' + BT + '.git' + BT + '、依赖目录、构建产物与缓存，也不含未提交的改动。',
        '',
        '## 二、包内文件',
        '',
    ]
    lines.extend(table)
    lines.extend([
        '',
        '上表是复制进包的四个材料与源码包的实测结果。' + BT + GUIDE + BT + '、' + BT + FEEDBACK + BT + ' 由脚本生成，',
        '与 ' + BT + CHECK + BT + ' 一起的字节数与 SHA-256 都记在 ' + BT + CHECK + BT + ' 的 files 数组里。',
        '',
        '包名：' + BT + package_name + BT + '；构建日期：' + date_text + '（Asia/Shanghai）。',
        '',
        '## 三、评审如何运行',
        '',
        '1. 解压 ' + BT + SOURCE + BT + '，需要 Node.js 24 或更高版本与 npm。',
        '2. 在解压目录执行 ' + BT + 'npm ci' + BT + '，再执行 ' + BT + 'npm run dev' + BT + '。',
        '3. 打开 ' + BT + 'http://127.0.0.1:5173' + BT + '；API 默认监听 ' + BT + '127.0.0.1:3001' + BT + '，端口被占用时明确报错，不会悄悄换端口。',
        '4. 不配置模型密钥也能启动；预置样例的图内观察不调用模型，只有主动读取新图片、运行来源核验或测试连接才请求上游。',
        '5. 跑测试前注意：导出包没有 ' + BT + '.git' + BT + '，直接 ' + BT + 'npm test' + BT + ' 会有 7 项因读取仓库状态而失败',
        '   （' + BT + 'fatal: not a git repository' + BT + '）。先在该目录执行',
        '   ' + BT + 'git init && git add -A && git commit -m "评审快照"' + BT + '，测试即可全部通过，代码不需要改动。',
        '',
        '## 四、边界',
        '',
    ])
    if local_test:
        lines.append('- 本包为本地自测产物：构建时工作区不干净，源码包等于 HEAD 的源码树、不含未提交改动，不作为上传件。')
    lines.extend([
        '- 本包只证明包内文件与上表字节、SHA-256 一致，以及源码包对应上面那个提交。',
        '- 不证明作品已提交到赛事系统，不证明评委已验收或给出评分。',
        '- 官方截止日期未经负责人核对，本文件与 ' + BT + CHECK + BT + ' 都不写具体截止时间；以赛事官方最新通知为准。',
        '- 打包过程不联网、不调用模型，模型请求次数为 0。',
        '',
    ])
    return '\n'.join(lines)


def write_feedback(source_sha, in_tree, local_test):
    """生成 06：只复述仓库内既有记录与本包文件，不新增评分或验收结论。"""
    references = [
        ('材料冻结清单（九项交付文件的字节与哈希）', 'docs/evidence/national-finals-2026/03-materials/manifest.json'),
        ('国赛上传清单（命名、门禁、人工待办）', 'docs/submission/national-finals-2026/upload-checklist.md'),
        ('当前主题截图清单', 'docs/evidence/national-finals-2026/03-materials/screenshots-current/manifest.json'),
        ('干净环境复验记录', 'docs/evidence/national-finals-2026/06-cleanroom-submit/cleanroom-2026-11-28.json'),
    ]
    rows = ['| 复查入口 | 仓库内路径 | 是否在源码包内 |', '| --- | --- | --- |']
    for label, path in references:
        state = '在源码包内' if path in in_tree else '仅仓库工作区（该提交未收录）'
        rows.append('| ' + label + ' | ' + BT + path + BT + ' | ' + state + ' |')
    lines = [
        '# 图证国赛提交包 · 评审意见落实说明',
        '',
        '本文件由 ' + BT + 'docs/submission/closeout/create-nationals-package.py' + BT + ' 在打包时生成，',
        '只复述仓库内已有记录与本次包内文件，不新增评分、评测或人工验收结论。',
        '对应提交：' + BT + source_sha + BT + '。',
        '',
        '## 一、已落实且可核对的方向',
        '',
        '| 评审关注点 | 落实位置 | 本包内可见 |',
        '| --- | --- | --- |',
        '| 核验结果要能交给别人复核 | 来源核验结果区「分享这次核验」：文字档摘要与 1080 宽竖版长图，带 fnv1a64 指纹（指纹用于比对正文，不证明内容正确或发布者身份） | 源码包、' + BT + '08_图证作品说明书.pdf' + BT + ' |',
        '| 说明文档不足 | 10 页作品说明书，补系统架构、图内核对、来源核验、结果分享、安全配置与使用方式 | ' + BT + '08_图证作品说明书.pdf' + BT + ' |',
        '| 界面与截图需要和当前主题一致 | 按四路由与八状态生成当前主题截图，记录 ' + BT + 'failedScreens: 0' + BT + '、' + BT + 'pageErrors: []' + BT + ' | 源码包、截图清单 |',
        '| 技术报告篇幅与可读性 | 赛事报告 18 页、开发技术报告 25 页，均在 30 页上限内 | ' + BT + '02_图证技术报告.pdf' + BT + '、源码包 |',
        '| 讲解与时长 | 正式视频 398.233333 秒、1920×1080、30fps、1 条 AAC 音轨，完整解码通过 | ' + BT + '03_图证演示视频.mp4' + BT + ' |',
        '',
        '## 二、未落实或未覆盖（如实保留）',
        '',
        '- 普通话讲解听审与混音评审：工具侧未执行，现有记录只有用户口头确认，两者不能互相替代。',
        '- 当前主题截图未逐张目视确认。',
        '- 依赖审计报告的 11 项 vulnerabilities 本轮未处理。',
        '- 真实提交回执、参赛 UID、联系人手机号、网盘链接与提取码：属提交人本人的操作，仓库与本包都不记录。',
        '- 本包不含新的模型调用或评分复算，模型请求次数为 0。',
        '',
        '## 三、可复查入口',
        '',
    ]
    lines.extend(rows)
    lines.extend(['', '## 四、边界', ''])
    if local_test:
        lines.append('- 本包为本地自测产物（构建时工作区不干净），不作为上传件。')
    lines.extend([
        '- 本文件只描述包内文件与仓库内已有记录，不代表评委已经验收，也不代表作品已经提交。',
        '- 官方截止日期未经负责人核对，本文件不写具体截止时间；以赛事官方最新通知为准。',
        '',
    ])
    return '\n'.join(lines)


def prepare_output(directory):
    """创建 .cache 下的输出目录；已存在时失败，避免两轮产物混在一起。"""
    cache_root = (ROOT / CACHE_DIR).resolve()
    target = directory.resolve()
    if cache_root not in target.parents:
        raise BuildError('输出目录必须位于仓库的 ' + CACHE_DIR + '/ 下：' + str(target))
    if target.exists():
        raise BuildError('输出目录已存在：' + target.relative_to(ROOT).as_posix()
                         + '；请先删除该目录，或加 --label 区分同一天的多轮构建。')
    target.mkdir(parents=True)
    return target


def copy_and_verify(source, destination, expected, name):
    """复制单个材料并逐项比对字节数与 SHA-256；不一致立刻失败，不留半成品。"""
    if not source.is_file():
        raise BuildError('材料不存在：' + str(source))
    shutil.copyfile(source, destination)
    size = destination.stat().st_size
    digest = sha256_file(destination)
    if size != expected['bytes'] or digest != expected['sha256']:
        raise BuildError('复制后文件校验失败：' + name + '（期望 ' + str(expected['bytes']) + ' 字节 / '
                         + expected['sha256'] + '，实际 ' + str(size) + ' 字节 / ' + digest + '）')
    print('  通过 ' + name + '：' + str(size) + ' 字节 ' + digest)


def create_source_archive(destination):
    """用 git archive 生成源码包，并核对包内不含 .git、依赖目录、构建产物与缓存。"""
    try:
        subprocess.run(['git', 'archive', '--format=zip', 'HEAD', '-o', str(destination)], cwd=ROOT,
                       check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as error:
        raise BuildError('git archive 生成源码包失败：' + error.stderr.decode('utf-8', 'replace').strip())
    with zipfile.ZipFile(destination) as bundle:
        names = bundle.namelist()
        broken = bundle.testzip()
    if broken is not None:
        raise BuildError('源码包 CRC 校验失败：' + str(broken))
    if not names:
        raise BuildError('源码包为空，git archive 未导出任何文件。')
    for name in names:
        if name.startswith('/') or '..' in name.split('/'):
            raise BuildError('源码包出现越界路径：' + name)
        if name.startswith(FORBIDDEN):
            raise BuildError('源码包含有不该提交的路径：' + name)
    return {'entries': len(names), 'bytes': destination.stat().st_size, 'sha256': sha256_file(destination)}


def write_check(staging, catalogue, mode, source_sha, clean, archive_entries, package_name):
    """写出 07：不含自身哈希（无法自指），改由文件名集合与 CRC 兜底。"""
    local_test = mode == 'local-test'
    manifest = {
        'kind': KIND,
        'packageName': package_name,
        'builtAt': datetime.now(TZ8).replace(microsecond=0).isoformat(),
        'sourceSha': source_sha,
        'sourceCommitUrl': REPO + '/commit/' + source_sha,
        'gitHistoryUrl': REPO,
        'sourceArchiveCommand': 'git archive --format=zip HEAD',
        'sourceArchiveEntries': archive_entries,
        'registry': REGISTRY,
        'materialManifest': MANIFEST,
        'mode': mode,
        'localTest': local_test,
        'readyForCloudUpload': not local_test,
        'worktreeClean': clean,
        'formSubmitted': False,
        'officialDeadline': None,
        'officialDeadlineNote': '官方截止日期未经负责人核对，本清单不写具体时间；以赛事官方最新通知为准。',
        'modelRequests': 0,
        'files': catalogue,
        'selfHashExcluded': True,
        'selfHashReason': '本文件无法记录自身哈希；校验时用包内文件名集合与 CRC 兜底。',
    }
    if local_test:
        manifest['localTestNote'] = '工作区不干净：源码包等于 HEAD 的源码树、不含未提交改动，本包不作为上传件。'
    payload = json.dumps(manifest, ensure_ascii=False, indent=2) + '\n'
    # 直接写字节：避免 Windows 文本模式把换行改成 CRLF，导致文件字节与记录的哈希不符。
    (staging / CHECK).write_bytes(payload.encode('utf-8'))
    return manifest


def verify_archive(path, manifest):
    """对外层 ZIP 做文件名集合、CRC 与逐项 SHA-256 复核（构建结束前的自检）。"""
    with zipfile.ZipFile(path) as bundle:
        names = bundle.namelist()
        if len(names) != len(ORDER) or set(names) != set(ORDER):
            raise BuildError('ZIP 内文件名集合不符：实际 ' + repr(sorted(names)))
        broken = bundle.testzip()
        if broken is not None:
            raise BuildError('ZIP CRC 校验失败：' + str(broken))
        for entry in manifest['files']:
            with bundle.open(entry['path']) as stream:
                if sha256_stream(stream) != entry['sha256']:
                    raise BuildError('ZIP 内部文件 SHA-256 不符：' + entry['path'])
        inside = json.loads(bundle.read(CHECK).decode('utf-8'))
    if inside.get('sourceSha') != manifest['sourceSha']:
        raise BuildError('ZIP 内的校验清单源码提交与实际不一致。')
    if {item['path'] for item in inside.get('files', [])} != set(PAYLOAD):
        raise BuildError('ZIP 内的校验清单条目与实际内容不一致。')


def build(arguments):
    """按 --build 或 --local-test 生成包；任何一步失败都清掉本轮目录。"""
    mode = 'local-test' if arguments.local_test else 'build'
    date_text = arguments.date or datetime.now(TZ8).date().isoformat()
    try:
        datetime.strptime(date_text, '%Y-%m-%d')
    except ValueError:
        raise BuildError('--date 必须是 YYYY-MM-DD：' + date_text)

    status = git('status', '--porcelain')
    dirty = [line for line in status.splitlines() if line.strip()]
    clean = not dirty
    if dirty and mode == 'build':
        raise BuildError('工作区不干净，默认模式拒绝构建；请先提交，或改用 --local-test 只做本地自测。\n'
                         + '\n'.join(dirty[:10]))

    source_sha = git('rev-parse', 'HEAD')
    if len(source_sha) != 40:
        raise BuildError('无法取得完整的 40 位提交：' + source_sha)

    plan = expectations()
    shadow = Path(arguments.material_root).resolve() if arguments.material_root else None
    untracked = sorted({item['path'] for item in plan} - set(git_paths('ls-files', '-z')))

    label = arguments.label or ''
    if label and not all(char.isalnum() or char in '-_' for char in label):
        raise BuildError('--label 只允许字母、数字、连字符与下划线：' + label)
    package_name = arguments.name or DEFAULT_NAME.format(date=date_text.replace('-', ''))
    if not package_name.endswith('.zip') or '/' in package_name or '\\' in package_name:
        raise BuildError('--name 必须是纯文件名且以 .zip 结尾：' + package_name)

    folder = 'nationals-package-' + date_text + ('-' + label if label else '')
    output = prepare_output(Path(CACHE_DIR) / folder / source_sha)
    staging = output / 'files'
    print('模式：' + mode + '；提交：' + source_sha + '；工作区：'
          + ('干净' if clean else '不干净（' + str(len(dirty)) + ' 项）'))
    if mode == 'local-test':
        print('提醒：本地自测包，校验清单写 localTest=true、readyForCloudUpload=false，不可作为上传件。')
    if untracked and mode == 'build':
        raise BuildError('以下材料未被 git 跟踪，无法保证源码包与包内文件同源：' + '、'.join(untracked))
    if untracked:
        print('提醒：以下材料未被 git 跟踪，仅本地自测可用：' + '、'.join(untracked))
    if shadow is not None:
        print('提醒：材料优先取自 --material-root=' + str(shadow) + '（仅用于验证校验会失败）。')

    try:
        staging.mkdir()
        catalogue = []
        for item in plan:
            name = item['name']
            relative = item['path']
            base = shadow if (shadow is not None and (shadow / relative).is_file()) else ROOT
            copy_and_verify(base / relative, staging / name, item, name)
            catalogue.append({'path': name, 'bytes': item['bytes'], 'sha256': item['sha256'],
                              'sourcePath': relative, 'source': item['source']})

        archive = create_source_archive(staging / SOURCE)
        print('  通过 ' + SOURCE + '：' + str(archive['bytes']) + ' 字节 ' + archive['sha256']
              + '（' + str(archive['entries']) + ' 个条目）')
        records = {item['path']: item for item in catalogue}
        records[SOURCE] = {'path': SOURCE, 'bytes': archive['bytes'], 'sha256': archive['sha256'],
                           'sourcePath': 'git archive --format=zip HEAD', 'source': 'git archive HEAD'}

        generated = (
            (GUIDE, write_guide(date_text, package_name, source_sha,
                                [records[name] for name in ('01_图证作品介绍.pdf', '02_图证技术报告.pdf',
                                                            '03_图证演示视频.mp4', SOURCE, '08_图证作品说明书.pdf')],
                                mode == 'local-test'),
             '由本脚本生成（引用 ' + REGISTRY + ' 与 ' + MANIFEST + '，不依赖按日期命名的省赛文档）'),
            (FEEDBACK, write_feedback(source_sha, set(git_paths('ls-tree', '-r', '--name-only', '-z', 'HEAD')),
                                      mode == 'local-test'),
             '由本脚本生成（只引用仓库内既有记录）'),
        )
        for name, text, source_desc in generated:
            raw = text.encode('utf-8')
            # 同上，按字节写入，保证记录的哈希就是包内文件字节的哈希。
            (staging / name).write_bytes(raw)
            records[name] = {'path': name, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                             'sourcePath': source_desc, 'source': 'generated:create-nationals-package.py'}
        print('  生成 ' + GUIDE + ' 与 ' + FEEDBACK)

        final = [records[name] for name in PAYLOAD]
        manifest = write_check(staging, final, mode, source_sha, clean, archive['entries'], package_name)
        print('  生成 ' + CHECK + '：' + str(len(final)) + ' 项待校验记录')

        archive_out = output / package_name
        with zipfile.ZipFile(archive_out, 'x', compression=zipfile.ZIP_STORED, allowZip64=True) as bundle:
            for name in ORDER:
                bundle.write(staging / name, name)
        verify_archive(archive_out, manifest)

        archive_sha = sha256_file(archive_out)
        archive_bytes = archive_out.stat().st_size
        (output / SIDECAR).write_bytes((archive_sha + '  ' + package_name + '\n').encode('utf-8'))
        shutil.rmtree(staging)
        print(json.dumps({'mode': mode, 'package': archive_out.relative_to(ROOT).as_posix(),
                          'bytes': archive_bytes, 'sha256': archive_sha, 'files': len(ORDER),
                          'sourceSha': source_sha, 'localTest': mode == 'local-test',
                          'readyForCloudUpload': mode != 'local-test',
                          'builtAt': manifest['builtAt']}, ensure_ascii=False, indent=2))
        return 0
    except BuildError:
        # 打包阶段的可预期失败：清掉本轮目录，避免留下半成品包。
        shutil.rmtree(output, ignore_errors=True)
        try:
            output.parent.rmdir()
        except OSError:
            pass
        print('已清理未完成的本轮产物。', file=sys.stderr)
        raise


def check(directory_text):
    """只校验已生成的包：文件名集合、CRC、逐项 SHA-256、源码提交是否仍为当前 HEAD。"""
    directory = Path(directory_text).resolve()
    if not directory.is_dir():
        raise BuildError('校验目录不存在：' + directory_text)
    print('校验目录：' + str(directory))
    problems = []
    zips = sorted(directory.glob('*.zip'))
    if len(zips) != 1:
        raise BuildError('目录内应当只有一个 ZIP，实际 ' + str(len(zips)) + ' 个。')
    archive_path = zips[0]
    head = git('rev-parse', 'HEAD')

    with zipfile.ZipFile(archive_path) as bundle:
        names = bundle.namelist()
        expected = set(ORDER)
        actual = set(names)
        if actual == expected and len(names) == len(ORDER):
            print('[通过] 文件名集合：' + str(len(names)) + ' 项与预期一致')
        else:
            problems.append('文件名集合不符')
            print('[失败] 文件名集合：缺 ' + repr(sorted(expected - actual)) + '，多 ' + repr(sorted(actual - expected)))
        broken = bundle.testzip()
        if broken is None:
            print('[通过] CRC：全部条目通过')
        else:
            problems.append('CRC 校验失败')
            print('[失败] CRC：' + str(broken))
        if CHECK not in names:
            raise BuildError('ZIP 内缺少 ' + CHECK + '，无法继续逐项比对。')
        manifest = json.loads(bundle.read(CHECK).decode('utf-8'))
        claimed = {item['path']: item for item in manifest.get('files', [])}
        if set(claimed) == expected - {CHECK}:
            print('[通过] 校验清单条目：' + str(len(claimed)) + ' 项与包内实际文件对应')
        else:
            problems.append('校验清单条目不符')
            print('[失败] 校验清单条目：' + repr(sorted(claimed)))
        for name in PAYLOAD:
            if name not in claimed:
                problems.append(name + ' 未在清单中')
                print('[失败] ' + name + '：清单中不存在')
                continue
            entry = claimed[name]
            with bundle.open(name) as stream:
                digest = sha256_stream(stream)
            size = bundle.getinfo(name).file_size
            if digest == entry['sha256'] and size == entry['bytes']:
                print('[通过] ' + name + '：' + str(entry['bytes']) + ' 字节 ' + digest)
            else:
                problems.append(name + ' 字节或 SHA-256 不符')
                print('[失败] ' + name + '：清单 ' + str(entry['bytes']) + ' 字节 ' + entry['sha256']
                      + '，实际 ' + str(size) + ' 字节 ' + digest)

    sidecar = directory / SIDECAR
    if sidecar.is_file():
        recorded = sidecar.read_text(encoding='utf-8').split()[0]
        actual_sha = sha256_file(archive_path)
        if recorded == actual_sha:
            print('[通过] 旁注 ' + SIDECAR + '：' + actual_sha)
        else:
            problems.append('旁注 ZIP SHA-256 不符')
            print('[失败] 旁注 ' + SIDECAR + '：记录 ' + recorded + '，实际 ' + actual_sha)
    else:
        print('[提示] 未找到 ' + SIDECAR + '，跳过 ZIP 自身哈希旁注比对')

    if manifest.get('sourceSha') == head:
        print('[通过] 源码提交：与当前 HEAD 一致（' + head + '）')
    else:
        problems.append('源码提交与当前 HEAD 不一致')
        print('[失败] 源码提交：包对应 ' + str(manifest.get('sourceSha')) + '，当前 HEAD 为 ' + head)

    for field, ok, shown in (('kind', manifest.get('kind') == KIND, KIND),
                             ('formSubmitted', manifest.get('formSubmitted') is False, 'false'),
                             ('officialDeadline', 'officialDeadline' in manifest and manifest['officialDeadline'] is None, 'null'),
                             ('modelRequests', manifest.get('modelRequests') == 0, '0')):
        if ok:
            print('[通过] ' + field + '：' + shown)
        else:
            problems.append(field + ' 不符')
            print('[失败] ' + field + '：期望 ' + shown)

    if problems:
        print('校验不通过：' + str(len(problems)) + ' 项问题 -> ' + '；'.join(problems), file=sys.stderr)
        return 1
    print('校验通过：' + archive_path.name + '（' + str(len(ORDER))
          + ' 个文件、CRC 与逐项 SHA-256 一致、源码提交与当前 HEAD 一致）')
    return 0


def main(argv=None):
    parser = ChineseParser(
        prog='create-nationals-package.py',
        description='生成或校验图证国赛提交包；只在本机打包，不上传、不提交表单、不调用模型。',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='示例：\n'
               '  python -X utf8 docs/submission/closeout/create-nationals-package.py\n'
               '  python -X utf8 docs/submission/closeout/create-nationals-package.py --local-test\n'
               '  python -X utf8 docs/submission/closeout/create-nationals-package.py --check '
               + CACHE_DIR + '/nationals-package-YYYY-MM-DD/<提交>\n')
    parser.add_argument('--build', action='store_true', help='默认模式：工作区必须干净，产出可上传的完整包')
    parser.add_argument('--local-test', dest='local_test', action='store_true',
                        help='本地自测：工作区不干净也允许构建，但清单标记为不可上传')
    parser.add_argument('--check', metavar='目录', help='只校验已生成的包目录')
    parser.add_argument('--name', help='ZIP 文件名，默认 图证_国赛作品材料_YYYYMMDD.zip')
    parser.add_argument('--date', help='日期（YYYY-MM-DD），用于目录与默认 ZIP 名，默认今天')
    parser.add_argument('--label', help='输出目录后缀，便于同一天多轮构建')
    parser.add_argument('--material-root', dest='material_root',
                        help='材料查找根目录，仅与 --local-test 同用，用于验证校验会失败')
    arguments = parser.parse_args(argv)

    chosen = [flag for flag, value in (('--build', arguments.build), ('--local-test', arguments.local_test),
                                       ('--check', bool(arguments.check))) if value]
    if len(chosen) > 1:
        parser.error('、'.join(chosen) + ' 只能选一个')
    if arguments.check:
        if arguments.material_root or arguments.name or arguments.date or arguments.label:
            parser.error('--check 只接受目录参数，不能与 --name/--date/--label/--material-root 同用')
    elif arguments.material_root and not arguments.local_test:
        parser.error('--material-root 必须与 --local-test 同用')

    try:
        if arguments.check:
            return check(arguments.check)
        return build(arguments)
    except BuildError as error:
        print('错误：' + str(error), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
