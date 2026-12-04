// 真实端到端：登录 bacon 云端设置（真实 AI 渠道）→ 跑一局仙侠开局 → 截图关键页面
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-2013';
mkdirSync(OUT, { recursive: true });

const clickVisible = async (page, candidates, timeout = 5000) => {
    for (const candidate of candidates) {
        const locator = page.getByRole('button', { name: candidate }).first();
        if (await locator.count() && await locator.isVisible().catch(() => false)) {
            await locator.click({ timeout, force: true });
            return true;
        }
    }
    for (const candidate of candidates) {
        const locator = page.getByText(candidate, { exact: false }).first();
        if (await locator.count() && await locator.isVisible().catch(() => false)) {
            await locator.click({ timeout, force: true });
            return true;
        }
    }
    return false;
};

// 本地 dev 没有 /api/ai-relay 中转：放开跨域让浏览器直连真实渠道（仅验证生成质量用）。
const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--disable-web-security']
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => {
    try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {}
});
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
const aiRequests = [];
page.on('request', (request) => {
    const url = request.url();
    if (url.includes('gcli.ggchan.dev') || url.includes('/api/ai-relay')) aiRequests.push(url);
});
page.on('console', (msg) => { if (msg.type() === 'error' && !/404|CORS|ERR_FAILED|WebSocket/.test(msg.text())) console.log('[err]', msg.text().slice(0, 160)); });

const log = (step, extra) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${step}${extra ? ' ' + JSON.stringify(extra) : ''}`);

await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });

// 1) 登录 bacon 并拉取云端设置（真实 AI 渠道）
const cred = await page.evaluate(async () => {
    const cloud = await import('/services/cloudPlayService.ts');
    const sync = await import('/services/cloudSettingsSync.ts');
    const db = await import('/services/dbService.ts');
    await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
    const pull = await sync.拉取云端设置(undefined, { silent: true });
    const raw = await db.读取设置('api_settings');
    const settings = raw ? (raw.值 ?? raw.value ?? raw) : null;
    // 页面实际读的是 localStorage 镜像，必须同步，否则 UI 里等于没配置渠道。
    if (settings) localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(settings));
    const configs = Array.isArray(settings?.configs) ? settings.configs : [];
    const active = configs.find((c) => c.id === (settings?.activeConfigId || settings?.currentConfigId)) || configs[0];
    return { pullOk: pull?.ok, channel: active?.名称, model: active?.model, hasKey: Boolean(active?.apiKey) };
});
log('云端设置', cred);
if (!cred.hasKey) throw new Error('未拿到真实 AI 配置');

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await clickVisible(page, ['关闭更新日志']).catch(() => {});
log('进入本地游玩', await clickVisible(page, ['本地游玩']));
await page.waitForTimeout(600);
log('新建存档', await clickVisible(page, ['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖']));
await page.waitForTimeout(800);

// 2) 走完向导（默认武侠/仙侠世界均可，逻辑一致）
await page.getByText(/1\s*\/\s*6|Progress/i).first().waitFor({ timeout: 20000 }).catch(() => {});
await page.waitForTimeout(400);
for (let i = 0; i < 6; i += 1) {
    const ok = await clickVisible(page, ['下一步 →', '下一步']);
    if (!ok) break;
    await page.waitForTimeout(400);
    if (i === 1) {
        const inputs = page.locator('input:visible');
        if (await inputs.count()) { await inputs.first().fill('端测散人'); }
    }
    // 开局伙伴默认启用但姓名为空会让 handleGenerate 静默 return，必须填。
    if (i === 2) {
        const partnerInput = page.getByPlaceholder(/同伴名号|同伴姓名/).first();
        if (await partnerInput.count() && await partnerInput.isVisible().catch(() => false)) {
            await partnerInput.fill('端测队友');
        }
    }
}
await page.waitForTimeout(800);
// 确认页：点「开启世界推演」触发真实生成（可能有二次确认弹窗）
const startResp = page.waitForResponse((r) => /chat\/completions|ai-relay/.test(r.url()), { timeout: 60000 }).catch(() => null);
log('点开启世界推演', await clickVisible(page, ['开启世界推演']));
await page.waitForTimeout(800);
for (const label of ['开始生成', '继续创建']) {
    if (await clickVisible(page, [label])) { log('确认弹窗', label); break; }
}
const firstResp = await startResp;
log('首个 AI 请求', firstResp ? firstResp.url().slice(0, 80) : '未捕获');
log('已提交生成，等待真实 AI 开局...');

// 3) 真实 AI 全流程 6-15 分钟：固定等 6 分钟让主剧情/变量/世界/规划/地图依次跑，再截图。
const started = Date.now();
await page.waitForTimeout(390000);
log('等待结束', { 耗时秒: Math.round((Date.now() - started) / 1000), aiRequests: aiRequests.length });
const state = await page.evaluate(() => {
    const t = document.body.innerText || '';
    return { generating: /正在生成数据|【生成中】|等待正文输出|已等待\s*\d/.test(t), len: t.length };
});
log('页面状态', state);
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/01-main.png` });

// 4) 门派面板（左侧栏按钮，用 has-text 精确点）
await page.locator('button:has-text("门派"), [role="button"]:has-text("门派")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(2500);
await page.locator('button:has-text("宗门大殿"), button:has-text("门派大殿")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/02-sect.png` });
const sectText = await page.locator('body').innerText().catch(() => '');
log('宗门摘要', { 含缺少宗门: sectText.includes('缺少宗门'), 片段: sectText.split('\n').filter((l) => /宗门|宗旨/.test(l)).slice(0, 4) });

// 5) 同门名录
await page.locator('button:has-text("同门名录")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(1500);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/03-roster.png` });

// 6) 装备栏（上装 / 下装 / 鞋）
await page.locator('button:has-text("关闭")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(800);
await clickVisible(page, ['法宝装备', '装备', '行囊', '背包']).catch(() => {});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/04-equipment.png` });

// 7) 道友录（验证势力不再进人物）
await page.locator('button:has-text("关闭")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(600);
await page.locator('button:has-text("道友录"), [role="button"]:has-text("道友录")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(800);
await clickVisible(page, ['道友录']).catch(() => {});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/05-social.png` });
const socialText = await page.locator('body').innerText().catch(() => '');
log('道友录检查', { 含四海金行: socialText.includes('四海金行'), 含云剑宗: socialText.includes('云剑宗'), 含玄阴阁: socialText.includes('玄阴阁') });

// 8) 势力图
await page.locator('button:has-text("关闭")').first().click({ force: true }).catch(() => {});
await page.waitForTimeout(600);
await page.waitForTimeout(800);
await clickVisible(page, ['天下大势', '势力', '地图']).catch(() => {});
await page.waitForTimeout(1000);
await clickVisible(page, ['势力群英']).catch(() => {});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/06-factions.png` });

// 9) 队列（动态世界 / 规划分析 是否被跳过）
await clickVisible(page, ['关闭', '返回']).catch(() => {});
await page.waitForTimeout(600);
await clickVisible(page, ['收起队列', '展开队列', '队列']).catch(() => {});
await page.waitForTimeout(1000);
await page.screenshot({ path: `${OUT}/07-queue.png` });

console.log('DONE screenshots at', OUT);
await browser.close();
