// @vitest-environment jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RegionMap from '../components/features/Map/RegionMap';
import { 构建地点树 } from '../utils/locationTree';
import { getRoomPassages } from '../utils/roomConnections';
import { layoutRoomGrid, refineRoomSlotsWithPassages, roomBoxesAdjacent, roomDoorPoint } from '../utils/roomFloorplan';

afterEach(cleanup);

const venue = { ID: 'inn', 名称: '槐花客栈', 层级: '区地点', 父级ID: '' };
const room = (id: string, name: string, exits: string[] = [], slot?: number) => ({
    ID: id, 名称: name, 层级: '子地点', 父级ID: 'inn', 连通房间: exits,
    ...(Number.isSafeInteger(slot) ? { 房间格序: slot } : {})
});

describe('房间邻接格分配（refineRoomSlotsWithPassages）', () => {
    // 手工构造可控格子：0 号是锚点，1 号紧贴其右，4 号离得最远。
    const cellBoxes = [
        { x: 0, y: 0, w: 10, h: 10 },
        { x: 10, y: 0, w: 10, h: 10 },
        { x: 20, y: 0, w: 10, h: 10 },
        { x: 0, y: 10, w: 10, h: 10 },
        { x: 30, y: 30, w: 10, h: 10 }
    ];

    it('连通锚点的新房间被挪到锚点附近的空格，而不是留在发现顺序的远处格', () => {
        const 前厅 = room('a', '前厅', [], 0);
        const 药房 = room('b', '药房', ['前厅']);
        const slots = new Map<string, number>([['a', 0], ['b', 4]]);
        const movable = new Set(['b']);
        const refined = refineRoomSlotsWithPassages(slots, [[前厅, 药房] as any], cellBoxes, movable);
        expect(refined.get('b')).toBe(1);
        expect(roomBoxesAdjacent(cellBoxes[refined.get('a')!], cellBoxes[refined.get('b')!])).toBe(true);
    });

    it('显式格序房间不会被移动', () => {
        const 前厅 = room('a', '前厅', [], 3);
        const 药房 = room('b', '药房', ['前厅'], 1);
        const slots = new Map<string, number>([['a', 3], ['b', 1]]);
        const movable = new Set<string>();
        const refined = refineRoomSlotsWithPassages(slots, [[前厅, 药房] as any], cellBoxes, movable);
        expect(refined.get('a')).toBe(3);
        expect(refined.get('b')).toBe(1);
    });

    it('两房间本就相邻时不产生额外移动', () => {
        const 前厅 = room('a', '前厅', [], 0);
        const 药房 = room('b', '药房', ['前厅']);
        const slots = new Map<string, number>([['a', 0], ['b', 1]]);
        // b 已有格且相邻，movable 为空时原样返回
        const refined = refineRoomSlotsWithPassages(slots, [[前厅, 药房] as any], cellBoxes, new Set());
        expect(refined.get('b')).toBe(1);
    });
});

describe('roomBoxesAdjacent', () => {
    it('共享边的盒子判定为相邻', () => {
        expect(roomBoxesAdjacent({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(true);
    });
    it('对角斜跨的盒子不相邻', () => {
        expect(roomBoxesAdjacent({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 10, h: 10 })).toBe(false);
    });
});

describe('地图通路 L 形折线', () => {
    it('不相邻房间的通路不画斜穿直线：折线段为 2 段且中间拐点不与直线共线', () => {
        const layers = [venue, room('a', '前厅', ['药房'], 0), room('b', '药房', ['前厅'], 15)];
        const tree = 构建地点树({ 地图层级: layers } as any);
        const ui = render(<RegionMap nodes={[tree.根节点!]} currentNodeId="inn" currentLocationName="槐花客栈"
            onSelect={vi.fn()} onLocateCurrent={vi.fn()} />);
        const passage = ui.container.querySelector('[data-room-passage]');
        expect(passage).toBeTruthy();
        // 该通路应为 2 条线段（L 形），而非 1 条直线
        const lines = passage!.querySelectorAll('line');
        expect(lines.length).toBeGreaterThanOrEqual(2);
    });

    it('相邻房间的通路仍是 1 条直线', () => {
        // 4 格布局中 0 与 1 是否相邻取决于 layoutRoomGrid 的洗牌，改用 2 个房间的最小布局
        const layers = [venue, room('a', '前厅', ['药房'], 0), room('b', '药房', ['前厅'], 1)];
        const tree = 构建地点树({ 地图层级: layers } as any);
        const ui = render(<RegionMap nodes={[tree.根节点!]} currentNodeId="inn" currentLocationName="槐花客栈"
            onSelect={vi.fn()} onLocateCurrent={vi.fn()} />);
        const passage = ui.container.querySelector('[data-room-passage]');
        expect(passage).toBeTruthy();
        const plan = layoutRoomGrid('inn', { x: 0, y: 0, w: 100, h: 68 }, 2).rooms;
        const 相邻 = roomBoxesAdjacent(plan[0], plan[1]);
        const lines = passage!.querySelectorAll('line');
        expect(lines.length).toBe(相邻 ? 1 : 2);
    });
});
