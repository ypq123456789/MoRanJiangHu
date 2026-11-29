import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
    功法入口应可见,
    格式化世界纪年,
    应用世界纪年到开局时间,
    是否占位开局时间,
    由世界纪年合成开局时间,
    规范化世界纪年
} from '../utils/worldEra';
import { 合并世界基底到开场状态, 创建开场基础状态 } from '../hooks/useGame/storyState';
import { 规范化开局配置 } from '../utils/openingConfig';

describe('功法入口的接线契约', () => {
    it('App 里所有「功法」菜单分支的开关都必须用 功法入口可见，不能再残留 启用修炼体系', () => {
        const source = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');
        // 桌面右侧菜单、手机快捷菜单（英文 id）、手机「全部功能」抽屉（中文名）三条路径都是 switch 分支
        const branches = [...source.matchAll(/case '(kungfu|功法)':\s*\n\s*if \(([^)]+)\)/g)];
        expect(branches.length).toBeGreaterThanOrEqual(2);
        for (const [, , guard] of branches) {
            expect(guard).toBe('功法入口可见');
        }
        // 任何「功法」分支都不得再挂在旧开关上：否则入口显示了、点击却只关抽屉不开面板
        expect(source).not.toMatch(/case '(?:kungfu|功法)':\s*\n\s*if \(启用修炼体系\)/);
    });
});

