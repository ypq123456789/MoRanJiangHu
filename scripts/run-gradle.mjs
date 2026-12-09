import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = path.join(rootDir, 'android');
const task = process.argv[2] || 'assembleRelease';
const extraArgs = process.argv.slice(3);
const isWindows = process.platform === 'win32';
// MORAN_GRADLE_BIN 可指定本机已安装的 Gradle（例如无外网直连、Wrapper 下载不了的环境）。
const gradleBin = process.env.MORAN_GRADLE_BIN;
const gradleWrapper = gradleBin || (isWindows ? 'gradlew.bat' : './gradlew');
const gradlePath = gradleBin || path.join(androidDir, isWindows ? 'gradlew.bat' : 'gradlew');

if (!fs.existsSync(gradlePath)) {
  throw new Error(`Gradle wrapper not found: ${gradlePath}`);
}

if (!isWindows) {
  try {
    fs.chmodSync(gradlePath, 0o755);
  } catch (error) {
    console.warn(`Unable to chmod android/gradlew; continuing: ${error?.message || error}`);
  }
}

const noDaemon = process.env.MORAN_GRADLE_NO_DAEMON === '1' ? ['--no-daemon'] : [];
const result = spawnSync(gradleWrapper, [task, ...noDaemon, ...extraArgs], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWindows
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
