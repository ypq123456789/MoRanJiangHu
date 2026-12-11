import { describe, expect, it, vi } from 'vitest';
import { 构建变量撤销补丁 } from '../hooks/useGame/variableEditState';
import { 创建变量修改撤销历史, 选取变量修改回合, 撤销最近一次变量修改 } from '../hooks/useGame/variableEditWorkflow';

const 基础状态 = (银两: number) => ({
    角色: { 银两, 疲劳: 20 },
    环境: { 时辰: '午时' },
    世界: {}, 社交: [], 战斗: {}, 玩家门派: {}, 任务列表: [], 约定列表: []
}) as any;

describe('撤销最近一次变量修改', () => {
    it('应用修改后撤销应恢复原值并提交（官网 v2.0.43 回归：银两 10→11 撤销失败）', async () => {
        const before = 基础状态(10);
        const after = 基础状态(11);
        const history = [{ role: 'assistant', content: '正文', structuredResponse: { logs: [{ text: '正文' }], tavern_commands: [] } }] as any[];
        const undoHistory = 创建变量修改撤销历史();
        undoHistory.scope = { session: 1, generation: 1, turn: 选取变量修改回合(history) };
        undoHistory.steps.push(构建变量撤销补丁(before, after));
        const commit = vi.fn();
        const result = await 撤销最近一次变量修改(undefined, {
            getCurrent: () => ({ state: after, history }),
            getSession: () => 1,
            getGeneration: () => 1,
            busy: false,
            pending: false,
            undoHistory,
            commit,
            save: async () => true
        });
        expect(result).toBeNull();
        expect(commit).toHaveBeenCalledTimes(1);
        expect(commit.mock.calls[0][0].角色.银两).toBe(10);
        expect(undoHistory.steps).toHaveLength(0);
    });
});
