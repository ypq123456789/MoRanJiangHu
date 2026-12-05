// 交互式可监控 E2E：进度实时写 progress.jsonl，卡住立即退出，一局内完成全部断言（省额度）
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

const BASE = 'http://127.0.0.1:4173';
const OUT = 'F:/code/MoRanJiangHu/.tmp-e2e-out/e2e-live';
mkdirSync(OUT, { recursive: true });
const PROGRESS = `${OUT}/progress.jsonl`;
const MODEL = process.env.E2E_MODEL || '抗截断-pg-gemini-3.5-flash-lite';
const BASE_URL = process.env.E2E_BASE_URL || '';
const API_KEY = process.env.E2E_API_KEY || '';
const USER = process.env.MORAN_E2E_SYNC_USER || '';
const PASS = process.env.MORAN_E2E_SYNC_PASSWORD || '';
if (!USER || !PASS) throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');
writeFileSync(PROGRESS, '');

const mark = (phase, data = {}) => {
    const line = JSON.stringify({ t: new Date().toISOString().slice(11, 19), phase, ...data });
    appendFileSync(PROGRESS, line + '\n', 'utf-8');
    process.stdout.write(line + '\n');
};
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

mark('start', { model: MODEL });
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--disable-web-security'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(([u, p]) => {
    window.__E2E_SYNC_USER__ = u; window.__E2E_SYNC_PASSWORD__ = p;
    try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {}
}, [USER, PASS]);
const page = await ctx.newPage();
page.setDefaultTimeout(15000);

// 🔴 覆盖模型必须真的落到请求上：
// 1) 启动时 useGameState 优先读 IndexedDB 的 api_settings，本地镜像只是兜底 ——
//    只改镜像/只改 configs[0].model 都不会生效（实测请求仍是云端的 4 hy）。
// 2) 阶段模型读 功能模型占位.*使用模型，不读渠道 model。
// 3) 云端设置自动同步会在启动后静默回灌，把设置改回云端值。
// 因此在页面内包装 fetch 改写请求体 model（不用 Playwright route：route.continue 改写
// 请求体会让网关返回「无效流式响应」，实测第一枪就挂）。
const 原始模型 = [];
const 服务端回显模型 = [];
const 无效数据行 = [];
await ctx.addInitScript((model) => {
    const 原始fetch = window.fetch;
    const 改写 = (json) => {
        if (!json || typeof json !== 'object' || typeof json.model !== 'string' || !json.model) return null;
        window.__E2E_ORIGINAL_MODELS__ = window.__E2E_ORIGINAL_MODELS__ || [];
        window.__E2E_ORIGINAL_MODELS__.push(json.model);
        return { ...json, model };
    };
    window.fetch = async (input, init) => {
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (/chat\/completions|\/api\/ai-relay/.test(url)) {
                if (init && typeof init.body === 'string') {
                    const next = 改写(JSON.parse(init.body));
                    if (next) init = { ...init, body: JSON.stringify(next) };
                } else if (input && typeof input === 'object' && typeof input.clone === 'function') {
                    const text = await input.clone().text();
                    const next = 改写(JSON.parse(text));
                    if (next) input = new Request(input, { body: JSON.stringify(next) });
                }
            }
        } catch { /* 解析失败原样放行 */ }
        return 原始fetch(input, init);
    };
}, MODEL);
// OpenAI 兼容网关会在响应体里回显 model —— 这是「服务端真的收到了 3.6」的唯一硬证据；
// 同时抓出解析不了的 data 行，用来定位「无效流式响应」。
page.on('response', (res) => {
    if (!/chat\/completions|\/api\/ai-relay/.test(res.url())) return;
    res.text().then((t) => {
        const m = /"model"\s*:\s*"([^"]+)"/.exec(t || '');
        服务端回显模型.push(m ? m[1] : '(响应体无 model 字段)');
        for (const line of (t || '').split('\n')) {
            const s = line.trim();
            if (!s.startsWith('data:') || s === 'data: [DONE]') continue;
            try { JSON.parse(s.slice(5).trim()); } catch { 无效数据行.push(s.slice(0, 300)); }
        }
    }).catch(() => 服务端回显模型.push('(读取响应体失败)'));
});

