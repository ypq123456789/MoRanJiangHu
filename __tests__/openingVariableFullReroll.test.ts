import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../services/ai/chatCompletionClient';
import * as variables from '../hooks/useGame/variableModelWorkflow';
import { createOpeningRig, deferred, fandomOpeningConfig, openingBody, variableReply } from './helpers/openingWorkflowFixture';
import type { TavernCommand } from '../types';
import { 规范化角色物品容器映射 } from '../hooks/useGame/stateTransforms';

vi.mock('../services/ai/chatCompletionClient', async original => ({
    ...await original<typeof import('../services/ai/chatCompletionClient')>(), 请求模型文本: vi.fn()
}));

beforeEach(() => vi.mocked(client.请求模型文本).mockReset());
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

const accepted = (batch: 'old' | 'new'): TavernCommand[] => [
    { action: 'push', key: '社交', value: { id: `NPC-${batch}`, 姓名: batch === 'old' ? '蒋柯宁' : '韩泊川', 性别: '男', 身份: '船客' } },
    { action: 'push', key: '角色.物品列表', value: { ID: `ITEM-${batch}`, 名称: batch === 'old' ? '旧批腰牌' : '新批腰牌', 类型: '杂物', 堆叠数量: 1 } },
    { action: 'add', key: '角色.金钱.银子', value: batch === 'old' ? 7 : 3 }
];
const invalidBatch = (batch: 'old' | 'new' = 'old') => [...accepted(batch), ...Array.from({ length: 9 }, (_, i) => ({ action: 'set', key: `世界.势力列表[${i}].主角声望`, value: 999 }))];
const validBatch = () => [...accepted('new'), { action: 'set', key: '世界.势力列表[0].主角声望', value: 22 }];

type TransportStep = string | Error | ((messages: any[], options: any) => Promise<string> | string);
const scriptTransport = (steps: TransportStep[]) => {
    const calls: { kind: 'full' | 'repair'; messages: any[]; options: any }[] = [];
    vi.mocked(client.请求模型文本).mockImplementation(async (_api, messages, options: any) => {
        calls.push({ kind: options.disableAutoRetry ? 'repair' : 'full', messages: structuredClone(messages), options });
        const step = steps.shift();
        if (step === undefined) throw new Error('出现未安排的 AI 请求');
        if (step instanceof Error) throw step;
        const result = typeof step === 'function' ? await step(messages, options) : step;
        options.streamOptions?.onStreamEnd?.({ sawDone: true, finishReason: 'stop' });
        return result;
    });
    return { calls, full: () => calls.filter(call => call.kind === 'full'), repairs: () => calls.filter(call => call.kind === 'repair') };
};
const repairIndices = (messages: any[]) => messages.map(message => message.content).join('\n')
    .match(/只补写第 ([\d、]+) 条/)![1].split('、').map(Number);
const repaired = (messages: any[]) => JSON.stringify({ repairs: repairIndices(messages).map(index => ({ index, key: `gameState.世界.势力列表[${index - 4}].主角声望`, value: 11 })) });
const result = (rig: ReturnType<typeof createOpeningRig>) => rig.deps.performAutoSave.mock.calls[0]?.[0];
const assertOnlyNewBatch = (rig: ReturnType<typeof createOpeningRig>) => {
    const saved = result(rig);
    expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    expect(saved.role.金钱.银子).toBe(13);
    expect(saved.social.map((npc: any) => npc.id)).toEqual(['NPC-new']);
    expect(saved.role.物品列表.filter((item: any) => /^ITEM-/.test(item.ID)).map((item: any) => item.ID)).toEqual(['ITEM-new']);
    expect(saved.world.势力列表.map((item: any) => item.主角声望)).toEqual([22, 0, 0, 0, 0, 0, 0, 0, 0]);
    const response = saved.history[0].structuredResponse;
    expect(response.logs[0].text).toBe(openingBody);
    expect(response.tavern_commands).toEqual(validBatch());
    // 省次数原始主剧情仍保留预取原文；只核对已结算状态与结构化命令，原文不是落地变量。
    expect(JSON.stringify({ role: saved.role, social: saved.social, world: saved.world, response })).not.toMatch(/NPC-old|ITEM-old|旧批腰牌/);
};

