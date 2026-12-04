// 读 bacon 设置里的功能模型开关
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
const out = await page.evaluate(async () => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    await cloud.登录云端游玩账号('bacon', 'Ypq159951@');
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
