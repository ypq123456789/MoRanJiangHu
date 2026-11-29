import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ChatList from '../components/features/Chat/ChatList';
import type { 聊天记录结构, 视觉设置结构 } from '../types';
import { formatGenerationErrorForDisplay } from '../utils/generationErrorDisplay';

const providerToken = 'provider_trace_'.repeat(180);
const dailyError = 'API Error: 429 - ' + JSON.stringify({
    error: {
        message: `[,[8,"You've reached your usage limit for this model (resets in 3 hours, 37 minutes). Retry with an alternative Gemini model.",["Generate_content_requests_per_user_per_day_limit_exceeded","${providerToken}"]]`,
        type: 'rate_limit_exceeded'
    }
});

const renderHistory = (history: 聊天记录结构[], collapseThinking = true) => renderToStaticMarkup(
    <ChatList
        history={history}
        loading={false}
        scrollRef={{ current: null }}
        visualConfig={{ AI思考流式折叠: collapseThinking } as 视觉设置结构}
    />
);

describe('开局失败消息的玩家提示', () => {
    it.each([true, false])('思考流折叠=%s 时失败草稿和系统消息都显示配额、恢复时间与重开操作', collapseThinking => {
        const hint = '可点击输入栏左侧闪电按钮“快速重开”立即重试，建角参数已保留。';
        const history: 聊天记录结构[] = [
            { role: 'assistant', content: `【生成失败】${dailyError}`, timestamp: 1 },
            { role: 'system', content: `[开局生成失败] ${dailyError}\n${hint}`, timestamp: 2 }
        ];
        const html = renderHistory(history, collapseThinking);

        expect(html.match(/每日配额/g)).toHaveLength(2);
        expect(html.match(/3 小时 37 分钟/g)).toHaveLength(2);
        expect(html.match(/429/g)).toHaveLength(2);
        expect(html).toContain('快速重开');
        expect(html).toContain('建角参数已保留');
        expect(html).not.toContain('立即重试');
        expect(html).not.toContain(providerToken);
        expect(history[1].content).toBe(`[开局生成失败] ${dailyError}\n${hint}`);
    });

    it('缺少日配额证据的截断响应只提示已知的使用限制和服务商给出的重试时间', () => {
        const html = renderHistory([{
            role: 'system',
            content: '[开局剧情重生成失败] API Error: 429 - {"error":{"message":"You exceeded your current quota. Please retry in 23s...',
            timestamp: 1
        }]);
        expect(html).toContain('配额');
        expect(html).toContain('23 秒');
        expect(html).not.toContain('每日');
        expect(html).not.toContain('Please retry');
    });

    it('普通限流没有恢复时间时不捏造配额周期或时长', () => {
        const html = renderHistory([{ role: 'assistant', content: '【生成失败】HTTP 429 Too Many Requests', timestamp: 1 }]);
        expect(html).toContain('稍后重试');
        expect(html).not.toMatch(/每日|分钟后|小时后/);
    });

    it('保留未知错误的具体原因和处理指引', () => {
        const content = '[开局生成失败] 缺少正文结束标签。\n可编辑原文重解析，或使用快速重开重试。';
        expect(renderHistory([{ role: 'system', content, timestamp: 1 }])).toContain(content);
    });

    it('普通系统消息和流式正文可以原样引用 API 错误', () => {
        const quote = '书中写着 API Error: 429 Too Many Requests。';
        const html = renderHistory([
            { role: 'system', content: `[系统] ${quote}`, timestamp: 1 },
            { role: 'assistant', content: `<正文>${quote}</正文>`, timestamp: 2 }
        ]);
        expect(html.match(/API Error: 429 Too Many Requests/g)).toHaveLength(2);
    });

    it('队列跳过原因和其他调用方共用摘要时保留上下文，重复格式化也只显示一次', () => {
        const prefix = '开局变量生成失败，已按用户选择跳过。\n';
        const display = formatGenerationErrorForDisplay(prefix + dailyError);
        expect(display).toContain(prefix + '当前模型的每日配额已用尽');
        expect(formatGenerationErrorForDisplay(display)).toBe(display);
    });

    it('保留其他状态码报错中对 HTTP 429 的引用', () => {
        const text = 'API Error: 400 - Request body contains unsupported string "HTTP 429"';
        expect(formatGenerationErrorForDisplay(text)).toBe(text);
    });
});
