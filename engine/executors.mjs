/**
 * AI 镜头生成执行器。
 *
 * 分镜只描述"要什么镜头"，执行器负责"把镜头跑出来"。两者分开，换供应商不用改分镜。
 *
 * 已实现两种通用执行器，都不需要在本仓库里存任何密钥：
 *  - command：把每个镜头交给一条本地命令（任意 CLI：ComfyUI 脚本、ffmpeg 管线、自研模型服务）
 *  - http：POST 一个 JSON 任务到 HTTP 端点，支持同步返回与 taskId 轮询
 *
 * 不内置任何厂商 SDK：项目里出现的 vendor 名称只作为配置值，不代表已集成或已授权。
 */
import path from 'node:path';
import {writeFile, mkdir, readFile, copyFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {z} from 'zod';
import {exists} from './io.mjs';

const relativeOrAbsolute = z.string().min(1);

export const commandExecutorSchema = z.object({
  type: z.literal('command'),
  command: z.string().min(1),
  /** 支持 {prompt} {negativePrompt} {seed} {duration} {aspect} {out} {id} 占位符。 */
  args: z.array(z.string()).default([]),
  cwd: z.string().optional(),
  timeoutMs: z.number().int().min(1000).max(3600000).default(600000),
}).strict();

export const httpExecutorSchema = z.object({
  type: z.literal('http'),
  endpoint: z.string().url(),
  headers: z.record(z.string(), z.string()).default({}),
  /** 从环境变量读密钥并作为 Authorization: Bearer 发送；密钥不写进配置文件。 */
  apiKeyEnv: z.string().min(1).optional(),
  method: z.enum(['POST', 'PUT']).default('POST'),
  /** 响应里输出路径/URL 的字段名，支持 a.b 形式。 */
  outputPath: z.string().min(1).default('output'),
  taskIdPath: z.string().min(1).default('taskId'),
  pollUrl: z.string().min(1).optional(),
  pollIntervalMs: z.number().int().min(200).max(60000).default(3000),
  timeoutMs: z.number().int().min(1000).max(3600000).default(600000),
}).strict();

export const executorSchema = z.discriminatedUnion('type', [commandExecutorSchema, httpExecutorSchema]);

export const EXECUTOR_TYPES = Object.freeze(['command', 'http']);

const PLACEHOLDERS = ['{prompt}', '{negativePrompt}', '{seed}', '{duration}', '{aspect}', '{out}', '{id}', '{index}'];

function fill(template, shot, out) {
  return template
    .replaceAll('{prompt}', shot.prompt)
    .replaceAll('{negativePrompt}', shot.negativePrompt)
    .replaceAll('{seed}', String(shot.seed))
    .replaceAll('{duration}', String(shot.durationSeconds))
    .replaceAll('{aspect}', shot.aspect)
    .replaceAll('{out}', out)
    .replaceAll('{id}', shot.id)
    .replaceAll('{index}', String(shot.index));
}

function pick(object, dotted) {
  return dotted.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);
}

/** 起一个子进程并收集尾部输出；超时会杀掉进程并报错，不静默算成功。 */
function spawnWithTimeout(command, args, {cwd, timeoutMs}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, shell: false, windowsHide: true});
    let output = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`执行器超时 ${timeoutMs}ms: ${command}`));
    }, timeoutMs);
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', chunk => {output = (output + chunk.toString()).slice(-4000);});
    child.on('error', error => {clearTimeout(timer); reject(error);});
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(output.trim());
      else reject(new Error(`执行器退出码 ${code}: ${output.slice(-1500)}`));
    });
  });
}

async function writeOutput(target, source) {
  await mkdir(path.dirname(target), {recursive: true});
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error(`下载生成结果失败 HTTP ${response.status}: ${source}`);
    await writeFile(target, Buffer.from(await response.arrayBuffer()));
    return 'download';
  }
  const local = path.resolve(source);
  if (!await exists(local)) throw new Error(`执行器返回的输出不存在: ${local}`);
  if (local !== path.resolve(target)) await copyFile(local, target);
  return 'copy';
}

async function runCommandShot(config, shot, destination) {
  const args = config.args.map(arg => fill(arg, shot, destination));
  await spawnWithTimeout(config.command, args, {cwd: config.cwd, timeoutMs: config.timeoutMs});
  if (!await exists(destination)) throw new Error(`执行器没有写出目标文件: ${destination}；请检查 {out} 占位符是否被使用`);
  return {status: 'completed', via: 'command', output: destination};
}

