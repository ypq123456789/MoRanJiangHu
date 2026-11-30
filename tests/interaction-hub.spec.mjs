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

const mountHub = async (page, { theme = 'night', available = { role_chat: true, trade: true, clash: true } } = {}) => {
    await mountHtml(`<html data-theme="${theme}"><link rel="stylesheet" href="/styles/root-theme.css?direct"><link rel="stylesheet" href="/styles/tailwind.css?direct"><link rel="stylesheet" href="/styles/global.css?direct"><body style="margin:0"><div id="mount"></div></body></html>`)({ page }, `interaction-hub-${theme}.html`);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(async (avail) => {
        const { default: React } = await import('/node_modules/.vite/deps/react.js');
        const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
        const { default: Hub } = await import('/components/features/Chat/InteractionHubModal.tsx');
        const { default: RoleChat } = await import('/components/features/Chat/RoleChatModal.tsx');
        const { default: Trade } = await import('/components/features/Chat/TradePluginModal.tsx');
        const { default: Clash } = await import('/components/features/Chat/TacticalClashModal.tsx');
        const errors = [];
        const origError = console.error;
        console.error = (...args) => { errors.push(args.map(String).join(' ')); origError(...args); };
        window.__hub = { errors, tab: 'role_chat', closed: 0 };
        // 装备槽存物品 ID：面板必须显示真名而不是 Item001。
        const role = {
            姓名: '游侠', 境界: '炼气期', 当前精力: 50, 敏捷: 12,
            装备: { 主武器: 'Item001', 盔甲: 'Item002' },
            物品列表: [
                { ID: 'Item001', 名称: '青锋剑', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item002', 名称: '粗布衣', 品质: '凡品', 堆叠数量: 1 }
            ]
        };
        const social = [{ id: 'npc1', 姓名: '追兵', 关系状态: '死敌', 是否在场: true, 当前位置: '云州' }];
        const env = { 大地点: '云州', 具体地点: '渡口' };
        function Panel({ tab }) {
            if (tab === 'role_chat') return React.createElement(RoleChat, {
                open: true, embedded: true, loading: false, 环境: env, 社交列表: social, 场外对话: [], 配置就绪: true,
                onSend: async () => ({ reply: '', npcName: '' }), onReroll: async () => ({ reply: '', npcName: '' }), onGroupSend: async () => ({ groupId: '', 新增消息: [], 发言次数: 0, 结束原因: '' }),
                onStop() {}, onDiscard() {}, onClear() {}, onClose() { window.__hub.closed += 1; },
                群聊开启: true, 自动回复上限: 3, 单聊气泡样式: 'single', 群聊气泡样式: 'single'
            });
            if (tab === 'trade') return React.createElement(Trade, {
                open: true, embedded: true, loading: false, role, env, social, pendingTrades: [], onApplyTrade() {}, onClearTrades() {},
                onClose() { window.__hub.closed += 1; }
            });
            return React.createElement(Clash, {
                open: true, embedded: true, loading: false, role, env, social, pendingClashes: [], onCommitClash() {}, onClearClashes() {},
                onClose() { window.__hub.closed += 1; }
            });
        }
        function App() {
            const [tab, setTab] = React.useState(window.__hub.tab);
            const [open, setOpen] = React.useState(true);
            React.useEffect(() => { window.__hub.setTab = setTab; window.__hub.getTab = () => tab; }, [tab]);
            return React.createElement(Hub, {
                open, tab, available: avail, pendingCounts: { trade: 2, clash: 1 },
                onTabChange: setTab, onClose: () => setOpen(false)
            }, (active) => React.createElement(Panel, { tab: active }));
        }
        ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement(App));
    }, available);
};

