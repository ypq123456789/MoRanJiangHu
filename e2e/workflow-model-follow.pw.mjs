import { expect, test } from '@playwright/test';

const site = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
const mainConfig = (id, 名称, model) => ({
    id, 名称, model, 供应商: 'openai_compatible', baseUrl: 'https://example.invalid/v1', apiKey: 'mock'
});

async function openModelTab(page, name, independent = false) {
    const group = page.getByRole('button', { name: '模型与接口', exact: true });
    if (await group.getAttribute('aria-expanded') !== 'true') await group.click();
    if (independent) {
        const drawer = page.getByRole('button', { name: /各环节独立模型/ });
        if (await drawer.getAttribute('aria-expanded') !== 'true') await drawer.click();
    }
    await page.getByRole('button', { name, exact: true }).click();
}

function stageModelInput(page, stage) {
    return page.getByText(stage + '使用模型', { exact: true }).locator('..').getByRole('textbox');
}

// put 已成功仍可能中止整个事务；用浏览器实际的事务回滚覆盖这个时间窗口。
async function abortNextConfigWrite(page) {
    await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
            const request = put.apply(this, args);
            if (this.name === 'settings' && args[0]?.key === 'api_settings') {
                IDBObjectStore.prototype.put = put;
                request.addEventListener('success', () => this.transaction.abort(), { once: true });
            }
            return request;
        };
    });
}

test('生成流程图一键套用后，主接口换渠道和模型会同步至各阶段，手改过的阶段保持独立', async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(site + '/?skipReleaseNotes=1');
    await expect(page.getByRole('button', { name: '设置', exact: true })).toBeVisible();
    const apiConfig = {
        activeConfigId: 'a',
        configs: [mainConfig('a', '测试甲', 'story-a'), mainConfig('b', '测试乙', 'story-b')],
        功能模型占位: {
            主剧情使用模型: 'story-a',
            变量计算独立模型开关: true, 变量计算使用模型: 'old-variable',
            地图生成功能启用: true, 地图自动更新独立模型开关: true, 地图自动更新使用模型: 'old-map',
            文章优化独立模型开关: true, 文章优化使用模型: 'old-polish'
        }
    };
    await page.evaluate(async config => {
        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('WuxiaGameDB');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put({ key: 'api_settings', value: config });
        tx.objectStore('settings').put({ key: 'app_theme', value: 'day' });
        await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
        db.close();
    }, apiConfig);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await openModelTab(page, '生成流程图');
    const apply = page.getByRole('button', { name: '一键套用主剧情模型' });
    await abortNextConfigWrite(page);
    await apply.click();
    await expect(page.getByText(/套用失败.*保存到本地/)).toBeVisible();
    await apply.click();
    await expect(page.getByText(/以后更换主剧情模型或渠道时/)).toBeVisible();

    await openModelTab(page, '文章优化', true);
    const polish = stageModelInput(page, '文章优化');
    await expect(polish).toHaveValue('story-a');
    await polish.fill('custom-polish');
    await page.getByRole('button', { name: '保存设置', exact: true }).click();
    await openModelTab(page, '接口连接');
    await page.getByRole('button', { name: /^测试乙/ }).click();
    const main = page.getByRole('textbox', { name: '可直接手动输入模型名称', exact: true });
    await expect(main).toHaveValue('story-b');
    await main.fill('story-b-edited');
    const save = page.getByRole('button', { name: '保存配置', exact: true });
    await abortNextConfigWrite(page);
    await save.click();
    await expect(page.getByRole('alert').filter({ hasText: '接口配置保存到本地失败' })).toBeVisible();
    await expect(page.getByRole('button', { name: /配置已保存/ })).toHaveCount(0);
    await save.click();
    await expect(page.getByRole('button', { name: /配置已保存/ })).toBeVisible();

    // 强制从 IndexedDB 重载，避免只验证了内存或本地镜像。
    await page.evaluate(() => localStorage.removeItem('moranjianghu.apiConfig.localMirror.v1'));
    await page.reload();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    for (const [tab, stage] of [['变量生成', '变量生成'], ['地图生成', '每回合地图更新']]) {
        await openModelTab(page, tab, true);
        await expect(stageModelInput(page, stage)).toHaveValue('story-b-edited');
        const channel = page.getByText(stage + '渠道', { exact: true }).locator('..').getByRole('button');
        await expect(channel).toHaveText('测试乙 · story-b-edited');
    }
    await openModelTab(page, '文章优化', true);
    await expect(stageModelInput(page, '文章优化')).toHaveValue('custom-polish');
    await expect(page.getByRole('button', { name: '测试甲 · story-a', exact: true })).toBeVisible();
});
