// UI 项回放验证：读 live-check 导出的真实存档 → 回放 → 逐个面板截图 + 断言。
// 不发任何 AI 请求（额度零消耗），专门验「装备栏图片 / 晋升金字塔（桌面+移动） / 一键最优装配位置 / 势力贡献 / 地图出生房间层与在场人物」。
import { chromium, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const SITE = process.env.E2E_SITE || 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/ui-replay';
mkdirSync(OUT, { recursive: true });
const SAVE_PATH = process.env.E2E_SAVE || 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-live/save.json';

const save = JSON.parse(readFileSync(SAVE_PATH, 'utf8'));
save.id = save.id || 900001;
save.类型 = save.类型 || 'manual';
save.时间戳 = save.时间戳 || Date.now();
save.元数据 = save.元数据 || { 名称: 'UI 回放', schemaVersion: 12, 现实保存时间戳: Date.now(), 历史记录条数: (save.历史记录 || []).length };
save.角色数据 = save.角色数据 || save.角色 || {};
save.环境信息 = save.环境信息 || save.环境 || {};

const 结果 = {};
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);

const openPanel = async (nameRegex, groupTitles = []) => {
    const findBtn = () => page.locator('aside button, nav button, .desktop-game-frame button').filter({ hasText: nameRegex }).first();
    let btn = findBtn();
    if (await btn.count() && await btn.isVisible().catch(() => false)) { await btn.click({ force: true }); return true; }
    for (const g of groupTitles) {
        const grp = page.getByRole('button', { name: new RegExp(g) }).first();
        if (await grp.count() && await grp.isVisible().catch(() => false)) { await grp.click({ force: true }).catch(() => {}); await page.waitForTimeout(400); }
    }
    btn = findBtn();
    if (await btn.count() && await btn.isVisible().catch(() => false)) { await btn.click({ force: true }); return true; }
    return false;
};
const closeModal = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);
    const 关闭 = page.locator('[role="dialog"] button[title="关闭"], .fixed button:has(svg path[d*="M6 18L18 6"]), button:has-text("关闭"), button:has-text("取消")').first();
    if (await 关闭.count() && await 关闭.isVisible().catch(() => false)) await 关闭.click({ force: true }).catch(() => {});
    await page.waitForTimeout(350);
};

