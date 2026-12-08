import { describe, expect, it } from 'vitest';
import { shouldPlayTurnNotification } from '../utils/turnNotificationState';
import type { 聊天记录结构 } from '../types';

const committedTurn: 聊天记录结构 = {
    role: 'assistant', content: 'Structured Response', structuredResponse: { logs: [{ sender: '旁白', text: '山门初开。' }] }, timestamp: 1
};
const idle = { wasTurnProcessing: true, loading: false, postStoryQueueRunning: false, view: 'game', enabled: true };

describe('turn notification state', () => {
    it('正文结束但后台队列仍在处理时不播放提示音', () => {
        expect(shouldPlayTurnNotification({
            wasTurnProcessing: true,
            loading: false,
            postStoryQueueRunning: true,
            view: 'game',
            enabled: true,
            history: [committedTurn]
        })).toBe(false);
    });

    it('正文和后台队列都结束后才播放提示音', () => {
        expect(shouldPlayTurnNotification({
            wasTurnProcessing: true,
            loading: false,
            postStoryQueueRunning: false,
            view: 'game',
            enabled: true,
            history: [committedTurn]
        })).toBe(true);
    });

    it('不在游戏页或关闭提示音时不播放提示音', () => {
        expect(shouldPlayTurnNotification({
            wasTurnProcessing: true,
            loading: false,
            postStoryQueueRunning: false,
            view: 'settings',
            enabled: true,
            history: [committedTurn]
        })).toBe(false);

        expect(shouldPlayTurnNotification({
            wasTurnProcessing: true,
            loading: false,
            postStoryQueueRunning: false,
            view: 'game',
            enabled: false,
            history: [committedTurn]
        })).toBe(false);
    });

    it('没有经历处理中的回合时不播放提示音', () => {
        expect(shouldPlayTurnNotification({
            wasTurnProcessing: false,
            loading: false,
            postStoryQueueRunning: false,
            view: 'game',
            enabled: true,
            history: [committedTurn]
        })).toBe(false);
    });

    it('开局世界校验失败、仅创建世界和取消时不播放回合完成提示音', () => {
        const failed: 聊天记录结构[] = [
            { role: 'assistant', content: '【生成失败】2.0 世界观与导演圣经未通过完整性校验', timestamp: 3 },
            { role: 'system', content: '[开局生成失败] 建角参数已保留。', timestamp: 4 }
        ];
        expect(shouldPlayTurnNotification({ ...idle, history: [committedTurn, ...failed] })).toBe(false);
        expect(shouldPlayTurnNotification({ ...idle, history: [{ role: 'system', content: '世界观提示词已写入', timestamp: 2 }] })).toBe(false);
        expect(shouldPlayTurnNotification({ ...idle, history: [committedTurn], previousCompletedTurnAt: 1 })).toBe(false);
    });

    it('开局解析失败的结构化占位不会播放提示音，成功正文附带系统消息时仍会播放', () => {
        const note = { role: 'system' as const, content: '系统消息', timestamp: 2 };
        expect(shouldPlayTurnNotification({ ...idle, history: [{ ...committedTurn, content: 'Opening Parse Failed' }, note] })).toBe(false);
        expect(shouldPlayTurnNotification({ ...idle, history: [committedTurn, note] })).toBe(true);
    });
});
