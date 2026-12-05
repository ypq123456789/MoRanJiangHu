// 真实环境场景跑局：bacon 云端配置 + 真实 AI 渠道，可指定题材 / 是否生成门派 / 对话轮数。
// 每局导出完整存档（供离线体检 __tests__/e2eSaveAutopsy.test.ts 使用）与各面板截图，并记录每个 AI 阶段的请求。
//
//   node e2e/real-scenario.mjs --topic=仙侠 --label=xianxia-1 --turns=2
//
// 凭据只从环境变量 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD 注入，绝不写进仓库。
// 云端账号只读使用：登录、拉设置照常；会改动云端数据的写入（设置上传 / 存档清单）一律在浏览器层拦截，
// 测试局产生的本地设置、存档不会覆盖账号主人的真实云端数据。
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
    const [k, ...rest] = a.slice(2).split('=');
    return [k, rest.join('=') || 'true'];
}));
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:4183';
const TOPIC = args.topic || '武侠';
const LABEL = args.label || `run-${TOPIC}-${Date.now()}`;
const TURNS = Number(args.turns || 0);
const NAME = args.name || '端测散人';
const COMPANION = args.companion === undefined ? '沈青梧' : args.companion;
const MAX_WAIT_MIN = Number(args.maxWaitMin || 25);
const OUT = path.join(process.cwd(), '.tmp-e2e-out', LABEL);
mkdirSync(OUT, { recursive: true });

const USER = process.env.MORAN_E2E_SYNC_USER || '';
const PASS = process.env.MORAN_E2E_SYNC_PASSWORD || '';
if (!USER || !PASS) throw new Error('缺少 MORAN_E2E_SYNC_USER / MORAN_E2E_SYNC_PASSWORD');

const logLines = [];
const log = (s, e) => {
    const line = `[${new Date().toISOString().slice(11, 19)}] ${s}${e !== undefined ? ' ' + JSON.stringify(e) : ''}`;
    logLines.push(line);
    console.log(line);
    writeFileSync(path.join(OUT, 'run.log'), logLines.join('\n'), 'utf-8');
};

const visibleFirst = async (locator) => {
    const n = await locator.count();
    for (let i = 0; i < n; i += 1) {
        const item = locator.nth(i);
        if (await item.isVisible().catch(() => false)) return item;
    }
    return null;
};
// 仅用于首页 / 新建向导这类按钮文案唯一的流程；游戏内的面板入口与关闭一律走精确逻辑，避免误点「保存进度」「返回首页」
const clickButton = async (page, names) => {
    for (const name of names) {
        const target = await visibleFirst(page.getByRole('button', { name }));
        if (target) { await target.click({ timeout: 8000 }).catch(() => {}); return name; }
    }
    return null;
};
const listButtons = async (page) => page.evaluate(() => Array.from(document.querySelectorAll('button'))
    .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
    .map((b) => (b.innerText || b.getAttribute('aria-label') || b.title || '').trim().replace(/\s+/g, ' ').slice(0, 24))
    .filter(Boolean));

