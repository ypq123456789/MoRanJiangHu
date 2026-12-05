// 多轮真实开局验证（每轮独立 context，跑完读存档断言第一批修复）
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-batch2';
mkdirSync(OUT, { recursive: true });

const USER = process.env.MORAN_E2E_SYNC_USER || '';
const PASS = process.env.MORAN_E2E_SYNC_PASSWORD || '';
if (!USER || !PASS) throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');

const click = async (page, list) => {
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

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--disable-web-security'] });
const 汇总 = [];

for (let round = 1; round <= 2; round += 1) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(([u, p]) => {
        window.__E2E_SYNC_USER__ = u; window.__E2E_SYNC_PASSWORD__ = p;
        try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {}
    }, [USER, PASS]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const aiReqs = [];
    page.on('request', (r) => { const u = r.url(); if (u.includes('gcli.ggchan.dev') || u.includes('/api/ai-relay')) aiReqs.push(u); });
    const log = (s, e) => console.log(`[R${round} ${new Date().toISOString().slice(11, 19)}] ${s}${e ? ' ' + JSON.stringify(e) : ''}`);

    try {
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
        const cred = await page.evaluate(async ({ syncUser, overrideModel }) => {
            const cloud = await import('/services/cloudPlayService.ts');
            const sync = await import('/services/cloudSettingsSync.ts');
            const db = await import('/services/dbService.ts');
            await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
            await sync.拉取云端设置(undefined, { silent: true });
            const raw = await db.读取设置('api_settings');
            const s = raw ? (raw.值 ?? raw.value ?? raw) : null;
            // E2E 临时覆盖模型（不写回云端设置）：原模型被渠道限流时用备用模型完成验证。
            if (s && overrideModel && s.configs?.[0]) {
                s.configs[0].model = overrideModel;
                if (Array.isArray(s.modelList)) s.modelList = [overrideModel];
            }
            if (s) localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(s));
            return { channel: s?.configs?.[0]?.名称, model: s?.configs?.[0]?.model };
        }, { syncUser: USER, overrideModel: process.env.E2E_MODEL || '' }).catch(() => null);
        log('配置', cred);

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(1500);
        await click(page, ['关闭更新日志']);
        await click(page, ['本地游玩']);
        await page.waitForTimeout(500);
        await click(page, ['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖']);
        await page.waitForTimeout(800);
        for (let i = 0; i < 6; i += 1) {
            const ok = await click(page, ['下一步 →', '下一步']);
            if (!ok) break;
            await page.waitForTimeout(350);
            if (i === 1) { const inp = page.locator('input:visible'); if (await inp.count()) await inp.first().fill(`端测${round}号`); }
            if (i === 2) {
                const p = page.getByPlaceholder(/同伴名号|同伴姓名/).first();
                if (await p.count() && await p.isVisible().catch(() => false)) await p.fill(`同伴${round}号`);
            }
        }
        await click(page, ['开启世界推演']);
        await page.waitForTimeout(700);
        await click(page, ['开始生成', '继续创建']);
        log('已提交生成，等存档落盘...');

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
        for (let i = 0; i < 200; i += 1) {
            saves = await countSaves().catch(() => 0);
            if (saves > 0) { await page.waitForTimeout(7000); break; }
            await page.waitForTimeout(5000);
        }
        log('落盘', { saves, aiReqs: aiReqs.length });
        if (!saves) { 汇总.push({ round, ok: false, reason: '未落盘' }); await ctx.close(); continue; }

        await page.screenshot({ path: `${OUT}/r${round}-main.png` });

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
            const role = st?.角色 || last?.角色数据 || {};
            const sect = st?.玩家门派 || last?.玩家门派 || {};
            const world = st?.世界 || last?.世界 || {};
            const hist = Array.isArray(last?.历史记录) ? last.历史记录 : [];
            const firstAssistant = hist.find((h) => h?.role === 'assistant');
            const 正文 = String(firstAssistant?.content || firstAssistant?.structuredResponse?.logs?.map((l) => `${l.sender}：${l.text}`).join('\n') || '');
            return {
                物品: (role?.物品列表 || []).map((x) => ({ ID: x?.ID, 名称: x?.名称, 类型: x?.类型, 品质: x?.品质 })),
                装备: role?.装备 || {},
                兑换: (sect?.兑换列表 || []).map((x) => ({ 名称: x?.物品名称, 类型: x?.类型, 描述: x?.描述 })),
                成员: (sect?.重要成员 || []).map((m) => ({ 姓名: m?.姓名, 身份: m?.身份 })),
                门派名: sect?.名称,
                门派简介: String(sect?.简介 || '').slice(0, 80),
                势力: (world?.势力列表 || []).map((f) => ({ 名称: f?.名称, 关系数: Object.keys(f?.关系网 || {}).length })),
                正文前300: 正文.slice(0, 300),
                正文有角色标签: /【[^】]{1,8}】/.test(正文),
                任务描述: (st?.任务列表 || last?.任务列表 || []).map((t) => ({ 标题: t?.标题, 描述: String(t?.描述 || '').slice(0, 120), 目标: (t?.目标列表 || []).map((g) => String(g?.描述 || '')) }))
            };
        });
        writeFileSync(`${OUT}/r${round}-data.json`, JSON.stringify(data, null, 1), 'utf-8');

        // 断言
        const 防具同名 = {};
        for (const it of data.物品) {
            if (it.类型 !== '防具') continue;
            const k = `${it.名称}|${it.品质}`;
            防具同名[k] = (防具同名[k] || 0) + 1;
        }
        const 重复防具 = Object.entries(防具同名).filter(([, n]) => n > 1).map(([k, n]) => `${k}×${n}`);
        const 符纸残留 = data.兑换.filter((x) => /符纸|空白符|一沓符|一叠符/.test(String(x.名称)));
        const 兑换符箓 = data.兑换.filter((x) => ['符箓'].includes(String(x.类型)));
        const 关系总数 = data.势力.reduce((n, f) => n + f.关系数, 0);
        const 孤立 = data.势力.filter((f) => f.关系数 === 0).map((f) => f.名称);
        const 任务含书名号 = data.任务描述.filter((t) => /《/.test(t.描述) || t.目标.some((g) => /《/.test(g))).length;

        汇总.push({
            round,
            ok: true,
            aiReqs: aiReqs.length,
            存档: saves,
            门派名: data.门派名,
            门派名合法: !/缺少|暂无|未知|与|和|的/.test(String(data.门派名 || '')),
            衣着: { 上装: data.装备?.胸部, 下装: data.装备?.腿部, 鞋: data.装备?.足部 },
            物品数: data.物品.length,
            重复防具: 重复防具.length ? 重复防具 : '无',
            兜底孤儿: data.物品.filter((x) => String(x.ID || '').startsWith('itm_base_') && ![data.装备?.胸部, data.装备?.腿部, data.装备?.足部].includes(x.ID)).map((x) => x.名称),
            符纸残留: 符纸残留.length ? 符纸残留.map((x) => x.名称) : '无',
            兑换符箓: 兑换符箓.map((x) => x.名称),
            势力数: data.势力.length,
            关系总数,
            孤立势力: 孤立.length ? 孤立 : '无',
            任务含书名号,
            正文有角色标签: data.正文有角色标签,
            成员数: data.成员.length
        });
        log('断言', 汇总[汇总.length - 1]);
    } catch (error) {
        log('异常', { error: String(error && error.message || error).slice(0, 160) });
        汇总.push({ round, ok: false, reason: String(error && error.message || error).slice(0, 200) });
    } finally {
        await ctx.close().catch(() => {});
    }
}

writeFileSync(`${OUT}/summary.json`, JSON.stringify(汇总, null, 1), 'utf-8');
console.log('\n===== 三轮汇总 =====');
console.log(JSON.stringify(汇总, null, 1));
await browser.close();
