import type { 聊天记录结构, GameResponse, TavernCommand } from '../../types';
import type { 执行响应命令处理, 响应命令处理状态 } from './responseCommandProcessor';
import type { 变量修改参数 } from './variableCalibrationCoordinator';
import { 可修改变量域, 提取实际变量改动, 构建变量撤销补丁, 变量值相同, 变量修改未应用, type VariableEditChange, type VariableUndoPatch } from './variableEditState';

type EditProgress = Parameters<NonNullable<变量修改参数['onProgress']>>[0] & {
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};
export type VariableEditOptions = { onVariableGenerationProgress?: (progress: EditProgress) => void };
type Diagnostic = NonNullable<NonNullable<Parameters<typeof 执行响应命令处理>[4]>['onCommandDiagnostic']>;

type EditScope = { session: number; generation: number; turn?: 聊天记录结构 };
export type VariableEditUndoHistory = { scope?: EditScope; steps: VariableUndoPatch[]; undoing: boolean };
export const 创建变量修改撤销历史 = (): VariableEditUndoHistory => ({ steps: [], undoing: false });

const 同一修改范围 = (a: EditScope | undefined, b: EditScope): boolean => (
    Boolean(a?.turn) && a?.turn === b.turn && a?.session === b.session && a?.generation === b.generation
);
export const 读取变量修改撤销次数 = (history: VariableEditUndoHistory, scope: EditScope): number => (
    同一修改范围(history.scope, scope) ? history.steps.length : 0
);
export const 清空变量修改撤销历史 = (history: VariableEditUndoHistory): void => {
    history.scope = undefined;
    history.steps.length = 0;
};

type 当前变量操作依赖 = {
    getCurrent: () => { state: 响应命令处理状态; history: 聊天记录结构[] };
    getSession: () => number;
    getGeneration: () => number;
    busy: boolean;
    pending: boolean;
    undoHistory: VariableEditUndoHistory;
    commit: (state: 响应命令处理状态, changes: VariableEditChange[]) => void;
    save: (state: 响应命令处理状态, history: 聊天记录结构[]) => Promise<unknown>;
};

type Dependencies = 当前变量操作依赖 & {
    channelName?: string;
    modelName?: string;
    requestEdit: (params: 变量修改参数) => Promise<void>;
    preview: (response: GameResponse, base: 响应命令处理状态, onDiagnostic: Diagnostic) => 响应命令处理状态;
};

export const 选取变量修改回合 = (history: 聊天记录结构[]): 聊天记录结构 | undefined => {
    for (let i = history.length - 1; i >= 0; i--) {
        const entry = history[i];
        if (!entry || entry.role === 'system') continue;
        if (entry.role === 'assistant' && entry.structuredResponse?.logs?.some(log => log?.text?.trim())) return entry;
        // 不越过尚未完成的玩家输入或失败回合。
        return undefined;
    }
};

