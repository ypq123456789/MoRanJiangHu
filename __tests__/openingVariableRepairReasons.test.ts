import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseOpeningVariableRepairReply, parseOpeningVariableRepairBatch, type OpeningVariableRepairPlan, type OpeningVariableRepairTarget } from '../hooks/useGame/openingVariableRepair';
import { 创建开局变量补写执行器, 开局变量补写失败, 开局变量补写复验失败 } from '../hooks/useGame/openingVariableRepairWorkflow';
import * as textAI from '../services/ai/text';
import { 文本接口支持限制补写输出 } from '../services/ai/chatCompletionClient';
import { calculateVariableReviewCapacity } from '../utils/variableReviewBudget';
import { 记录变量校验失败 } from '../hooks/useGame/variableValidationDiagnostics';

vi.mock('../services/ai/text', async original => ({ ...await original<typeof import('../services/ai/text')>(), generateOpeningVariableCommandRepair: vi.fn() }));
vi.mock('../services/ai/chatCompletionClient', async original => ({ ...await original<typeof import('../services/ai/chatCompletionClient')>(), 文本接口支持限制补写输出: vi.fn(() => true) }));
vi.mock('../utils/variableReviewBudget', async original => ({ ...await original<typeof import('../utils/variableReviewBudget')>(), calculateVariableReviewCapacity: vi.fn(() => ({ withinBudget: true })) }));
vi.mock('../hooks/useGame/variableValidationDiagnostics', () => ({ 记录变量校验失败: vi.fn() }));

const plan = (kind: OpeningVariableRepairPlan['kind'] = 'reputation'): OpeningVariableRepairPlan => ({
    index: 2, original: { action: 'set', key: '世界.势力列表[0].主角声望', value: 999 }, key: 'gameState.世界.势力列表[0].主角声望', kind,
    reason: '主角声望必须是 -100 至 100 的整数', currentValue: 0
});
const target = (index = 2): OpeningVariableRepairTarget => ({ index,
    command: { action: 'set', key: '角色.当前精力', value: 10 },
    issues: [{ source: 'basic', code: 'typeError', reason: '当前精力不是合法数值' }],
    paths: ['gameState.角色.当前精力', 'gameState.角色.最大精力'] });
const objectTarget = (): OpeningVariableRepairTarget => ({ ...target(), command: { action: 'set', key: '社交[0]', value: { ID: 'NPC-fixture', 姓名: '韩泊川', 好感度: 0 } }, paths: ['gameState.社交[0]'] });
const reply = (slots: unknown[]) => JSON.stringify({ repairs: slots });
const command = (key = 'gameState.角色.当前精力', action = 'set', value: unknown = 8) => ({ action, key, value });
const slot = (commands: unknown[] = [command()]) => ({ index: 3, commands });
const reason = (action: () => unknown) => { try { action(); } catch (error) { expect(error).toBeInstanceOf(Error); return (error as Error).message; } throw new Error('预期补写校验失败'); };
const marker = 'RAW-REPAIR-SNAPSHOT-MUST-NOT-LEAK';

beforeEach(() => {
    vi.mocked(textAI.generateOpeningVariableCommandRepair).mockReset();
    vi.mocked(记录变量校验失败).mockClear();
    vi.mocked(文本接口支持限制补写输出).mockReset().mockReturnValue(true);
    vi.mocked(calculateVariableReviewCapacity).mockReset().mockReturnValue({ withinBudget: true } as any);
});

