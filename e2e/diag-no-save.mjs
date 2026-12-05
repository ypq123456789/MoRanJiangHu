// 诊断：跑一局，每 45 秒抓页面关键文本 + console 错误，定位为何不落盘
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const BASE = 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--disable-web-security'] }, process.env.E2E_MODEL || '');
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(([u, p]) => {
    window.__E2E_SYNC_USER__ = u; window.__E2E_SYNC_PASSWORD__ = p;
    try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {}
}, [process.env.MORAN_E2E_SYNC_USER || '', process.env.MORAN_E2E_SYNC_PASSWORD || '']);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e.message).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text().slice(0, 200)); });
const ai = [];
page.on('request', (r) => { const u = r.url(); if (u.includes('gcli.ggchan.dev') || u.includes('/api/ai-relay')) ai.push(u); });
const click = async (list) => {
    for (const c of list) {
        const l = page.getByRole('button', { name: c }).first();
        if (await l.count() && await l.isVisible().catch(() => false)) { await l.click({ force: true }).catch(() => {}); return c; }
    }
    for (const c of list) {
        const l = page.getByText(c, { exact: false }).first();
        if (await l.count() && await l.isVisible().catch(() => false)) { await l.click({ force: true }).catch(() => {}); return c; }
    }
    return null;
};
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.evaluate(async (overrideModel) => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
    await sync.拉取云端设置(undefined, { silent: true });
    const raw = await db.读取设置('api_settings');
    const s = raw ? (raw.值 ?? raw.value ?? raw) : null;
    if (s && overrideModel && s.configs?.[0]) s.configs[0].model = overrideModel;
    if (s) localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(s));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await click(['关闭更新日志']); await click(['本地游玩']); await page.waitForTimeout(500);
await click(['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖']); await page.waitForTimeout(800);
for (let i = 0; i < 6; i++) {
    if (!await click(['下一步 →', '下一步'])) break;
    await page.waitForTimeout(350);
    if (i === 1) { const inp = page.locator('input:visible'); if (await inp.count()) await inp.first().fill('诊断号'); }
    if (i === 2) { const p = page.getByPlaceholder(/同伴名号|同伴姓名/).first(); if (await p.count() && await p.isVisible().catch(() => false)) await p.fill('诊断伴'); }
}
await click(['开启世界推演']); await page.waitForTimeout(700);
console.log('确认:', await click(['开始生成', '继续创建']));
const snapshots = [];
for (let i = 0; i < 16; i++) {
    await page.waitForTimeout(45000);
    const s = await page.evaluate(() => {
        const t = document.body.innerText || '';
        const lines = t.split('\n').map((x) => x.trim()).filter(Boolean);
        return {
            len: t.length,
            generating: /生成中|正在生成数据|等待正文输出|已等待/.test(t),
            tail: lines.slice(-12).join(' | ').slice(0, 500),
            head: lines.slice(0, 6).join(' | ').slice(0, 250)
        };
    }).catch(() => ({ error: 'evaluate failed' }));
    snapshots.push({ at: i, ...s, ai: ai.length, errors: errors.length });
    console.log(JSON.stringify(snapshots[snapshots.length - 1]));
    if (!s.generating && s.len > 2000) break;
}
await page.screenshot({ path: 'F:/code/MoRanJiangHu/.tmp-e2e-out/diag-2.png' }).catch(() => {});
writeFileSync('F:/code/MoRanJiangHu/.tmp-e2e-out/diag-2.json', JSON.stringify({ snapshots, errors: errors.slice(-20), ai: ai.length }, null, 1), 'utf-8');
console.log('ERRORS:', JSON.stringify(errors.slice(-8)));
await browser.close();
