// 真实开局 + 读存档断言：一次验证本轮所有修复（宗门名/宗旨/衣着/名录/功法/符箓/社交/势力关系）
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-2013';
mkdirSync(OUT, { recursive: true });

const clickVisible = async (page, candidates) => {
    for (const c of candidates) {
        const l = page.getByRole('button', { name: c }).first();
        if (await l.count() && await l.isVisible().catch(() => false)) { await l.click({ force: true }).catch(() => {}); return c; }
    }
    for (const c of candidates) {
        const l = page.getByText(c, { exact: false }).first();
        if (await l.count() && await l.isVisible().catch(() => false)) { await l.click({ force: true }).catch(() => {}); return c; }
    }
    return null;
};

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--disable-web-security'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {} });
const page = await ctx.newPage();
// 真实账号凭据只从环境变量注入，绝不写进仓库（CodeRabbit major）。
if (!process.env.MORAN_E2E_SYNC_USER || !process.env.MORAN_E2E_SYNC_PASSWORD) {
    throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');
}
await ctx.addInitScript(([u, p]) => {
    window.__E2E_SYNC_USER__ = u;
    window.__E2E_SYNC_PASSWORD__ = p;
}, [process.env.MORAN_E2E_SYNC_USER, process.env.MORAN_E2E_SYNC_PASSWORD]);
page.setDefaultTimeout(20000);
const aiReqs = [];
page.on('request', (r) => { const u = r.url(); if (u.includes('gcli.ggchan.dev') || u.includes('/api/ai-relay')) aiReqs.push(u); });
const log = (s, e) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}${e ? ' ' + JSON.stringify(e) : ''}`);

await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
const cred = await page.evaluate(async () => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
    await sync.拉取云端设置(undefined, { silent: true });
    const raw = await db.读取设置('api_settings');
    const s = raw ? (raw.值 ?? raw.value ?? raw) : null;
    if (s) localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(s));
    return { channel: s?.configs?.[0]?.名称, model: s?.configs?.[0]?.model };
});
log('真实配置', cred);

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1800);
await clickVisible(page, ['关闭更新日志']);
await clickVisible(page, ['本地游玩']);
await page.waitForTimeout(500);
await clickVisible(page, ['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖']);
await page.waitForTimeout(800);
for (let i = 0; i < 6; i += 1) {
    const ok = await clickVisible(page, ['下一步 →', '下一步']);
    if (!ok) break;
    await page.waitForTimeout(350);
    if (i === 1) { const inp = page.locator('input:visible'); if (await inp.count()) await inp.first().fill('端测散人'); }
    if (i === 2) {
        const p = page.getByPlaceholder(/同伴名号|同伴姓名/).first();
        if (await p.count() && await p.isVisible().catch(() => false)) await p.fill('端测队友');
    }
}
await clickVisible(page, ['开启世界推演']);
await page.waitForTimeout(700);
await clickVisible(page, ['开始生成', '继续创建']);
log('已提交生成，只等存档落盘（最长 20 分钟，不依赖页面文本）...');
const started = Date.now();
const countSaves = () => page.evaluate(async () => {
    const req = indexedDB.open('WuxiaGameDB');
    const db = await new Promise((res, rej) => { req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
    const saves = await new Promise((res, rej) => {
        const tx = db.transaction(['saves'], 'readonly');
        const r = tx.objectStore('saves').getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => rej(r.error);
    });
    db.close();
    return saves.length;
});
let saves = 0;
for (let i = 0; i < 240; i += 1) {
    saves = await countSaves().catch(() => 0);
    if (saves > 0) { await page.waitForTimeout(8000); break; }
    await page.waitForTimeout(5000);
}
log('落盘结果', { aiRequests: aiReqs.length, 存档数: saves, 耗时秒: Math.round((Date.now() - started) / 1000) });
await page.screenshot({ path: `${OUT}/20-main.png` });

// 读存档
const data = await page.evaluate(async () => {
    const req = indexedDB.open('WuxiaGameDB');
    const db = await new Promise((res, rej) => { req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
    const saves = await new Promise((res, rej) => {
        const tx = db.transaction(['saves'], 'readonly');
        const r = tx.objectStore('saves').getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => rej(r.error);
    });
    db.close();
    const last = saves[saves.length - 1] || {};
    const st = last.状态 || last.state || last;
    return {
        saveCount: saves.length,
        saveKeys: Object.keys(last).slice(0, 12),
        hasRole: Boolean(st?.角色 || last?.角色数据),
        raw: {
            门派: st?.玩家门派 || last?.玩家门派 || null,
            角色装备: (st?.角色 || last?.角色数据)?.装备 || null,
            社交: (st?.社交 || last?.社交 || []).map((n) => ({ 姓名: n?.姓名, 身份: n?.身份, 关系: n?.关系状态 || n?.关系 })),
            功法: ((st?.角色 || last?.角色数据)?.功法列表 || []).map((g) => ({ 名称: g?.名称, 类型: g?.类型, 武器限制: g?.武器限制 })),
            物品: ((st?.角色 || last?.角色数据)?.物品列表 || []).map((x) => ({ 名称: x?.名称, 类型: x?.类型, 品质: x?.品质 })).slice(0, 30),
            世界势力: (st?.世界 || last?.世界)?.势力列表 || null
        }
    };
});
writeFileSync(`${OUT}/assert-data.json`, JSON.stringify(data, null, 1), 'utf-8');

const 门派 = data.raw.门派 || {};
const 装备 = data.raw.角色装备 || {};
const 兑换 = Array.isArray(门派?.兑换列表) ? 门派.兑换列表 : [];
const 成员 = Array.isArray(门派?.重要成员) ? 门派.重要成员 : [];
const 社交 = data.raw.社交 || [];
const 功法 = data.raw.功法 || [];
const 势力 = Array.isArray(data.raw.世界势力) ? data.raw.世界势力 : [];
// 关系网是 Record<势力ID, 关系标签>，不是数组（用 Array.isArray 会恒为 0）。
const 关系边数 = 势力.reduce((n, f) => n + Object.keys(f?.关系网 || {}).length, 0);
const 孤立势力 = 势力.filter((f) => Object.keys(f?.关系网 || {}).length === 0).map((f) => f?.名称);

const 预设图名 = new Set((data.raw.物品 || []).map((x) => x?.名称).filter(Boolean));
console.log('=== 断言结果 ===');
console.log(JSON.stringify({
    存档数: data.saveCount,
    宗门名: 门派?.名称,
    宗门名是否占位: /缺少|暂无|未知|待定/.test(String(门派?.名称 || '')),
    宗旨: String(门派?.简介 || '').slice(0, 60),
    晋升职位: 门派?.玩家职位,
    成员数: 成员.length,
    成员身份分布: Array.from(new Set(成员.map((m) => m?.身份))),
    成员有外貌: 成员.filter((m) => m?.外貌).length,
    成员有体态: 成员.filter((m) => m?.体态).length,
    成员有性格: 成员.filter((m) => m?.性格).length,
    上装: 装备?.胸部, 下装: 装备?.腿部, 鞋: 装备?.足部,
    兑换列表: 兑换.map((x) => x?.物品名称).slice(0, 10),
    功法类型: 功法.map((g) => `${g?.名称}(${g?.类型}/${g?.武器限制 || '-'})`).slice(0, 8),
    社交人数: 社交.length,
    社交含组织名: 社交.filter((n) => /金行|商会|镖局|剑宗|剑阁|帮|派|阁$|司$|府$|马帮/.test(String(n?.姓名 || ''))).map((n) => n.姓名),
    物品名称: (data.raw.物品 || []).map((x) => `${x?.名称}(${x?.品质 || '-'})`).slice(0, 12),
    势力数: 势力.length,
    关系边数,
    孤立势力
}, null, 1));

await browser.close();
