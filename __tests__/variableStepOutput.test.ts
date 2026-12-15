import { afterEach, expect, it, vi } from 'vitest';
import { executePreparedVariableCalibrationUpdate, generateOpeningVariableCommandRepair } from '../services/ai/storyTasks';
import { 请求模型文本 } from '../services/ai/chatCompletionClient';

afterEach(() => vi.unstubAllGlobals());
it('分步变量首轮、续接及独立补写均不在 OpenAI 兼容请求中传输出上限，普通请求不受影响', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        return Response.json({ choices: [{ message: { role: 'assistant', content: '<命令></命令>' }, finish_reason: 'stop' }] });
    }));
    const apiConfig = { baseUrl: 'https://example.invalid/v1', apiKey: 'test', model: 'group/oc-free', maxTokens: 512 } as any;
    const messages = [{ role: 'user' as const, content: '核对本轮' }];
    const first = await executePreparedVariableCalibrationUpdate({ apiConfig, messages, variableStep: true, captureOpeningRequest: true, temperature: 0.2 });
    const options = { feedback: '修正', evidence: '依据', maxTokens: 256, upstreamOutput: true };
    await generateOpeningVariableCommandRepair({ ...options, continuation: { prefix: first.openingRequest!.prefix!, rawText: first.rawText } }, apiConfig);
    await generateOpeningVariableCommandRepair({ ...options, fullReference: '原始回答' }, apiConfig);
    expect(bodies).toHaveLength(3);
    for (const body of bodies) {
        expect(body).not.toHaveProperty('max_tokens');
        expect(body).not.toHaveProperty('max_completion_tokens');
    }
    await 请求模型文本(apiConfig, messages, { temperature: 0.2 });
    expect(bodies[3].max_tokens).toBe(512);
});
