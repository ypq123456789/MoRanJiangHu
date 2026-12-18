import { describe, expect, it } from 'vitest';

import { 获取境界配置, 获取境界名称列表, 获取境界层级 } from '../utils/realmConfig';

describe('realmConfig topic realm mapping', () => {
    it('maps xianxia full realm names to exact cumulative levels', () => {
        const cfg = 获取境界配置('仙侠' as any);

        expect(获取境界层级('炼气五层', cfg)).toBe(5);
        expect(获取境界层级('练气五层', cfg)).toBe(5);
        expect(获取境界层级('筑基中期', cfg)).toBe(14);
        expect(获取境界层级('筑基圆满', cfg)).toBe(16);
        expect(获取境界层级('元婴后期', cfg)).toBe(23);
    });

    it('aligns xianxia parsing with the prompt cumulative axis (sparse top tiers)', () => {
        const cfg = 获取境界配置('仙侠' as any);

        expect(获取境界层级('炼气圆满', cfg)).toBe(12);
        expect(获取境界层级('元婴圆满', cfg)).toBe(24);
        // 提示词母板化神/炼虚/合体是单点 27/33/43，初/中/后/圆满写法不得低于母板值，
        // 否则老存档「化神圆满」会被新回合「化神期」误判境界回退。
        expect(获取境界层级('化神初期', cfg)).toBe(27);
        expect(获取境界层级('化神圆满', cfg)).toBe(27);
        expect(获取境界层级('化神期', cfg)).toBe(27);
        expect(获取境界层级('炼虚后期', cfg)).toBe(33);
        expect(获取境界层级('合体初期', cfg)).toBe(43);
        expect(获取境界层级('合体期', cfg)).toBe(43);
        // 大乘/渡劫在母板轴顶之上封顶 43，名字仍可识别、不被当作低境界。
        expect(获取境界层级('大乘中期', cfg)).toBe(43);
        expect(获取境界层级('渡劫圆满', cfg)).toBe(43);
    });

    it('recognizes 紫府 as a traditional realm alias around 元婴 tier', () => {
        const xianxia = 获取境界配置('仙侠' as any);
        const wuxia = 获取境界配置('武侠' as any);

        expect(获取境界层级('紫府境', xianxia)).toBe(21);
        expect(获取境界层级('紫府后期', xianxia)).toBe(22);
        expect(获取境界层级('紫府境', wuxia)).toBe(21);
    });

    it('maps non-wuxia stage and tier names without collapsing to stage start', () => {
        const cfg = 获取境界配置('末日丧尸' as any);

        expect(获取境界层级('适应者二阶', cfg)).toBe(6);
        expect(获取境界层级('战术专家四阶', cfg)).toBe(16);
        expect(获取境界层级('灾区王牌中阶', cfg)).toBe(22);
    });

    it('returns full realm names for callers that need display candidates', () => {
        const cfg = 获取境界配置('仙侠' as any);

        expect(获取境界名称列表(cfg)).toContain('炼气五层');
        expect(获取境界名称列表(cfg)).not.toContain('练气五层');
        expect(获取境界名称列表(cfg)).toContain('筑基圆满');
    });
});
