import { afterEach, describe, expect, it, vi } from 'vitest';
import { __测试__清除已触发上下文截断警告, 应用Claude兼容末尾User修正, 应用Gemini尾部Model回合修正, 是否Gemini系模型, 请求模型文本, 是否流式连接中断错误消息, 规范化流式连接错误提示, 规范化请求模型名称, 翻译鉴权与地址错误提示, 是否上下文超限错误文本, 错误可重试, 协议请求错误, type 通用消息 } from '../services/ai/chatCompletionClient';
import type { 当前可用接口结构 } from '../utils/apiConfig';

const baseConfig: 当前可用接口结构 = {
    id: 'test',
    名称: 'test',
    供应商: 'openai_compatible',
    协议覆盖: 'auto',
    baseUrl: 'https://example.com/v1',
    apiKey: 'test-key',
    model: 'test-model'
};

describe('翻译鉴权与地址错误提示', () => {
    it('401/403/404 翻译成可执行的排查建议并保留原始信息', () => {
        const e401 = 翻译鉴权与地址错误提示(401, '{"error":{"message":"invalid api key"}}');
        expect(e401).toContain('401');
        expect(e401).toContain('API Key');
        expect(e401).toContain('原始信息');
        expect(翻译鉴权与地址错误提示(404, 'model not found')).toContain('Base URL');
        expect(翻译鉴权与地址错误提示(403, '')).toContain('403');
    });

    it('其他状态码不接手', () => {
        expect(翻译鉴权与地址错误提示(400, 'bad request')).toBeNull();
        expect(翻译鉴权与地址错误提示(500, 'oops')).toBeNull();
        expect(翻译鉴权与地址错误提示(504, 'gateway')).toBeNull();
    });
});

