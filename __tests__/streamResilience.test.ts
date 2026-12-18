import { describe, expect, it, vi, afterEach } from 'vitest';
import {
    创建流活动快照,
    记录流活动,
    构建静默状态文案,
    从残片抢救文本,
    判定主剧情可断点续写,
    拼接主剧情断点续写,
    主剧情草稿已完整
} from '../services/ai/streamResilience';
import { 请求模型文本 } from '../services/ai/chatCompletionClient';
import { generateStoryResponse } from '../services/ai/storyTasks';

const baseConfig: any = {
    apiKey: 'test-key',
    baseUrl: 'https://example.com/v1',
    model: 'test-model',
    maxTokens: 4096
};

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('静默状态文案', () => {
    it('未达阈值不提示', () => {
        const snap = 创建流活动快照(0);
        expect(构建静默状态文案(snap, 3000)).toBeNull();
    });

    it('区分思考中 / 只有心跳 / 完全静默', () => {
        let snap = 创建流活动快照(0);
        snap = 记录流活动(snap, 'thinking', 8000);
        expect(构建静默状态文案(snap, 9000)).toContain('思考中');

        snap = 创建流活动快照(0);
        snap = 记录流活动(snap, 'heartbeat', 8000);
        expect(构建静默状态文案(snap, 9000)).toContain('连接保持中');

        snap = 创建流活动快照(0);
        expect(构建静默状态文案(snap, 9000)).toContain('等待上游响应');

        snap = 记录流活动(创建流活动快照(0), 'text', 1000);
        expect(构建静默状态文案(snap, 9000)).toContain('静默 8 秒');
    });

    it('静默超 3 分钟追加强提示可取消/换渠道', () => {
        const snap = 创建流活动快照(0);
        const text = 构建静默状态文案(snap, 181000);
        expect(text).toContain('3 分钟无新内容');
        expect(text).toContain('停止');
        expect(text).toContain('换渠道');
        expect(构建静默状态文案(snap, 179000)).not.toContain('无新内容，可点');
    });
});

describe('残片抢救', () => {
    it('从半截 JSON 帧捞出已到达正文', () => {
        const raw = 'data: {"choices":[{"delta":{"content":"江湖夜雨，客栈灯火';
        expect(从残片抢救文本(raw)).toBe('江湖夜雨，客栈灯火');
    });

    it('解码转义且不抢救思考通道', () => {
        const raw = 'data: {"choices":[{"delta":{"reasoning_content":"先想一想","content":"第一行\\n第二行';
        expect(从残片抢救文本(raw)).toBe('第一行\n第二行');
    });

    it('完整帧按协议提取', () => {
        const raw = 'data: {"choices":[{"delta":{"content":"完整增量"}}]}\n\n';
        expect(从残片抢救文本(raw)).toBe('完整增量');
    });
});

describe('主剧情断点续写判定与拼接', () => {
    const draft = `<正文>${'江湖故事继续展开，人物命运交错。'.repeat(60)}他推开客栈的门，`;
    const continuation = '他推开客栈的门，雨声扑面而来。</正文><短期记忆>主角抵达客栈。</短期记忆><命令>[]</命令>';

    it('长草稿未闭合可续写，审核拦截不可续写', () => {
        expect(判定主剧情可断点续写({ draft })).toBe(true);
        expect(判定主剧情可断点续写({ draft, finishReason: 'content_filter' })).toBe(false);
        expect(判定主剧情可断点续写({ draft: '<正文>太短' })).toBe(false);
    });

    it('拼接去重重叠并校验标签闭合', () => {
        const merged = 拼接主剧情断点续写(draft, continuation);
        expect(merged).not.toBeNull();
        expect(主剧情草稿已完整(merged!)).toBe(true);
        expect(merged!.match(/他推开客栈的门/g)).toHaveLength(1);
    });

    it('续写仍未闭合时拒绝拼接', () => {
        expect(拼接主剧情断点续写(draft, '还没写完就又断了')).toBeNull();
    });
});

