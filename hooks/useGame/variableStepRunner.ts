import { describeVariableReplyInterruption } from '../../services/ai/variableCommandBlock';
import type { TavernCommand } from '../../types';
import { executePreparedVariableCalibrationUpdate } from '../../services/ai/text';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import { getVariableStepPrompt } from '../../prompts/runtime/variableSteps';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { calculateVariableReviewCapacity, VariableReviewCapacityError } from '../../utils/variableReviewBudget';
import { 获取游玩请求超时毫秒 } from '../../utils/gameRequestTimeouts';
import { buildVariableSteps, normalizeStepCommand, variablePathOwner, variableStepScope } from './variableStepContext';
import { 执行带完整性校验的请求 } from './streamIntegrity';
import { 记录变量校验失败 } from './variableValidationDiagnostics';
import { inspectOpeningVariableReply } from './openingVariableRepair';
import type { 开局变量补写控制, 重试开局变量补写 } from './openingVariableRepairWorkflow';
import type { 变量模型校准参数, 变量模型校准结果 } from './variableModelWorkflow';
import type { collectVariableCommandSafetyDiagnostics } from './variableCommandValidation';

// 只提取规范结束码，不透传可能含供应商凭据的错误正文。
function variableFinishReason(error: unknown) {
    return error instanceof Error ? /finish_reason=([a-z_]{1,48})\b/i.exec(error.message)?.[1] : undefined;
}
function variableInterruption(end?: { sawDone?: boolean; finishReason?: string }, finishReason?: string) {
    return describeVariableReplyInterruption(end?.finishReason || end?.sawDone === false ? end : { finishReason });
}

type Step = ReturnType<typeof buildVariableSteps>[number];
type Request = Parameters<typeof executePreparedVariableCalibrationUpdate>[0];
type Reply = Awaited<ReturnType<typeof executePreparedVariableCalibrationUpdate>>;
export type VariableStepDetail = { label: string; count: number; skip?: string; attempts: number; inputChars: number; elapsedMs: number };
type Slot = { previous?: string; noRetry?: boolean; result?: 变量模型校准结果; repair?: 重试开局变量补写; error?: string; detail: VariableStepDetail };
/** 归属于一次队列阶段，用户放弃/重开后随阶段释放，不在回合间共享。 */
export type VariableStepCache = Map<string, Slot>;
type Options = {
    params: 变量模型校准参数;
    api: Request['apiConfig'];
    gameConfig: any;
    concurrency: number;
    extra: string;
    validate: (reply: Reply, control?: 开局变量补写控制) => Promise<变量模型校准结果>;
    checkBatch: (commands: TavernCommand[]) => ReturnType<typeof collectVariableCommandSafetyDiagnostics>;
};

const pathOf = (cmd: TavernCommand) => normalizeStateCommandKey(cmd.key).replace(/^gameState\./u, '').replace(/\.(\d+)(?=\.|$)/gu, '[$1]');
function checkScope(step: Step, commands: TavernCommand[], worldEvolutionEnabled: boolean) {
    for (const command of commands) {
        const path = pathOf(command);
        if (variablePathOwner(path, worldEvolutionEnabled) !== step.id) throw new Error(`越权路径：${path}。只输出本步骤的字段。`);
        const batch = step.batch;
        if (!batch) continue;
        const index = path.startsWith(batch.root) ? /^\[(\d+)\]/u.exec(path.slice(batch.root.length)) : null;
        if (index ? !batch.indices.includes(Number(index[1])) : !batch.first || (path === batch.root && command.action !== 'push')) {
            throw new Error(`不属于当前分批的目标：${path}`);
        }
    }
}

