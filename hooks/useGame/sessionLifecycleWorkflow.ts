import type {
    GameResponse,
    OpeningConfig,
    WorldGenConfig,
    角色数据结构,
    剧情规划结构,
    女主剧情规划结构,
    同人剧情规划结构,
    同人女主剧情规划结构,
    DirectorWorldBible,
    提示词结构,
    叙事状态结构
} from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { 获取主剧情接口配置, 接口配置是否可用 } from '../../utils/apiConfig';
import { 规范化游戏设置 } from '../../utils/gameSettings';
import { 获取快速重开运行时恢复参数 } from '../../utils/customNewGamePresets';
import { 写入开局失败提示, 清理开局临时历史 } from '../../utils/openingHistoryStatus';
import { 解析题材包修炼默认值 } from '../../utils/modeCultivationDefault';
import { 执行开场剧情生成工作流 } from './openingStoryWorkflow';
import type { 开局变量补写控制 } from './openingVariableRepairWorkflow';
import type { OpeningFailureRequest, OpeningFailureDecision } from '../../models/openingStageFailure';
import { 执行世界生成工作流 } from './worldGenerationWorkflow';
import { 取世界生成门派名 } from '../../utils/openingSectName';

type 快速重开模式 = 'world_only' | 'opening_only' | 'all';

type 世界生成选项 = {
    清空前端变量?: boolean;
    // [修复] 快速重开/重 roll 时置 true：先恢复开局前的提示词池/世界书基线再生成，
    // 避免沿用上一局 AI 写入的 core_world/core_realm/core_cot（状态污染）
    重开恢复基线?: boolean;
};

type 最近开局配置结构 = {
    worldConfig: WorldGenConfig;
    charData: 角色数据结构;
    openingConfig?: OpeningConfig;
    openingStreaming: boolean;
    openingExtraPrompt: string;
};

type 回合快照结构 = {
    玩家输入: string;
    游戏时间: string;
    回档前状态: {
        角色: any;
        环境: any;
        社交: any[];
        世界: any;
        战斗: any;
        玩家门派: any;
        任务列表: any[];
        约定列表: any[];
        剧情: any;
        剧情规划?: any;
        女主剧情规划?: any;
        同人剧情规划?: any;
        同人女主剧情规划?: any;
        导演圣经?: DirectorWorldBible;
        记忆系统: any;
        叙事平静值?: 叙事状态结构;
        世界大事?: string[];
    };
    回档前持久态: {
        视觉设置: any;
        场景图片档案: any;
    };
    回档前提示词池?: 提示词结构[];
    回档前世界书?: any[];
    回档前历史: any[];
};

