import { afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import * as client from '../services/ai/chatCompletionClient';
import { generateStoryResponse} from '../services/ai/storyTasks';
import { naturalProseDefaults} from '../utils/naturalProse';
import { createOpeningRig, openingBody, openingResponse, variableReply} from './helpers/openingWorkflowFixture';

vi.mock('../services/ai/chatCompletionClient', async original => ({
...await original<typeof import('../services/ai/chatCompletionClient')>(), 请求模型文本: vi.fn()
}));

beforeEach(() => vi.mocked(client.请求模型文本).mockReset());
afterEach(() => vi.restoreAllMocks());

const 主剧情标记 = '主剧情专属背景标记：青石桥下旧船坞只写在主剧情请求里。';
const 主剧情消息 = [
{ role: 'system', content: 主剧情标记},
{ role: 'user', content: '省次数附加输出协议：变量结果放进 <变量校准> 分节。'}
];
const 坏批次 = [{ action: 'set', key: '世界.势力列表[0].主角声望', value: 999}];
const 完整回答 = `${openingBody}完整回答正文标记。\n<省次数附加><变量校准>${variableReply(坏批次)}</变量校准><规划分析>变量分节之外的规划标记</规划分析></省次数附加>`;
const 补写回复 = JSON.stringify({ repairs: [{ index: 1, key: 'gameState.世界.势力列表[0].主角声望', value: 11}]});
const 读取补写引用 = (messages: any[]) => {
const prompt = messages.at(-1).content as string;
return JSON.parse(prompt.split('\n').find(line => line.startsWith('{"首轮请求消息":'))!);
};
const 记录传输 = (steps: Array<string | Error>) => {
const calls: { kind: 'full' | 'repair'; messages: any[]}[] = [];
vi.mocked(client.请求模型文本).mockImplementation(async (_api, messages, options: any) => {
calls.push({ kind: options.disableAutoRetry? 'repair': 'full', messages: structuredClone(messages)});
const step = steps.shift();
if (step === undefined) throw new Error('出现未安排的 AI 请求');
if (step instanceof Error) throw step;
options.streamOptions?.onStreamEnd?.({ sawDone: true, finishReason: 'stop'});
return step;
});
return calls;
};
const 省次数开局 = () => {
const rig = createOpeningRig({ path: 'legacy', prefetched: variableReply(坏批次)});
rig.story.mockResolvedValue({ response: openingResponse(), rawText: 完整回答, requestMessages: 主剧情消息} as any);
return rig;
};

describe('省次数开局变量补写的首轮配对', () => {
it('主剧情服务层捕获的是实际发送消息（含文风与字数注入），未要求捕获时不保留', async () => {
const api = { baseUrl: 'https://story.test/v1', apiKey: 'fixture-only', model: 'test-model', 供应商: 'openai'} as any;
vi.mocked(client.请求模型文本).mockResolvedValue('<正文>抵达渡口。</正文><短期记忆>抵达。</短期记忆><命令>[]</命令>');
const result = await generateStoryResponse('', '', '', api, undefined, undefined, undefined, {
orderedMessages: 主剧情消息 as any,
naturalProse: {...naturalProseDefaults, enabled: true},
lengthRequirementPrompt: '字数要求标记：正文约八百字。',
stripSingleCallSections: true,
validateDialogueFormat: false,
captureRequestMessages: true
} as any);
const sent = vi.mocked(client.请求模型文本).mock.calls[0][1];
expect(result.requestMessages).toEqual(sent);
expect(Object.isFrozen(result.requestMessages)).toBe(true);
const text = JSON.stringify(result.requestMessages);
expect(text).toContain(主剧情标记);
expect(text).toContain('字数要求标记');
expect(text).toContain('自然文风');

const uncaptured = await generateStoryResponse('', '', '', api, undefined, undefined, undefined, {
orderedMessages: 主剧情消息 as any, validateDialogueFormat: false
});
expect(uncaptured.requestMessages).toBeUndefined();
});

it('预取补写引用主剧情实际请求与完整回答，而不是未发送的独立变量请求与变量分节', async () => {
const rig = 省次数开局();
const calls = 记录传输([补写回复]);
await rig.start();
expect(rig.story.mock.calls[0][7]).toMatchObject({ captureRequestMessages: true});
expect(calls.map(call => call.kind)).toEqual(['repair']);
expect(calls[0].messages.map(message => message.role)).toEqual(['system', 'user']);
const reference = 读取补写引用(calls[0].messages);
expect(reference.首轮请求消息).toEqual(主剧情消息);
expect(reference.首轮AI完整回答).toBe(完整回答);
expect(reference.首轮AI完整回答).toContain('完整回答正文标记');
expect(reference.首轮AI完整回答).toContain('变量分节之外的规划标记');
});

it('全量重 Roll 后补写仍配对冻结的独立变量请求与该批完整回答，不复用主剧情配对', async () => {
const rig = 省次数开局();
const calls = 记录传输([new Error('预取补写失败'), variableReply(坏批次), 补写回复]);
const opening = rig.start();
await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
rig.answer(0, 'reroll');
await opening;
expect(calls.map(call => call.kind)).toEqual(['repair', 'full', 'repair']);
const reference = 读取补写引用(calls[2].messages);
expect(reference.首轮请求消息).toEqual(calls[1].messages);
expect(reference.首轮AI完整回答).toBe(variableReply(坏批次));
expect(JSON.stringify(reference)).not.toContain(主剧情标记);
expect(JSON.stringify(reference)).not.toContain('完整回答正文标记');
});
});
