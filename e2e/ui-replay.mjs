// UI 项回放验证：读 live-check 导出的真实存档 → 回放 → 逐个面板截图 + 断言。
// 不发任何 AI 请求（额度零消耗），专门验「装备栏图片 / 晋升金字塔 / 一键最优装配位置 / 势力贡献」。
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { loadLocalTestSave } from './fixtures/load-local-test-save.mjs';

const SITE = process.env.E2E_SITE || 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/ui-replay';
mkdirSync(OUT, { recursive: true });
const SAVE_PATH = process.env.E2E_SAVE || 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-live/save.json';

const save = JSON.parse(readFileSync(SAVE_PATH, 'utf8'));
// 真实存档可能缺摘要字段，回放列表需要它们。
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

const openPanel = async (name, groupTitles = []) => {
    const btn = page.getByRole('button', { name, exact: true }).first();
    if (await btn.count() && await btn.isVisible().catch(() => false)) { await btn.click({ force: true }); return true; }
    for (const g of groupTitles) {
        const grp = page.getByText(g, { exact: false }).first();
        if (await grp.count() && await grp.isVisible().catch(() => false)) { await grp.click({ force: true }).catch(() => {}); await page.waitForTimeout(400); }
    }
    if (await btn.count() && await btn.isVisible().catch(() => false)) { await btn.click({ force: true }); return true; }
    return false;
};
const closeModal = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
    const 关闭 = page.getByRole('button', { name: /关闭|取消/ }).first();
    if (await 关闭.count() && await 关闭.isVisible().catch(() => false)) await 关闭.click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
};

try {
    await loadLocalTestSave(page, SITE, save);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/00-main.png` });

    // 1) 装备栏图片
    // 快捷磁贴的文案来自题材 uiLabels（仙侠预设里不叫「装备」），按固定顺序点第 3 个：
    // 背包 / 社交 / 装备 / 任务。
    const 磁贴 = page.locator('.rp-quick-tile');
    if (await 磁贴.count() >= 3) {
        await 磁贴.nth(2).click({ force: true });
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${OUT}/01-equipment.png` });
        结果.装备栏 = await page.evaluate(() => {
            const 图片 = Array.from(document.querySelectorAll('img')).filter((i) => i.getBoundingClientRect().width > 20);
            return { 可见图片数: 图片.length, 图片样例: 图片.slice(0, 8).map((i) => (i.getAttribute('alt') || i.src || '').slice(0, 60)) };
        });
        await closeModal();
    } else 结果.装备栏 = `未找到装备磁贴（磁贴数 ${await 磁贴.count()}）`;

    // 2) 功法：一键最优装配应在槽位总览（左侧），不在单门功法详情里
    if (await openPanel('功法', ['武学修行', '身手市集'])) {
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${OUT}/02-kungfu.png` });
        结果.功法 = await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('一键最优装配'));
            if (!btn) return { 一键最优装配: '未找到' };
            const r = btn.getBoundingClientRect();
            const 弹窗 = btn.closest('[class*="modal"],[class*="dialog"],[role="dialog"]');
            const 弹窗左 = 弹窗 ? 弹窗.getBoundingClientRect().left : 0;
            const 弹窗宽 = 弹窗 ? 弹窗.getBoundingClientRect().width : 1;
            // 祖先里是否包含具体功法名（说明它被塞进了某门功法的详情卡）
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

    // 3) 门派：晋升金字塔 + 成员画像 + 兑换
    if (await openPanel('门派', ['江湖舆图'])) {
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/03-sect.png` });
        结果.门派 = await page.evaluate(() => {
            const 金字塔 = document.querySelector('.promotion-pyramid');
            const 层 = 金字塔 ? Array.from(金字塔.querySelectorAll('[data-rank]')) : [];
            return {
                金字塔存在: Boolean(金字塔),
                层数: 层.length,
                各层职级: 层.map((el) => ({ 职级: el.getAttribute('data-rank'), 宽度: Math.round(el.getBoundingClientRect().width), 成员数: el.querySelectorAll('span[title]').length }))
            };
        });
        // 成员画像标签在「同门名录」页里
        const 名录 = page.getByRole('button', { name: '同门名录', exact: false }).first();
        if (await 名录.count() && await 名录.isVisible().catch(() => false)) {
            await 名录.click({ force: true }).catch(() => {});
            await page.waitForTimeout(1000);
            await page.screenshot({ path: `${OUT}/03-sect-同门名录.png` });
            结果.门派.画像标签 = await page.evaluate(() => Array.from(document.querySelectorAll('*'))
                .filter((e) => e.children.length === 0 && /^(长相|体态|性情)/.test((e.textContent || '').trim()))
                .map((e) => (e.textContent || '').trim().slice(0, 40)).slice(0, 12));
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

    // 4) 世界：主角所属势力显示「贡献」
    if (await openPanel('世界', ['江湖舆图'])) {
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

    await page.screenshot({ path: `${OUT}/99-end.png` });
} catch (e) {
    结果.error = String(e && e.message || e).slice(0, 300);
} finally {
    await browser.close().catch(() => {});
}
writeFileSync(`${OUT}/result.json`, JSON.stringify(结果, null, 1), 'utf-8');
console.log(JSON.stringify(结果, null, 1));
