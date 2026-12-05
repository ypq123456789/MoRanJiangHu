import { describe, expect, it } from 'vitest';
import { 补齐开局基础衣着, 规范化角色物品容器映射 } from '../hooks/useGame/stateTransforms';
import { 获取预置物品图片URL, 预置物品图片列表 } from '../data/presetItemImages';
import { 构建预设图基础衣着清单文本, 构建预设图物品优先提示词 } from '../prompts/runtime/presetItemNames';

const 创建角色 = (override: Record<string, any> = {}): any => ({
    姓名: '端测散人',
    性别: '男',
    年龄: 18,
    境界: '凡人',
    境界层级: 0,
    所属门派ID: 'none',
    门派职位: '无',
    门派贡献: 0,
    金钱: { 金元宝: 0, 银子: 0, 铜钱: 0 },
    当前精力: 10,
    最大精力: 100,
    当前内力: 0,
    最大内力: 0,
    当前饱腹: 50,
    最大饱腹: 100,
    当前口渴: 50,
    最大口渴: 100,
    当前负重: 0,
    最大负重: 100,
    力量: 1,
    敏捷: 1,
    体质: 1,
    根骨: 1,
    悟性: 1,
    福源: 1,
    头部当前血量: 10,
    头部最大血量: 10,
    胸部当前血量: 10,
    胸部最大血量: 10,
    腹部当前血量: 10,
    腹部最大血量: 10,
    左手当前血量: 10,
    左手最大血量: 10,
    右手当前血量: 10,
    右手最大血量: 10,
    左腿当前血量: 10,
    左腿最大血量: 10,
    右腿当前血量: 10,
    右腿最大血量: 10,
    装备: {},
    物品列表: [],
    功法列表: [],
    技艺: {},
    ...override
});

const 开局窗口 = { 题材模式: '武侠', 启用饱腹口渴系统: true, 补建缺失装备引用: true };
const 衣物 = (role: any) => role.物品列表.filter((item: any) => item.类型 === '防具').map((item: any) => `${item.ID}:${item.名称}`);
const 兜底前缀 = /^itm_base_/;

// v2.0.14–v2.0.16 真实开局（三局存档）里 AI 生成的衣物；兜底硬编码的是另一套名字，所以「同名去重」永远拦不住。
// 真实存档里 AI 衣物带着防御数值，自动装备评分高于兜底的空白衣物，所以槽位最终穿的是 AI 这一套。
const AI衣物 = [
    { ID: 'Item001', 名称: '灰布杂役短褂', 类型: '防具', 品质: '凡品', 物理防御: 1, 内功防御: 0, 当前耐久: 20, 最大耐久: 20, 价值: 30, 堆叠数量: 1 },
    { ID: 'Item002', 名称: '粗布长裤', 类型: '防具', 品质: '凡品', 物理防御: 1, 内功防御: 0, 当前耐久: 20, 最大耐久: 20, 价值: 30, 堆叠数量: 1 },
    { ID: 'Item003', 名称: '旧布鞋', 类型: '防具', 品质: '凡品', 物理防御: 1, 内功防御: 0, 当前耐久: 20, 最大耐久: 20, 价值: 30, 堆叠数量: 1 }
];
const 空装备 = { 胸部: '无', 腿部: '无', 足部: '无' };