try {
    // 放行本地站点与预置物品图片域名（cdn.nodeimage.com 及双站 /api/preset-image），阻断其余外部调用
    await page.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (
            u.origin === SITE
            || u.hostname === 'cdn.nodeimage.com'
            || ((u.hostname === 'msjh.bacon159.pp.ua' || u.hostname === 'msjh.bacon.de5.net') && u.pathname.startsWith('/api/preset-image/'))
        ) {
            return route.continue();
        }
        return route.abort();
    });
    await page.routeWebSocket('**/*', () => {});
    await page.addInitScript(() => localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)));
    await page.goto(`${SITE}/?skipReleaseNotes=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await expect(page.getByRole('button', { name: '设置', exact: true })).toBeVisible({ timeout: 25000 });
    await page.evaluate(async (s) => {
        const api = {
            activeConfigId: 'local',
            configs: [{ id: 'local', 名称: '模拟模型', 供应商: 'openai_compatible', 协议覆盖: 'openai', baseUrl: location.origin + '/v1', apiKey: 'mock', model: 'story' }],
            功能模型占位: { 主剧情使用模型: 'story', 变量计算独立模型开关: true, 变量计算使用模型: 'variable', 地图生成功能启用: false, 文生图功能启用: false }
        };
        localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(api));
        const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open('WuxiaGameDB');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
        const tx = db.transaction(['settings', 'saves', 'save_summaries'], 'readwrite');
        tx.objectStore('settings').put({ key: 'api_settings', value: api });
        tx.objectStore('settings').put({ key: 'app_theme', value: 'day' });
        tx.objectStore('saves').put(s);
        const { id, 类型, 时间戳, 角色数据, 元数据, 游戏初始时间, 环境信息 } = s;
        tx.objectStore('save_summaries').put({ id, 类型, 时间戳, 角色数据, 元数据, 游戏初始时间, 环境信息 });
        await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
        db.close();
    }, save);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '本地游玩', exact: true }).click();
    await page.getByRole('button', { name: '重入江湖', exact: true }).click();
    await page.getByText(/点击本系列会直接读取最新存档/).first().click();
    await page.getByRole('button', { name: '读取', exact: true }).last().click();
    await expect(page.locator('.desktop-game-frame')).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/00-main.png` });

    // 1) 装备栏图片（含源站不可达时自动降级到预置图镜像，等待已加载完成）
    const 磁贴 = page.locator('.rp-quick-tile');
    if (await 磁贴.count() >= 3) {
        await 磁贴.nth(2).click({ force: true });
        await page.waitForFunction(() => {
            const imgs = Array.from(document.querySelectorAll('.equipment-modal-body img'));
            const loaded = imgs.filter((i) => i.complete && i.naturalWidth > 0);
            return loaded.length >= 2;
        }, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/01-equipment.png` });
        结果.装备栏 = await page.evaluate(() => {
            const 图片 = Array.from(document.querySelectorAll('.equipment-modal-body img'))
                .filter((i) => i.complete && i.naturalWidth > 0);
            return {
                已加载图片数: 图片.length,
                图片样例: 图片.slice(0, 8).map((i) => ({ alt: i.getAttribute('alt') || '', src: (i.currentSrc || i.src || '').slice(0, 90), w: i.naturalWidth }))
            };
        });
        await closeModal();
    } else 结果.装备栏 = `未找到装备磁贴（磁贴数 ${await 磁贴.count()}）`;

    // 2) 功法：一键最优装配应在槽位总览（左侧），不在单门功法详情里
    if (await openPanel(/^(功法|仙法|道法|修行法|能力|技能)/, ['武学修行', '身手市集'])) {
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${OUT}/02-kungfu.png` });
        结果.功法 = await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('一键最优装配'));
            if (!btn) return { 一键最优装配: '未找到' };
            const r = btn.getBoundingClientRect();
            const 弹窗 = btn.closest('[class*="modal"],[class*="dialog"],[role="dialog"]');
            const 弹窗左 = 弹窗 ? 弹窗.getBoundingClientRect().left : 0;
            const 弹窗宽 = 弹窗 ? 弹窗.getBoundingClientRect().width : 1;
            let 详情卡 = null;
            let node = btn.parentElement;
            while (node && node !== document.body) {
                const t = node.textContent || '';
                if (/简介|品阶|修习进展/.test(t) && t.length < 600) { 详情卡 = t.slice(0, 60); break; }
                node = node.parentElement;
            }
            return { 一键最优装配: '存在', 相对位置: ((r.left - 弹窗左) / 弹窗宽).toFixed(2), 位于详情卡: Boolean(详情卡), 详情卡样例: 详情卡 };
        });
        await closeModal();
    } else 结果.功法 = '未找到功法入口';

    // 3) 门派：晋升金字塔 + 成员画像 + 脏门派名残留检查
    if (await openPanel(/^(门派|宗门|公会|组织|营地|团队)/, ['江湖舆图'])) {
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/03-sect.png` });
        结果.门派 = await page.evaluate(() => {
            const 金字塔 = document.querySelector('.promotion-pyramid');
            const 层 = 金字塔 ? Array.from(金字塔.querySelectorAll('[data-rank]')) : [];
            const 面板文本 = document.body.innerText || '';
            return {
                金字塔存在: Boolean(金字塔),
                层数: 层.length,
                总挂载人数: 层.reduce((s, el) => s + el.querySelectorAll('span[title]').length, 0),
                各层职级: 层.map((el) => ({ 职级: el.getAttribute('data-rank'), 宽度: Math.round(el.getBoundingClientRect().width), 成员: Array.from(el.querySelectorAll('span[title]')).map((s) => s.getAttribute('title')) })),
                含脏名残留: /恩怨都不会|学与旧交会|缺少宗门/.test(面板文本)
            };
        });
        const 名录 = page.getByRole('button', { name: '同门名录', exact: false }).first();
        if (await 名录.count() && await 名录.isVisible().catch(() => false)) {
            await 名录.click({ force: true }).catch(() => {});
            await page.waitForTimeout(1000);
            await page.screenshot({ path: `${OUT}/03-sect-同门名录.png` });
            结果.门派.画像标签 = await page.evaluate(() => Array.from(document.querySelectorAll('*'))
                .filter((e) => e.children.length === 0 && /^(长相|体态|性情)/.test((e.textContent || '').trim()))
                .map((e) => (e.textContent || '').trim().slice(0, 40)).slice(0, 12));
            结果.门派.名录含脏名残留 = await page.evaluate(() => /恩怨都不会|学与旧交会|缺少宗门/.test(document.body.innerText || ''));
        }
        for (const tab of ['聚宝阁', '藏经阁']) {
            const t = page.getByRole('button', { name: tab, exact: false }).first();
            if (await t.count() && await t.isVisible().catch(() => false)) {
                await t.click({ force: true }).catch(() => {});
                await page.waitForTimeout(900);
                await page.screenshot({ path: `${OUT}/03-sect-${tab}.png` });
            }
        }
        await closeModal();
    } else 结果.门派 = '未找到门派入口';

    // 4) 世界：主角所属势力显示「贡献」+ 势力连线
    if (await openPanel(/^(世界|山河)/, ['江湖舆图'])) {
        await page.waitForTimeout(1200);
        for (const tab of ['势力群英', '群英']) {
            const t = page.getByText(tab, { exact: false }).first();
            if (await t.count() && await t.isVisible().catch(() => false)) { await t.click({ force: true }).catch(() => {}); await page.waitForTimeout(900); break; }
        }
        await page.screenshot({ path: `${OUT}/04-world.png` });
        结果.世界 = await page.evaluate(() => {
            const 文本 = document.body.innerText || '';
            return {
                贡献行: (文本.match(/贡献\s*\d+/g) || []).slice(0, 5),
                贡献说明: /所属势力以「贡献」衡量身份/.test(文本),
                声望图存在: Boolean(document.querySelector('.faction-reputation'))
            };
        });
        await closeModal();
    } else 结果.世界 = '未找到世界入口';

    // 5) 地图：检查出生落点与在场人物是否出现在地图 SVG / 详情栏
    if (await openPanel(/^(地图|舆图)/, ['江湖舆图'])) {
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/05-map.png` });
        结果.地图 = await page.evaluate(() => {
            const 文本 = document.body.innerText || '';
            const svgTexts = Array.from(document.querySelectorAll('svg text')).map((t) => (t.textContent || '').trim()).filter(Boolean);
            const titles = Array.from(document.querySelectorAll('svg title')).map((t) => (t.textContent || '').trim()).filter(Boolean);
            return {
                可见SVG标签: svgTexts.slice(0, 30),
                SVG悬浮提示: titles.slice(0, 15),
                面包屑或侧栏摘要: 文本.slice(0, 500)
            };
        });
        await closeModal();
    } else 结果.地图 = '未找到地图入口';

    await page.screenshot({ path: `${OUT}/99-end.png` });
} catch (e) {
    结果.error = String(e && e.message || e).slice(0, 300);
} finally {
    await browser.close().catch(() => {});
}
writeFileSync(`${OUT}/result.json`, JSON.stringify(结果, null, 1), 'utf-8');
console.log(JSON.stringify(结果, null, 1));