const outputRules = '本轮回答从 <命令> 开始，到 </命令> 结束。无变化只写 <命令></命令>。不要说明、思考、代码围栏或补写 JSON。每行一条：动作 路径 = 值。动作四选一：set、add、push、delete。仅使用本步已知路径，修改已有条目才带实际索引；push 直接写数组路径，末尾不带索引。禁止覆盖整树。数值、布尔值不加引号；文本用双引号，对象和数组用单行合法 JSON。同一数值只结算一次。先改字段再追加，最后逆序删除。';
function prepare(step: Step, opts: Options, control: 开局变量补写控制 | undefined, hint?: string, previous?: string): Request {
    const { params, api } = opts;
    const opening = !!params.isOpeningRound;
    const independent = params.worldEvolutionEnabled || params.worldEvolutionUpdated === true;
    const system = [...new Set([
        getVariableStepPrompt(params.builtinPromptEntries, 'shared', opening),
        getVariableStepPrompt(params.builtinPromptEntries, step.id, opening),
        opts.extra, `【${step.label}可写范围】${variableStepScope(step.id, independent)}`, outputRules
    ].filter(Boolean))].join('\n');
    const feedback = hint ? `前次回答未通过：${hint.slice(0, 500)}。纠正错误，重新给出本步骤完整命令，不要继续残缺的命令。` : '';
    const messages = [{ role: 'system' as const, content: system }, { role: 'user' as const, content: step.context }];
    const fits = (candidate: Array<{ role: string; content: string }>) => {
        try {
            const capacity = calculateVariableReviewCapacity({ messages: candidate, model: api.model, maxOutputTokens: 1,
                metadata: control?.getModelCapacity?.(api), cacheTokenEstimates: false });
            return capacity.withinBudget || capacity.source === 'fallback';
        } catch (error) {
            // 历史回答把重试顶过工程字符上限时只丢历史草稿，仍发送不带历史的重试；
            // 若基础上下文本身超限，下面的预算检查仍会明确报错。
            if (error instanceof VariableReviewCapacityError) return false;
            throw error;
        }
    };
    // 仅整步重写使用最近一次回答。上下文不足时保留玩家原文，不为历史草稿裁剪事实。
    const retry = feedback && previous ? [...messages, { role: 'assistant' as const, content: previous }, { role: 'user' as const, content: feedback }] : undefined;
    const selected = retry && fits(retry) ? retry : messages;
    if (selected === messages && feedback) messages[1].content += `\n${feedback}`;
    if (!fits(selected)) throw new Error('该步骤超过模型上下文预算，请使用更大上下文。');
    return { messages: selected, apiConfig: { ...api }, temperature: 0.2, captureOpeningRequest: true, variableStep: true };
}

/** 每个请求有自己的首包与空闲计时，不能让其他并行步骤的流量掩盖卡住的请求。 */
async function requestStep(request: Request, opts: Options, delta?: (text: string) => void) {
    const { firstResponseMs, idleMs } = 获取游玩请求超时毫秒(opts.gameConfig.游玩请求超时设置);
    const parent = opts.params.signal;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    parent?.throwIfAborted();
    parent?.addEventListener('abort', cancel, { once: true });
    let timer: ReturnType<typeof setTimeout>;
    const arm = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(cancel, ms);
    };
    arm(firstResponseMs);
    try {
        const send = (stream: boolean, onStreamEnd?: Parameters<typeof executePreparedVariableCalibrationUpdate>[3]) =>
            executePreparedVariableCalibrationUpdate(request, controller.signal, stream && delta ? (_chunk, text) => {
                if (controller.signal.aborted) return;
                arm(idleMs);
                delta(text);
            } : undefined, onStreamEnd);
        // 与旧单步流程一致：流式缺结束标记（sawDone:false）或命中内容过滤时，
        // 自动改用非流式重发一次，而不是等手动重试再走流式。无流式回调时本就是非流式。
        const { 结果: result } = await 执行带完整性校验的请求({
            功能名: '分步变量生成',
            强制非流式: !delta,
            重试失败处置: '抛出错误',
            发起流式请求: options => send(true, options.onStreamEnd),
            发起非流式请求: () => send(false),
            // 非流式重试不产生增量，计时切回首响应预算，并清掉截断的流式预览。
            重试前重置超时: () => { arm(firstResponseMs); delta?.(''); }
        });
        controller.signal.throwIfAborted();
        return result;
    } catch (error) {
        parent?.throwIfAborted();
        if (controller.signal.aborted) throw new Error('步骤请求超时');
        throw error;
    } finally {
        clearTimeout(timer!);
        parent?.removeEventListener('abort', cancel);
    }
}

