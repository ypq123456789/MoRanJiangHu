// 真实生产构建 + 应用根部 + 开局工作流；只 mock HTTP 模型传输，不替换组件/hook。
// 先由调用者构建并提供预览：E2E_BASE_URL=http://127.0.0.1:4173 node e2e/opening-stage-failure.pw.mjs
// Chromium 可用 CHROMIUM_EXECUTABLE_PATH 或 PLAYWRIGHT_BROWSERS_PATH 指定。
// 若浏览器驱动默认固定焦点，E2E_CHROMIUM_DRIVER 可指向禁用该默认行为的本地 Playwright core 副本；
// E2E_REQUIRE_VISIBILITY=1 时必须看到真实 hidden → visible 序列。
import { chromium as defaultChromium, expect } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const chromium = process.env.E2E_CHROMIUM_DRIVER
    ? (await import(pathToFileURL(resolve(process.env.E2E_CHROMIUM_DRIVER)).href)).chromium : defaultChromium;

const site = (process.env.E2E_BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const output = resolve(process.env.E2E_OUTPUT_DIR || '.tmp-e2e-out/opening-stage-failure');
mkdirSync(output, { recursive: true });
const localChrome = resolve('.tmp-playwright/chromium-1217/chrome-linux64/chrome');
const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync(localChrome) ? localChrome : undefined);
const browser = await chromium.launch({ executablePath, headless: process.env.E2E_HEADED !== '1', args: ['--disable-dev-shm-usage'], env: {
    ...process.env, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || resolve('.tmp-chromium-config'),
    XDG_CACHE_HOME: process.env.XDG_CACHE_HOME || resolve('.tmp-chromium-cache')
} });
const reports = [];
const body = '晨光照进江南渡口，河面薄雾渐渐散去。贺闻渡扶着青石栏杆，听见远处传来船桨声。岸边的茶棚已经升起炊烟，船客各自整理行囊，挑夫沿着湿润的石阶缓缓走来。韩泊川将一块新批腰牌交到贺闻渡手中，约好稍后同行。'.repeat(12);
const rawStory = `<正文>\n【旁白】${body}\n</正文>\n<变量规划>贺闻渡在渡口得到腰牌与银两，结识船客。</变量规划>\n<短期记忆>贺闻渡抵达渡口。</短期记忆>`;
const variableReply = commands => `<说明>开局初始化</说明><命令>${JSON.stringify(commands)}</命令>`;
const batch = which => [
    { action: 'push', key: '社交', value: { id: `NPC-${which}`, 姓名: which === 'old' ? '蒋柯宁' : '韩泊川', 性别: '男', 身份: '船客', 是否在场: true } },
    { action: 'push', key: '角色.物品列表', value: { ID: `ITEM-${which}`, 名称: which === 'old' ? '旧批腰牌' : '新批腰牌', 类型: '杂物', 堆叠数量: 1 } },
    // 实体货币优先于金钱别名，使用经验字段检查非幂等加法确实只结算一次。
    { action: 'add', key: '角色.当前经验', value: which === 'old' ? 7 : 3 }
];
const invalid = [...batch('old'), { action: 'push', key: '任务列表', value: { ID: 'invalid-task', 名称: '奖励占位任务', 描述: '将腰牌送至渡口', 状态: '进行中', 奖励描述: ['奖励待定'] } }];
const repairScenarioReply = '<!-- GLM 思考中的示例，不可当成正式命令：<命令>add 角色.当前经验 = 81</命令> -->\n' + variableReply(invalid.slice(1));
const worldReply = '<世界观>江南九州以渡口商路连接。普通船客使用银子和铜钱交易，官府与商行维护沿岸秩序。故事围绕渡口人物与腰牌展开，世界时间独立于现实日期。</世界观><世界基底>{"地图层级":[],"势力列表":[{"ID":"FACTION-E2E","名称":"渡口商行","主角声望":0}]}</世界基底>';
const preset = {
    id: 'opening_failure_e2e', 名称: '失败决策浏览器验收', 简介: '隔离测试数据，无外部模型调用',
    worldConfig: { worldName: '江南渡口', worldSize: '弹丸之地', dynastySetting: '架空江湖', sectDensity: '稀少', difficulty: 'normal', manualWorldPrompt: '', manualRealmPrompt: '' },
    character: { 姓名: '贺闻渡', 性别: '男', 年龄: 20, 出生月: 1, 出生日: 1, 外貌: '青衫旅人', 性格: '沉稳', 属性: { 力量: 5, 敏捷: 5, 体质: 5, 根骨: 5, 悟性: 5, 福源: 5 }, 背景名称: '江湖游侠', 天赋名称列表: [] },
    openingConfig: { 配置约束启用: true, 题材模式: '武侠', 开局生成门派: false, 开局生成同门: false, 初始伙伴: { enabled: false }, 同人融合: { enabled: false } },
    openingStreaming: false, openingExtraRequirement: '固定从渡口晨景开局，保留正文。'
};

