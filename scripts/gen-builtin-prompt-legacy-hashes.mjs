// 生成“内置提示词历史指纹”表：逐个检出历史上改动过 prompts/ 的提交，还原当时的默认提示词池，
// 记下每条内置提示词在各个版本里的内容指纹。老玩家浏览器里保存的提示词池只要命中其中任意一个指纹，
// 就说明这条提示词从未被玩家改过，可以在新版本里安全升级为最新内置原文。
//
// 用法：node scripts/gen-builtin-prompt-legacy-hashes.mjs [--extra-dir=<旧版本源码目录>]
// 需要已安装依赖（使用 esbuild 打包历史版本的提示词模块）。
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const repoRoot = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd());
const outPath = path.join(repoRoot, 'data', 'builtinPromptLegacyHashes.ts');
const extraDirs = process.argv.slice(2)
    .filter((arg) => arg.startsWith('--extra-dir='))
    .map((arg) => path.resolve(repoRoot, arg.slice('--extra-dir='.length)));
const sourceRoots = ['prompts', 'types.ts', 'models', 'utils', 'data'];
const fingerprintModulePath = path.join(repoRoot, 'utils', 'contentFingerprint.ts');
const nodeModules = path.join(repoRoot, 'node_modules');

const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const evaluatePool = async (sourceDir) => {
    const entry = path.join(sourceDir, '__builtinPromptHistoryEntry.ts');
    fs.writeFileSync(entry, [
        "export { 默认提示词 } from './prompts/index';",
        `export { 计算内容指纹 } from ${JSON.stringify(fingerprintModulePath)};`,
        ''
    ].join('\n'));
    const result = await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'node',
        target: 'node20',
        nodePaths: [nodeModules],
        logLevel: 'silent'
    });
    const bundlePath = path.join(sourceDir, '__builtinPromptHistoryBundle.mjs');
    fs.writeFileSync(bundlePath, result.outputFiles[0].text);
    const loaded = await import(`${pathToFileURL(bundlePath).href}?v=${Date.now()}_${Math.random()}`);
    return (Array.isArray(loaded.默认提示词) ? loaded.默认提示词 : [])
        .filter((item) => item && typeof item.id === 'string' && typeof item.内容 === 'string')
        .map((item) => ({ id: item.id, fingerprint: loaded.计算内容指纹(item.内容) }));
};

const registry = new Map();
const record = (items) => {
    items.forEach(({ id, fingerprint }) => {
        if (!registry.has(id)) registry.set(id, new Set());
        registry.get(id).add(fingerprint);
    });
};

const commits = Array.from(new Set([
    ...git('log', '--no-merges', '--format=%H', '--reverse', '--', 'prompts/').trim().split('\n').filter(Boolean),
    git('rev-parse', 'HEAD').trim()
]));
const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'msjh-builtin-prompt-history-'));
let successCount = 0;
const failures = [];

for (const sha of commits) {
    const target = path.join(workRoot, sha);
    fs.mkdirSync(target, { recursive: true });
    const existingRoots = sourceRoots.filter((root) => git('ls-tree', '-d', '--name-only', sha, '--', root).trim());
    const archive = spawnSync('git', ['archive', sha, ...existingRoots], { cwd: repoRoot, maxBuffer: 512 * 1024 * 1024 });
    if (archive.status !== 0) {
        failures.push({ sha, reason: 'git archive failed' });
        continue;
    }
    // Windows 自带的 tar 会把带盘符的路径当成远程主机，这里改用相对路径解压。
    const extract = spawnSync('tar', ['-x', '-C', sha], { cwd: workRoot, input: archive.stdout });
    if (extract.status !== 0) {
        failures.push({ sha, reason: 'tar extract failed' });
        continue;
    }
    try {
        record(await evaluatePool(target));
        successCount += 1;
    } catch (error) {
        failures.push({ sha, reason: error?.message?.slice(0, 200) || String(error) });
    }
    fs.rmSync(target, { recursive: true, force: true });
}

for (const extraDir of extraDirs) {
    const target = path.join(workRoot, `extra-${path.basename(extraDir)}`);
    fs.mkdirSync(target, { recursive: true });
    fs.cpSync(extraDir, target, {
        recursive: true,
        filter: (src) => src === extraDir
            || sourceRoots.includes(path.relative(extraDir, src).replace(/\\/g, '/').split('/')[0])
    });
    try {
        record(await evaluatePool(target));
        successCount += 1;
    } catch (error) {
        failures.push({ sha: `extra:${extraDir}`, reason: error?.message?.slice(0, 200) || String(error) });
    }
}
fs.rmSync(workRoot, { recursive: true, force: true });

const prompts = Object.fromEntries(Array.from(registry.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([id, fingerprints]) => [id, Array.from(fingerprints).sort()]));
fs.writeFileSync(outPath, [
    '// 由 scripts/gen-builtin-prompt-legacy-hashes.mjs 从 git 历史生成，请勿手改。',
    `// 生成自提交 ${git('rev-parse', '--short', 'HEAD').trim()}；改动内置提示词后重新生成即可收录更新前的旧版本。`,
    'export const 内置提示词历史指纹: Record<string, string[]> = ',
    JSON.stringify(prompts, null, 1),
    ';',
    ''
].join('\n'), 'utf8');

console.log(`已写入 ${path.relative(repoRoot, outPath)}：${Object.keys(prompts).length} 条内置提示词，来自 ${successCount} 个历史快照。`);
if (failures.length > 0) {
    console.log(`跳过 ${failures.length} 个无法还原的快照：`);
    failures.forEach((failure) => console.log(`  ${failure.sha}: ${failure.reason}`));
}
