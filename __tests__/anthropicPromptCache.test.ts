import { afterEach, describe, expect, it, vi } from 'vitest';
import type { 当前可用接口结构 } from '../utils/apiConfig';
import {
    构建Anthropic请求体,
    注入OpenRouter缓存断点,
    提交滚动缓存锚点,
    是否Anthropic原生接口配置,
    是否支持OpenRouterCacheControl,
    __测试__清空滚动缓存锚点
} from '../services/ai/promptCachePolicy';
import { 请求模型工具轮次, 请求模型文本 } from '../services/ai/chatCompletionClient';

const anthropicConfig: 当前可用接口结构 = {
    id: 'claude-native',
    名称: 'Claude 原生',
    供应商: 'claude',
    协议覆盖: 'claude',
    baseUrl: 'https://api.anthropic.com',
    apiKey: 'sk-ant-test',
    model: 'claude-sonnet-4-5'
};

describe('Anthropic 原生协议与 4 断点缓存编排', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        __测试__清空滚动缓存锚点();
    });

    it('准确识别 Anthropic 原生端点与 OpenRouter 缓存支持范围，不误伤普通 OpenAI 中转', () => {
        expect(是否Anthropic原生接口配置(anthropicConfig)).toBe(true);
        expect(是否Anthropic原生接口配置({
            ...anthropicConfig,
            协议覆盖: 'auto',
            baseUrl: 'https://api.deepseek.com/anthropic'
        })).toBe(true);
        expect(是否Anthropic原生接口配置({
            ...anthropicConfig,
            协议覆盖: 'auto',
            baseUrl: 'https://my-oneapi.example.com/v1'
        })).toBe(false);

        expect(是否支持OpenRouterCacheControl({
            协议覆盖: 'auto',
            baseUrl: 'https://openrouter.ai/api/v1',
            model: 'anthropic/claude-sonnet-4.5'
        })).toBe(true);
        expect(是否支持OpenRouterCacheControl({
            协议覆盖: 'auto',
            baseUrl: 'https://openrouter.ai/api/v1',
            model: 'openai/gpt-4o'
        })).toBe(false);
        expect(是否支持OpenRouterCacheControl({
            协议覆盖: 'auto',
            baseUrl: 'https://api.deepseek.com/v1',
            model: 'claude-sonnet-4-5'
        })).toBe(false);
    });

    it('静态前缀与即时剧情脚本分块锁定，且总断点数永不超过 4 个并遵循滚动锚点策略', () => {
        const twoStageSystem = 构建Anthropic请求体([
            { role: 'system', content: '固定世界观与核心规则' },
            { role: 'system', content: '【即时剧情回顾】\n第1回合\n第2回合' },
            { role: 'user', content: '当前动态状态与用户输入' }
        ], {
            model: 'claude-sonnet-4-5',
            maxTokens: 4096,
            cacheScopeKey: 'test-two-stage-sys'
        });
        expect(twoStageSystem.breakpointCount).toBe(2);
        const sysBlocks = twoStageSystem.body.system as any[];
        expect(sysBlocks[0].cache_control).toEqual({ type: 'ephemeral' });
        expect(sysBlocks[1].cache_control).toEqual({ type: 'ephemeral' });

        const makeMultiTurnMessages = (assistantTurns: number) => {
            const msgs: any[] = [{ role: 'system', content: '固定世界观与核心规则' }];
            for (let i = 0; i < assistantTurns; i += 1) {
                msgs.push({ role: 'user', content: `玩家动作 ${i + 1}` });
                msgs.push({ role: 'assistant', content: `助手剧情 ${i + 1}` });
            }
            msgs.push({ role: 'user', content: '当前动态状态与用户输入' });
            return msgs;
        };

        const getMsgAnchorIndices = (body: Record<string, any>) =>
            (body.messages as any[])
                .map((m, idx) => (m.content.some((b: any) => b.cache_control) ? idx : -1))
                .filter((i) => i >= 0);

        const countBreakpoints = (body: Record<string, any>) => {
            let count = 0;
            for (const s of (body.system || [])) {
                if (s?.cache_control) count += 1;
            }
            for (const m of (body.messages || [])) {
                for (const b of (m.content || [])) {
                    if (b?.cache_control) count += 1;
                }
            }
            return count;
        };

        const run6 = 构建Anthropic请求体(makeMultiTurnMessages(6), {
            model: 'claude-sonnet-4-5',
            maxTokens: 4096,
            cacheScopeKey: 'test-rolling'
        });
        expect(countBreakpoints(run6.body)).toBe(4);
        const anchors6 = getMsgAnchorIndices(run6.body);
        提交滚动缓存锚点(run6.commitPlan);

        // 增长 1-2 轮（未满滚动间隔 3）：冻结锚点队列全部保持原位不漂移
        const run7 = 构建Anthropic请求体(makeMultiTurnMessages(7), {
            model: 'claude-sonnet-4-5',
            maxTokens: 4096,
            cacheScopeKey: 'test-rolling'
        });
        expect(countBreakpoints(run7.body)).toBe(4);
        expect(getMsgAnchorIndices(run7.body)).toEqual(anchors6);
        提交滚动缓存锚点(run7.commitPlan);

        const run8 = 构建Anthropic请求体(makeMultiTurnMessages(8), {
            model: 'claude-sonnet-4-5',
            maxTokens: 4096,
            cacheScopeKey: 'test-rolling'
        });
        expect(getMsgAnchorIndices(run8.body)).toEqual(anchors6);
        提交滚动缓存锚点(run8.commitPlan);

        // 达到间隔 3（第 9 轮）：只淘汰最老 1 个槽位，其余冻结槽位不动
        const run9 = 构建Anthropic请求体(makeMultiTurnMessages(9), {
            model: 'claude-sonnet-4-5',
            maxTokens: 4096,
            cacheScopeKey: 'test-rolling'
        });
        const anchors9 = getMsgAnchorIndices(run9.body);
        expect(countBreakpoints(run9.body)).toBe(4);
        expect(anchors9.slice(0, -1)).toEqual(anchors6.slice(1));
        expect(anchors9[anchors9.length - 1]).toBeGreaterThan(anchors6[anchors6.length - 1]);
    });

    it('支持 Anthropic 原生 SSE 流式响应与精确的缓存读写 Token 口径计算', async () => {
        const sseFrames = [
            'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":500,"cache_read_input_tokens":8000,"cache_creation_input_tokens":1500,"output_tokens":0}}}\n\n',
            'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"剑气"}}\n\n',
            'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"纵横。"}}\n\n',
            'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":42}}\n\n',
            'event: message_stop\ndata: {"type":"message_stop"}\n\n'
        ].join('');

        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sseFrames, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));

        let endInfo: any;
        const text = await 请求模型文本(anthropicConfig, [
            { role: 'system', content: '核心世界观设定' },
            { role: 'user', content: '拔剑出鞘' }
        ], {
            temperature: 0.7,
            streamOptions: {
                stream: true,
                onStreamEnd: (info) => { endInfo = info; }
            }
        });

        expect(text).toBe('剑气纵横。');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://api.anthropic.com/v1/messages');
        const headers = (init as RequestInit).headers as Record<string, string>;
        expect(headers['x-api-key']).toBe('sk-ant-test');
        expect(headers['anthropic-version']).toBe('2023-06-01');
        const payload = JSON.parse(String((init as RequestInit).body));
        expect(payload.system[0].cache_control).toEqual({ type: 'ephemeral' });

        // Anthropic 总输入 = uncached(500) + cache_read(8000) + cache_creation(1500) = 10000
        expect(endInfo.sawDone).toBe(true);
        expect(endInfo.usage).toEqual({
            promptTokens: 10000,
            completionTokens: 42,
            totalTokens: 10042,
            cachedTokens: 8000,
            cacheHitRate: 80,
            cacheCreationTokens: 1500
        });
    });

    it('支持 Anthropic 原生工具调用流并向 OpenRouter Claude 注入 cache_control', async () => {
        const toolSse = [
            'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":200,"cache_read_input_tokens":1800,"cache_creation_input_tokens":0,"output_tokens":0}}}\n\n',
            'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_1","name":"query_bag","input":{}}}\n\n',
            'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\\"item\\":\\"灵石\\"}"}}\n\n',
            'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":25}}\n\n',
            'event: message_stop\ndata: {"type":"message_stop"}\n\n'
        ].join('');

        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(toolSse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));

        const res = await 请求模型工具轮次(anthropicConfig, [
            { role: 'system', content: 'Agent 系统规则' },
            { role: 'user', content: '检查背包' }
        ], {
            tools: [{
                type: 'function',
                function: {
                    name: 'query_bag',
                    description: '查询背包',
                    parameters: { type: 'object', properties: { item: { type: 'string' } } }
                }
            }],
            stream: true
        });

        expect(res.toolCalls).toEqual([{
            id: 'toolu_1',
            type: 'function',
            function: { name: 'query_bag', arguments: '{"item":"灵石"}' }
        }]);
        expect(res.usage?.promptTokens).toBe(2000);
        expect(res.usage?.cacheHitRate).toBe(90);

        const openRouterInjected = 注入OpenRouter缓存断点([
            { role: 'system', content: '固定规则' },
            { role: 'system', content: '【即时剧情回顾】\n第一回合' },
            { role: 'user', content: '本回合输入' }
        ], 'openrouter:claude');
        expect(openRouterInjected.breakpointCount).toBe(2);
        expect(openRouterInjected.messages[0].content).toEqual([
            { type: 'text', text: '固定规则', cache_control: { type: 'ephemeral' } }
        ]);
    });
});
