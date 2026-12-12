import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { 构建系统提示词 } from '../hooks/useGame/systemPromptBuilder';
import { 构建主剧情请求参数 } from '../hooks/useGame/mainStoryRequest';
import { 执行正文润色 } from '../hooks/useGame/bodyPolish';
import { 执行开场剧情生成工作流 } from '../hooks/useGame/openingStoryWorkflow';
import { naturalProseSettingsService } from '../services/naturalProseSettingsService';
import { 创建空剧情规划, 规范化剧情状态 } from '../hooks/useGame/storyState';
import { 渲染主剧情回合V2, 渲染开局回合V2 } from '../engine/storyV2/storyTurnRenderer';
import { 创建空白导演圣经, 规范化导演圣经, 将导演圣经投影为剧情规划视图 } from '../models/directorBible';
import { 构建经典剧情提示词状态 } from '../hooks/useGame/classicStoryContext';
import { 默认提示词 } from '../prompts';
import { 经典参考文风, 写作_风格 } from '../prompts/writing/style';
import { CLASSIC_NATURAL_PROSE_PROMPT } from '../prompts/writing/naturalProse';
import { 构建防全知协议 } from '../prompts/writing/antiOmniscient';
import { 构建文章优化思维链 } from '../prompts/core/cotPolish';
import { 构建默认文章优化提示词, 默认文章优化提示词 } from '../prompts/runtime/defaults';
import { 默认游戏设置 } from '../utils/gameSettings';
import { 规范化记忆配置 } from '../hooks/useGame/memoryUtils';
import { 创建默认内置提示词列表, 世界书本体槽位 } from '../utils/builtinPrompts';
import { 计算内容指纹 } from '../utils/contentFingerprint';
import { generateStoryResponse } from '../services/ai/storyTasks';
import type { 酒馆预设结构, 记忆系统结构, 游戏设置结构 } from '../types';

const input = '问渡口的船夫今日开船时辰';
const response = '<thinking>承接问话。</thinking><正文>【旁白】船夫停住手里的活，翻开船期簿。\n【船夫】“午后开船。”</正文>';
const api = {
    id: 'mock', 名称: '测试模型', 供应商: 'openai_compatible', 协议覆盖: 'openai',
    model: 'test-model', baseUrl: 'https://story.test/v1', apiKey: 'test'
} as const;
const apiSettings = {
    activeConfigId: api.id,
    configs: [api],
    功能模型占位: { 主剧情使用模型: api.model }
};
const memory: 记忆系统结构 = { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] };
const classicConfig = {
    ...默认游戏设置,
    启用2_0剧情引擎: false,
    启用女主剧情规划: false,
    启用行动选项: false,
    启用非流式输出: true,
    字数要求: 50,
    导演提示词配置: { 后续回合叙事要求: '导演独占的回合要求', 开局叙事要求: '导演独占的开局要求' }
};
const fixtureState = { 角色: { 姓名: '渡客' }, 环境: {}, 世界: {}, 剧情: {} };
const fetchMock = vi.fn<typeof fetch>();
const payload = (index = -1) => JSON.parse(String(fetchMock.mock.calls.at(index)?.[1]?.body));
const sentText = (index = -1): string => payload(index).messages.map(({ content }: { content: string }) => content).join('\n');
const 返回正文 = (body = response + '<短期记忆>午后开船。</短期记忆><命令>set 环境.小地点 = "渡口"</命令>') =>
    new Response(JSON.stringify({ choices: [{ message: { content: body }, finish_reason: 'stop' }] }));

beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => 返回正文());
    vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const requestClassic = async (
    settings: 游戏设置结构 = classicConfig,
    system: Partial<Parameters<typeof 构建系统提示词>[0]> = {},
    naturalProse = true,
    retryGuidance = ''
) => {
    const context = 构建系统提示词({
        gameConfig: settings, memoryData: memory, memoryConfig: {} as never, socialData: [],
        promptPool: 默认提示词, statePayload: fixtureState, worldEvolutionEnabled: true,
        ...system
    });
    const request = 构建主剧情请求参数({
        gameConfig: settings,
        apiConfig: apiSettings as never,
        updatedContextHistory: [],
        updatedMemSys: memory,
        sendInput: input,
        builtContext: context,
        builtinPromptEntries: system.builtinPromptEntries
    });
    const result = await generateStoryResponse('', '', '', api, undefined, undefined, request.extraPromptForService, {
        orderedMessages: request.orderedMessages,
        naturalProse: { enabled: naturalProse },
        classicNarrative: settings.启用2_0剧情引擎 === false,
        lengthRequirementPrompt: [request.tavernPresetModeEnabled ? '' : request.lengthRequirementPrompt, retryGuidance]
            .filter(Boolean).join('\n'),
        requireActionOptionsTag: false
    });
    return { context, result };
};