type 会话生命周期依赖 = {
    apiConfig: any;
    gameConfig: any;
    设置游戏设置: (value: any) => void;
    memoryConfig: any;
    view: 'home' | 'game' | 'new_game';
    prompts: 提示词结构[];
    历史记录: any[];
    记忆系统: any;
    社交: any[];
    环境: any;
    角色: any;
    世界: any;
    战斗: any;
    玩家门派: any;
    任务列表: any[];
    约定列表: any[];
    剧情: any;
    剧情规划: 剧情规划结构;
    女主剧情规划?: 女主剧情规划结构;
    同人剧情规划?: 同人剧情规划结构;
    同人女主剧情规划?: 同人女主剧情规划结构;
    导演圣经?: DirectorWorldBible;
    开局配置?: OpeningConfig;
    内置提示词列表: any[];
    世界书列表: any[];
    loading: boolean;
    最近开局配置: 最近开局配置结构 | null;
    abortControllerRef: { current: AbortController | null };
    /** 会话层面重置（新游戏/快速重开/返回首页）时清掉「正文后暂停」挂起的后续步骤 */
    放弃待继续后续步骤?: () => void;
    ensurePromptsLoaded: () => Promise<提示词结构[]>;
    setView: (value: 'home' | 'game' | 'new_game') => void;
    setPrompts: (value: 提示词结构[]) => void;
    setLoading: (value: boolean) => void;
    setShowSettings: (value: boolean) => void;
    设置历史记录: (value: any) => void;
    设置最近开局配置: (value: 最近开局配置结构 | null) => void;
    清空重Roll快照: () => void;
    推入重Roll快照: (snapshot: 回合快照结构) => void;
    重置自动存档状态: () => void;
    捕获开局提示词基线: (promptPool?: 提示词结构[]) => Promise<void>;
    恢复开局提示词基线: () => Promise<{ prompts: 提示词结构[]; worldbooks: any[]; capturedAt: number } | null>;
    清除开局提示词基线: () => Promise<void>;
    删除本局开局自动存档: () => Promise<void>;
    设置角色: (value: any) => void;
    设置环境: (value: any) => void;
    设置游戏初始时间: (value: string) => void;
    设置社交: (value: any[]) => void;
    设置世界: (value: any) => void;
    设置战斗: (value: any) => void;
    设置玩家门派: (value: any) => void;
    设置任务列表: (value: any[]) => void;
    设置约定列表: (value: any[]) => void;
    设置剧情: (value: any) => void;
    设置剧情规划: (value: any) => void;
    设置女主剧情规划: (value: any) => void;
    设置同人剧情规划: (value: any) => void;
    设置同人女主剧情规划: (value: any) => void;
    设置导演圣经?: (value: DirectorWorldBible | undefined) => void;
    设置上一回合导演圣经?: (value: DirectorWorldBible | undefined) => void;
    清空场外交易暂存?: () => void;
    清空场外战果暂存?: () => void;
    更新会话代次: () => void;
    读取会话代次: () => number;
    设置开局配置: (value: OpeningConfig | undefined) => void;
    设置叙事平静值: (value: 叙事状态结构) => void;
    设置开局文章优化进度: (value: any) => void;
    设置开局主剧情进度: (value: any) => void;
    设置开局导演进度: (value: any) => void;
    设置开局变量生成进度: (value: any) => void;
    请求开局阶段失败决策: (request: OpeningFailureRequest) => Promise<OpeningFailureDecision>;
    读取开局变量模型容量?: 开局变量补写控制['getModelCapacity'];
    设置开局世界演变进度: (value: any) => void;
    设置开局规划进度: (value: any) => void;
    设置开局地图更新进度: (value: any) => void;
    worldEvents?: string[];
    setWorldEvents: (value: any[]) => void;
    应用并同步记忆系统: (memory: any, options?: { 静默总结提示?: boolean }) => void;
    清空变量生成上下文缓存: () => void;
    清空NPC生图等待队列: () => void;
    创建开场基础状态: (charData: 角色数据结构, worldConfig: WorldGenConfig, openingConfig?: OpeningConfig) => any;
    构建前端清空开场状态: (openingBase: any) => any;
    创建开场命令基态: (角色?: any) => any;
    创建开场空白环境: () => any;
    创建开场空白世界: () => any;
    创建开场空白战斗: () => any;
    创建空门派状态: () => any;
    创建开场空白剧情: () => any;
    创建空剧情规划: () => any;
    创建空记忆系统: () => any;
    应用开场基态: (openingBase: any) => void;
    追加系统消息: (content: string, options?: { position?: 'tail' | 'after_last_turn' }) => void;
    记录变量生成上下文: (params: { playerInput: string; response: any }) => void;
    performAutoSave: (snapshot?: any) => Promise<void>;
    构建系统提示词: (...args: any[]) => any;
    深拷贝: <T>(value: T) => T;
    processResponseCommands: (response: GameResponse, baseState?: any, options?: { applyState?: boolean; 补建缺失装备引用?: boolean }) => any;
    规范化环境信息: (envLike?: any) => any;
    规范化剧情状态: (raw?: any, envLike?: any) => any;
    规范化剧情规划状态: (raw?: any) => any;
    规范化女主剧情规划状态: (raw?: any) => any;
    规范化同人剧情规划状态: (raw?: any) => any;
    规范化同人女主剧情规划状态: (raw?: any) => any;
    规范化角色物品容器映射: (raw?: any, options?: any) => any;
    规范化社交列表: (raw?: any[], options?: { 合并同名?: boolean }) => any[];
    规范化世界状态: (raw?: any) => any;
    规范化战斗状态: (raw?: any) => any;
    规范化门派状态: (raw?: any) => any;
    游戏设置启用自动重试: (config?: any) => boolean;
    执行带自动重试的生成请求: <T>(params: {
        enabled: boolean;
        action: (attempt: number, lastError?: any) => Promise<T>;
        onRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
    }) => Promise<T>;
    更新流式草稿为自动重试提示: (history: any[], attempt: number, maxAttempts: number, reason: string) => any[];
    提取解析失败原始信息: (error: any) => string;
    获取原始AI消息: (rawText: string) => string;
    估算消息Token: (messages: Array<{ role?: string; content?: string; name?: string }>, model?: string) => number;
    估算AI输出Token: (rawText: string, model?: string) => number;
    计算回复耗时秒: (startedAt: number, endedAt?: number) => number;
    文章优化功能已开启: () => boolean;
    执行正文润色: (...args: any[]) => Promise<any>;
    触发新增NPC自动生图: (newNpcList: any[]) => void;
    触发主角自动生图: (player: 角色数据结构) => void;
    触发场景自动生图: (params: any) => Promise<void> | void;
    提取新增NPC列表: (beforeList: any[], afterList: any[]) => any[];
    获取当前视觉设置快照: () => any;
    获取当前场景图片档案快照: () => any;
    设置场景图片档案: (value: any) => void;
    设置角色锚点列表: (value: any[]) => void;
    设置当前角色锚点ID: (value: string) => void;
    切换生图存档作用域: () => void;
};

