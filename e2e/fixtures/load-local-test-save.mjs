import { expect } from '@playwright/test';

export async function loadLocalTestSave(page, site, save) {
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        return url.origin === site && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
    await page.routeWebSocket('**/*', () => {});
    await page.addInitScript(() => localStorage.setItem('moranjianghu.releaseNotesSuppressDate', new Date().toISOString().slice(0, 10)));
    await page.goto(site + '/?skipReleaseNotes=1');
    await expect(page.getByRole('button', { name: '设置', exact: true })).toBeVisible();
    await page.evaluate(async save => {
        const api = { activeConfigId: 'local', configs: [{ id: 'local', 名称: '模拟模型', 供应商: 'openai_compatible', 协议覆盖: 'openai',
            baseUrl: location.origin + '/v1', apiKey: 'mock', model: 'story' }],
            功能模型占位: { 主剧情使用模型: 'story', 变量计算独立模型开关: true, 变量计算使用模型: 'variable', 地图生成功能启用: false, 文生图功能启用: false } };
        localStorage.setItem('moranjianghu.apiConfig.localMirror.v1', JSON.stringify(api));
        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('WuxiaGameDB');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const tx = db.transaction(['settings', 'saves', 'save_summaries'], 'readwrite');
        tx.objectStore('settings').put({ key: 'api_settings', value: api });
        tx.objectStore('settings').put({ key: 'app_theme', value: 'day' });
        tx.objectStore('saves').put(save);
        const { id, 类型, 时间戳, 角色数据, 元数据, 游戏初始时间, 环境信息 } = save;
        tx.objectStore('save_summaries').put({ id, 类型, 时间戳, 角色数据, 元数据, 游戏初始时间, 环境信息 });
        await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
        db.close();
    }, save);
    await page.reload();
    await page.getByRole('button', { name: '本地游玩', exact: true }).click();
    await page.getByRole('button', { name: '重入江湖', exact: true }).click();
    await page.getByText(/点击本系列会直接读取最新存档/).first().click();
    await page.getByRole('button', { name: '读取', exact: true }).last().click();
    await expect(page.locator('.desktop-game-frame')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
}