async function readSaves(page) {
    return page.evaluate(async () => {
        const db = await new Promise((yes, no) => { const r = indexedDB.open('WuxiaGameDB'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
        try { return await new Promise((yes, no) => { const r = db.transaction('saves').objectStore('saves').getAll(); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }); }
        finally { db.close(); }
    });
}

async function prepare(page, theme, parallel) {
    await page.addInitScript(() => {
        localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10));
        window.__openingE2EVisibility = [];
        document.addEventListener('visibilitychange', () => window.__openingE2EVisibility.push(document.visibilityState));
    });
    await page.goto(site + '/?skipReleaseNotes=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await expect(page.getByRole('button', { name: '设置', exact: true })).toBeVisible({ timeout: 30000 });
    await page.evaluate(async ({ theme, parallel, preset }) => {
        const channel = (id, model) => ({ id, 名称: `HTTP模拟-${id}`, 供应商: 'openai_compatible', 协议覆盖: 'openai', baseUrl: `${location.origin}/e2e-model/${id}/v1`, apiKey: 'mock-only', model, maxTokens: 8192 });
        const api = { activeConfigId: 'main', configs: [channel('main', 'opening-story'), channel('variable', 'opening-variable'), channel('polish', 'opening-polish')], 功能模型占位: {
            主剧情使用模型: 'opening-story', 变量生成模式: 'single', 变量计算独立模型开关: true, 变量计算渠道ID: 'variable', 变量计算使用模型: 'opening-variable', 变量计算非流式输出: true,
            文章优化独立模型开关: parallel, 文章优化渠道ID: 'polish', 文章优化使用模型: parallel ? 'opening-polish' : '', 文章优化非流式输出: true,
            世界演变功能启用: false, 规划分析功能启用: false, 地图生成功能启用: false, 文生图功能启用: false, 省次数模式启用: false
        } };
        localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(api));
        const db = await new Promise((yes, no) => { const r = indexedDB.open('WuxiaGameDB'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
        const tx = db.transaction('settings', 'readwrite'), store = tx.objectStore('settings');
        for (const [key, value] of Object.entries({ api_settings: api, app_theme: theme, new_game_custom_start_presets: [preset], natural_prose_settings: { enabled: false }, game_settings: {
            启用2_0剧情引擎: false, 启用修炼体系: false, 启用饱腹口渴系统: false, 启用非流式输出: true, 启用自动重试: false,
            启用COT伪装注入: false, 启用行动选项: false, 启用严格正文对白格式: false, 字数要求: 300, 字数不足处理方式: '仅提示', 启用酒馆预设模式: false
        } })) store.put({ key, value });
        await new Promise((yes, no) => { tx.oncomplete = yes; tx.onerror = () => no(tx.error); }); db.close();
    }, { theme, parallel, preset });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const releaseClose = page.getByRole('button', { name: '关闭更新日志', exact: true });
    if (await releaseClose.isVisible()) await releaseClose.click();
    await page.getByRole('button', { name: '本地游玩', exact: true }).click();
    await page.getByRole('button', { name: /^(踏入江湖|新的江湖|初入江湖)$/ }).click();
    const card = page.getByText('失败决策浏览器验收', { exact: true }).locator('..').locator('..');
    await card.getByRole('button', { name: '以此方案开局', exact: true }).click();
    const fallback = page.getByRole('button', { name: '继续开局', exact: true });
    if (await fallback.isVisible()) await fallback.click();
    await page.getByRole('button', { name: '开始生成', exact: true }).click();
}

async function serveMock(context, calls, parallel, beforeFailures = Promise.resolve(), repairMode) {
    let main = 0, full = 0;
    await context.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname.includes('/e2e-model/')) {
            const payload = request.postDataJSON(), prompt = payload.messages.map(message => message.content).join('\n');
            const stage = url.pathname.split('/e2e-model/')[1].split('/')[0];
            const repair = /只补写第\s+[\d、]+\s+条/u.test(prompt);
            const kind = stage === 'main' ? (++main === 1 ? 'world' : 'story') : stage === 'polish' ? 'polish' : repair ? 'repair' : 'full';
            const entry = { kind, payload, at: Date.now() }; calls.push(entry);
            console.log(`[mock] ${kind} #${calls.length}`);
            if (kind === 'polish' || kind === 'full') await beforeFailures;
            if (kind === 'repair' && repairMode) {
                const roles = payload.messages.map(message => message.role);
                if (roles.some((role, index) => role === 'assistant' && roles[index - 1] === 'assistant')) {
                    await route.fulfill({ status: 400, json: { error: { message: 'Messages must alternate roles' } } });
                    return;
                }
                const empty = repairMode === 'retry' && calls.filter(call => call.kind === 'repair').length === 1;
                const repairs = prompt.match(/只补写第 ([\d、]+) 条/u)[1].split('、').map(index => ({ index: Number(index), commands: [] }));
                const marker = payload.messages.at(-1).content.match(/原样输出校验标记 (\[CTXCHK:[a-z0-9]+\])/u)?.[1];
                await route.fulfill({ json: { choices: [{ message: empty ? { content: null, reasoning_content: '只模拟思考' }
                    : { content: JSON.stringify({ repairs }) + (marker ? `\n${marker}` : '') }, finish_reason: empty ? 'length' : 'stop' }] } });
                return;
            }
            if (kind === 'polish' || kind === 'repair') {
                if (parallel && kind === 'repair') await expect.poll(() => calls.filter(call => call.kind === 'polish').length).toBeGreaterThan(0);
                await route.fulfill({ status: 400, json: { error: { message: kind === 'repair' ? 'E2E 补写模拟失败' : 'E2E 文章优化模拟失败，错误详情仅供本地浏览器验收。\n'.repeat(50), type: 'invalid_request_error' } } });
                return;
            }
            let content = kind === 'world' ? worldReply : kind === 'story' ? rawStory
                : ++full === 1 ? (repairMode ? repairScenarioReply : variableReply(invalid)) : variableReply(batch('new'));
            const marker = prompt.match(/原样输出校验标记 (\[CTXCHK:[a-z0-9]+\])/u)?.[1];
            if (marker) content += '\n' + marker;
            await route.fulfill(payload.stream
                ? { contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n' }
                : { json: { choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 100 } } });
            return;
        }
        if (url.origin === site && !url.pathname.startsWith('/api/')) await route.continue();
        else await route.abort();
    });
    await context.routeWebSocket('**/*', () => {});
}

async function assertPendingAndFocus(page, context, calls) {
    const dialog = page.getByRole('dialog', { name: /开局.*失败/ });
    await expect(dialog).toBeVisible();
    const initialCalls = calls.length, name = await dialog.getAttribute('aria-labelledby');
    await expect(page.locator(`[id="${name}"]`)).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.mouse.click(4, 4);
    await expect(dialog).toBeVisible();
    // 真正建立并前置另一个标签页，记录浏览器 visibilitychange，避免仅派发合成事件。
    const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
    await other.waitForTimeout(300);
    await page.bringToFront(); await other.close();
    await page.waitForTimeout(1000);
    await expect(dialog).toBeVisible(); expect(calls.length).toBe(initialCalls);
    expect(await readSaves(page)).toHaveLength(0);
    for (let i = 0; i < 9; i++) {
        await page.keyboard.press(i % 2 ? 'Shift+Tab' : 'Tab');
        expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
    }
    const visibility = await page.evaluate(() => window.__openingE2EVisibility);
    console.log('[visibility]', JSON.stringify(visibility));
    if (process.env.E2E_REQUIRE_VISIBILITY === '1' || visibility.length) {
        expect(visibility).toContain('hidden');
        expect(visibility.at(-1)).toBe('visible');
    } else {
        console.warn('当前驱动没有产生真实 visibilitychange；切换后的等待检查通过，后台状态验收未执行。');
    }
    return visibility;
}

async function checkAppearance(page, mobile) {
    const dialog = page.locator('.opening-stage-failure');
    const geometry = await dialog.evaluate(node => {
        const r = node.getBoundingClientRect(), c = getComputedStyle(node);
        return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, background: c.backgroundColor, color: c.color, width: innerWidth, height: innerHeight,
            columns: getComputedStyle(node.querySelector('.opening-stage-failure-actions')).gridTemplateColumns,
            errorOverflow: getComputedStyle(node.querySelector('.opening-stage-failure-error')).overflowY,
            lastButtonBottom: [...node.querySelectorAll('button')].at(-1).getBoundingClientRect().bottom,
            errorScrollable: node.querySelector('.opening-stage-failure-error').scrollHeight > node.querySelector('.opening-stage-failure-error').clientHeight };
    });
    expect(geometry.x).toBeGreaterThanOrEqual(0); expect(geometry.y).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.width); expect(geometry.bottom).toBeLessThanOrEqual(geometry.height);
    expect(geometry.lastButtonBottom).toBeLessThanOrEqual(geometry.height);
    expect(geometry.background).not.toBe(geometry.color); expect(geometry.errorOverflow).toBe('auto');
    if (mobile) expect(geometry.columns.trim().split(' ')).toHaveLength(1);
    return geometry;
}

