import { describe, expect, it } from 'vitest';
import {
    NPC属于地图视图,
    NPC显式位置命中任一,
    选择NPC匹配地图节点,
    校验人物房间层级,
    检查主角落点房间,
} from '../utils/mapNpcLocation';
import { 构建地点树 } from '../utils/locationTree';

const nodes = [
    { ID: 'inn', 名称: '悦来客栈' },
    { ID: 'smith', 名称: '铁匠铺' },
] as any;

describe('地图 NPC 位置匹配', () => {
    it('会把同一城镇内有明确当前位置的 NPC 分配到对应建筑', () => {
        const npc = { 姓名: '张铁匠', 当前位置: '铁匠铺', 是否在场: false };

        const matched = 选择NPC匹配地图节点(npc, nodes, {
            env: { 小地点: '东市坊', 具体地点: '悦来客栈' },
            currentLocationName: '悦来客栈',
        });

        expect(matched?.ID).toBe('smith');
    });

    it('只写是否在场的 NPC 会兜底到当前具体地点', () => {
        const npc = { 姓名: '小二', 是否在场: true };

        const matched = 选择NPC匹配地图节点(npc, nodes, {
            env: { 小地点: '东市坊', 具体地点: '悦来客栈' },
            currentLocationName: '悦来客栈',
        });

        expect(matched?.ID).toBe('inn');
    });

    it('有明确远处位置的 NPC 不会因为是否在场兜底到当前房间', () => {
        const npc = { 姓名: '巡城卫', 当前位置: '城门', 是否在场: true };

        expect(NPC显式位置命中任一(npc, ['悦来客栈'])).toBe(false);
        expect(NPC属于地图视图(npc, [], {
            env: { 小地点: '东市坊', 具体地点: '悦来客栈' },
            currentLocationName: '悦来客栈',
            viewNodeName: '悦来客栈',
            viewPathNames: ['中原', '洛阳城', '东市坊', '悦来客栈'],
        })).toBe(false);
    });
});

describe('主角落点必须在房间层', () => {
    const 地图层级 = [
        { ID: 'w', 名称: '寰宇', 层级: '寰宇', 父级ID: '' },
        { ID: 'a', 名称: '东境', 层级: '大地点', 父级ID: 'w' },
        { ID: 'ab', 名称: '青溪', 层级: '中地点', 父级ID: 'a' },
        { ID: 'abc', 名称: '青溪镇', 层级: '小地点', 父级ID: 'ab' },
        { ID: 'v', 名称: '青石小院', 层级: '区地点', 父级ID: 'abc' },
        { ID: 'r1', 名称: '东厢旧室', 层级: '子地点', 父级ID: 'v' }
    ];
    const env = { 大地点: '东境', 中地点: '青溪', 小地点: '青溪镇', 具体地点: '青石小院' } as any;

    it('具体地点只写到场所时，主角停在该场所（不冒充唯一历史房间），此时算未落到房间', () => {
        const tree = 构建地点树({ 地图层级 } as any, env);
        expect(tree.当前节点?.ID).toBe('v');
        expect(检查主角落点房间(tree)).toBe('');
        // 场所已有房间，但主角位置字段只写到场所：舆图上会画画在建筑框里，需要正文补房间名。
        const { 全部在房间, 越界 } = 校验人物房间层级([tree.根节点!], 'v', [], '主角');
        expect(全部在房间).toBe(false);
        expect(越界[0]).toMatchObject({ 姓名: '主角', 地点: '青石小院', 层级: '区地点' });
    });

    it('场所里一个房间都没有时报告主角停在场所层', () => {
        const tree = 构建地点树({ 地图层级: 地图层级.filter(node => node.层级 !== '子地点') } as any, env);
        expect(tree.当前节点?.ID).toBe('v');
        expect(检查主角落点房间(tree)).toContain('还没有房间节点');
    });

    it('角色停在已经有房间的场所上算越界，远端只写到城镇不算', () => {
        const tree = 构建地点树({ 地图层级 } as any, null);
        const 结果 = 校验人物房间层级([tree.根节点!], 'v', [
            { 姓名: '俞振海', 当前位置: '青石小院', 是否在场: true },
            { 姓名: '巡城卫', 当前位置: '青溪镇', 是否在场: false },
        ], '主角');
        expect(结果.全部在房间).toBe(false);
        expect(结果.越界.map(item => item.姓名)).toContain('俞振海');
        expect(结果.越界.map(item => item.姓名)).not.toContain('巡城卫');
    });
});