export const 创建会话生命周期工作流 = (deps: 会话生命周期依赖) => {
    const 清空当前存档生图隔离态 = () => {
        deps.切换生图存档作用域();
        deps.设置场景图片档案({});
        deps.设置角色锚点列表([]);
        deps.设置当前角色锚点ID('');
    };

    const handleStartNewGameWizard = () => {
        deps.更新会话代次();
        deps.放弃待继续后续步骤?.();
        deps.清空重Roll快照();
        deps.重置自动存档状态();
        清空当前存档生图隔离态();
        deps.设置最近开局配置(null);
        void deps.清除开局提示词基线();
        deps.setLoading(false);
        deps.设置环境(deps.创建开场空白环境());
        deps.设置游戏初始时间('');
        deps.设置社交([]);
        deps.设置世界(deps.创建开场空白世界());
        deps.设置战斗(deps.创建开场空白战斗());
        deps.设置玩家门派(deps.创建空门派状态());
        deps.设置任务列表([]);
        deps.设置约定列表([]);
        deps.设置剧情(deps.创建开场空白剧情());
        deps.设置剧情规划(deps.创建空剧情规划());
        deps.设置女主剧情规划(undefined);
        deps.设置同人剧情规划(undefined);
        deps.设置同人女主剧情规划(undefined);
        deps.设置导演圣经?.(undefined);
        deps.设置上一回合导演圣经?.(undefined);
        deps.清空场外交易暂存?.();
        deps.清空场外战果暂存?.();
        deps.设置开局配置(undefined);
        deps.设置叙事平静值({ 平静计数: 0, 情节事件记录: [] });
        deps.应用并同步记忆系统({ 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] }, { 静默总结提示: true });
        deps.设置历史记录([]);
        deps.清空变量生成上下文缓存();
        deps.setWorldEvents([]);
        deps.setView('new_game');
    };

    const generateOpeningStory = async (
        contextData: any,
        promptSnapshot: 提示词结构[],
        useStreaming: boolean,
        apiForOpening: 当前可用接口结构,
        options?: {
            命令基态?: any;
            开局额外要求?: string;
            开局配置?: OpeningConfig;
        }
    ) => {
        deps.设置开局文章优化进度(null);
        deps.设置开局变量生成进度(null);
        deps.设置开局导演进度(null);
        deps.设置开局世界演变进度(null);
        deps.设置开局规划进度(null);
        deps.设置开局地图更新进度(null);
        const generation = deps.读取会话代次();
        const effectivePromptSnapshot = (Array.isArray(promptSnapshot) && promptSnapshot.length > 0)
            ? promptSnapshot
            : await deps.ensurePromptsLoaded();
        if (generation !== deps.读取会话代次()) return;
        deps.推入重Roll快照({
            玩家输入: '',
            游戏时间: '',
            回档前状态: {
                角色: deps.深拷贝(contextData?.角色 || deps.角色),
                环境: deps.深拷贝(contextData?.环境 || deps.环境),
                社交: deps.深拷贝(Array.isArray(contextData?.社交) ? contextData.社交 : deps.社交),
                世界: deps.深拷贝(contextData?.世界 || deps.世界),
                战斗: deps.深拷贝(contextData?.战斗 || deps.战斗),
                玩家门派: deps.深拷贝(contextData?.玩家门派 || deps.玩家门派),
                任务列表: deps.深拷贝(Array.isArray(contextData?.任务列表) ? contextData.任务列表 : deps.任务列表),
                约定列表: deps.深拷贝(Array.isArray(contextData?.约定列表) ? contextData.约定列表 : deps.约定列表),
                剧情: deps.深拷贝(contextData?.剧情 || deps.剧情),
                剧情规划: deps.深拷贝(contextData?.剧情规划 ?? deps.剧情规划),
                女主剧情规划: deps.深拷贝(contextData?.女主剧情规划 ?? deps.女主剧情规划),
                同人剧情规划: deps.深拷贝(contextData?.同人剧情规划 ?? deps.同人剧情规划),
                同人女主剧情规划: deps.深拷贝(contextData?.同人女主剧情规划 ?? deps.同人女主剧情规划),
                导演圣经: deps.深拷贝(contextData?.导演圣经 ?? deps.导演圣经),
                世界大事: deps.深拷贝(contextData?.世界大事 ?? deps.worldEvents ?? []),
                记忆系统: deps.深拷贝(deps.记忆系统)
            },
            回档前持久态: {
                视觉设置: deps.获取当前视觉设置快照(),
                场景图片档案: deps.获取当前场景图片档案快照()
            },
            // [修复] 携带开局前的提示词池/世界书，重 roll 开局时一并回滚，
            // 防止上一局 AI 写入的 core_world/core_realm/core_cot 污染新开局
            回档前提示词池: deps.深拷贝(effectivePromptSnapshot),
            回档前世界书: deps.深拷贝(Array.isArray(deps.世界书列表) ? deps.世界书列表 : []),
            回档前历史: deps.深拷贝(清理开局临时历史(deps.历史记录 || []))
        });
        return 执行开场剧情生成工作流(
            contextData,
            effectivePromptSnapshot,
            useStreaming,
            apiForOpening,
            options,
            {
                apiConfig: deps.apiConfig,
                环境: deps.环境,
                角色: deps.角色,
                世界: deps.世界,
                战斗: deps.战斗,
                玩家门派: deps.玩家门派,
                任务列表: deps.任务列表,
                约定列表: deps.约定列表,
                剧情: deps.剧情,
                剧情规划: deps.剧情规划,
                女主剧情规划: deps.女主剧情规划,
                同人剧情规划: deps.同人剧情规划,
                同人女主剧情规划: deps.同人女主剧情规划,
                导演圣经: contextData?.导演圣经 ?? deps.导演圣经,
                社交: deps.社交,
                深拷贝: deps.深拷贝,
                gameConfig: deps.gameConfig,
                memoryConfig: deps.memoryConfig,
                builtinPromptEntries: deps.内置提示词列表,
                worldbooks: deps.世界书列表,
                abortControllerRef: deps.abortControllerRef,
                setPrompts: deps.setPrompts,
                设置历史记录: deps.设置历史记录,
                设置角色: deps.设置角色,
                设置环境: deps.设置环境,
                设置社交: deps.设置社交,
                设置世界: deps.设置世界,
                设置战斗: deps.设置战斗,
                设置剧情: deps.设置剧情,
                设置剧情规划: deps.设置剧情规划,
                设置女主剧情规划: deps.设置女主剧情规划,
                设置同人剧情规划: deps.设置同人剧情规划,
                设置同人女主剧情规划: deps.设置同人女主剧情规划,
                设置导演圣经: deps.设置导演圣经,
                设置上一回合导演圣经: deps.设置上一回合导演圣经,
                设置玩家门派: deps.设置玩家门派,
                设置任务列表: deps.设置任务列表,
                设置约定列表: deps.设置约定列表,
                设置开局文章优化进度: deps.设置开局文章优化进度,
                设置开局主剧情进度: deps.设置开局主剧情进度,
                设置开局导演进度: deps.设置开局导演进度,
                设置开局变量生成进度: deps.设置开局变量生成进度,
                请求开局阶段失败决策: deps.请求开局阶段失败决策,
                读取开局变量模型容量: deps.读取开局变量模型容量,
                设置开局世界演变进度: deps.设置开局世界演变进度,
                设置开局规划进度: deps.设置开局规划进度,
                设置开局地图更新进度: deps.设置开局地图更新进度,
                设置游戏初始时间: deps.设置游戏初始时间,
                记录变量生成上下文: deps.记录变量生成上下文,
                setWorldEvents: deps.setWorldEvents,
                应用并同步记忆系统: deps.应用并同步记忆系统,
                performAutoSave: deps.performAutoSave,
                构建系统提示词: deps.构建系统提示词,
                // 开局首轮：装备栏引用缺失物品时补建最小可用物品，避免「面板有装备、身上背包全空」。
                processResponseCommands: (response: any, baseState?: any, options?: { applyState?: boolean }) =>
                    deps.processResponseCommands(response, baseState, { ...options, 补建缺失装备引用: true }),
                规范化环境信息: deps.规范化环境信息,
                规范化剧情状态: deps.规范化剧情状态,
                规范化女主剧情规划状态: (raw: any) => deps.规范化女主剧情规划状态(raw) || ({} as 女主剧情规划结构),
                规范化角色物品容器映射: (raw?: any, options?: any) =>
                    deps.规范化角色物品容器映射(raw, { ...options, 补建缺失装备引用: true }),
                规范化社交列表: deps.规范化社交列表,
                规范化世界状态: deps.规范化世界状态,
                规范化战斗状态: deps.规范化战斗状态,
                规范化门派状态: deps.规范化门派状态,
                规范化剧情规划状态: deps.规范化剧情规划状态,
                规范化同人剧情规划状态: deps.规范化同人剧情规划状态,
                规范化同人女主剧情规划状态: deps.规范化同人女主剧情规划状态,
                游戏设置启用自动重试: deps.游戏设置启用自动重试,
                执行带自动重试的生成请求: deps.执行带自动重试的生成请求,
                更新流式草稿为自动重试提示: deps.更新流式草稿为自动重试提示,
                提取解析失败原始信息: deps.提取解析失败原始信息,
                获取原始AI消息: deps.获取原始AI消息,
                估算消息Token: deps.估算消息Token,
                估算AI输出Token: deps.估算AI输出Token,
                计算回复耗时秒: deps.计算回复耗时秒,
                文章优化功能已开启: deps.文章优化功能已开启,
                执行正文润色: deps.执行正文润色,
                触发新增NPC自动生图: deps.触发新增NPC自动生图,
                触发主角自动生图: deps.触发主角自动生图,
                触发场景自动生图: deps.触发场景自动生图,
                提取新增NPC列表: deps.提取新增NPC列表
            } as any
        );
    };

    const 开始开局生成 = () => {
        deps.更新会话代次();
        return deps.读取会话代次();
    };

    const handleGenerateWorld = async (
        worldConfig: WorldGenConfig,
        charData: 角色数据结构,
        openingConfig: OpeningConfig | undefined,
        mode: 'all' | 'step',
        _openingStreaming: boolean = true,
        openingExtraPrompt: string = '',
        options?: 世界生成选项,
        activeModuleExtraRules?: string,
        generation = 开始开局生成()
    ) => {
        // [修复] 快速重开/重 roll：先恢复开局前的提示词池/世界书基线；
        // 新鲜开局：捕获当前池作为本局基线，供后续重 roll 恢复
        const restoredBaseline = options?.重开恢复基线 ? await deps.恢复开局提示词基线() : null;
        if (generation !== deps.读取会话代次()) return;
        const promptPool = restoredBaseline
            ? restoredBaseline.prompts
            : (Array.isArray(deps.prompts) && deps.prompts.length > 0) ? deps.prompts : await deps.ensurePromptsLoaded();
        if (generation !== deps.读取会话代次()) return;
        if (!options?.重开恢复基线) {
            void deps.捕获开局提示词基线(promptPool);
        }
        deps.设置开局文章优化进度(null);
        deps.设置开局变量生成进度(null);
        deps.设置开局导演进度(null);
        deps.设置开局世界演变进度(null);
        deps.设置开局规划进度(null);
        deps.设置开局地图更新进度(null);
        if (typeof activeModuleExtraRules === 'string' && activeModuleExtraRules.trim()) {
            deps.设置游戏设置((prev: any) => ({
                ...prev,
                activeModuleExtraRules: activeModuleExtraRules.trim()
            }));
        }
        // 每次新开局换一个随机种子，门派词池名才会逐局变化（否则同一角色档永远是同一个名字）。
        // 快速重开「只重 roll 开局正文」(opening_only) 不经过这里，沿用本局种子：世界、门派都没变，名字不应跟着换。
        // 走到这里的「快速重开 all / world_only」都是重新生成世界，同样换新名。
        const 生效开局配置 = openingConfig
            ? { ...openingConfig, 开局随机种子: Math.floor(Math.random() * 2 ** 31) }
            : openingConfig;
        // 门派名在刷新种子后立刻定下来，并随开局配置透传给世界生成：
        // 世界母本生成时就知道本局门派叫什么，门派在世界观里的名字才会与实际落地的一致
        // （此前世界生成拿不到门派名，模型只能凭空另起，与开局门派数据对不上）。
        // 只算名字，不建档；建档仍在创建开局基态时完成。同一局内配置不变，重 roll 正文不会换名。
        if (生效开局配置 && charData) {
            生效开局配置.开局门派名称 = 取世界生成门派名(charData, 生效开局配置);
        }
        // 将创意工坊题材模式预设写入游戏设置（存入存档），用户后续可在游戏内设置中覆盖
        const 题材预设 = 生效开局配置?.modeRuntimeProfile;
        // 设置游戏设置是 React setState，本次开局工作流拿到的仍是闭包里的旧 deps.gameConfig。
        // 若只更新 state 而不把生效值同步传给工作流，题材包声明的修炼默认值在
        // 世界观生成 / 境界体系写入 / 开场请求这三处首次开局链路上都不生效。
        // 因此这里先在本地算出「本次开局实际生效的设置」，同时用于 state 更新与工作流入参。
        let 本次生效游戏设置 = deps.gameConfig;
        if (题材预设) {
            const 预设键值: Record<string, any> = {};
            if (typeof 题材预设.性别比例演变预设 === 'boolean') {
                预设键值.性别比例自动演变 = 题材预设.性别比例演变预设;
            }
            if (题材预设.叙事平静值配置 && typeof 题材预设.叙事平静值配置 === 'object') {
                预设键值.叙事平静值配置 = 题材预设.叙事平静值配置;
            }
            // 题材包声明的「启用修炼」此前是死字段（只影响描述文本与头像风格，从不进提示词）。
            // 此处按「默认」语义接线：仅在玩家从未手动改过该开关时写入存档设置，
            // 手动改过（启用修炼体系已手动设置 === true）则一律尊重玩家选择。
            // 快速重开/重 roll 复用 handleGenerateWorld，必须跳过，否则会抹掉玩家中途的改动。
            const 修炼默认值 = options?.重开恢复基线
                ? undefined
                : 解析题材包修炼默认值(openingConfig?.题材模式, 题材预设);
            if (修炼默认值 !== undefined) {
                预设键值.启用修炼体系 = 修炼默认值;
            }
            if (Object.keys(预设键值).length > 0) {
                const 基础设置 = deps.gameConfig;
                // 玩家手动改过修炼开关后，题材包不得再覆盖
                const 有效键值 = (修炼默认值 !== undefined && 基础设置?.启用修炼体系已手动设置 === true)
                    ? Object.fromEntries(Object.entries(预设键值).filter(([key]) => key !== '启用修炼体系'))
                    : 预设键值;
                本次生效游戏设置 = 规范化游戏设置({ ...基础设置, ...有效键值 });
                deps.设置游戏设置((prev: any) => 规范化游戏设置({ ...prev, ...有效键值 }));
            }
        }
        return 执行世界生成工作流(
            worldConfig,
            charData,
            生效开局配置,
            mode,
            true,
            openingExtraPrompt,
            options,
            {
                apiConfig: deps.apiConfig,
                gameConfig: 本次生效游戏设置,
                prompts: promptPool,
                view: deps.view,
                setView: deps.setView,
                setPrompts: deps.setPrompts,
                setLoading: deps.setLoading,
                abortControllerRef: deps.abortControllerRef,
                setShowSettings: deps.setShowSettings,
                设置导演圣经: deps.设置导演圣经,
                设置历史记录: deps.设置历史记录,
                设置开局配置: deps.设置开局配置,
                设置最近开局配置: deps.设置最近开局配置,
                清空重Roll快照: deps.清空重Roll快照,
                重置自动存档状态: deps.重置自动存档状态,
                创建开场基础状态: deps.创建开场基础状态,
                构建前端清空开场状态: deps.构建前端清空开场状态,
                应用开场基态: deps.应用开场基态,
                创建开场命令基态: deps.创建开场命令基态,
                执行开场剧情生成: generateOpeningStory,
                追加系统消息: deps.追加系统消息,
                会话仍有效: () => generation === deps.读取会话代次()
            }
        );
    };

    const handleReturnToHome = () => {
        deps.放弃待继续后续步骤?.();
        deps.更新会话代次();
        deps.清空场外交易暂存?.();
        deps.清空场外战果暂存?.();
        deps.设置上一回合导演圣经?.(undefined);
        deps.重置自动存档状态();
        deps.设置最近开局配置(null);
        void deps.清除开局提示词基线();
        deps.设置开局配置(undefined);
        deps.清空NPC生图等待队列();
        deps.setView('home');
        return true;
    };

    const handleQuickRestart = async (mode: 快速重开模式 = 'all') => {
        if (deps.loading || !deps.最近开局配置) return;
        deps.放弃待继续后续步骤?.();
        deps.清空重Roll快照();
        deps.重置自动存档状态();
        const worldConfig = deps.深拷贝(deps.最近开局配置.worldConfig);
        const charData = deps.深拷贝(deps.最近开局配置.charData);
        const openingConfig = deps.深拷贝(deps.最近开局配置.openingConfig);
        const restoredRuntime = 获取快速重开运行时恢复参数({
            openingConfig,
            openingStreaming: deps.最近开局配置.openingStreaming,
            openingExtraPrompt: deps.最近开局配置.openingExtraPrompt,
            openingExtraRequirement: openingConfig?.runtimeSnapshot?.openingExtraRequirement,
            activeModuleExtraRules: openingConfig?.runtimeSnapshot?.activeModuleExtraRules
        });
        if (openingConfig && (restoredRuntime.modeRuntimeProfile || restoredRuntime.runtimeSnapshot)) {
            if (restoredRuntime.modeRuntimeProfile) {
                openingConfig.modeRuntimeProfile = restoredRuntime.modeRuntimeProfile;
                worldConfig.modeRuntimeProfile = restoredRuntime.modeRuntimeProfile;
            }
            if (restoredRuntime.runtimeSnapshot) {
                openingConfig.runtimeSnapshot = restoredRuntime.runtimeSnapshot;
            }
        }
        const openingStreaming = restoredRuntime.openingStreaming;
        const openingExtraPrompt = restoredRuntime.openingExtraPrompt || '';
        const currentApi = 获取主剧情接口配置(deps.apiConfig);
        if (!接口配置是否可用(currentApi)) {
            deps.追加系统消息('[快速重开失败] 请先在设置中填写 API 地址/API Key，并选择主剧情使用模型。');
            deps.setShowSettings(true);
            return;
        }
        // [修复] 上一次开局的自动存档在本轮重开后即为废稿，删除以免多次 roll 的开头全部堆在存档列表里；
        // 仅删除本局开场基态之后创建的 auto 存档，历史存档不受影响；
        // 必须在 API 校验通过之后执行，否则配置不可用时会出现"存档已删但重开未开始"
        const generation = 开始开局生成();
        deps.设置历史记录(清理开局临时历史);
        await deps.删除本局开局自动存档();
        if (generation !== deps.读取会话代次()) return;
        const openingBase = deps.创建开场基础状态(charData, worldConfig, openingConfig);
        const clearedOpeningBase = deps.构建前端清空开场状态(openingBase);
        const clearedCommandBase = deps.创建开场命令基态(openingBase);
        deps.设置开局配置(openingConfig ? deps.深拷贝(openingConfig) : undefined);

        if (mode === 'opening_only') {
            // [修复] opening_only 只重 roll 剧情：必须保留世界生成阶段产出的世界/社交/门派等状态，
            // 不能套用重建基态（那会把已生成的地图、势力、世界状态一并清掉，导致新开局"选择性无视"世界设定）；
            // 仅清空历史/记忆等叙事痕迹，让新开头替换旧开头而不是叠加；
            // 图片档案与角色锚点同样保留，仅切换生图作用域以取消旧任务
            deps.切换生图存档作用域();
            deps.设置历史记录([]);
            deps.应用并同步记忆系统({ 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] }, { 静默总结提示: true });
            deps.清空变量生成上下文缓存();
            deps.setWorldEvents([]);
            if (deps.view !== 'game') {
                deps.setView('game');
            }
            const 重置为开局基线导演圣经 = (bible?: DirectorWorldBible): DirectorWorldBible | undefined => {
                if (!bible) return undefined;
                const cloned = deps.深拷贝(bible);
                cloned.当前幕次 = 1;
                if (Array.isArray(cloned.宏观分幕大纲)) {
                    cloned.宏观分幕大纲 = cloned.宏观分幕大纲.map((act, index) => ({
                        ...act,
                        当前状态: index === 0 ? '推进中' : '未开始'
                    }));
                }
                if (Array.isArray(cloned.伏笔台账)) {
                    cloned.伏笔台账 = cloned.伏笔台账.map((item) => {
                        const next = { ...item, 状态: '未埋设' as const };
                        delete next.埋设回合;
                        delete next.回收回合;
                        delete next.埋设落点描述;
                        delete next.回收落点描述;
                        return next;
                    });
                }
                if (Array.isArray(cloned.核心卡司)) {
                    cloned.核心卡司 = cloned.核心卡司.map((member) => ({
                        ...member,
                        幕后当前日程: member.幕后当前日程
                            ? { ...member.幕后当前日程, 已触发影响: [] }
                            : member.幕后当前日程
                    }));
                }
                cloned.动态轨迹记录 = [];
                delete cloned.下回合导演简报;
                return cloned;
            };
            const 重置导演圣经 = 重置为开局基线导演圣经(deps.导演圣经);
            deps.设置上一回合导演圣经?.(undefined);
            deps.清空场外交易暂存?.();
            deps.清空场外战果暂存?.();
            deps.setWorldEvents?.([]);
            const 当前状态开局上下文 = {
                角色: deps.角色,
                环境: deps.环境,
                社交: deps.社交,
                世界: deps.世界,
                战斗: deps.战斗,
                玩家门派: deps.玩家门派,
                任务列表: deps.任务列表,
                约定列表: deps.约定列表,
                剧情: deps.剧情,
                剧情规划: deps.剧情规划,
                女主剧情规划: deps.女主剧情规划,
                同人剧情规划: deps.同人剧情规划,
                同人女主剧情规划: deps.同人女主剧情规划,
                导演圣经: 重置导演圣经
            };
            deps.setLoading(true);
            try {
                // 注意：opening_only 直接用当前提示词池（含本局已生成世界），
                // 不能恢复向导期基线，否则会把本局世界冲掉
                await generateOpeningStory(
                    当前状态开局上下文,
                    deps.prompts,
                    openingStreaming,
                    currentApi,
                    { 命令基态: clearedCommandBase, 开局额外要求: openingExtraPrompt, 开局配置: openingConfig }
                );
            } catch (error: any) {
                if (generation !== deps.读取会话代次()) return;
                console.error('开局剧情重生成失败', error);
                const message = error?.message || '未知错误';
                deps.设置历史记录((prev: any) => 写入开局失败提示(prev, message, `[开局剧情重生成失败] ${message}`));
            } finally {
                if (generation === deps.读取会话代次()) deps.setLoading(false);
            }
            return;
        }

        deps.应用开场基态(clearedOpeningBase);
        if (deps.view !== 'game') {
            deps.setView('game');
        }
        // world_only / all 属于整体重建，清空图片档案与角色锚点等生图隔离态
        清空当前存档生图隔离态();

        if (mode === 'world_only') {
            await handleGenerateWorld(
                worldConfig,
                charData,
                openingConfig,
                'step',
                openingStreaming,
                openingExtraPrompt,
                { 清空前端变量: true, 重开恢复基线: true },
                restoredRuntime.activeModuleExtraRules,
                generation
            );
            return;
        }

        await handleGenerateWorld(
            worldConfig,
            charData,
            openingConfig,
            'all',
            openingStreaming,
            openingExtraPrompt,
            { 清空前端变量: true, 重开恢复基线: true },
            restoredRuntime.activeModuleExtraRules,
            generation
        );
    };

    return {
        handleStartNewGameWizard,
        generateOpeningStory,
        handleGenerateWorld,
        handleReturnToHome,
        handleQuickRestart
    };
};
