import { describe, expect, it, vi, afterEach } from 'vitest';
import {
    构建Agent内置工具定义,
    创建Agent工具沙箱上下文,
    执行Agent工具调用
} from '../hooks/useGame/agentTools';
import {
    请求模型工具轮次,
    错误疑似不支持工具调用
} from '../services/ai/chatCompletionClient';

const 造最小状态 = () => ({
    角色: {
        姓名: '沈玄',
        境界: '炼气一层',
        当前血量: 100,
        最大血量: 100,
        当前内力: 20,
        最大内力: 20,
        当前精力: 80,
        装备: { 胸部: 'Item001' },
        金钱: { 金元宝: 0, 银子: 3, 铜钱: 100 },
        物品列表: [
            { ID: 'Item001', 名称: '布衣', 类型: '防具', 品质: '凡品', 堆叠数量: 1 },
            { ID: 'Item002', 名称: '精钢长剑', 类型: '武器', 品质: '良品', 堆叠数量: 1 }
        ],
        功法列表: [{ ID: 'KF001', 名称: '青囊吐纳诀', 类型: '内功' }]
    },
    环境: {
        时间: '1:01:01:08:00',
        大地点: '玄衡界',
        中地点: '青溟郡',
        小地点: '落枫镇',
        具体地点: '济生药舍 > 煎药小间'
    },
    社交: [
        { ID: 'npc_1', 姓名: '明心', 身份: '同门师姐', 是否在场: true, 是否队友: false, 好感度: 40 },
        { ID: 'npc_2', 姓名: '韩青', 身份: '杂役弟子', 是否在场: false, 是否已死亡: true, 当前状态: '已死亡' }
    ],
    世界: {
        地图层级: [
            { ID: 'DT-W', 名称: '玄衡界', 层级: '大地点', 人物ID列表: [] },
            { ID: 'DT-M', 名称: '青溟郡', 层级: '中地点', 父级ID: 'DT-W', 人物ID列表: [] },
            { ID: 'DT-1', 名称: '落枫镇', 层级: '小地点', 父级ID: 'DT-M', 人物ID列表: [] },
            { ID: 'DT-2', 名称: '济生药舍', 层级: '区地点', 父级ID: 'DT-1', 人物ID列表: [] },
            { ID: 'DT-3', 名称: '煎药小间', 层级: '子地点', 父级ID: 'DT-2', 人物ID列表: ['npc_1'] }
        ],
        势力列表: [{ ID: 'F0', 名称: '青囊宗', 主角声望: 20, 关系网: { F1: '友好' } }]
    },
    玩家门派: {
        名称: '青囊宗',
        玩家职位: '杂役弟子',
        玩家贡献: 30,
        重要成员: [{ 姓名: '秦清砚', 身份: '掌事师叔', 境界: '筑基初期' }]
    },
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

describe('Phase 2: Agent 工具集与自修正沙箱', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('导出 5 个完整内置工具定义', () => {
        const tools = 构建Agent内置工具定义();
        expect(tools.map((t) => t.function.name)).toEqual([
            'query_state_slice',
            'query_map_tree',
            'load_skill',
            'validate_and_apply_commands',
            'commit_story_turn'
        ]);
    });

    it('支持按需查询背包/地图树与加载预置物品 Skill', () => {
        const sandbox = 创建Agent工具沙箱上下文(造最小状态(), 造命令依赖());
        const inv = JSON.parse(执行Agent工具调用({
            id: 'c1', type: 'function',
            function: { name: 'query_state_slice', arguments: JSON.stringify({ scope: 'inventory', keyword: '剑' }) }
        }, sandbox).content);
        expect(inv.ok).toBe(true);
        expect(inv.物品.map((i: any) => i.名称)).toEqual(['精钢长剑']);

        const mapRes = JSON.parse(执行Agent工具调用({
            id: 'c2', type: 'function',
            function: { name: 'query_map_tree', arguments: '{}' }
        }, sandbox).content);
        expect(mapRes.ok).toBe(true);
        expect(mapRes.当前节点ID).toBe('DT-3');

        const skillRes = JSON.parse(执行Agent工具调用({
            id: 'c3', type: 'function',
            function: { name: 'load_skill', arguments: JSON.stringify({ skillName: 'skill_preset_items' }) }
        }, sandbox).content);
        expect(skillRes.ok).toBe(true);
        expect(skillRes.content).toContain('精钢长剑');
    });

    it('命令校验失败时返回 errors 且保持草稿原子性；修正后重试通过', () => {
        const sandbox = 创建Agent工具沙箱上下文(造最小状态(), 造命令依赖());

        const badSyntax = 执行Agent工具调用({
            id: 'c4', type: 'function',
            function: {
                name: 'validate_and_apply_commands',
                arguments: JSON.stringify({ commands: [{ action: 'bad_op', key: '角色.当前血量', value: 50 }] })
            }
        }, sandbox);
        expect(badSyntax.ok).toBe(false);
        expect((sandbox.draftState.角色 as any).当前血量).toBe(100);

        const goodCmd = 执行Agent工具调用({
            id: 'c5', type: 'function',
            function: {
                name: 'validate_and_apply_commands',
                arguments: JSON.stringify({ commands: [{ action: 'set', key: '角色.当前血量', value: 82 }] })
            }
        }, sandbox);
        expect(goodCmd.ok).toBe(true);
        expect((sandbox.draftState.角色 as any).当前血量).toBe(82);
        expect(sandbox.accumulatedCommands).toHaveLength(1);
    });

    it('commit_story_turn 拦截错误 sender 与旁白无引号口语，修正后提交成功并清洗选项书名号', () => {
        const sandbox = 创建Agent工具沙箱上下文(造最小状态(), 造命令依赖());

        const badCommit = 执行Agent工具调用({
            id: 'c6', type: 'function',
            function: {
                name: 'commit_story_turn',
                arguments: JSON.stringify({
                    logs: [
                        { sender: '旁白', text: '他娘的，这鬼天气才十月中就冷得跟腊月一样吧' }
                    ],
                    actionOptions: ['查看《精钢长剑》'],
                    shortMemory: '两人检查了屋门。'
                })
            }
        }, sandbox);
        expect(badCommit.ok).toBe(false);
        expect(sandbox.committedTurn).toBeNull();

        const fixedCommit = 执行Agent工具调用({
            id: 'c7', type: 'function',
            function: {
                name: 'commit_story_turn',
                arguments: JSON.stringify({
                    logs: [
                        { sender: '明心', text: '他娘的，这鬼天气才十月中就冷得跟腊月一样吧。' }
                    ],
                    actionOptions: ['查看《精钢长剑》'],
                    shortMemory: '明心抱怨天气寒凉。'
                })
            }
        }, sandbox);
        expect(fixedCommit.ok).toBe(true);
        expect(sandbox.committedTurn?.actionOptions).toEqual(['查看精钢长剑']);
    });

    it('请求模型工具轮次支持 SSE tool_calls 增量聚合与不支持工具错误识别', async () => {
        const sse = [
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_abc","function":{"name":"query_","arguments":"{\\"scope\\":"}}]}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"state_slice","arguments":"\\"inventory\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":20000,"completion_tokens":40,"prompt_tokens_details":{"cached_tokens":19800}}}\n\n',
            'data: [DONE]\n\n'
        ].join('');

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(sse, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' }
        })));

        const res = await 请求模型工具轮次({
            id: 'cfg1',
            名称: 'test',
            供应商: 'deepseek',
            baseUrl: 'https://api.deepseek.com/v1',
            apiKey: 'sk-test',
            model: 'deepseek-chat'
        } as any, [{ role: 'user', content: 'hi' }], {
            tools: 构建Agent内置工具定义(),
            stream: true
        });

        expect(res.toolCalls).toHaveLength(1);
        expect(res.toolCalls[0]).toEqual({
            id: 'call_abc',
            type: 'function',
            function: { name: 'query_state_slice', arguments: '{"scope":"inventory"}' }
        });
        expect(res.usage?.cacheHitRate).toBe(99);

        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
            error: { message: 'tools parameter is unsupported for this model' }
        }), { status: 400, headers: { 'Content-Type': 'application/json' } })));

        let caught: any = null;
        try {
            await 请求模型工具轮次({
                id: 'cfg1',
                名称: 'test',
                供应商: 'openai_compatible',
                baseUrl: 'https://example.com/v1',
                apiKey: 'sk-test',
                model: 'legacy-model'
            } as any, [{ role: 'user', content: 'hi' }], {
                tools: 构建Agent内置工具定义(),
                stream: false
            });
        } catch (err) {
            caught = err;
        }
        expect(错误疑似不支持工具调用(caught)).toBe(true);
    });
});