async function runScenario(theme, mobile) {
    const label = `${mobile ? 'mobile' : 'desktop'}-${theme}`;
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 }, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    const calls = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await serveMock(context, calls, true);
    try {
        await prepare(page, theme, true);
        await expect.poll(() => calls.filter(call => call.kind === 'repair').length, { timeout: 60000 }).toBe(1);
        let dialog = page.getByRole('dialog', { name: /开局.*失败/ });
        await expect(dialog).toBeVisible();
        const firstTitle = await dialog.getByRole('heading').innerText();
        const visibility = await assertPendingAndFocus(page, context, calls);
        const firstGeometry = await checkAppearance(page, mobile);
        if (firstTitle.includes('文章优化')) expect(firstGeometry.errorScrollable).toBe(true);
        await page.screenshot({ path: resolve(output, `${label}-parallel-first.png`), fullPage: true });
        // 两个并行失败均已返回；一项 skip 不得替另一项作答。
        if (firstTitle.includes('文章优化')) {
            await dialog.getByRole('button', { name: '跳过', exact: true }).click();
            dialog = page.getByRole('dialog', { name: '开局变量补写失败', exact: true });
            await expect(dialog).toBeVisible();
        } else {
            await expect(dialog).toHaveAccessibleName('开局变量补写失败');
        }
        await expect(dialog.getByRole('button', { name: '全量重 Roll 变量', exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: '重试补写', exact: true }).click();
        await expect.poll(() => calls.filter(call => call.kind === 'repair').length).toBe(2);
        const queuedPolish = page.getByRole('dialog', { name: '开局文章优化失败', exact: true });
        if (await queuedPolish.isVisible()) await queuedPolish.getByRole('button', { name: '跳过', exact: true }).click();
        dialog = page.getByRole('dialog', { name: '开局变量补写失败', exact: true });
        await expect(dialog).toBeVisible(); expect(calls.filter(call => call.kind === 'full')).toHaveLength(1);
        expect(await readSaves(page)).toHaveLength(0);
        const repairGeometry = await checkAppearance(page, mobile);
        await page.screenshot({ path: resolve(output, `${label}-repair.png`), fullPage: true });
        await dialog.getByRole('button', { name: '全量重 Roll 变量', exact: true }).dblclick({ delay: 10 }).catch(async error => {
            // 首击同步卸载弹窗时 dblclick 无法再定位；只允许这一种完成后的定位失败。
            if (await page.getByRole('dialog', { name: '开局变量补写失败', exact: true }).count()) throw error;
        });
        await expect.poll(() => calls.filter(call => call.kind === 'full').length).toBe(2);
        if (await queuedPolish.isVisible()) await queuedPolish.getByRole('button', { name: '跳过', exact: true }).click();
        await expect.poll(async () => (await readSaves(page)).length, { timeout: 30000 }).toBeGreaterThan(0);
        await expect(page.getByRole('dialog', { name: /开局.*失败/ })).toHaveCount(0);
        const saved = (await readSaves(page)).sort((a, b) => (b.时间戳 || 0) - (a.时间戳 || 0))[0];
        const role = saved.角色数据, social = saved.社交 || [], history = saved.历史记录 || [];
        writeFileSync(resolve(output, `${label}-saved.json`), JSON.stringify(saved, null, 2));
        expect(social.filter(npc => npc.id === 'NPC-new')).toHaveLength(1); expect(social.some(npc => npc.id === 'NPC-old')).toBe(false);
        // 物品规范化会重新分配 ID；按本次专用名称验证最终数量。
        expect(role.物品列表.filter(item => item.名称 === '新批腰牌')).toHaveLength(1); expect(role.物品列表.some(item => item.名称 === '旧批腰牌')).toBe(false);
        expect(role.当前经验).toBe(3);
        const response = history.find(item => item.structuredResponse)?.structuredResponse;
        expect(response.logs.map(log => log.text).join('')).toBe(body);
        expect(response.tavern_commands.filter(command => command.action === 'add' && command.key.endsWith('角色.当前经验'))).toHaveLength(1);
        const fullCalls = calls.filter(call => call.kind === 'full');
        // 传输层每次为超长消息追加独立完整性探针；忽略探针随机编号，仍核对其余全部内容。
        const comparableMessages = call => call.payload.messages.map(message => ({ ...message,
            content: message.content.replace(/(原样输出校验标记 \[CTXCHK:)[a-z0-9]+(\])/gu, '$1标签$2') }));
        expect(JSON.stringify(comparableMessages(fullCalls[1])) === JSON.stringify(comparableMessages(fullCalls[0])), '两次完整请求的变量上下文应保持一致').toBe(true);
        expect(calls.filter(call => call.kind === 'world')).toHaveLength(1); expect(calls.filter(call => call.kind === 'story')).toHaveLength(1);
        expect(calls.filter(call => call.kind === 'polish')).toHaveLength(1);
        await page.screenshot({ path: resolve(output, `${label}-done.png`), fullPage: true });
        reports.push({ label, result: 'PASS', layer: 'production-app-root-and-real-opening-workflow', firstTitle, visibility, firstGeometry, repairGeometry, requestKinds: calls.map(call => call.kind), newNpcCount: 1, newItemCount: 1, unchangedBody: true, equalFullMessages: true, errors });
        console.log(`[PASS] ${label}`);
    } catch (error) {
        await page.screenshot({ path: resolve(output, `${label}-failure.png`), fullPage: true }).catch(() => {});
        writeFileSync(resolve(output, `${label}-diagnostic.json`), JSON.stringify({ error: error.stack, calls: calls.map(call => ({ kind: call.kind, promptTail: call.payload.messages.at(-1)?.content?.slice(-2000) })), text: await page.locator('body').innerText().catch(() => ''), errors }, null, 2));
        throw error;
    } finally { await context.close(); }
}