describe('开局定向补写协议的准确失败原因', () => {
    it.each([
        ['空回复', '', /为空/], ['非 JSON', `说明 ${marker}`, /合法.*JSON|JSON.*格式/],
        ['重复 JSON 字段', '{"index":3,"index":3,"key":"x","value":0}', /重复字段/],
        ['根类型', '[]', /JSON 对象/], ['缺少 index', JSON.stringify({ key: plan().key, value: 0 }), /缺少.*index/],
        ['缺少 key', JSON.stringify({ index: 3, value: 0 }), /缺少.*key/], ['缺少 value', JSON.stringify({ index: 3, key: plan().key }), /缺少.*value/],
        ['协议外字段', JSON.stringify({ index: 3, key: plan().key, value: 0, extra: marker }), /协议外字段|仅允许.*index.*key.*value/],
        ['序号类型', JSON.stringify({ index: '3', key: plan().key, value: 0 }), /index.*整数|序号.*整数/],
        ['错误序号', JSON.stringify({ index: 4, key: plan().key, value: 0 }), /序号.*3|第 3 条.*序号/],
        ['key 类型', JSON.stringify({ index: 3, key: 1, value: 0 }), /key.*字符串|路径.*字符串/],
        ['偏离路径', JSON.stringify({ index: 3, key: 'gameState.角色.当前精力', value: 0 }), /指定.*路径|限定.*路径/],
        ['声望类型', JSON.stringify({ index: 3, key: plan().key, value: '0' }), /声望.*有限数值/],
        ['声望非整数', JSON.stringify({ index: 3, key: plan().key, value: 0.5 }), /声望.*整数/],
        ['声望越界', JSON.stringify({ index: 3, key: plan().key, value: 101 }), /声望.*-100.*100/]
    ])('%s 不再只返回笼统错误', (_label, raw, expected) => {
        const text = reason(() => parseOpeningVariableRepairReply(raw as string, plan()));
        expect(text).toMatch(expected as RegExp); expect(text).not.toContain(marker);
    });
    it('数值路径只能修路径，不得改变原 value', () => {
        expect(reason(() => parseOpeningVariableRepairReply(JSON.stringify({ index: 3, key: plan().key, value: 8 }), plan('numericPath')))).toMatch(/只.*修.*路径|不得改变.*value/);
    });
    it.each([['非数组', '银子', /奖励.*数组/], ['空数组', [], /奖励.*不能为空/], ['非字符串', [1], /奖励.*第 1 项.*字符串/], ['空白项', [' '], /奖励.*第 1 项.*空/], ['占位项', ['奖励待定'], /奖励.*第 1 项.*占位/]])('任务奖励%s具体提示', (_label, value, expected) => {
        expect(reason(() => parseOpeningVariableRepairReply(JSON.stringify({ index: 3, key: plan().key, value }), plan('taskReward')))).toMatch(expected as RegExp);
    });
    it.each([
        ['非 JSON', `${marker}{`, /合法.*JSON|JSON.*格式/], ['非对象', '[]', /JSON 对象/],
        ['缺少 repairs', '{}', /缺少.*repairs/], ['repairs 类型', '{"repairs":{}}', /repairs.*数组/],
        ['顶层多余字段', JSON.stringify({ repairs: [slot()], extra: marker }), /顶层.*字段|仅允许.*repairs/],
        ['条目数', reply([]), /条目数|数量.*1/], ['条目不是对象', reply([null]), /第 1 个.*对象/],
        ['序号缺失', reply([{ commands: [] }]), /index|序号.*缺失/], ['非整数序号', reply([{ index: 3.5, commands: [] }]), /index.*整数|序号.*整数/],
        ['越界序号', reply([{ index: 4, commands: [] }]), /序号.*4.*不属于|超出.*序号/],
        ['缺少写入协议', reply([{ index: 3 }]), /缺少.*commands.*fields/],
        ['协议互斥', reply([{ index: 3, commands: [], fields: {} }]), /commands.*fields.*同时/],
        ['条目多余字段', reply([{ index: 3, commands: [], extra: marker }]), /协议外字段/],
        ['commands 类型', reply([{ index: 3, commands: {} }]), /commands.*数组/],
        ['过多 commands', reply([slot(Array.from({ length: 13 }, () => command()))]), /最多.*12|超过.*12/],
        ['命令不是对象', reply([slot([null])]), /第 1 个.*命令.*对象/],
        ['命令缺少 value', reply([slot([{ action: 'set', key: 'gameState.角色.当前精力' }])]), /缺少.*value/],
        ['命令多余字段', reply([slot([{ ...command(), extra: marker }])]), /命令.*协议外字段/],
        ['非法动作', reply([slot([command(undefined, 'magic')])]), /动作.*未被识别|动作.*不合法/],
        ['非法路径格式', reply([slot([command('gameState.角色[last].当前精力')])]), /路径.*格式.*不合法/],
        ['路径不在范围', reply([slot([command('gameState.角色.最大血量')])]), /路径.*不在.*允许范围/],
        ['动作变化', reply([slot([command(undefined, 'add')])]), /动作.*修正规则|不允许.*动作/],
        ['同路径重叠', reply([slot([command(), command()])]), /路径.*重叠/]
    ])('整组%s明确说明而不粘贴 JSON', (_label, raw, expected) => {
        const text = reason(() => parseOpeningVariableRepairBatch(raw as string, [target()], []));
        expect(text).toMatch(expected as RegExp); expect(text).not.toContain(marker);
    });
    it('序号重复指出原命令序号', () => {
        const second = { ...target(3) };
        expect(reason(() => parseOpeningVariableRepairBatch(reply([slot([]), slot([])]), [target(), second], []))).toMatch(/第 3 条.*重复|序号 3.*重复/);
    });
    it.each([
        ['字段非对象', null, /fields.*对象/], ['字段为空', {}, /fields.*不能为空/],
        ['新增字段', { 新字段: 1 }, /原对象.*未提供.*字段|不允许.*新增字段/],
        ['身份字段', { ID: 'different' }, /身份.*字段|ID.*修改/],
        ['危险字段', JSON.parse('{"__proto__":{}}'), /危险.*字段|__proto__/]
    ])('fields %s具体提示', (_label, fields, expected) => {
        expect(reason(() => parseOpeningVariableRepairBatch(reply([{ index: 3, fields }]), [objectTarget()], []))).toMatch(expected as RegExp);
    });
    it('非对象原命令不能使用 fields', () => {
        expect(reason(() => parseOpeningVariableRepairBatch(reply([{ index: 3, fields: { 当前精力: 8 } }]), [target()], []))).toMatch(/原失败命令.*不是对象/);
    });
    it('受保护写入和重复实体指出保护原因', () => {
        expect(reason(() => parseOpeningVariableRepairBatch(reply([slot()]), [target()], [command() as any]))).toMatch(/第 3 条.*保护|受保护.*冲突/);
        const push = { ...objectTarget(), command: { action: 'push' as const, key: '社交', value: { ID: 'NPC-one', 姓名: '韩泊川' } }, paths: ['gameState.社交'] };
        expect(reason(() => parseOpeningVariableRepairBatch(reply([slot([{ ...push.command, key: 'gameState.社交' }])]), [push], [push.command]))).toMatch(/重复.*追加|同一实体|受保护/);
    });
    it('成功与明确撤去仍保留原协议语义', () => {
        expect(parseOpeningVariableRepairReply(JSON.stringify({ index: 3, key: plan().key, value: 22 }), plan()).value).toBe(22);
        expect(parseOpeningVariableRepairBatch(reply([slot([])]), [target()], []).get(2)).toEqual([]);
        expect(parseOpeningVariableRepairBatch(reply([{ index: 3, fields: { 好感度: 8 } }]), [objectTarget()], []).get(2)?.[0].value).toEqual({ ID: 'NPC-fixture', 姓名: '韩泊川', 好感度: 8 });
        expect(记录变量校验失败).not.toHaveBeenCalled();
    });
});

