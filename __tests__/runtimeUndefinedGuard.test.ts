import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const readSource = (relative: string): string => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

describe('运行时未定义标识符防护', () => {
    it('useGame.ts 调用了生成地图更新就必须导入它（否则重试地图会 ReferenceError）', () => {
        const source = readSource('hooks/useGame.ts');
        const 使用点数 = (source.match(/生成地图更新\s*\(/g) || []).length;
        expect(使用点数).toBeGreaterThan(0);
        expect(source).toMatch(/import\s*\{[^}]*生成地图更新[^}]*\}\s*from\s*'\.\/useGame\/mapUpdateWorkflow'/);
    });

    it('ImageManagerModal 的重试按钮只能调用 onRetryImage 回调，不能引用未定义的 handleRetryImage', () => {
        const source = readSource('components/features/Social/ImageManagerModal.tsx');
        expect(source).not.toContain('handleRetryImage');
        expect(source).toContain('onRetryImage');
    });
});
