// 真实环境验证：登录 bacon 账号拉取云端设置，确认真实 AI 渠道可用（不打印 key）
import { chromium } from '@playwright/test';

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
// 真实账号凭据只从环境变量注入，绝不写进仓库（CodeRabbit major）。
if (!process.env.MORAN_E2E_SYNC_USER || !process.env.MORAN_E2E_SYNC_PASSWORD) {
    throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');
}
await ctx.addInitScript(([u, p]) => {
    window.__E2E_SYNC_USER__ = u;
    window.__E2E_SYNC_PASSWORD__ = p;
}, [process.env.MORAN_E2E_SYNC_USER, process.env.MORAN_E2E_SYNC_PASSWORD]);
page.on('console', (msg) => { if (msg.type() === 'error') console.log('[console.error]', msg.text().slice(0, 200)); });
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });

const result = await page.evaluate(async () => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    const out = { steps: [] };
    try {
        const account = await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
        out.login = { ok: true, username: account?.username || account?.userId };
    } catch (error) {
        out.login = { ok: false, error: String(error && error.message || error) };
        return out;
    }
    try {
        const pull = await sync.拉取云端设置(undefined, { silent: true });
        out.pull = { ok: pull?.ok, settingCount: pull?.settingCount, changed: pull?.changed, error: pull?.error };
    } catch (error) {
        out.pull = { ok: false, error: String(error && error.message || error) };
    }
    try {
        const raw = await db.读取设置('api_settings');
        const settings = raw ? (raw.值 ?? raw.value ?? raw) : null;
        const configs = Array.isArray(settings?.configs) ? settings.configs : [];
        out.configs = configs.map((c) => ({ name: c.名称 || c.name, model: c.model, base: c.baseUrl, hasKey: Boolean(c.apiKey) }));
        const active = configs.find((c) => c.id === (settings?.activeConfigId || settings?.currentConfigId)) || configs[0];
        out.active = active ? { name: active.名称 || active.name, model: active.model, hasKey: Boolean(active.apiKey), keyLen: (active.apiKey || '').length } : null;
    } catch (error) {
        out.settingsError = String(error && error.message || error);
    }
    return out;
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
