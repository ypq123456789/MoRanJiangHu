import { afterEach, describe, expect, it, vi } from 'vitest';
import { 创建开局变量补写执行器 } from '../hooks/useGame/openingVariableRepairWorkflow';
import { createOpeningVariableRepairTarget } from '../hooks/useGame/openingVariableRepair';
import { generateVariableCalibrationUpdate } from '../services/ai/text';
import type { 当前可用接口结构 } from '../utils/apiConfig';

const baseState = { 角色: { 当前精力: 8 }, 世界: { 势力列表: [{ ID: 'test-group', 主角声望: 2 }] } };
const response = { logs: [{ sender: '旁白', text: '渡口商行对主角的帮助表示感激。' }], t_var_plan: '渡口商行的声望略微上调。', tavern_commands: [] } as any;
const badCommand = { action: 'set' as const, key: '世界.势力列表[0].主角声望', value: 999 };
const initial = `<说明>开局变量逐条审查。\n这里保留首轮原始说明。</说明>\n<命令>\n${JSON.stringify([badCommand])}\n</命令>`;
const originalBackgroundMarker = '开局独有背景：青石桥下有一处随水位变化的旧船坞。';
const readFullReference = (prompt: string) => JSON.parse(prompt.split('\n').find(line => line.startsWith('{"首轮请求消息":'))!);
const repaired = '{"repairs":[{"index":1,"key":"gameState.世界.势力列表[0].主角声望","value":10}]}';
const apiFor = (kind: string) => ({
    供应商: kind === 'anthropic' ? 'anthropic' : 'openai',
    baseUrl: kind === 'anthropic' ? 'https://api.anthropic.com' : 'https://repair.test/v1',
    apiKey: 'fixture-only', model: kind === 'anthropic' ? 'claude-sonnet-4-6' : kind === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4.1-mini',
    maxTokens: 8192
}) as 当前可用接口结构;
const responseFor = (kind: string, text: string, finishReason = 'stop') => Response.json(kind === 'anthropic'
    ? { content: text ? [{ type: 'text', text }] : [{ type: 'thinking', thinking: '不应曝光的思考' }], stop_reason: finishReason }
    : { choices: [{ message: { content: text || null, ...(text ? {} : { reasoning_content: '不应曝光的思考' }) }, finish_reason: finishReason }] });
const messageText = (value: string | { text?: string }[]) => typeof value === 'string' ? value : value.map(item => item.text).join('\n');
const wire = (calls: ReadonlyArray<Parameters<typeof fetch>>) => calls.map(([, options]) => JSON.parse(options?.body as string));
const start = async (api: 当前可用接口结构, prefetchedRawText?: string, options: { contextWindowTokens?: number; extraBackground?: string; omitSnapshot?: boolean } = {}) => {
    const generated = await generateVariableCalibrationUpdate({
        stateJson: JSON.stringify(baseState), response, isOpeningRound: true, captureOpeningRequest: true
    } as any, api, undefined, [originalBackgroundMarker, options.extraBackground].filter(Boolean).join('\n'), undefined, true, undefined, prefetchedRawText);
    const target = createOpeningVariableRepairTarget({
        entry: { index: 0, command: badCommand }, issues: [{ source: 'basic', code: 'unregisteredPath', reason: '声望必须是 -100 至 100 的整数' }],
        baseState, storyCommands: [], accepted: []
    });
    const merge = vi.fn(repairs => ({ commands: repairs.get(0) } as any));
    return { merge, run: 创建开局变量补写执行器({
        targets: [target], accepted: [], response, baseState, firstText: generated.rawText, prefix: generated.openingRequest?.prefix,
        initialMessages: options.omitSnapshot ? [] : generated.openingRequest!.messages,
        api, timeoutMs: 3000, languageDirective: '请使用简体中文。', control: { assertCurrent: vi.fn(), onPrepared: vi.fn(), onProgress: vi.fn(),
            getModelCapacity: () => options.contextWindowTokens ? { contextWindowTokens: options.contextWindowTokens } : undefined }, merge
    }) };
};

afterEach(() => vi.restoreAllMocks());