const manyTargets = (count: number): OpeningVariableRepairTarget[] => Array.from({ length: count }, (_, index) => ({ index,
    command: { action: 'set', key: `角色.值${index}`, value: 8 }, issues: [{ source: 'execution', code: 'safety', reason: `值${index}未通过落地校验` }], paths: [`gameState.角色.值${index}`] }));
const responseFor = (targets: OpeningVariableRepairTarget[]) => reply(targets.map(item => ({ index: item.index + 1, commands: [{ ...item.command, key: item.paths[0] }] })));
const makeRunner = (targets = [target()]) => {
    const control = { assertCurrent: vi.fn(), onPrepared: vi.fn(), onProgress: vi.fn() };
    const merge = vi.fn(() => ({ commands: [], reports: [], rawText: 'initial-fixture', model: 'fixture-model' }));
    const input = { targets, accepted: [], response: { logs: [{ sender: '旁白', text: '渡口晨景' }], tavern_commands: [] },
        baseState: { 角色: { 当前精力: 10, 最大精力: 20 }, 社交: [{ 姓名: '韩泊川', 好感度: 0 }] },
        initialMessages: [{ role: 'user', content: '本轮开局背景为渡口晨景。' }],
        firstText: `<说明>初始化</说明><命令>${marker}</命令>`, api: { baseUrl: 'https://fixture.invalid/v1', model: 'fixture-model', apiKey: 'mock-only', 供应商: 'openai' } as any,
        timeoutMs: 10000, languageDirective: '', control, merge };
    return { input, control, merge, run: 创建开局变量补写执行器(input) };
};
const resolved = (rawText: string, end = { sawDone: true, finishReason: 'stop' }) => ({ rawText, end });