describe('流式客户端韧性', () => {
    it('尾部截断帧的已到达正文被抢救保留', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"content":"前半段正文。"}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"后半段写到一半被掐'
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const endSpy = vi.fn();
        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            streamOptions: { stream: true, onStreamEnd: endSpy },
            errorDetailLimit: 500
        });
        expect(result).toContain('前半段正文。');
        expect(result).toContain('后半段写到一半被掐');
        expect(endSpy.mock.calls.at(-1)?.[0].salvaged).toBe(true);
    });

    it('已见 finish_reason 后连接悬挂，宽限到期主动收尾', async () => {
        vi.useFakeTimers();
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
            start(controller) {
                controller.enqueue(encoder.encode(
                    'data: {"choices":[{"delta":{"content":"生成完毕的正文"},"finish_reason":"stop"}]}\n\n'
                ));
                // 之后只有心跳，连接永不关闭
                controller.enqueue(encoder.encode(': ping\n\n'));
            }
        });
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(stream, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const endSpy = vi.fn();
        const activitySpy = vi.fn();
        const promise = 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            streamOptions: { stream: true, onStreamEnd: endSpy, onStreamActivity: activitySpy },
            errorDetailLimit: 500
        });
        await vi.advanceTimersByTimeAsync(4500);
        const result = await promise;
        expect(result).toBe('生成完毕的正文');
        const endInfo = endSpy.mock.calls.at(-1)?.[0];
        expect(endInfo.terminalGrace).toBe(true);
        expect(endInfo.sawDone).toBe(true);
        expect(activitySpy.mock.calls.map((c: any[]) => c[0])).toContain('heartbeat');
    });
});
describe('审查意见回归', () => {
    it('残片不抢救 reasoning_details 思考文本，尾反斜杠不丢整段', () => {
        const reasoning = 'data: {"choices":[{"delta":{"reasoning_details":[{"type":"reasoning.text","text":"内部推理';
        expect(从残片抢救文本(reasoning)).toBe('');
        const trailing = 'data: {"choices":[{"delta":{"content":"abc\\';
        expect(从残片抢救文本(trailing)).toBe('abc');
    });

    it('相同文本的独立增量不被后缀去重丢弃', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"content":"哈哈"}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"哈哈'
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            streamOptions: { stream: true },
            errorDetailLimit: 500
        });
        expect(result).toBe('哈哈哈哈');
    });

    it('拼接拒绝末尾多出未闭合命令标签', () => {
        const draft = `<正文>${'江湖故事继续展开，人物命运交错。'.repeat(60)}`;
        const tail = '收尾。</正文><短期记忆>m</短期记忆><命令>[]</命令><命令>';
        expect(拼接主剧情断点续写(draft, tail)).toBeNull();
    });

    it('异常路径保留 content_filter 且不发续写请求', async () => {
        const longDraft = `<正文>【旁白】${'江湖夜雨，客栈灯火摇曳。'.repeat(60)}`;
        const frames = [
            JSON.stringify({ choices: [{ delta: { content: longDraft } }] }),
            JSON.stringify({ choices: [{ delta: {}, finish_reason: 'content_filter' }] }),
            JSON.stringify({ error: { message: 'blocked', code: 403 } })
        ];
        const payload = frames.map((f) => `data: ${f}\n\n`).join('');
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(payload, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const onContinuationStart = vi.fn();
        await expect(generateStoryResponse('', '', '', baseConfig, undefined,
            { stream: true, onDelta: () => {}, onContinuationStart }, '',
            { orderedMessages: [{ role: 'user', content: '继续' }], enableTagRepair: false }
        )).rejects.toBeTruthy();
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(onContinuationStart).not.toHaveBeenCalled();
    });

    it('预填充草稿补回开标签后可断点续写并重置等待预算', async () => {
        const longDraft = `【旁白】${'江湖夜雨，客栈灯火摇曳，人物命运交错。'.repeat(50)}他推开客栈的门，`;
        const streamPayload = `data: ${JSON.stringify({ choices: [{ delta: { content: longDraft } }] })}\n\n`;
        const fetchSpy = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(streamPayload, {
                status: 200,
                headers: { 'content-type': 'text/event-stream' }
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { content: '雨声扑面而来。</正文><短期记忆>主角抵达客栈。</短期记忆><命令>[]</命令>' } }]
            }), { status: 200, headers: { 'content-type': 'application/json' } }));
        const onContinuationStart = vi.fn();
        const result: any = await generateStoryResponse('', '', '', baseConfig, undefined,
            { stream: true, onDelta: () => {}, onContinuationStart }, '',
            {
                orderedMessages: [
                    { role: 'user', content: '继续' },
                    { role: 'assistant', content: '<正文>', prefix: true }
                ],
                enableTagRepair: false,
                prefixMode: true
            }
        );
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(onContinuationStart).toHaveBeenCalledTimes(1);
        expect(result.rawText).toContain('<正文>');
        expect(result.rawText).toContain('雨声扑面而来');
    });
});