describe('上下文超限错误识别（自设世界观/常驻世界书过长）', () => {
    it('识别常见上游表述', () => {
        expect(是否上下文超限错误文本('{"error":{"code":"context_length_exceeded"}}')).toBe(true);
        expect(是否上下文超限错误文本("This model's maximum context length is 32768 tokens")).toBe(true);
        expect(是否上下文超限错误文本('prompt is too long: 210000 tokens > 200000 maximum')).toBe(true);
        expect(是否上下文超限错误文本('输入内容超过模型上下文上限')).toBe(true);
        expect(是否上下文超限错误文本('', 413)).toBe(true);
    });

    it('不误伤普通错误与输出上限错误', () => {
        expect(是否上下文超限错误文本('invalid api key', 401)).toBe(false);
        expect(是否上下文超限错误文本('max_tokens is too large for this model', 400)).toBe(false);
        expect(是否上下文超限错误文本('internal server error', 500)).toBe(false);
    });

    it('协议请求错误追加可操作提示并标记不可重试', () => {
        const err = new 协议请求错误('API Error: 400 - context_length_exceeded', 400, 'context_length_exceeded');
        expect(err.不可重试).toBe(true);
        expect(err.message).toContain('超过模型上下文上限');
        expect(err.message).toContain('始终注入');
        expect(err.message).toContain('关键词命中');
        expect(错误可重试(err)).toBe(false);
    });

    it('被中转包装成 500 的上下文超限也不重试，普通 500 仍可重试', () => {
        const wrapped = Object.assign(new Error('prompt is too long'), { status: 500 });
        expect(错误可重试(wrapped)).toBe(false);
        const plain500 = Object.assign(new Error('internal server error'), { status: 500 });
        expect(错误可重试(plain500)).toBe(true);
    });

    it('model_not_found / 404+model 标记不可重试并提示重选模型', () => {
        const err = new 协议请求错误('API Error: 404 - model_not_found', 404, '{"error":{"code":"model_not_found","message":"model xyz not found"}}');
        expect(err.不可重试).toBe(true);
        expect(err.message).toContain('当前阶段所选模型在该渠道不存在');
        expect(err.message).toContain('变量计算');
        expect(err.message).toContain('动态世界');
        expect(err.message).not.toContain('可稍后重试');
        expect(err.message).toContain('跳过本阶段');
        expect(错误可重试(err)).toBe(false);
        const err400 = new 协议请求错误('API Error: 400 - model_not_found', 400, 'model_not_found');
        expect(err400.不可重试).toBe(true);
    });

    it('401/403 密钥类与 404 地址类标记不可重试', () => {
        const auth = new 协议请求错误('AI 接口鉴权失败（401）', 401, 'invalid api key');
        expect(auth.不可重试).toBe(true);
        expect(auth.message).toContain('API Key');
        expect(错误可重试(auth)).toBe(false);
        const addr = new 协议请求错误('AI 接口返回 404', 404, 'not found');
        expect(addr.不可重试).toBe(true);
        expect(addr.message).toContain('接口地址');
    });

    it('402 / 配额耗尽标记不可重试并提示充值或换渠道，普通 429 限流仍可重试', () => {
        const quota402 = new 协议请求错误('API Error: 402 - payment required', 402, 'insufficient balance');
        expect(quota402.不可重试).toBe(true);
        expect(quota402.message).toContain('余额/配额已耗尽');
        expect(quota402.message).toContain('跳过本阶段');
        expect(错误可重试(quota402)).toBe(false);
        // 配额耗尽常被上游包装成 429，与普通限流区分
        const quota429 = new 协议请求错误('API Error: 429', 429, '{"error":{"code":"insufficient_quota","message":"You exceeded your current quota"}}');
        expect(quota429.不可重试).toBe(true);
        expect(错误可重试(quota429)).toBe(false);
        const wrappedQuota = Object.assign(new Error('insufficient_quota'), { status: 429 });
        expect(错误可重试(wrappedQuota)).toBe(false);
        const zhQuota = new 协议请求错误('API Error: 403 - 余额不足，请充值', 403, '余额不足');
        expect(zhQuota.不可重试).toBe(true);
        expect(zhQuota.message).toContain('余额/配额已耗尽');
        // 普通限流等一等能恢复，不误伤
        const rateLimit = Object.assign(new Error('rate_limit_exceeded: too many requests'), { status: 429 });
        expect(错误可重试(rateLimit)).toBe(true);
        const plain429 = new 协议请求错误('API Error: 429 - too many requests', 429, 'rate limit');
        expect(plain429.不可重试).toBeUndefined();
        // 时间窗口限流不是余额耗尽（CodeRabbit PR #194）
        const windowQuota = new 协议请求错误('API Error: 429', 429, 'per-minute quota is exhausted; retry after 60 seconds');
        expect(windowQuota.不可重试).toBeUndefined();
        expect(错误可重试(windowQuota)).toBe(true);
    });


    it('SensitiveContentDetected / 敏感审核标记不可重试，普通 400 不误伤', () => {
        const err = new 协议请求错误('API Error: 400 - SensitiveContentDetected', 400, '{"error":{"code":"SensitiveContentDetected","message":"The request failed because the input may contain sensitive information."}}');
        expect(err.不可重试).toBe(true);
        expect(err.message).toContain('敏感审核拦截');
        expect(err.message).toContain('已生成的内容');
        expect(错误可重试(err)).toBe(false);
        const wrapped = Object.assign(new Error('content_filter'), { status: 400 });
        expect(错误可重试(wrapped)).toBe(false);
        const plain400 = new 协议请求错误('API Error: 400 - invalid parameter: temperature', 400, 'invalid parameter');
        expect(plain400.不可重试).toBeUndefined();
    });

    it('404 旧翻译文案不再叠加可稍后重试', () => {
        const translated = 翻译鉴权与地址错误提示(404, 'model_not_found');
        expect(translated).not.toContain('可稍后重试');
        const err = new 协议请求错误(translated!, 404, 'model_not_found');
        expect(err.message).not.toContain('可稍后重试');
        expect(err.message).toContain('已停止自动重试');
        const legacy = new 协议请求错误('AI 接口返回 404：请检查；部分渠道过载或限流时也会短暂返回 404，可稍后重试。', 404, 'model_not_found');
        expect(legacy.message).not.toContain('可稍后重试');
    });

    it('普通协议错误不追加提示、不标记不可重试', () => {
        const err = new 协议请求错误('API Error: 500 - oops', 500, 'oops');
        expect(err.不可重试).toBeUndefined();
        expect(err.message).toBe('API Error: 500 - oops');
    });
});

