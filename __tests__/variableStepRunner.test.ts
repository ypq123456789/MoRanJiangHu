import { afterEach, describe, expect, it, vi } from 'vitest';
import { 请求模型文本, 构建空正文结束原因错误 } from '../services/ai/chatCompletionClient';
import { normalizeStepCommand, 执行变量模型校准工作流, type 变量模型校准参数 } from '../hooks/useGame/variableModelWorkflow';
import { variableStepIds, variableStepSlot } from '../prompts/runtime/variableSteps';
import { createOpeningRig, deferred, variableReply } from './helpers/openingWorkflowFixture';
import { 创建变量校准协调器 } from '../hooks/useGame/variableCalibrationCoordinator';

vi.mock('../services/ai/chatCompletionClient', async original => ({
    ...await original<typeof import('../services/ai/chatCompletionClient')>(), 请求模型文本: vi.fn()
}));
const capacityGate = vi.hoisted(() => ({ throwOnHistory: false }));
vi.mock('../utils/variableReviewBudget', async original => {
    const actual = await original<typeof import('../utils/variableReviewBudget')>();
    return { ...actual, calculateVariableReviewCapacity: (params: any) => {
        if (capacityGate.throwOnHistory && params.messages.length > 2) {
            throw new actual.VariableReviewCapacityError('变量审查上下文过大：超过工程字符安全上限，未发起请求。');
        }
        return actual.calculateVariableReviewCapacity(params);
    } };
});
const model = vi.mocked(请求模型文本);
afterEach(() => { model.mockReset(); capacityGate.throwOnHistory = false; vi.restoreAllMocks(); });
const block = (cmd = '') => `<命令>${cmd}</命令>`;
const custom = (opening: boolean) => variableStepIds.map(id => ({ 槽位ID: variableStepSlot(id, opening), 启用: true, 内容: `STEP:${id}` }));
function fixture(mode?: string) {
    const rig = createOpeningRig();
    rig.deps.apiConfig.功能模型占位.变量生成模式 = mode;
    const params: 变量模型校准参数 = {
        playerInput: '付钱', baseState: rig.context, worldEvolutionEnabled: false,
        parsedResponse: { logs: [{ sender: '旁白', text: '你花了一两银子买了一把纸伞，走到街口。' }], tavern_commands: [], t_var_plan: '更新角色.金钱.银子' },
        openingConfig: { 题材模式: '现代都市' } as any,
        stepCache: new Map(), promptPool: [], builtinPromptEntries: custom(false) as any
    };
    return { params, config: rig.deps.apiConfig.功能模型占位, run: () => 执行变量模型校准工作流(params, rig.deps) };
}
const answer = (prompt: string) => block(prompt.includes('STEP:environment') ? 'set 环境.具体地点 = "街口"'
    : prompt.includes('STEP:inventory') ? 'add 角色.金钱.银子 = -1' : '');