describe('定向补写实际 HTTP 消息与输出', () => {
    it.each(['openai', 'anthropic', 'gemini'])('%s 的补写为真正用户回合，携带原结果、失败证据和 JSON 格式，不拼出连续 assistant', async kind => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(responseFor(kind, initial)).mockImplementationOnce(async (_url, options) => {
            const messages = JSON.parse(options?.body as string).messages;
            if (messages.some((message: any, i: number) => message.role === 'assistant' && messages[i - 1]?.role === 'assistant')) {
                return Response.json({ error: { message: 'Messages must alternate roles' } }, { status: 400 });
            }
            return responseFor(kind, repaired);
        });
        const task = await start(apiFor(kind));
        await expect(task.run()).resolves.toMatchObject({ commands: [{ value: 10 }] });
        const [first, repair] = wire(fetchMock.mock.calls);
        expect(repair.stream).toBe(false);
        expect(repair.max_tokens).toBe(4096);
        expect(repair.messages.at(-2).role).toBe('assistant');
        expect(messageText(repair.messages.at(-2).content)).toBe(initial);
        expect(first.messages[0]).toEqual(repair.messages[0]);
        const last = repair.messages.at(-1);
        expect(last.role).toBe('user');
        const prompt = messageText(last.content);
        expect(prompt).toMatch(/^【开局变量补写反馈】/);
        for (const text of ['只补写第 1 条', '主角声望', '999', '声望必须是 -100 至 100 的整数', '渡口商行对主角的帮助表示感激', '渡口商行的声望略微上调', '请使用简体中文', '{"repairs":[']) expect(prompt).toContain(text);
        expect(prompt).not.toMatch(/\$\{\w+\}/);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('角色顺序错误后手动重试改用独立消息，但保留整个首轮背景和回答', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(responseFor('openai', initial))
            .mockResolvedValueOnce(Response.json({ error: { message: 'An assistant message must follow a user message' } }, { status: 400 }))
            .mockResolvedValueOnce(responseFor('openai', repaired));
        const task = await start(apiFor('openai'));
        await expect(task.run()).rejects.toThrow(/HTTP 400.*重试将改用.*保留完整/);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        await expect(task.run()).resolves.toMatchObject({ commands: [{ value: 10 }] });
        const [first, , retry] = wire(fetchMock.mock.calls);
        expect(retry.messages.map((message: any) => message.role)).toEqual(['system', 'user']);
        const reference = readFullReference(retry.messages.at(-1).content);
        expect(reference.首轮请求消息).toEqual(first.messages);
        expect(reference.首轮AI完整回答).toBe(initial);
        expect(JSON.stringify(reference.首轮请求消息)).toContain(originalBackgroundMarker);
    });

    it('预取没有首轮传输前缀，也附完整预取结果和当批原始背景', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(responseFor('openai', repaired));
        const task = await start(apiFor('openai'), initial);
        expect(fetchMock).not.toHaveBeenCalled();
        await expect(task.run()).resolves.toMatchObject({ commands: [{ value: 10 }] });
        const messages = wire(fetchMock.mock.calls)[0].messages;
        expect(messages.map((message: any) => message.role)).toEqual(['system', 'user']);
        const prompt = messageText(messages.at(-1).content);
        for (const text of ['只补写第 1 条', '999', '渡口商行对主角的帮助表示感激', '渡口商行的声望略微上调', '{"repairs":[']) expect(prompt).toContain(text);
        const reference = readFullReference(prompt);
        expect(JSON.stringify(reference.首轮请求消息)).toContain(originalBackgroundMarker);
        expect(reference.首轮AI完整回答).toBe(initial);
    });

    it('未知渠道容量时不按猜测的 128k 裁剪背景，由实际接口判定', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
            const { messages } = JSON.parse(options?.body as string);
            const last = messages.at(-1).content as string;
            const marker = last.match(/原样输出校验标记 (\[CTXCHK:[a-z0-9]+\])/u)?.[1];
            return responseFor('openai', repaired + (marker ? `\n${marker}` : ''));
        });
        const longBackground = '古渡有舟，商行守夜。'.repeat(16000) + '尾部事实不得丢失。';
        const task = await start(apiFor('openai'), initial, { extraBackground: longBackground });
        await expect(task.run()).resolves.toMatchObject({ commands: [{ value: 10 }] });
        const reference = readFullReference(wire(fetchMock.mock.calls)[0].messages.at(-1).content);
        expect(reference.首轮请求消息.some((message: any) => message.content.includes(longBackground))).toBe(true);
        expect(reference.首轮AI完整回答).toBe(initial);
    });

    it('已知模型容量不足时不向 AI 提交删减了背景的请求', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('不应发送请求'));
        const task = await start(apiFor('openai'), initial, { contextWindowTokens: 8192, extraBackground: '原始背景很长。'.repeat(3500) });
        await expect(task.run()).rejects.toThrow(/完整首轮背景.*超过模型上下文预算.*未裁剪上下文，也未发送请求/);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(task.merge).not.toHaveBeenCalled();
    });

    it('首轮背景快照缺失时停在失败决策，不发送只有要求的补写', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('不应发送请求'));
        const task = await start(apiFor('openai'), initial, { omitSnapshot: true });
        await expect(task.run()).rejects.toThrow('未发送缺少上下文的补写请求');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['openai', 'anthropic'])('%s 的 HTTP 200 只有思考时提示，改用独立消息也保留完整上下文且不自动重发', async kind => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(responseFor(kind, initial))
            .mockResolvedValueOnce(responseFor(kind, '', kind === 'anthropic' ? 'max_tokens' : 'length'))
            .mockResolvedValueOnce(responseFor(kind, repaired));
        const task = await start(apiFor(kind));
        await expect(task.run()).rejects.toThrow(/未返回.*补写|没有.*补写.*文本/);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(task.merge).not.toHaveBeenCalled();
        await expect(task.run()).resolves.toMatchObject({ commands: [{ value: 10 }] });
        const messages = wire(fetchMock.mock.calls)[2].messages;
        expect(messages.filter((message: any) => message.role !== 'system').map((message: any) => message.role)).toEqual(['user']);
        const prompt = messageText(messages.at(-1).content);
        for (const text of ['只补写第 1 条', '渡口商行的声望略微上调', '{"repairs":[']) expect(prompt).toContain(text);
        const reference = readFullReference(prompt);
        expect(reference.首轮AI完整回答).toBe(initial);
        expect(JSON.stringify(reference.首轮请求消息)).toContain(originalBackgroundMarker);
        expect(JSON.stringify(messages)).not.toContain('不应曝光的思考');
    });
});

describe('天气字符串类型错误补写路径', () => {
    it('基态天气为对象而模型给字符串时展开叶子路径', () => {
        const target = createOpeningVariableRepairTarget({
            entry: { index: 1, command: { action: 'set', key: '环境.天气', value: '晴' } },
            issues: [{ source: 'basic', code: 'typeError', reason: 'set 的目标需要对象，但 AI 返回了文本。' }],
            baseState: { 环境: { 时间: '1:1:1:8:0', 天气: { 天气: '', 结束日期: '1:1:1:8:0' } } },
            storyCommands: [], accepted: []
        } as any);
        expect(target.paths).toContain('gameState.环境.天气.天气');
        expect(target.paths).toContain('gameState.环境.天气.结束日期');
    });
});