const ai = [];
const aiModels = [];
const errors = [];
page.on('request', (r) => {
    const u = r.url();
    if (!/chat\/completions|\/api\/ai-relay/.test(u)) return;
    ai.push(u);
    // 记录每次请求真实下发的 model：只改渠道 model 是不够的，
    // 变量/世界/规划/地图阶段读的是 功能模型占位.*使用模型（云端存的是 4 hy）。
    let model = '';
    try { const d = r.postData(); if (d) model = String(JSON.parse(d).model || ''); } catch { /* 非 JSON 体忽略 */ }
    aiModels.push(model || '(未解析)');
});
page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + String(e.message).slice(0, 160)); mark('pageerror', { msg: String(e.message).slice(0, 120) }); });
page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && /429|usage limit|API Error|协议请求错误/.test(t)) {
        errors.push('API: ' + t.slice(0, 200));
        mark('api-error', { msg: t.slice(0, 180) });
    }
});

try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    mark('page-loaded');
    const cred = await page.evaluate(async ({ overrideModel, overrideBase, overrideKey }) => {
        const cloud = await import('/services/cloudPlayService.ts');
        const sync = await import('/services/cloudSettingsSync.ts');
        const db = await import('/services/dbService.ts');
        const follow = await import('/utils/workflowModelFollow.ts');
        await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
        await sync.拉取云端设置(undefined, { silent: true });
        const raw = await db.读取设置('api_settings');
        const s = raw ? (raw.值 ?? raw.value ?? raw) : null;
        if (!s || !Array.isArray(s.configs) || !s.configs.length) return { error: 'no api_settings' };
        // 必须按 activeConfigId 定位渠道，configs[0] 未必是当前渠道。
        const active = s.configs.find((c) => c.id === s.activeConfigId) || s.configs[0];
        if (overrideModel) active.model = overrideModel;
        if (overrideBase) active.baseUrl = overrideBase;
        if (overrideKey) active.apiKey = overrideKey;
        // 关键：各生成阶段读 功能模型占位.*使用模型，只改渠道 model 的话
        // 变量/世界/规划/地图阶段仍然打云端存的旧模型（实测一直是 4 hy）。
        let 套用 = null;
        if (overrideModel) {
            const r = follow.套用主剧情模型到生成阶段(s, { 渠道ID: active.id, 模型: overrideModel });
            if (r.ok) { s.功能模型占位 = r.设置.功能模型占位; s.主剧情模型跟随 = r.设置.主剧情模型跟随; 套用 = r.阶段; }
        }
        localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(s));
        const f = s.功能模型占位 || {};
        return {
            channel: active.名称, model: active.model, baseUrl: active.baseUrl,
            套用阶段: 套用,
            阶段模型: Object.fromEntries(Object.entries(f).filter(([k]) => /使用模型$/.test(k) && String(f[k] || '').trim()))
        };
    }, { overrideModel: MODEL, overrideBase: BASE_URL, overrideKey: API_KEY });
    mark('cloud-config', cred);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    await click(page, ['关闭更新日志']);
    await click(page, ['本地游玩']);
    await page.waitForTimeout(400);
    await click(page, ['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖']);
    await page.waitForTimeout(900);
    // 优先用「工坊·古典仙侠」预设直开：题材=仙侠、角色带宗门旧徒背景，
    // 比操作题材下拉更稳，也更容易触发完整门派/同门名录（本次要验成员外貌/体态/性格）。
    let 预设直开 = false;
    // 云端预设是异步加载的，必须等「工坊·古典仙侠」卡片出现再找按钮，
    // 否则会落到手动表单且漏填必填项 → 0 次 AI 请求就卡住（已踩过一次）。
    await page.getByText('工坊·古典仙侠', { exact: false }).first().waitFor({ timeout: 25000 }).catch(() => {});
    const 预设按钮 = page.getByRole('button', { name: '以此方案开局' });
    const 按钮数 = await 预设按钮.count();
    for (let i = 0; i < 按钮数; i += 1) {
        const 周围 = await 预设按钮.nth(i).locator('xpath=../..').innerText().catch(() => '');
        if (周围.includes('工坊·古典仙侠')) {
            await 预设按钮.nth(i).click({ force: true }).catch(() => {});
            预设直开 = true;
            break;
        }
    }
    if (预设直开) {
        await page.waitForTimeout(1200);
        mark('wizard-done', { preset: '工坊·古典仙侠' });
    } else {
        for (let i = 0; i < 6; i += 1) {
            if (!await click(page, ['下一步 →', '下一步'])) break;
            await page.waitForTimeout(300);
            if (i === 1) { const inp = page.locator('input:visible'); if (await inp.count()) await inp.first().fill('实况验证'); }
            if (i === 2) { const p = page.getByPlaceholder(/同伴名号|同伴姓名/).first(); if (await p.count() && await p.isVisible().catch(() => false)) await p.fill('实况同伴'); }
        }
        mark('wizard-done', { preset: '手动表单' });
    }
    await click(page, ['开启世界推演']);
    await page.waitForTimeout(600);
    mark('confirm', { button: await click(page, ['开始生成', '继续创建']) });

    // 监控循环：每 15 秒写一次进度；AI 请求连续 90 秒不增长且没落盘 → 判定卡住，立即退出（省额度）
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
    let lastAi = 0;
    let stagnant = 0;
    let saved = 0;
    for (let i = 0; i < 48; i += 1) {
        await page.waitForTimeout(15000);
        saved = await countSaves().catch(() => 0);
        const view = await page.evaluate(() => {
            const t = document.body.innerText || '';
            return { len: t.length, gen: /生成中|正在生成数据|等待正文输出|已等待/.test(t) };
        }).catch(() => ({ len: 0, gen: false }));
        mark('poll', { i, ai: ai.length, saves: saved, len: view.len, gen: view.gen, stagnant, apiErrors: errors.length, models: aiModels.slice(-6) });
        if (saved > 0) { await page.waitForTimeout(5000); break; }
        if (errors.some((e) => /429|usage limit/.test(e))) { mark('abort-quota'); throw new Error('QUOTA_EXHAUSTED'); }
        stagnant = ai.length === lastAi ? stagnant + 1 : 0;
        lastAi = ai.length;
        if (stagnant >= 6 && !view.gen) { mark('abort-stall'); throw new Error('STALLED_NO_AI'); }
    }
    if (!saved) throw new Error('NO_SAVE_TIMEOUT');

    await page.screenshot({ path: `${OUT}/main.png` });
    const 模型统计 = aiModels.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
    const 原始模型统计 = (data.应用原模型 || []).reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
    mark('saved', { ai: ai.length, 模型统计, 原始模型统计 });

    // 全套断言（一次跑尽量多验证）
    const data = await page.evaluate(async () => {
        const itemImage = await import('/utils/itemImage.ts');
        const preset = await import('/data/presetItemImages.ts');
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
        // 正文真正落在 structuredResponse.logs（或 正文 字段），不是 content——上次取错字段导致「正文行数 1」。
        const 正文行 = hist.flatMap((h) => {
            const logs = h?.structuredResponse?.logs || h?.structured?.logs || [];
            if (Array.isArray(logs) && logs.length) {
                return logs.map((l) => `${l?.sender === '旁白' || !l?.sender ? '' : `【${l.sender}】`}${l?.text || ''}`.trim());
            }
            const t = h?.structuredResponse?.正文 || h?.正文 || h?.text || h?.content || '';
            return String(t).split('\n');
        }).map((x) => String(x).trim()).filter(Boolean);
        const 口语 = /[吧呢吗啊嘛哦哟么][，。！？!?]?$|[？?]|咱们|你们|他娘的|你懂|省得|不就是/u;
        return {
            门派名: sect?.名称,
            门派简介: String(sect?.简介 || '').slice(0, 120),
            宗旨: String(st?.剧情?.宗旨 || ''),
            物品: (role?.物品列表 || []).map((x) => ({ ID: x?.ID, 名称: x?.名称, 类型: x?.类型, 品质: x?.品质 })),
            装备: role?.装备 || {},
            兑换: (sect?.兑换列表 || []).map((x) => ({ 名称: x?.物品名称, 类型: x?.类型, 描述: x?.描述 })),
            成员: (sect?.重要成员 || []).map((m) => ({ 姓名: m?.姓名, 身份: m?.身份, 外貌: m?.外貌, 体态: m?.体态, 性格: m?.性格, 简介: String(m?.简介 || '').slice(0, 160) })),
            社交画像: (st?.社交 || []).map((n) => ({ 姓名: n?.姓名, 外貌描写: String(n?.外貌描写 || '').slice(0, 60), 身材描写: String(n?.身材描写 || '').slice(0, 60), 核心性格特征: String(n?.核心性格特征 || '').slice(0, 60) })),
            职位: sect?.玩家职位,
            贡献: sect?.玩家贡献,
            势力: (world?.势力列表 || []).map((f) => ({ 名称: f?.名称, 关系数: Object.keys(f?.关系网 || {}).length })),
            待执行事件: (world?.待执行事件 || []).length,
            进行中事件: (world?.进行中事件 || []).length,
            女主规划: st?.女主剧情规划 ? Object.keys(st.女主剧情规划) : [],
            任务: (st?.任务列表 || []).map((t) => ({ 标题: t?.标题, 描述: String(t?.描述 || '').slice(0, 100) })),
            换章条件: st?.剧情?.当前章节?.原著换章条件 || [],
            环境: st?.环境 || last?.环境,
            正文行数: 正文行.length,
            对话行数: 正文行.filter((l) => /^【[^】]{1,8}】/.test(l)).length,
            疑似无主对白行: 正文行.filter((l) => l.length <= 200 && 口语.test(l) && !/^【/.test(l)).slice(0, 5),
            功法: ((role?.功法列表 || [])).map((g) => ({ 名称: g?.名称, 类型: g?.类型, 简介: String(g?.描述 || '').slice(0, 120) })),
            地图: (world?.地图层级 || []).map((n) => ({ ID: n?.ID, 名称: n?.名称, 层级: n?.层级, 人物数: (n?.人物ID列表 || []).length })),
            环境落点: { 大地点: st?.环境?.大地点, 中地点: st?.环境?.中地点, 小地点: st?.环境?.小地点, 具体地点: st?.环境?.具体地点 },
            在场NPC: (Array.isArray(st?.社交) ? st.社交 : []).filter((n) => n?.是否在场 === true).map((n) => n?.姓名).slice(0, 10),
            // 「装备栏没图片」用应用自己的图标解析函数判定，而不是只看名字像不像。
            装备图: (() => {
                const 槽位 = ['头部', '胸部', '腿部', '足部', '手部', '腰部', '背部', '主武器', '副武器'];
                const 列表 = Array.isArray(role?.物品列表) ? role.物品列表 : [];
                const out = {};
                for (const 槽 of 槽位) {
                    const id = role?.装备?.[槽];
                    if (!id || id === '无') continue;
                    const item = 列表.find((x) => String(x?.ID) === String(id));
                    out[槽] = {
                        ID: id,
                        名称: item?.名称 || '(物品列表里找不到)',
                        有图: Boolean(itemImage.获取物品已选图标地址(item)),
                        预置图命中: Boolean(preset.获取预置物品图片URL(String(item?.名称 || ''), item?.类型, item?.品质))
                    };
                }
                return out;
            })(),
            物品有图统计: (() => {
                const 列表 = Array.isArray(role?.物品列表) ? role.物品列表 : [];
                const 有图 = 列表.filter((x) => Boolean(itemImage.获取物品已选图标地址(x)));
                return { 总数: 列表.length, 有图: 有图.length, 无图: 列表.filter((x) => !itemImage.获取物品已选图标地址(x)).map((x) => x?.名称) };
            })(),
            应用原模型: window.__E2E_ORIGINAL_MODELS__ || [],
            原始存档: last
        };
    });
    // 原始存档单独落盘：UI 项（装备图/晋升金字塔/一键装配位置/贡献）用存档回放验证，不再烧 AI 额度。
    writeFileSync(`${OUT}/save.json`, JSON.stringify(data.原始存档), 'utf-8');
    delete data.原始存档;
    writeFileSync(`${OUT}/assert.json`, JSON.stringify(data, null, 1), 'utf-8');

    const 防具重复 = {};
    for (const it of data.物品) if (it.类型 === '防具') { const k = `${it.名称}|${it.品质}`; 防具重复[k] = (防具重复[k] || 0) + 1; }
    const 孤儿 = data.物品.filter((x) => String(x.ID || '').startsWith('itm_base_') && ![data.装备?.胸部, data.装备?.腿部, data.装备?.足部].includes(x.ID)).map((x) => x.名称);
    const result = {
        模型: MODEL,
        实际下发模型: `${MODEL} × ${(data.应用原模型 || []).length}（页面内 fetch 改写）`,
        应用请求模型统计: 原始模型统计,
        服务端回显模型统计: 服务端回显模型.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {}),
        无效数据行: 无效数据行.slice(0, 5),
        门派名: data.门派名,
        门派简介: data.门派简介,
        衣着: { 上装: data.装备?.胸部, 下装: data.装备?.腿部, 鞋: data.装备?.足部 },
        装备图: data.装备图,
        物品有图统计: data.物品有图统计,
        防具重复: Object.entries(防具重复).filter(([, n]) => n > 1).map(([k, n]) => `${k}×${n}`),
        兜底孤儿: 孤儿,
        符纸残留: data.兑换.filter((x) => /符纸|空白符|一沓符|一叠符/.test(String(x.名称))).map((x) => x.名称),
        兑换符箓: data.兑换.filter((x) => x.类型 === '符箓').map((x) => x.名称),
        成员数: data.成员.length,
        成员字段: { 外貌: data.成员.filter((m) => m.外貌).length, 体态: data.成员.filter((m) => m.体态).length, 性格: data.成员.filter((m) => m.性格).length },
        成员画像: {
            简介含画像: data.成员.filter((m) => /眉眼|身形|身量|身材|体态|高瘦|壮实|佝偻|常穿|说话|性情|性格|面上|颧骨|肤色|目光/.test(m.简介 || '')).length,
            社交档案有画像: (data.社交画像 || []).filter((n) => n.外貌描写 || n.身材描写 || n.核心性格特征).length,
            社交画像样例: (data.社交画像 || []).slice(0, 3)
        },
        职位: data.职位,
        贡献: data.贡献,
        势力数: data.势力.length,
        关系总数: data.势力.reduce((n, f) => n + f.关系数, 0),
        孤立势力: data.势力.filter((f) => f.关系数 === 0).map((f) => f.名称),
        待执行事件: data.待执行事件,
        进行中事件: data.进行中事件,
        女主规划字段: data.女主规划,
        任务含书名号: data.任务.filter((t) => /《/.test(t.描述)).length,
        换章条件: data.换章条件,
        环境: data.环境,
        对话行数: data.对话行数,
        疑似无主对白: data.疑似无主对白行,
        功法: data.功法.map((g) => `${g.名称}(${g.类型})：${g.简介}`),
        环境落点: data.环境落点,
        地图最深层: data.地图.filter((n) => n.层级 === '子地点').slice(-3),
        在场NPC: data.在场NPC
    };
    writeFileSync(`${OUT}/result.json`, JSON.stringify(result, null, 1), 'utf-8');
    mark('assert-done', result);
} catch (e) {
    mark('failed', { error: String(e && e.message || e).slice(0, 200) });
} finally {
    await browser.close().catch(() => {});
}
mark('end');