describe('世界纪年（开局真实纪年）', () => {
    it('规范化世界纪年：接受年份字段的各种别名，缺年份返回 null', () => {
        expect(规范化世界纪年({ 纪年名: '灵历', 开局年份: '1200', 开局月份: 2, 开局日: 30 })).toMatchObject({ 开局年份: 1200, 开局月份: 2, 开局日: 30 });
        expect(规范化世界纪年({ 当前年份: 88 })).toMatchObject({ 开局年份: 88, 开局月份: 0, 开局日: 0, 纪年名: '纪年' });
        expect(规范化世界纪年({ 纪年名: '天启历' })).toBeNull();
        // 提示词禁止写成 1 年：校验口径一致，第 1 年视为无效纪年（触发修补，而不是开局停在 1 年）
        expect(规范化世界纪年({ 纪年名: '天启历', 开局年份: 1, 开局月份: 1, 开局日: 1 })).toBeNull();
        expect(规范化世界纪年({ 纪年名: '天启历', 开局年份: 2 })).toMatchObject({ 开局年份: 2 });
        expect(规范化世界纪年(null)).toBeNull();
        expect(规范化世界纪年('x')).toBeNull();
    });

    it('格式化世界纪年：年号优先，月日缺省时省略', () => {
        expect(格式化世界纪年({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8, 纪年说明: '' })).toBe('天启327年·3月8日');
        expect(格式化世界纪年({ 纪年名: '灵历', 年号: '', 开局年份: 1200, 开局月份: 0, 开局日: 0, 纪年说明: '' })).toBe('灵历1200年');
        expect(格式化世界纪年(null)).toBe('');
    });

    it('由世界纪年合成开局时间：沿用参考时间的时分，月日缺省回落 1 月 1 日', () => {
        const era = 规范化世界纪年({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8 });
        expect(由世界纪年合成开局时间(era, '1:01:01:06:00')).toBe('327:03:08:06:00');
        const noMonth = 规范化世界纪年({ 当前年份: 88 });
        expect(由世界纪年合成开局时间(noMonth, '1:01:01:08:30')).toBe('88:01:01:08:30');
        expect(由世界纪年合成开局时间(null, '1:01:01:06:00')).toBeNull();
    });

    it('是否占位开局时间：只认默认占位串本身，玩家自定义的第 1 年日期不算占位', () => {
        expect(是否占位开局时间('1:01:01:00:00')).toBe(true);
        expect(是否占位开局时间(undefined)).toBe(true);
        expect(是否占位开局时间('garbage')).toBe(true);
        expect(是否占位开局时间('1:03:08:06:00')).toBe(false);
        expect(是否占位开局时间('1:01:01:06:00')).toBe(false);
        expect(是否占位开局时间('1:01:01:00:01')).toBe(false);
        expect(是否占位开局时间('8:02:03:04:05')).toBe(false);
        expect(是否占位开局时间('327:03:08:06:00')).toBe(false);
    });

    it('应用世界纪年到开局时间：占位时间被纪年替换，玩家自定义时间原样保留', () => {
        const era = 规范化世界纪年({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8 });
        expect(应用世界纪年到开局时间('1:01:01:00:00', era)).toBe('327:03:08:00:00');
        expect(应用世界纪年到开局时间('8:02:03:04:05', era)).toBe('8:02:03:04:05');
        // 玩家把开局时间设在第 1 年：只差年份等于 1 不能被当成占位，否则会被纪年覆盖
        expect(应用世界纪年到开局时间('1:03:08:06:00', era)).toBe('1:03:08:06:00');
        expect(应用世界纪年到开局时间('1:01:01:00:00', null)).toBe('1:01:01:00:00');
    });

    it('合并世界基底到开场状态：默认开局时间被世界纪年替换，环境.时间 与 游戏初始时间 同步', () => {
        const base = 创建开场基础状态({ 姓名: '测试侠' } as any, {} as any, 规范化开局配置({}));
        expect(base.环境.时间).toBe('1:01:01:00:00');
        const era = 规范化世界纪年({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8, 纪年说明: '天启二十七年。' });
        const merged = 合并世界基底到开场状态(base, {
            mapLayers: [
                { ID: 'r1', 名称: '太初灵界', 层级: '寰宇', 父级ID: '' },
                { ID: 'c1', 名称: '东离州陆', 层级: '大地点', 父级ID: 'r1' },
                { ID: 'p1', 名称: '青岚郡', 层级: '中地点', 父级ID: 'c1' },
                { ID: 't1', 名称: '青溪镇', 层级: '小地点', 父级ID: 'p1' }
            ] as any,
            factions: [],
            世界纪年: era
        });
        expect(merged.游戏初始时间).toBe('327:03:08:00:00');
        expect(merged.环境.时间).toBe('327:03:08:00:00');
        expect(merged.环境.天气?.结束日期).toBe('327:03:08:00:00');
    });

    it('合并世界基底到开场状态：玩家自定义了开局时间时，纪年不得覆盖', () => {
        const base = 创建开场基础状态({ 姓名: '测试侠' } as any, {} as any, 规范化开局配置({ 自定义开局时间: '12:3:4:5:6' }));
        const era = 规范化世界纪年({ 开局年份: 327, 开局月份: 3, 开局日: 8 });
        const merged = 合并世界基底到开场状态(base, { mapLayers: [], factions: [], 世界纪年: era });
        expect(merged.游戏初始时间).toBe('12:03:04:05:06');
        expect(merged.环境.时间).toBe('12:03:04:05:06');
    });

    it('合并世界基底到开场状态：没有纪年时保持原行为（占位时间不变）', () => {
        const base = 创建开场基础状态({ 姓名: '测试侠' } as any, {} as any, 规范化开局配置({}));
        const merged = 合并世界基底到开场状态(base, { mapLayers: [], factions: [], 世界纪年: null });
        expect(merged.游戏初始时间).toBe('1:01:01:00:00');
    });

    it('合并世界基底到开场状态：只给开局房间补一条通路，不替其他场所凭空编造连接', () => {
        const base = 创建开场基础状态({ 姓名: '测试侠' } as any, {} as any, 规范化开局配置({
            自定义开局时间: '1:01:01:06:00',
            开局地点: { 大地点: '东离州陆', 中地点: '青岚郡', 小地点: '青溪镇', 具体地点: '破瓦巷杨家旧屋' }
        } as any));
        base.环境 = { ...base.环境, 大地点: '东离州陆', 中地点: '青岚郡', 小地点: '青溪镇', 具体地点: '杨家旧屋' } as any;
        const layer = (ID: string, 名称: string, 层级: string, 父级ID: string, 连通房间: string[] = []) =>
            ({ ID, 名称, 层级, 父级ID, 描述: '', 连通房间 }) as any;
        const merged = 合并世界基底到开场状态(base, {
            mapLayers: [
                layer('r1', '太初灵界', '寰宇', ''),
                layer('c1', '东离州陆', '大地点', 'r1'),
                layer('p1', '青岚郡', '中地点', 'c1'),
                layer('t1', '青溪镇', '小地点', 'p1'),
                // 开局所在场所：两间房都没有通路 → 只给开局房间补一条
                layer('v1', '杨家旧屋', '区地点', 't1'),
                layer('hall', '正堂', '子地点', 'v1'),
                layer('cellar', '地窖', '子地点', 'v1'),
                // 与开局无关的场所：同样没有通路 → 不得被补造连接
                layer('v2', '城隍庙', '区地点', 't1'),
                layer('hall2', '前殿', '子地点', 'v2'),
                layer('hall3', '后殿', '子地点', 'v2')
            ],
            factions: [],
            世界纪年: null
        });
        const layers = merged.世界.地图层级 as any[];
        // 合并时地图节点 ID 会被规范化成 DT-xxx，所以按名称查
        const room = (name: string) => layers.find(l => l.名称 === name);
        // 开局房间（环境的具体地点定位到「杨家旧屋」→ 取其第一个房间「正堂」）获得一条通路
        const openingRoom = room('正堂');
        const openingHasExit = (openingRoom?.连通房间 || []).includes('地窖')
            || (room('地窖')?.连通房间 || []).includes('正堂');
        expect(openingHasExit).toBe(true);
        // 其他场所保持模型原样，不被凭空连通
        expect(room('前殿')?.连通房间 || []).toEqual([]);
        expect(room('后殿')?.连通房间 || []).toEqual([]);
    });
});

