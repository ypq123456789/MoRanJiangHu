import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    准备Agent首轮消息,
    执行AgentLoop主剧情回合,
    AgentToolsUnsupportedError
} from '../hooks/useGame/agentLoopEngine';
import { 构建主剧情请求参数 } from '../hooks/useGame/mainStoryRequest';
import { 规范化游戏设置 } from '../utils/gameSettings';

const 造最小状态 = () => ({
    角色: {
        姓名: '沈玄',
        境界: '炼气一层',
        当前血量: 100,
        最大血量: 100,
        当前内力: 20,
        最大内力: 20,
        当前精力: 80,
        装备: {},
        金钱: { 金元宝: 0, 银子: 3, 铜钱: 100 },
        物品列表: [{ ID: 'Item002', 名称: '精钢长剑', 类型: '武器', 品质: '良品', 堆叠数量: 1 }],
        功法列表: [{ ID: 'KF001', 名称: '青囊吐纳诀', 类型: '内功' }]
    },
    环境: { 时间: '1:01:01:08:00', 大地点: '玄衡界', 中地点: '青溟郡', 小地点: '落枫镇', 具体地点: '济生药舍' },
    社交: [{ ID: 'npc_1', 姓名: '明心', 身份: '同门师姐', 是否在场: true, 好感度: 40 }],
    世界: { 地图层级: [], 势力列表: [] },
    玩家门派: { 名称: '青囊宗', 玩家职位: '杂役弟子', 玩家贡献: 30, 重要成员: [] },
    任务列表: [],
    约定列表: [],
    剧情: {},
    战斗: { 是否战斗中: false, 敌方: [] },
    记忆系统: { 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [], 回忆档案: [] }
} as any);

const 造命令依赖 = () => ({
    规范化环境信息: (env: any) => env,
    规范化角色物品容器映射: (role: any) => role,
    规范化社交列表: (s: any) => s,
    规范化世界状态: (w: any) => w,
    规范化战斗状态: (b: any) => b,
    规范化门派状态: (sect: any) => sect,
    规范化剧情状态: (story: any) => story,
    规范化剧情规划状态: (p: any) => p,
    规范化女主剧情规划状态: (p: any) => p,
    规范化任务列表: (t: any) => t,
    规范化约定列表: (a: any) => a,
    设置角色: () => {},
    设置环境: () => {},
    设置社交: () => {},
    设置世界: () => {},
    设置剧情: () => {},
    设置战斗: () => {},
    设置玩家门派: () => {},
    设置任务列表: () => {},
    设置约定列表: () => {},
    设置剧情规划: () => {},
    设置女主剧情规划: () => {},
    应用并同步记忆系统: () => {},
    境界配置: { levelNames: ['炼气一层', '筑基初期'] }
} as any);

const apiConfig = {
    id: 'cfg-agent',
    名称: 'DeepSeek Agent',
    供应商: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    model: 'deepseek-chat'
} as any;