test('互动中枢：三个面板在同一界面顶部选项卡切换，嵌入后不再各自套遮罩', async ({ page }) => {
    await mountHub(page);
    const dialog = page.getByRole('dialog', { name: '互动' });
    await expect(dialog).toBeVisible();
    // 只有中枢一层遮罩：页面内 position:fixed 且 inset:0 的元素必须恰好 1 个
    const overlays = await page.evaluate(() => [...document.querySelectorAll('div')].filter((el) => {
        const s = getComputedStyle(el);
        return s.position === 'fixed' && s.inset === '0px' && el.classList.contains('backdrop-blur-sm');
    }).length);
    expect(overlays).toBe(1);

    const tabs = page.getByRole('tablist', { name: '互动类型' }).getByRole('tab');
    await expect(tabs).toHaveCount(3);
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(1)).toContainText('2');
    await expect(tabs.nth(2)).toContainText('1');
    // 初始：角色对话面板（单聊）可见，中枢内的 tabpanel 存在
    await expect(page.getByRole('tabpanel', { name: '角色对话' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: '情境交易' })).toHaveCount(0);

    // 切到情境交易
    await tabs.nth(1).click();
    await expect(page.getByRole('tabpanel', { name: '情境交易' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: '情境交易' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /情境交易/ })).toHaveAttribute('aria-selected', 'true');
    // 嵌入模式下各面板不再自带「关闭」按钮，只保留中枢的一个
    await expect(page.getByRole('button', { name: '关闭', exact: true })).toHaveCount(1);
    await expect(page.getByRole('button', { name: '插件设置' })).toHaveCount(0);

    // 切到战术交锋：装备显示真名，不露出内部 ID
    await tabs.nth(2).click();
    await expect(page.getByRole('dialog', { name: '战术交锋' })).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: '战术交锋' })).toContainText('护具《粗布衣》');
    await expect(page.getByRole('tabpanel', { name: '战术交锋' })).toContainText('主武器《青锋剑》');
    await expect(page.getByText(/Item00\d/)).toHaveCount(0);

    // 切回角色对话，再点中枢关闭：onClose 只触发一次，选项卡不变
    await tabs.nth(0).click();
    await expect(page.getByRole('tabpanel', { name: '角色对话' })).toBeVisible();
    await page.getByRole('button', { name: '关闭', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '互动' })).toHaveCount(0);
    const state = await page.evaluate(() => ({ closed: window.__hub.closed, errors: window.__hub.errors }));
    expect(state.closed).toBe(0);
    expect(state.errors.filter((e) => /validateDOMNesting|nesting| hydration/i.test(e))).toEqual([]);
});

test('互动中枢：被设置关闭的入口不显示选项卡，当前选项卡失效时自动回退', async ({ page }) => {
    await mountHub(page, { theme: 'day', available: { role_chat: false, trade: true, clash: false } });
    const tabs = page.getByRole('tablist', { name: '互动类型' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    await expect(tabs.nth(0)).toHaveText(/情境交易/);
    // 初始 tab 是 role_chat（已关闭）→ 必须回退到第一个可用项并渲染其面板
    await expect(page.getByRole('tabpanel', { name: '情境交易' })).toBeVisible();
    expect(await page.evaluate(() => window.__hub.getTab())).toBe('trade');
    // 日间主题下选项卡文字可读（对白色背景的对比度 ≥ 4.5）
    const contrast = await tabs.nth(0).evaluate((button) => {
        const rgb = color => color.match(/[\d.]+/g).map(Number);
        const luminance = color => color.slice(0, 3).reduce((sum, value, i) => {
            const channel = value / 255;
            return sum + [0.2126, 0.7152, 0.0722][i] * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
        }, 0);
        let bg = [255, 255, 255];
        const layers = [];
        for (let node = button; node; node = node.parentElement) {
            layers.push(rgb(getComputedStyle(node).backgroundColor));
            if (!node.parentElement) break;
        }
        for (const [r, g, b, a = 1] of layers.reverse()) bg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
        const fg = luminance(rgb(getComputedStyle(button).color));
        const back = luminance(bg);
        return (Math.max(fg, back) + 0.05) / (Math.min(fg, back) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
});