describe('真实开局变量校准与全量重 Roll', () => {
    it('旧版开局先发放出身资产，再用规范化基态结算变量，首轮归一化不会冲掉新背包物品', async () => {
        const rig = createOpeningRig({ path: 'legacy' });
        const role = rig.context.角色;
        role.出身背景 = { 名称: '水路行商', 初始物品: [{ 名称: '家传玉佩', 数量: 1 }], 开局货币: [] };
        rig.deps.规范化角色物品容器映射 = 规范化角色物品容器映射;
        const process = rig.deps.processResponseCommands.getMockImplementation();
        rig.deps.processResponseCommands.mockImplementation((response: any, base: any, opts: any) => {
            const state = process(response, base, opts);
            // 模拟生产处理器：预检不运行结算归一化，普通模拟与真正落地会调用角色归一化。
            return opts?.executionMode === 'opening-validation' ? state
                : { ...state, 角色: 规范化角色物品容器映射(state.角色, { 题材模式: '武侠' }) };
        });
        scriptTransport([variableReply([{ action: 'push', key: '角色.物品列表', value: { ID: 'opening-token', 名称: '渡口信物', 类型: '杂物', 堆叠数量: 1 } }])]);
        await rig.start();
        expect(result(rig).role.物品列表).toEqual(expect.arrayContaining([
            expect.objectContaining({ ID: 'bg_item_家传玉佩' }),
            expect.objectContaining({ ID: 'opening-token', 堆叠数量: 1 })
        ]));
        expect(result(rig).role.物品列表.filter(item => item.ID === 'opening-token')).toHaveLength(1);
    });
    it.each(['v2', 'legacy'] as const)('%s：补写多次失败后 reroll 丢弃 accepted/partial repair，只落地新批 push/add 一次', async path => {
        const rig = createOpeningRig({ path, polish: true });
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([variableReply(invalidBatch()), repaired, new Error('末组失败'), new Error('末组再次失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'variable', kind: 'variable-repair', canReroll: true, manualAttempt: 1 });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.store.角色.金钱.银子).toBe(10);
        expect(rig.store.社交).toEqual([]);
        rig.answer(0, 'retry');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        expect(transport.full()).toHaveLength(1);
        expect(transport.repairs().map(call => repairIndices(call.messages))).toEqual([[4, 5, 6, 7, 8, 9, 10, 11], [12], [12]]);
        rig.answer(1, 'reroll');
        await opening;
        expect(transport.full()).toHaveLength(2);
        expect(calibration).toHaveBeenCalledTimes(1);
        expect(rig.deps.执行正文润色).toHaveBeenCalledTimes(1);
        expect(path === 'v2' ? rig.render : rig.story).toHaveBeenCalledTimes(1);
        expect(rig.direct).toHaveBeenCalledTimes(path === 'v2' ? 1 : 0);
        assertOnlyNewBatch(rig);
    });

    it('同人开局补写失败后可 full reroll，专用上下文及原正文保留', async () => {
        const rig = createOpeningRig({ path: 'v2', openingConfig: fandomOpeningConfig });
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('同人补写失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'variable', kind: 'variable-repair', canReroll: true });
        expect(calibration.mock.calls[0][0]).toMatchObject({ isOpeningRound: true, openingConfig: fandomOpeningConfig,
            openingTaskContext: { openingConfigText: expect.stringContaining('保留渡口开场') } });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(0, 'reroll');
        await opening;
        expect(calibration).toHaveBeenCalledTimes(1);
        expect(rig.render).not.toHaveBeenCalled();
        expect(rig.story).toHaveBeenCalledTimes(1);
        expect(transport.full()).toHaveLength(2);
        expect(transport.full()[1].messages).toEqual(transport.full()[0].messages);
        expect(JSON.stringify(transport.full()[1].messages)).toContain('射雕英雄传');
        assertOnlyNewBatch(rig);
    });

    it('首次网络前已注册 full，初次网络失败普通 retry 也只调用 frozen full', async () => {
        const rig = createOpeningRig();
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([new Error('首请求断网'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ kind: 'stage', canReroll: false });
        expect(rig.deps.请求开局阶段失败决策).toHaveBeenCalledTimes(1);
        rig.answer(0, 'retry');
        await opening;
        expect(calibration).toHaveBeenCalledTimes(1);
        expect(transport.full()).toHaveLength(2);
        expect(transport.full()[1].messages).toEqual(transport.full()[0].messages);
        expect(transport.repairs()).toHaveLength(0);
        assertOnlyNewBatch(rig);
    });

    it('旧批次迟到 onPrepared 不能覆盖新 full 批次的普通 retry', async () => {
        const rig = createOpeningRig();
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('旧批补写失败'), new Error('新 full 网络失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        const oldControl = calibration.mock.calls[0][0].openingVariableRepair!;
        rig.answer(0, 'reroll');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        const staleRepair = vi.fn(async () => ({ commands: accepted('old'), reports: [], model: 'stale', rawText: '' }));
        try { oldControl.onPrepared(staleRepair); } catch (error) {
            expect(error).toMatchObject({ name: 'AbortError' });
        }
        rig.answer(1, 'retry');
        await opening;
        expect(staleRepair).not.toHaveBeenCalled();
        expect(transport.full()).toHaveLength(3);
        assertOnlyNewBatch(rig);
    });

    it('只重试补写保留首组成功缓存，原完整生成只调用一次', async () => {
        const rig = createOpeningRig();
        const transport = scriptTransport([variableReply(invalidBatch()), repaired, new Error('最后一组网络失败'), repaired]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.answer(0, 'retry');
        await opening;
        expect(transport.full()).toHaveLength(1);
        expect(transport.repairs().map(call => repairIndices(call.messages))).toEqual([[4, 5, 6, 7, 8, 9, 10, 11], [12], [12]]);
        const saved = result(rig);
        expect(saved.role.金钱.银子).toBe(17);
        expect(saved.social.filter((npc: any) => npc.id === 'NPC-old')).toHaveLength(1);
        expect(saved.role.物品列表.filter((item: any) => item.ID === 'ITEM-old')).toHaveLength(1);
        expect(saved.world.势力列表.map((item: any) => item.主角声望)).toEqual(Array(9).fill(11));
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it.each(['v2', 'legacy'] as const)('%s：明确 skip 放弃本批已通过和部分补写结果，再继续一次', async path => {
        const rig = createOpeningRig({ path });
        const transport = scriptTransport([variableReply(invalidBatch()), repaired, new Error('末组失败')]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.answer(0, 'skip');
        await opening;
        const saved = result(rig);
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
        expect(saved.role.金钱.银子).toBe(10);
        expect(saved.social).toEqual([]);
        expect(saved.world.势力列表.every((item: any) => item.主角声望 === 0)).toBe(true);
        expect(saved.history[0].structuredResponse.tavern_commands).toEqual([]);
        expect(transport.full()).toHaveLength(1);
    });

    it('全量新批次网络失败后显示普通决策，retry 继续 frozen full，绝不回原 run 或旧 repair', async () => {
        const rig = createOpeningRig();
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('首次补写失败'), new Error('全量网络失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.answer(0, 'reroll');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        expect(rig.requests[1]).toMatchObject({ stageId: 'variable', kind: 'stage', canReroll: false });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(1, 'retry');
        await opening;
        expect(calibration).toHaveBeenCalledTimes(1);
        expect(transport.full()).toHaveLength(3);
        expect(transport.repairs()).toHaveLength(1);
        assertOnlyNewBatch(rig);
    });

    it('新批次重新建立补写，连续两次 reroll 均发起新完整请求', async () => {
        const rig = createOpeningRig();
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('旧批补写失败'), variableReply(invalidBatch('new')), new Error('新批补写失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.answer(0, 'reroll');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        expect(rig.requests[1]).toMatchObject({ kind: 'variable-repair', canReroll: true });
        // 已完成 Promise 的迟到重复作答不能多发一轮。
        rig.answer(0, 'reroll');
        rig.answer(1, 'reroll');
        await opening;
        expect(transport.full()).toHaveLength(3);
        expect(transport.repairs()).toHaveLength(2);
        assertOnlyNewBatch(rig);
    });

    it('省次数首轮消费预取，reroll 绕过旧分节，新变量请求失败后 retry 也不重用预取', async () => {
        const rig = createOpeningRig({ path: 'legacy', prefetched: variableReply(invalidBatch()) });
        const calibration = vi.spyOn(variables, '执行变量模型校准工作流');
        const transport = scriptTransport([new Error('预取补写失败'), new Error('完整请求网络失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(transport.full()).toHaveLength(0);
        expect(transport.repairs()).toHaveLength(1);
        expect(calibration.mock.calls[0][0].prefetchedRawText).toBe(variableReply(invalidBatch()));
        rig.answer(0, 'reroll');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        expect(rig.requests[1]).toMatchObject({ kind: 'stage', canReroll: false });
        rig.answer(1, 'retry');
        await opening;
        expect(transport.full()).toHaveLength(2);
        expect(transport.repairs()).toHaveLength(1);
        expect(calibration).toHaveBeenCalledTimes(1);
        expect(rig.story).toHaveBeenCalledTimes(1);
        assertOnlyNewBatch(rig);
    });

    it('等待补写决策期间并行文章优化返回，reroll 仍使用首次变量正文消息', async () => {
        const rig = createOpeningRig({ path: 'legacy', polish: true });
        const polished = deferred<any>();
        rig.deps.执行正文润色.mockImplementation(() => polished.promise);
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('补写失败'), variableReply(validBatch())]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        const firstMessages = structuredClone(transport.full()[0].messages);
        polished.resolve({ applied: true, response: { logs: [{ sender: '旁白', text: '优化后的渡口晨景。' }], tavern_commands: [] }, rawText: '优化后的正文' });
        await Promise.resolve();
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(0, 'reroll');
        await opening;
        expect(transport.full()).toHaveLength(2);
        expect(transport.full()[1].messages).toEqual(firstMessages);
        expect(JSON.stringify(firstMessages)).toContain(openingBody);
        expect(JSON.stringify(transport.full()[1].messages)).not.toContain('优化后的渡口晨景');
        expect(result(rig).history[0].structuredResponse.logs[0].text).toBe('优化后的渡口晨景。');
        expect(result(rig).role.金钱.银子).toBe(13);
        expect(rig.deps.执行正文润色).toHaveBeenCalledTimes(1);
        expect(rig.story).toHaveBeenCalledTimes(1);
    });

    it('未闭合命令块容错恢复边界后，非法命令转可 reroll 的定向补写', async () => {
        const rig = createOpeningRig();
        const transport = scriptTransport(['<说明>错误回复，命令未闭合</说明><命令>set 世界.势力列表[0].主角声望 = 999']);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ kind: 'variable-repair', canReroll: true });
        expect(transport.repairs()).toHaveLength(1);
        rig.answer(0, 'skip');
        await opening;
        expect(result(rig).history[0].structuredResponse.tavern_commands).toEqual([]);
    });

    it.each(['waiting', 'full-request'] as const)('%s 期间切档，旧补写/全量迟到结果不得写新局或清新 controller', async stage => {
        const rig = createOpeningRig();
        const late = deferred<string>();
        const transport = scriptTransport([variableReply(invalidBatch()), new Error('补写失败'), () => late.promise]);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        if (stage === 'full-request') {
            rig.answer(0, 'reroll');
            await vi.waitFor(() => expect(transport.full()).toHaveLength(2));
        }
        rig.deps.abortControllerRef.current!.abort();
        const nextController = new AbortController();
        rig.deps.abortControllerRef.current = nextController;
        const writes = [rig.deps.设置历史记录, rig.deps.设置角色, rig.deps.设置社交, rig.deps.设置世界, rig.deps.设置开局变量生成进度];
        writes.forEach(write => write.mockClear());
        rig.answer(0, 'reroll');
        late.resolve(variableReply(validBatch()));
        await opening;
        writes.forEach(write => expect(write).not.toHaveBeenCalled());
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.deps.abortControllerRef.current).toBe(nextController);
        expect(transport.full()).toHaveLength(stage === 'waiting' ? 1 : 2);
        expect(transport.repairs()).toHaveLength(1);
    });
});