async function runRepairRequestScenario(repairMode, mobile) {
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 }, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    const calls = [];
    const label = `repair-request-${repairMode}`;
    await serveMock(context, calls, false, Promise.resolve(), repairMode);
    try {
        await prepare(page, 'day', false);
        if (repairMode === 'retry') {
            const dialog = page.getByRole('dialog', { name: '开局变量补写失败', exact: true });
            await expect(dialog).toContainText('未返回可校验的补写文本');
            await expect(dialog).toContainText('长度上限');
            await expect(dialog).toContainText('重试将改用独立补写请求，仍保留完整背景与首轮回答');
            expect(calls.filter(call => call.kind === 'repair')).toHaveLength(1);
            expect(await readSaves(page)).toHaveLength(0);
            await dialog.getByRole('button', { name: '重试补写', exact: true }).click();
        }
        await expect.poll(async () => (await readSaves(page)).length, { timeout: 30000 }).toBeGreaterThan(0);
        await expect(page.getByRole('dialog', { name: '开局变量补写失败', exact: true })).toHaveCount(0);
        const [saved] = (await readSaves(page)).sort((a, b) => (b.时间戳 || 0) - (a.时间戳 || 0));
        expect(saved.角色数据.当前经验).toBe(7);
        expect(saved.角色数据.物品列表.filter(item => item.名称 === '旧批腰牌')).toHaveLength(1);
        expect(saved.任务列表?.some(item => item.ID === 'invalid-task') ?? false).toBe(false);
        expect(saved.历史记录.find(item => item.structuredResponse)?.structuredResponse.logs.map(log => log.text).join('')).toBe(body);
        expect(calls.map(call => call.kind)).toEqual(['world', 'story', 'full', 'repair', ...(repairMode === 'retry' ? ['repair'] : [])]);
        const [firstRepair, standaloneRetry] = calls.filter(call => call.kind === 'repair');
        for (const { payload } of [firstRepair, standaloneRetry].filter(Boolean)) {
            const user = payload.messages.at(-1);
            expect(user.role).toBe('user');
            expect(user.content).toMatch(/^【开局变量补写反馈】/u);
            for (const marker of ['只补写第', '奖励待定', '晨光照进江南渡口', '贺闻渡在渡口得到腰牌与银两', '{"repairs":[']) expect(user.content).toContain(marker);
        }
        const firstMessages = calls.find(call => call.kind === 'full').payload.messages;
        const expectedPrefix = firstMessages.slice();
        while (expectedPrefix.at(-1)?.role === 'assistant') expectedPrefix.pop();
        // 实际首轮长请求曾因 128k 推测阈值走丢上下文；现在必须发出完整对话。
        const firstChars = firstMessages.reduce((count, message) => count + message.content.length, 0);
        expect(firstChars).toBeGreaterThan(128000);
        expect(JSON.stringify(firstRepair.payload.messages.slice(0, -2)) === JSON.stringify(expectedPrefix), '补写续接需保留首轮背景').toBe(true);
        const originalReply = repairScenarioReply;
        expect(firstRepair.payload.messages.at(-2)).toEqual({ role: 'assistant', content: originalReply });
        if (standaloneRetry) {
            expect(standaloneRetry.payload.messages.map(message => message.role)).toEqual(['system', 'user']);
            const reference = JSON.parse(standaloneRetry.payload.messages.at(-1).content.split('\n').find(line => line.startsWith('{"首轮请求消息":')));
            const withoutTransportProbe = messages => messages.map(({ role, content }) => ({ role,
                content: content.replace(/\n上下文校验：本次请求包含 \d+ 条消息约 \d+ 字符。请在最终响应末尾原样输出校验标记 \[CTXCHK:[a-z0-9]+\]。$/u, '') }));
            expect(JSON.stringify(reference.首轮请求消息) === JSON.stringify(withoutTransportProbe(firstMessages)), '切到独立补写也必须原样保留首轮背景').toBe(true);
            expect(reference.首轮AI完整回答).toBe(originalReply);
        }
        reports.push({ label, result: 'PASS', requestKinds: calls.map(call => call.kind), firstChars, retainsFullContext: true });
        console.log(`[PASS] ${label}`);
    } finally { await context.close(); }
}

try {
    if (process.env.E2E_REPAIR_REQUEST === '1') {
        await runRepairRequestScenario('success', false);
        await runRepairRequestScenario('retry', true);
    } else {
        const modes = process.env.E2E_QUICK === '1' ? [['day', false]] : [['day', false], ['ink', false], ['day', true], ['ink', true]];
        for (const [theme, mobile] of modes) await runScenario(theme, mobile);
    }
    writeFileSync(resolve(output, 'report.json'), JSON.stringify(reports, null, 2));
    console.log(JSON.stringify(reports.map(({ label, result, requestKinds, visibility }) => ({ label, result, requestKinds, visibility })), null, 2));
} finally { await browser.close(); }
