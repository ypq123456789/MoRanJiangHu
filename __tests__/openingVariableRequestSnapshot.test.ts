import { beforeEach, describe, expect, it, vi } from 'vitest';
import { 执行变量模型校准工作流 } from '../hooks/useGame/variableModelWorkflow';
import type { 开局变量补写控制, 重新生成开局变量 } from '../hooks/useGame/openingVariableRepairWorkflow';
import { 请求模型文本, 文本接口支持限制补写输出 } from '../services/ai/chatCompletionClient';
import { generateVariableCalibrationUpdate, prepareVariableCalibrationRequest, executePreparedVariableCalibrationUpdate } from '../services/ai/text';

vi.mock('../services/ai/chatCompletionClient', async importOriginal => ({
    ...await importOriginal<typeof import('../services/ai/chatCompletionClient')>(),
    请求模型文本: vi.fn()
}));

const 完整输出 = (command = 'add 角色.当前精力 = 1') => `<说明>初始化变量。</说明>\n<命令>${command}</命令>`;
const 创建夹具 = (prefetchedRawText?: string) => {
    let full: 重新生成开局变量 | undefined;
    const control: 开局变量补写控制 = {
        assertCurrent: vi.fn(), onPrepared: vi.fn(), onProgress: vi.fn(),
        onFullGenerationPrepared: vi.fn(run => { full = run; })
    };
    const params = {
        playerInput: '首次开局输入',
        parsedResponse: { logs: [{ sender: '旁白', text: '最初的开局正文。' }], t_var_plan: '最初变量规划', tavern_commands: [] },
        baseState: { 角色: { 姓名: '何明川', 性别: '男', 当前精力: 10, 物品列表: [] },
            环境: { 时间: '1:01:01:08:00', 天气: { 天气: '晴', 结束日期: '1:01:02:08:00' } },
            世界: {}, 社交: [], 战斗: {}, 玩家门派: {}, 任务列表: [], 约定列表: [] },
        promptPool: [{ id: 'core_rules', 标题: '快照规则', 启用: true, 内容: '最初变量规则' }],
        worldbooks: [{ id: 'book', 名称: '快照世界书', 启用: true, 条目: [
            { id: 'entry', 标题: '快照条目', 启用: true, 作用域: ['variable_calibration'], 类型: 'command_rule', 注入模式: 'always', 内容: '最初世界书规则' }
        ] }],
        builtinPromptEntries: [{ id: 'builtin', 槽位ID: 'builtin_slot_variable_model_user_normal', 标题: '变量内置规则', 分类: '变量生成', 启用: true, 内容: '最初内置规则' }],
        worldEvolutionEnabled: false,
        openingConfig: { 题材模式: '武侠' },
        extraPromptAppend: '最初附加要求',
        openingTaskContext: { currentGameTime: '1:01:01:08:00', openingRoleSetupText: '最初角色设定：何明川', openingPartnerSetupText: '最初伙伴设定', openingConfigText: '最初开局设定' },
        isOpeningRound: true, openingVariableRepair: control, prefetchedRawText
    } as any;
    const deps = {
        apiConfig: {
            configs: [{ id: 'main', 名称: '快照接口', apiKey: 'fixture', model: 'snapshot-model', baseUrl: 'https://example.test/v1',
                供应商: 'openai', 协议覆盖: 'auto', maxTokens: 2048, temperature: 0.7, topP: 0.8, 自定义请求头: [{ 名称: 'X-Fixture', 值: 'original' }] }],
            activeConfigId: 'main', 功能模型占位: { 变量生成模式: 'single', 变量计算独立模型开关: true, 变量计算渠道ID: 'main', 变量计算使用模型: 'snapshot-model' }
        }, gameConfig: { 启用NSFW模式: false, 启用饱腹口渴系统: false, 启用修炼体系: false, 独立APIGPT模式: { 变量生成: false } }
    };
    return { params, deps, control, full: () => { expect(full).toBeTypeOf('function'); return full!; } };
};
const 新批控制 = (): 开局变量补写控制 => ({ assertCurrent: vi.fn(), onPrepared: vi.fn(), onProgress: vi.fn() });
const 请求快照 = () => vi.mocked(请求模型文本).mock.calls.map(([api, messages, options]) => ({
    api: structuredClone(api), messages: structuredClone(messages), temperature: options.temperature
}));