// 合并时保持登记顺序；统一将删除放到末尾，避免跨批次索引漂移。
function merge(slots: Slot[], opts: Options, control?: 开局变量补写控制): 变量模型校准结果 {
    const writes = new Map<string, TavernCommand>();
    const story = opts.params.parsedResponse.tavern_commands || [];
    const settled = new Set(story.filter(c => c.action !== 'push').map(pathOf));
    const seen = new Set<string>();
    const entries: { command: TavernCommand; slot: Slot }[] = [];
    const reject = (slot: Slot, reason: string): never => {
        slot.result = undefined;
        slot.error = reason;
        throw Object.assign(new Error(`${slot.detail.label}：${reason}（本批未写入）`), { variableStepFailure: true, 不可重试: true });
    };
    for (const slot of slots) {
        for (const command of slot.result?.commands ?? []) {
            const path = pathOf(command);
            const key = JSON.stringify([path, command.action, command.value]);
            if (seen.has(key)) continue;
            seen.add(key);
            if (settled.has(path)) reject(slot, `${path} 已由正文命令结算，不得再次修改`);
            const prior = writes.get(path);
            if (prior && (command.action !== 'push' || prior.action !== 'push')) reject(slot, `${path} 出现重复结算或冲突，请合并为一条命令`);
            for (const [other, prev] of writes) {
                const childOf = (child: string, parent: string) => child.startsWith(`${parent}.`) || child.startsWith(`${parent}[`);
                if ((prev.action !== 'push' && childOf(path, other)) || (command.action !== 'push' && childOf(other, path))) {
                    reject(slot, `${path} 与 ${other} 父子路径覆盖`);
                }
            }
            writes.set(path, command);
            entries.push({ command, slot });
        }
    }
    const rank = (cmd: TavernCommand) => cmd.action === 'delete' ? 2 : cmd.action === 'push' ? 1 : 0;
    entries.sort(({ command: a }, { command: b }) => rank(a) - rank(b) || (a.action === 'delete'
        ? pathOf(b).localeCompare(pathOf(a), 'zh', { numeric: true }) : 0));
    const commands = entries.map(e => e.command);
    const failures = [...opts.checkBatch(commands), ...(control?.validateExecution?.(commands) ?? []).map(d => ({ ...d, commandIndices: [d.index] }))];
    for (const failure of failures) {
        const target = entries[failure.commandIndices[0]];
        if (!target) throw new Error(`整批复验失败：${failure.reason}`);
        reject(target.slot, failure.reason);
    }
    const reports = slots.map(({ detail: d }) => `${d.label}：${d.skip || `${d.count} 条命令`}`);
    return { commands, reports, model: opts.api.model, steps: slots.map(s => ({ ...s.detail })),
        rawText: slots.filter(s => s.result).map(s => `【${s.detail.label}】\n${s.result!.rawText}`).join('\n') };
}

