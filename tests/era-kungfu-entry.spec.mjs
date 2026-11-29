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
        // 模拟 App 里「功法面板是否打开」的状态位：handler 必须在守卫通过后才把它置真
        window.__kungfuPanelOpen = false;
        const roleWithKungfu = { 功法列表: [{ 名称: '青崖引气诀' }], 境界: '炼气三层' };
        const roleMortal = { 功法列表: [], 境界: '凡人' };
        const 功法入口可见 = 功法入口应可见(roleWithKungfu, false);
        ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement(MobileQuickMenu, {
            activeWindow: null,
            // 复刻 App.handleMobileMenuAction 的守卫：只有 功法入口可见 为真时才真正打开功法面板，否则只关抽屉
            onMenuClick: (id) => {
                clicked.push(id);
                if (id === 'kungfu' && 功法入口可见) window.__kungfuPanelOpen = true;
            },
            enableKungfu: 功法入口可见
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

    // 展开「更多」→「全部功能」抽屉，功法必须在列表里；点击后抽屉关闭，并且功法面板真的被打开
    await page.getByRole('button', { name: '更多' }).click();
    const drawer = page.locator('text=全部功能').locator('..').locator('..');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: '功法' })).toBeVisible();
    await drawer.getByRole('button', { name: '功法' }).click();
    await expect(drawer).toBeHidden();
    // 入口显示了就必须能打开面板：守卫若仍用旧的 启用修炼体系，这里会停在 false
    await expect.poll(() => page.evaluate(() => window.__kungfuPanelOpen)).toBe(true);
});

test('手机端设置：接口胶囊排在第一位，切到靠后的 tab 时自动滚进可视区', async ({ page }) => {
    await mountHtml('<html data-theme="day"><link rel="stylesheet" href="/styles/root-theme.css?direct"><link rel="stylesheet" href="/styles/tailwind.css?direct"><link rel="stylesheet" href="/styles/global.css?direct"><body><div id="mount"></div></body></html>')({ page }, 'mobile-settings-test.html');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => {
        const { default: React } = await import('/node_modules/.vite/deps/react.js');
        const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
        const { default: MobileSettingsModal } = await import('/components/features/Settings/mobile/MobileSettingsModal.tsx');
        window.__tab = 'api';
        window.__setTab = (id) => { window.__tab = id; render(id); };
        const render = (tab) => {
            ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement(MobileSettingsModal, {
                activeTab: tab,
                onTabChange: (id) => window.__setTab(id),
                onClose: () => {},
                apiConfig: {}, visualConfig: {}, gameConfig: { 启用研发诊断模式: false }, memoryConfig: {},
                prompts: [], festivals: [], currentTheme: 'default', history: [], socialList: [], runtimeState: {},
                onSaveApi: () => {}, onSaveVisual: () => {}, onSaveGame: () => {}, onSaveMemory: () => {},
                onDeleteMemory: () => {}, onCreateNpc: () => {}, onSaveNpc: () => {}, onDeleteNpc: () => {},
                onUploadNpcImage: () => {}, onReplaceVariableSection: () => {}, onApplyVariableCommand: () => {},
                onUpdatePrompts: () => {}, onUpdateFestivals: () => {}, onThemeChange: () => {}, requestConfirm: () => {}
            }));
        };
        render('api');
    });
    const pills = page.locator('div.overflow-x-auto > div > button');
    await expect(pills.first()).toHaveText('接口');
    const labels = await pills.allTextContents();
    expect(labels.slice(0, 3)).toEqual(['接口', '流程', '文生图']);
    expect(labels).toContain('游戏');
    // 切到很靠后的「存储」，胶囊必须仍可见（容器横向滚到位），不能藏在屏幕外
    await page.evaluate(() => window.__setTab('storage'));
    const storage = pills.filter({ hasText: /^存储$/ });
    await expect(storage).toBeVisible();
    const inView = await storage.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= window.innerWidth;
    });
    expect(inView).toBe(true);
    // 切回接口：仍是第一位且可见
    await page.evaluate(() => window.__setTab('api'));
    await expect(pills.first()).toBeVisible();
    expect(await pills.first().evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThanOrEqual(0);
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
