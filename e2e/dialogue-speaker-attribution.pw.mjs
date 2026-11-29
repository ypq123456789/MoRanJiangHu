import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import { loadLocalTestSave } from './fixtures/load-local-test-save.mjs';

const name = '宁中则';
const greeting = '外头风硬，手脚怕是冻僵了。海少东家既要核验那几只回镖的封漆，不如随我先到山门侧厢的暖厅里烤烤炭火、喝口热屠苏酒，顺便也松快松快一路风尘。';
const action = '宁中则说着，眼波流转着落回你脸上，微微侧身让出一条通往山门石阶的道来，语气平静坦然得就像再寻常不过的待客之道';
const reply = '至于这外头的货车，留着小苑和苏姑娘一道清点搬进前院库房便成。';
const comment = '依据Prism_Deep要求：停在角色刚说完邀请话语、让出路口的瞬间，不代写主角反应与决定，直接交给玩家续接';
const raw = [
    '<正文>', '【宁中则】“' + greeting + '”', '', action + '，“' + reply + '”<!-- ' + comment + ' -->',
    '</正文>', '<短期记忆>宁中则安排清点货车并邀请客人进门。</短期记忆>'
].join('\n');

async function expectDialogue(page, spoken) {
    const bubbles = page.locator('[data-mobile-chat-bubble="true"]');
    await expect(page.locator('.chat-character-name')).toHaveText([name, name]);
    await expect(bubbles.nth(0)).toContainText(greeting);
    await expect(bubbles.nth(1)).toContainText(spoken);
    await expect(bubbles.nth(1)).not.toContainText('微微侧身让出');
    await expect(page.locator('.narrator-renderer').filter({ hasText: action })).toBeVisible();
    await expect(page.locator('.narrator-renderer').filter({ hasText: spoken })).toHaveCount(0);
    await expect(page.getByText(comment, { exact: false })).toHaveCount(0);
}

async function captureDialogue(page, testInfo, name) {
    await page.locator('[data-mobile-chat-bubble="true"]').last().scrollIntoViewIfNeeded();
    const path = testInfo.outputPath(name + '.png');
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: 'image/png' });
}

let server;
test.beforeAll(async () => {
    server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
});
test.afterAll(async () => { await server?.close(); });
test.use({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });

test('发送和编辑重解析均保留宁中则的原话，叙述与模型注释不会成为角色', async ({ page }, testInfo) => {
    test.setTimeout(80000);
    const save = JSON.parse(readFileSync(new URL('./fixtures/desktop-compact-save.json', import.meta.url), 'utf8'));
    save.游戏设置 = { 启用2_0剧情引擎: true, 启用严格正文对白格式: true, 启用行动选项: false, 字数不足处理方式: '仅提示' };
    save.社交 = [{ id: 'npc-ning', 姓名: name, 身份: '华山掌门夫人', 是否在场: true, 性别: '女', 记忆: [] }];
    save.导演圣经 = {};
    save.历史记录 = [{ role: 'assistant', content: 'Structured Response', structuredResponse: { logs: [{ sender: '旁白', text: '山门外停着一辆马车。' }] } }];
    const site = 'http://127.0.0.1:' + server.httpServer.address().port;
    await loadLocalTestSave(page, site, save);
    let storyCalls = 0;
    await page.route('**/v1/chat/completions', async route => {
        const { messages, model, stream } = route.request().postDataJSON();
        const prompt = messages.map(message => message.content).join('\n');
        let content;
        if (model === 'variable') content = '<说明>人物已登记。</说明><命令>无</命令>';
        else if (prompt.includes('只输出合法 JSON（包裹在 <导演更新JSON>')) {
            content = '<导演更新JSON>{"主角变化":{},"动态重规划":{"需要重规划":false}}</导演更新JSON>';
        } else {
            storyCalls++;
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
    await input.fill('向宁中则拱手，询问货车该运往哪里。');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect.poll(() => storyCalls).toBeGreaterThan(0);
    await expect(input).toBeEnabled({ timeout: 20000 });
    await expectDialogue(page, reply);
    const editorButton = page.getByTitle('查看/编辑原文', { exact: true }).last();
    await editorButton.click();
    const editor = page.locator('textarea.h-96');
    await expect(editor).toHaveValue(new RegExp(comment));
    const edited = reply.replace('前院库房', '西厢库房');
    await editor.fill((await editor.inputValue()).replace(reply, edited));
    await page.getByRole('button', { name: '保存并重解析' }).click();
    await expect(editor).toHaveCount(0, { timeout: 20000 });
    await expectDialogue(page, edited);
    expect(storyCalls).toBe(1);
    await expect(page.locator('[data-mobile-chat-bubble="true"]').filter({ hasText: reply })).toHaveCount(0);
    await captureDialogue(page, testInfo, 'desktop-day-dialogue');
    await page.getByRole('button', { name: /^(江湖谱|社交)$/ }).first().click();
    const cards = page.locator('.social-roster-card');
    await expect(cards).toHaveCount(1);
    await expect(cards.getByText(name, { exact: true })).toBeVisible();
    await expect(cards.getByText(/^微微$/)).toHaveCount(0);
    await page.getByTitle('关闭', { exact: true }).click();
    const migrationNotice = page.locator('div.fixed').filter({
        has: page.getByText('旧存档正在转换为新谱系', { exact: true })
    });
    await page.addLocatorHandler(migrationNotice, notice => notice.getByRole('button', { name: '关闭', exact: true }).click());
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
    for (const label of ['不再显示重roll提示', '收起顶部信息栏', '收起功能栏']) {
        const button = page.getByRole('button', { name: label, exact: true });
        if (await button.isVisible()) await button.click();
    }
    await expectDialogue(page, edited);
    await captureDialogue(page, testInfo, 'mobile-day-dialogue');
});