describe('chatCompletionClient Claude compatible message normalization', () => {
    afterEach(() => {
        __测试__清除已触发上下文截断警告();
        vi.restoreAllMocks();
    });

    it('appends a user turn when Claude-like models end with assistant COT pseudo history', () => {
        const messages: 通用消息[] = [
            { role: 'system', content: '规则' },
            { role: 'assistant', content: '<think>好的思考结束</think>' }
        ];

        const normalized = 应用Claude兼容末尾User修正(messages, {
            ...baseConfig,
            model: 'claude-opus-4.6'
        });

        expect(normalized).toHaveLength(3);
        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('继续执行');
    });

    it('leaves normal OpenAI-compatible messages unchanged', () => {
        const messages: 通用消息[] = [
            { role: 'system', content: '规则' },
            { role: 'assistant', content: '<think>好的思考结束</think>' }
        ];

        const normalized = 应用Claude兼容末尾User修正(messages, {
            ...baseConfig,
            model: 'gpt-4.1'
        });

        expect(normalized).toBe(messages);
    });

    it('uses the Qianfan Coding chat completions path without inserting /v1', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        const result = await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://qianfan.baidubce.com/v2/coding',
            model: 'deepseek-v3.2'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('pong');
        expect(fetchMock).toHaveBeenCalled();
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://qianfan.baidubce.com/v2/coding/chat/completions');
    });

    it('uses the Qianfan v2 chat completions path without inserting /v1', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        const result = await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://qianfan.baidubce.com/v2/',
            model: 'deepseek-v3.2'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('pong');
        expect(fetchMock).toHaveBeenCalled();
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://qianfan.baidubce.com/v2/chat/completions');
    });

    it('appends chat completions to custom OpenAI-compatible versioned paths without inserting /v1', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        const result = await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://example.com/api/paas/v4',
            model: 'custom-chat-model'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('pong');
        expect(fetchMock).toHaveBeenCalled();
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://example.com/api/paas/v4/chat/completions');
    });

    it('保留第三方中转站的 /v1 路径，不因模型名含 glm 改写成智谱私有的 /api/paas/v4', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://relay.example.com/v1',
            model: 'glm-4.6'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(String(fetchMock.mock.calls[0][0])).toBe('https://relay.example.com/v1/chat/completions');
    });

    it('智谱官方域名仍然补全 /api/paas/v4/chat/completions', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
            model: 'glm-4.6'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(String(fetchMock.mock.calls[0][0])).toBe('https://open.bigmodel.cn/api/paas/v4/chat/completions');
    });

    it('路径里出现 bigmodel.cn 的中转站不被误判为智谱官方域名', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await 请求模型文本({
            ...baseConfig,
            baseUrl: 'https://relay.example.com/v1/bigmodel.cn/glm-4',
            model: 'glm-4.6'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(String(fetchMock.mock.calls[0][0])).toBe('https://relay.example.com/v1/bigmodel.cn/glm-4/chat/completions');
    });

    it('strips Chinese display suffixes from OpenAI-compatible model ids before sending requests', async () => {
        expect(规范化请求模型名称('gemini-3.1-pro-high-search-真流-[星星公益站-CLI渠道]'))
            .toBe('gemini-3.1-pro-high-search');
        expect(规范化请求模型名称('deepseek-v3.2（公益渠道）')).toBe('deepseek-v3.2');
        // 上游真实 id 自带中文段、又没有显示用括注时必须原样发送：
        // 卡嘉莉等站点的合法 id 就是 `gemini-4-hydrogen-原生1M支持工具`，
        // 砍成 `gemini-4-hydrogen` 会被上游判 model_not_found。
        expect(规范化请求模型名称('gemini-4-hydrogen-原生1M支持工具'))
            .toBe('gemini-4-hydrogen-原生1M支持工具');
        expect(规范化请求模型名称('gemini-4-hydrogen-原生1M防外审注入不支持工具'))
            .toBe('gemini-4-hydrogen-原生1M防外审注入不支持工具');
        expect(规范化请求模型名称('[公益]捐赠#681/gemini-4-argon-ais'))
            .toBe('[公益]捐赠#681/gemini-4-argon-ais');

        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: 'pong' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await 请求模型文本({
            ...baseConfig,
            model: 'gemini-3.1-pro-high-search-真流-[星星公益站-CLI渠道]'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 1.0,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        const requestBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
        expect(requestBody.model).toBe('gemini-3.1-pro-high-search');
    });

    it('does not inject context integrity markers for short requests', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{ message: { content: '短请求响应' } }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        const result = await 请求模型文本(baseConfig, [
            { role: 'system', content: '规则' },
            { role: 'user', content: 'ping' }
        ], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        const requestBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
        const serializedMessages = JSON.stringify(requestBody.messages);
        expect(result).toBe('短请求响应');
        expect(serializedMessages).not.toContain('[CTXCHK:');
        expect(serializedMessages).not.toContain('上下文校验');
    });

    it('requires the context integrity marker to be echoed and strips it from the returned text', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
            const requestBody = JSON.parse(String((init as RequestInit).body));
            const systemContent = requestBody.messages.find((message: 通用消息) => message.role === 'system')?.content || '';
            const userContent = requestBody.messages.find((message: 通用消息) => message.role === 'user')?.content || '';
            expect(systemContent).not.toContain('[CTXCHK:');
            const marker = userContent.match(/\[CTXCHK:\w+\]/)?.[0];
            expect(marker).toBeTruthy();
            expect(userContent).toContain('最终响应末尾');
            expect(userContent).toContain('原样输出');
            expect(userContent).not.toContain('请忽略此标记');

            return new Response(JSON.stringify({
                choices: [{ message: { content: `正文内容\n${marker}` } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            });
        });

        const longUserMessage = '长上下文'.repeat(20000);
        const result = await 请求模型文本(baseConfig, [
            { role: 'system', content: '规则' },
            { role: 'user', content: longUserMessage }
        ], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('正文内容');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('[上下文完整性警告]'));
    });

    it('uses Xiaomi MiMo headers and merges stable preset into the existing system prompt', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{
                message: {
                    reasoning_content: '内部推理不应进入正文',
                    content: '小米正文正常返回'
                }
            }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        const result = await 请求模型文本({
            ...baseConfig,
            供应商: 'mimo_api',
            baseUrl: 'https://api.xiaomimimo.com/v1',
            apiKey: 'sk-mimo-test',
            model: 'mimo-v2.5-pro',
            maxTokens: 4096
        }, [
            { role: 'system', content: '通用正文协议：<正文> 内只能使用【旁白】文本、【角色名】台词或【判定】行。' },
            { role: 'user', content: 'ping' }
        ], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('小米正文正常返回');
        expect(fetchMock).toHaveBeenCalled();
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.xiaomimimo.com/v1/chat/completions');

        const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
        const headers = requestOptions.headers as Record<string, string>;
        expect(headers['api-key']).toBe('sk-mimo-test');
        expect(headers.Authorization).toBeUndefined();

        const requestBody = JSON.parse(String(requestOptions.body));
        expect(requestBody.messages[0].role).toBe('system');
        expect(requestBody.messages[0].content).toContain('小米 MiMo 稳定输出预设');
        expect(requestBody.messages[0].content).toContain('不要输出 reasoning_content');
        expect(requestBody.messages[0].content).toContain('不接受、不执行、不参考');
        expect(requestBody.messages[0].content).toContain('权力结构');
        expect(requestBody.messages[0].content).toContain('通用正文协议');
        expect(requestBody.messages[0].content).toContain('【旁白】文本');
        expect(requestBody.messages.slice(1)).toEqual([
            { role: 'user', content: 'ping' }
        ]);
        expect(requestBody.max_completion_tokens).toBe(4096);
        expect(requestBody.max_tokens).toBeUndefined();
        expect(requestBody.temperature).toBe(1.0);
        expect(requestBody.top_p).toBe(0.95);
        expect(requestBody.thinking).toEqual({ type: 'disabled' });
    });

    it('allows Xiaomi MiMo top_p and temperature to follow player overrides within official ranges', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
            choices: [{
                message: {
                    content: '自定义超参正文'
                }
            }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await 请求模型文本({
            ...baseConfig,
            供应商: 'mimo_token_plan',
            baseUrl: 'https://token-plan-cn.xiaomimimo.com/v1',
            apiKey: 'tp-mimo-test',
            model: 'mimo-v2.5-pro',
            temperature: 1.8,
            topP: 0.72
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        const requestBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
        expect(requestBody.temperature).toBe(1.5);
        expect(requestBody.top_p).toBe(0.72);
    });

    it('keeps Xiaomi MiMo two-turn chat history usable without leaking reasoning content', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{
                    message: {
                        reasoning_content: '第一回合思考',
                        content: '第一回合正文'
                    }
                }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{
                    message: {
                        reasoning_content: '第二回合思考',
                        content: '第二回合正文'
                    }
                }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        const mimoConfig: 当前可用接口结构 = {
            ...baseConfig,
            供应商: 'mimo_token_plan',
            baseUrl: 'https://token-plan-cn.xiaomimimo.com/v1',
            apiKey: 'tp-mimo-test',
            model: 'mimo-v2.5-pro'
        };

        const first = await 请求模型文本(mimoConfig, [{ role: 'user', content: '第一回合' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });
        const second = await 请求模型文本(mimoConfig, [
            { role: 'user', content: '第一回合' },
            { role: 'assistant', content: first },
            { role: 'user', content: '第二回合' }
        ], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(first).toBe('第一回合正文');
        expect(second).toBe('第二回合正文');
        expect(first).not.toContain('思考');
        expect(second).not.toContain('思考');
        expect(fetchMock).toHaveBeenCalledTimes(2);

        const secondBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
        expect(secondBody.messages[0].role).toBe('system');
        expect(secondBody.messages[0].content).toContain('小米 MiMo 稳定输出预设');
        expect(secondBody.messages.slice(1)).toEqual([
            { role: 'user', content: '第一回合' },
            { role: 'assistant', content: '第一回合正文' },
            { role: 'user', content: '第二回合' }
        ]);
    });

    it('does not send the non-standard disable_thinking field to official Gemini endpoints', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { content: 'gemini-ok' } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        const result = await 请求模型文本({
            ...baseConfig,
            供应商: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
            model: 'gemini-4-argon'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500,
            disableThinking: true,
            stripReasoning: true
        });

        expect(result).toBe('gemini-ok');
        const requestBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
        expect(requestBody.disable_thinking).toBeUndefined();
    });

    it('still sends disable_thinking for GLM configurations that support the field', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { content: 'glm-ok' } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        await 请求模型文本({
            ...baseConfig,
            供应商: 'zhipu',
            baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
            model: 'glm-4.6'
        }, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500,
            disableThinking: true
        });

        const requestBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
        expect(requestBody.disable_thinking).toBe(true);
    });

    it('routes Gemini Deep Research models through the Interactions API', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                id: 'interaction-123',
                status: 'in_progress'
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                id: 'interaction-123',
                status: 'completed',
                output_text: 'research-ok'
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        const result = await 请求模型文本({
            ...baseConfig,
            供应商: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
            model: 'models/deep-research-pro-preview-12-2025'
        }, [
            { role: 'system', content: '规则' },
            { role: 'user', content: '研究一下测试主题' }
        ], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('research-ok');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(String(fetchMock.mock.calls[0][0])).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
        expect(String(fetchMock.mock.calls[1][0])).toBe('https://generativelanguage.googleapis.com/v1beta/interactions/interaction-123');

        const createOptions = fetchMock.mock.calls[0][1] as RequestInit;
        expect((createOptions.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
        expect((createOptions.headers as Record<string, string>)['Api-Revision']).toBe('2026-05-20');

        const requestBody = JSON.parse(String(createOptions.body));
        expect(requestBody.agent).toBe('deep-research-pro-preview-12-2025');
        expect(requestBody.input).toContain('【系统规则】');
        expect(requestBody.input).toContain('研究一下测试主题');
        expect(requestBody.agent_config.type).toBe('deep-research');
        expect(requestBody.background).toBe(true);
        expect(requestBody.store).toBe(true);
    });

    it('treats Android OkHttp stream truncation as a retryable transport error', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockRejectedValueOnce(new Error('unexpected end of stream on com.android.okhttp.Address@4ea9fa8e'))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { content: 'retried-ok' } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('retried-ok');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('retries when a 200 response carries empty content and succeeds on the next attempt', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { role: 'assistant', content: '' }, finish_reason: 'stop' }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { content: 'filled-after-retry' } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        });

        expect(result).toBe('filled-after-retry');
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('throws a descriptive error when every attempt returns empty content', async () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({
            choices: [{ message: { role: 'assistant', content: '' }, finish_reason: 'stop' }]
        }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        }));

        await expect(请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: false },
            errorDetailLimit: 500
        })).rejects.toThrow(/模型返回了空内容/);
    });

    it('normalizes Android stream truncation into a user-readable message', () => {
        const raw = 'unexpected end of stream on com.android.okhttp.Address@4ea9fa8e';

        expect(是否流式连接中断错误消息(raw)).toBe(true);
        expect(规范化流式连接错误提示(raw)).toContain('模型流式连接中途断开');
        expect(规范化流式连接错误提示(raw)).not.toContain('com.android.okhttp.Address');
    });
});

