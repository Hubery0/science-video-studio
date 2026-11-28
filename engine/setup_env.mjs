/**
 * 环境安装与自检。
 *
 * 一条命令搞定新机器上要准备的东西：
 *   node engine/cli.mjs setup            # 只检查，列出缺什么
 *   node engine/cli.mjs setup --install  # 尝试自动下载缺失项
 *
 * 目前能自动装的是 Blender（便携版，解压到 .tools/，项目会自动识别）。
 * 语音模型与 Python 依赖走各自已有的安装流程，这里只做检测与提示。
 */
import {existsSync, mkdirSync} from 'node:fs';
import {readdir, stat} from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(execFile);

const BLENDER_RELEASES = 'https://download.blender.org/release';

/** 当前平台对应的 Blender 包名（只支持能命令行解压的格式） */
export function blenderPackage(version, platform = process.platform) {
  if (platform === 'win32') return {file: `blender-${version}-windows-x64.zip`, kind: 'zip'};
  if (platform === 'linux') return {file: `blender-${version}-linux-x64.tar.xz`, kind: 'tar'};
  return null;
}

async function version(cmd, args = ['--version']) {
  try {
    const {stdout} = await run(cmd, args, {timeout: 20000});
    return stdout.split('\n')[0].trim();
  } catch {
    return null;
  }
}

/** 在 .tools 下找一个可用的 blender 可执行文件 */
async function findLocalBlender(root) {
  // 依次找：项目内 .tools → 上一级 .tools（很多人把工具装在仓库外层）
  const candidates = [
    path.join(root, '.tools'),
    path.join(root, '..', '.tools'),
  ];
  for (const tools of candidates) {
    if (!existsSync(tools)) continue;
    const entries = await readdir(tools, {withFileTypes: true});
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(tools, entry.name, process.platform === 'win32' ? 'blender.exe' : 'blender');
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

export async function detectEnvironment({root}) {
  const node = process.version;
  const local = await findLocalBlender(root);
  const fromPath = await version('blender');
  const blenderPath = local ?? (process.env.BLENDER_PATH ? path.resolve(process.env.BLENDER_PATH) : null);
  const blenderVersion = blenderPath ? await version(blenderPath) : fromPath;

  const modelsDir = path.join(root, '.models');
  const speechModels = existsSync(modelsDir) ? (await readdir(modelsDir)).filter(name => !name.startsWith('.')) : [];

  return {
    node: {version: node, ok: Number(node.replace('v', '').split('.')[0]) >= 20},
    blender: {
      ok: Boolean(blenderVersion),
      path: blenderPath ?? (fromPath ? 'blender (PATH)' : null),
      version: blenderVersion,
      note: blenderVersion ? null : '缺 Blender：3D 素材与 blender 类型镜头需要它；已有 motion3d/plates/*.mp4 可直接用',
    },
    speech: {
      ok: speechModels.length > 0,
      models: speechModels,
      note: speechModels.length ? null : '缺语音模型：produce 生成旁白前需要（doctor 会给出下载指引）',
    },
    python: {ok: Boolean(await version('python', ['--version'])) || Boolean(await version('python3', ['--version']))},
  };
}

/** 下载并解压 Blender 便携版到 .tools/ */
export async function installBlender({root, version: ver = '4.5.16', log = () => {}}) {
  const pkg = blenderPackage(ver);
  if (!pkg) throw new Error(`当前平台暂不支持自动安装（${process.platform}），请手动下载：${BLENDER_RELEASES}/Blender4.5/`);

  const tools = path.join(root, '.tools');
  mkdirSync(tools, {recursive: true});
  const url = `${BLENDER_RELEASES}/Blender4.5/${pkg.file}`;
  const archive = path.join(tools, pkg.file);

  log(`下载 ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载失败：HTTP ${response.status}（可手动下载 ${url}）`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const {writeFile} = await import('node:fs/promises');
  await writeFile(archive, bytes);
  log(`已下载 ${(bytes.length / 1048576).toFixed(1)} MB，开始解压`);

  if (pkg.kind === 'zip') {
    await run('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath "${archive}" -DestinationPath "${tools}" -Force`], {timeout: 600000});
  } else {
    await run('tar', ['-xf', archive, '-C', tools], {timeout: 600000});
  }

  const found = await findLocalBlender(root);
  if (!found) throw new Error('解压完成但没找到可执行文件，请检查 .tools 目录');
  const detected = await version(found);
  return {path: found, version: detected, archive};
}

/** 汇总一次完整的环境报告 + 下一步建议 */
export function environmentAdvice(report) {
  const steps = [];
  if (!report.blender.ok) steps.push('装 Blender：node engine/cli.mjs setup --install，或手动解压到 .tools/');
  if (!report.speech.ok) steps.push('装语音模型：node engine/cli.mjs doctor 会给出下载地址');
  if (!report.node.ok) steps.push('Node 版本需要 >= 20');
  if (!steps.length) steps.push('环境完整：直接 node engine/cli.mjs render examples/pirates.json --quality preview 试一条');
  return steps;
}
