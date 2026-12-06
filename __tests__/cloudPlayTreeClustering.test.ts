import { describe, expect, it } from 'vitest';
import { 构建云端时间树 } from '../components/features/Auth/CloudPlayModal';

const make = (overrides: any): any => ({
    cloudId: 'auto-' + Math.random().toString(16).slice(2, 14),
    syncHash: Math.random().toString(16).slice(2, 18),
    title: '杨培强',
    type: 'auto',
    timestamp: 1,
    savedAt: '2026-12-02T00:00:00.000Z',
    location: '某处',
    gameTime: '3428:09:17:00:10',
    historyCount: 1,
    turnCount: 0,
    packageSize: 1000,
    packageFormat: 'delta',
    ...overrides
});

describe('云端时间树按游戏时间连续性聚类', () => {
    it('12/2 的档与 12/6 的新档即使同名也分成两棵树', () => {
        const oldSave = make({ cloudId: 'auto-old1', gameTime: '3428:09:17:01:02', historyCount: 5, turnCount: 2, timestamp: 1796218000000 });
        // 云端清单把它错误地写成 old1 的子节点（旧代码遗留）
        const newSave = make({ cloudId: 'auto-new1', gameTime: '3487:10:14:00:20', historyCount: 3, turnCount: 1, timestamp: 1796545000000, parentCloudId: 'auto-old1', rootCloudId: 'auto-old1' });
        const trees = 构建云端时间树([oldSave, newSave]);
        expect(trees).toHaveLength(2);
        const startedTimes = trees.map((tree) => tree.startGameTime).sort();
        expect(startedTimes).toEqual(['3428:09:17:01:02', '3487:10:14:00:20']);
    });

    it('同一局内连续推进的进度点归为一棵树', () => {
        const a = make({ cloudId: 'auto-a', gameTime: '3428:09:17:00:10', historyCount: 1, turnCount: 0, timestamp: 100 });
        const b = make({ cloudId: 'auto-b', gameTime: '3428:09:17:00:22', historyCount: 3, turnCount: 1, timestamp: 200 });
        const c = make({ cloudId: 'auto-c', gameTime: '3428:09:17:01:02', historyCount: 5, turnCount: 2, timestamp: 300 });
        const trees = 构建云端时间树([a, b, c]);
        expect(trees).toHaveLength(1);
        expect(trees[0].count).toBe(3);
        // 串成一条链，不应出现多个根
        expect(trees[0].roots).toHaveLength(1);
        expect(trees[0].roots[0].children).toHaveLength(1);
    });

    it('重复上传的同一进度点只保留一个进度点，但删除系列时仍能覆盖全部原始节点', () => {
        const first = make({ cloudId: 'auto-x1', gameTime: '3487:10:14:00:20', historyCount: 3, turnCount: 1, timestamp: 100 });
        const dup = make({ cloudId: 'auto-x2', gameTime: '3487:10:14:00:20', historyCount: 3, turnCount: 1, timestamp: 200 });
        const trees = 构建云端时间树([first, dup]);
        expect(trees).toHaveLength(1);
        // 展示上只显示一个进度点
        expect(trees[0].count).toBe(1);
        // 但删除集合必须包含两份原始存档，否则被合并的那份会残留在云端
        expect(trees[0].allCloudIds.sort()).toEqual(['auto-x1', 'auto-x2']);
    });

    it('游戏时间倒退的档不会被挂到更晚的父节点下', () => {
        const later = make({ cloudId: 'auto-late', gameTime: '3487:10:14:00:20', historyCount: 3, turnCount: 1, timestamp: 300 });
        const earlier = make({ cloudId: 'auto-early', gameTime: '3428:09:17:01:02', historyCount: 5, turnCount: 2, timestamp: 100, parentCloudId: 'auto-late' });
        const trees = 构建云端时间树([later, earlier]);
        expect(trees).toHaveLength(2);
    });

    it('跨月但连续的进度仍属同一棵树（跨度不超过 30 天）', () => {
        const a = make({ cloudId: 'auto-m1', gameTime: '3428:09:28:20:00', historyCount: 3, turnCount: 1, timestamp: 100 });
        const b = make({ cloudId: 'auto-m2', gameTime: '3428:10:02:08:00', historyCount: 5, turnCount: 2, timestamp: 200 });
        const trees = 构建云端时间树([a, b]);
        expect(trees).toHaveLength(1);
    });

    it('超过 30 天的断崖视为不同局', () => {
        const a = make({ cloudId: 'auto-g1', gameTime: '3428:09:01:08:00', historyCount: 3, turnCount: 1, timestamp: 100 });
        const b = make({ cloudId: 'auto-g2', gameTime: '3428:11:15:08:00', historyCount: 5, turnCount: 2, timestamp: 200 });
        const trees = 构建云端时间树([a, b]);
        expect(trees).toHaveLength(2);
    });
});
