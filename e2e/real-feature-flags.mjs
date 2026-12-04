// 读 bacon 设置里的功能模型开关
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const ctx = await browser.newContext();
const page = await ctx.newPage();
// 真实账号凭据只从环境变量注入，绝不写进仓库（CodeRabbit major）。
if (!process.env.MORAN_E2E_SYNC_USER || !process.env.MORAN_E2E_SYNC_PASSWORD) {
    throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');
}
await ctx.addInitScript(([u, p]) => {
    window.__E2E_SYNC_USER__ = u;
    window.__E2E_SYNC_PASSWORD__ = p;
}, [process.env.MORAN_E2E_SYNC_USER, process.env.MORAN_E2E_SYNC_PASSWORD]);
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
const out = await page.evaluate(async () => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
    await sync.拉取云端设置(undefined, { silent: true });
    const raw = await db.读取设置('api_settings');
    const s = raw ? (raw.值 ?? raw.value ?? raw) : null;
    const f = s?.功能模型占位 || {};
    const keys = Object.keys(f).filter((k) => /启用|开关/.test(k));
    const picked = {};
    for (const k of keys) picked[k] = f[k];
    return picked;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