beforeEach(() => { vi.mocked(请求模型文本).mockReset().mockResolvedValue(完整输出()); });

describe('开局变量首次请求快照与全量执行器', () => {
    it('首次网络前注册 full，重发保留消息、配置及校验基态，不消费外部后续修改', async () => {
        const fixture = 创建夹具();
        vi.mocked(请求模型文本).mockImplementationOnce(async () => {
            expect(fixture.control.onFullGenerationPrepared).toHaveBeenCalledTimes(1);
            return 完整输出();
        });
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        const first = 请求快照()[0];
        fixture.params.baseState.角色.姓名 = '后来的主角';
        fixture.params.baseState.角色.当前精力 = '后来的非法数值';
        fixture.params.parsedResponse.logs[0].text = '后来的正文';
        fixture.params.parsedResponse.t_var_plan = '后来的变量规划';
        fixture.params.parsedResponse.tavern_commands.push({ action: 'add', key: '角色.当前精力', value: 1 });
        fixture.params.promptPool[0].内容 = '后来的规则';
        fixture.params.worldbooks[0].条目[0].内容 = '后来的世界书';
        fixture.params.builtinPromptEntries[0].内容 = '后来的内置规则';
        fixture.params.openingTaskContext.openingRoleSetupText = '后来的角色设定';
        fixture.params.extraPromptAppend = '上一批错误和补写反馈';
        fixture.deps.gameConfig.独立APIGPT模式.变量生成 = true;
        fixture.deps.apiConfig.configs[0].model = 'late-model';
        fixture.deps.apiConfig.configs[0].maxTokens = 32;
        fixture.deps.apiConfig.configs[0].自定义请求头[0].值 = 'late-header';
        const next = 新批控制();
        const result = await fixture.full()(next);
        expect(result.commands).toEqual([{ action: 'add', key: '角色.当前精力', value: 1 }]);
        expect(result.model).toBe('snapshot-model');
        expect(请求快照()[1]).toEqual(first);
        const text = JSON.stringify(first.messages);
        for (const expected of ['最初的开局正文', '最初变量规划', '最初角色设定', '最初伙伴设定', '最初开局设定', '最初附加要求', '最初变量规则', '最初世界书规则', '最初内置规则', '何明川']) expect(text).toContain(expected);
        expect(JSON.stringify(请求快照()[1])).not.toMatch(/后来的|上一批错误|late-model|late-header/);
        expect(fixture.control.onPrepared).not.toHaveBeenCalled();
        expect(next.assertCurrent).toHaveBeenCalled();
    });

    it('首请求失败且没有 continuation prefix 时，仍可用相同消息发全量请求', async () => {
        const fixture = 创建夹具();
        vi.mocked(请求模型文本).mockRejectedValueOnce(new Error('第一轮网络错误'));
        await expect(执行变量模型校准工作流(fixture.params, fixture.deps)).rejects.toThrow('第一轮网络错误');
        const first = 请求快照()[0];
        fixture.params.baseState.角色.姓名 = '网络失败后的改名';
        await expect(fixture.full()(新批控制())).resolves.toMatchObject({ commands: [{ key: '角色.当前精力' }] });
        expect(请求快照()).toEqual([first, first]);
    });

    it('不支持补写前缀的 Interactions 接口也能复用全量入口', async () => {
        const fixture = 创建夹具();
        Object.assign(fixture.deps.apiConfig.configs[0], { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'deep-research-pro-preview' });
        fixture.deps.apiConfig.功能模型占位.变量计算使用模型 = 'deep-research-pro-preview';
        expect(文本接口支持限制补写输出(fixture.deps.apiConfig.configs[0] as any)).toBe(false);
        vi.mocked(请求模型文本).mockRejectedValueOnce(new Error('Interactions 首次失败'));
        await expect(执行变量模型校准工作流(fixture.params, fixture.deps)).rejects.toThrow('Interactions 首次失败');
        const first = 请求快照()[0];
        await fixture.full()(新批控制());
        expect(请求快照()).toEqual([first, first]);
    });

    it('预取仅供首次消费，全量及其后续重试都实际请求独立变量接口', async () => {
        const fixture = 创建夹具(完整输出('add 角色.当前精力 = 2'));
        const initial = await 执行变量模型校准工作流(fixture.params, fixture.deps);
        expect(initial?.commands[0].value).toBe(2);
        expect(请求模型文本).not.toHaveBeenCalled();
        await expect(fixture.full()(新批控制())).resolves.toMatchObject({ commands: [{ value: 1 }] });
        const first = 请求快照()[0];
        vi.mocked(请求模型文本).mockRejectedValueOnce(new Error('全量网络错误'));
        await expect(fixture.full()(新批控制())).rejects.toThrow('全量网络错误');
        await fixture.full()(新批控制());
        expect(请求快照()).toEqual([first, first, first]);
    });


    it('省次数预取后的全量重 Roll 回到玩家选择的分步模式', async () => {
        const fixture = 创建夹具(完整输出('add 角色.当前精力 = 2'));
        fixture.deps.apiConfig.功能模型占位.变量生成模式 = 'parallel';
        const initial = await 执行变量模型校准工作流(fixture.params, fixture.deps);
        expect(initial?.commands[0].value).toBe(2);
        expect(请求模型文本).not.toHaveBeenCalled();
        vi.mocked(请求模型文本).mockResolvedValue('<命令></命令>');
        const next = { ...新批控制(), onFullGenerationPrepared: vi.fn() };
        const result = await fixture.full()(next);
        expect(result.commands).toEqual([]);
        // 分步模式按领域发多个独立请求，而不是旧的单步全量请求。
        expect(vi.mocked(请求模型文本).mock.calls.length).toBeGreaterThan(1);
        for (const [, messages] of vi.mocked(请求模型文本).mock.calls) {
            expect(messages.map(m => m.role)).toEqual(['system', 'user']);
            expect(messages[0].content).toContain('可写范围');
        }
        // 新批次重新注册全量入口，后续重 Roll 仍走分步。
        expect(next.onFullGenerationPrepared).toHaveBeenCalledTimes(1);
    });

    it('每次全量独立建立 repair 并只调用该批 control，校验仍使用冻结基态', async () => {
        const fixture = 创建夹具();
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        fixture.params.baseState.角色.姓名 = '原名已更换';
        vi.mocked(请求模型文本).mockResolvedValueOnce(完整输出('push 社交 = {"姓名":"何明川","是否在场":false}'))
            .mockRejectedValueOnce(new Error('模拟补写接口失败'));
        const next = 新批控制();
        await expect(fixture.full()(next)).rejects.toThrow('补写');
        expect(next.onPrepared).toHaveBeenCalledTimes(1);
        expect(fixture.control.onPrepared).not.toHaveBeenCalled();
        expect(next.onProgress).toHaveBeenCalled();
        const newer = 新批控制();
        await expect(fixture.full()(newer)).resolves.toMatchObject({ commands: [{ key: '角色.当前精力', value: 1 }] });
        expect(newer.onPrepared).not.toHaveBeenCalled();
    });

    it('全量继承首次冻结的落地预检，也允许当批显式提供新预检', async () => {
        const fixture = 创建夹具();
        const initialValidation = vi.fn((commands: Array<{ value: unknown }>) => commands[0]?.value === 3
            ? [{ index: 0, reason: '原基态下无法落地', code: 'safety' as const }] : []);
        fixture.control.validateExecution = initialValidation;
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        const next = 新批控制();
        vi.mocked(请求模型文本).mockResolvedValueOnce(完整输出('add 角色.当前精力 = 3'))
            .mockRejectedValueOnce(new Error('被落地预检拦截后补写失败'));
        await expect(fixture.full()(next)).rejects.toThrow('补写');
        expect(initialValidation).toHaveBeenCalledTimes(2);
        expect(next.onPrepared).toHaveBeenCalledTimes(1);
        expect(fixture.control.onPrepared).not.toHaveBeenCalled();
        const newer = 新批控制();
        newer.validateExecution = vi.fn(() => []);
        await fixture.full()(newer);
        expect(newer.validateExecution).toHaveBeenCalledTimes(1);
        expect(initialValidation).toHaveBeenCalledTimes(2);
    });

    it('全量流式完整性降级仍用同一消息快照，新的批次重新校验', async () => {
        const fixture = 创建夹具();
        fixture.params.onStreamDelta = vi.fn();
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        const first = 请求快照()[0];
        vi.mocked(请求模型文本).mockImplementationOnce(async (_api, _messages, options) => {
            options.streamOptions?.onStreamEnd?.({ sawDone: false, accumulatedLength: 15 });
            return 完整输出('add 角色.当前精力 = 99');
        });
        await expect(fixture.full()(新批控制())).resolves.toMatchObject({ commands: [{ value: 1 }] });
        expect(请求快照()).toEqual([first, first, first]);
    });

    it('全量批次过期后不再回调流文本、注册 repair 或返回旧结果', async () => {
        const fixture = 创建夹具();
        fixture.params.onStreamDelta = vi.fn();
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        const next = 新批控制();
        let current = true;
        next.assertCurrent = () => { if (!current) throw new DOMException('批次已过期', 'AbortError'); };
        vi.mocked(请求模型文本).mockImplementationOnce(async (_api, _messages, options) => {
            current = false;
            expect(() => options.streamOptions?.onDelta?.('旧文本', '旧文本')).toThrow('批次已过期');
            options.streamOptions?.onStreamEnd?.({ sawDone: false, accumulatedLength: 15 });
            return 完整输出('push 社交 = {"姓名":"何明川"}');
        });
        await expect(fixture.full()(next)).rejects.toMatchObject({ name: 'AbortError' });
        expect(fixture.params.onStreamDelta).not.toHaveBeenCalled();
        expect(next.onPrepared).not.toHaveBeenCalled();
        expect(请求模型文本).toHaveBeenCalledTimes(2);
    });

    it('会话中止后保留的 full 入口不能再发起请求', async () => {
        const fixture = 创建夹具();
        const controller = new AbortController();
        fixture.params.signal = controller.signal;
        await 执行变量模型校准工作流(fixture.params, fixture.deps);
        controller.abort();
        await expect(fixture.full()(新批控制())).rejects.toMatchObject({ name: 'AbortError' });
        expect(请求模型文本).toHaveBeenCalledTimes(1);
    });

    it('异步姓名上下文准备前即复制原参，等待期间改动不会改变首次请求', async () => {
        const fixture = 创建夹具();
        const pending = 执行变量模型校准工作流(fixture.params, fixture.deps);
        fixture.params.parsedResponse.logs[0].text = '准备期间更改正文';
        fixture.params.baseState.角色.姓名 = '准备期间更改姓名';
        fixture.deps.apiConfig.configs[0].model = 'preparation-change';
        await pending;
        const sent = JSON.stringify(请求快照()[0]);
        expect(sent).toContain('最初的开局正文');
        expect(sent).toContain('何明川');
        expect(sent).not.toContain('准备期间');
    });
});