async function runHttpShot(config, shot, destination) {
  const headers = {...config.headers, 'content-type': 'application/json'};
  if (config.apiKeyEnv) {
    const key = process.env[config.apiKeyEnv];
    if (!key) throw new Error(`缺少环境变量 ${config.apiKeyEnv}；密钥只从环境读取，不写进配置文件`);
    headers.authorization = `Bearer ${key}`;
  }
  const body = JSON.stringify({
    prompt: shot.prompt,
    negativePrompt: shot.negativePrompt,
    seed: shot.seed,
    durationSeconds: shot.durationSeconds,
    aspect: shot.aspect,
    shotId: shot.id,
  });
  const started = Date.now();
  const deadline = started + config.timeoutMs;
  const send = async url => {
    const response = await fetch(url, {method: config.method, headers, body});
    if (!response.ok) throw new Error(`生成请求失败 HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    return response.json();
  };
  let payload = await send(config.endpoint);
  // 轮询响应通常不再重复 taskId，所以要沿用首次拿到的那个。
  let taskId = pick(payload, config.taskIdPath);
  while (true) {
    const output = pick(payload, config.outputPath);
    if (output) {
      const via = await writeOutput(destination, output);
      return {status: 'completed', via: `http-${via}`, output: destination};
    }
    taskId = pick(payload, config.taskIdPath) ?? taskId;
    if (!taskId || !config.pollUrl) throw new Error(`响应里既没有 ${config.outputPath} 也没有可轮询的 ${config.taskIdPath}: ${JSON.stringify(payload).slice(0, 300)}`);
    if (Date.now() > deadline) throw new Error(`轮询超时 ${config.timeoutMs}ms，任务 ${taskId}`);
    await new Promise(resolve => setTimeout(resolve, config.pollIntervalMs));
    payload = await send(config.pollUrl.replaceAll('{taskId}', encodeURIComponent(String(taskId))));
  }
}

/**
 * 执行一份镜头清单。
 *
 * 逐条执行、逐条落盘，任何一条失败就停在那一条并保留已完成结果；
 * 不用"重跑整批"去掩盖部分成功。
 */
export async function runShots(shotList, {executor, directory, only, onProgress} = {}) {
  const config = executorSchema.parse(executor);
  const specs = shotList.shots ?? shotList;
  const targets = only ? specs.filter(shot => shot.id === only || shot.sceneId === only) : specs;
  if (only && targets.length === 0) throw new Error(`清单里没有镜头 ${only}`);
  const results = [];
  const startedAt = new Date().toISOString();
  for (const [position, shot] of targets.entries()) {
    const destination = path.resolve(directory, shot.output);
    // 外部工具通常不会自己建目录；这里先建好，否则命令会以 ENOENT 失败。
    await mkdir(path.dirname(destination), {recursive: true});
    onProgress?.(`生成 ${position + 1}/${targets.length} ${shot.id}`);
    try {
      const outcome = config.type === 'command'
        ? await runCommandShot(config, shot, destination)
        : await runHttpShot(config, shot, destination);
      results.push({id: shot.id, sceneId: shot.sceneId, ...outcome, destination});
    } catch (error) {
      results.push({id: shot.id, sceneId: shot.sceneId, status: 'failed', error: error.message});
      return {
        ok: false,
        executor: config.type,
        directory,
        startedAt,
        finishedAt: new Date().toISOString(),
        completed: results.filter(r => r.status === 'completed').length,
        total: targets.length,
        results,
        note: '已完成的镜头保留在目录里；只重跑失败的那一条，不要重跑整批。',
      };
    }
  }
  return {
    ok: true,
    executor: config.type,
    directory,
    startedAt,
    finishedAt: new Date().toISOString(),
    completed: results.length,
    total: targets.length,
    results,
  };
}

/** 校验执行器配置；同时提示哪些占位符没被用到，避免"命令跑通但没写文件"。 */
export function describeExecutor(executor) {
  const config = executorSchema.parse(executor);
  if (config.type === 'command') {
    const joined = config.args.join(' ');
    const used = PLACEHOLDERS.filter(token => joined.includes(token));
    const warnings = [];
    if (!joined.includes('{out}')) warnings.push('args 没有使用 {out}，命令无法知道该把结果写到哪里；执行会因找不到目标文件而失败。');
    if (!joined.includes('{prompt}')) warnings.push('args 没有使用 {prompt}，每个镜头会生成同样的内容。');
    return {ok: true, type: 'command', placeholders: used, available: [...PLACEHOLDERS], warnings};
  }
  const warnings = [];
  if (!config.pollUrl) warnings.push('未配置 pollUrl：端点必须同步返回 output 字段，否则任务无法完成。');
  return {ok: true, type: 'http', warnings, pollConfigured: Boolean(config.pollUrl)};
}

export const generationReportSchema = z.object({
  ok: z.boolean(),
  executor: z.enum(EXECUTOR_TYPES),
  directory: z.string(),
  startedAt: z.string(),
  finishedAt: z.string(),
  completed: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  results: z.array(z.object({
    id: z.string(),
    sceneId: z.string(),
    status: z.string(),
    error: z.string().optional(),
  }).loose()),
}).loose();

export const loadExecutor = async file => executorSchema.parse(JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')));