const 打开数据库 = async () => {
    const req = indexedDB.open('WuxiaGameDB');
    return new Promise((res, rej) => { req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
};
// 轮询只读索引（id + 时间戳），完整存档只在需要导出时取，避免每 5 秒搬一次上兆数据
const readSaveIndex = (page) => page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
        const req = indexedDB.open('WuxiaGameDB');
        req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result);
    });
    const list = await new Promise((res, rej) => {
        const tx = db.transaction(['saves'], 'readonly');
        const r = tx.objectStore('saves').openCursor();
        const out = [];
        r.onsuccess = () => { const c = r.result; if (c) { out.push({ id: c.key, 时间戳: Number(c.value?.时间戳) || 0 }); c.continue(); } else res(out); };
        r.onerror = () => rej(r.error);
    });
    db.close();
    return out;
});
const readSave = (page, id) => page.evaluate(async (saveId) => {
    const db = await new Promise((res, rej) => {
        const req = indexedDB.open('WuxiaGameDB');
        req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result);
    });
    const value = await new Promise((res, rej) => {
        const tx = db.transaction(['saves'], 'readonly');
        const r = tx.objectStore('saves').get(saveId);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    });
    db.close();
    return value ?? null;
}, id);
const readSetting = (page, key) => page.evaluate(async (k) => {
    const db = await new Promise((res, rej) => {
        const req = indexedDB.open('WuxiaGameDB');
        req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result);
    });
    const stores = Array.from(db.objectStoreNames);
    if (!stores.includes('settings')) { db.close(); return null; }
    const value = await new Promise((res, rej) => {
        const tx = db.transaction(['settings'], 'readonly');
        const r = tx.objectStore('settings').get(k);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
    });
    db.close();
    return value ?? null;
}, key);

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--disable-web-security'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(([user, pass]) => {
    window.__E2E_SYNC_USER__ = user;
    window.__E2E_SYNC_PASSWORD__ = pass;
    try { localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)); } catch {}
}, [USER, PASS]);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const aiReqs = [];
const consoleErrors = [];
const blockedWrites = [];
await page.route(/\/api\/cloud-play\?action=/i, async (route) => {
    const action = new URL(route.request().url()).searchParams.get('action') || '';
    if (['settings-upload', 'update-manifest', 'register'].includes(action)) {
        blockedWrites.push(action);
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, user: {} }) });
        return;
    }
    await route.continue();
});
page.on('request', (r) => {
    const u = r.url();
    if (u.includes('/chat/completions') || u.includes('/api/ai-relay')) aiReqs.push({ t: new Date().toISOString().slice(11, 19), url: u.slice(0, 90), bytes: (r.postData() || '').length });
});
page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300)); });
page.on('pageerror', (err) => { consoleErrors.push(`pageerror: ${String(err).slice(0, 300)}`); });

const isGenerating = () => page.evaluate(() => /生成中|正在生成|推演中|正在通过/.test(document.body.innerText)).catch(() => false);

/**
 * 等待「最新存档时间戳超过 since 且页面不再处于生成中」。
 * 阶段切换瞬间会短暂没有「生成中」，所以要求连续两次轮询都安静；界面恢复也可能早于 autosave，故以存档时间为准。
 */
const waitSaved = async (since, startedAt) => {
    let latest = { id: null, 时间戳: 0 };
    let quiet = 0;
    for (let i = 0; i < MAX_WAIT_MIN * 12; i += 1) {
        const index = await readSaveIndex(page).catch(() => []);
        latest = index.reduce((acc, item) => (item.时间戳 > acc.时间戳 ? item : acc), { id: null, 时间戳: 0 });
        if (latest.时间戳 > since && !(await isGenerating())) quiet += 1; else quiet = 0;
        if (quiet >= 3) break;
        if (Date.now() - startedAt > MAX_WAIT_MIN * 60 * 1000) break;
        await page.waitForTimeout(5000);
    }
    return latest;
};

