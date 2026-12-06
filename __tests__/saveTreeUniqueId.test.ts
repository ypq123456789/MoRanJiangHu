import { describe, expect, it } from 'vitest';
import { 补全存档谱系元数据, 读取存档树ID, 生成存档树ID, 读取存档系列ID } from '../utils/saveLineage';
import fs from 'node:fs';
import path from 'node:path';

const makeSave = (overrides: any = {}): any => ({
    id: 1,
    类型: 'auto',
    时间戳: 1779000000000,
    元数据: { 存档哈希: 'hash-' + Math.random().toString(36).slice(2, 10) },
    游戏初始时间: '3487:10:14:00:00',
    角色数据: { 姓名: '杨培强' },
    环境信息: { 具体地点: '残卷堂屋前堂' },
    历史记录: [
        { role: 'assistant', content: '你醒在一间堂屋里。' },
        { role: 'user', content: '我在哪？' }
    ],
    ...overrides
});

describe('存档树唯一编码', () => {
    it('同名角色两次独立开局生成不同的树ID', () => {
        const first = 补全存档谱系元数据(makeSave({ 时间戳: 1779000000000 }), []);
        const second = 补全存档谱系元数据(makeSave({ 时间戳: 1779700000000 }), []);
        const firstTree = 读取存档树ID(first);
        const secondTree = 读取存档树ID(second);
        expect(firstTree).toMatch(/^tree-/);
        expect(secondTree).toMatch(/^tree-/);
        expect(firstTree).not.toBe(secondTree);
        // 系列ID 与树ID 对齐，云端/UI 不再按内容哈希并树
        expect(读取存档系列ID(first)).toBe(firstTree);
        expect(读取存档系列ID(second)).toBe(secondTree);
    });

    it('子节点继承父节点的树ID', () => {
        const root = 补全存档谱系元数据(makeSave({ 时间戳: 1779000000000 }), []);
        const child = 补全存档谱系元数据(
            makeSave({ 时间戳: 1779000060000, 历史记录: [
                { role: 'assistant', content: '你醒在一间堂屋里。' },
                { role: 'user', content: '我在哪？' },
                { role: 'assistant', content: '这是残卷堂。' }
            ] }),
            [root]
        );
        expect(读取存档树ID(child)).toBe(读取存档树ID(root));
        expect(读取存档系列ID(child)).toBe(读取存档系列ID(root));
    });

    it('已有树ID的存档不会因内容哈希相同而继承另一棵树的父节点', () => {
        const treeA = 补全存档谱系元数据(makeSave({ 时间戳: 1779000000000 }), []);
        const treeB = 补全存档谱系元数据(makeSave({ 时间戳: 1779700000000 }), []);
        const nextOnB = makeSave({
            时间戳: 1779700060000,
            元数据: { 存档哈希: 'hash-b-next', 存档树ID: 读取存档树ID(treeB) },
            历史记录: [
                { role: 'assistant', content: '你醒在一间堂屋里。' },
                { role: 'user', content: '我在哪？' },
                { role: 'assistant', content: '这是残卷堂。' }
            ]
        });
        const result = 补全存档谱系元数据(nextOnB, [treeA, treeB]);
        expect(读取存档树ID(result)).toBe(读取存档树ID(treeB));
        expect(读取存档树ID(result)).not.toBe(读取存档树ID(treeA));
        // 不应挂到另一棵树的节点上
        expect((result as any).元数据.存档父节点哈希).not.toBe((treeA as any).元数据.存档哈希);
    });

    it('生成存档树ID 每次都不同', () => {
        const ids = new Set(Array.from({ length: 20 }, () => 生成存档树ID()));
        expect(ids.size).toBe(20);
    });

    it('云端分组源码不能再用角色名 title 兜底', () => {
        const source = fs.readFileSync(path.join(__dirname, '../components/features/Auth/CloudPlayModal.tsx'), 'utf8');
        const match = source.match(/const buildSeriesKey = \(item: 云端存档摘要\): string => \{[\s\S]*?\n\};/);
        expect(match).toBeTruthy();
        expect(match![0]).not.toContain('item.title');
        expect(match![0]).toContain('treeId');
    });
});