describe('叙事模式 HTTP 消息链', () => {
    it('新建经典存档的第零回合走传统开场、保存正文并沿用当前开局数据协议', async () => {
        const settings = { ...classicConfig, 启用修炼体系: false, 启用GPT模式: true };
        vi.spyOn(naturalProseSettingsService, 'load').mockResolvedValue({ enabled: true });
        const openingState = {
            ...fixtureState,
            环境: { 时间: '0001:01:01:08:00', 大地点: '南浦州', 具体地点: '旧渡口' },
            剧情: 规范化剧情状态(), 剧情规划: 创建空剧情规划(), 社交: []
        };
        const asObject = (value?: unknown) => value ?? {};
        const noop = () => {};
        const save = vi.fn(async () => null);
        const setBible = vi.fn();
        const builtinPromptEntries = 创建默认内置提示词列表().map(item => ({
            ...item, 启用: item.槽位ID === 世界书本体槽位.开局初始化任务_启用生存
        }));
        const deps = {
            ...openingState, gameConfig: settings, apiConfig: { 功能模型占位: {
                世界演变功能启用: false, 规划分析功能启用: false, 地图生成功能启用: false
            } }, memoryConfig: {}, worldbooks: [], builtinPromptEntries, 深拷贝: structuredClone,
            abortControllerRef: { current: null }, 设置历史记录: vi.fn(), 设置导演圣经: setBible,
            setPrompts: vi.fn(), 设置开局主剧情进度: noop, 设置开局导演进度: noop, 设置开局文章优化进度: noop,
            设置开局变量生成进度: noop, 设置开局世界演变进度: noop, 设置开局规划进度: noop, 设置开局地图更新进度: noop,
            设置角色: noop, 设置环境: noop, 设置世界: noop, 设置战斗: noop, 设置社交: noop, 设置剧情: noop, 设置剧情规划: noop,
            设置女主剧情规划: noop, 设置同人剧情规划: noop, 设置同人女主剧情规划: noop, 设置玩家门派: noop,
            设置任务列表: noop, 设置约定列表: noop, 设置游戏初始时间: noop, setWorldEvents: noop,
            应用并同步记忆系统: noop, 记录变量生成上下文: noop, 触发场景自动生图: noop,
            规范化环境信息: asObject, 规范化剧情状态, 规范化剧情规划状态: asObject, 规范化女主剧情规划状态: asObject,
            规范化同人剧情规划状态: asObject, 规范化同人女主剧情规划状态: asObject, 规范化世界状态: asObject,
            规范化门派状态: asObject, 规范化战斗状态: asObject, 规范化社交列表: () => [],
            规范化角色物品容器映射: asObject, 提取新增NPC列表: () => [],
            processResponseCommands: (_response: unknown, base: object) => ({ ...base, 社交: [] }),
            performAutoSave: save,
            游戏设置启用自动重试: () => false, 文章优化功能已开启: () => false,
            执行带自动重试的生成请求: ({ action }: { action: (attempt: number) => unknown }) => action(1),
            提取解析失败原始信息: (error: unknown) => String(error), 获取原始AI消息: (raw: string) => raw,
            估算消息Token: () => 0, 估算AI输出Token: () => 0, 计算回复耗时秒: () => 1,
            构建系统提示词: async (promptPool, memoryData, socialData, statePayload, options) => 构建系统提示词({
                promptPool, memoryData, socialData, statePayload, options, builtinPromptEntries,
                gameConfig: settings, memoryConfig: 规范化记忆配置({}), worldEvolutionEnabled: false
            })
        } satisfies Record<string, unknown>;
        await 执行开场剧情生成工作流(openingState, 默认提示词, false, api, undefined, deps as never);
        expect(sentText()).toContain('你是开局初始化执行器。');
        expect(sentText()).toContain('开局以当前场景的自然气息收束');
        expect(sentText()).toContain('场所 > 房间');
        expect(sentText()).toContain(CLASSIC_NATURAL_PROSE_PROMPT);
        expect(sentText()).not.toMatch(/山海提灯|导演独占|高张力舞台演出者/);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(setBible).not.toHaveBeenCalled();
        expect(deps.setPrompts).not.toHaveBeenCalled();
        expect(save).toHaveBeenCalledWith(expect.objectContaining({ history: [expect.objectContaining({
            structuredResponse: expect.objectContaining({ logs: expect.any(Array) })
        })] }));
    });

    it('经典正文与重试沿用历史参考、字数和镜头规则，仍解析当前命令协议', async () => {
        // 从 fc14a0d7 的 Git 对象计算，避免测试仅比较引用了同一常量的两处代码。
        expect(计算内容指纹(经典参考文风)).toBe('3046:pa3sik7tph');
        expect(计算内容指纹(CLASSIC_NATURAL_PROSE_PROMPT)).toBe('684:15e2ppbt53k');
        expect(计算内容指纹(构建防全知协议(true))).toBe('2318:z0omaw9brl');
        expect(计算内容指纹(构建文章优化思维链(true))).toBe('4822:e41ey52kzk');
        expect(计算内容指纹(构建默认文章优化提示词(true))).toBe('6074:1fndnvgav3t');
        const { result, context } = await requestClassic();
        expect(context.contextPieces.文风提示词).toBe(经典参考文风);
        expect(context.contextPieces.字数设置提示词).toContain('标签内内容必须达到50字以上。');
        expect(result.response.tavern_commands).toContainEqual({ action: 'set', key: '环境.小地点', value: '渡口' });

        await requestClassic(classicConfig, {}, true, '请重新生成本回合');
        for (const index of [0, 1]) {
            const text = sentText(index);
            expect(text).toContain(经典参考文风);
            expect(text).toContain(CLASSIC_NATURAL_PROSE_PROMPT);
            expect(text).toContain('远处镜头只写气压与传闻');
            expect(text).toContain('正文不足时继续补足环境、动作、心理、对话、NPC反应与事件承接');
            expect(text).toContain('新物品优先用带立绘的名字');
            expect(text).not.toMatch(/导演独占|山海提灯|高张力舞台演出者/);
        }
        expect(sentText(1)).toContain('请重新生成本回合');
    });

    it('切入经典时隐藏导演投影的待办，保留普通剧情、已成事实和原台账', async () => {
        const bible = 规范化导演圣经({
            下回合导演简报: { 必须守住的悬念或冲突: '必须盯住渡口私盐', 本回合舞台焦点: '跟踪戴斗笠的神秘商人' },
            伏笔台账: [{ id: 'FS-1', 表面载体: '镂空的鹤形银扣', 类型: '物件', 状态: '发酵中' }]
        });
        const originalBible = structuredClone(bible);
        const projection = 将导演圣经投影为剧情规划视图(
            bible, 规范化剧情状态(), 创建空剧情规划(), undefined, [], [], '0001:01:01:08:00'
        );
        projection.story.当前章节.当前待解问题.push('确认当天船次');
        await requestClassic(classicConfig, {
            statePayload: { ...fixtureState, 剧情: projection.story, 剧情规划: projection.storyPlan, 导演圣经: bible }
        });
        expect(sentText()).toContain('确认当天船次');
        expect(sentText()).not.toMatch(/必须盯住渡口私盐|跟踪戴斗笠的神秘商人|镂空的鹤形银扣|伏笔回收完毕/);
        expect(bible).toEqual(originalBible);
        expect(projection.storyPlan.跨章延续事项[0].标题).toContain('镂空的鹤形银扣');
    });

    it('经典预告仅改标题时保留自定义标题，导演大纲等数组仍独立过滤', () => {
        const bible = 规范化导演圣经({
            当前幕次: 1,
            宏观分幕大纲: [
                { 幕次: 1, 标题: '渡口风波', 核心矛盾: '私盐案', 主角目标与破局路径: '查清船期', 关键势力与人物: [], 当前状态: '推进中', 跃迁至下一幕条件: '登船离港' },
                { 幕次: 2, 标题: '江上夜话', 核心矛盾: '导演大纲冲突', 主角目标与破局路径: '导演大纲目标', 关键势力与人物: ['导演风险人物'], 当前状态: '未开始' }
            ]
        });
        const projection = 将导演圣经投影为剧情规划视图(
            bible, 规范化剧情状态(), 创建空剧情规划(), undefined, [], [], ''
        );
        const story = structuredClone(projection.story);
        story.下一章预告.标题 = '玩家自定义预告标题';
        const classic = 构建经典剧情提示词状态(story, projection.storyPlan, bible);
        expect(classic.story.下一章预告.标题).toBe('玩家自定义预告标题');
        expect(classic.story.下一章预告.大纲).toEqual(['', '']);
        expect(classic.story.下一章预告.进入条件).toEqual(['']);
        expect(classic.story.下一章预告.风险提示).toEqual(['']);
    });

    it('玩家修改、手动禁用和显式内置槽位覆盖均保留其原有优先级', async () => {
        const builtinPromptEntries = 创建默认内置提示词列表().map(item => ({
            ...item, 启用: item.槽位ID === 世界书本体槽位.写作文风
        }));
        const slot = builtinPromptEntries.find(item => item.槽位ID === 世界书本体槽位.写作文风)!;
        const promptPool = 默认提示词.map(item => item.id === 'write_style'
            ? { ...item, 内容: '玩家正文用词', 启用: true }
            : item.id === 'core_cot' ? { ...item, 启用: false } : item);
        const snapshot = structuredClone(promptPool);
        await requestClassic(classicConfig, { promptPool, builtinPromptEntries }, false);
        expect(sentText()).toContain('玩家正文用词');
        expect(sentText()).not.toMatch(/山海提灯|正文规划思考协议|自然文风修复协议/);
        slot.内容 = '槽位覆盖的定制文风';
        await requestClassic(classicConfig, { promptPool, builtinPromptEntries }, false);
        expect(sentText()).toContain('槽位覆盖的定制文风');
        expect(sentText()).not.toContain('玩家正文用词');
        expect(promptPool).toEqual(snapshot);
    });

    it.each([false, true])('酒馆保留内置文风=%s 时沿用各自优先级', async keepStyle => {
        const preset: 酒馆预设结构 = {
            prompts: [
                { identifier: 'worldInfoBefore', name: 'World Info', role: 'system', content: '{{worldInfoBefore}}' },
                { identifier: 'customStyle', name: '文风', role: 'system', content: '酒馆中的自定义风格' }
            ],
            prompt_order: [{ character_id: 100001, order: [
                { identifier: 'worldInfoBefore', enabled: true }, { identifier: 'customStyle', enabled: true }
            ] }]
        };
        await requestClassic({
            ...classicConfig,
            启用酒馆预设模式: true,
            酒馆预设保留内置文风: keepStyle,
            酒馆预设角色ID: 100001,
            酒馆预设: preset,
            当前酒馆预设ID: 'custom',
            酒馆预设列表: [{ id: 'custom', 名称: '测试预设', 预设: preset, 角色ID: 100001, 导入时间: 1 }]
        });
        const text = sentText();
        expect(text).toContain('酒馆中的自定义风格');
        expect(text.includes('世子很凶')).toBe(keepStyle);
        expect(text).not.toMatch(/山海提灯|最高优先级文风与防降智覆盖|导演独占/);
    });

    it.each([false, true])('经典润色与补长度（扩写=%s）沿用旧版语气及当前对白协议', async expansion => {
        fetchMock.mockImplementation(async () => 返回正文());
        const body = { logs: [{ sender: '旁白', text: '船夫停住手里的活，翻开船期簿。' }] };
        await 执行正文润色(body, response, {
            apiConfig: { ...apiSettings, 功能模型占位: { 文章优化独立模型开关: true, 文章优化使用模型: api.model, 文章优化提示词: 默认文章优化提示词 } } as never,
            gameConfig: classicConfig, prompts: 默认提示词, 环境: {} as never, 剧情: {}, 社交: [],
            战斗: {} as never, 角色: fixtureState.角色 as never, 文章优化已开启: true, 深拷贝: structuredClone
        }, { minLength: 50, allowExpansionForLength: expansion });
        expect(sentText()).toContain(构建默认文章优化提示词(true));
        expect(sentText()).toContain('段落节奏优先整理成');
        expect(sentText()).toContain('《名称》必须保留在同一句内');
        expect(sentText()).not.toMatch(/山海提灯|润色时必须守住行为逻辑|保住字数不等于保住修饰词|展开靠补充符合行为逻辑/);
    });

    it('切回导演后，新开局和主回合继续使用当前文风和各自的导演自定义', async () => {
        const state = {
            ...fixtureState, turnIndex: 1, gameInitialTime: '0001:01:01:08:00', worldPrompt: '两岸有渡口。',
            directorBible: 创建空白导演圣经(), 社交: [], 记忆系统: memory, 历史记录: [], 任务列表: [], 世界大事: []
        };
        const config = {
            gameConfig: { ...classicConfig, 启用2_0剧情引擎: true }, openingConfig: {},
            worldConfig: { worldName: '渡口' }, apiConfig: api, promptPool: 默认提示词
        };

        await 渲染开局回合V2(state as never, config as never, { stream: false });
        expect(sentText()).toContain('导演独占的开局要求');
        expect(sentText()).not.toContain('导演独占的回合要求');
        await 渲染主剧情回合V2(state as never, config as never, input, { stream: false });
        expect(sentText()).toContain('导演独占的回合要求');
        expect(sentText()).not.toContain('导演独占的开局要求');
        for (const index of [0, 1]) {
            expect(sentText(index)).toContain(写作_风格.内容.split('\n')[0]);
            expect(sentText(index)).toContain('高张力舞台演出者');
            expect(sentText(index)).not.toContain('世子很凶');
        }
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
