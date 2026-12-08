import { describe, expect, it } from 'vitest';
import { 构建读档后重Roll快照 } from '../hooks/useGame/saveCoordinator';

const deepClone = <T,>(value: T): T => structuredClone(value);

const deps = {
    深拷贝: deepClone,
    规范化环境信息: (value?: any) => value || {},
    规范化记忆系统: (value?: any) => value || {}
} as any;

const loaded = {
    role: { 姓名: '测试侠' },
    env: { 时间: '0001:01:01:08:00' },
    social: [],
    world: {},
    battle: {},
    sect: {},
    tasks: [],
    agreements: [],
    story: {},
    storyPlan: {},
    memory: {},
    visual: {},
    sceneArchive: {}
} as any;

const buildSave = (历史记录: any[]) => ({ 历史记录 } as any);

describe('读档后重Roll快照重建（失败回合恢复）', () => {
    it('尾部为 [user, 系统报错] 的失败存档也能重建快照，支持回档清除报错重跑', () => {
        const save = buildSave([
            { role: 'user', content: '第一回合行动', timestamp: 1 },
            { role: 'assistant', content: '第一回合正文', structuredResponse: {}, timestamp: 2 },
            { role: 'user', content: '第二回合行动', timestamp: 3 },
            { role: 'system', content: '[系统错误]: API Error: network error', timestamp: 4 }
        ]);
        const snapshot = 构建读档后重Roll快照(save, loaded, deps);
        expect(snapshot).not.toBeNull();
        expect(snapshot?.玩家输入).toBe('第二回合行动');
        // 回档目标 = 失败回合 user 消息之前的历史（旧的报错消息被一并清掉）
        expect(snapshot?.回档前历史).toHaveLength(2);
        expect(snapshot?.回档前历史.at(-1)?.content).toBe('第一回合正文');
    });

    it('发送后没有任何回复写进历史（user 收尾）的存档同样可重建', () => {
        const save = buildSave([
            { role: 'user', content: '第一回合行动', timestamp: 1 },
            { role: 'assistant', content: '第一回合正文', structuredResponse: {}, timestamp: 2 },
            { role: 'user', content: '卡住的输入', timestamp: 3 }
        ]);
        const snapshot = 构建读档后重Roll快照(save, loaded, deps);
        expect(snapshot).not.toBeNull();
        expect(snapshot?.玩家输入).toBe('卡住的输入');
        expect(snapshot?.回档前历史).toHaveLength(2);
    });

    it('流式中断的草稿 assistant 尾部仍可重建（原行为保持）', () => {
        const save = buildSave([
            { role: 'user', content: '被打断的回合', timestamp: 1 },
            { role: 'assistant', content: '【生成中】写到一半的正文...', timestamp: 2 },
            { role: 'system', content: '流式响应已中断', timestamp: 3 }
        ]);
        const snapshot = 构建读档后重Roll快照(save, loaded, deps);
        expect(snapshot).not.toBeNull();
        expect(snapshot?.玩家输入).toBe('被打断的回合');
    });

    it('没有任何 user 输入的存档（开局中）不重建', () => {
        const save = buildSave([
            { role: 'system', content: '系统: 正在生成开场内容...', timestamp: 1 }
        ]);
        expect(构建读档后重Roll快照(save, loaded, deps)).toBeNull();
    });
});
