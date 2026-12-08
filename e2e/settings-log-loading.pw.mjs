import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import { loadLocalTestSave } from './fixtures/load-local-test-save.mjs';

const save = JSON.parse(readFileSync(new URL('./fixtures/desktop-compact-save.json', import.meta.url), 'utf8'));
const draft = '先问店家附近的渡口。';
const diagnostic = '测试日志：查找渡口';
let site = process.env.E2E_BASE_URL;
let server;

test.beforeAll(async () => {
    if (site) return;
    server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    site = 'http://127.0.0.1:' + server.httpServer.address().port;
});
test.afterAll(async () => { await server?.close(); });
test.use({ serviceWorkers: 'block' });

for (const mobile of [false, true]) {
    test(`${mobile ? '手机断网' : '桌面旧脚本返回首页'}时，白天模式仍可打开运行日志并保留当前对局`, async ({ page }) => {
        await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 });
        // 节省流量时应用不会提前下载设置面板，让这次点击走首次打开路径。
        await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
        await loadLocalTestSave(page, site, save);
        const input = page.getByPlaceholder('输入你的行动...').filter({ visible: true });
        await input.fill(draft);
        await page.evaluate(message => console.info(message), diagnostic);
        const unavailableScript = mobile
            ? route => route.abort('internetdisconnected')
            : route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>墨染江湖</title>' });
        await page.route('**/assets/LogViewer-*.js', unavailableScript);
        await page.getByRole('button', { name: /设置$/ }).first().click();

        if (!mobile) await page.getByRole('button', { name: '数据与排查' }).click();
        const tab = page.getByRole('button', { name: mobile ? '日志' : '运行日志', exact: true });
        await expect(tab).toBeVisible();
        // 设置已经打开，此时所有尚未取回的脚本都不可用。
        await page.route('**/assets/*.js', unavailableScript);
        await tab.click();

        await expect(page.getByRole('heading', { name: '运行日志' })).toBeVisible();
        const search = page.getByPlaceholder('搜索日志内容 / 错误 / 接口 / 存档').filter({ visible: true });
        await search.fill(diagnostic);
        await expect(page.getByText(diagnostic, { exact: true }).filter({ visible: true })).toHaveCount(1);
        if (mobile) await page.getByTitle('关闭', { exact: true }).click();
        else await page.getByRole('button', { name: '关闭设置' }).click();
        await expect(input).toHaveValue(draft);
    });
}
