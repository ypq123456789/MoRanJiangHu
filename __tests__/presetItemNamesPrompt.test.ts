import { describe, expect, it } from 'vitest';
import { 构建预设图物品清单文本, 构建预设图物品优先提示词 } from '../prompts/runtime/presetItemNames';

describe('预设图物品优先提示词（玩家需求：AI 优先用已有立绘的物品名）', () => {
    it('清单覆盖武器/防具/消耗品/秘籍等主要类型', () => {
        const 清单 = 构建预设图物品清单文本();
        for (const 类型 of ['武器', '防具', '消耗品', '秘籍']) {
            expect(清单).toContain(`- ${类型}｜`);
        }
        // 任务道具与杂物不追求立绘，不应进清单
        expect(清单).not.toContain('- 任务道具｜');
        expect(清单).not.toContain('- 杂物｜');
    });

    it('包含不同品质档，可按家境挑选（凡品木剑 / 极品好剑）', () => {
        const 清单 = 构建预设图物品清单文本();
        expect(清单).toContain('凡品：');
        expect(清单).toContain('良品：');
        expect(清单).toMatch(/上品：|极品：/);
    });

    it('清单体积可控（每档最多 15 个名字，整体不超过 8000 字符）', () => {
        const 提示词 = 构建预设图物品优先提示词();
        expect(提示词.length).toBeGreaterThan(200);
        expect(提示词.length).toBeLessThan(8000);
        // 每档限定：同一行里「凡品：」后的名字数不超过 15 个
        const 行 = 提示词.split('\n').find((l) => l.includes('武器｜')) || '';
        const 凡品段 = (行.match(/凡品：([^；]+)/)?.[1] || '').split('、').filter(Boolean);
        expect(凡品段.length).toBeLessThanOrEqual(15);
    });

    it('包含家境与品质的对应指引', () => {
        const 提示词 = 构建预设图物品优先提示词();
        expect(提示词).toContain('贫寒');
        expect(提示词).toContain('皇子');
        expect(提示词).toContain('木剑');
    });
});
