import { describe, expect, it, vi } from 'vitest';
import { 执行响应命令处理 } from '../hooks/useGame/responseCommandProcessor';
import {
    规范化环境信息,
    规范化社交列表,
    规范化角色物品容器映射
} from '../hooks/useGame/stateTransforms';
import { 净化开局建档硬字段命令, 提取开局建档硬字段 } from '../utils/openingProfileGuard';

const 建档角色 = (overrides: Record<string, unknown> = {}) => ({
    姓名: '沈砚',
    性别: '男',
    年龄: 24,
    出生日期: '3月7日',
    称号: '初出茅庐',
    力量: 12, 敏捷: 11, 体质: 10, 根骨: 9, 悟性: 13, 福源: 8,
    外貌: '相貌平常',
    性格: '沉稳',
    天赋列表: [{ 名称: '过目不忘', 描述: '玩家原文描述', 效果: '' }],
    出身背景: { 名称: '猎户之子', 描述: '玩家原文背景', 效果: '' },
    装备: {},
    物品列表: [],
    ...overrides
});

describe('净化开局建档硬字段命令', () => {
    it('丢弃改写年龄/性别/六维的命令，保留写回相同值的命令', () => {
        const role = 建档角色();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.年龄', value: 16 }, role)).toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: 'gameState.角色.性别', value: '女' }, role)).toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.力量', value: 99 }, role)).toBeNull();
        expect(净化开局建档硬字段命令({ action: 'delete', key: '角色.出生日期' }, role)).toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.年龄', value: 24 }, role)).not.toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.年龄', value: '24' }, role)).not.toBeNull();
    });

    it('外貌/性格放行，玩家留空字段允许 AI 补全', () => {
        const role = 建档角色({ 性别: '未设定', 称号: '' });
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.外貌', value: '剑眉星目，衣着朴素。' }, role)).not.toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.性格', value: '沉稳内敛，遇事不慌。' }, role)).not.toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.性别', value: '女' }, role)).not.toBeNull();
        expect(净化开局建档硬字段命令({ action: 'set', key: '角色.称号', value: '青衫客' }, role)).not.toBeNull();
        expect(提取开局建档硬字段(role)).not.toHaveProperty('性别');
    });

    it('整对象 set 角色 时回填硬字段，其余字段照常', () => {
        const role = 建档角色();
        const result = 净化开局建档硬字段命令({
            action: 'set',
            key: '角色',
            value: { 姓名: '沈砚', 年龄: 15, 性别: '女', 力量: 1, 外貌: '润色后的外貌' }
        }, role);
        expect(result.value).toMatchObject({ 年龄: 24, 性别: '男', 力量: 12, 外貌: '润色后的外貌' });
    });
});

const 构建依赖 = () => ({
    规范化环境信息,
    规范化社交列表,
    规范化世界状态: (raw?: any) => raw || { 地图层级: [] },
    规范化战斗状态: (raw?: any) => raw || {},
    规范化门派状态: (raw?: any) => raw || {},
    规范化剧情状态: (raw?: any) => raw || {},
    规范化剧情规划状态: (raw?: any) => raw || {},
    规范化女主剧情规划状态: (raw?: any) => raw,
    规范化同人剧情规划状态: (raw?: any) => raw,
    规范化同人女主剧情规划状态: (raw?: any) => raw,
    规范化角色物品容器映射,
    战斗结束自动清空: (battle: any) => battle,
    设置角色: vi.fn(), 设置环境: vi.fn(), 设置社交: vi.fn(), 设置世界: vi.fn(),
    设置战斗: vi.fn(), 设置玩家门派: vi.fn(), 设置任务列表: vi.fn(), 设置约定列表: vi.fn(),
    设置剧情: vi.fn(), 设置剧情规划: vi.fn(), 设置女主剧情规划: vi.fn(),
    设置同人剧情规划: vi.fn(), 设置同人女主剧情规划: vi.fn(),
    境界配置: undefined
} as any);

const 执行并取角色 = (commands: any[], options?: any) => {
    const state = {
        角色: 规范化角色物品容器映射(建档角色() as any),
        环境: 规范化环境信息({ 时间: '1:01:01:08:00', 大地点: '青云州' }),
        社交: [], 世界: { 地图层级: [] } as any, 战斗: {} as any,
        玩家门派: { ID: 'none', 名称: '无门无派' } as any,
        任务列表: [], 约定列表: [], 剧情: {} as any, 剧情规划: {} as any
    };
    const result = 执行响应命令处理(
        { logs: [], tavern_commands: commands } as any,
        state as any,
        构建依赖(),
        undefined,
        { applyState: false, ...options }
    );
    return result.角色 as any;
};

describe('开局建档硬字段锁定（命令处理链）', () => {
    it('开局阶段 AI 改年龄/六维被丢弃，天赋背景玩家原文优先且不被删除', () => {
        const role = 执行并取角色([
            { action: 'set', key: '角色.年龄', value: 16 },
            { action: 'set', key: '角色.力量', value: 99 },
            { action: 'set', key: '角色.天赋列表', value: [{ 名称: '过目不忘', 描述: 'AI 改写', 效果: 'AI 补的效果' }] },
            { action: 'set', key: '角色.出身背景', value: { 名称: '猎户之子', 描述: 'AI 改写背景', 效果: 'AI 补的效果' } }
        ], { isOpeningRound: true });
        expect(role.年龄).toBe(24);
        expect(role.力量).toBe(12);
        expect(role.天赋列表[0]).toMatchObject({ 描述: '玩家原文描述', 效果: 'AI 补的效果' });
        expect(role.出身背景).toMatchObject({ 描述: '玩家原文背景', 效果: 'AI 补的效果' });
    });

    it('开局阶段 AI 漏写玩家天赋时保留原天赋', () => {
        const role = 执行并取角色([
            { action: 'set', key: '角色.天赋列表', value: [] }
        ], { isOpeningRound: true });
        expect(role.天赋列表.map((t: any) => t.名称)).toContain('过目不忘');
    });

    it('正常回合不锁定，年龄可随剧情推进', () => {
        const role = 执行并取角色([
            { action: 'set', key: '角色.年龄', value: 25 }
        ]);
        expect(role.年龄).toBe(25);
    });
});