export const 执行当前变量修改 = async (input: string, options: VariableEditOptions | undefined, deps: Dependencies): Promise<string | null> => {
    const request = input.trim();
    if (!request) return '请先填写希望修改的变量。';
    if (deps.busy || deps.undoHistory.undoing) return '当前仍在处理中，请稍后再修改变量。';
    if (deps.pending) return '请先处理本回合待确认的后续步骤。';
    const turn = 选取变量修改回合(deps.getCurrent().history);
    if (!turn?.structuredResponse) return '未找到最新已完成的回合。';
    const response: GameResponse = { logs: turn.structuredResponse.logs, tavern_commands: [] };
    const session = deps.getSession();
    const generation = deps.getGeneration();
    const isCurrent = () => session === deps.getSession() && generation === deps.getGeneration();
    const getLive = () => {
        const live = deps.getCurrent();
        if (选取变量修改回合(live.history) !== turn) throw new 变量修改未应用('最新回合已变化，本次未修改变量，请重新提交。');
        return live;
    };
    const startedAt = Date.now();
    try {
        await deps.requestEdit({
            request, isCurrent,
            readContext: () => {
                const { state, history } = getLive();
                let playerInput = '';
                for (let i = history.lastIndexOf(turn) - 1; i >= 0; i--) {
                    if (history[i]?.role === 'assistant') break;
                    if (history[i]?.role === 'user') { playerInput = history[i].content; break; }
                }
                return { state, playerInput, response };
            },
            onProgress: progress => {
                if (!isCurrent()) return;
                const now = Date.now();
                options?.onVariableGenerationProgress?.({ ...progress, startedAt, elapsedMs: Math.max(0, now - startedAt),
                    finishedAt: progress.phase === 'start' ? undefined : now, channelName: deps.channelName, modelName: deps.modelName });
            },
            apply: async (context, commands: TavernCommand[], signal) => {
                signal.throwIfAborted();
                if (!isCurrent()) return { changes: [], saved: false };
                const live = getLive();
                if (可修改变量域.some(root => !变量值相同(context.state[root], live.state[root]))) {
                    throw new 变量修改未应用('等待模型回复期间，当前变量已变化。本次未写入，请重新提交。');
                }
                let accepted = 0;
                const next = deps.preview({ ...response, tavern_commands: commands }, live.state, item => {
                    if (item.status === 'accepted') accepted++;
                });
                if (accepted !== commands.length) {
                    throw new 变量修改未应用('部分命令未通过程序校验，未修改任何变量。请尝试更具体的要求。');
                }
                const changes = 提取实际变量改动(live.state, next);
                if (!changes.length) return { changes, saved: false };
                const patch = 构建变量撤销补丁(live.state, next);
                // 只在「修改变量」真实提交后记一笔。普通生成、续跑、无变化和失败没有撤销记录。
                deps.commit(next, changes);
                const scope = { session, generation, turn };
                if (!同一修改范围(deps.undoHistory.scope, scope)) {
                    清空变量修改撤销历史(deps.undoHistory);
                    deps.undoHistory.scope = scope;
                }
                deps.undoHistory.steps.push(patch);
                try { return { changes, saved: Boolean(await deps.save(next, live.history)) }; }
                catch { return { changes, saved: false }; }
            }
        });
        return null;
    } catch (error) {
        if (!isCurrent()) return null;
        return error instanceof 变量修改未应用 ? error.message : '修改变量失败，未应用模型结果。';
    }
};

export const 撤销最近一次变量修改 = async (options: VariableEditOptions | undefined, deps: 当前变量操作依赖): Promise<string | null> => {
    const journal = deps.undoHistory;
    if (deps.busy || journal.undoing) return '当前仍在处理中，请稍后再撤销修改。';
    if (deps.pending) return '请先处理本回合待确认的后续步骤。';
    const live = deps.getCurrent();
    const scope = { session: deps.getSession(), generation: deps.getGeneration(), turn: 选取变量修改回合(live.history) };
    const patch = 读取变量修改撤销次数(journal, scope) > 0 ? journal.steps.at(-1) : undefined;
    if (!patch) return '当前没有可撤销的「修改变量」操作。';
    const startedAt = Date.now();
    journal.undoing = true;
    try {
        // 先计算并检查整次逆向变化，任何一项冲突都不会部分写入，也不消耗栈顶记录。
        const next = patch(live.state);
        const changes = 提取实际变量改动(live.state, next);
        if (!changes.length) return '未找到可恢复的变量值，本次未撤销。';
        deps.commit(next, changes);
        journal.steps.pop();
        let saved = false;
        try { saved = Boolean(await deps.save(next, live.history)); }
        catch { /* 变量已恢复，不能因保存失败再应用一次逆向改动。 */ }
        if (deps.getSession() === scope.session && deps.getGeneration() === scope.generation
            && 选取变量修改回合(deps.getCurrent().history) === scope.turn) {
            const finishedAt = Date.now();
            options?.onVariableGenerationProgress?.({
                phase: 'done', changes, modelName: '不调用 AI', startedAt, finishedAt, elapsedMs: finishedAt - startedAt,
                text: `${saved ? `已撤销上一次修改，恢复 ${changes.length} 项变量并自动保存。`
                    : `已恢复 ${changes.length} 项变量，但自动保存失败，请手动保存。`} 还可撤销 ${journal.steps.length} 次。`
            });
        }
        return null;
    } catch (error) {
        return error instanceof 变量修改未应用 ? error.message : '撤销失败，未覆盖当前变量。';
    } finally {
        journal.undoing = false;
    }
};
