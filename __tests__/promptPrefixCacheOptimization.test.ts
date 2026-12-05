import { describe, expect, it } from 'vitest';
import { 提取响应Token用量 } from '../services/ai/chatCompletionClient';
import { 构建主剧情请求参数 } from '../hooks/useGame/mainStoryRequest';
import { 默认游戏设置 } from '../utils/gameSettings';

describe('Prompt 前缀缓存统计与静态前缀拆分', () => {
    it('支持解析 OpenAI、DeepSeek、Claude 与 Gemini 的缓存命中用量', () => {
        expect(提取响应Token用量({
            usage: {
                prompt_tokens: 10000,
                completion_tokens: 500,
                total_tokens: 10500,
                prompt_tokens_details: { cached_tokens: 9600 }
            }
        })).toEqual({
            promptTokens: 10000,
            completionTokens: 500,
            totalTokens: 10500,
            cachedTokens: 9600,
            cacheHitRate: 96
        });

        expect(提取响应Token用量({
            usage: {
                prompt_tokens: 50000,
                completion_tokens: 1000,
                prompt_cache_hit_tokens: 49500
            }
        })).toMatchObject({
            promptTokens: 50000,
            cachedTokens: 49500,
            cacheHitRate: 99
        });

        expect(提取响应Token用量({
            usage: {
                input_tokens: 2000,
                output_tokens: 300,
                cache_read_input_tokens: 1500
            }
        })).toMatchObject({
            promptTokens: 2000,
            cachedTokens: 1500,
            cacheHitRate: 75
        });

        expect(提取响应Token用量({
            usageMetadata: {
                promptTokenCount: 4000,
                candidatesTokenCount: 200,
                totalTokenCount: 4200,
                cachedContentTokenCount: 3800
            }
        })).toMatchObject({
            promptTokens: 4000,
            cachedTokens: 3800,
            cacheHitRate: 95
        });

        expect(提取响应Token用量(null)).toBeUndefined();
    });

    it('开启前缀缓存优化后，动态状态变化不会破坏 system 静态前缀', () => {
        const makeBuiltContext = (hp: number, time: string) => ({
            shortMemoryContext: `【短期记忆】\n时间 ${time}`,
            contextPieces: {
                叙事约束提示词: '',
                AI角色声明: '你是武侠小说叙事引擎。',
                worldPrompt: '固定世界观设定。',
                地图建筑状态: '地图树骨架。',
                同人设定摘要: '',
                境界体系提示词: '炼气/筑基/金丹',
                离场NPC档案: '离场角色A',
                otherPrompts: '规则提示词',
                难度设置提示词: '普通难度',
                叙事人称提示词: '第二人称',
                字数设置提示词: '2000字',
                长期记忆: '长期记忆固定段落',
                中期记忆: '中期记忆固定段落',
                在场NPC档案: `明心 HP:${hp}`,
                剧情安排: '主线安排',
                女主剧情规划状态: '',
                世界状态: '世界状态',
                环境状态: `当前时间:${time}`,
                角色状态: `主角气血:${hp}`,
                战斗状态: '非战斗',
                门派状态: '金乌寺',
                任务状态: '暂无任务',
                约定状态: '暂无约定',
                COT提示词: '思考过程',
                格式提示词: '输出格式',
                文风提示词: '古风',
                字数要求提示词: '至少2000字',
                免责声明输出提示词: '',
                输出协议提示词: '协议'
            }
        });

        const baseParams = {
            gameConfig: {
                ...默认游戏设置,
                启用前缀缓存优化: true,
                启用GPT模式: true,
                主剧情消息模式: 'GPT' as const,
                启用COT伪装注入: false
            },
            apiConfig: {
                id: 'c1',
                名称: 'test',
                供应商: 'deepseek' as const,
                baseUrl: 'https://api.deepseek.com/v1',
                apiKey: 'test',
                model: 'deepseek-chat'
            } as any,
            updatedContextHistory: [],
            updatedMemSys: { 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [], 回忆档案: [] }
        };

        const turn1 = 构建主剧情请求参数({
            ...baseParams,
            builtContext: makeBuiltContext(100, '辰时'),
            sendInput: '推开房门'
        });
        const turn2 = 构建主剧情请求参数({
            ...baseParams,
            builtContext: makeBuiltContext(85, '巳时'),
            sendInput: '走到院中'
        });

        const systemPrefix1 = turn1.orderedMessages.filter((m) => m.role === 'system').map((m) => m.content).join('\n---\n');
        const systemPrefix2 = turn2.orderedMessages.filter((m) => m.role === 'system').map((m) => m.content).join('\n---\n');

        // 静态 system 前缀必须完全一致，不含任何易变血量/时间
        expect(systemPrefix1).toBe(systemPrefix2);
        expect(systemPrefix1).not.toContain('主角气血:100');
        expect(systemPrefix1).not.toContain('当前时间:辰时');

        // 动态状态后置在末尾 user 消息中
        const dynamicEntry1 = turn1.messageEntries.find((e) => e.id === 'dynamic_turn_state');
        const dynamicEntry2 = turn2.messageEntries.find((e) => e.id === 'dynamic_turn_state');
        expect(dynamicEntry1?.role).toBe('user');
        expect(dynamicEntry1?.content).toContain('主角气血:100');
        expect(dynamicEntry2?.content).toContain('主角气血:85');
        expect(dynamicEntry2?.content).toContain('当前时间:巳时');
    });
});
