import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import { loadLocalTestSave } from './fixtures/load-local-test-save.mjs';

const 店小二引导 = '紧接着，店小二那带着颤抖与哭腔的赔笑声透过楼板微弱传上：';
const 店小二台词 = '“客官恕罪！楼下的仙爷们要挨个查房！”';
const 俞月荷台词 = '“别出声，先吹灯。”';
const raw = [
    '<正文>',
    '【旁白】楼下传来一阵杂乱的脚步声，火把的光从窗缝里扫过。',
    '【旁白】' + 店小二引导,
    '【旁白】' + 店小二台词,
    '【俞月荷】' + 俞月荷台词,
    '</正文>',
    '<短期记忆>店小二上楼传话示警，俞月荷低声让主角别出声。</短期记忆>'
].join('\n');

const 变量输出 = [
    '<说明>已为俞月荷建立亲密边界档案，并登记初夜与记忆档案。</说明>',
    '<命令>',
    'set gameState.社交[0].基准矜持度 = 70',
    'set gameState.社交[0].亲密边界档案.ASD基准值 = 55',
    'set gameState.社交[0].是否处女 = false',
    'push gameState.社交[0].记忆 = {"内容":"深夜客栈被万金商会查房","时间":"4219:09:17:子时"}',
    '</命令>'
].join('\n');

let server;
test.beforeAll(async () => {
    server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
});
test.afterAll(async () => { await server?.close(); });
test.use({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });

test('变量报告不再拦截亲密边界档案命令并保持紧凑排版，跨行引导对白拆出店小二', async ({ page }, testInfo) => {
    test.setTimeout(120000);
    const save = JSON.parse(readFileSync(new URL('./fixtures/desktop-compact-save.json', import.meta.url), 'utf8'));
    save.游戏设置 = {
        启用2_0剧情引擎: true,
        启用严格正文对白格式: false,
        启用行动选项: false,
        字数不足处理方式: '仅提示',
        启用酒馆预设模式: false
    };
    save.社交 = [{ id: 'npc-yu', 姓名: '俞月荷', 身份: '同行女侠', 是否在场: true, 性别: '女', 记忆: [] }];
    save.导演圣经 = {};
    save.历史记录 = [{ role: 'assistant', content: 'Structured Response', structuredResponse: { logs: [{ sender: '旁白', text: '四海客栈二楼，夜雨未歇。' }] } }];
    const site = 'http://127.0.0.1:' + server.httpServer.address().port;
    await loadLocalTestSave(page, site, save);

    const storyCalls = [];
    await page.route('**/v1/chat/completions', async route => {
        const { messages, model, stream } = route.request().postDataJSON();
        const prompt = messages.map((message) => message.content).join('\n');
        let content;
        if (model === 'variable') {
            content = 变量输出;
        } else if (prompt.includes('只输出合法 JSON（包裹在 <导演更新JSON>')) {
            content = '<导演更新JSON>{"主角变化":{},"动态重规划":{"需要重规划":false}}</导演更新JSON>';
        } else {
            storyCalls.push(model);
            content = raw;
        }
        const marker = prompt.match(/原样输出校验标记 (\[CTXCHK:[a-z0-9]+\])/u)?.[1];
        if (marker) content += '\n' + marker;
        const chunk = { choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] };
        await route.fulfill(stream
            ? { contentType: 'text/event-stream', body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n' }
            : { json: { choices: [{ message: { content } }] } });
    });

    const input = page.getByRole('textbox', { name: '行动草稿' });
    await input.fill('在房内压低声音，让俞月荷先别出声。');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect.poll(() => storyCalls.length).toBeGreaterThan(0);
    await expect(input).toBeEnabled({ timeout: 60000 });

    // 跨行冒号引导的裸引号台词在解析阶段就接回说话人：显示为店小二的角色气泡。
    await expect(page.locator('.chat-character-name')).toHaveText(['店小二', '俞月荷']);
    await expect(page.locator('[data-mobile-chat-bubble="true"]').nth(0)).toContainText('客官恕罪');
    await expect(page.locator('.narrator-renderer').filter({ hasText: 店小二台词 })).toHaveCount(0);

    // 变量生成报告：扁平路径被改写成嵌套路径并成功应用，不再出现“未登记”拦截。
    await page.getByTitle('查看变量生成记录').click();
    const report = page.locator('div').filter({ hasText: /^变量生成报告/ }).last();
    const reportPanel = page.getByText('Supplements（补充命令）').locator('..');
    await expect(reportPanel).toBeVisible();
    await expect(page.getByText('已拦截未登记变量命令')).toHaveCount(0);
    await expect(reportPanel.getByText('社交[0].亲密边界档案.基准矜持度')).toBeVisible();
    await expect(reportPanel.getByText('社交[0].亲密边界档案.ASD基准值')).toBeVisible();
    await expect(reportPanel.getByText('社交[0].是否处女')).toBeVisible();

    const box = await reportPanel.boundingBox();
    expect(box?.width).toBeGreaterThan(900);
    const panelStyle = await page.evaluate(() => {
        const header = Array.from(document.querySelectorAll('div')).find((node) => node.textContent?.trim() === '变量生成报告');
        const panel = header?.parentElement?.parentElement?.parentElement;
        if (!panel) return null;
        const computed = getComputedStyle(panel);
        return { width: panel.getBoundingClientRect().width, fontSize: computed.fontSize };
    });
    expect(panelStyle?.fontSize).toBe('13px');

    const path = testInfo.outputPath('variable-report.png');
    await page.screenshot({ path });
    await testInfo.attach('variable-report', { path, contentType: 'image/png' });
});