describe('开局衣物：AI 是唯一来源，代码不得在 AI 落地前塞衣服', () => {
    it('开场基态 / 开局角色规范化（AI 数据落地前）不会凭空补出 itm_base 衣物', () => {
        const role = 规范化角色物品容器映射(创建角色(), 开局窗口);
        expect(role.物品列表.filter((item: any) => 兜底前缀.test(String(item.ID)))).toHaveLength(0);
        expect(role.装备.胸部).toBe('无');
        expect(role.装备.腿部).toBe('无');
        expect(role.装备.足部).toBe('无');
    });

    it('复现真实时序：先规范化空角色，再让 AI 写入衣物——背包只有 AI 那一套，鞋穿的是 AI 的鞋', () => {
        const base: any = 规范化角色物品容器映射(创建角色(), 开局窗口);
        base.物品列表 = [...AI衣物];
        base.装备 = { ...base.装备, 胸部: 'Item001', 腿部: 'Item002', 足部: 'Item003' };
        const finalRole: any = 规范化角色物品容器映射(
            补齐开局基础衣着(base, { 题材模式: '武侠' }),
            { 题材模式: '武侠', 启用饱腹口渴系统: true }
        );
        expect(衣物(finalRole)).toEqual(['Item001:灰布杂役短褂', 'Item002:粗布长裤', 'Item003:旧布鞋']);
        expect(finalRole.装备.足部).toBe('Item003');
    });

    it('收尾保险：AI 已经给了整套衣物时一件都不加', () => {
        const role = 创建角色({ 物品列表: [...AI衣物], 装备: { 胸部: 'Item001', 腿部: 'Item002', 足部: 'Item003' } });
        const before = JSON.stringify(role.物品列表);
        补齐开局基础衣着(role, { 题材模式: '武侠' });
        expect(JSON.stringify(role.物品列表)).toBe(before);
        expect(role.装备).toEqual({ 胸部: 'Item001', 腿部: 'Item002', 足部: 'Item003' });
    });

    it('收尾保险：AI 完全没给衣物时才补一套，且名字来自预设立绘库', () => {
        const role = 补齐开局基础衣着(创建角色({ 装备: { ...空装备 } }), { 题材模式: '武侠' });
        expect(role.装备.胸部).toBe('itm_base_上装');
        expect(role.装备.腿部).toBe('itm_base_下装');
        expect(role.装备.足部).toBe('itm_base_鞋');
        const names = role.物品列表.map((item: any) => item.名称);
        expect(names).toHaveLength(3);
        for (const name of names) expect(获取预置物品图片URL(name, '防具', '凡品')).toBeTruthy();
    });

    it('收尾保险逐槽位判断：只缺下装就只补下装；背包里已有同类衣物时直接穿上而不是再造一件', () => {
        const role = 创建角色({
            物品列表: [
                { ID: 'Item001', 名称: '灰布杂役短褂', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item003', 名称: '旧布鞋', 类型: '防具', 品质: '凡品', 堆叠数量: 1 }
            ],
            装备: { 胸部: 'Item001', 腿部: '无', 足部: '无' }
        });
        补齐开局基础衣着(role, { 题材模式: '武侠' });
        expect(role.装备.胸部).toBe('Item001');
        expect(role.装备.足部).toBe('Item003');
        expect(role.装备.腿部).toBe('itm_base_下装');
        expect(衣物(role)).toHaveLength(3);

        const 未穿上衣 = 创建角色({
            物品列表: [{ ID: 'Item009', 名称: '粗布青衫', 类型: '防具', 品质: '凡品', 堆叠数量: 1 }],
            装备: { ...空装备 }
        });
        补齐开局基础衣着(未穿上衣, { 题材模式: '武侠' });
        expect(未穿上衣.装备.胸部).toBe('Item009');
        expect(未穿上衣.物品列表.filter((item: any) => item.ID === 'itm_base_上装')).toHaveLength(0);
    });

    it('现代题材的保险衣物同样带预设立绘，不会出现粗布长衫', () => {
        const role = 补齐开局基础衣着(创建角色({ 装备: { ...空装备 } }), { 题材模式: '现代都市' });
        for (const item of role.物品列表) {
            expect(获取预置物品图片URL(item.名称, '防具', '凡品')).toBeTruthy();
            expect(item.名称).not.toMatch(/布衣|长衫|马褂/);
        }
    });
});

describe('v2.0.14–v2.0.16 留下的兜底孤儿衣物修复', () => {
    it('槽位已被 AI 衣物穿住时，兜底那一件从背包移除', () => {
        const role = 规范化角色物品容器映射(创建角色({
            物品列表: [
                { ID: 'itm_base_上装', 名称: '青布短褂', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'itm_base_下装', 名称: '粗布长裤', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
                ...AI衣物
            ],
            装备: { 胸部: 'Item001', 腿部: 'Item002', 足部: 'Item003' }
        }), 开局窗口);
        expect(role.物品列表.filter((item: any) => 兜底前缀.test(String(item.ID)))).toHaveLength(0);
        expect(衣物(role)).toHaveLength(3);
        expect(role.装备.腿部).toBe('Item002');
    });

    it('身上正穿着的兜底衣物、以及玩家自己脱下来收进背包的兜底衣物都不会被清', () => {
        const role = 规范化角色物品容器映射(创建角色({
            物品列表: [
                { ID: 'itm_base_上装', 名称: '青布短褂', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'itm_base_下装', 名称: '粗布长裤', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item003', 名称: '旧布鞋', 类型: '防具', 品质: '凡品', 堆叠数量: 1 }
            ],
            装备: { 胸部: 'itm_base_上装', 腿部: '无', 足部: 'Item003' }
        }), 开局窗口);
        expect(衣物(role)).toEqual(['itm_base_上装:青布短褂', 'itm_base_下装:粗布长裤', 'Item003:旧布鞋']);
    });
});

describe('预设图物品优先提示词：示例与基础衣着都来自注册表', () => {
    it('提示词里的示例名全部带预设立绘，不再出现库里没有的名字', () => {
        const 提示词 = 构建预设图物品优先提示词();
        expect(提示词).not.toContain('麻布短褂');
        expect(提示词).not.toContain('麻鞋');
        const 指引行 = 提示词.split('\n').filter((line) => line.startsWith('- ') && line.includes('凡品（'));
        expect(指引行).toHaveLength(1);
        const 示例 = 指引行[0].match(/凡品（([^）]+)）/)?.[1].split('、') || [];
        expect(示例.length).toBeGreaterThanOrEqual(3);
        for (const name of 示例) expect(获取预置物品图片URL(name)).toBeTruthy();
    });

    it('基础衣着按上装/下装/鞋给出，每个名字都在注册表里且属于凡品防具', () => {
        const 清单 = 构建预设图基础衣着清单文本();
        for (const 部位 of ['上装', '下装', '鞋']) expect(清单).toContain(`- ${部位}（`);
        const names = 清单.split('\n').flatMap((line) => line.split('：')[1].split('、')).filter(Boolean);
        expect(names.length).toBeGreaterThan(5);
        for (const name of names) {
            expect(预置物品图片列表.some((item) => item.名称 === name && item.类型 === '防具' && item.品质 === '凡品')).toBe(true);
        }
        // 甲胄护具不是「一套衣服」
        expect(names.some((name) => /甲|护腕|护腿|头盔|口罩|手套/.test(name))).toBe(false);
    });

    it('提示词要求每人只带一套，并直接引用背景已发放的衣物', () => {
        const 提示词 = 构建预设图物品优先提示词();
        expect(提示词).toContain('只带**一套**日常衣着');
        expect(提示词).toContain('不要再造一套');
    });
});
