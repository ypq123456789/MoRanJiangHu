/**
 * 聚宝阁商品实体补全回归：
 * - 商品卡与物品界面明细对齐（武器攻击区间/防具防御/消耗品效果/耐久/词条）
 * - 同名商品确定性：哈希驱动，读档/重渲染不抖动
 * - 只补缺失字段，AI 或默认列表已给出的字段一律保留
 */
import { describe, expect, it } from 'vitest';
import { 补全门派商品实体字段 } from '../utils/rulebook';
import { 获取物品明细分组 } from '../utils/rulebook';

describe('补全门派商品实体字段', () => {
    it('武器商品补齐攻击区间/攻速/格挡率并渲染出装备属性组', () => {
        const good = 补全门派商品实体字段({ id: 'g1', 物品名称: '精钢长剑', 类型: '武器', 兑换价格: 120, 库存: 2, 要求职位: '外门弟子' });
        expect(good.类型).toBe('武器');
        expect(good.最小攻击).toBeGreaterThan(0);
        expect(good.最大攻击).toBeGreaterThanOrEqual(good.最小攻击);
        expect(good.攻速修正).toBeGreaterThan(0);
        expect(good.格挡率).toBeGreaterThanOrEqual(0);
        expect(good.当前耐久).toBeGreaterThan(0);
        expect(good.最大耐久).toBeGreaterThan(0);

        const groups = 获取物品明细分组(good, { 价值单位: '贡献' });
        const titles = groups.map((g) => g.标题);
        expect(titles).toContain('装备属性');
        const equip = groups.find((g) => g.标题 === '装备属性')!;
        expect(equip.条目.map((e) => e.标签)).toContain('攻击区间');
    });

    it('防具商品按名称推断装备位置并补物理防御', () => {
        const good = 补全门派商品实体字段({ id: 'g2', 物品名称: '软皮护腕', 类型: '防具', 兑换价格: 80, 库存: 3, 要求职位: '杂役弟子' });
        expect(good.装备位置).toBe('手部');
        expect(good.物理防御).toBeGreaterThan(0);
        const groups = 获取物品明细分组(good, { 价值单位: '贡献' });
        const equip = groups.find((g) => g.标题 === '装备属性')!;
        const labels = equip.条目.map((e) => e.标签);
        expect(labels).toContain('装备位置');
        expect(labels).toContain('物理防御');
    });

    it('丹药类题材化类型映射为消耗品并补使用效果', () => {
        const good = 补全门派商品实体字段({ id: 'g3', 物品名称: '回气丹', 类型: '丹药', 兑换价格: 45, 库存: 5, 要求职位: '杂役弟子' });
        expect(good.类型).toBe('消耗品');
        const groups = 获取物品明细分组(good, { 价值单位: '贡献' });
        // 回气丹命中内力词根 → 使用增益含 当前内力
        const gain = groups.find((g) => g.标题 === '使用增益');
        expect(gain).toBeTruthy();
        expect(JSON.stringify(gain!.条目)).toMatch(/内力/);
    });

    it('符箓映射为消耗品，并真正写回使用增益（基础引气符不能没有效果）', () => {
        const good = 补全门派商品实体字段({ id: 'g5', 物品名称: '基础引气符', 类型: '符箓', 兑换价格: 10, 库存: 12, 要求职位: '外门记名弟子' });
        expect(good.类型).toBe('消耗品');
        // 推断结果必须落到 使用效果 上，而不是算完丢掉
        expect(Array.isArray(good.使用效果)).toBe(true);
        expect(good.使用效果.length).toBeGreaterThan(0);
        expect(good.使用效果.some((effect: any) => /内力/.test(effect.目标属性))).toBe(true);

        const groups = 获取物品明细分组({ ...good, 名称: good.物品名称 }, { 价值单位: '贡献' });
        const gain = groups.find((g) => g.标题 === '使用增益');
        expect(gain).toBeTruthy();
        expect(gain!.条目.length).toBeGreaterThan(0);
    });

    it('同名商品确定性：两次补全结果完全一致', () => {
        const base = { id: 'g4', 物品名称: '玄铁重刀', 类型: '武器', 兑换价格: 260, 库存: 1, 要求职位: '内门弟子' };
        const a = 补全门派商品实体字段({ ...base });
        const b = 补全门派商品实体字段({ ...base });
        expect(a.最小攻击).toBe(b.最小攻击);
        expect(a.最大攻击).toBe(b.最大攻击);
        expect(a.攻速修正).toBe(b.攻速修正);
        expect(a.格挡率).toBe(b.格挡率);
        expect(a.品质).toBe(b.品质);
        expect(JSON.stringify(a.词条列表)).toBe(JSON.stringify(b.词条列表));
    });

    it('已给出的字段原样保留，不被补全覆盖', () => {
        const good = 补全门派商品实体字段({
            id: 'g5',
            物品名称: '寒铁匕首',
            类型: '武器',
            描述: 'AI 手写的描述。',
            品质: '极品',
            最小攻击: 33,
            最大攻击: 58,
            攻速修正: 1.2,
            格挡率: 20,
            兑换价格: 300,
            库存: 1,
            要求职位: '长老'
        });
        expect(good.描述).toBe('AI 手写的描述。');
        expect(good.品质).toBe('极品');
        expect(good.最小攻击).toBe(33);
        expect(good.最大攻击).toBe(58);
        expect(good.攻速修正).toBe(1.2);
        expect(good.格挡率).toBe(20);
    });

    it('饰品与法宝必带一条固有增益：凡品也有属性，并入词条后装备计算能读到（v2.0.12 截图「青竹飞剑」）', () => {
        // 旧实现只给武器/防具/消耗品补数值；饰品/法宝全靠随机词条，而词条上品起才可能出现，
        // 于是凡品/良品的法宝在聚宝阁只剩一句描述。
        const 青竹飞剑 = 补全门派商品实体字段({ id: 'g9', 物品名称: '青竹飞剑', 类型: '法宝', 品质: '凡品', 兑换价格: 40, 要求职位: '外门弟子' });
        expect(青竹飞剑.词条列表.length).toBeGreaterThanOrEqual(1);
        expect(青竹飞剑.词条列表[0]).toMatchObject({ 名称: '锋锐', 属性: '物理攻击' });
        expect(青竹飞剑.词条列表[0].数值).toBeGreaterThan(0);
        const 分组 = 获取物品明细分组(青竹飞剑);
        const 装备组 = 分组.find(group => group.标题 === '装备属性');
        expect(装备组).toBeTruthy();
        expect(装备组!.条目.some(entry => entry.标签.includes('法宝定位'))).toBe(true);
        expect(装备组!.条目.find(entry => entry.标签 === '法宝定位')?.数值).toBe('主武器位');
        expect(分组.find(group => group.标题 === '词条增益')?.条目.some(entry => entry.标签.includes('锋锐'))).toBe(true);
        // 同名同品质同价格 → 同一组数值（读档不抖动）
        const again = 补全门派商品实体字段({ id: 'g9', 物品名称: '青竹飞剑', 类型: '法宝', 品质: '凡品', 兑换价格: 40 });
        expect(again.词条列表).toEqual(青竹飞剑.词条列表);

        const 玉佩 = 补全门派商品实体字段({ id: 'g10', 物品名称: '暖玉佩', 类型: '饰品', 品质: '良品', 兑换价格: 60 });
        expect(玉佩.词条列表.length).toBeGreaterThanOrEqual(1);
        // 固有增益只生成「装备后真的会生效」的属性：计算装备攻防贡献 只读 词条列表 里的
        // 攻击 / 防御 / 身法 三类。「内力上限」「悟性」没有接入属性派生，生成出来只会是
        // 「明细区显示有、装备后属性不变」的假属性，所以固有增益里绝不能出现它们。
        const 固有增益 = 玉佩.词条列表.filter((entry: any) => entry.名称 === '锋锐' || entry.名称 === '护体');
        expect(固有增益.length).toBeGreaterThanOrEqual(1);
        expect(固有增益.every((entry: any) => ['物理攻击', '防御'].includes(entry.属性))).toBe(true);
        // 随机词条池（既有内容）仍可能带「聚灵」，但它不能再是固有增益；属性口径保持「内力上限」
        const 聚灵 = 玉佩.词条列表.filter((entry: any) => entry.名称 === '聚灵');
        expect(聚灵.length).toBeLessThanOrEqual(1);
        expect(聚灵.every((entry: any) => entry.属性 === '内力上限')).toBe(true);
    });

    it('上品饰品的随机词条与固有增益并存，固有增益不重复', () => {
        const 固有增益名称 = ['锋锐', '护体'];
        let 带随机词条 = 0;
        for (let price = 10; price < 60; price += 3) {
            const good = 补全门派商品实体字段({ id: 'g', 物品名称: '灵玉戒指', 类型: '饰品', 品质: '上品', 兑换价格: price });
            const 固有 = good.词条列表.filter((entry: any) => 固有增益名称.includes(entry.名称));
            // 固有增益按名称恰好 1 条，不重复
            expect(固有.length).toBeGreaterThanOrEqual(1);
            const 名称计数: Record<string, number> = {};
            固有.forEach((entry: any) => { 名称计数[entry.名称] = (名称计数[entry.名称] || 0) + 1; });
            expect(Object.values(名称计数).every((count) => count === 1)).toBe(true);
            expect(固有.every((entry: any) => ['物理攻击', '防御'].includes(entry.属性))).toBe(true);
            if (good.词条列表.length >= 2) 带随机词条++;
        }
        // 17 个样本里至少有一些拿到了额外随机词条（上品随机词条概率 35%）
        expect(带随机词条).toBeGreaterThan(0);
    });

    it('空对象与缺名称条目原样返回不崩溃', () => {
        expect(补全门派商品实体字段(null)).toBeNull();
        expect(补全门派商品实体字段(undefined)).toBeUndefined();
        expect(补全门派商品实体字段({ id: 'x' })).toEqual({ id: 'x' });
    });

    it('金创药缺效果时推断为全身血量恢复，火球符推断为杀伤力，不再误兜底成当前精力', () => {
        const 金创药 = 补全门派商品实体字段({ id: 'g_jc', 物品名称: '金创药', 类型: '消耗品', 品质: '绝世', 兑换价格: 8 });
        expect(金创药.使用效果.some((e: any) => e.目标属性 === '全身血量')).toBe(true);
        expect(金创药.使用效果.some((e: any) => e.目标属性 === '当前精力')).toBe(false);

        const 火球符 = 补全门派商品实体字段({ id: 'g_hq', 物品名称: '火球符', 类型: '符箓', 品质: '极品', 兑换价格: 15 });
        expect(火球符.使用效果.some((e: any) => e.目标属性 === '杀伤力')).toBe(true);
        expect(火球符.使用效果.some((e: any) => e.目标属性 === '当前精力')).toBe(false);
    });
});