describe('分步变量实际请求与结算', () => {
    it('缺失配置默认并发，乱序返回和串行的结果一致；只发送对应的模板和短协议', async () => {
        const gate = deferred<void>();
        let active = 0, peak = 0;
        model.mockImplementation(async (_, messages) => {
            active++;
            peak = Math.max(peak, active);
            if (messages[0].content.includes('STEP:environment')) await gate.promise;
            await Promise.resolve();
            active--;
            return answer(messages[0].content);
        });
        const pending = fixture().run();
        await vi.waitFor(() => expect(peak).toBe(3));
        gate.resolve();
        const parallel = await pending;
        expect(parallel?.commands.map(c => c.key)).toEqual(['环境.具体地点', '角色.金钱.银子']);
        peak = 0;
        const serial = await fixture('serial').run();
        expect(peak).toBe(1);
        expect(serial?.commands).toEqual(parallel?.commands);
        for (const [, messages, options] of model.mock.calls) {
            expect(messages.map(m => m.role)).toEqual(['system', 'user']);
            expect(messages[0].content.match(/STEP:/g)).toHaveLength(1);
            expect(JSON.stringify(messages)).not.toMatch(/<thinking>|变量生成COT|门派梯队|灵根/);
            expect(options.disableThinking).toBe(true);
        }
    });
    it.each(['', '<命令>add 角色.年龄 = 1', block('add 角色.金钱.银子 = 1'), block('set 角色.年龄 = 21\n未完成的命令'), block('set 角色.年龄 = 21\nset 角色.年龄 = 22')])('拒绝非法主角响应 %s，成功步骤仅请求一次', async bad => {
        let failed = false;
        const f = fixture();
        model.mockImplementation(async (_, msgs) => {
            const prompt = msgs[0].content;
            if (!failed && prompt.includes('STEP:player')) { failed = true; return bad; }
            return answer(prompt);
        });
        await expect(f.run()).rejects.toThrow();
        expect(f.params.baseState.角色.金钱.银子).toBe(10);
        const n = model.mock.calls.length;
        expect((await f.run())?.commands).toHaveLength(2);
        expect(model).toHaveBeenCalledTimes(n + 1);
        expect(model.mock.calls[n][1][0].content).toContain('STEP:player');
    });
    it.each(['empty', 'partial'])('保留 %s 的长度诊断，阻止重复消耗，手动重试只请求失败步骤', async mode => {
        const f = fixture();
        f.params.isOpeningRound = true;
        f.params.builtinPromptEntries = custom(true) as any;
        model.mockImplementation(async (_, msgs, options) => {
            if (!msgs[0].content.includes('STEP:environment')) return block();
            if (mode === 'empty') throw 构建空正文结束原因错误('length');
            options.streamOptions?.onStreamEnd?.({ finishReason: 'length', sawDone: true, accumulatedLength: 7 });
            return '<命令>set';
        });
        await expect(f.run()).rejects.toMatchObject({ 不可重试: true, message: expect.stringMatching(/环境与时间.*上限.*length/) });
        const count = model.mock.calls.length;
        model.mockResolvedValue(block());
        await f.run();
        expect(model).toHaveBeenCalledTimes(count + 1);
    });
    it('重解析时只对没有玩家输入的第 0 轮初始化，不对第一轮行动再次初始化', async () => {
        const run = vi.fn(async () => null);
        const coordinator = 创建变量校准协调器({
            世界演变功能已开启: () => false, 收集最近变量生成上下文: () => [],
            深拷贝: structuredClone, 执行变量模型校准工作流: run
        } as any);
        for (const playerInput of ['', '走到渡口']) {
            const snapshot = { 玩家输入: playerInput, 回档前历史: [{ role: 'assistant' }], 回档前状态: {} } as any;
            await coordinator.执行重解析变量校准({ snapshot, playerInput, parsedResponse: { logs: [] } });
            expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ isOpeningRound: !playerInput }), expect.anything());
        }
    });
    it('人物分批并发数限制为 2，拒绝改写其他分片的人物', async () => {
        const f = fixture();
        f.config.变量生成并发数 = 2;
        f.params.baseState.社交 = Array.from({ length: 14 }, (_, i) => ({ id: `npc${i}`, 姓名: `旅客${i}`, 是否在场: true })) as any;
        f.params.parsedResponse.t_var_plan = '更新NPC在场状态';
        let active = 0, peak = 0, calls = 0;
        model.mockImplementation(async (_, msgs) => {
            peak = Math.max(peak, ++active);
            await Promise.resolve();
            active--;
            if (!msgs[0].content.includes('STEP:social')) return block();
            return block(++calls === 1 ? 'set 社交[13].是否在场 = false' : '');
        });
        await expect(f.run()).rejects.toThrow(/不属于当前分批/);
        expect(peak).toBe(2);
        expect(calls).toBe(3);
    });
    it('取消停止后续排队，迟到结果不写入', async () => {
        const f = fixture('serial');
        const controller = new AbortController();
        f.params.signal = controller.signal;
        model.mockImplementation(async () => { controller.abort(); return block(); });
        await expect(f.run()).rejects.toMatchObject({ name: 'AbortError' });
        expect(model).toHaveBeenCalledTimes(1);
    });
    it('省次数变量分节优先于并发，不发送请求；已有剧情命令不重复执行', async () => {
        const f = fixture();
        f.params.prefetchedRawText = variableReply([{ action: 'add', key: '角色.金钱.银子', value: -1 }]);
        expect((await f.run())?.commands).toHaveLength(1);
        expect(model).not.toHaveBeenCalled();
        delete f.params.prefetchedRawText;
        f.params.parsedResponse.tavern_commands = [{ action: 'add', key: '角色.金钱.银子', value: -1 }];
        model.mockImplementation(async (_, msgs) => answer(msgs[0].content));
        expect((await f.run())?.commands.map(c => c.key)).toEqual(['环境.具体地点']);
    });
    it.each(['legacy', 'v2'] as const)('%s 开局失败重试只重发失败步骤，结算只发生一次', async path => {
        const rig = createOpeningRig({ path });
        rig.deps.apiConfig.功能模型占位.变量生成模式 = 'parallel';
        rig.deps.builtinPromptEntries = custom(true);
        let failed = false;
        model.mockImplementation(async (_, msgs) => {
            const text = msgs[0].content;
            if (!failed && text.includes('STEP:player')) { failed = true; return '<命令>'; }
            return block(text.includes('STEP:inventory') ? 'add 角色.金钱.银子 = 2' : '');
        });
        const pending = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        const n = model.mock.calls.length;
        expect(rig.store.角色.金钱.银子).toBe(10);
        rig.answer(0, 'retry');
        await pending;
        expect(model).toHaveBeenCalledTimes(n + 1);
        const retry = model.mock.calls[n][1];
        expect(retry.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
        expect(retry[2].content).toBe('<命令>');
        expect(retry[3].content).toContain('必须且只能返回');
        expect(rig.store.角色.金钱.银子).toBe(12);
    });
    it.each(['skip', 'reroll'] as const)('开局选择 %s 不会提交旧批的成功结果', async decision => {
        const rig = createOpeningRig();
        rig.deps.apiConfig.功能模型占位.变量生成模式 = 'serial';
        rig.deps.builtinPromptEntries = custom(true);
        let batch = 0;
        model.mockImplementation(async (_, msgs) => {
            const text = msgs[0].content;
            if (text.includes('STEP:environment')) batch++;
            if (text.includes('STEP:player') && batch === 1) return '<命令>';
            return block(text.includes('STEP:inventory') ? `add 角色.金钱.银子 = ${batch}` : '');
        });
        const pending = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ canReroll: true, stageLabel: '开局变量分步生成' });
        rig.answer(0, decision);
        await pending;
        expect(batch).toBe(decision === 'skip' ? 1 : 2);
        expect(rig.store.角色.金钱.银子).toBe(decision === 'skip' ? 10 : 12);
    });
    it('开局错误索引只纠正 push，已有 NPC 的字段不覆盖，空账本不阻塞', async () => {
        const f = fixture();
        const p = f.params;
        p.isOpeningRound = true;
        p.builtinPromptEntries = custom(true) as any;
        p.parsedResponse.t_var_plan = '场所交易账本、NPC、天气';
        Object.assign(p.baseState.世界, { 性别比例: '1:1' });
        Object.assign(p.baseState.环境, { 环境变量: [] });
        p.baseState.社交 = [{ id: 'old', 姓名: '旧识', 年龄: 30 }] as any;
        model.mockImplementation(async (_, msgs) => {
            const prompt = msgs[0].content;
            if (prompt.includes('STEP:environment')) return block('push 环境.环境变量[0] = "潮湿"');
            if (prompt.includes('STEP:social')) return block('set 社交[0].年龄 = 31\npush 社交[0] = {"id":"new","姓名":"新客"}');
            if (prompt.includes('STEP:world')) return block('set 世界.场所交易账本 = {}\nset 世界.性别比例 = {"男":50,"女":50}');
            return block();
        });
        const commands = (await f.run())!.commands;
        expect(commands.map(c => c.key)).toEqual(['社交[0].年龄', '世界.性别比例', '环境.环境变量', '社交']);
        expect(commands[1].value).toBe('1:1');
        expect(commands[2].value).toMatchObject({ 描述: '潮湿' });
        const cmd = { action: 'set' as const, key: '社交[0]', value: { 姓名: '甲' } };
        expect(normalizeStepCommand(cmd, p.baseState)).toBe(cmd);
    });
    it('补写再次失败时保留首轮编号并提供最近被拒的草稿和新原因', async () => {
        const rig = createOpeningRig();
        rig.deps.apiConfig.功能模型占位.变量生成模式 = 'parallel';
        rig.deps.builtinPromptEntries = custom(true);
        const feedback: string[] = [];
        model.mockImplementation(async (_, msgs) => {
            if (msgs[0].content.includes('STEP:player')) return block('set 角色.年龄 = "21"');
            if (msgs[0].content.includes('STEP:')) return block();
            feedback.push(msgs.at(-1)!.content);
            return JSON.stringify({ repairs: [{ index: 1, commands: [{ action: 'set', key: 'gameState.角色.年龄', value: feedback.length === 1 ? '坏草稿' : 21 }] }] });
        });
        const pending = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.answer(0, 'retry');
        await pending;
        expect(feedback).toHaveLength(2);
        expect(feedback[1]).toContain('上次补写被拒');
        expect(feedback[1]).toContain('坏草稿');
        expect(rig.store.角色.年龄).toBe(21);
    });
    it('开局定向补写只带失败步骤的首轮对话，整批通过后一次落地', async () => {
        const rig = createOpeningRig();
        rig.deps.apiConfig.功能模型占位.变量生成模式 = 'parallel';
        rig.deps.builtinPromptEntries = custom(true);
        let repair = '';
        model.mockImplementation(async (_, msgs) => {
            if (msgs[0].content.includes('STEP:player')) return block('set 角色.年龄 = "21"');
            if (msgs[0].content.includes('STEP:inventory')) return block('add 角色.金钱.银子 = 1');
            if (msgs[0].content.includes('STEP:')) return block();
            repair = JSON.stringify(msgs);
            return JSON.stringify({ repairs: [{ index: 1, commands: [{ action: 'set', key: 'gameState.角色.年龄', value: 21 }] }] });
        });
        const pending = rig.start();
        await vi.waitFor(() => expect(rig.requests.length || rig.deps.performAutoSave.mock.calls.length).toBeTruthy());
        expect(rig.requests).toEqual([]);
        await pending;
        expect(repair).toContain('STEP:player');
        expect(repair).not.toContain('STEP:inventory');
        expect(rig.store.角色.年龄).toBe(21);
        expect(rig.store.角色.金钱.银子).toBe(11);
    });
    it.each(['现代都市', '仙侠'] as const)('%s 样例最终消息固定规则低于旧单步30%%', async genre => {
        const f = fixture('single');
        f.params.builtinPromptEntries = [];
        f.params.openingConfig = { 题材模式: genre } as any;
        f.params.isOpeningRound = genre === '仙侠';
        model.mockResolvedValue(block());
        await f.run();
        const size = (msgs: { content: string }[]) => msgs.reduce((sum, m) => sum + m.content.length, 0);
        const old = size(model.mock.calls[0][1]);
        model.mockClear();
        f.config.变量生成模式 = 'parallel';
        await f.run();
        const lengths = model.mock.calls.map(([, m]) => size(m));
        expect(lengths.length).toBeGreaterThan(1);
        expect(Math.max(...lengths)).toBeLessThan(old * 0.3);
        console.info(genre, { old, lengths, total: lengths.reduce((a,b) => a+b,0) });
    });
    it('流式缺结束标记时自动非流式重发该步，降级仍失败则保留可重试错误', async () => {
        const f = fixture();
        f.params.onStreamDelta = vi.fn();
        let envCalls = 0;
        model.mockImplementation(async (_, msgs, options) => {
            if (!msgs[0].content.includes('STEP:environment')) return answer(msgs[0].content);
            envCalls++;
            if (options.streamOptions?.stream) {
                options.streamOptions?.onStreamEnd?.({ sawDone: false, accumulatedLength: 4 });
                return '<命令>set 环境.具体地点 = "截断"';
            }
            return answer(msgs[0].content);
        });
        const result = await f.run();
        expect(result?.commands.map(c => c.key)).toEqual(['环境.具体地点', '角色.金钱.银子']);
        expect(envCalls).toBe(2);
        const envOptions = model.mock.calls.filter(([, m]) => m[0].content.includes('STEP:environment')).map(([, , o]) => o.streamOptions?.stream);
        expect(envOptions).toEqual([true, false]);

        const g = fixture();
        g.params.onStreamDelta = vi.fn();
        model.mockReset();
        model.mockImplementation(async (_, msgs, options) => {
            if (!msgs[0].content.includes('STEP:environment')) return answer(msgs[0].content);
            if (options.streamOptions?.stream) {
                options.streamOptions?.onStreamEnd?.({ sawDone: false, accumulatedLength: 4 });
                return '<命令>set';
            }
            throw new Error('非流式接口不可用');
        });
        const error: any = await g.run().catch(e => e);
        expect(error.message).toMatch(/环境与时间.*非流式重新生成仍失败/);
        expect(error.不可重试).toBeFalsy();
    });
    it('分批首批 push 带下一索引先规整再查分批权限', async () => {
        const f = fixture('serial');
        f.params.baseState.社交 = Array.from({ length: 14 }, (_, i) => ({ id: `npc${i}`, 姓名: `旅客${i}`, 是否在场: true })) as any;
        f.params.parsedResponse.t_var_plan = '更新NPC在场状态';
        let socialCalls = 0;
        model.mockImplementation(async (_, msgs) => {
            if (!msgs[0].content.includes('STEP:social')) return answer(msgs[0].content);
            socialCalls++;
            return block(socialCalls === 1 ? 'push 社交[6] = {"id":"new","姓名":"新客","性别":"女","是否在场":true}' : '');
        });
        const result = await f.run();
        expect(result?.commands).toContainEqual(expect.objectContaining({ action: 'push', key: '社交' }));
        expect(socialCalls).toBe(3);
    });
    it('历史回答顶过字符上限时丢弃历史、仍发送不带历史的重试', async () => {
        const f = fixture();
        let playerCalls = 0;
        model.mockImplementation(async (_, msgs) => {
            if (!msgs[0].content.includes('STEP:player')) return answer(msgs[0].content);
            playerCalls++;
            return block(playerCalls === 1 ? 'set 角色.年龄 = "21"' : 'set 角色.年龄 = 21');
        });
        await expect(f.run()).rejects.toThrow();
        capacityGate.throwOnHistory = true;
        const result = await f.run();
        expect(result?.commands).toContainEqual(expect.objectContaining({ key: '角色.年龄', value: 21 }));
        const retry = model.mock.calls.at(-1)![1];
        expect(retry.map(m => m.role)).toEqual(['system', 'user']);
        expect(retry[1].content).toContain('前次回答未通过');
    });

});

describe('normalizeStepCommand 天气字符串包装', () => {
    const state = { 环境: { 时间: '1:1:1:8:0', 天气: { 天气: '阴', 结束日期: '1:1:2:8:0' } } } as any;
    it('非空字符串包装为对象并保留结束日期', () => {
        expect(normalizeStepCommand({ action: 'set', key: '环境.天气', value: ' 晴 ' } as any, state))
            .toEqual({ action: 'set', key: '环境.天气', value: { 天气: '晴', 结束日期: '1:1:2:8:0' } });
    });
    it('空白字符串不包装', () => {
        const cmd = { action: 'set', key: '环境.天气', value: '  ' } as any;
        expect(normalizeStepCommand(cmd, state)).toBe(cmd);
    });
    it('基态天气非对象不包装', () => {
        const cmd = { action: 'set', key: '环境.天气', value: '晴' } as any;
        expect(normalizeStepCommand(cmd, { 环境: { 天气: '阴' } } as any)).toBe(cmd);
    });
});
