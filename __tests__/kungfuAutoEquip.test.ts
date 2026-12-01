import { describe, expect, it } from 'vitest';
import {
    规范化功法装配,
    一键最优装配功法,
    创建空功法装配,
    判定功法适用槽位
} from '../utils/cultivationSystem';
import type { 功法结构 } from '../models/kungfu';

/**
 * 开局功法自动装配回归（#27）。
 *
 * 玩家反馈：开局 AI 已生成多门功法但装配槽位全空/未满，战斗面板加成不生效，
 * 需要玩家手动逐门装配。根因：规范化功法装配 的「首次自动装配」只覆盖
 * 完全没有装配对象的旧档/新开局，AI 写入全空装配对象时被 hasExplicitSlotObject 跳过。
 *
 * 修复策略：
 * - 缺口自动补装：槽位有空 + 未开手动管理 → 未装配功法按「品质 > 修习进展」填入；
 * - 功法装配手动管理 标志（玩家在功法界面装配/卸下时设置）作为总闸门，
 *   开启后保留玩家的空槽意愿，任何自动补装不再发生。
 */

const 构建功法 = (id: string, name: string, type: string, quality: string, 重数 = 1): 功法结构 => ({
    ID: id,
    名称: name,
    描述: '',
    类型: type as 功法结构['类型'],
    品质: quality as 功法结构['品质'],
    来源: '',
    当前重数: 重数,
    最高重数: 5,
    当前熟练度: 0,
    升级经验: 100,
    突破条件: '',
    境界限制: '',
    大成方向: '',
    圆满效果: '',
    武器限制: [],
    消耗类型: '内力',
    消耗数值: 5,
    施展耗时: '',
    冷却时间: '',
    基础伤害: 10,
    加成属性: '力量',
    加成系数: 1,
    内力系数: 0.2,
    伤害类型: '物理',
    目标类型: '单体',
    最大目标数: 1,
    重数描述映射: [],
    附带效果: [],
    被动修正: [],
    境界特效: []
});

const 测试功法列表 = [
    构建功法('a1', '混元心经', '内功', '极品'),
    构建功法('a2', '青锋剑法', '外功', '上品'),
    构建功法('a3', '梯云纵', '轻功', '良品'),
    构建功法('a4', '吐纳术', '内功', '凡品'),
    构建功法('a5', '罗汉拳', '外功', '凡品'),
    构建功法('a6', '破风刀法', '外功', '传说'),
    构建功法('a7', '玄冥掌', '外功', '良品')
];

describe('开局功法自动装配', () => {
    it('AI 写入全空装配对象时自动补装（品质优先）', () => {
        const slots = 规范化功法装配(测试功法列表, { 主修心法: null, 辅修心法: [], 外功招式: [], 身法遁法: null });
        // 主修收品质最高的 inner（极品混元心经），身法收唯一 movement（梯云纵）
        expect(slots.主修心法).toBe('a1');
        expect(slots.身法遁法).toBe('a3');
        // 外功 3 槽按品质序：传说破风刀法 → 上品青锋剑法 → 良品玄冥掌
        expect(slots.外功招式).toEqual(['a6', 'a2', 'a7']);
    });

    it('旧档无装配对象时首次自动装配仍然生效', () => {
        const slots = 规范化功法装配(测试功法列表, null);
        expect(slots.主修心法).toBe('a1');
        expect(slots.身法遁法).toBe('a3');
        expect(slots.外功招式).toHaveLength(3);
    });

    it('AI 部分装配时剩余空槽自动补满', () => {
        const slots = 规范化功法装配(测试功法列表, { 主修心法: null, 辅修心法: [], 外功招式: ['a5'], 身法遁法: null });
        expect(slots.主修心法).toBe('a1');
        expect(slots.身法遁法).toBe('a3');
        // a5（凡品罗汉拳）保留，剩余按品质补：a6 传说、a2 上品、a7 良品 → 外功满 3
        expect(slots.外功招式).toHaveLength(3);
        expect(slots.外功招式).toContain('a5');
        expect(slots.外功招式).toContain('a6');
    });

    it('槽位全满时不再调整既有装配', () => {
        const slots = 规范化功法装配(测试功法列表, {
            主修心法: 'a1',
            辅修心法: ['a4'],
            外功招式: ['a5', 'a6', 'a7'],
            身法遁法: 'a3'
        });
        expect(slots.主修心法).toBe('a1');
        expect(slots.辅修心法).toEqual(['a4']);
        expect(slots.外功招式).toEqual(['a5', 'a6', 'a7']);
        expect(slots.身法遁法).toBe('a3');
    });

    it('手动管理标志开启时保留全空意愿（玩家显式卸空）', () => {
        const slots = 规范化功法装配(
            测试功法列表,
            { 主修心法: null, 辅修心法: [], 外功招式: [], 身法遁法: null },
            { 禁止自动补装: true }
        );
        expect(slots.主修心法).toBeNull();
        expect(slots.辅修心法).toEqual([]);
        expect(slots.外功招式).toEqual([]);
        expect(slots.身法遁法).toBeNull();
    });

    it('同品质功法按修习进展（重数）优先', () => {
        const 深修凡品 = [构建功法('b1', '长生功', '内功', '凡品', 4), 构建功法('b2', '坐忘功', '内功', '凡品', 1)];
        const slots = 规范化功法装配(深修凡品, null);
        // 同为凡品，第 4 重者优先占主修
        expect(slots.主修心法).toBe('b1');
    });

    it('一键最优装配：品质最高者占主修/身法，其余填满辅修与外功', () => {
        const res = 一键最优装配功法(测试功法列表, null);
        expect(res.slots.主修心法).toBe('a1'); // 极品 inner
        expect(res.slots.身法遁法).toBe('a3'); // 唯一 movement
        expect(res.slots.外功招式).toContain('a6'); // 传说外功必入
        expect(res.slots.外功招式).toHaveLength(3);
        expect(res.message).toContain('已按品质自动装配');
    });

    it('一键最优装配：替换被低品质功法占据的主修槽', () => {
        const res = 一键最优装配功法(测试功法列表, {
            主修心法: 'a4', // 凡品吐纳术占主修
            辅修心法: [],
            外功招式: [],
            身法遁法: null
        });
        expect(res.slots.主修心法).toBe('a1'); // 极品混元心经接管
        expect(res.slots.主修心法).not.toBe('a4');
    });

    it('一键最优装配：空功法列表给出兜底文案', () => {
        const res = 一键最优装配功法([], 创建空功法装配());
        expect(res.slots).toEqual(创建空功法装配());
        expect(res.message).toContain('尚无');
    });

    it('判定功法适用槽位：轻功/遁法只进身法，内功可主修/辅修，其余进外功', () => {
        expect(判定功法适用槽位(构建功法('c1', '梯云纵', '轻功', '良品'))).toEqual(['身法遁法']);
        expect(判定功法适用槽位(构建功法('c2', '混元心经', '内功', '良品'))).toEqual(['主修心法', '辅修心法']);
        expect(判定功法适用槽位(构建功法('c3', '青锋剑法', '外功', '良品'))).toEqual(['外功招式']);
    });
});
