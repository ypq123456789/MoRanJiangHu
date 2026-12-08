import type { 聊天记录结构 } from '../types';
import { 是开局终止说明 } from './openingHistoryStatus';

export interface TurnNotificationState {
    wasTurnProcessing: boolean;
    loading: boolean;
    postStoryQueueRunning: boolean;
    view: string;
    enabled: boolean;
    history: readonly 聊天记录结构[];
    previousCompletedTurnAt?: number;
}

export const isTurnProcessing = (state: Pick<TurnNotificationState, 'loading' | 'postStoryQueueRunning'>): boolean => {
    return state.loading || state.postStoryQueueRunning;
};

export const getCompletedTurnTimestamp = (history: readonly 聊天记录结构[]): number | undefined => {
    for (let index = history.length - 1; index >= 0; index--) {
        const item = history[index];
        if (是开局终止说明(item)) return undefined;
        if (item.role === 'system') continue;
        if (item.role === 'assistant' && item.structuredResponse && item.content !== 'Opening Parse Failed') return item.timestamp;
        return undefined;
    }
    return undefined;
};

export const shouldPlayTurnNotification = (state: TurnNotificationState): boolean => {
    if (!state.wasTurnProcessing || isTurnProcessing(state) || state.view !== 'game' || !state.enabled) return false;
    const completedTurnAt = getCompletedTurnTimestamp(state.history);
    return completedTurnAt !== undefined && completedTurnAt !== state.previousCompletedTurnAt;
};