describe('变量 AI 准备与原调用兼容', () => {
    it('准备过程不发网络，准备后原参和配置变动不影响执行', async () => {
        const fixture = 创建夹具();
        const params = { stateJson: JSON.stringify(fixture.params.baseState), response: fixture.params.parsedResponse, captureOpeningRequest: true, isOpeningRound: true };
        const api = fixture.deps.apiConfig.configs[0] as any;
        const prepared = prepareVariableCalibrationRequest(params, api, '最初独立要求', false);
        expect(请求模型文本).not.toHaveBeenCalled();
        params.response.logs[0].text = '准备后的更改';
        api.model = '准备后的模型';
        await executePreparedVariableCalibrationUpdate(prepared);
        expect(请求快照()[0].api.model).toBe('snapshot-model');
        expect(JSON.stringify(请求快照()[0].messages)).toContain('最初的开局正文');
        expect(JSON.stringify(请求快照()[0].messages)).not.toContain('准备后的');
    });

    it('旧 generate 调用仍按原位置接收预取且无需网络', async () => {
        const fixture = 创建夹具();
        const result = await generateVariableCalibrationUpdate({ stateJson: '{}', response: fixture.params.parsedResponse },
            fixture.deps.apiConfig.configs[0] as any, undefined, undefined, undefined, false, undefined, 完整输出());
        expect(result.commands).toEqual([{ action: 'add', key: '角色.当前精力', value: 1 }]);
        expect(请求模型文本).not.toHaveBeenCalled();
    });
});
