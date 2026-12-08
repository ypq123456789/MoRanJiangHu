import { describe, expect, it } from 'vitest';
import { 规范化角色物品容器映射 } from '../hooks/useGame/stateTransforms';

const 构建物品 = (fields: Record<string, unknown>) => ({
    ID: `itm_${Math.random().toString(36).slice(2, 8)}`,
    名称: '测试物',
    类型: '材料',
    品质: '凡品',
    重量: 0.05,
    堆叠数量: 1,
    ...fields
});

describe('物品估值与描述兜底', () => {
    it('碎灵石按残值计价，不按品质底价当成整块灵石', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [构建物品({ 名称: '碎灵石', 描述: '下品灵石崩开后的小块，三块合计不足半块整灵石。' })]
        });
        const item = role.物品列表.find((i: any) => i.名称 === '碎灵石');
        expect(item.价值).toBe(0.2);
        // 不能被顺手改成货币类型（否则会被汇总进角色金钱）
        expect(item.类型).toBe('材料');
    });

    it('丹药碎末按残值一成折算品质底价', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [构建物品({ 名称: '辟谷丹碎末', 类型: '丹药', 描述: '袋底积着的一小撮干瘪丹末，药性已散大半。' })]
        });
        const item = role.物品列表.find((i: any) => i.名称 === '辟谷丹碎末');
        expect(item.价值).toBe(0.5);
    });

    it('AI 给残破品开出高于完好品的单价时，比价收口压回完好品三成', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [
                构建物品({ 名称: '雷光符', 类型: '符箓', 价值: 5, 描述: '半截残符，引出的雷光微弱。' }),
                构建物品({ 名称: '残破雷光符', 类型: '符箓', 价值: 18, 描述: '旧储物袋夹层里翻出的半截雷光符，符胆已裂。' })
            ]
        });
        const intact = role.物品列表.find((i: any) => i.名称 === '雷光符');
        const damaged = role.物品列表.find((i: any) => i.名称 === '残破雷光符');
        expect(intact.价值).toBe(5);
        expect(damaged.价值).toBe(1.5);
        expect(damaged.价值).toBeLessThan(intact.价值);
    });

    it('损坏品单价本来就更低时不干预 AI 估值', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [
                构建物品({ 名称: '铁剑', 类型: '武器', 价值: 20 }),
                构建物品({ 名称: '残破铁剑', 类型: '武器', 价值: 4 })
            ]
        });
        const damaged = role.物品列表.find((i: any) => i.名称 === '残破铁剑');
        expect(damaged.价值).toBe(4);
    });

    it('残卷属于可凑齐研读的秘籍，不做损坏折价', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [构建物品({ 名称: '归云步残卷', 类型: '秘籍', 描述: '此为归云步三份残卷中的第二份，须集齐全部三份方可研习。' })]
        });
        const item = role.物品列表.find((i: any) => i.名称 === '归云步残卷');
        expect(item.价值).toBe(5);
    });

    it('完好品缺价值时仍按品质给底价', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [构建物品({ 名称: '青玉令牌', 类型: '杂物', 品质: '良品' })]
        });
        const item = role.物品列表.find((i: any) => i.名称 === '青玉令牌');
        expect(item.价值).toBe(12);
    });

    it('阵纹拓印类杂物缺描述时给拓本兜底描述，不再是随身所得模板句', () => {
        const role = 规范化角色物品容器映射({
            物品列表: [构建物品({ 名称: '俞家藏宝库阵纹拓印', 类型: '杂物', 品质: '良品' })]
        });
        const item = role.物品列表.find((i: any) => i.名称 === '俞家藏宝库阵纹拓印');
        expect(item.描述).not.toBe('随身所得之物，尚待细察其用。');
        expect(item.描述).toContain('纸本');
    });
});