try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    // 登录后应用自己的启动同步可能先一步占用同步锁，导致本次拉取被跳过、设置还没落地；这里轮询等到配置可读为止
    const cred = await page.evaluate(async () => {
        const cloud = await import('/services/cloudPlayService.ts');
        const sync = await import('/services/cloudSettingsSync.ts');
        const db = await import('/services/dbService.ts');
        await cloud.登录云端游玩账号(window.__E2E_SYNC_USER__, window.__E2E_SYNC_PASSWORD__);
        const pull = await sync.拉取云端设置(undefined, { silent: true });
        const deadline = Date.now() + 30000;
        let s = null;
        while (Date.now() < deadline) {
            const raw = await db.读取设置('api_settings');
            s = raw ? (raw.值 ?? raw.value ?? raw) : null;
            if (s?.configs?.[0]?.apiKey) break;
            await new Promise((r) => setTimeout(r, 1000));
        }
        if (s) localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(s));
        return {
            pull: { ok: pull?.ok, skipped: Boolean(pull?.skipped), changed: pull?.changed, settingCount: pull?.settingCount, error: pull?.error },
            channel: s?.configs?.[0]?.名称,
            model: s?.configs?.[0]?.model,
            keyLen: (s?.configs?.[0]?.apiKey || '').length
        };
    }).catch((error) => ({ error: String(error && error.message || error).slice(0, 160) }));
    log('真实配置', cred);
    if (!cred || cred.error || !cred.keyLen) throw new Error(`未拿到真实 AI 配置：${JSON.stringify(cred)}`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    await clickButton(page, ['关闭更新日志']);
    await clickButton(page, ['本地游玩']);
    await page.waitForTimeout(600);
    await clickButton(page, ['踏入江湖', '新的江湖', '开始游戏', '新建存档', '初入江湖', '新的旅程']);
    await page.waitForTimeout(1200);

    // 向导第 0 步：题材。下拉标签直接取自页面模块，避免写死文案
    let pickedTopic = null;
    const topicOptions = await page.evaluate(async () => {
        const mod = await import('/utils/openingConfig.ts');
        return (mod.题材模式选项 || []).map((o) => ({ value: o.value, label: o.label }));
    }).catch(() => []);
    if (topicOptions.length) {
        const target = topicOptions.find((o) => o.value === TOPIC);
        const labels = topicOptions.map((o) => o.label);
        if (!target) throw new Error(`未知题材 ${TOPIC}，可选：${labels.join('/')}`);
        // 题材下拉的触发按钮显示的就是当前题材标签；工坊模式下拉在列表为空时是禁用的，不会混进来
        const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const current = await visibleFirst(page.locator('button:not([disabled])').filter({ hasText: new RegExp(`^\\s*(${labels.map(escapeRe).join('|')})\\s*$`) }));
        const currentLabel = current ? (await current.innerText()).trim() : null;
        if (currentLabel && currentLabel !== target.label) {
            await current.click();
            await page.waitForTimeout(300);
            pickedTopic = await clickButton(page, [target.label]);
        } else {
            pickedTopic = currentLabel ? 'already' : null;
        }
        log('题材', { from: currentLabel, to: target.label, pickedTopic });
    } else {
        log('题材', { warn: '未取到题材选项，使用默认题材' });
    }

    // 只填两个必填项：主角名号（第 2 步）与同伴名号（第 3 步），其余可选项保持默认
    const fillRequired = async () => {
        const name = page.getByPlaceholder('在此输入你的名号').first();
        if (await name.count() && await name.isVisible().catch(() => false) && !(await name.inputValue()).trim()) await name.fill(NAME);
        if (COMPANION) {
            const partner = page.getByPlaceholder(/同伴名号|同伴姓名/).first();
            if (await partner.count() && await partner.isVisible().catch(() => false) && !(await partner.inputValue()).trim()) await partner.fill(COMPANION);
        }
    };
    for (let step = 0; step < 6; step += 1) {
        writeFileSync(path.join(OUT, `wizard-step${step}-buttons.txt`), (await listButtons(page)).join('\n'), 'utf-8');
        await fillRequired();
        const next = await clickButton(page, ['下一步 →', '下一步']);
        await page.waitForTimeout(350);
        if (!next) break;
    }
    await fillRequired();
    const opened = await clickButton(page, ['开启世界推演']);
    await page.waitForTimeout(900);
    const started = await clickButton(page, ['开始生成', '继续创建']);
    log('已提交生成', { opened, started, topic: TOPIC, name: NAME, companion: COMPANION });
    if (!started) {
        writeFileSync(path.join(OUT, 'wizard-stuck-buttons.txt'), (await listButtons(page)).join('\n'), 'utf-8');
        await page.screenshot({ path: path.join(OUT, '00-wizard-stuck.png') });
    }

    const dumpSave = async (tag, id) => {
        const save = id === null ? {} : (await readSave(page, id)) || {};
        writeFileSync(path.join(OUT, `save-${tag}.json`), JSON.stringify(save), 'utf-8');
        return save;
    };

    const t0 = Date.now();
    const openingReqsBefore = aiReqs.length;
    const opening = await waitSaved(0, t0);
    log('开局落盘', { 存档id: opening.id, AI请求: aiReqs.length - openingReqsBefore, 耗时秒: Math.round((Date.now() - t0) / 1000) });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, '10-main.png') });
    if (opening.id === null) throw new Error('开局未落盘');
    await dumpSave('opening', opening.id);

    // ── 面板截图 ──
    // 入口只认右侧天机菜单里的按钮（先展开所属卷册再点条目）；关闭只点最上层弹窗右上角的关闭钮。
    // 不能用模糊文本匹配去点「关闭 / 返回」之类按钮：会误中「保存进度」「返回首页」，存档后直接回首页。
    const overlayCount = () => page.evaluate(() => Array.from(document.querySelectorAll('div.fixed.inset-0')).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5 && getComputedStyle(el).display !== 'none';
    }).length).catch(() => 0);
    const closeTopOverlay = async () => {
        const before = await overlayCount();
        const clicked = await page.evaluate(() => {
            const overlays = Array.from(document.querySelectorAll('div.fixed.inset-0')).filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5 && getComputedStyle(el).display !== 'none';
            });
            const overlay = overlays[overlays.length - 1];
            if (!overlay) return null;
            const box = overlay.getBoundingClientRect();
            const buttons = Array.from(overlay.querySelectorAll('button')).filter((b) => {
                const r = b.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && r.top < box.top + box.height * 0.16 && r.left > box.left + box.width * 0.55;
            });
            if (!buttons.length) return null;
            buttons.sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left);
            const target = buttons[0];
            target.click();
            return (target.getAttribute('title') || target.getAttribute('aria-label') || target.innerText || '').trim().slice(0, 20);
        }).catch(() => null);
        await page.waitForTimeout(700);
        if ((await overlayCount()) >= before) {
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(500);
        }
        return clicked;
    };
    const clickSidebar = async (labels, groupTitles = []) => {
        const findItem = async (label) => {
            const target = await visibleFirst(page.getByRole('button', { name: new RegExp(`^\\s*${label}`) }));
            return target && (await target.innerText()).trim().length <= label.length + 12 ? target : null;
        };
        for (const label of labels) {
            const item = await findItem(label);
            if (item) { await item.click({ timeout: 8000 }).catch(() => {}); return label; }
        }
        for (const group of groupTitles) {
            const header = await visibleFirst(page.getByRole('button', { name: new RegExp(group) }));
            if (!header) continue;
            await header.click({ timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(450);
            for (const label of labels) {
                const item = await findItem(label);
                if (item) { await item.click({ timeout: 8000 }).catch(() => {}); return `${group} › ${label}`; }
            }
        }
        return null;
    };
    const shotPanel = async (file, labels, groupTitles, afterOpen) => {
        const overlaysBefore = await overlayCount();
        const entry = await clickSidebar(labels, groupTitles);
        await page.waitForTimeout(1300);
        if (!entry || (await overlayCount()) <= overlaysBefore) {
            log('面板未打开', { labels, file, entry });
            writeFileSync(path.join(OUT, `buttons-${file}.txt`), (await listButtons(page)).join('\n'), 'utf-8');
            await closeTopOverlay();
            return false;
        }
        if (afterOpen) await afterOpen();
        await page.screenshot({ path: path.join(OUT, file) });
        const closeLabel = await closeTopOverlay();
        await page.waitForTimeout(300);
        log('面板截图', { file, entry, closeLabel });
        return true;
    };

    await shotPanel('20-inventory.png', ['乾坤袋', '行囊', '背包', '储物袋']);
    await shotPanel('21-equipment.png', ['法宝装备', '装备']);
    await shotPanel('22-sect.png', ['门派', '宗门', '组织'], ['江湖舆图'], async () => {
        const members = await visibleFirst(page.getByRole('button', { name: /名录|成员/ }));
        if (members) {
            await members.click().catch(() => {});
            await page.waitForTimeout(700);
            await page.screenshot({ path: path.join(OUT, '22b-sect-members.png') });
        }
        const hall = await visibleFirst(page.getByRole('button', { name: /总览|大殿/ }));
        if (hall) { await hall.click().catch(() => {}); await page.waitForTimeout(400); }
    });
    await shotPanel('23-world.png', ['世界', '天下', '江湖势力'], ['江湖舆图'], async () => {
        const neutral = await visibleFirst(page.getByRole('button', { name: /中立/ }));
        if (neutral) {
            await neutral.click().catch(() => {});
            await page.waitForTimeout(700);
            await page.screenshot({ path: path.join(OUT, '23b-world-neutral-on.png') });
        }
    });
    await shotPanel('24-map.png', ['地图', '舆图'], ['江湖舆图']);
    await shotPanel('25-tasks.png', ['任务']);
    await shotPanel('26-social.png', ['道友录', '社交']);
    await shotPanel('27-story.png', ['剧情', '纪事'], ['纪事卷宗']);
    await shotPanel('28-kungfu.png', ['功法', '武学'], ['武学修行']);
    writeFileSync(path.join(OUT, 'game-buttons.txt'), (await listButtons(page)).join('\n'), 'utf-8');

    // ── 多轮对话 ──
    // 主动招惹「没有建档的路人」开口，检验对白格式与角色建档
    const turnInputs = [
        '我走出房门来到院子里，拦住一个路过的同门，问他昨夜到底出了什么事。',
        '我沿街往前走，向路边一个摆摊的小贩打听消息，再回头和身边的同伴商量下一步去哪。',
        '我推开就近的酒馆门进去，找掌柜的要点吃的，顺便听听堂子里客人们都在议论什么。',
        '我在原地环顾四周，主动朝离我最近的那个陌生人搭话，问清他的来历。'
    ];
    const turns = [];
    let latest = opening;
    for (let i = 0; i < TURNS; i += 1) {
        if ((await overlayCount()) > 0) await closeTopOverlay();
        const input = page.getByLabel('行动草稿').first();
        if (!(await input.count()) || !(await input.isVisible().catch(() => false))) {
            log('找不到输入框');
            writeFileSync(path.join(OUT, `buttons-no-input-${i + 1}.txt`), (await listButtons(page)).join('\n'), 'utf-8');
            break;
        }
        const text = turnInputs[i % turnInputs.length];
        const sendAt = Date.now();
        await input.fill(text);
        await page.waitForTimeout(300);
        const send = await visibleFirst(page.getByRole('button', { name: '发送', exact: true }));
        if (send) await send.click().catch(() => {}); else await page.keyboard.press('Enter');
        const reqBefore = aiReqs.length;
        const since = Math.max(latest.时间戳, sendAt - 1000);
        await page.waitForTimeout(6000);
        latest = await waitSaved(since, sendAt);
        const save = await dumpSave(`turn-${i + 1}`, latest.id);
        const history = Array.isArray(save.历史记录) ? save.历史记录 : [];
        const last = [...history].reverse().find((h) => h?.role === 'assistant') || {};
        turns.push({
            turn: i + 1,
            input: text,
            已落盘: latest.时间戳 > since,
            AI请求: aiReqs.length - reqBefore,
            耗时秒: Math.round((Date.now() - sendAt) / 1000),
            历史条数: history.length,
            末条含结构化正文: Boolean(last?.structuredResponse?.logs?.length)
        });
        log('回合完成', turns[turns.length - 1]);
        await page.screenshot({ path: path.join(OUT, `30-turn-${i + 1}.png`) });
        await page.waitForTimeout(2500);
    }

    const builtin = await readSetting(page, 'builtin_prompt_entries').catch(() => null);
    const enabledOpeningSlots = (Array.isArray(builtin?.entries) ? builtin.entries : (Array.isArray(builtin) ? builtin : []))
        .filter((e) => e && e.启用 !== false && /开局/.test(String(e.槽位ID || '')))
        .map((e) => e.槽位ID);
    const summary = {
        label: LABEL, topic: TOPIC, name: NAME, companion: COMPANION,
        channel: cred.channel, model: cred.model,
        aiRequests: aiReqs, consoleErrors: consoleErrors.slice(0, 40), enabledOpeningSlotOverrides: enabledOpeningSlots, turns,
        blockedCloudWrites: blockedWrites.length
    };
    writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1), 'utf-8');
    log('完成', { AI请求总数: aiReqs.length, consoleErrors: consoleErrors.length, 启用的开局槽位覆盖: enabledOpeningSlots, 拦截的云端写入: blockedWrites.length });
} catch (error) {
    log('异常', { error: String(error && error.message || error).slice(0, 300) });
    await page.screenshot({ path: path.join(OUT, '99-error.png') }).catch(() => {});
    writeFileSync(path.join(OUT, 'error-buttons.txt'), (await listButtons(page).catch(() => [])).join('\n'), 'utf-8');
    process.exitCode = 1;
} finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
}