describe('开局补写执行器弹窗原因与对应响应日志', () => {
    it('协议错误保留确切原因、原命令序号理由，并只记录本次响应一次', async () => {
        const rig = makeRunner(); const raw = reply([{ index: 3, commands: [command('gameState.角色.最大血量')] }]);
        vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValue(resolved(raw) as any);
        await expect(rig.run()).rejects.toThrow(/第 3 条.*路径.*不在.*允许范围/s);
        const description = vi.mocked(记录变量校验失败).mock.calls[0]?.[1];
        expect(description).toContain('当前精力不是合法数值'); expect(description).not.toContain(raw); expect(description).not.toContain(marker);
        expect(记录变量校验失败).toHaveBeenCalledExactlyOnceWith('开局变量补写', expect.any(String), raw);
        expect(rig.merge).not.toHaveBeenCalled();
    });
    it('截断分类和原失败项明确显示，不引用供应商自由文本', async () => {
        const rig = makeRunner(); const raw = responseFor([target()]);
        vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValue(resolved(raw, { sawDone: false, finishReason: 'length' }) as any);
        await expect(rig.run()).rejects.toThrow(/长度上限|截断/);
        expect(记录变量校验失败).toHaveBeenCalledExactlyOnceWith('开局变量补写', expect.stringContaining('第 3 条'), raw);
    });
    it('transport 仅安全状态和原失败项，不能泄露上游原文且不重复记录初始诊断', async () => {
        const rig = makeRunner(); vi.mocked(textAI.generateOpeningVariableCommandRepair).mockRejectedValue(Object.assign(new Error(marker), { status: 503, detail: marker }));
        await expect(rig.run()).rejects.toThrow(/503/);
        await expect(rig.run()).rejects.toThrow(/第 3 条.*当前精力不是合法数值/s);
        try { await rig.run(); } catch (error) { expect((error as Error).message).not.toContain(marker); }
        expect(记录变量校验失败).not.toHaveBeenCalled();
    });
    it.each(['unsupported', 'budget'] as const)('%s 失败弹窗包含原失败项，未请求/未额外记录', async kind => {
        if (kind === 'unsupported') vi.mocked(文本接口支持限制补写输出).mockReturnValue(false);
        else vi.mocked(calculateVariableReviewCapacity).mockReturnValue({ withinBudget: false } as any);
        const rig = makeRunner();
        await expect(rig.run()).rejects.toThrow(/第 3 条.*当前精力不是合法数值/s);
        expect(textAI.generateOpeningVariableCommandRepair).not.toHaveBeenCalled(); expect(记录变量校验失败).not.toHaveBeenCalled();
    });
    it('整批复验按失败原命令给出所有理由，同一补写响应仅记录一次', async () => {
        const items = manyTargets(2), raw = responseFor(items), rig = makeRunner(items);
        vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValue(resolved(raw) as any);
        rig.merge.mockImplementation(() => { throw new 开局变量补写复验失败(new Map([
            [0, [{ source: 'execution', code: 'safety', reason: '数值结算会重复' }]],
            [1, [{ source: 'guard', code: 'safety', reason: '禁止覆盖已有角色身份' }, { source: 'execution', code: 'safety', reason: '引用的任务不存在' }]]
        ])); });
        await expect(rig.run()).rejects.toThrow(/第 1 条.*数值结算会重复[\s\S]*第 2 条.*禁止覆盖已有角色身份[\s\S]*引用的任务不存在/);
        expect(记录变量校验失败).toHaveBeenCalledExactlyOnceWith('开局变量补写复验', expect.stringContaining('数值结算会重复'), raw);
        expect(vi.mocked(记录变量校验失败).mock.calls[0][1]).not.toContain(marker);
    });
    it('复验跨两组失败时每组关联自身响应，不记录没有失败的补写组', async () => {
        const items = manyTargets(9), first = responseFor(items.slice(0, 8)), last = responseFor(items.slice(8)), rig = makeRunner(items);
        vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValueOnce(resolved(first) as any).mockResolvedValueOnce(resolved(last) as any);
        rig.merge.mockImplementation(() => { throw new 开局变量补写复验失败(new Map([
            [8, [{ source: 'execution', code: 'safety', reason: '第九项引用丢失' }]]
        ])); });
        await expect(rig.run()).rejects.toThrow(/第 9 条.*第九项引用丢失/);
        expect(记录变量校验失败).toHaveBeenCalledExactlyOnceWith('开局变量补写复验', expect.stringContaining('第九项引用丢失'), last);
        expect(vi.mocked(记录变量校验失败).mock.calls.flat()).not.toContain(first);
    });
    it('无归因的受控复验失败保留安全原因，未知 Error 不回显原文', async () => {
        const rig = makeRunner(); vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValue(resolved(responseFor([target()])) as any);
        rig.merge.mockImplementationOnce(() => { throw new 开局变量补写失败('安全校验诊断未能定位到命令序号'); });
        await expect(rig.run()).rejects.toThrow(/安全校验诊断未能定位/);
        expect(记录变量校验失败).toHaveBeenCalledTimes(1); vi.mocked(记录变量校验失败).mockClear();
        rig.merge.mockImplementationOnce(() => { throw new Error(marker); });
        const failure = await rig.run().then(() => null, (error: unknown) => error as Error);
        expect(failure).toBeInstanceOf(Error);
        expect(failure!.message).toMatch(/无法定位|未提供可定位/);
        expect(failure!.message).not.toContain(marker);
        expect(记录变量校验失败).toHaveBeenCalledTimes(1);
    });
    it('首组通过、末组协议失败后重试仅请求末组，缓存语义和日志次数不变', async () => {
        const items = manyTargets(9), first = responseFor(items.slice(0, 8)), bad = reply([{ commands: [] }]), last = responseFor(items.slice(8)), rig = makeRunner(items);
        vi.mocked(textAI.generateOpeningVariableCommandRepair).mockResolvedValueOnce(resolved(first) as any).mockResolvedValueOnce(resolved(bad) as any).mockResolvedValueOnce(resolved(last) as any);
        await expect(rig.run()).rejects.toThrow(/index|序号/);
        await expect(rig.run()).resolves.toMatchObject({ model: 'fixture-model' });
        expect(textAI.generateOpeningVariableCommandRepair).toHaveBeenCalledTimes(3);
        expect(vi.mocked(textAI.generateOpeningVariableCommandRepair).mock.calls[2][0].feedback).toContain('只补写第 9 条');
        expect(记录变量校验失败).toHaveBeenCalledTimes(1); expect(rig.merge).toHaveBeenCalledTimes(1);
    });
});
