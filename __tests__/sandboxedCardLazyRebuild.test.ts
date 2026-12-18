import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('酒馆沙箱卡片懒加载重试', () => {
    it('不得用裸 React.lazy，且 key 已登记进主界面边界重试名单', () => {
        const renderer = fs.readFileSync(
            path.join(process.cwd(), 'components/features/Chat/MessageRenderers.tsx'),
            'utf8'
        );
        expect(renderer).not.toMatch(/\blazy\s*\(\s*\(\)\s*=>\s*import\('\.\/SandboxedCard'\)\)/);
        expect(renderer).toContain("创建可重建懒组件('sandboxed-card'");

        const app = fs.readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8');
        const keysStart = app.indexOf('const 主界面懒加载keys');
        const keysEnd = app.indexOf(');', keysStart);
        expect(keysStart).toBeGreaterThanOrEqual(0);
        expect(app.slice(keysStart, keysEnd)).toContain("'sandboxed-card'");
    });
});