describe('功法入口可见性', () => {
    it('修炼开关开启时始终可见', () => {
        expect(功法入口应可见({}, true)).toBe(true);
        expect(功法入口应可见(null, true, true)).toBe(true);
    });

    it('修炼开关关闭且玩家未手动关闭：存档里已有功法或非凡人境界时仍可见（自定义题材包 usesCultivation=false 的修仙档）', () => {
        expect(功法入口应可见({ 功法列表: [{ 名称: '青崖引气诀' }] }, false)).toBe(true);
        expect(功法入口应可见({ 境界: '炼气三层' }, false)).toBe(true);
        expect(功法入口应可见({ 境界: '筑基期' }, false)).toBe(true);
    });

    it('修炼开关关闭且玩家未手动关闭：没有功法且境界为空 / 凡人时不可见', () => {
        expect(功法入口应可见({}, false)).toBe(false);
        expect(功法入口应可见({ 功法列表: [] }, false)).toBe(false);
        expect(功法入口应可见({ 功法列表: [{ 名称: '' }] }, false)).toBe(false);
        expect(功法入口应可见({ 境界: '凡人' }, false)).toBe(false);
        expect(功法入口应可见({ 境界: '普通人' }, false)).toBe(false);
        expect(功法入口应可见({ 境界: '普通人一阶' }, false)).toBe(false);
        expect(功法入口应可见({ 境界: '普通人四阶' }, false)).toBe(false);
        expect(功法入口应可见({ 境界: '未入境' }, false)).toBe(false);
        // 现代题材的「熟练者」起已经不算凡人，不能被普通人的阶位规则一并吞掉
        expect(功法入口应可见({ 境界: '熟练者一阶' }, false)).toBe(true);
    });

    it('玩家在设置页主动关闭修炼体系后，即使存档里有功法和境界也一律隐藏（尊重玩家选择）', () => {
        expect(功法入口应可见({ 功法列表: [{ 名称: '青崖引气诀' }], 境界: '筑基' }, false, true)).toBe(false);
    });
});
