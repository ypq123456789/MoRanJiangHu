import { describe, it, expect } from 'vitest';
import { 维护到期世界池 } from '../engine/storyV2/worldMaintenance';
import type { 世界数据结构 } from '../types';

const 构造世界 = (): 世界数据结构 => ({
    活跃NPC列表: [],
    待执行事件: [],
    进行中事件: [],
    已结算事件: [],
    世界镜头规划: [],
    江湖史册: [],
    地图: [],
    建筑: [],
    地图层级: [],
    地图建筑: [],
    地图道路: [],
    地图人物: [],
    势力列表: [],
    势力互动历史: [],
    拍卖行待投放物品: []
} as 世界数据结构);

describe('到期世界池确定性维护（群英/史册自动推进）', () => {
    it('进行中事件到期后进入已结算，带显式入史册标记时归档江湖史册', () => {
        const world = 构造世界();
        world.进行中事件 = [{
            事件名: '黑风寨围山',
            类型: '山寨冲突',
            事件说明: '黑风寨聚众封锁山道',
            开始时间: '3027:09:10:08:00' as any,
            预计结束时间: '3027:09:12:08:00' as any,
            当前进展: '官道已被封锁三日',
            已产生影响: ['商路断绝，青石镇粮价上涨'],
            关联人物: ['黑风寨主'],
            关联势力: ['黑风寨'],
            关联地点: ['青石镇'],
            关联分解组: [],
            关联分歧线: [],
            主角参与度: 0.2
        } as any];
        const result = 维护到期世界池(world, '3027:09:13:08:00');

        expect(result.world.进行中事件).toHaveLength(0);
        expect(result.world.已结算事件).toHaveLength(1);
        expect(result.world.已结算事件[0].事件结果).toContain('官道已被封锁三日');
        expect(result.world.江湖史册).toHaveLength(1);
        expect(result.world.江湖史册[0].标题).toBe('黑风寨围山');
        expect(result.迁移摘要).toContain('事件「黑风寨围山」到期结算');
        expect(result.迁移摘要).toContain('事件「黑风寨围山」归档入史册');
    });

    it('未到期的进行中事件与 NPC 行动保持原值', () => {
        const world = 构造世界();
        world.进行中事件 = [{
            事件名: '未到期事件',
            预计结束时间: '3027:09:20:08:00',
            当前进展: '仍在发酵',
            已产生影响: []
        } as any];
        world.活跃NPC列表 = [{
            姓名: '沈清璃',
            当前状态: '正在赶路',
            当前行动: '赴青石镇',
            行动结束时间: '3027:09:20:08:00'
        } as any];
        const result = 维护到期世界池(world, '3027:09:13:08:00');
        expect(result.变更数量).toBe(0);
        expect(result.world).toBe(world);
        expect(result.world.活跃NPC列表[0].当前状态).toBe('正在赶路');
    });

    it('活跃 NPC 行动到期后确定性续段，不再卡在待结算，也不伪造境界/装备结算', () => {
        const world = 构造世界();
        world.活跃NPC列表 = [
            {
                姓名: '谢如烟',
                所属势力: '听雨楼',
                当前位置: '坊市',
                当前状态: '催债中',
                当前行动: '在坊市清点打手',
                行动开始时间: '3027:09:11:08:00',
                行动结束时间: '3027:09:12:08:00'
            } as any,
            {
                // 旧存档里卡死的待结算也要被续段救活
                姓名: '沈清璃',
                当前状态: '待结算',
                当前行动: '赴青石镇',
                行动开始时间: '3027:09:10:08:00',
                行动结束时间: '3027:09:11:08:00'
            } as any,
            {
                姓名: '在场之人',
                当前状态: '[打断]当前在场',
                当前行动: '与主角对峙',
                行动结束时间: '3027:09:11:08:00'
            } as any
        ];
        const result = 维护到期世界池(world, '3027:09:13:08:00');
        const [谢, 沈, 在场] = result.world.活跃NPC列表 as any[];
        expect(谢.当前状态).toBe('行动中');
        expect(谢.上一段行动).toBe('在坊市清点打手');
        expect(谢.当前行动).toContain('复命');
        expect(谢.行动开始时间).toBe('3027:09:13:08:00');
        // 上一段时长 24h，下一段沿用
        expect(谢.行动结束时间).toBe('3027:09:14:08:00');
        expect(谢.行动段数).toBe(2);
        expect(谢.settlement).toBeUndefined();
        expect(沈.当前状态).toBe('行动中');
        expect(沈.上一段行动).toBe('赴青石镇');
        expect(沈.当前行动).toContain('落脚');
        expect(在场.当前状态).toBe('[打断]当前在场');
        expect(result.迁移摘要.some((s) => s.includes('谢如烟后台行动到期，已自动续段'))).toBe(true);
        expect(result.迁移摘要.some((s) => s.includes('沈清璃后台行动到期，已自动续段'))).toBe(true);
    });

    it('活跃 NPC 没有行动结束时间时补齐时间窗，之后能正常到期续段', () => {
        const world = 构造世界();
        world.活跃NPC列表 = [{
            姓名: '无名客',
            当前状态: '潜伏中',
            当前行动: '在客栈盯梢'
        } as any];
        const first = 维护到期世界池(world, '3027:09:13:08:00');
        expect(first.world.活跃NPC列表[0].行动结束时间).toBe('3027:09:13:20:00');
        const second = 维护到期世界池(first.world, '3027:09:14:08:00');
        expect(second.world.活跃NPC列表[0].当前状态).toBe('行动中');
        expect(second.world.活跃NPC列表[0].上一段行动).toBe('在客栈盯梢');
    });

    it('同一结算事件只归档一次，标题同名不会重复入史册', () => {
        const world = 构造世界();
        world.已结算事件 = [{
            事件名: '商路易主',
            事件说明: '镖局接管北线',
            结算时间: '3027:09:12:08:00',
            事件结果: ['北线更替'],
            长期影响: ['商会格局改写'],
            是否进入史册: true,
            关联人物: [],
            关联势力: ['镖局'],
            关联地点: [],
            关联分解组: [],
            关联分歧线: []
        } as any];
        world.江湖史册 = [{
            标题: '商路易主',
            归档时间: '3027:09:12:10:00',
            归档内容: ['既有条目'],
            长期影响: ['商会格局改写'],
            关联人物: [],
            关联势力: [],
            关联地点: [],
            关联分歧线: []
        } as any];
        const result = 维护到期世界池(world, '3027:09:13:08:00');
        expect(result.world.江湖史册).toHaveLength(1);
        expect(result.world.江湖史册[0].归档内容).toEqual(['既有条目']);
    });

    it('当前时间传 {时间: 标准串} 环境对象也能正确判定到期', () => {
        const world = 构造世界();
        world.进行中事件 = [{
            事件名: '环境对象到期测试',
            预计结束时间: '3027:09:12:08:00',
            当前进展: '收尾中',
            已产生影响: ['余波扩散']
        } as any];
        const result = 维护到期世界池(world, { 时间: '3027:09:14:13:45' });
        expect(result.变更数量).toBe(2);
        expect(result.world.已结算事件).toHaveLength(1);
        expect(result.world.江湖史册).toHaveLength(1);
    });

    it('年份不补零时按数值比较，不把跨年事件误判为到期', () => {
        const world = 构造世界();
        world.进行中事件 = [{
            事件名: '十年大计',
            预计结束时间: '3030:01:01:08:00',
            当前进展: '筹备中',
            已产生影响: []
        } as any];
        const result = 维护到期世界池(world, '3029:12:31:08:00');
        expect(result.变更数量).toBe(0);
        expect(result.world.进行中事件).toHaveLength(1);
    });
});

import { 规范化世界状态 } from '../hooks/useGame/storyState';

describe('规范化世界状态保留群英续段字段', () => {
    it('上一段行动/行动段数/npcId/settlement 不被规范化剥掉', () => {
        const normalized = 规范化世界状态({
            活跃NPC列表: [{
                npcId: 'npc-1',
                姓名: '谢如烟',
                所属势力: '听雨楼',
                当前位置: '坊市',
                当前状态: '行动中',
                当前行动: '回听雨楼复命',
                行动开始时间: '3027:09:13:08:00',
                行动结束时间: '3027:09:14:08:00',
                上一段行动: '在坊市清点打手',
                行动段数: 2,
                settlement: { status: 'pending', reason: '待结算' }
            }]
        });
        const npc = normalized.活跃NPC列表[0] as any;
        expect(npc.npcId).toBe('npc-1');
        expect(npc.上一段行动).toBe('在坊市清点打手');
        expect(npc.行动段数).toBe(2);
        expect(npc.settlement).toEqual({ status: 'pending', reason: '待结算' });
    });
});