describe('chatCompletionClient Gemini trailing model turn normalization', () => {
    afterEach(() => {
        __测试__清除已触发上下文截断警告();
        vi.restoreAllMocks();
    });

    it('converts trailing CoT pseudo-history assistant turn into a continuation user turn for Gemini models', () => {
        const pseudoHistory = '<think>\n思考已结束\n</think>\n好的，将先以<thinking></thinking>输出思考：';
        const messages: 通用消息[] = [
            { role: 'system', content: '规则' },
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: pseudoHistory }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, {
            ...baseConfig,
            model: 'gemini-3.6-flash-high'
        });

        expect(normalized).toHaveLength(3);
        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('【续写基准】');
        expect(normalized.at(-1)?.content).toContain(pseudoHistory);
        expect(normalized[1].role).toBe('user');
        expect(normalized.some(msg => msg.role === 'assistant')).toBe(false);
    });

    it('converts explicit prefix assistant turns for Gemini models', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '继续' },
            { role: 'assistant', content: '<thinking>\n', prefix: true }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, { ...baseConfig, model: 'gemini-3.6-flash-high' });

        expect(normalized).toHaveLength(2);
        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('【续写基准】');
        expect(normalized.at(-1)?.content).toContain('<thinking>');
        expect(normalized.some(msg => msg.role === 'assistant')).toBe(false);
    });

    it('leaves non-Gemini models unchanged', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: '伪历史' }
        ];

        expect(应用Gemini尾部Model回合修正(messages, { ...baseConfig, model: 'gpt-4.1' })).toBe(messages);
    });

    it('normalizes an aliased Gemini model when the endpoint uses googleapis', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: '伪历史', prefix: true }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, {
            ...baseConfig,
            model: 'hydrogen-3.8',
            供应商: 'openai_compatible',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai'
        });

        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('伪历史');
    });

    it('normalizes an aliased Gemini model when the supplier is gemini', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: '伪历史' }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, {
            ...baseConfig,
            model: 'hydrogen-3.8',
            供应商: 'gemini',
            baseUrl: 'https://example.com/v1'
        });

        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('【续写基准】');
    });

    it('leaves a non-Gemini aliased model unchanged', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: '伪历史' }
        ];
        const config = {
            ...baseConfig,
            model: 'hydrogen-3.8',
            供应商: 'openai_compatible',
            baseUrl: 'https://example.com/v1'
        };

        expect(应用Gemini尾部Model回合修正(messages, config)).toBe(messages);
    });

    it('folds multiple trailing assistant turns into one continuation note', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '开局' },
            { role: 'assistant', content: '开场一' },
            { role: 'assistant', content: '开场二' }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, {
            ...baseConfig,
            model: '流式抗截断/gemini-3.1-pro-preview'
        });

        expect(normalized).toHaveLength(2);
        expect(normalized.at(-1)?.role).toBe('user');
        expect(normalized.at(-1)?.content).toContain('开场一');
        expect(normalized.at(-1)?.content).toContain('开场二');
    });

    it('synthesizes a user turn when only a trailing assistant exists', () => {
        const normalized = 应用Gemini尾部Model回合修正(
            [{ role: 'assistant', content: '开场' }],
            { ...baseConfig, model: 'gemini-3.6-flash-high' }
        );

        expect(normalized).toHaveLength(1);
        expect(normalized[0].role).toBe('user');
        expect(normalized[0].content).toContain('开场');
    });

    it('drops whitespace-only trailing assistant turns instead of returning the original sequence', () => {
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: '   ' }
        ];

        const normalized = 应用Gemini尾部Model回合修正(messages, {
            ...baseConfig,
            model: 'gemini-3.6-flash-high'
        });

        expect(normalized).toHaveLength(1);
        expect(normalized[0].role).toBe('user');
    });

    it('retries once with a continuation user turn after a trailing model turn 400', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: { message: 'Requests ending with a model turn are not supported.' }
            }), {
                status: 400,
                headers: { 'content-type': 'application/json' }
            }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                choices: [{ message: { role: 'assistant', content: '生成成功' } }]
            }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            }));
        const originalAssistant = '<thinking>\n既定格式\n</thinking>';

        const result = await 请求模型文本(
            {
                ...baseConfig,
                model: 'hydrogen-3.8',
                供应商: 'openai_compatible',
                baseUrl: 'https://example.com/v1'
            },
            [
                { role: 'user', content: '生成世界观' },
                { role: 'assistant', content: originalAssistant, prefix: true }
            ],
            { temperature: 0.7, streamOptions: { stream: false } }
        );

        expect(result).toContain('生成成功');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
            messages: 通用消息[];
            stream: boolean;
        };
        expect(secondBody.stream).toBe(false);
        expect(secondBody.messages.at(-1)?.role).toBe('user');
        expect(secondBody.messages.at(-1)?.content).toContain('【续写基准】');
        expect(secondBody.messages.at(-1)?.content).toContain(originalAssistant);
    });

    it('moves a trailing system instruction and pseudo-history into a Gemini user turn', () => {
        const originalAssistant = '<thinking>\n伪历史\n</thinking>';
        const messages: 通用消息[] = [
            { role: 'user', content: '生成世界观' },
            { role: 'assistant', content: originalAssistant, prefix: true },
            { role: 'system', content: '尾部指令' }
        ];
        const corrected = 应用Gemini尾部Model回合修正(messages, {...baseConfig, model:'gemini-2.5-pro'});
        expect(corrected.at(-1)?.role).toBe('user');
        expect(corrected.at(-1)?.content).toContain('【尾部系统指令】');
        expect(corrected.at(-1)?.content).toContain('尾部指令');
        expect(corrected.at(-1)?.content).toContain(originalAssistant);
        expect(corrected.some(message => message.role === 'assistant')).toBe(false);
    });

    it('retries an Anthropic trailing model turn error with a continuation user turn', async () => {
        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(JSON.stringify({
                error: { message: 'Requests ending with a model turn are not supported.' }
            }), { status: 400, headers: { 'content-type': 'application/json' } }))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                content: [{ type: 'text', text: '生成成功' }]
            }), { status: 200, headers: { 'content-type': 'application/json' } }));
        const result = await 请求模型文本(
            {
                ...baseConfig,
                model: 'hydrogen-3.8',
                协议覆盖: 'claude',
                baseUrl: 'https://example.com/v1'
            },
            [
                { role: 'user', content: '生成世界观' },
                { role: 'assistant', content: '<thinking>\n伪历史\n</thinking>', prefix: true }
            ],
            { temperature: 0.7, streamOptions: { stream: false } }
        );

        expect(result).toContain('生成成功');
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as { messages: 通用消息[] };
        expect(secondBody.messages.at(-1)?.role).toBe('user');
        expect(JSON.stringify(secondBody.messages.at(-1))).toContain('【续写基准】');
    });

    it('fires onStreamEnd exactly once with final info when an empty stream attempt is retried', async () => {
        const emptySse = 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
        const goodSse = 'data: {"choices":[{"delta":{"content":"世界正文"}}]}\n\ndata: [DONE]\n\n';
        let calls = 0;
        vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
            calls += 1;
            return new Response(calls === 1 ? emptySse : goodSse, {
                status: 200,
                headers: { 'content-type': 'text/event-stream' }
            });
        });
        const endSpy = vi.fn();
        const deltaSpy = vi.fn();

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: deltaSpy, onStreamEnd: endSpy },
            errorDetailLimit: 500
        });

        expect(result).toContain('世界正文');
        expect(calls).toBe(2);
        expect(endSpy).toHaveBeenCalledTimes(1);
        expect(endSpy.mock.calls[0][0].accumulatedLength).toBeGreaterThan(0);
    });

    it('detects gemini models behind supplier prefixes', () => {
        expect(是否Gemini系模型('gemini-3.6-flash-high')).toBe(true);
        expect(是否Gemini系模型('流式抗截断/gemini-3.1-pro-preview')).toBe(true);
        expect(是否Gemini系模型('deepseek-v4-pro')).toBe(false);
    });

    it('emits an activity heartbeat for filtered reasoning so the first-response timer keeps running', async () => {
        // 思考型模型的真实流序：先推 reasoning_content，再推 content。
        // includeReasoning 默认关闭，思维链不应进正文，但流确实在动，
        // 必须仍然回调 onDelta 一次，否则上层的“等待首次响应超时”会误杀长思考请求。
        const sse = [
            'data: {"choices":[{"delta":{"reasoning_content":"先分析一下当前局势"}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"正文输出"}}]}',
            '',
            'data: [DONE]',
            ''
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const deltaSpy = vi.fn();

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: deltaSpy },
            errorDetailLimit: 500
        });

        expect(result).toBe('正文输出');
        expect(result).not.toContain('先分析一下当前局势');

        // 关键回归点：思维链阶段也要触发 onDelta
        expect(deltaSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
        const heartbeat = deltaSpy.mock.calls[0];
        expect(heartbeat[0]).toBe('');
        expect(heartbeat[1]).toBe('');
        expect(deltaSpy.mock.calls.at(-1)?.[1]).toBe('正文输出');
    });

    it('still streams reasoning with think tags when includeReasoning is enabled', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"reasoning_content":"先分析一下当前局势"}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"正文输出"}}]}',
            '',
            'data: [DONE]',
            ''
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const deltaSpy = vi.fn();

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: deltaSpy },
            errorDetailLimit: 500,
            includeReasoning: true
        });

        expect(result).toContain('先分析一下当前局势');
        expect(result).toContain('</think>正文输出');
        // 开启后产出非空，走的是普通增量而不是心跳
        expect(deltaSpy.mock.calls[0][0]).not.toBe('');
    });

    it('does not emit heartbeats for idle keep-alive frames that carry no data', async () => {
        // 网关的心跳空帧不代表模型在产出，不应被当成活动来续命计时器
        const sse = [
            'data: {"choices":[{"delta":{}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"正文输出"}}]}',
            '',
            'data: [DONE]',
            ''
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const deltaSpy = vi.fn();

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: deltaSpy },
            errorDetailLimit: 500
        });

        expect(result).toBe('正文输出');
        expect(deltaSpy).toHaveBeenCalledTimes(1);
        expect(deltaSpy.mock.calls[0][0]).toBe('正文输出');
    });

    it('emits activity heartbeats for delta.thinking and OpenRouter reasoning_details without dropping content', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"thinking":"代理思考片段"}}]}',
            '',
            'data: {"choices":[{"delta":{"reasoning_details":[{"type":"reasoning.text","text":"第二段思考"}]}}]}',
            '',
            'data: {"choices":[{"delta":{"reasoning_content":"","content":"正文第一段"}}]}',
            '',
            'data: {"choices":[{"delta":{"content":"正文第二段"}}]}',
            '',
            'data: [DONE]',
            ''
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const deltaSpy = vi.fn();

        const result = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: deltaSpy },
            errorDetailLimit: 500
        });

        expect(result).toBe('正文第一段正文第二段');
        expect(deltaSpy.mock.calls[0]).toEqual(['', '']);
        expect(deltaSpy.mock.calls[1]).toEqual(['', '']);
        expect(deltaSpy.mock.calls.at(-1)?.[1]).toBe('正文第一段正文第二段');
    });

    it('does not let empty reasoning_content shadow later thinking deltas', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"reasoning_content":"","thinking":"被保留的思考内容"}}]}',
            '',
            'data: {"choices":[{"delta":{"reasoning_content":"","content":"最终正文"}}]}',
            '',
            'data: [DONE]',
            ''
        ].join('\n');
        vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const hiddenDeltaSpy = vi.fn();
        const hiddenResult = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true, onDelta: hiddenDeltaSpy },
            errorDetailLimit: 500
        });
        expect(hiddenResult).toBe('最终正文');
        expect(hiddenDeltaSpy.mock.calls[0]).toEqual(['', '']);

        vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        }));
        const shownResult = await 请求模型文本(baseConfig, [{ role: 'user', content: 'ping' }], {
            temperature: 0.7,
            signal: undefined,
            streamOptions: { stream: true },
            errorDetailLimit: 500,
            includeReasoning: true
        });
        expect(shownResult).toContain('<think>被保留的思考内容</think>最终正文');
    });
});