describe('Phase 3: Agent Loop 主链路引擎与前缀缓存协同', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('准备Agent首轮消息会剥离 prefix:true 且重排尾部 COT assistant 使末尾为 user', () => {
        const prepared = 准备Agent首轮消息([
            { role: 'system', content: 'STATIC_SYSTEM' },
            { role: 'user', content: 'DYNAMIC_TURN_INPUT' },
            { role: 'assistant', content: 'COT_PSEUDO_THOUGHT' },
            { role: 'assistant', content: '<thinking>\n', prefix: true }
        ], 'RETRY_FIX');

        expect(prepared.map((m) => m.role)).toEqual(['system', 'assistant', 'user']);
        expect(prepared[2].content).toContain('DYNAMIC_TURN_INPUT');
        expect(prepared[2].content).toContain('RETRY_FIX');
    });

    it('启用Agent引擎模式与前缀缓存优化时会在 system 静态前缀注入 Agent 工作流规范', () => {
        const cfg = 规范化游戏设置({
            启用前缀缓存优化: true,
            启用Agent引擎模式: true
        });
        const res = 构建主剧情请求参数({
            gameConfig: cfg,
            apiConfig: { 主剧情: apiConfig } as any,
            builtContext: {
                contextPieces: {
                    叙事约束提示词: '叙事约束',
                    AI角色声明: '你是武侠旁白',
                    worldPrompt: '世界观',
                    地图建筑状态: '落枫镇',
                    同人设定摘要: '',
                    境界体系提示词: '',
                    离场NPC档案: '韩青',
                    otherPrompts: '',
                    难度设置提示词: '',
                    叙事人称提示词: '',
                    字数设置提示词: '',
                    长期记忆: '',
                    中期记忆: '',
                    剧情安排: '',
                    在场NPC档案: '明心',
                    女主剧情规划状态: '',
                    世界状态: '',
                    环境状态: '白天',
                    角色状态: 'HP:100',
                    战斗状态: '',
                    门派状态: '',
                    任务状态: '',
                    约定状态: '',
                    格式提示词: '',
                    COT提示词: ''
                },
                shortMemoryContext: '无'
            } as any,
            updatedContextHistory: [],
            updatedMemSys: { 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [], 回忆档案: [] } as any,
            sendInput: '查看长剑',
            recallTag: '',
            builtinPromptEntries: [],
            worldbooks: []
        });

        const sysIdx = res.orderedMessages.findIndex((m) => m.content.includes('Agent 引擎多步工作流规范'));
        const dynIdx = res.orderedMessages.findIndex((m) => m.content.includes('本回合实时状态快照'));
        expect(sysIdx).toBeGreaterThanOrEqual(0);
        expect(res.orderedMessages[sysIdx].role).toBe('system');
        expect(dynIdx).toBeGreaterThan(sysIdx);
    });

    it('支持多轮工具查档、命令失败自修正、对白格式自修正与 99% 前缀保持不变', async () => {
        const capturedBodies: any[] = [];
        const fetchMock = vi.fn().mockImplementation(async (_url, init) => {
            const body = JSON.parse(String(init?.body || '{}'));
            capturedBodies.push(body);
            const round = capturedBodies.length;

            if (round === 1) {
                return new Response(JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: '',
                            tool_calls: [
                                { id: 'tc1', type: 'function', function: { name: 'query_state_slice', arguments: '{"scope":"inventory"}' } },
                                { id: 'tc2', type: 'function', function: { name: 'load_skill', arguments: '{"skillName":"skill_combat_cultivation"}' } }
                            ]
                        }
                    }],
                    usage: { prompt_tokens: 18000, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 17640 } }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            if (round === 2) {
                return new Response(JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: '',
                            tool_calls: [
                                { id: 'tc3', type: 'function', function: { name: 'validate_and_apply_commands', arguments: JSON.stringify({ commands: [{ action: 'bad_op', key: '角色.当前血量', value: 78 }] }) } }
                            ]
                        }
                    }],
                    usage: { prompt_tokens: 18400, completion_tokens: 25, prompt_tokens_details: { cached_tokens: 18100 } }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            if (round === 3) {
                return new Response(JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: '',
                            tool_calls: [
                                { id: 'tc4', type: 'function', function: { name: 'validate_and_apply_commands', arguments: JSON.stringify({ commands: [{ action: 'set', key: '角色.当前血量', value: 78 }] }) } }
                            ]
                        }
                    }],
                    usage: { prompt_tokens: 18600, completion_tokens: 25, prompt_tokens_details: { cached_tokens: 18350 } }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            if (round === 4) {
                return new Response(JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: '',
                            tool_calls: [
                                {
                                    id: 'tc5',
                                    type: 'function',
                                    function: {
                                        name: 'commit_story_turn',
                                        arguments: JSON.stringify({
                                            logs: [{ sender: '旁白', text: '这把剑你可拿稳了啊' }],
                                            actionOptions: ['查看《精钢长剑》'],
                                            shortMemory: '明心提醒你握紧剑柄。'
                                        })
                                    }
                                }
                            ]
                        }
                    }],
                    usage: { prompt_tokens: 18800, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 18600 } }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            return new Response(JSON.stringify({
                choices: [{
                    message: {
                        role: 'assistant',
                        content: '',
                        tool_calls: [
                            {
                                id: 'tc6',
                                type: 'function',
                                function: {
                                    name: 'commit_story_turn',
                                    arguments: JSON.stringify({
                                        logs: [
                                            { sender: '旁白', text: '药舍炉火微摇，精钢剑身映出一线寒芒。' },
                                            { sender: '明心', text: '这把剑你可拿稳了，前路莫要大意。' }
                                        ],
                                        actionOptions: ['查看《精钢长剑》', '向明心道谢'],
                                        shortMemory: '你在药舍中收下剑柄并向明心致意。'
                                    })
                                }
                            }
                        ]
                    }
                }],
                usage: { prompt_tokens: 19000, completion_tokens: 45, prompt_tokens_details: { cached_tokens: 18810 } }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
        vi.stubGlobal('fetch', fetchMock);

        const stepEvents: string[] = [];
        const usageUpdates: any[] = [];
        const result = await 执行AgentLoop主剧情回合({
            apiConfig,
            orderedMessages: [
                { role: 'system', content: 'STATIC_WORLD_PREFIX' },
                { role: 'user', content: '你检查了一下精钢长剑。' }
            ],
            initialState: 造最小状态(),
            depsOrSimulator: 造命令依赖(),
            maxIterations: 6,
            stream: false,
            onStepProgress: (info) => stepEvents.push(info.statusText),
            onTokenUsageUpdate: (u) => usageUpdates.push(u)
        });

        expect(result.usedCommitTool).toBe(true);
        expect(result.iterations).toBe(5);
        expect(result.storyResult.response.tavern_commands).toEqual([
            { action: 'set', key: '角色.当前血量', value: 78 }
        ]);
        expect(result.storyResult.response.action_options).toEqual(['查看精钢长剑', '向明心道谢']);
        expect(result.sandbox.loadedSkills).toEqual(['skill_combat_cultivation']);
        expect(usageUpdates.at(-1)?.cacheHitRate).toBe(99);
        expect(stepEvents.length).toBeGreaterThanOrEqual(5);

        // 校验每轮的前缀（前两条消息）与前一轮完全一致（只向末尾追加消息）
        for (let i = 1; i < capturedBodies.length; i += 1) {
            const prev = capturedBodies[i - 1].messages;
            const curr = capturedBodies[i].messages;
            expect(curr.slice(0, prev.length)).toEqual(prev);
        }
    });

    it('模型直接输出正文标签时自动解析并保留前置沙箱命令；不支持 tools 时抛出降级标记', async () => {
        let count = 0;
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => {
            count += 1;
            if (count === 1) {
                return new Response(JSON.stringify({
                    choices: [{
                        message: {
                            role: 'assistant',
                            content: '',
                            tool_calls: [{ id: 'tc1', type: 'function', function: { name: 'validate_and_apply_commands', arguments: JSON.stringify({ commands: [{ action: 'set', key: '角色.当前精力', value: 70 }] }) } }]
                        }
                    }]
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            return new Response(JSON.stringify({
                choices: [{
                    message: {
                        role: 'assistant',
                        content: '<thinking>ok</thinking><正文>\n【旁白】夜风吹过药舍檐角，你缓缓收起精钢长剑。\n</正文>\n<短期记忆>你收起长剑。</短期记忆>\n<行动选项>\n推门走出药舍\n</行动选项>'
                    }
                }]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));

        const directResult = await 执行AgentLoop主剧情回合({
            apiConfig,
            orderedMessages: [{ role: 'user', content: '收剑' }],
            initialState: 造最小状态(),
            depsOrSimulator: 造命令依赖(),
            stream: false
        });
        expect(directResult.usedCommitTool).toBe(false);
        expect(directResult.storyResult.response.tavern_commands).toEqual([
            { action: 'set', key: '角色.当前精力', value: 70 }
        ]);
        expect(directResult.storyResult.response.action_options).toEqual(['推门走出药舍']);

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
            error: { message: 'tools parameter is not supported for this model' }
        }), { status: 400, headers: { 'Content-Type': 'application/json' } })));

        let err: any = null;
        try {
            await 执行AgentLoop主剧情回合({
                apiConfig,
                orderedMessages: [{ role: 'user', content: '收剑' }],
                initialState: 造最小状态(),
                depsOrSimulator: 造命令依赖(),
                stream: false
            });
        } catch (e) {
            err = e;
        }
        expect(err).toBeInstanceOf(AgentToolsUnsupportedError);
        expect(err.agentToolsUnsupported).toBe(true);
    });
});
