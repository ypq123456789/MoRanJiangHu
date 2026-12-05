import { describe, expect, it } from 'vitest';
import { 提取响应Token用量 } from '../services/ai/chatCompletionClient';
import { 构建主剧情请求参数 } from '../hooks/useGame/mainStoryRequest';
import { formatHistoryToScript, 提取最新历史剧情规划 } from '../hooks/useGame/historyUtils';
import { 默认游戏设置 } from '../utils/gameSettings';
import {
    分析上下文分块缓存状态,
    更新并对比上下文分块基线,
    __测试__清空上下文哈希基线
} from '../utils/promptBlockHash';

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

    it('开启前缀缓存优化后，历史剧情规划从 script 剥离并后置，保持 script 严格追加不变', () => {
        const turn1History: any[] = [
            { role: 'user', content: '推开房门', gameTime: '辰时' },
            {
                role: 'assistant',
                content: '',
                gameTime: '辰时',
                structuredResponse: {
                    logs: [{ sender: '旁白', text: '晨雾微凉。' }],
                    t_plan: '第1回合规划内容'
                }
            }
        ];
        const turn2History: any[] = [
            ...turn1History,
            { role: 'user', content: '走入庭院', gameTime: '巳时' },
            {
                role: 'assistant',
                content: '',
                gameTime: '巳时',
                structuredResponse: {
                    logs: [{ sender: '旁白', text: '石阶潮湿。' }],
                    t_plan: '第2回合规划内容'
                }
            }
        ];

        const script1 = formatHistoryToScript(turn1History, { includeLastPlan: false });
        const script2 = formatHistoryToScript(turn2History, { includeLastPlan: false });
        expect(script1).not.toContain('第1回合规划内容');
        expect(script2.startsWith(script1)).toBe(true);
        expect(提取最新历史剧情规划(turn2History)).toContain('第2回合规划内容');
        expect(提取最新历史剧情规划(turn2History)).not.toContain('第1回合规划内容');
    });

    it('支持分块短哈希对比并计算连续稳定前缀占比', () => {
        __测试__清空上下文哈希基线();
        const turn1Sections = [
            { id: 'world_prompt', content: '固定世界观', uploadTokens: 1000 },
            { id: 'rules', content: '固定规则', uploadTokens: 500 },
            { id: 'dynamic_turn_state', content: '气血:100', uploadTokens: 500 }
        ];
        const baseline = 更新并对比上下文分块基线('main', turn1Sections);
        expect(baseline.hasBaseline).toBe(false);

        const turn2Sections = [
            { id: 'world_prompt', content: '固定世界观', uploadTokens: 1000 },
            { id: 'rules', content: '固定规则', uploadTokens: 500 },
            { id: 'dynamic_turn_state', content: '气血:80', uploadTokens: 500 }
        ];
        const diff = 更新并对比上下文分块基线('main', turn2Sections);
        expect(diff.hasBaseline).toBe(true);
        expect(diff.stablePrefixCount).toBe(2);
        expect(diff.stablePrefixTokens).toBe(1500);
        expect(diff.stablePrefixPercent).toBe(75);
        expect(diff.firstChangedId).toBe('dynamic_turn_state');
        expect(diff.items.map((item) => item.status)).toEqual(['unchanged', 'unchanged', 'changed']);

        // 同回合再次打开（快照未变）仍保留本回合相比上回合的对比状态
        const reopened = 更新并对比上下文分块基线('main', turn2Sections);
        expect(reopened.stablePrefixCount).toBe(2);
        expect(reopened.items.map((item) => item.status)).toEqual(['unchanged', 'unchanged', 'changed']);

        const pureAnalysis = 分析上下文分块缓存状态(
            [...turn2Sections, { id: 'extra', content: '新增块', uploadTokens: 200 }],
            { world_prompt: diff.items[0].hash, rules: diff.items[1].hash, dynamic_turn_state: diff.items[2].hash }
        );
        expect(pureAnalysis.items[3].status).toBe('added');
    });
});