export async function runVariableSteps(opts: Options): Promise<变量模型校准结果> {
    const { params } = opts;
    const steps = buildVariableSteps(params, opts.gameConfig);
    const independent = params.worldEvolutionEnabled || params.worldEvolutionUpdated === true;
    const limit = Math.min(6, Math.max(1, Math.floor(Number(opts.concurrency)) || 3));
    const opening = params.isOpeningRound ? params.openingVariableRepair : undefined;
    const start = async (control?: 开局变量补写控制, cache: VariableStepCache = new Map()): Promise<变量模型校准结果> => {
        const assertCurrent = () => { params.signal?.throwIfAborted(); control?.assertCurrent(); };
        assertCurrent();
        const slots = steps.map((step, i) => {
            const key = `${i}:${step.label}`;
            if (!cache.has(key)) cache.set(key, { detail: { label: step.label, skip: step.skip, count: 0, inputChars: 0, attempts: 0, elapsedMs: 0 } });
            return cache.get(key)!;
        });
        const previews = steps.map(() => '');
        const progress = () => {
            assertCurrent();
            params.onStepProgress?.(slots.map(({ detail: d, result, error }) => `${d.label}：${d.skip || (result ? `完成 ${d.count} 条` : error ? '待重试' : d.attempts ? '生成中' : '排队中')}`).join(' · '));
        };
        async function runOne(index: number) {
            const step = steps[index];
            const slot = slots[index];
            if (step.skip || slot.result) return;
            const detail = slot.detail;
            const hint = slot.error;
            slot.noRetry = false;
            slot.error = undefined;
            detail.attempts++;
            progress();
            const started = Date.now();
            let reply: Reply | undefined;
            try {
                let result: 变量模型校准结果;
                if (slot.repair) result = await slot.repair();
                else {
                    const request = prepare(step, opts, control, hint, slot.previous);
                    detail.inputChars = request.messages.reduce((n, m) => n + m.content.length, 0);
                    reply = await requestStep(request, opts, params.onStreamDelta ? text => {
                        assertCurrent();
                        previews[index] = `【${step.label}】\n${text.slice(-1500)}`;
                        params.onStreamDelta?.('', previews.filter(Boolean).join('\n'));
                    } : undefined);
                    assertCurrent();
                    const interrupted = variableInterruption(reply.openingRequest?.end);
                    if (interrupted) throw Object.assign(new Error(interrupted), { 不可重试: true });
                    if (!/^\s*<命令>(?:(?!<\/?命令>)[\s\S])*<\/命令>\s*$/u.test(reply.rawText)) throw new Error('必须且只能返回一个完整的 <命令>...</命令> 块');
                    const inspected = inspectOpeningVariableReply(reply.rawText, reply.commands, reply.openingRequest?.end);
                    if ('reason' in inspected) throw new Error(inspected.reason);
                    // 先规整可纠正的追加命令（push 社交[6] 等），再做分批索引检查；
                    // 带 issue 的命令与校验层一致不规整。非首批规整后仍会被分批权限拦下。
                    checkScope(step, inspected.slots.map(s => s.issue ? s.command : normalizeStepCommand(s.command, params.baseState)), independent);
                    if (!control && inspected.slots.some(s => s.issue)) throw new Error('命令缺少合法动作或值');
                    result = await opts.validate(reply, control && { ...control, upstreamOutput: true, onPrepared: retry => { slot.repair = retry; } });
                }
                assertCurrent();
                slot.repair = undefined;
                checkScope(step, result.commands, independent);
                slot.previous = undefined;
                slot.result = result;
                detail.count = result.commands.length;
                previews[index] = `【${step.label}】已完成 ${detail.count} 条`;
            } catch (err) {
                assertCurrent();
                if (err instanceof Error && err.name === 'AbortError') throw err;
                const finishReason = reply?.openingRequest?.end?.finishReason || variableFinishReason(err);
                const interruption = variableInterruption(reply?.openingRequest?.end, finishReason);
                slot.previous = !slot.repair && !interruption && reply?.rawText.trim() && reply.rawText.length <= 32000 ? reply.rawText : undefined;
                slot.noRetry = !!(err as any)?.不可重试 || !!interruption;
                slot.error = interruption ? `${interruption}（${finishReason}）` : !reply && !slot.repair && !(err instanceof Error && (/超时|预算/u.test(err.message) || err.name === 'StreamIntegrityError'))
                    ? '模型请求失败，请检查接口或稍后重试' : err instanceof Error ? err.message : '校验失败';
                if (reply) 记录变量校验失败(`分步变量 · ${step.label}`, slot.error, reply.rawText);
            } finally {
                detail.elapsedMs += Date.now() - started;
                try {
                    recordDiagnosticLog('info', ['变量分步', { ...detail, usage: reply?.openingRequest?.end?.usage, outputChars: reply?.rawText.length, ok: !!slot.result }]);
                } catch { /* 日志不可用不影响结算 */ }
            }
            progress();
        }
        const resume = async () => {
            let cursor = 0;
            async function worker() {
                while (cursor < steps.length) {
                    assertCurrent();
                    await runOne(cursor++);
                }
            }
            await Promise.all(Array.from({ length: Math.min(limit, steps.length) }, worker));
            assertCurrent();
            const failures = slots.filter(s => s.error);
            if (failures.length) throw Object.assign(new Error(`${failures.map(s => `${s.detail.label}：${s.error}`).join('\n')}\n已保留成功步骤，本批未写入。`), { variableStepFailure: true, 不可重试: failures.some(s => !!s.repair || s.noRetry) });
            return merge(slots, opts, control);
        };
        control?.onPrepared(resume);
        return resume();
    };
    opening?.onFullGenerationPrepared?.(control => start({ ...opening, ...control }));
    return start(opening, params.stepCache);
}
