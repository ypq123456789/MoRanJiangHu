import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOpeningRig } from './helpers/openingWorkflowFixture';
import * as aiClient from '../services/ai/chatCompletionClient';
import { inspectOpeningVariableReply } from '../hooks/useGame/openingVariableRepair';
import { 执行变量模型校准工作流 } from '../hooks/useGame/variableModelWorkflow';
import { validateVariableCommandBasics } from '../hooks/useGame/variableCommandValidation';
import { 记录变量校验失败 } from '../hooks/useGame/variableValidationDiagnostics';
import { getVariableValidationLoggingEnabled, setVariableValidationLoggingEnabled } from '../services/diagnosticLogPreferences';
import { clearDiagnosticLogs, getDiagnosticLogs } from '../services/diagnosticLog';
import { inspectVariableCommandBlock, stripVariableOuterHtmlComments } from '../services/ai/variableCommandBlock';

vi.mock('../services/ai/chatCompletionClient', async original => ({
    ...await original<typeof import('../services/ai/chatCompletionClient')>(), 请求模型文本: vi.fn()
}));

const diagnosticEntries = () => getDiagnosticLogs().filter(entry => /：变量校验失败$/.test(entry.message));
beforeEach(() => {
    // 不依赖 Node 26 的实验性 localStorage 或跨测试文件共享的磁盘存储。
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    clearDiagnosticLogs();
    vi.mocked(aiClient.请求模型文本).mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const tagged = (body: string) => `<thinking>不记录思考内容</thinking>\n<说明>不记录说明内容</说明>\n<命令>${body}</命令>`;

describe('变量校验日志的响应边界', () => {
    it('没有启用时不写日志，启用后仅记录确切的命令文本，关闭后停止新增', () => {
        const response = tagged('\r\n  set 角色.年龄 = "错误类型"  \r\n');
        expect(getVariableValidationLoggingEnabled()).toBe(false);
        记录变量校验失败('开局变量生成', '数值类型不正确', response);
        expect(diagnosticEntries()).toHaveLength(0);
        setVariableValidationLoggingEnabled(true);
        记录变量校验失败('开局变量生成', '数值类型不正确', response);
        const entries = diagnosticEntries();
        expect(entries).toHaveLength(1);
        expect(entries[0].detail).toBe('数值类型不正确\nAI 原始 <命令> 内容：\n\r\n  set 角色.年龄 = "错误类型"  \r\n');
        expect(localStorage.getItem('moranjianghu.diagnosticLogs')).toContain('错误类型');
        setVariableValidationLoggingEnabled(false);
        记录变量校验失败('开局变量生成', '不再新增', response);
        expect(diagnosticEntries()).toEqual(entries);
    });

    it('只记录隐式思考结束后的外层命令，而不是此前的模型示例', () => {
        setVariableValidationLoggingEnabled(true);
        记录变量校验失败('开局变量生成', '类型错误', '<命令>隐式思考不可记录</命令></thinking><命令>真实命令</命令>');
        expect(diagnosticEntries()).toEqual([expect.objectContaining({ detail: '类型错误\nAI 原始 <命令> 内容：\n真实命令' })]);
    });

    it('GLM 的 HTML 注释内示例不入日志，注释后的正式命令保持字节原样', () => {
        setVariableValidationLoggingEnabled(true);
        const command = '\r\n  set 角色.年龄 = 20  \r\n';
        const raw = `<!-- GLM 内部思考：先试一下 </thinking><命令>不要记录这个例子</命令> -->\n<命令>${command}</命令>`;
        expect(inspectVariableCommandBlock(raw)).toEqual({ kind: 'complete', content: command });
        记录变量校验失败('开局变量生成', '受控原因', raw);
        expect(diagnosticEntries()).toEqual([expect.objectContaining({ detail: `受控原因\nAI 原始 <命令> 内容：\n${command}` })]);
    });

    it('隔离注释不改动 JSON 或无标签单行命令里的 HTML 字符串值', () => {
        const json = '{"repairs":["HTML<!--这是值 -->文字"]}';
        expect(stripVariableOuterHtmlComments(`<!-- 模型思考 -->\n${json}`).trim()).toBe(json);
        const line = 'set 角色.外貌 = "HTML<!--这是值 -->文字"';
        expect(stripVariableOuterHtmlComments(`<!-- 模型思考 -->\n${line}`).trim()).toBe(line);
    });

    it('超长命令按既有日志长度分段，刷新前后的各条详情都可重建原文', () => {
        const body = '\n 设定  '.repeat(500) + '🧭'.repeat(1800) + '\r\n最终一条命令';
        setVariableValidationLoggingEnabled(true);
        记录变量校验失败('开局变量生成', '数值类型不正确', tagged(body));
        const expected = `数值类型不正确\nAI 原始 <命令> 内容：\n${body}`;
        for (const entries of [getDiagnosticLogs(), JSON.parse(localStorage.getItem('moranjianghu.diagnosticLogs')!)]) {
            const relevant = entries.filter(entry => entry.message.startsWith('开局变量生成：变量校验失败'));
            expect(relevant.length).toBeGreaterThan(1);
            expect(relevant[1].message).toContain('续 2');
            expect(relevant.map(entry => entry.detail).join('')).toBe(expected);
            expect(relevant.every(entry => !/[\uD800-\uDBFF]$/u.test(entry.detail))).toBe(true);
        }
    });

    it.each([
        ['<命令>完整段</命令><命令>不可记录', 'unclosed'],
        ['<命令>不可记录<命令>另一段</命令>', 'unclosed'],
        ['不可记录</命令>', 'unexpectedClose'],
        ['<命令/>不可记录', 'malformed'],
        ['<命令>前段</命令><命令>后段</命令>', 'ambiguous'],
        ['<命令>命令<正文>不可记录</正文></命令>', 'nestedProtocol'],
        ['<thinking><命令>不可记录</命令></thinking>', 'absent'],
        ['<命令>隐式思考不可记录</命令></thinking><说明>没有命令</说明>', 'absent'],
        ['<!-- begin_of_Subtext_think --><命令>不可记录</命令><!-- end_of_Subtext_think -->', 'absent'],
        ['<!-- GLM 思考:<命令>不可记录</命令> -->', 'absent'],
        ['<!-- 注释没有结束:<命令>不可记录</命令>', 'absent'],
        ['<!-- 普通注释 -->\n{"repairs":["<命令>不可记录</命令>"]}', 'absent'],
        ['<命令><!-- 模型思考，不可记录 -->set 角色.年龄 = 20</命令>', 'nestedProtocol'],
        ['<说明>示例 <命令>不可记录</命令></说明>', 'absent'],
        ['{"repairs":["<命令>不可记录</命令>"]}', 'absent'],
        ['<thinking>不记录</thinking>\n{"repairs":["<命令>不可记录</命令>"]}', 'absent'],
        ['隐式思考</thinking>\n```json\n{"repairs":["<命令>不可记录</命令>"]}\n```', 'absent']
    ])('不从边界不明或没有标签的回复提取内容：%s', (raw, kind) => {
        expect(inspectVariableCommandBlock(raw).kind).toBe(kind);
        setVariableValidationLoggingEnabled(true);
        记录变量校验失败('开局变量补写', '仅记录诊断描述', raw);
        expect(diagnosticEntries()).toEqual([expect.objectContaining({ detail: '仅记录诊断描述' })]);
    });
});

describe('未闭合命令块容错', () => {
    it('结尾缺 </命令> 时补闭合取内容', () => {
        expect(inspectVariableCommandBlock('<说明>校准</说明><命令>set 角色.年龄 = 21'))
            .toEqual({ kind: 'complete', content: 'set 角色.年龄 = 21', recoveredUnclosed: true });
    });
    it('结尾半截闭合标签同样容错，内容截止残片之前', () => {
        expect(inspectVariableCommandBlock('<命令>set 角色.年龄 = 21</命令'))
            .toEqual({ kind: 'complete', content: 'set 角色.年龄 = 21', recoveredUnclosed: true });
    });
    it('未闭合块内混入协议标签仍严格判定', () => {
        expect(inspectVariableCommandBlock('<命令>set 角色.年龄 = 21<正文>混入').kind).toBe('nestedProtocol');
    });
    it('开局未闭合回复的完整命令可通过逐项核对', () => {
        expect(inspectOpeningVariableReply('<说明>校准</说明><命令>set 角色.年龄 = 21',
            [{ action: 'set', key: '角色.年龄', value: 21 }])).toEqual({ slots: [{ command: { action: 'set', key: '角色.年龄', value: 21 } }] });
    });
});

describe('开局变量的失败原因', () => {
    it.each([
        ['', /空响应/],
        ['<说明>缺失命令区</说明>', /没有可单独识别的 <命令>/],
        ['</命令>', /没有对应开头/],
        ['<命令>第一段</命令><命令>第二段</命令>', /多个 <命令>/],
        ['<命令>```json\n[]</命令>', /围栏没有正确闭合/],
        [tagged('[{"action":"set",'), /JSON 语法/],
        [tagged('[{"action":"set","action":"add","key":"角色.年龄","value":1}]'), /重复字段/],
        [tagged('{"unexpected":[]}'), /不是命令数组/],
        [tagged('[42]'), /第 1 项不是命令对象/]
    ])('细分格式失败：%s', (response, message) => {
        expect(inspectOpeningVariableReply(response, [])).toEqual({ reason: expect.stringMatching(message) });
    });

    it('前置思考区内嵌套/举例 thinking 标签按平衡计数剥离，不误拒正式命令', () => {
        const expected = [{ action: 'set', key: '角色.年龄', value: 21 }] as const;
        const tail = '<说明>校准</说明><命令>set 角色.年龄 = 21</命令>';
        for (const raw of [
            `<thinking>外<thinking>内</thinking>续</thinking>${tail}`,
            `<thinking>格式如 <thinking>示例</thinking> 这样</thinking>${tail}`,
            `<thinking>外<think>内</think>续</thinking>${tail}`,
            `${tail}<thinking>复核<thinking>内</thinking></thinking>`
        ]) expect(inspectOpeningVariableReply(raw, [...expected])).toEqual({ slots: [{ command: expected[0] }] });
    });

    it('思考区内层未闭合吞掉命令区时仍拒绝，不把思考示例当正式命令', () => {
        const tail = '<说明>校准</说明><命令>set 角色.年龄 = 21</命令>';
        expect(inspectOpeningVariableReply(`<thinking>外<thinking>内未闭合</thinking>${tail}`, []))
            .toEqual({ reason: expect.stringContaining('思考标签嵌套') });
        expect(inspectOpeningVariableReply(`<thinking>想${tail}</thinking>`, []))
            .toEqual({ reason: expect.stringContaining('没有可单独识别') });
    });

    it('语法不完整时指出失败行，而非静默使用已解析的合法子集', () => {
        const reply = tagged('set 角色.年龄 = 20\n坏行');
        expect(inspectOpeningVariableReply(reply, [{ action: 'set', key: '角色.年龄', value: 20 }]))
            .toEqual({ reason: expect.stringContaining('第 2 行不是完整命令') });
    });

    it('区分未闭合、输出上限与接口审核，不把合法空命令误判为失败', () => {
        expect(inspectOpeningVariableReply('<命令>部分结果', [], { sawDone: false })).toEqual({ reason: expect.stringContaining('没有收到结束标记') });
        expect(inspectOpeningVariableReply(tagged('[]'), [], { sawDone: true, finishReason: 'length' })).toEqual({ reason: expect.stringContaining('长度上限') });
        expect(inspectOpeningVariableReply(tagged('[]'), [], { sawDone: true, finishReason: 'safety' })).toEqual({ reason: expect.stringContaining('安全规则') });
        expect(inspectOpeningVariableReply(tagged('[]'), [])).toEqual({ slots: [] });
        expect(inspectOpeningVariableReply('[]', [])).toEqual({ slots: [] });
        expect(inspectOpeningVariableReply('<!-- GLM 示例 <命令>不可执行</命令> -->\n[]', [])).toEqual({ slots: [] });
    });

    it('真实开局只落地 GLM 注释后的正式命令，未把思考示例视作另一条命令', async () => {
        const rig = createOpeningRig();
        vi.mocked(aiClient.请求模型文本).mockResolvedValue('<说明>校准开局</说明>\n<!-- GLM 示例<命令>add 角色.金钱.银子 = 81</命令> -->\n<命令>add 角色.金钱.银子 = 7</命令>');
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.deps.performAutoSave.mock.calls.length + rig.requests.length).toBeGreaterThan(0));
        const failure = rig.requests[0];
        if (failure) rig.answer(0, 'skip');
        await opening;
        expect(failure).toBeUndefined();
        const saved = rig.deps.performAutoSave.mock.calls[0]?.[0];
        expect(saved.role.金钱.银子).toBe(17);
        expect(saved.history.find((entry: any) => entry.structuredResponse)?.structuredResponse.tavern_commands).toEqual([
            { action: 'add', key: '角色.金钱.银子', value: 7 }
        ]);
    });

    it('开局命令块未闭合时容错补闭合落地，不再整批拒绝', async () => {
        const rig = createOpeningRig();
        setVariableValidationLoggingEnabled(true);
        vi.mocked(aiClient.请求模型文本).mockResolvedValue('<说明>校准开局</说明><命令>add 角色.金钱.银子 = 7');
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.deps.performAutoSave.mock.calls.length + rig.requests.length).toBeGreaterThan(0));
        expect(rig.requests).toHaveLength(0);
        await opening;
        const saved = rig.deps.performAutoSave.mock.calls[0]?.[0];
        expect(saved.role.金钱.银子).toBe(17);
    });

    it('未闭合容错不放宽命令校验：残行仍转交开局决策且日志不写残片', async () => {
        const rig = createOpeningRig();
        setVariableValidationLoggingEnabled(true);
        vi.mocked(aiClient.请求模型文本).mockResolvedValue('<说明>说明占位-不记录</说明><命令>set 角色.年龄 = "残片-不记录"');
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0].kind).toBe('variable-repair');
        expect(diagnosticEntries().every(entry => !entry.detail.includes('残片-不记录'))).toBe(true);
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(0, 'skip');
        await opening;
    });

    it('定向补写失败弹窗显示初始错误条目及具体原因，日志只保留首轮命令块', async () => {
        const rig = createOpeningRig();
        setVariableValidationLoggingEnabled(true);
        const rawCommands = '\n[{"action":"set","key":"世界.势力列表[0].主角声望","value":999}]\n';
        vi.mocked(aiClient.请求模型文本).mockResolvedValueOnce(tagged(rawCommands)).mockRejectedValueOnce(new Error('不记录接口故障原文'));
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ kind: 'variable-repair', errorText: expect.stringMatching(/第 1 条命令.*主角声望/s) });
        expect(rig.requests[0].errorText).not.toContain('不记录接口故障原文');
        expect(diagnosticEntries()).toHaveLength(1);
        expect(diagnosticEntries()[0].detail).toContain('第 1 条命令');
        expect(diagnosticEntries()[0].detail).toContain(`AI 原始 <命令> 内容：\n${rawCommands}`);
        expect(diagnosticEntries()[0].detail).not.toContain('不记录思考内容');
        expect(diagnosticEntries()[0].detail).not.toContain('不记录说明内容');
        rig.answer(0, 'skip');
        await opening;
    });

    it('普通回合命令块未闭合时容错补闭合解析，不再重试整批', async () => {
        const rig = createOpeningRig();
        setVariableValidationLoggingEnabled(true);
        vi.mocked(aiClient.请求模型文本).mockResolvedValueOnce('<命令>set 角色.年龄 = 21');
        const result = await 执行变量模型校准工作流({ playerInput: '等待', parsedResponse: { logs: [], tavern_commands: [] },
            baseState: rig.context, promptPool: [], worldEvolutionEnabled: false }, { apiConfig: rig.deps.apiConfig, gameConfig: rig.deps.gameConfig });
        expect(result?.commands).toEqual([{ action: 'set', key: '角色.年龄', value: 21 }]);
        expect(vi.mocked(aiClient.请求模型文本)).toHaveBeenCalledTimes(1);
        expect(diagnosticEntries()).toHaveLength(0);
    });

    it('流式断流且降级失败时保留标签和断流原因，不记录半截响应', async () => {
        const rig = createOpeningRig();
        setVariableValidationLoggingEnabled(true);
        vi.mocked(aiClient.请求模型文本).mockImplementationOnce(async (_api, _messages, options) => {
            options?.streamOptions?.onStreamEnd?.({ sawDone: false, accumulatedLength: 24 });
            return '<命令>set 角色.年龄 = 995';
        }).mockRejectedValueOnce(new Error('非流式接口故障'));
        const request = 执行变量模型校准工作流({ playerInput: '等待', parsedResponse: { logs: [], tavern_commands: [] },
            baseState: rig.context, promptPool: [], worldEvolutionEnabled: false, onStreamDelta: vi.fn() },
        { apiConfig: rig.deps.apiConfig, gameConfig: rig.deps.gameConfig });
        await expect(request).rejects.toThrow(/标签未正常闭合.*没有收到结束标记.*非流式重新生成也失败/);
        expect(diagnosticEntries()).toEqual([expect.objectContaining({ detail: expect.stringMatching(/标签未正常闭合.*没有收到结束标记/) })]);
        expect(diagnosticEntries()[0].detail).not.toMatch(/995|AI 原始/);
    });

    it('命令类型校验分别描述目标类型和非法值，不更改接受策略', () => {
        const state = { 角色: { 年龄: 20, 姓名: '周远' } };
        expect(validateVariableCommandBasics({ action: 'set', key: '角色.年龄', value: '20' }, state, true)?.reason).toContain('需要数字，但 AI 返回了文本');
        expect(validateVariableCommandBasics({ action: 'add', key: '角色.年龄', value: '1' }, state, true)?.reason).toContain('增减值必须是有限数字');
        expect(validateVariableCommandBasics({ action: 'set', key: '角色.年龄', value: Infinity }, state, true)?.reason).toContain('非有限数字');
        expect(validateVariableCommandBasics({ action: 'set', key: '角色.年龄', value: 21 }, state, true)).toBeNull();
    });
});
