import { test, expect } from '@playwright/test';
import { createServer } from 'vite';

let server;
let origin;
test.beforeAll(async () => {
    server = await createServer({
        configFile: false,
        logLevel: 'error',
        server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
        optimizeDeps: { include: ['react', 'react-dom/client'] }
    });
    await server.listen();
    origin = 'http://127.0.0.1:' + server.httpServer.address().port;
});
test.afterAll(async () => { await server?.close(); });

const mountHtml = (html) => async ({ page }, routePath) => {
    await page.route(`**/${routePath}`, route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.goto(`${origin}/${routePath}`);
};

test('修炼开关关闭但存档已有功法：手机端「全部功能」仍出现功法选项卡并可点击打开', async ({ page }) => {
    await mountHtml('<html><body><div id="mount"></div></body></html>')({ page }, 'kungfu-entry-test.html');
    const result = await page.evaluate(async () => {
        const { default: React } = await import('/node_modules/.vite/deps/react.js');
        const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
        const { default: MobileQuickMenu } = await import('/components/layout/MobileQuickMenu.tsx');
        const { 功法入口应可见 } = await import('/utils/worldEra.ts');
        const { 规范化世界纪年, 应用世界纪年到开局时间 } = await import('/utils/worldEra.ts');
        const clicked = [];
        const roleWithKungfu = { 功法列表: [{ 名称: '青崖引气诀' }], 境界: '炼气三层' };
        const roleMortal = { 功法列表: [], 境界: '凡人' };
        ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement(MobileQuickMenu, {
            activeWindow: null,
            onMenuClick: (id) => clicked.push(id),
            enableKungfu: 功法入口应可见(roleWithKungfu, false)
        }));
        const era = 规范化世界纪年({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8 });
        return {
            visibleWithKungfu: 功法入口应可见(roleWithKungfu, false),
            visibleMortal: 功法入口应可见(roleMortal, false),
            eraTime: 应用世界纪年到开局时间('1:01:01:00:00', era),
            eraTimeCustom: 应用世界纪年到开局时间('8:02:03:04:05', era)
        };
    });
    expect(result).toEqual({
        visibleWithKungfu: true,
        visibleMortal: false,
        eraTime: '327:03:08:00:00',
        eraTimeCustom: '8:02:03:04:05'
    });

    // 展开「更多」→「全部功能」抽屉，功法必须在列表里，且点击后抽屉关闭（走到了 onMenuClick）
    await page.getByRole('button', { name: '更多' }).click();
    const drawer = page.locator('text=全部功能').locator('..').locator('..');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: '功法' })).toBeVisible();
    await drawer.getByRole('button', { name: '功法' }).click();
    await expect(drawer).toBeHidden();
});

test('顶栏地点链：每一级地点都可点击并各自触发舆图跳转到对应节点', async ({ page }) => {
    await mountHtml('<html data-theme="day"><link rel="stylesheet" href="/styles/root-theme.css?direct"><link rel="stylesheet" href="/styles/tailwind.css?direct"><link rel="stylesheet" href="/styles/global.css?direct"><body><div id="mount"></div></body></html>')({ page }, 'topbar-chain-test.html');
    await page.evaluate(async () => {
        const { default: React } = await import('/node_modules/.vite/deps/react.js');
        const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
        const { default: TopBar } = await import('/components/layout/TopBar.tsx');
        window.__locClicks = [];
        const world = {
            地图层级: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 'p1', 名称: '青岚郡', 层级: '中地点', 父级ID: 'c1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'p1' },
                { ID: 'v1', 名称: '破瓦巷', 层级: '区地点', 父级ID: 't1' },
                { ID: 'rm_hall', 名称: '杨家旧屋正堂', 层级: '子地点', 父级ID: 'v1', 连通房间: ['地下暗窖'] }
            ]
        };
        ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement('div', { style: { width: '1280px' } },
            React.createElement(TopBar, {
                环境: { 时间: '327:03:08:06:00', 大地点: '东离州陆/青岚郡/青溪镇', 中地点: '破瓦巷', 小地点: '青溪镇', 具体地点: '破瓦巷杨家旧屋正堂', 天气: { 天气: '阴', 结束日期: '327:03:09:06:00' } },
                游戏初始时间: '327:03:08:06:00',
                timeFormat: '数字',
                world,
                socialList: [],
                onOpenMapLocation: (ref) => window.__locClicks.push(ref)
            })
        ));
    });
    const locBtn = page.locator('button.topbar-location-btn');
    await expect(locBtn).toBeVisible();
    // 顶栏文字必须是真实六层链，不能再出现斜杠粘连
    await expect(locBtn).toContainText('青溪镇');
    await expect(locBtn).not.toContainText('东离州陆/青岚郡');
    const segs = locBtn.locator('[data-loc-ref]');
    const count = await segs.count();
    expect(count).toBeGreaterThanOrEqual(4);
    const refs = [];
    for (let i = 0; i < count; i += 1) {
        const seg = segs.nth(i);
        const ref = await seg.getAttribute('data-loc-ref');
        refs.push(ref);
        await seg.click();
    }
    // 每一级点击都要触发跳转，且不同层级指向不同节点
    const clicks = await page.evaluate(() => window.__locClicks);
    expect(clicks.length).toBe(count);
    expect(new Set(clicks).size).toBe(count);
    expect(clicks).toEqual(refs);
    expect(clicks).toContain('t1');
    expect(clicks).toContain('v1');
});
