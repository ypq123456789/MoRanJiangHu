import { describe, expect, it } from 'vitest';
import { 创建开局门派状态, 规范化门派状态 } from '../hooks/useGame/storyState';
import { 获取预置物品图片URL } from '../data/presetItemImages';
import { 补全门派商品实体字段 } from '../utils/rulebook';

const 开局配置 = (题材模式: string): any => ({
    题材模式,
    开局生成门派: true,
    开局生成同门: true,
    开局随机种子: 20261205
});
const 角色数据 = (姓名: string): any => ({
    姓名,
    性别: '男',
    年龄: 18,
    所属门派ID: 'none',
    门派职位: '外门弟子',
    门派贡献: 0
});

const isHalfMadeTalisman = (name: string) => /符纸|空白符|一沓符|一叠符|符箓材料/u.test(name);

describe('聚宝阁默认兑换列表：成品符而不是「符纸一沓」', () => {
    it('仙侠宗门的默认列表里没有半成品符，每张符都带预设立绘、品质与具体使用效果', () => {
        const list: any[] = 创建开局门派状态(角色数据('端测散人'), 开局配置('仙侠')).兑换列表;
        expect(list.length).toBeGreaterThanOrEqual(4);
        expect(list.some((good) => isHalfMadeTalisman(good.物品名称))).toBe(false);
        const 符 = list.filter((good) => good.类型 === '符箓');
        expect(符.length).toBeGreaterThanOrEqual(2);
        for (const good of 符) {
            expect(获取预置物品图片URL(good.物品名称)).toBeTruthy();
            expect(['凡品', '良品']).toContain(good.品质);
            expect(good.描述).toMatch(/激发/);
            expect(Array.isArray(good.使用效果) && good.使用效果.length > 0).toBe(true);
            for (const effect of good.使用效果) {
                expect(effect.目标属性).toBeTruthy();
                expect(Number.isFinite(effect.数值)).toBe(true);
            }
        }
        // 凡品符面向杂役弟子，良品符才要求外门弟子
        expect(符.filter((good) => good.品质 === '凡品').every((good) => good.要求职位 === '杂役弟子')).toBe(true);
    });

    it('同一局每次生成结果一致，换一个随机种子会换到别的符', () => {
        const first: any[] = 创建开局门派状态(角色数据('甲'), 开局配置('仙侠')).兑换列表.filter((good) => good.类型 === '符箓').map((good) => good.物品名称);
        const again: any[] = 创建开局门派状态(角色数据('甲'), 开局配置('仙侠')).兑换列表.filter((good) => good.类型 === '符箓').map((good) => good.物品名称);
        expect(again).toEqual(first);
        const 换种子: any[] = 创建开局门派状态(角色数据('甲'), { ...开局配置('仙侠'), 开局随机种子: 7 }).兑换列表.filter((good) => good.类型 === '符箓').map((good) => good.物品名称);
        expect(new Set([...first, ...换种子]).size).toBeGreaterThan(2);
    });

    it('AI 或旧档留下的「符纸一沓」会被换成成品符，描述与使用效果一起换掉', () => {
        const list: any[] = 规范化门派状态({
            ID: '测试宗',
            名称: '测试宗',
            兑换列表: [
                { id: 'a', 物品名称: '符纸一沓', 类型: '材料', 兑换价格: 35, 库存: 6, 要求职位: '杂役弟子', 描述: '一沓空白符纸，可自行绘制符箓。' }
            ]
        }).兑换列表;
        expect(list).toHaveLength(1);
        expect(isHalfMadeTalisman(list[0].物品名称)).toBe(false);
        expect(获取预置物品图片URL(list[0].物品名称)).toBeTruthy();
        expect(list[0].描述).not.toContain('空白符纸');
        expect(Array.isArray(list[0].使用效果) && list[0].使用效果.length > 0).toBe(true);
    });

    it('兑换落袋后的成品符能补全成可使用的消耗品，且保留写明的使用效果', () => {
        const 符 = 创建开局门派状态(角色数据('端测散人'), 开局配置('仙侠')).兑换列表.find((good: any) => good.类型 === '符箓') as any;
        const entity = 补全门派商品实体字段(符);
        expect(entity.类型).toBe('消耗品');
        expect(entity.使用效果.length).toBeGreaterThan(0);
        expect(entity.使用效果[0].目标属性).toMatch(/杀伤力|防御|身法/);
    });

    it('武侠门派的默认商品同样带品质、描述与预设立绘', () => {
        const list: any[] = 创建开局门派状态(角色数据('端测散人'), 开局配置('武侠')).兑换列表;
        for (const good of list) {
            expect(good.品质).toBeTruthy();
            expect(good.描述).toBeTruthy();
        }
        expect(获取预置物品图片URL('金创药')).toBeTruthy();
        expect(获取预置物品图片URL('软皮护腕')).toBeTruthy();
    });
});
