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

const mapNodes = [
    { ID: 'loc_qingyang', 名称: '青阳镇', 层级: '小地点', 描述: '雨夜里的青石板小镇，坊市早已收摊。', 归属: { 大地点: '东荒', 中地点: '青州', 小地点: '青阳镇' } },
    { ID: 'loc_huaihua', 名称: '槐花客栈', 层级: '区地点', 父级ID: 'loc_qingyang', 描述: '镇口唯一的客栈，天井里那株老槐树落了一地花。' }
];

const mountNarrator = async (page, theme) => {
    await mountHtml(`<html data-theme="${theme}"><link rel="stylesheet" href="/styles/root-theme.css?direct"><link rel="stylesheet" href="/styles/tailwind.css?direct"><link rel="stylesheet" href="/styles/global.css?direct"><body style="margin:0"><div id="mount"></div></body></html>`)({ page }, `entity-tooltip-${theme}.html`);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(async (nodes) => {
        const { default: React } = await import('/node_modules/.vite/deps/react.js');
        const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom_client.js');
        const { NarratorRenderer } = await import('/components/features/Chat/MessageRenderers.tsx');
        window.__opened = [];
        ReactDOM.createRoot(document.getElementById('mount')).render(React.createElement('div', {
            // 复刻聊天滚动容器的关键特征：可滚动 + 顶部贴边
            style: { height: '100vh', overflowY: 'auto', padding: '8px 32px', boxSizing: 'border-box' }
        }, React.createElement(NarratorRenderer, {
            text: '秋雨敲打着青阳镇西街的青瓦屋檐，顺着槐花客栈天井那株老槐树的枝桠淅淅沥沥地淌下来，砸在井栏石板上发出沉闷而杂乱的响声。',
            mapNodes: nodes,
            onOpenMapLocation: (ref) => window.__opened.push(ref)
        })));
    }, mapNodes);
};

for (const theme of ['day', 'night']) {
    test(`名词悬浮框（${theme}）：正文第一行的名词 hover 后悬浮框完整可见，不被旁白容器 overflow-hidden 裁切`, async ({ page }) => {
        await mountNarrator(page, theme);
        const btn = page.getByRole('button', { name: '青阳镇' });
        await expect(btn).toBeVisible();
        // 名词就在视口最顶部第一行：旧实现（absolute 向上弹）会在这里被裁得只剩一小条
        const btnBox = await btn.boundingBox();
        expect(btnBox.y).toBeLessThan(80);

        await btn.hover();
        const tooltip = page.locator('[data-entity-tooltip="location"]');
        await expect(tooltip).toBeVisible();
        await expect.poll(() => tooltip.evaluate((el) => el.style.visibility)).toBe('visible');

        const info = await tooltip.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return {
                parentIsBody: el.parentElement === document.body,
                position: cs.position,
                left: r.left, top: r.top, right: r.right, bottom: r.bottom,
                vw: window.innerWidth, vh: window.innerHeight,
                text: el.textContent
            };
        });
        expect(info.parentIsBody).toBe(true);
        expect(info.position).toBe('fixed');
        // 四条边全部落在视口内——顶部没有被裁
        expect(info.top).toBeGreaterThanOrEqual(0);
        expect(info.left).toBeGreaterThanOrEqual(0);
        expect(info.right).toBeLessThanOrEqual(info.vw);
        expect(info.bottom).toBeLessThanOrEqual(info.vh);
        expect(info.text).toContain('青阳镇');
        expect(info.text).toContain('雨夜里的青石板小镇');
        // 名词贴顶时上方放不下，必须翻到下方（而不是向上弹出去被裁）；无论哪一侧都不能盖住按钮本身
        expect(info.top).toBeGreaterThanOrEqual(btnBox.y + btnBox.height);

        // 鼠标移开后悬浮框消失
        await page.mouse.move(5, 600);
        await expect(tooltip).toHaveCount(0);

        // 点击仍跳转到舆图
        await btn.click();
        expect(await page.evaluate(() => window.__opened)).toEqual(['loc_qingyang']);
    });
}

test('名词悬浮框：名词贴近视口底部、下方放不下时翻到上方，仍完整可见', async ({ page }) => {
    await mountNarrator(page, 'day');
    // 把旁白滚到视口底部之外再拉回来，使第一行名词贴近底部
    await page.evaluate(() => new Promise((resolve) => {
        const scroller = document.getElementById('mount').firstElementChild;
        scroller.style.justifyContent = 'flex-end';
        scroller.style.display = 'flex';
        scroller.style.flexDirection = 'column';
        requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    const btn = page.getByRole('button', { name: '青阳镇' });
    await btn.scrollIntoViewIfNeeded();
    await btn.hover();
    const tooltip = page.locator('[data-entity-tooltip="location"]');
    await expect(tooltip).toBeVisible();
    const info = await tooltip.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
    });
    expect(info.top).toBeGreaterThanOrEqual(0);
    expect(info.bottom).toBeLessThanOrEqual(info.vh);
});
