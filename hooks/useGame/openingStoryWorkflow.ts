import { naturalProseSettingsService } from '../../services/naturalProseSettingsService';
import { 选择经典文章优化提示词, type 正文润色选项 } from './bodyPolish';
import { 构建文章优化思维链 } from '../../prompts/core/cotPolish';
import { 补录环境所在房间, 细化环境所在房间 } from '../../utils/locationTree';
import { 同步地图节点人物列表, 自动补齐无房场所状态 } from '../../utils/mapNpcLocation';
import { 补齐开局基础衣着 } from './stateTransforms';
import { buildNpcTemplateNameContext } from '../../services/npcTemplateNameContext';
import { 校验响应未命中模板姓名黑名单 } from './sendWorkflow';
import * as textAIService from '../../services/ai/text';
import * as dbService from '../../services/dbService';
import { recordAiParseFailureDiagnostic } from '../../services/diagnosticContext';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import type {
    GameResponse,
    OpeningConfig,
    TavernCommand,
    提示词结构,
    记忆系统结构,
    聊天记录结构,
    剧情系统结构,
    剧情规划结构,
    女主剧情规划结构,
    同人剧情规划结构,
    同人女主剧情规划结构,
    DirectorWorldBible,
    环境信息结构,
    角色数据结构,
    世界数据结构,
    战斗状态结构,
    详细门派结构,
    内置提示词条目结构,
    世界书结构
} from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { 获取世界演变接口配置, 获取规划分析接口配置, 获取变量计算接口配置, 获取文章优化接口配置, 获取地图自动更新接口配置, 接口配置是否可用, 变量校准功能已启用 as 变量生成功能已启用, 省次数模式已启用, 获取省次数模式接口配置 } from '../../utils/apiConfig';
import { 构建省次数附加输出协议, 提取省次数分节, 过滤省次数流式草稿, type 省次数环节 } from '../../utils/singleCallMode';
import { 核心_开局思维链, 获取开局思维链提示词 } from '../../prompts/core/cotOpening';
import { 核心_境界体系 } from '../../prompts/core/realm';
import { 获取开场初始化任务提示词 } from '../../prompts/runtime/opening';
import { 构建开局配置提示词 } from '../../prompts/runtime/openingConfig';
import { 构建同人运行时提示词包, 校验境界体系提示词完整性 } from '../../prompts/runtime/fandom';
import { 数值_世界演化 } from '../../prompts/stats/world';
import { 构建字数要求提示词 } from '../../prompts/runtime/protocolDirectives';
import { 构建剧情风格助手提示词 } from '../../prompts/runtime/storyStyles';
import { 构建真实世界模式提示词 } from '../../prompts/runtime/realWorldMode';
import { 构建运行时额外提示词 } from '../../prompts/runtime/nsfw';
import { 获取DeepSeek主剧情兼容提示词 } from '../../prompts/runtime/deepseekMode';
import { 获取GLM主剧情兼容提示词 } from '../../prompts/runtime/glmMode';
import { 包装繁体任务提示, 获取繁体输出指令 } from '../../utils/traditionalChinese';
import { 修补开局角色姓名占位 } from '../../utils/openingProtagonistName';
import { 提取叙事约束块, 是否有叙事约束 } from '../../utils/narrativeConstraint';
import { 构建标签缺失补充提示 } from '../../utils/parseErrorHints';
import { 构建世界演变COT提示词, 世界演变COT伪装历史消息提示词 } from '../../prompts/runtime/worldEvolutionCot';
import { 构建开局世界演变初始化上下文, 开局世界演变初始化附加提示词 } from '../../prompts/runtime/openingWorldEvolutionInit';
import {
    构建开局规划初始化审计重点,
    构建开局规划初始化正文上下文,
    开局规划初始化附加提示词
} from '../../prompts/runtime/openingPlanningInit';
import { 构建规划性别比例约束摘要 } from '../../prompts/runtime/planningAnalysis';
import { 解析当前有效性别比例 } from '../../utils/genderRatioUtils';
import {
    构建开局变量生成附加提示词,
    构建开局变量生成审计重点
} from '../../prompts/runtime/openingVariableGenerationInit';
import { 规范化游戏设置 } from '../../utils/gameSettings';
import { 获取游玩请求超时毫秒 } from '../../utils/gameRequestTimeouts';
import { 设置键 } from '../../utils/settingsSchema';
import {
    世界书本体槽位,
    构建世界书注入文本
} from '../../utils/worldbook';
import { 获取内置提示词槽位内容, 获取剧情风格内置槽位 } from '../../utils/builtinPrompts';
import {
    构建COT伪装提示词,
    构建酒馆预设消息链,
    酒馆预设模式可用,
    type 酒馆上下文结构
} from './promptRuntime';
import { 提取响应规划文本 } from './thinkingContext';
import { 环境时间转标准串 } from './timeUtils';
import { 规范化记忆系统, 规范化记忆配置, 构建即时记忆条目, 构建短期记忆条目, 写入四段记忆 } from './memoryUtils';
import { 构建世界演变上下文文本, 规范化世界演变命令列表, 整理客户可见世界大事 } from './worldEvolutionUtils';
import { 获取开局小说拆分注入文本, 获取激活小说拆分注入文本 } from '../../services/novelDecompositionInjection';
import { 同步剧情小说分解时间校准 } from '../../services/novelDecompositionCalibration';
import { 按功能开关过滤提示词内容, 裁剪修炼体系上下文数据 } from '../../utils/promptFeatureToggles';
import { 执行变量模型校准工作流, type 变量模型校准结果 } from './variableModelWorkflow';
import type { 开局变量补写控制, 重试开局变量补写, 重新生成开局变量 } from './openingVariableRepairWorkflow';
import type { OpeningStageId, OpeningFailureRequest, OpeningFailureDecision } from '../../models/openingStageFailure';
import { 合并变量校准结果到响应 as 合并变量生成结果到响应 } from './variableCalibrationMerge';
import { 保护开局生成门派状态 } from './storyState';
import { 修复开局伙伴社交列表 } from '../../utils/openingCompanion';
import { 写入开局失败提示, 清理开局临时历史 } from '../../utils/openingHistoryStatus';
import { 补录公开局外人物 } from '../../utils/publicOffscreenNpcs';
import { 同步在场NPC当前位置, 同步当前视角在场状态, type 响应命令处理诊断 } from './responseCommandProcessor';
import { 生成地图更新 } from './mapUpdateWorkflow';
import { 执行带完整性校验的请求 } from './streamIntegrity';
import { 渲染开局回合V2 } from '../../engine/storyV2/storyTurnRenderer';
import { 执行导演后处理V2 } from '../../engine/storyV2/directorPostTurn';
import { 提取2_0流式正文预览, 从状态构建2_0导演圣经 } from '../../engine/storyV2/legacySaveBridge';
import { 规范化导演圣经 } from '../../models/directorBible';
import type { StoryV2Config, StoryV2EngineState } from '../../engine/storyV2/types';

const 开局规划分析请求超时毫秒 = 90000;
const 开场剧情慢首包提示毫秒 = 10000;
const 开场剧情首次流式响应超时毫秒 = 240000;

export const 安全触发开局主角自动生图 = async (
    trigger: ((player: 角色数据结构) => void | Promise<unknown>) | undefined,
    player: 角色数据结构,
    label: string = '主角开局生图触发'
): Promise<boolean> => {
    if (typeof trigger !== 'function') return false;
    try {
        await trigger(player);
        return true;
    } catch (error: any) {
        recordDiagnosticLog('warn', [`${label}失败`, {
            stage: 'opening_player_auto_image',
            message: error?.message || '',
            stack: typeof error?.stack === 'string' ? error.stack : undefined
        }]);
        console.warn(`${label}失败，已保持开局流程继续`, error);
        return false;
    }
};
/**
 * 开局命令处理完成后的主角姓名修补与角色状态写回。
 *
 * 背景：processResponseCommands（applyState 默认开启）在应用 tavern_commands 时会把 AI
 * 返回的角色（可能含「未命名」「未知角色」等占位姓名）写入前端角色状态；因此必须在姓名修补
 * 完成**之后**无条件再次写回角色状态——即使本回合存在 tavern_commands（工作流里该路径会
 * 跳过其余字段的整体写回块）也不能漏掉角色，否则界面会残留占位姓名（玩家反馈三）。
 *
 * 注意：修补仅在 AI 姓名确实是占位符时发生，绝不覆盖 AI 给出的具体名字。
 *
 * @returns 修补后的开场状态（其 角色 已带玩家姓名，调用方可直接用于自动存档等下游）。
 */
export const 修补并回写开局主角角色 = (
    openingStateAfterCommands: 开场命令基态,
    fallbackRole: any,
    deps: Pick<开场剧情生成依赖, '设置角色' | '规范化角色物品容器映射'>,
    options?: {
        启用饱腹口渴系统?: boolean;
        题材模式?: unknown;
    }
): 开场命令基态 => {
    修补开局角色姓名占位(openingStateAfterCommands.角色, fallbackRole);
    // 全部开局阶段（主剧情 / 变量生成 / 世界 / 规划 / 地图）此时才落盘完毕，衣着保险只能放在这里：
    // 提前到 AI 数据落地之前会先占住槽位，把 AI 生成的衣物挤成背包里的重复件。
    补齐开局基础衣着(openingStateAfterCommands.角色, { 题材模式: options?.题材模式 });
    deps.设置角色(deps.规范化角色物品容器映射(openingStateAfterCommands.角色, {
        启用饱腹口渴系统: options?.启用饱腹口渴系统,
        题材模式: options?.题材模式
    }));
    return openingStateAfterCommands;
};

const 开场剧情流式空闲超时毫秒 = 90000;
const 开场剧情默认最大输出Token = 32768;

type 开场命令基态 = {
    角色: 角色数据结构;
    环境: 环境信息结构;
    社交: any[];
    世界: 世界数据结构;
    战斗: 战斗状态结构;
    玩家门派: 详细门派结构;
    任务列表: any[];
    约定列表: any[];
    剧情: 剧情系统结构;
    剧情规划: 剧情规划结构;
    女主剧情规划?: 女主剧情规划结构;
    同人剧情规划?: 同人剧情规划结构;
    同人女主剧情规划?: 同人女主剧情规划结构;
};

const 补全开场剧情默认输出预算 = (apiConfig: 当前可用接口结构): 当前可用接口结构 => {
    const configured = Number(apiConfig?.maxTokens);
    if (Number.isFinite(configured) && configured > 0) return apiConfig;
    return {
        ...apiConfig,
        maxTokens: 开场剧情默认最大输出Token
    };
};

const 读取接口主机 = (baseUrl?: string): string => {
    const raw = typeof baseUrl === 'string' ? baseUrl.trim() : '';
    if (!raw) return '';
    try {
        return new URL(raw).host;
    } catch {
        return raw.replace(/^https?:\/\//i, '').split('/')[0] || raw.slice(0, 120);
    }
};

const 构建开局自动重试格式提示 = (attempt: number, lastError?: any): string => {
    if (attempt <= 1) return '';
    const reason = String(lastError?.parseDetail || lastError?.message || '上一版开局响应标签不完整').trim();
    return [
        '【开局自动重试格式修正】',
        `上一版被拒绝原因：${reason}`,
        '请完整重新生成第0回合，不要只输出补丁。',
        '硬性要求：顶层标签必须按顺序完整闭合：<thinking>...</thinking>、<正文>...</正文>、<短期记忆>...</短期记忆>、<变量规划>...</变量规划>；如启用行动选项，再输出完整 <行动选项>...</行动选项>。',
        '如果接近输出预算，优先结束当前段落并闭合所有已打开标签；不要继续扩写 Step、变量规划或说明导致尾部截断。',
        '正文仍必须遵守：每行只能是【旁白】、【角色名】或【判定】正文单位，角色台词必须用【角色名】。',
        '【角色名】只能是真实人物/NPC/临时龙套名；双手、指尖、眼睛、嘴唇、长剑、茶盏、衣袖、声音、气息、灵气、剑光等身体部位、物件或抽象对象必须写入【旁白】。'
    ].join('\n');
};

const 追加开局自动重试消息 = (
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string; prefix?: boolean }>,
    retryPrompt: string
): Array<{ role: 'system' | 'user' | 'assistant'; content: string; prefix?: boolean }> => {
    const prompt = retryPrompt.trim();
    if (!prompt) return messages;
    const retryMessage = { role: 'user' as const, content: prompt };
    const tail = messages[messages.length - 1];
    if (tail?.prefix === true) {
        return [...messages.slice(0, -1), retryMessage, tail];
    }
    return [...messages, retryMessage];
};

type 自动存档快照结构 = {
    history?: 聊天记录结构[];
    role?: 角色数据结构;
    env?: 环境信息结构;
    social?: any[];
    world?: 世界数据结构;
    battle?: 战斗状态结构;
    sect?: 详细门派结构;
    tasks?: any[];
    agreements?: any[];
    story?: 剧情系统结构;
    storyPlan?: 剧情规划结构;
    heroinePlan?: 女主剧情规划结构;
    fandomStoryPlan?: 同人剧情规划结构;
    fandomHeroinePlan?: 同人女主剧情规划结构;
    directorBible?: DirectorWorldBible;
    lastTurnDirectorBible?: DirectorWorldBible;
    worldEvents?: string[];
    场外对话?: any[];
    场外交易暂存?: any[];
    场外战果暂存?: any[];
    memory?: 记忆系统结构;
    openingConfig?: OpeningConfig;
    force?: boolean;
};

type 开场剧情生成依赖 = {
    apiConfig: any;
    环境: 环境信息结构;
    角色: 角色数据结构;
    世界: 世界数据结构;
    战斗: 战斗状态结构;
    玩家门派: 详细门派结构;
    任务列表: any[];
    约定列表: any[];
    剧情: 剧情系统结构;
    剧情规划: 剧情规划结构;
    女主剧情规划?: 女主剧情规划结构;
    同人剧情规划?: 同人剧情规划结构;
    同人女主剧情规划?: 同人女主剧情规划结构;
    导演圣经?: DirectorWorldBible;
    社交?: any[];
    深拷贝?: <T>(value: T) => T;
    gameConfig: any;
    memoryConfig: any;
    builtinPromptEntries: 内置提示词条目结构[];
    worldbooks: 世界书结构[];
    abortControllerRef: { current: AbortController | null };
    setPrompts: (value: 提示词结构[]) => void;
    设置历史记录: (value: 聊天记录结构[] | ((prev: 聊天记录结构[]) => 聊天记录结构[])) => void;
    设置角色: (value: 角色数据结构) => void;
    设置环境: (value: 环境信息结构) => void;
    设置社交: (value: any[]) => void;
    设置世界: (value: 世界数据结构) => void;
    设置战斗: (value: 战斗状态结构) => void;
    设置剧情: (value: 剧情系统结构) => void;
    设置剧情规划: (value: 剧情规划结构) => void;
    设置女主剧情规划: (value: 女主剧情规划结构) => void;
    设置同人剧情规划: (value: 同人剧情规划结构 | undefined) => void;
    设置同人女主剧情规划: (value: 同人女主剧情规划结构 | undefined) => void;
    设置导演圣经?: (value: DirectorWorldBible | undefined) => void;
    设置上一回合导演圣经?: (value: DirectorWorldBible | undefined) => void;
    设置玩家门派: (value: 详细门派结构) => void;
    设置任务列表: (value: any[]) => void;
    设置约定列表: (value: any[]) => void;
    设置开局文章优化进度: (value: any) => void;
    设置开局主剧情进度: (value: any) => void;
    设置开局导演进度: (value: any) => void;
    设置开局变量生成进度: (value: any) => void;
    请求开局阶段失败决策: (request: OpeningFailureRequest) => Promise<OpeningFailureDecision>;
    读取开局变量模型容量?: 开局变量补写控制['getModelCapacity'];
    设置开局世界演变进度: (value: any) => void;
    设置开局规划进度: (value: any) => void;
    设置开局地图更新进度: (value: any) => void;
    设置游戏初始时间: (value: string) => void;
    记录变量生成上下文: (params: {
        playerInput: string;
        response: GameResponse;
    }) => void;
    setWorldEvents: (value: string[]) => void;
    应用并同步记忆系统: (memory: 记忆系统结构) => void;
    performAutoSave: (snapshot?: 自动存档快照结构) => Promise<void>;
    构建系统提示词: (promptPool: 提示词结构[], memoryData: 记忆系统结构, socialData: any[], statePayload: any, options?: any) => Promise<酒馆上下文结构 & {
        contextPieces: 酒馆上下文结构['contextPieces'] & {
            AI角色声明?: string;
            输出协议提示词?: string;
            字数要求提示词?: string;
            免责声明输出提示词?: string;
        };
    }> | (酒馆上下文结构 & {
        contextPieces: 酒馆上下文结构['contextPieces'] & {
            AI角色声明?: string;
            输出协议提示词?: string;
            字数要求提示词?: string;
            免责声明输出提示词?: string;
        };
    });
    processResponseCommands: (response: GameResponse, baseState?: 开场命令基态, options?: {
        applyState?: boolean;
        补建缺失装备引用?: boolean;
        executionMode?: 'opening-validation';
        onCommandDiagnostic?: (diagnostic: 响应命令处理诊断) => void;
    }) => 开场命令基态;
    规范化环境信息: (envLike?: any) => 环境信息结构;
    规范化剧情状态: (raw?: any, envLike?: any) => 剧情系统结构;
    规范化剧情规划状态: (raw?: any) => 剧情规划结构;
    规范化女主剧情规划状态: (raw?: any) => 女主剧情规划结构;
    规范化同人剧情规划状态: (raw?: any) => 同人剧情规划结构 | undefined;
    规范化同人女主剧情规划状态: (raw?: any) => 同人女主剧情规划结构 | undefined;
    规范化角色物品容器映射: (raw?: any, options?: { 启用饱腹口渴系统?: boolean; 题材模式?: unknown; 补建缺失装备引用?: boolean }) => 角色数据结构;
    规范化社交列表: (raw?: any[], options?: { 合并同名?: boolean }) => any[];
    规范化世界状态: (raw?: any) => 世界数据结构;
    规范化战斗状态: (raw?: any) => 战斗状态结构;
    规范化门派状态: (raw?: any) => 详细门派结构;
    游戏设置启用自动重试: (config: any) => boolean;
    执行带自动重试的生成请求: <T>(params: {
        enabled: boolean;
        onRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
        action: (attempt: number, lastError?: any) => Promise<T>;
    }) => Promise<T>;
    更新流式草稿为自动重试提示: (history: 聊天记录结构[], attempt: number, maxAttempts: number, reason: string) => 聊天记录结构[];
    提取解析失败原始信息: (error: any) => string;
    获取原始AI消息: (raw: string) => string;
    估算消息Token: (messages: Array<{ role?: string; content?: string; name?: string }>, model?: string) => number;
    估算AI输出Token: (text: string, model?: string) => number;
    计算回复耗时秒: (startedAt: number, finishedAt?: number) => number;
    文章优化功能已开启: () => boolean;
    执行正文润色: (
        response: GameResponse,
        rawSource: string,
        options?: 正文润色选项
    ) => Promise<{ applied: boolean; response: GameResponse; error?: string; rawText?: string }>;
    触发新增NPC自动生图: (npcs: any[]) => void;
    触发主角自动生图?: (player: 角色数据结构) => void | Promise<unknown>;
    触发场景自动生图: (params: {
        response: GameResponse;
        bodyText?: string;
        env?: any;
        turnNumber?: number;
        playerInput?: string;
        source?: 'auto' | 'manual';
        autoApply?: boolean;
    }) => void;
    提取新增NPC列表: (beforeList: any[], afterList: any[]) => any[];
};

export const 构建开局角色建档摘要 = (
    roleData: any,
    options?: { cultivationSystemEnabled?: boolean }
): string => {
    const 启用修炼体系 = options?.cultivationSystemEnabled !== false;
    const 纯文本 = (value: unknown, fallback = '未提供'): string => {
        if (typeof value !== 'string') return fallback;
        const trimmed = value.trim();
        return trimmed || fallback;
    };
    const 数值文本 = (value: unknown, fallback = '未提供'): string => (
        typeof value === 'number' && Number.isFinite(value) ? String(value) : fallback
    );
    const 天赋列表 = Array.isArray(roleData?.天赋列表)
        ? roleData.天赋列表
            .map((item: any, index: number) => {
                const 名称 = 纯文本(item?.名称, '未提供');
                const 描述 = 纯文本(item?.描述, '未提供');
                const 效果 = 纯文本(item?.效果, '未提供');
                return `[${index}] 名称：${名称}｜描述：${描述}｜效果：${效果}`;
            })
            .filter(Boolean)
            .join('\n')
        : '';
    const 背景名称 = 纯文本(roleData?.出身背景?.名称);
    const 背景描述 = 纯文本(roleData?.出身背景?.描述);
    const 背景效果 = 纯文本(roleData?.出身背景?.效果);
    const 背景初始物品清单 = Array.isArray(roleData?.出身背景?.初始物品)
        ? roleData.出身背景.初始物品
            .map((entry: any) => {
                const name = 纯文本(entry?.名称, '');
                if (!name) return '';
                const count = typeof entry?.数量 === 'number' && entry.数量 > 0 ? entry.数量 : 1;
                const desc = 纯文本(entry?.描述, '');
                return `${name}x${count}${desc ? `（${desc}）` : ''}`;
            })
            .filter(Boolean)
            .join('、')
        : '';
    const 背景开局货币清单 = Array.isArray(roleData?.出身背景?.开局货币)
        ? roleData.出身背景.开局货币
            .map((entry: any) => {
                const tierOrName = 纯文本(entry?.单位 || entry?.名称 || entry?.分类, '');
                const amount = typeof entry?.数量 === 'number' && entry.数量 > 0 ? entry.数量 : 0;
                return tierOrName && amount > 0 ? `${amount}${tierOrName}` : '';
            })
            .filter(Boolean)
            .join('、')
        : '';
    return [
        '【主角建档信息】',
        `- 主角姓名：${纯文本(roleData?.姓名)}`,
        `- 性别：${纯文本(roleData?.性别)}`,
        `- 年龄：${数值文本(roleData?.年龄)}`,
        `- 出生日期：${纯文本(roleData?.出生日期)}`,
        `- 外貌：${纯文本(roleData?.外貌)}`,
        `- 性格：${纯文本(roleData?.性格)}`,
        `- 称号：${纯文本(roleData?.称号)}`,
        ...(启用修炼体系 ? [`- 初始境界：${纯文本(roleData?.境界)}`] : []),
        `- 六维：力量 ${数值文本(roleData?.力量)} / 敏捷 ${数值文本(roleData?.敏捷)} / 体质 ${数值文本(roleData?.体质)} / 根骨 ${数值文本(roleData?.根骨)} / 悟性 ${数值文本(roleData?.悟性)} / 福源 ${数值文本(roleData?.福源)}`,
        `- 天赋数量：${Array.isArray(roleData?.天赋列表) ? roleData.天赋列表.length : 0}`,
        天赋列表 ? `- 天赋详情：\n${天赋列表}` : '- 天赋详情：无',
        `- 出身背景名称：${背景名称}`,
        `- 出身背景描述：${背景描述}`,
        `- 出身背景效果：${背景效果}`,
        ...(背景初始物品清单 ? [`- 出身背景必投初始物品（已按背景落入 角色.物品列表，以 bg_item_ 开头，严禁重复发放/重复 push）：${背景初始物品清单}`] : []),
        ...(背景开局货币清单 ? [`- 出身背景开局货币（已按背景发放，勿重复追加）：${背景开局货币清单}`] : []),
        `- 当前所属门派ID：${纯文本(roleData?.所属门派ID)}`,
        '- 穿着指导：主角的服装必须与性别、外貌、性格一致。扶她角色不得穿完全遮蔽下体的裤子，应选择裙装或能体现其性别特征的服饰；男娘角色同样应穿符合其性别表达的服装。AI 不得默认给所有角色套男装。',
        '以上建档硬字段（姓名、性别、年龄、出生日期、称号、六维）与「出身背景必投初始物品 / 出身背景开局货币」已由系统直接落地，你只需要知道这些值，正文与 `<变量规划>` 必须与之一致，不要在变量规划或命令里重写它们（建档留空/「未设定」的字段才可补全）；外貌、性格可润色但不得与建档矛盾，天赋与出身背景以玩家原文为准、只补空。其余关系与前台变量仍须在 `<变量规划>` 中落成完整说明；若需细化已有背景物品（如旧储物袋、残卷）的类型、价值、耐久或词条，只能就地更新现有条目并沿用原 ID，严禁新造同名第二件。',
        '若建档已给出天赋或出身背景的 名称/描述/效果，生成开局时必须按原文完整承接，不得省略、压缩成只剩名称，或擅自改写其语义。',
        '若以上建档文本（出身背景、天赋、称号）或标记为 `【开局额外约束】`、`【开局额外要求】` 的内容中已写明主角的门派/组织归属，第0回合必须按该描述初始化 `玩家门派`，不得另行随机生成新组织或改写归属。'
    ].join('\n');
};

const 构建开局伙伴建档摘要 = (
    openingConfig?: OpeningConfig,
    options?: { cultivationSystemEnabled?: boolean }
): string => {
    const partners = (Array.isArray(openingConfig?.初始伙伴列表) && openingConfig.初始伙伴列表.length > 0
        ? openingConfig.初始伙伴列表
        : (openingConfig?.初始伙伴 ? [openingConfig.初始伙伴] : [])
    ).filter((partner) => partner && partner.enabled !== false && typeof partner.姓名 === 'string' && partner.姓名.trim());
    if (partners.length <= 0) return '';
    const 启用修炼体系 = options?.cultivationSystemEnabled !== false;
    const 纯文本 = (value: unknown, fallback = '未提供'): string => {
        if (typeof value !== 'string') return fallback;
        const trimmed = value.trim();
        return trimmed || fallback;
    };
    const 数值文本 = (value: unknown, fallback = '未提供'): string => (
        typeof value === 'number' && Number.isFinite(value) ? String(value) : fallback
    );
    const blocks = partners.map((partner, partnerIndex) => {
        const 天赋列表 = Array.isArray(partner.天赋列表)
            ? partner.天赋列表
                .map((item: any, index: number) => {
                    const 名称 = 纯文本(item?.名称, '未提供');
                    const 描述 = 纯文本(item?.描述, '未提供');
                    const 效果 = 纯文本(item?.效果, '未提供');
                    return `[${index}] 名称：${名称}｜描述：${描述}｜效果：${效果}`;
                })
                .filter(Boolean)
                .join('\n')
            : '';
        return [
            `【开局同伴 ${partnerIndex + 1}】`,
            `- 同伴姓名：${纯文本(partner.姓名)}`,
            `- 【姓名硬约束】该同伴的正式姓名只能是「${纯文本(partner.姓名)}」；不得改名、另起名、用近义名、用默认女主名替代，也不得把同一同伴拆成另一个姓名的 NPC。`,
            `- 性别：${纯文本(partner.性别)}`,
            `- 年龄：${数值文本(partner.年龄)}`,
            `- 出生日期：${数值文本(partner.出生月)}月${数值文本(partner.出生日)}日`,
            `- 与主角关系：${纯文本(partner.关系)}`,
            `- 外貌：${纯文本(partner.外貌)}`,
            `- 性格：${纯文本(partner.性格)}`,
            ...(启用修炼体系 ? ['- 初始境界：按同一难度和世界观合理推导，不得强行高于主角一个大阶。'] : []),
            `- 六维：力量 ${数值文本(partner.属性?.力量)} / 敏捷 ${数值文本(partner.属性?.敏捷)} / 体质 ${数值文本(partner.属性?.体质)} / 根骨 ${数值文本(partner.属性?.根骨)} / 悟性 ${数值文本(partner.属性?.悟性)} / 福源 ${数值文本(partner.属性?.福源)}`,
            `- 出身背景名称：${纯文本(partner.背景名称)}`,
            `- 出身背景描述：${纯文本(partner.背景描述)}`,
            `- 出身背景效果：${纯文本(partner.背景效果)}`,
            `- 天赋数量：${Array.isArray(partner.天赋列表) ? partner.天赋列表.length : 0}`,
            天赋列表 ? `- 天赋详情：\n${天赋列表}` : '- 天赋详情：无',
            `- 备注：${纯文本(partner.备注, '无')}`,
            '如果本段同伴建档信息启用，开局必须把该同伴作为第0回合已成立、可在第1回合直接互动的主要 NPC 写入 `<变量规划>` 的 `社交` 初始化内容。',
            `写入 \`社交\` 时，\`社交[i].姓名\` 必须严格等于「${纯文本(partner.姓名)}」；如果正文需要称呼或化名，只能写入“曾用名/对主角称呼/称呼类字段”，不能覆盖正式姓名。`,
            `该同伴在 \`社交\` 数组中的条目必须设置 \`是否队友\`=true（与主角同行的同伴关系，区别于普通路人 NPC），不得省略该字段或写成 false。`
        ].join('\n');
    });
    return [
        `【开局同伴建档信息｜共 ${partners.length} 人】`,
        ...blocks,
        '每一名开局同伴都应与主角同场或有明确同行/汇合状态；必须包含完整 NPC 最小档案、是否主要角色=true、是否队友=true、是否在场、位置、记忆、天赋列表、出身背景、技艺、战斗数值与七部位状态。'
    ].join('\n\n');
};

const 提取响应完整正文文本 = (response?: GameResponse): string => {
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    return logs
        .map((item) => `${item?.sender || '旁白'}：${item?.text || ''}`.trim())
        .filter(Boolean)
        .join('\n')
        .trim();
};

const 格式化命令展示路径 = (key: string): string => key.replace(/^gameState\./, '');

const 序列化命令文本 = (cmd: TavernCommand): string => {
    const action = typeof cmd?.action === 'string' ? cmd.action : 'set';
    const key = 格式化命令展示路径(typeof cmd?.key === 'string' ? cmd.key : '');
    if (action === 'delete') return `${action} ${key}`;
    try {
        return `${action} ${key} = ${JSON.stringify(cmd?.value ?? null)}`;
    } catch {
        return `${action} ${key} = ${String(cmd?.value ?? null)}`;
    }
};

const 构建带索引命令文本 = (commands: TavernCommand[], startIndex = 1): string[] => (
    (Array.isArray(commands) ? commands : [])
        .map((cmd, index) => {
            const text = 序列化命令文本(cmd);
            return text.trim() ? `[#${startIndex + index}] ${text}` : '';
        })
        .filter(Boolean)
);

const 过滤规划补丁命令 = (commands: TavernCommand[] | undefined, targets: string[]): TavernCommand[] => (
    (Array.isArray(commands) ? commands : []).filter((cmd) => {
        const key = 格式化命令展示路径(typeof cmd?.key === 'string' ? cmd.key.trim() : '');
        return targets.some((target) => key === target || key.startsWith(`${target}.`));
    })
);

const 创建开局规划超时错误 = (timeoutMs = 开局规划分析请求超时毫秒): Error => {
    const error = new Error(`开局规划分析请求超时（${Math.max(1, Math.ceil(timeoutMs / 1000))} 秒）`);
    error.name = 'TimeoutError';
    return error;
};

const 创建开场剧情流式超时错误 = (label: string, timeoutMs: number): Error => {
    const error = new Error(`开场剧情${label}（${Math.max(1, Math.ceil(timeoutMs / 1000))} 秒无新数据）`);
    error.name = 'TimeoutError';
    return error;
};

const 执行开场剧情流式请求带空闲超时 = async <T,>(
    parentSignal: AbortSignal,
    task: (signal: AbortSignal, markStreamActivity: () => void, resetWaitBudget: () => void) => Promise<T>,
    requestTimeouts?: { firstResponseMs?: number; idleMs?: number }
): Promise<T> => {
    if (parentSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }
    const requestController = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let rejectTimeout: ((reason: Error) => void) | null = null;
    let settled = false;
    const abortByParent = () => requestController.abort(parentSignal.reason || new DOMException('Aborted', 'AbortError'));
    const clearTimer = () => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    };
    const startTimer = (timeoutMs: number, label: string) => {
        clearTimer();
        timer = setTimeout(() => {
            if (settled) return;
            const timeoutError = 创建开场剧情流式超时错误(label, timeoutMs);
            if (!requestController.signal.aborted) {
                requestController.abort(timeoutError);
            }
            rejectTimeout?.(timeoutError);
        }, timeoutMs);
    };
    const markStreamActivity = () => {
        startTimer(requestTimeouts?.idleMs || 开场剧情流式空闲超时毫秒, '流式输出空闲超时');
    };
    // 断点续写等非流式后续请求发起前切回首响应预算。
    const resetWaitBudget = () => {
        startTimer(requestTimeouts?.firstResponseMs || 开场剧情首次流式响应超时毫秒, '等待首次响应超时');
    };
    parentSignal.addEventListener('abort', abortByParent, { once: true });
    startTimer(requestTimeouts?.firstResponseMs || 开场剧情首次流式响应超时毫秒, '等待首次响应超时');
    try {
        return await Promise.race([
            task(requestController.signal, markStreamActivity, resetWaitBudget),
            new Promise<T>((_, reject) => { rejectTimeout = reject; })
        ]);
    } catch (error) {
        const signalReason = requestController.signal.reason as any;
        if (requestController.signal.aborted && signalReason?.name === 'TimeoutError') {
            throw signalReason;
        }
        throw error;
    } finally {
        settled = true;
        parentSignal.removeEventListener('abort', abortByParent);
        clearTimer();
        rejectTimeout = null;
    }
};

const 执行开局规划带超时 = async <T,>(
    parentSignal: AbortSignal,
    task: (signal: AbortSignal, 重置为完整预算: () => void) => Promise<T>,
    timeoutMs = 开局规划分析请求超时毫秒
): Promise<T> => {
    if (parentSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }
    const controller = new AbortController();
    const timeoutError = 创建开局规划超时错误(timeoutMs);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const armTimer = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            if (!controller.signal.aborted) {
                controller.abort(timeoutError);
            }
            rejectRef?.(timeoutError);
        }, timeoutMs);
    };
    // 降级非流式重试前重新计满：外层计时器从流式请求发起就开始走，
    // 流式阶段耗掉的预算会让重试几乎必然超时。
    const 重置为完整预算 = armTimer;
    let rejectRef: ((reason?: any) => void) | null = null;
    const abortByParent = () => controller.abort(parentSignal.reason || new DOMException('Aborted', 'AbortError'));
    parentSignal.addEventListener('abort', abortByParent, { once: true });
    try {
        return await Promise.race([
            task(controller.signal, 重置为完整预算),
            new Promise<T>((_, reject) => {
                rejectRef = reject;
                armTimer();
            })
        ]);
    } catch (error) {
        if (controller.signal.aborted && controller.signal.reason === timeoutError) {
            throw timeoutError;
        }
        throw error;
    } finally {
        parentSignal.removeEventListener('abort', abortByParent);
        rejectRef = null;
        if (timer) {
            clearTimeout(timer);
        }
    }
};

const 读取提示词内容 = (promptPool: 提示词结构[], promptId: string): string => {
    const matched = Array.isArray(promptPool)
        ? promptPool.find((item) => item?.id === promptId)
        : undefined;
    return typeof matched?.内容 === 'string' ? matched.内容.trim() : '';
};

const 获取开局阶段渠道键 = (config: any, mainConfig?: any | null): string => {
    if (!config) return '';
    return [
        String(config.id || config.名称 || config.供应商 || '').trim(),
        String(config.baseUrl || '').trim().replace(/\/+$/, ''),
        String(config.apiKey || '').trim()
    ].filter(Boolean).join('|') || String(mainConfig?.id || mainConfig?.名称 || mainConfig?.供应商 || '').trim();
};

const 构建开局阶段模型信息 = (
    stageLabel: string,
    config: any,
    mainConfig?: any | null
): { channelName: string; modelName: string } => {
    const modelName = String(config?.model || mainConfig?.model || '').trim() || '未选择模型';
    const baseChannel = String(config?.名称 || config?.供应商 || mainConfig?.名称 || mainConfig?.供应商 || '').trim() || '未配置渠道';
    const isIndependent = Boolean(config && mainConfig && (
        String(config.baseUrl || '') !== String(mainConfig.baseUrl || '')
        || String(config.model || '') !== String(mainConfig.model || '')
        || String(config.apiKey || '') !== String(mainConfig.apiKey || '')
    ));
    return {
        channelName: isIndependent ? `${stageLabel}独立渠道：${baseChannel}` : baseChannel,
        modelName
    };
};

const 附加开局阶段模型信息 = <T extends { channelName?: string; modelName?: string }>(
    progress: T,
    info: { channelName: string; modelName: string }
): T => ({
    ...progress,
    channelName: progress.channelName || info.channelName,
    modelName: progress.modelName || info.modelName
});

type 开局阶段计时进度 = {
    phase?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

const 开局阶段已结束 = (phase?: string): boolean => (
    phase === 'done'
    || phase === 'error'
    || phase === 'skipped'
    || phase === 'cancelled'
);

export const 执行开场剧情生成工作流 = async (
    contextData: any,
    promptSnapshot: 提示词结构[],
    useStreaming: boolean,
    apiForOpening: 当前可用接口结构,
    options: {
        命令基态?: 开场命令基态;
        开局额外要求?: string;
        开局配置?: OpeningConfig;
    } | undefined,
    deps: 开场剧情生成依赖
): Promise<void> => {
    const pendingHistory: 聊天记录结构[] = [
        {
            role: 'system',
            content: '系统: 正在生成开场内容...',
            timestamp: Date.now()
        }
    ];
    deps.设置历史记录(pendingHistory);
    let openingStreamHeartbeat: ReturnType<typeof setInterval> | null = null;
    let openingDeltaReceived = false;
    let openingAnyDeltaReceived = false;
    const openingEnv = deps.规范化环境信息(contextData?.环境 || deps.环境);
    let streamMarker = 0;
    const openingRequestStartedAt = Date.now();
    let openingInputTokens = 0;
    const controller = new AbortController();
    deps.abortControllerRef.current?.abort();
    deps.abortControllerRef.current = controller;
    const 开局请求有效 = () => deps.abortControllerRef.current === controller && !controller.signal.aborted;
    const 检查开局请求 = () => {
        controller.signal.throwIfAborted();
        if (deps.abortControllerRef.current !== controller) throw new DOMException('开局会话已切换', 'AbortError');
    };

    try {
        const naturalProseSnapshot = await naturalProseSettingsService.load();
        检查开局请求();
        const 写入或插入提示词 = (
            promptPool: 提示词结构[],
            promptId: string,
            fallbackPrompt: 提示词结构,
            content: string
        ): 提示词结构[] => {
            const nextPrompt = {
                ...(promptPool.find((item) => item.id === promptId) || fallbackPrompt),
                id: promptId,
                内容: content,
                启用: true
            };
            return promptPool.some((item) => item.id === promptId)
                ? promptPool.map((item) => item.id === promptId ? nextPrompt : item)
                : [...promptPool, nextPrompt];
        };
        const openingMem: 记忆系统结构 = { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] };
        const openingStatePayload = {
            角色: contextData.角色 || deps.角色,
            环境: openingEnv,
            世界: contextData.世界 || deps.世界,
            战斗: contextData.战斗 || deps.战斗,
            玩家门派: contextData.玩家门派 || deps.玩家门派,
            任务列表: contextData.任务列表 || deps.任务列表,
            约定列表: contextData.约定列表 || deps.约定列表,
            剧情: deps.规范化剧情状态(contextData.剧情 || deps.剧情, openingEnv),
            剧情规划: deps.规范化剧情规划状态((contextData as any).剧情规划 ?? deps.剧情规划),
            女主剧情规划: deps.规范化女主剧情规划状态(contextData.女主剧情规划 ?? deps.女主剧情规划),
            同人剧情规划: deps.规范化同人剧情规划状态((contextData as any).同人剧情规划 ?? deps.同人剧情规划),
            同人女主剧情规划: deps.规范化同人女主剧情规划状态((contextData as any).同人女主剧情规划 ?? deps.同人女主剧情规划),
            开局配置: options?.开局配置
        };
        const openingNovelDecompositionPrompt = await 获取开局小说拆分注入文本(
            deps.apiConfig,
            options?.开局配置,
            openingStatePayload.剧情,
            openingStatePayload?.角色?.姓名 || deps.角色?.姓名 || ''
        );
        检查开局请求();

        const openingGameConfig = 规范化游戏设置(deps.gameConfig);
        const classic = openingGameConfig.启用2_0剧情引擎 === false;
        const 启用修炼体系 = openingGameConfig.启用修炼体系 !== false;
        const openingRoleSetupText = 构建开局角色建档摘要(openingStatePayload?.角色 || deps.角色, {
            cultivationSystemEnabled: 启用修炼体系
        });
        const openingPartnerSetupText = 构建开局伙伴建档摘要(options?.开局配置, {
            cultivationSystemEnabled: 启用修炼体系
        });
        const openingConfigText = 构建开局配置提示词(options?.开局配置, options?.开局额外要求);
        const 开局功能模型占位 = deps.apiConfig?.功能模型占位;
        const 开局全局非流式输出 = openingGameConfig.启用非流式输出 === true;
        // 开局后处理与局内一致：尊重全局/分功能“非流式输出”设置；未开启时走真实流式请求。
        const 开局变量计算非流式输出 = 开局全局非流式输出 || 开局功能模型占位?.变量计算非流式输出 === true;
        const 开局世界演变非流式输出 = 开局全局非流式输出 || 开局功能模型占位?.世界演变非流式输出 === true;
        const 开局规划分析非流式输出 = 开局全局非流式输出 || 开局功能模型占位?.规划分析非流式输出 === true;
        const 开局地图更新非流式输出 = 开局全局非流式输出 || 开局功能模型占位?.地图自动更新非流式输出 === true;
        const 开局独立阶段自动重试已启用 = deps.游戏设置启用自动重试(openingGameConfig);
        const 请求开局阶段失败决策 = async (request: OpeningFailureRequest): Promise<OpeningFailureDecision> => {
            检查开局请求();
            if (typeof deps.请求开局阶段失败决策 !== 'function') {
                throw new Error('开局失败决策入口未配置，已停止本次开局。');
            }
            const decision = await deps.请求开局阶段失败决策(request);
            检查开局请求();
            if (decision !== 'retry' && decision !== 'skip' && !(request.canReroll && decision === 'reroll')) {
                throw new Error('开局失败决策无效，已停止本次开局。');
            }
            return decision;
        };
        const 执行可重试开局阶段 = async <T,>(params: {
            stageId: OpeningStageId;
            stageLabel: string;
            run: () => Promise<T>;
            forceAutoRetry?: boolean;
            beforeAttempt?: (attempt: number) => void;
            onAutoRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
            onError?: (errorText: string, error: any) => void;
            onSkip?: (errorText: string) => void;
            getErrorText?: (error: any) => string;
        }): Promise<{ completed: boolean; result?: T }> => {
            let manualAttempt = 0;
            while (true) {
                检查开局请求();
                manualAttempt += 1;
                params.beforeAttempt?.(manualAttempt);
                try {
                    const result = await deps.执行带自动重试的生成请求<T>({
                        enabled: params.forceAutoRetry === true || 开局独立阶段自动重试已启用,
                        action: () => {
                            检查开局请求();
                            return params.run();
                        },
                        onRetry: (...args) => {
                            if (开局请求有效()) params.onAutoRetry?.(...args);
                        }
                    });
                    检查开局请求();
                    return { completed: true, result };
                } catch (error: any) {
                    检查开局请求();
                    if (error?.name === 'AbortError') {
                        throw error;
                    }
                    const errorText = params.getErrorText
                        ? params.getErrorText(error)
                        : (
                            deps.提取解析失败原始信息(error)
                            || error?.message
                            || '未知错误'
                        );
                    params.onError?.(errorText, error);
                    const 阶段模型信息 = {
                        polish: openingPolishInfo, variable: openingVariableInfo, world: openingWorldInfo,
                        planning: openingPlanningInfo, map: openingMapInfo
                    }[params.stageId];
                    const decision = await 请求开局阶段失败决策({
                        stageId: params.stageId, stageLabel: params.stageLabel, errorText,
                        manualAttempt, signal: controller.signal, kind: 'stage', canReroll: false,
                        channelName: 阶段模型信息?.channelName, modelName: 阶段模型信息?.modelName
                    });
                    检查开局请求();
                    if (decision === 'retry') {
                        continue;
                    }
                    if (decision === 'skip') {
                        params.onSkip?.(errorText);
                        return { completed: false };
                    }
                    throw new Error('普通开局阶段不能全量重 Roll。');
                }
            }
        };
        const openingPolishApi = 获取文章优化接口配置(deps.apiConfig);
        const openingVariableApi = 获取变量计算接口配置(deps.apiConfig);
        const openingWorldApi = 获取世界演变接口配置(deps.apiConfig);
        const openingPlanningApi = 获取规划分析接口配置(deps.apiConfig);
        const openingMapApi = 获取地图自动更新接口配置(deps.apiConfig);
        const openingStageTiming: Record<string, { startedAt: number; finishedAt?: number }> = {};
        const 附加开局阶段运行信息 = <T extends 开局阶段计时进度 & { channelName?: string; modelName?: string }>(
            stageId: string,
            progress: T,
            info: { channelName: string; modelName: string }
        ): T => {
            const now = Date.now();
            const current = openingStageTiming[stageId] || { startedAt: now };
            if (progress.phase === 'start') {
                current.startedAt = current.startedAt || now;
                current.finishedAt = undefined;
            } else if (开局阶段已结束(progress.phase)) {
                current.finishedAt = current.finishedAt || now;
            }
            openingStageTiming[stageId] = current;
            const finishedAt = current.finishedAt;
            const elapsedMs = typeof progress.elapsedMs === 'number'
                ? progress.elapsedMs
                : Math.max(0, (finishedAt || now) - current.startedAt);
            return 附加开局阶段模型信息({
                ...progress,
                startedAt: progress.startedAt || current.startedAt,
                finishedAt: progress.finishedAt || finishedAt,
                elapsedMs
            }, info);
        };
        const openingPolishInfo = 构建开局阶段模型信息('文章优化', openingPolishApi, apiForOpening);
        const openingVariableInfo = 构建开局阶段模型信息('变量生成', openingVariableApi, apiForOpening);
        const openingWorldInfo = 构建开局阶段模型信息('动态世界', openingWorldApi, apiForOpening);
        const openingPlanningInfo = 构建开局阶段模型信息('规划分析', openingPlanningApi, apiForOpening);
        const openingMapInfo = 构建开局阶段模型信息('地图更新', openingMapApi, apiForOpening);
        const 设置开局文章优化进度 = (progress: any) => {
            deps.设置开局文章优化进度(附加开局阶段运行信息('polish', progress, openingPolishInfo));
        };
        const 设置开局变量生成进度 = (progress: any) => {
            deps.设置开局变量生成进度(附加开局阶段运行信息('variable', progress, openingVariableInfo));
        };
        const 执行开局正文润色 = async (...args: Parameters<开场剧情生成依赖['执行正文润色']>) => {
            const result = await deps.执行正文润色(...args);
            检查开局请求();
            if (!result.applied) {
                throw Object.assign(new Error(result.error || '开局文章优化未产生可用正文，已保留原文。'), { rawText: result.rawText || '' });
            }
            return result;
        };
        const 执行开局变量阶段 = async (
            firstText: string,
            retryText: (attempt: number) => string,
            run: (repair: 开局变量补写控制) => Promise<变量模型校准结果 | null>
        ) => {
            let retryRepair: 重试开局变量补写 | undefined;
            let runFullGeneration: 重新生成开局变量 | undefined;
            let fullGenerationMode = false;
            let batchId = 0;
            let manualAttempt = 0;
            const 创建批次控制 = (): 开局变量补写控制 => {
                const currentBatch = batchId;
                const assertCurrent = () => {
                    检查开局请求();
                    if (currentBatch !== batchId) throw new DOMException('开局变量批次已切换', 'AbortError');
                };
                return {
                    assertCurrent,
                    getModelCapacity: deps.读取开局变量模型容量,
                    onFullGenerationPrepared: runFull => { assertCurrent(); runFullGeneration = runFull; },
                    onPrepared: retry => { assertCurrent(); retryRepair = retry; },
                    onProgress: ({ retainedCount, usedStandalone, targetCount }) => {
                        assertCurrent();
                        设置开局变量生成进度({ phase: 'start', text: `已保留 ${retainedCount} 条，正在${usedStandalone ? '带首轮完整上下文独立' : '续接首轮对话'}补写 ${targetCount} 条（尚未写入）。` });
                    }
                };
            };
            try {
                while (true) {
                    检查开局请求();
                    manualAttempt += 1;
                    if (!retryRepair) 设置开局变量生成进度({
                        phase: 'start', rawText: '', commandTexts: [],
                        text: fullGenerationMode ? '全量重新生成开局变量中，保留开局正文...'
                            : manualAttempt > 1 ? retryText(manualAttempt) : firstText
                    });
                    try {
                        const result = await deps.执行带自动重试的生成请求({
                            enabled: 开局独立阶段自动重试已启用,
                            action: () => {
                                检查开局请求();
                                if (retryRepair) return retryRepair();
                                // 一旦快照准备好，普通生成重试也复用它，且不再消费旧预取内容。
                                const control = 创建批次控制();
                                return runFullGeneration ? runFullGeneration(control) : run(control);
                            },
                            onRetry: (attempt, maxAttempts, reason) => {
                                if (开局请求有效()) 设置开局变量生成进度({ phase: 'start',
                                    text: `开局变量生成请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}` });
                            }
                        });
                        检查开局请求();
                        return { completed: true, result };
                    } catch (error: any) {
                        检查开局请求();
                        if (error?.name === 'AbortError') throw error;
                        const errorText = error?.message || '开局变量生成失败';
                        const canReroll = Boolean(retryRepair && runFullGeneration);
                        const splitFailure = error?.variableStepFailure === true;
                        设置开局变量生成进度({ phase: 'error', text: `${errorText}\n${canReroll
                            ? splitFailure ? '等待选择：重试失败步骤、全量重 Roll 变量，或跳过继续。' : '等待选择：重试补写、全量重 Roll 变量，或跳过继续。'
                            : '等待选择：重试当前阶段，或跳过继续。'}` });
                        const decision = await 请求开局阶段失败决策({
                            stageId: 'variable', stageLabel: splitFailure ? '开局变量分步生成' : '开局变量生成', errorText, manualAttempt, signal: controller.signal,
                            channelName: openingVariableInfo.channelName, modelName: openingVariableInfo.modelName,
                            ...(canReroll ? { kind: 'variable-repair' as const, canReroll: true as const }
                                : { kind: 'stage' as const, canReroll: false as const })
                        });
                        检查开局请求();
                        if (decision === 'retry') continue;
                        if (decision === 'reroll') {
                            if (!runFullGeneration || !retryRepair) throw new Error('开局变量全量执行器未准备完成。');
                            batchId += 1;
                            retryRepair = undefined;
                            fullGenerationMode = true;
                            continue;
                        }
                        if (decision === 'skip') {
                            设置开局变量生成进度({ phase: 'skipped', rawText: '', commandTexts: [],
                                text: '已按用户选择跳过开局变量生成，本批变量及补写结果未写入。' });
                            return { completed: false };
                        }
                        throw new Error('开局变量失败决策无效。');
                    }
                }
            } finally {
                batchId += 1;
                retryRepair = undefined;
                runFullGeneration = undefined;
            }
        };
        const 开局变量补写完成文本 = (result: 变量模型校准结果 | null | undefined) => {
            const summary = result?.openingRepair;
            if (!summary) return undefined;
            const omitted = summary.omittedCount ? `，未落地 ${summary.omittedCount} 条不适用的命令` : '';
            return `开局变量生成完成：保留 ${summary.retainedCount} 条，补写 ${summary.repairedCount ?? summary.targetCount} 条${omitted}。`;
        };
        const 构建开局变量落地预检 = (response: GameResponse, base: 开场命令基态, storyCommands: TavernCommand[] = []): NonNullable<开局变量补写控制['validateExecution']> => {
            // 并行文章优化可能替换前台响应；校验始终使用首次初始化的正文、命令和基态。
            const snapshot = structuredClone({ response, base, storyCommands });
            return commands => {
                检查开局请求();
                const diagnostics: ReturnType<NonNullable<开局变量补写控制['validateExecution']>>[number][] = [];
                deps.processResponseCommands({ ...structuredClone(snapshot.response), tavern_commands: [...structuredClone(snapshot.storyCommands), ...structuredClone(commands)] }, structuredClone(snapshot.base), {
                    applyState: false,
                    executionMode: 'opening-validation',
                    onCommandDiagnostic: ({ status, commandIndex, code, reason }) => {
                        if (status === 'rejected' && typeof commandIndex === 'number' && commandIndex >= snapshot.storyCommands.length) {
                            diagnostics.push({ index: commandIndex - snapshot.storyCommands.length, code, reason: reason || '命令未通过落地校验' });
                        }
                    }
                });
                return diagnostics;
            };
        };
        const 设置开局世界演变进度 = (progress: any) => {
            deps.设置开局世界演变进度(附加开局阶段运行信息('world', progress, openingWorldInfo));
        };
        const 设置开局规划进度 = (progress: any) => {
            deps.设置开局规划进度(附加开局阶段运行信息('planning', progress, openingPlanningInfo));
        };
        const 设置开局地图更新进度 = (progress: any) => {
            deps.设置开局地图更新进度(附加开局阶段运行信息('map', progress, openingMapInfo));
        };

        const openingUseSingleCall = 省次数模式已启用(deps.apiConfig)
            && deps.apiConfig?.功能模型占位?.省次数模式包含开局 !== false
            && 接口配置是否可用(获取省次数模式接口配置(deps.apiConfig));
        const useStoryV2Opening = Boolean(
            !openingUseSingleCall
            && !构建同人运行时提示词包({ openingConfig: options?.开局配置 }).enabled
            && openingGameConfig.启用2_0剧情引擎 !== false
            && (contextData?.导演圣经 || deps.导演圣经 || deps.设置导演圣经)
        );
        if (useStoryV2Opening) {
            const safeDeepCopy = <T,>(value: T): T => (
                deps.深拷贝
                    ? deps.深拷贝(value)
                    : (value === undefined ? value : JSON.parse(JSON.stringify(value)))
            );
            const initialGameTime = 环境时间转标准串(openingEnv) || '1:01:01:06:00';
            streamMarker = Date.now();
            if (useStreaming) {
                deps.设置历史记录([
                    ...pendingHistory,
                    {
                        role: 'assistant',
                        content: '',
                        timestamp: streamMarker,
                        gameTime: initialGameTime
                    }
                ]);
            }
            const openingWorldPrompt = 读取提示词内容(promptSnapshot, 'core_world');
            const initialSocialSeed = Array.isArray(contextData?.社交)
                ? contextData.社交
                : (Array.isArray(deps.社交) ? deps.社交 : []);
            // 传入的圣经可能是旧存档/残缺对象（缺 核心卡司 等数组字段）：truthy 却不完整，
            // 原先直接放行，导演推演会在 核心卡司.filter 处崩溃。这里先规范化补齐字段。
            const 传入圣经 = safeDeepCopy(contextData?.导演圣经 ?? deps.导演圣经);
            const openingDirectorBible = (传入圣经 ? 规范化导演圣经(传入圣经) : null)
                || 从状态构建2_0导演圣经({
                    worldPrompt: openingWorldPrompt,
                    role: openingStatePayload.角色,
                    social: initialSocialSeed,
                    world: openingStatePayload.世界,
                    story: openingStatePayload.剧情,
                    storyPlan: openingStatePayload.剧情规划
                });
            deps.设置导演圣经?.(openingDirectorBible);
            const normalizedOpeningRole = deps.规范化角色物品容器映射(
                safeDeepCopy(openingStatePayload.角色),
                {
                    启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统,
                    题材模式: options?.开局配置?.题材模式,
                    补建缺失装备引用: true
                }
            );
            const v2State: StoryV2EngineState = {
                turnIndex: 0,
                gameInitialTime: initialGameTime,
                worldPrompt: openingWorldPrompt,
                directorBible: openingDirectorBible,
                角色: normalizedOpeningRole,
                环境: openingEnv,
                社交: deps.规范化社交列表(safeDeepCopy(initialSocialSeed)),
                世界: deps.规范化世界状态(safeDeepCopy(openingStatePayload.世界)),
                剧情: openingStatePayload.剧情,
                剧情规划: openingStatePayload.剧情规划,
                女主剧情规划: openingStatePayload.女主剧情规划,
                记忆系统: openingMem,
                历史记录: [],
                任务列表: Array.isArray(openingStatePayload.任务列表) ? safeDeepCopy(openingStatePayload.任务列表) : [],
                世界大事: []
            };
            const v2PlanningApi = 接口配置是否可用(openingPlanningApi) ? openingPlanningApi : apiForOpening;
            const v2StoryInfo = 构建开局阶段模型信息('开局主剧情', apiForOpening, apiForOpening);
            const v2DirectorInfo = 构建开局阶段模型信息('导演推演', v2PlanningApi, apiForOpening);
            const 设置2_0开局主剧情进度 = (progress: any) => {
                deps.设置开局主剧情进度(附加开局阶段运行信息('story', progress, v2StoryInfo));
            };
            const 设置开局导演进度 = (progress: any) => {
                if (deps.abortControllerRef.current !== controller) return;
                deps.设置开局导演进度(附加开局阶段运行信息('director', progress, v2DirectorInfo));
            };
            const v2Config: StoryV2Config = {
                gameConfig: openingGameConfig,
                apiConfig: apiForOpening,
                directorApiConfig: v2PlanningApi,
                openingConfig: options?.开局配置 || ({} as OpeningConfig),
                worldConfig: {
                    worldName: options?.开局配置?.modeRuntimeProfile?.identity?.displayName || options?.开局配置?.题材模式 || '墨色江湖 2.0',
                    openingExtraRequirement: options?.开局额外要求 || ''
                },
                promptPool: promptSnapshot,
                builtinPromptEntries: deps.builtinPromptEntries,
                worldbooks: deps.worldbooks
            };
            设置2_0开局主剧情进度({
                phase: 'start',
                text: '正在通过 2.0 导演引擎演绎开场剧情...'
            });
            const renderedOpening = await 渲染开局回合V2(v2State, v2Config, {
                signal: controller.signal,
                stream: useStreaming,
                onDelta: useStreaming
                    ? (_delta, accumulated) => {
                        if (!开局请求有效()) return;
                        openingAnyDeltaReceived = true;
                        const preview = 提取2_0流式正文预览(accumulated);
                        if (!preview) return;
                        openingDeltaReceived = true;
                        deps.设置历史记录((prev) => prev.map((item) => (
                            item.timestamp === streamMarker && item.role === 'assistant' && !item.structuredResponse
                                ? { ...item, content: preview }
                                : item
                        )));
                    }
                    : undefined
            });
            检查开局请求();
            let displayAiData: GameResponse = {
                ...renderedOpening.response,
                tavern_commands: Array.isArray(renderedOpening.response?.tavern_commands)
                    ? [...renderedOpening.response.tavern_commands]
                    : []
            };
            const rawOpeningText = renderedOpening.rawText;
            const buildV2OpeningAiMsg = (gameTimeValue: string): 聊天记录结构 => ({
                role: 'assistant',
                content: 'Opening Story',
                structuredResponse: displayAiData,
                rawJson: rawOpeningText,
                timestamp: streamMarker || Date.now(),
                gameTime: gameTimeValue,
                responseDurationSec: deps.计算回复耗时秒(openingRequestStartedAt),
                outputTokens: deps.估算AI输出Token(rawOpeningText, apiForOpening?.model)
            });
            deps.设置历史记录([buildV2OpeningAiMsg(initialGameTime)]);
            设置2_0开局主剧情进度({
                phase: 'done',
                text: '2.0 开局正文生成完成，正在执行文章优化与后台初始化阶段...',
                rawText: rawOpeningText
            });

            if (!deps.文章优化功能已开启()) {
                设置开局文章优化进度({
                    phase: 'skipped',
                    text: '文章优化功能未开启，已跳过。'
                });
            } else if (!接口配置是否可用(openingPolishApi)) {
                设置开局文章优化进度({
                    phase: 'skipped',
                    text: '文章优化独立链路未启用，已跳过。'
                });
            } else {
                const polishStage = await 执行可重试开局阶段({
                    stageId: 'polish', stageLabel: '开局文章优化',
                    beforeAttempt: (attempt) => {
                        设置开局文章优化进度({
                            phase: 'start',
                            text: attempt > 1
                                ? `正在重新优化 2.0 开局正文...（第 ${attempt} 次手动重试）`
                                : '正在优化 2.0 开局正文...'
                        });
                    },
                    onAutoRetry: (attempt, maxAttempts, reason) => {
                        设置开局文章优化进度({
                            phase: 'start',
                            text: `开局文章优化请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                        });
                    },
                    run: () => 执行开局正文润色(
                        displayAiData,
                        rawOpeningText,
                        {
                            playerInput: '',
                            signal: controller.signal,
                            allowExpansionForLength: true,
                            minLength: openingGameConfig.字数要求,
                            classicNarrative: false,
                            onDelta: (_delta: string, accumulated: string) => {
                                if (!开局请求有效()) return;
                                设置开局文章优化进度({
                                    phase: 'start',
                                    text: '正在流式优化开局正文...',
                                    rawText: accumulated
                                });
                            }
                        }
                    ),
                    onError: (errorText, error) => {
                        设置开局文章优化进度({
                            phase: 'error',
                            rawText: typeof error?.rawText === 'string' ? error.rawText : '',
                            text: `${errorText || '开局文章优化失败'}\n等待选择：重试当前阶段，或跳过继续。`
                        });
                    },
                    onSkip: (errorText) => {
                        设置开局文章优化进度({
                            phase: 'skipped',
                            text: `开局文章优化失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                        });
                    },
                    getErrorText: (error: any) => error?.message || '开局文章优化失败'
                });
                检查开局请求();
                const polished = polishStage.result;
                if (polishStage.completed && polished) {
                    if (polished.applied) {
                        displayAiData = {
                            ...polished.response,
                            tavern_commands: Array.isArray(displayAiData.tavern_commands)
                                ? [...displayAiData.tavern_commands]
                                : []
                        };
                        deps.设置历史记录([buildV2OpeningAiMsg(initialGameTime)]);
                        设置开局文章优化进度({
                            phase: 'done',
                            text: `开局正文已优化（模型：${displayAiData.body_optimized_model || '未知'}）。`,
                            rawText: polished.rawText || ''
                        });
                    } else {
                        设置开局文章优化进度({
                            phase: 'skipped',
                            text: polished.error || '开局文章优化未应用，保留原文。',
                            rawText: polished.rawText || ''
                        });
                    }
                }
            }

            // 2.0 把「动态世界 / 规划分析」并进开局导演推演：不再标记为「已跳过」，
            // 而是跟随导演阶段一起执行，并在导演返回后按实际产出回报结果。
            deps.设置开局规划进度({
                phase: 'start',
                text: '由开局导演推演同步生成剧情规划与动态重规划。',
                modelName: '开局导演推演'
            });
            设置开局世界演变进度({
                phase: 'start',
                text: '由开局导演推演同步生成离屏人物动向与世界事件。',
                modelName: '开局导演推演'
            });
            let postState = v2State;
            let directorRawText = '';
            const directorStreaming = useStreaming && !开局规划分析非流式输出;
            const directorStatus = '正在推演离屏人物动向、伏笔与后续剧情。';
            设置开局导演进度({ phase: 'start', text: directorStatus });
            try {
                const result = await 执行导演后处理V2({
                    state: v2State,
                    apiConfig: v2PlanningApi,
                    storyResponse: displayAiData,
                    playerInput: '(开局初始化)',
                    openingConfig: options?.开局配置,
                    stream: directorStreaming,
                    onDelta: directorStreaming ? (_delta, accumulated) => {
                        if (!开局请求有效()) return;
                        directorRawText = accumulated;
                        设置开局导演进度({ phase: 'stream', text: directorStatus, rawText: accumulated });
                    } : undefined,
                    signal: controller.signal
                });
                检查开局请求();
                postState = result.nextState;
                设置开局导演进度({
                    phase: 'done',
                    text: result.replanned ? '开局导演已完成推演并调整剧情规划。' : '开局导演推演完成。',
                    rawText: result.rawText || directorRawText,
                    elapsedMs: result.directorMs
                });
                // 把「动态世界 / 规划分析」的真实产出回报到对应阶段，而不是停在「跳过」
                const 世界事件数 = Array.isArray((postState as any)?.世界大事) ? (postState as any).世界大事.length : 0;
                设置开局世界演变进度({
                    phase: 'done',
                    text: 世界事件数 > 0
                        ? `导演推演已产出/更新 ${世界事件数} 条世界事件，并推进离屏人物动向。`
                        : '导演推演已巡检离屏人物与世界事件，本回合没有新的远方变动。',
                    modelName: '开局导演推演',
                    elapsedMs: result.directorMs
                });
                const 规划目标数 = Array.isArray((postState as any)?.剧情规划?.当前章目标)
                    ? (postState as any).剧情规划.当前章目标.length
                    : 0;
                const 规划任务数 = Array.isArray((postState as any)?.剧情规划?.当前章任务)
                    ? (postState as any).剧情规划.当前章任务.length
                    : 0;
                设置开局规划进度({
                    phase: 'done',
                    text: result.replanned
                        ? `导演推演已动态重规划：当前章 ${规划目标数} 条目标 / ${规划任务数} 项任务。`
                        : `导演推演已复核剧情规划：当前章 ${规划目标数} 条目标 / ${规划任务数} 项任务。`,
                    modelName: '开局导演推演',
                    elapsedMs: result.directorMs
                });
            } catch (error) {
                if (!开局请求有效() || (error as Error)?.name === 'AbortError') {
                    设置开局导演进度({ phase: 'cancelled', text: '开局导演推演已取消。', rawText: directorRawText });
                    设置开局规划进度({ phase: 'cancelled', text: '开局导演推演已取消，剧情规划未更新。' });
                    设置开局世界演变进度({ phase: 'cancelled', text: '开局导演推演已取消，离屏人物与世界事件未更新。' });
                    throw error;
                }
                const text = `开局正文已保留，导演推演失败：${error instanceof Error ? error.message : String(error)}`;
                // 失败分支实际展示的原文：非流式请求抛出的错误可能自带 rawText，此时 directorRawText 还是空串。
                // 日志长度必须与这里展示的文本一致，否则诊断包里会记成 0。
                const rawText = (error as { rawText?: string } | null)?.rawText || directorRawText;
                // 导演失败必须留堆栈：之前只把 message 写进进度文案，诊断包里查不到出错文件与行号，
                // 「Cannot read properties of undefined (reading 'filter')」这类报错只能靠人工复现定位。
                // 诊断日志本身失败（如浏览器禁止访问 localStorage）不得打断下面的恢复流程：
                // 进度更新、记忆回退与 postState 写入都必须照常执行。
                try {
                    recordDiagnosticLog('error', ['开局导演推演失败', {
                        stage: 'opening_director',
                        message: error instanceof Error ? error.message : String(error),
                        stack: typeof (error as { stack?: unknown })?.stack === 'string' ? (error as { stack: string }).stack : undefined,
                        heroinePlanKeys: v2State.女主剧情规划 && typeof v2State.女主剧情规划 === 'object'
                            ? Object.keys(v2State.女主剧情规划)
                            : [],
                        rawTextLength: (rawText || '').length
                    }]);
                } catch {
                    // 诊断日志不可用时静默跳过，恢复流程继续。
                }
                设置开局导演进度({ phase: 'error', text, rawText });
                设置开局规划进度({ phase: 'error', text: `导演推演失败，剧情规划沿用推演前状态。${error instanceof Error ? error.message : ''}` });
                设置开局世界演变进度({ phase: 'error', text: `导演推演失败，离屏人物与世界事件沿用推演前状态。${error instanceof Error ? error.message : ''}` });
                const config = 规范化记忆配置(deps.memoryConfig);
                postState = { ...v2State, 记忆系统: 写入四段记忆(v2State.记忆系统,
                    构建即时记忆条目(initialGameTime, '', displayAiData, { 省略玩家输入: true }),
                    构建短期记忆条目(initialGameTime, displayAiData),
                    { immediateLimit: config.即时消息上传条数N, shortLimit: config.短期记忆阈值,
                        midLimit: config.中期记忆阈值, recordTime: initialGameTime, timestamp: initialGameTime }) };
            }

            let finalEnv = deps.规范化环境信息(postState.环境);
            let finalRole = deps.规范化角色物品容器映射(postState.角色, {
                启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统,
                题材模式: options?.开局配置?.题材模式
            });
            let finalSocial = 修复开局伙伴社交列表(
                deps.规范化社交列表(postState.社交),
                options?.开局配置,
                finalRole
            );
            let finalWorld = deps.规范化世界状态(postState.世界);
            let finalStory = deps.规范化剧情状态(postState.剧情, finalEnv);
            let finalStoryPlan = deps.规范化剧情规划状态(postState.剧情规划);
            let finalHeroinePlan = postState.女主剧情规划
                ? deps.规范化女主剧情规划状态(postState.女主剧情规划)
                : openingStatePayload.女主剧情规划;
            const finalMemory = 规范化记忆系统(postState.记忆系统);
            const finalWorldEvents = Array.isArray(postState.世界大事) ? postState.世界大事 : [];
            let finalTasks = Array.isArray(postState.任务列表) ? postState.任务列表 : [];
            let finalSect = deps.规范化门派状态(openingStatePayload.玩家门派);
            let finalAgreements = Array.isArray(openingStatePayload.约定列表) ? [...openingStatePayload.约定列表] : [];
            let finalBattle = {
                ...deps.规范化战斗状态(contextData.战斗 || deps.战斗),
                是否战斗中: false
            };

            const 构建2_0开局命令基态 = (): 开场命令基态 => ({
                角色: finalRole,
                环境: finalEnv,
                社交: finalSocial,
                世界: finalWorld,
                战斗: finalBattle,
                玩家门派: finalSect,
                任务列表: finalTasks,
                约定列表: finalAgreements,
                剧情: finalStory,
                剧情规划: finalStoryPlan,
                女主剧情规划: finalHeroinePlan,
                同人剧情规划: openingStatePayload.同人剧情规划,
                同人女主剧情规划: openingStatePayload.同人女主剧情规划
            });

            const 应用2_0开局增量命令 = (commands: TavernCommand[]) => {
                if (!Array.isArray(commands) || commands.length === 0) return;
                const base = 构建2_0开局命令基态();
                const nextState = 保护开局生成门派状态(
                    deps.processResponseCommands({ ...displayAiData, tavern_commands: commands }, base, { applyState: false }),
                    base,
                    options?.开局配置
                );
                finalRole = deps.规范化角色物品容器映射(nextState.角色, {
                    启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统,
                    题材模式: options?.开局配置?.题材模式
                });
                修补开局角色姓名占位(finalRole, normalizedOpeningRole);
                finalEnv = deps.规范化环境信息(nextState.环境);
                finalSocial = 修复开局伙伴社交列表(
                    deps.规范化社交列表(nextState.社交),
                    options?.开局配置,
                    finalRole
                );
                const nextWorld = deps.规范化世界状态(nextState.世界);
                if (
                    (!Array.isArray(nextWorld.地图层级) || nextWorld.地图层级.length === 0)
                    && Array.isArray(finalWorld.地图层级)
                    && finalWorld.地图层级.length > 0
                ) {
                    nextWorld.地图层级 = finalWorld.地图层级;
                }
                finalWorld = nextWorld;
                finalStory = nextState.剧情 ?? finalStory;
                finalStoryPlan = nextState.剧情规划 ?? finalStoryPlan;
                finalHeroinePlan = nextState.女主剧情规划 ?? finalHeroinePlan;
                finalSect = deps.规范化门派状态(nextState.玩家门派);
                finalTasks = Array.isArray(nextState.任务列表) ? nextState.任务列表 : finalTasks;
                finalAgreements = Array.isArray(nextState.约定列表) ? nextState.约定列表 : finalAgreements;
                finalBattle = {
                    ...deps.规范化战斗状态(nextState.战斗),
                    是否战斗中: false
                };
            };

            应用2_0开局增量命令(displayAiData.tavern_commands || []);
            const v2VariableFeatureOn = 变量生成功能已启用(deps.apiConfig);
            if (!v2VariableFeatureOn) {
                设置开局变量生成进度({
                    phase: 'skipped',
                    text: '变量生成功能未开启（请在 API 设置中启用「启用变量生成」），已跳过。'
                });
            } else if (!接口配置是否可用(openingVariableApi)) {
                设置开局变量生成进度({
                    phase: 'skipped',
                    text: '变量生成独立链路接口未配置，已跳过。'
                });
            } else {
                const openingBodyForVar = 提取响应完整正文文本(displayAiData);
                const openingVarPlanForVar = typeof displayAiData?.t_var_plan === 'string'
                    ? displayAiData.t_var_plan.trim()
                    : '';
                const variableStage = await 执行开局变量阶段(
                    '正在生成并校准 2.0 开局变量...',
                    attempt => `正在重新生成 2.0 开局变量...（第 ${attempt} 次手动重试）`,
                    async (openingVariableRepair) => {
                        const base = 构建2_0开局命令基态();
                        const openingCurrentGameTime = 环境时间转标准串(base.环境) || initialGameTime;
                        const variableExtraPrompt = (deps.apiConfig?.功能模型占位?.变量生成模式 === 'single') ? (() => {
                            const openingVariableAudit = 构建开局变量生成审计重点({ fandomEnabled: false });
                            const variableWorldbookExtra = 按功能开关过滤提示词内容(构建世界书注入文本({
                                books: deps.worldbooks,
                                scopes: ['variable_calibration'],
                                environment: base.环境,
                                social: base.社交,
                                history: [],
                                extraTexts: [openingBodyForVar, openingVarPlanForVar],
                                gameConfig: openingGameConfig
                            }).combinedText, openingGameConfig);
                            return [
                                构建开局变量生成附加提示词(options?.开局配置),
                                openingVariableAudit,
                                variableWorldbookExtra
                            ]
                                .filter(Boolean)
                                .join('\n\n');
                        })() : '';
                        return 执行变量模型校准工作流(
                            {
                                playerInput: options?.开局额外要求 || '',
                                parsedResponse: displayAiData,
                                baseState: {
                                    角色: base.角色,
                                    环境: base.环境,
                                    世界: base.世界,
                                    社交: base.社交,
                                    战斗: base.战斗,
                                    玩家门派: base.玩家门派,
                                    任务列表: base.任务列表,
                                    约定列表: base.约定列表
                                },
                                promptPool: promptSnapshot,
                                worldEvolutionEnabled: false,
                                builtinPromptEntries: deps.builtinPromptEntries,
                                worldbooks: deps.worldbooks,
                                signal: controller.signal,
                                extraPromptAppend: variableExtraPrompt,
                                openingConfig: options?.开局配置,
                                isOpeningRound: true,
                                openingVariableRepair: { ...openingVariableRepair, validateExecution: 构建开局变量落地预检(displayAiData, base) },
                                openingTaskContext: {
                                    currentGameTime: openingCurrentGameTime,
                                    openingRoleSetupText,
                                    openingPartnerSetupText,
                                    openingConfigText
                                },
                                onStepProgress: text => 设置开局变量生成进度({ phase: 'start', text }),
                                onStreamDelta: 开局变量计算非流式输出
                                    ? undefined
                                    : (_delta: string, accumulated: string) => {
                                        if (!开局请求有效()) return;
                                        设置开局变量生成进度({
                                            phase: 'start',
                                            text: '正在流式生成开局变量...',
                                            rawText: accumulated
                                        });
                                    }
                            },
                            {
                                apiConfig: deps.apiConfig,
                                gameConfig: deps.gameConfig
                            }
                        );
                    }
                );
                检查开局请求();
                const openingVariableResult = variableStage.result;
                const variableStartIndex = (Array.isArray(displayAiData.tavern_commands) ? displayAiData.tavern_commands.length : 0) + 1;
                if (variableStage.completed) {
                    const variableCommands = Array.isArray(openingVariableResult?.commands)
                        ? openingVariableResult.commands
                        : [];
                    if (openingVariableResult && variableCommands.length > 0) {
                        displayAiData = 合并变量生成结果到响应(displayAiData, openingVariableResult);
                        应用2_0开局增量命令(variableCommands);
                        设置开局变量生成进度({
                            phase: 'done',
                            text: 开局变量补写完成文本(openingVariableResult) || `开局变量生成完成，应用 ${variableCommands.length} 条变量命令并并入状态。`,
                            rawText: typeof openingVariableResult.rawText === 'string' ? openingVariableResult.rawText : '',
                            commandTexts: 构建带索引命令文本(variableCommands, variableStartIndex)
                        });
                    } else {
                        设置开局变量生成进度({
                            phase: 'done',
                            text: 开局变量补写完成文本(openingVariableResult) || '开局变量生成完成，本次未产生额外变量命令。',
                            rawText: typeof openingVariableResult?.rawText === 'string' ? openingVariableResult.rawText : ''
                        });
                    }
                }
            }

            const mapGenerationEnabled = deps.apiConfig?.功能模型占位?.地图生成功能启用 !== false;
            if (!mapGenerationEnabled) {
                设置开局地图更新进度({
                    phase: 'skipped',
                    text: '地图生成功能未开启，已跳过开局地图更新。'
                });
            } else if (!接口配置是否可用(openingMapApi)) {
                设置开局地图更新进度({
                    phase: 'skipped',
                    text: '地图更新接口未配置，已跳过。'
                });
            } else {
                const mapStage = await 执行可重试开局阶段({
                    stageId: 'map', stageLabel: '开局地图更新',
                    beforeAttempt: (attempt) => {
                        设置开局地图更新进度({
                            phase: 'start',
                            text: attempt > 1
                                ? `正在重新执行 2.0 开局地图更新...（第 ${attempt} 次手动重试）`
                                : '正在根据开局正文与世界基底校对地图...'
                        });
                    },
                    onAutoRetry: (attempt, maxAttempts, reason) => {
                        设置开局地图更新进度({
                            phase: 'start',
                            text: `开局地图更新请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                        });
                    },
                    run: async () => {
                        const base = 构建2_0开局命令基态();
                        const result = await 生成地图更新({
                            mode: 'auto_incremental',
                            apiSettings: deps.apiConfig,
                            环境: base.环境,
                            世界: base.世界,
                            社交: base.社交,
                            角色: base.角色,
                            gameConfig: openingGameConfig,
                            worldbooks: deps.worldbooks,
                            currentResponse: displayAiData,
                            stateBase: base,
                            signal: controller.signal,
                            onDelta: 开局地图更新非流式输出
                                ? undefined
                                : (_delta: string, accumulated: string) => {
                                    if (!开局请求有效()) return;
                                    设置开局地图更新进度({
                                        phase: 'start',
                                        text: '正在流式更新开局地图...',
                                        rawText: accumulated
                                    });
                                }
                        });
                        if (result.phase === 'error') {
                            throw new Error(result.statusText || '开局地图更新失败');
                        }
                        return result;
                    },
                    onError: (errorText) => {
                        设置开局地图更新进度({
                            phase: 'error',
                            text: `${errorText || '开局地图更新失败'}\n等待选择：重试当前阶段，或跳过继续。`
                        });
                    },
                    onSkip: (errorText) => {
                        设置开局地图更新进度({
                            phase: 'skipped',
                            text: `开局地图更新失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                        });
                    },
                    getErrorText: (error: any) => error?.message || '开局地图更新失败'
                });
                检查开局请求();
                const mapResult = mapStage.result;
                if (mapStage.completed && mapResult) {
                    const mapCommands = Array.isArray(mapResult.commands) ? mapResult.commands : [];
                    const mapStartIndex = (Array.isArray(displayAiData.tavern_commands) ? displayAiData.tavern_commands.length : 0) + 1;
                    if (mapCommands.length > 0) {
                        displayAiData = {
                            ...displayAiData,
                            tavern_commands: [
                                ...(Array.isArray(displayAiData.tavern_commands) ? displayAiData.tavern_commands : []),
                                ...mapCommands
                            ]
                        };
                        应用2_0开局增量命令(mapCommands);
                    }
                    设置开局地图更新进度({
                        phase: mapResult.phase,
                        text: mapResult.statusText || (mapCommands.length > 0 ? '开局地图更新完成。' : '世界基底地图已完整，本回合无需追加新地点。'),
                        rawText: mapResult.rawText,
                        commandTexts: 构建带索引命令文本(mapCommands, mapStartIndex)
                    });
                }
            }

            // 玩家反馈：女主跟主角同场，却没有出现在地图上。
            // 根因：回合流程会调「同步当前视角在场状态」按对白发送者标记在场，开局流程漏了这一步，
            // 于是女主虽然在正文开口说话、档案里也在社交列表，是否在场却仍是 false → 位置同步跳过她。
            finalSocial = 同步当前视角在场状态(
                displayAiData,
                finalSocial,
                finalRole?.姓名 || normalizedOpeningRole?.姓名,
                finalEnv?.具体地点 || finalEnv?.小地点 || ''
            );
            // 所有开局阶段落盘后先补录未登记房间、再零成本补齐无房场所、细化房间并同步在场 NPC 位置与地图节点人物列表
            finalWorld = 补录环境所在房间(finalWorld, finalEnv);
            const repairedV2Opening = 自动补齐无房场所状态({
                world: finalWorld,
                env: finalEnv,
                social: finalSocial,
                bodyText: 提取响应完整正文文本(displayAiData)
            });
            finalWorld = repairedV2Opening.world;
            finalEnv = repairedV2Opening.env;
            finalEnv = 细化环境所在房间(finalWorld, finalEnv, finalSocial);
            finalSocial = 同步在场NPC当前位置(finalSocial, finalEnv, finalWorld);
            finalWorld = 同步地图节点人物列表(
                finalWorld,
                finalEnv,
                finalSocial,
                finalRole?.姓名 || normalizedOpeningRole?.姓名 || ''
            );
            // 全部开局阶段（主剧情 / 导演推演 / 变量生成 / 地图）此时才落盘完毕，衣着保险只能放在这里：
            // 提前到 AI 数据落地之前会先占住槽位，把 AI 生成的衣物挤成背包里的重复件。
            finalRole = deps.规范化角色物品容器映射(
                补齐开局基础衣着(finalRole, { 题材模式: options?.开局配置?.题材模式 }),
                {
                    启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统,
                    题材模式: options?.开局配置?.题材模式
                }
            );
            修补开局角色姓名占位(finalRole, normalizedOpeningRole);
            const finalGameTime = 环境时间转标准串(finalEnv) || initialGameTime;
            finalStory = deps.规范化剧情状态(finalStory, finalEnv);

            finalSocial = deps.规范化社交列表(补录公开局外人物({ social: finalSocial, playerName: finalRole.姓名,
                logs: displayAiData.logs || [], directorBible: postState.directorBible, tasks: finalTasks }), { 合并同名: false });

            deps.设置角色(finalRole);
            deps.设置环境(finalEnv);
            deps.设置社交(finalSocial);
            deps.设置世界(finalWorld);
            deps.设置战斗(finalBattle);
            deps.设置玩家门派(finalSect);
            deps.设置剧情(finalStory);
            deps.设置剧情规划(finalStoryPlan);
            if (finalHeroinePlan) deps.设置女主剧情规划(finalHeroinePlan);
            deps.设置导演圣经?.(postState.directorBible);
            deps.设置上一回合导演圣经?.(openingDirectorBible);
            deps.setWorldEvents(finalWorldEvents);
            deps.设置任务列表(finalTasks);
            deps.设置约定列表(finalAgreements);
            deps.设置游戏初始时间(postState.gameInitialTime || finalGameTime);
            deps.应用并同步记忆系统(finalMemory);

            const committedAiMsg = buildV2OpeningAiMsg(finalGameTime);
            const committedHistory = [committedAiMsg];
            deps.设置历史记录(committedHistory);
            deps.记录变量生成上下文({
                playerInput: '',
                response: displayAiData
            });
            if (finalSocial.length > 0) {
                try {
                    deps.触发新增NPC自动生图(finalSocial);
                } catch (err) {
                    console.warn('2.0开局NPC自动生图触发失败', err);
                }
            }
            void 安全触发开局主角自动生图(deps.触发主角自动生图, finalRole, '主角开局2.0生图触发');
            const openingBodyText = (Array.isArray(displayAiData.logs) ? displayAiData.logs : [])
                .map((l: any) => (l?.text || '').trim())
                .filter(Boolean)
                .join('\n');
            if (openingBodyText) {
                deps.触发场景自动生图({
                    response: displayAiData,
                    bodyText: openingBodyText,
                    env: finalEnv,
                    turnNumber: 1,
                    source: 'auto',
                    autoApply: true
                });
            }
            void deps.performAutoSave({
                history: committedHistory,
                role: finalRole,
                env: finalEnv,
                social: finalSocial,
                world: finalWorld,
                battle: finalBattle,
                sect: finalSect,
                tasks: finalTasks,
                agreements: finalAgreements,
                story: finalStory,
                storyPlan: finalStoryPlan,
                heroinePlan: finalHeroinePlan,
                fandomStoryPlan: contextData.同人剧情规划,
                fandomHeroinePlan: contextData.同人女主剧情规划,
                directorBible: postState.directorBible,
                lastTurnDirectorBible: openingDirectorBible,
                worldEvents: finalWorldEvents,
                场外对话: [],
                场外交易暂存: [],
                场外战果暂存: [],
                memory: finalMemory,
                openingConfig: options?.开局配置
            });
            return;
        }
        const openingHasNarrativeConstraint = 是否有叙事约束((openingStatePayload?.角色 || deps.角色)?.天赋列表);
        let openingPromptSnapshot = classic ? promptSnapshot : promptSnapshot.map(p => {
            if (p.id === 'core_cot') {
                return {
                    ...核心_开局思维链,
                    id: 'core_cot',
                    内容: 获取开局思维链提示词(openingGameConfig, { hasNarrativeConstraint: openingHasNarrativeConstraint }),
                    启用: true
                };
            }
            return p;
        });
        const openingTavernPresetModeEnabled = 酒馆预设模式可用(openingGameConfig);
        const openingDeepSeekMode = openingGameConfig.主剧情消息模式;
        const openingDeepSeekModeEnabled = openingDeepSeekMode === 'DeepSeek标准' || openingDeepSeekMode === 'DeepSeek锁格式';
        const openingGLMModeEnabled = openingDeepSeekMode === 'GLM标准' || openingDeepSeekMode === 'GLM锁格式';
        const openingRuntimeGptMode = (
            openingGameConfig.启用GPT模式 === true
            || openingDeepSeekMode === 'GPT'
            || openingDeepSeekModeEnabled
            || openingGLMModeEnabled
        );
        const openingDeepSeekPrefixMode = openingDeepSeekMode === 'DeepSeek锁格式'
            && openingGameConfig.DeepSeek策略?.开局策略 === '锁头开局'
            && openingGameConfig.DeepSeek策略?.启用Prefix能力探测 !== false;
        const openingGLMPrefixMode = openingDeepSeekMode === 'GLM锁格式'
            && openingGameConfig.GLM策略?.开局策略 === '锁头开局'
            && openingGameConfig.GLM策略?.启用Prefix能力探测 !== false;
        const openingGLMHTMLCommentThinking = openingGLMModeEnabled && openingGameConfig.GLM策略?.启用HTML注释思维链 !== false;
        const openingRealmPromptRaw = 启用修炼体系
            ? (openingPromptSnapshot.find((item) => item.id === 'core_realm')?.内容 || '').trim()
            : '';
        const 同人已启用 = Boolean(
            options?.开局配置?.同人融合?.enabled
            && typeof options?.开局配置?.同人融合?.作品名 === 'string'
            && options.开局配置.同人融合.作品名.trim()
        );
        let openingRealmPrompt = openingRealmPromptRaw.includes('开局后此处会被完整替换')
            ? ''
            : openingRealmPromptRaw;
        let openingRealmValidation = 启用修炼体系
            ? 校验境界体系提示词完整性(openingRealmPrompt)
            : { ok: true, normalizedText: '', reason: '' };
        if (启用修炼体系 && openingRealmValidation.ok) {
            openingRealmPrompt = openingRealmValidation.normalizedText;
            if (openingRealmPrompt !== openingRealmPromptRaw) {
                openingPromptSnapshot = 写入或插入提示词(
                    openingPromptSnapshot,
                    核心_境界体系.id,
                    核心_境界体系,
                    openingRealmPrompt
                );
            }
        }
        if (启用修炼体系 && 同人已启用 && !openingRealmValidation.ok) {
            deps.设置历史记录([
                ...pendingHistory,
                {
                    role: 'assistant',
                    content: '【生成中】同人境界体系预生成...',
                    timestamp: Date.now() + 1
                }
            ]);
            const generatedOpeningRealmPrompt = await textAIService.generateFandomRealmData(
                {
                    openingConfig: options?.开局配置
                },
                apiForOpening,
                undefined,
                '【开局用途】本次生成结果会先用于第0回合开局。请优先保证主角初始境界、开场出场 NPC、门派前辈、潜在敌手与第一幕冲突都能直接按原著体系落位，不要只写抽象高端设定。'
            );
            检查开局请求();
            openingRealmValidation = 校验境界体系提示词完整性(generatedOpeningRealmPrompt);
            if (!openingRealmValidation.ok) {
                throw new Error('同人开局前置失败：境界体系生成结果仍不完整，已阻止继续使用默认体系开局。');
            }
            openingRealmPrompt = openingRealmValidation.normalizedText;
            openingPromptSnapshot = 写入或插入提示词(
                openingPromptSnapshot,
                核心_境界体系.id,
                核心_境界体系,
                openingRealmPrompt
            );
            deps.setPrompts(openingPromptSnapshot);
            await dbService.保存设置(设置键.提示词池, openingPromptSnapshot).catch((error) => {
                recordDiagnosticLog('error', ['开局持久化同人境界体系失败', {
                    message: error?.message || '',
                    stack: typeof error?.stack === 'string' ? error.stack : undefined
                }]);
                console.error('开局前置持久化同人境界体系失败', error);
            });
            检查开局请求();
        }
        const fandomPromptBundle = 构建同人运行时提示词包({
            openingConfig: options?.开局配置,
            realmPrompt: openingRealmPrompt
        });
        const openingTaskPrompt = 按功能开关过滤提示词内容(获取内置提示词槽位内容({
            entries: deps.builtinPromptEntries,
            slotId: openingGameConfig.启用饱腹口渴系统 === false
                ? 世界书本体槽位.开局初始化任务_禁用生存
                : 世界书本体槽位.开局初始化任务_启用生存,
            fallback: 获取开场初始化任务提示词(openingGameConfig, options?.开局配置),
            识别内置默认: classic ? { 内容: 获取开场初始化任务提示词({
                启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统
            }) } : undefined
        }), openingGameConfig);
        const openingTaskPromptWithFandom = 按功能开关过滤提示词内容([
            openingTaskPrompt,
            fandomPromptBundle.开局任务补丁
        ]
            .filter(Boolean)
            .join('\n\n')
            .trim(), openingGameConfig);
        const filteredOpeningNovelDecompositionPrompt = 按功能开关过滤提示词内容(
            openingNovelDecompositionPrompt,
            openingGameConfig
        );
        const openingNovelDecompositionSystemPrompt = filteredOpeningNovelDecompositionPrompt
            ? `【小说分解章节锚点】\n${filteredOpeningNovelDecompositionPrompt}`
            : '';

        // 开局 COT 只用于这次请求，境界体系等持久化步骤仍使用原有提示词池。
        const openingRequestPromptPool = (() => {
            if (!classic) return openingPromptSnapshot;
            const customOpeningCot = openingPromptSnapshot.find(p => p.id === 核心_开局思维链.id);
            const mainCot = openingPromptSnapshot.find(p => p.id === 'core_cot');
            return [
                ...openingPromptSnapshot.filter(p => p.id !== 'core_cot' && p.id !== 核心_开局思维链.id),
                {
                    ...核心_开局思维链,
                    ...customOpeningCot,
                    id: 'core_cot',
                    内容: customOpeningCot?.内容 ?? 获取开局思维链提示词(openingGameConfig, { hasNarrativeConstraint: openingHasNarrativeConstraint }),
                    启用: customOpeningCot?.启用 ?? (mainCot?.启用 !== false)
                }
            ];
        })();
        const openingContext = await deps.构建系统提示词(
            openingRequestPromptPool,
            openingMem,
            contextData.社交 || [],
            openingStatePayload,
            {
                禁用世界演变分流: true,
                注入剧情推动协议: false,
                注入女主剧情规划协议: false,
                世界书作用域: openingTavernPresetModeEnabled ? ['opening', 'tavern'] : ['opening'],
                世界书附加文本: [
                    openingTaskPromptWithFandom,
                    openingNovelDecompositionSystemPrompt,
                    构建开局配置提示词(options?.开局配置),
                    typeof options?.开局额外要求 === 'string' ? options.开局额外要求 : '',
                    (openingGameConfig as any)?.activeModuleExtraRules || ''
                ],
                openingConfig: options?.开局配置,
                强制剧情COT提示词ID: 'core_cot',
                启用2_0剧情引擎: openingGameConfig.启用2_0剧情引擎
            }
        );

        检查开局请求();
        streamMarker = Date.now();
        if (useStreaming) {
            const openingStreamWaitingStartedAt = Date.now();
            deps.设置历史记录([
                ...pendingHistory,
                {
                    role: 'assistant',
                    content: '',
                    timestamp: streamMarker,
                    gameTime: 环境时间转标准串(openingEnv) || '未知时间'
                }
            ]);
            let pulse = 0;
            openingStreamHeartbeat = setInterval(() => {
                if (!开局请求有效() || openingDeltaReceived || openingAnyDeltaReceived) return;
                pulse = (pulse + 1) % 4;
                const dots = '.'.repeat(pulse) || '.';
                const waitingMs = Date.now() - openingStreamWaitingStartedAt;
                const 等待秒 = Math.max(0, Math.round(waitingMs / 1000));
                const waitingText = waitingMs >= 开场剧情慢首包提示毫秒
                    ? `【等待中】开场剧情首包较慢，已等待 ${等待秒} 秒${dots}\n部分渠道不支持逐字返回，会在生成完成后一次性给出全文，请继续等待。`
                    : `【生成中】开场剧情生成${dots}`;
                deps.设置历史记录(prev => prev.map(item => {
                    if (
                        item.timestamp === streamMarker &&
                        item.role === 'assistant' &&
                        !item.structuredResponse
                    ) {
                        return { ...item, content: waitingText };
                    }
                    return item;
                }));
            }, 420);
        }

        const openingCotPseudoEnabled = (openingDeepSeekModeEnabled || openingGLMModeEnabled) ? false : openingGameConfig.启用COT伪装注入 !== false;
        const openingLengthRequirementPrompt = openingContext.contextPieces.字数要求提示词
            || 构建字数要求提示词(1000, classic);
        const openingDisclaimerRequirementPrompt = openingContext.contextPieces.免责声明输出提示词 || undefined;
        const openingOutputProtocolPrompt = openingContext.contextPieces.输出协议提示词;
        const openingPerspectivePrompt = openingContext.contextPieces.叙事人称提示词 || '';
        const openingStyleAssistantPrompt = 按功能开关过滤提示词内容(
            获取内置提示词槽位内容({
                entries: deps.builtinPromptEntries,
                slotId: 获取剧情风格内置槽位('opening', openingGameConfig.剧情风格, openingGameConfig?.NTL后宫档位),
                识别内置默认: classic ? {
                    内容: 构建剧情风格助手提示词(openingGameConfig.剧情风格, openingGameConfig?.NTL后宫档位)
                } : undefined,
                fallback: 构建剧情风格助手提示词(
                    openingGameConfig.剧情风格,
                    openingGameConfig?.NTL后宫档位,
                    openingGameConfig
                )
            }),
            openingGameConfig
        );
        const openingRealWorldModePrompt = openingGameConfig.启用真实世界模式 === true
            ? 获取内置提示词槽位内容({
                entries: deps.builtinPromptEntries,
                slotId: 世界书本体槽位.真实世界模式,
                fallback: 构建真实世界模式提示词(openingGameConfig)
            })
            : '';
        const openingDeepSeekModePrompt = 获取DeepSeek主剧情兼容提示词(openingGameConfig);
        const openingGLMModePrompt = 获取GLM主剧情兼容提示词(openingGameConfig);
        const openingTraditionalChinesePrompt = 获取繁体输出指令(openingGameConfig);
        const openingCotPseudoPrompt = openingCotPseudoEnabled
            ? 构建COT伪装提示词(
                openingGameConfig,
                openingContext.contextPieces.AI角色声明
            )
            : '';
        const openingCotPrompt = [
            openingContext.contextPieces.COT提示词,
            fandomPromptBundle.开局COT补丁
        ]
            .filter(Boolean)
            .join('\n\n')
            .trim();
        const openingNormalizedExtraPrompt = !openingTavernPresetModeEnabled
            ? 按功能开关过滤提示词内容(
                构建运行时额外提示词(openingGameConfig.额外提示词 || '', openingGameConfig),
                openingGameConfig
            )
            : '';
        const openingCustomExtraPrompt = typeof options?.开局额外要求 === 'string'
            ? options.开局额外要求.trim()
            : '';
        const openingCombinedExtraPrompt = [
            openingNormalizedExtraPrompt,
            openingCustomExtraPrompt ? `【开局额外要求】\n${openingCustomExtraPrompt}` : ''
        ]
            .filter(Boolean)
            .join('\n\n')
            .trim();
        const openingNarrativeConstraintBlock = 提取叙事约束块(
            (openingStatePayload?.角色 || deps.角色)?.天赋列表
        );
        const openingLatestUserInputRole: 'assistant' | 'user' = (
            openingTavernPresetModeEnabled
            || openingRuntimeGptMode
            || openingDeepSeekModeEnabled
        ) ? 'user' : 'assistant';

        const playerSetupContext = [
            ...(openingNarrativeConstraintBlock ? [openingNarrativeConstraintBlock, ''] : []),
            '【本次任务】',
            '请基于 world_prompt、下列主角建档信息、当前标签协议与开局额外要求，生成第0回合开场，并输出自然语言、完整详细的 `<变量规划>` 作为本回合初始化结果说明。',
            '不要把下列建档信息视为已经自动注入前端变量或已自动写入当前状态；除非你在 `<变量规划>` 中明确列出需要初始化的内容，否则这些内容都不算已进入本回合初始化结果。',
            '',
            按功能开关过滤提示词内容(fandomPromptBundle.开局任务补丁, openingGameConfig),
            '',
            openingRoleSetupText,
            '',
            openingPartnerSetupText,
            '',
            openingConfigText,
            '',
            '【执行要求】',
            '- 先完成沉浸式第一幕，再把需要落地的可写域整理成完整详细的 `<变量规划>`。',
            '- `<变量规划>` 要把初始化结果详细写清，确保前台初始化信息完整、清楚、可直接承接。',
            '- 第0回合 `<变量规划>` 不是摘要，而是第1回合直接使用的完整前台初始化稿；就算某部分主要承接建档，也要把当前终态、成立依据、新增对象或字段、本回合已发生变化写清。',
            '- `<变量规划>` 一律用自然语言写成说明稿，不要写命令语法或伪 JSON。'
        ].join('\n');
        const openingLatestUserInputAsModel = 包装繁体任务提示([
            playerSetupContext,
            '\n以下为最新任务要求：',
            `<用户输入>${openingTaskPrompt}</用户输入>`
        ].join('\n'), openingGameConfig);
        const openingLatestUserInputForTavern = 包装繁体任务提示([
            openingLatestUserInputAsModel,
            openingCustomExtraPrompt ? `【开局额外要求】\n${openingCustomExtraPrompt}` : ''
        ]
            .filter(Boolean)
            .join('\n\n')
            .trim(), openingGameConfig);
        const openingCotPromptForTavern = (() => {
            if (classic) return openingCotPrompt;
            const source = openingCotPrompt || (openingPromptSnapshot.find((p) => p.id === 'core_cot')?.内容 || 核心_开局思维链.内容 || '').trim();
            if (!source) return '';
            return source;
        })();
        let openingOrderedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
        if (openingTavernPresetModeEnabled) {
            openingOrderedMessages = 构建酒馆预设消息链({
                config: openingGameConfig,
                context: openingContext,
                chatHistory: [],
                latestUserInput: openingLatestUserInputForTavern,
                playerName: openingStatePayload?.角色?.姓名 || deps.角色?.姓名 || '',
                playerRole: openingStatePayload?.角色 || deps.角色,
                overrideCotPrompt: openingCotPromptForTavern,
                overrideStoryAppendPrompt: openingNovelDecompositionSystemPrompt,
                worldbookExtraTexts: [
                    openingPerspectivePrompt,
                    openingStyleAssistantPrompt,
                    openingRealWorldModePrompt,
                    openingDeepSeekModePrompt,
                    openingTraditionalChinesePrompt,
                    openingCombinedExtraPrompt,
                    openingDisclaimerRequirementPrompt || ''
                ]
            });
        } else {
            const pushOpening = (
                role: 'system' | 'user' | 'assistant',
                content?: string,
                pushOptions?: { openingUserInput?: boolean }
            ) => {
                const trimmed = (content || '').trim();
                if (!trimmed) return;
                const normalizedRole: 'system' | 'user' | 'assistant' = role;
                openingOrderedMessages.push({ role: normalizedRole, content: trimmed });
            };
            pushOpening('system', openingContext.contextPieces.叙事约束提示词);
            pushOpening('system', openingContext.contextPieces.AI角色声明);
            pushOpening('system', openingContext.contextPieces.worldPrompt);
            pushOpening('system', openingContext.contextPieces.同人设定摘要);
            pushOpening('system', openingContext.contextPieces.境界体系提示词);
            pushOpening('system', openingNovelDecompositionSystemPrompt);
            pushOpening('system', openingContext.contextPieces.otherPrompts);
            pushOpening('system', openingContext.contextPieces.难度设置提示词);
            pushOpening('system', openingContext.contextPieces.叙事人称提示词);
            pushOpening('system', openingContext.contextPieces.字数设置提示词);
            pushOpening('system', openingStyleAssistantPrompt);
            pushOpening('system', openingRealWorldModePrompt);
            pushOpening('system', openingDeepSeekModePrompt);
            pushOpening('system', openingGLMModePrompt);
            pushOpening('system', openingTraditionalChinesePrompt);
            pushOpening('user', openingCombinedExtraPrompt);
            pushOpening('user', openingDisclaimerRequirementPrompt || '');
            pushOpening('system', openingCotPrompt);
            pushOpening(openingLatestUserInputRole, openingLatestUserInputAsModel, { openingUserInput: true });
            if (!openingRuntimeGptMode) {
                pushOpening('user', 包装繁体任务提示('开始任务', openingGameConfig));
            }
            if (openingCotPseudoEnabled) {
                pushOpening('assistant', openingCotPseudoPrompt);
            }
            if (openingDeepSeekPrefixMode) {
                openingOrderedMessages.push({ role: 'assistant', content: '<thinking>\n', prefix: true } as any);
            }
            if (openingGLMPrefixMode) {
                openingOrderedMessages.push({ role: 'assistant', content: openingGLMHTMLCommentThinking ? '<!-- \n' : '<thinking>\n', prefix: true } as any);
            }
        }

        // 同人运行时提示词包只依赖提示词快照，提前构建：省次数协议在构造变量审计重点时就要读 enabled，
        // 留在主剧情之后会形成 TDZ 引用（开局只要开启省次数就会抛 ReferenceError）。
        const openingWorldPrompt = 按功能开关过滤提示词内容(
            读取提示词内容(openingPromptSnapshot, 'core_world'),
            openingGameConfig
        );
        const openingRealmPromptNormalized = (() => {
            if (!启用修炼体系) return '';
            const raw = 读取提示词内容(openingPromptSnapshot, 'core_realm');
            return raw.includes('开局后此处会被完整替换') ? '' : raw;
        })();
        const openingWorldEvolutionPrompt = 按功能开关过滤提示词内容(
            读取提示词内容(openingPromptSnapshot, 'stat_world_evo') || ((数值_世界演化.内容 || '').trim()),
            openingGameConfig
        );
        const openingRuntimeFandomBundle = 构建同人运行时提示词包({
            openingConfig: options?.开局配置,
            worldPrompt: openingWorldPrompt,
            realmPrompt: openingRealmPromptNormalized
        });

        // ── 省次数模式（开局）──
        // 把文章优化/变量生成/动态世界/规划分析/地图更新并进这次开场主剧情请求，
        // 后续阶段直接解析分节，不再各发一次请求。开关默认跟随总开关，可在设置里单独关掉。
        const 省次数总开关开启 = 省次数模式已启用(deps.apiConfig);
        const 省次数指定接口 = 省次数总开关开启 ? 获取省次数模式接口配置(deps.apiConfig) : null;
        const 省次数基础可用 = Boolean(
            省次数总开关开启
            && deps.apiConfig?.功能模型占位?.省次数模式包含开局 !== false
            && 省次数指定接口
            && 接口配置是否可用(省次数指定接口)
        );
        const 开局省次数环节: 省次数环节[] = [];
        if (省次数基础可用) {
            if (deps.文章优化功能已开启() && 接口配置是否可用(获取文章优化接口配置(deps.apiConfig))) 开局省次数环节.push('polish');
            if (接口配置是否可用(获取变量计算接口配置(deps.apiConfig))) 开局省次数环节.push('variable');
            if (deps.apiConfig?.功能模型占位?.世界演变功能启用 !== false
                && 接口配置是否可用(获取世界演变接口配置(deps.apiConfig))) 开局省次数环节.push('world');
            if (deps.apiConfig?.功能模型占位?.规划分析功能启用 !== false
                && 接口配置是否可用(获取规划分析接口配置(deps.apiConfig))) 开局省次数环节.push('planning');
            if (deps.apiConfig?.功能模型占位?.地图生成功能启用 !== false
                && 接口配置是否可用(获取地图自动更新接口配置(deps.apiConfig))) 开局省次数环节.push('map');
        }
        // 没有任何可合并环节时不要切换到省次数接口，否则只是换了模型、并没有省下请求。
        const 开局使用省次数模式 = 省次数基础可用 && 开局省次数环节.length > 0;
        // 润色阶段在省次数模式下不再单独请求，用户自定义提示词与字数/人称约束必须提前写进协议。
        const 开局省次数润色补充指令 = 开局省次数环节.includes('polish')
            ? (() => {
                const 配置提示词 = deps.apiConfig?.功能模型占位?.文章优化提示词;
                const 自定义提示词 = classic ? 选择经典文章优化提示词(配置提示词)
                    : (typeof 配置提示词 === 'string' ? 配置提示词.trim() : '');
                const 字数要求 = Number(openingGameConfig.字数要求) || 0;
                const 叙事人称 = openingGameConfig.叙事人称 || '第二人称';
                return [
                    自定义提示词 ? `【用户配置的文章优化提示词 · 必须遵守】\n${自定义提示词}` : '',
                    classic ? 构建文章优化思维链(true) : '',
                    '【本回合润色硬约束 · 必须遵守】',
                    字数要求 > 0 ? `- 润色后正文保持在 ${字数要求} 字左右，不得压缩成大纲、摘要或设定说明。` : '',
                    '- 角色对白必须单独成行并以【角色名】开头；旁白只写动作、环境与心理，不得把对白混进旁白行。',
                    '- 禁止在【旁白】/【角色名】行用（）或()补充描写；括号信息改写成独立句并入动作链。',
                    `- 叙事人称固定为${叙事人称}。`,
                    '- 开局第0回合没有玩家输入，不得替玩家补写关键决策或台词。'
                ].filter(Boolean).join('\n');
            })()
            : '';
        // 变量阶段在省次数模式下不再单独请求，开局专属的初始化要求、审计重点与变量世界书规则
        // 必须一起进协议——否则预取分节会让变量工作流直接解析，这些要求就彻底丢了。
        const 开局省次数变量补充规则 = 开局省次数环节.includes('variable')
            ? [
                '【开局变量初始化要求 · 必须遵守】',
                '本分节是第 0 回合的前台变量初始化结果：该成立的对象、字段与终态都要用 <命令> 明确落地，不能只写摘要或「无变化」。',
                构建开局变量生成附加提示词(options?.开局配置),
                构建开局变量生成审计重点({ fandomEnabled: openingRuntimeFandomBundle.enabled }),
                按功能开关过滤提示词内容(构建世界书注入文本({
                    books: deps.worldbooks,
                    scopes: ['variable_calibration'],
                    environment: openingStatePayload.环境,
                    social: contextData.社交 || [],
                    history: [],
                    // 正文此刻还没生成，世界书只按开局环境/社交注入。
                    extraTexts: [],
                    gameConfig: openingGameConfig
                }).combinedText, openingGameConfig)
            ].filter(Boolean).join('\n\n')
            : '';
        // 规划阶段在省次数模式下也不单独请求，开局规划初始化要求与 story_plan 世界书规则必须提前进协议。
        const 开局省次数规划补充规则 = 开局省次数环节.includes('planning')
            ? (() => {
                const 女主规划启用 = options?.开局配置?.启用女主剧情规划 !== undefined
                    ? options.开局配置.启用女主剧情规划 === true
                    : openingGameConfig.启用女主剧情规划 === true;
                return [
                    开局规划初始化附加提示词,
                    构建开局规划初始化审计重点({
                        fandomEnabled: openingRuntimeFandomBundle.enabled,
                        heroineEnabled: 女主规划启用
                    }),
                    按功能开关过滤提示词内容(构建世界书注入文本({
                        books: deps.worldbooks,
                        scopes: 女主规划启用 ? ['story_plan', 'heroine_plan'] : ['story_plan'],
                        environment: openingStatePayload.环境,
                        social: contextData.社交 || [],
                        world: openingStatePayload.世界,
                        history: [],
                        // 正文此刻还没生成，世界书只按开局环境/社交/世界注入。
                        extraTexts: [],
                        gameConfig: openingGameConfig
                    }).combinedText, openingGameConfig),
                    按功能开关过滤提示词内容(openingRuntimeFandomBundle.同人设定摘要, openingGameConfig),
                    启用修炼体系 ? openingRuntimeFandomBundle.境界母板补丁 : '',
                    openingTraditionalChinesePrompt
                ].filter(Boolean).join('\n\n');
            })()
            : '';
        const 开局省次数附加协议 = 开局省次数环节.length > 0
            ? 构建省次数附加输出协议(开局省次数环节, 开局省次数润色补充指令, 开局省次数变量补充规则, 开局省次数规划补充规则)
            : '';
        if (开局省次数附加协议) {
            // 附加协议放在消息链末尾；尾部是 assistant 前缀时插到前缀之前，避免破坏续写结构。
            const 列表 = [...openingOrderedMessages];
            const 尾部 = 列表[列表.length - 1];
            const 协议消息 = { role: 'user' as const, content: 开局省次数附加协议 };
            openingOrderedMessages = (尾部?.role === 'assistant' && (尾部 as any).prefix === true)
                ? [...列表.slice(0, -1), 协议消息, 尾部]
                : [...列表, 协议消息];
        }
        const apiForOpeningRequest = 补全开场剧情默认输出预算(
            开局使用省次数模式
                ? (省次数指定接口 as 当前可用接口结构)
                : apiForOpening
        );
        const openingAutoRetryEnabled = deps.游戏设置启用自动重试(openingGameConfig);
        openingInputTokens = deps.估算消息Token(openingOrderedMessages, apiForOpeningRequest?.model);
        recordDiagnosticLog('info', ['开局主剧情请求开始', {
            stage: 'opening_story',
            model: apiForOpeningRequest?.model || '',
            supplier: apiForOpeningRequest?.供应商 || '',
            baseUrlHost: 读取接口主机(apiForOpeningRequest?.baseUrl),
            streaming: useStreaming,
            maxTokens: apiForOpeningRequest?.maxTokens,
            inputTokens: openingInputTokens,
            messageCount: openingOrderedMessages.length,
            validateTagCompleteness: openingGameConfig.启用标签检测完整性 === true,
            enableTagRepair: openingGameConfig.启用标签修复 !== false,
            requireActionOptionsTag: openingGameConfig.启用行动选项 !== false,
            autoRetryEnabled: openingAutoRetryEnabled,
            singleCallMode: 开局使用省次数模式,
            singleCallStages: 开局省次数环节
        }]);
        const npcNameContext = await buildNpcTemplateNameContext(
            { ...openingStatePayload, ...options?.命令基态, 社交: options?.命令基态?.社交 ?? contextData.社交 ?? [] },
            options?.开局配置, options?.开局额外要求 || ''
        );
        const aiResult = await deps.执行带自动重试的生成请求<textAIService.StoryResponseResult>({
            enabled: openingAutoRetryEnabled,
            onRetry: (attempt, maxAttempts, reason) => {
                if (开局请求有效() && useStreaming && !openingAnyDeltaReceived) {
                    deps.设置历史记录(prev => deps.更新流式草稿为自动重试提示(prev, attempt, maxAttempts, reason));
                }
            },
            action: async (attempt, lastError) => {
                检查开局请求();
                if (useStreaming && !openingAnyDeltaReceived) {
                    openingDeltaReceived = false;
                }
                const openingRetryFormatPrompt = 构建开局自动重试格式提示(attempt, lastError);
                const openingMessagesForAttempt = 追加开局自动重试消息(openingOrderedMessages, openingRetryFormatPrompt);
                const requestOpeningStory = (
                    signal: AbortSignal,
                    markStreamActivity?: () => void,
                    resetWaitBudget?: () => void
                ) => textAIService.generateStoryResponse(
                        '',
                        '',
                        '',
                        apiForOpeningRequest,
                        signal,
                        useStreaming
                            ? {
                                stream: true,
                                onContinuationStart: () => resetWaitBudget?.(),
                                onDelta: (_delta, accumulated) => {
                                    if (!开局请求有效()) return;
                                    openingDeltaReceived = true;
                                    openingAnyDeltaReceived = true;
                                    if (openingStreamHeartbeat) {
                                        clearInterval(openingStreamHeartbeat);
                                        openingStreamHeartbeat = null;
                                    }
                                    markStreamActivity?.();
                                    deps.设置历史记录(prev => prev.map(item => {
                                        if (
                                            item.timestamp === streamMarker &&
                                            item.role === 'assistant' &&
                                            !item.structuredResponse
                                        ) {
                                            // 省次数模式下只把主剧情正文推给界面，避免附加分节在流式过程中闪现。
                                            const 可见草稿 = 开局省次数附加协议
                                                ? 过滤省次数流式草稿(accumulated)
                                                : accumulated;
                                            return { ...item, content: 可见草稿 };
                                        }
                                        return item;
                                    }));
                                }
                            }
                            : undefined,
                        openingTavernPresetModeEnabled ? '' : openingCombinedExtraPrompt,
                        {
                            orderedMessages: openingMessagesForAttempt,
                            naturalProse: naturalProseSnapshot,
                            classicNarrative: classic,
                            enableCotInjection: openingCotPseudoEnabled,
                            leadingSystemPrompt: openingContext.contextPieces.AI角色声明,
                            styleAssistantPrompt: [openingPerspectivePrompt, openingStyleAssistantPrompt, openingRealWorldModePrompt].filter(Boolean).join('\n\n'),
                            outputProtocolPrompt: openingOutputProtocolPrompt,
                            cotPseudoHistoryPrompt: openingCotPseudoPrompt,
                            lengthRequirementPrompt: openingLengthRequirementPrompt,
                            disclaimerRequirementPrompt: openingDisclaimerRequirementPrompt,
                            validateTagCompleteness: openingGameConfig.启用标签检测完整性 === true,
                            enableTagRepair: openingGameConfig.启用标签修复 !== false,
                            requireActionOptionsTag: openingGameConfig.启用行动选项 !== false,
                            // 省次数模式下先剥离 <省次数附加> 块再解析主剧情，避免分节命令污染正文协议。
                            stripSingleCallSections: Boolean(开局省次数附加协议),
                            // 变量分节可能需要定向补写：保留这次实际发送的主剧情消息作首轮配对。
                            captureRequestMessages: 开局省次数环节.includes('variable'),
                            prefixMode: openingDeepSeekPrefixMode || openingGLMPrefixMode,
                            disableThinking: (openingGameConfig.DeepSeek策略?.开局Thinking !== true) && (openingGameConfig.GLM策略?.开局Thinking !== true),
                            stripReasoning: (openingGameConfig.DeepSeek策略?.开局Thinking !== true) && (openingGameConfig.GLM策略?.开局Thinking !== true),
                            includeReasoning: (openingGameConfig.DeepSeek策略?.开局Thinking === true) || (openingGameConfig.GLM策略?.开局Thinking === true)
                        }
                    );
                const result = !useStreaming
                    ? await requestOpeningStory(controller.signal)
                    : await 执行开场剧情流式请求带空闲超时(
                        controller.signal,
                        (signal, markStreamActivity, resetWaitBudget) => requestOpeningStory(signal, markStreamActivity, resetWaitBudget),
                        获取游玩请求超时毫秒(openingGameConfig.游玩请求超时设置)
                    );
                if (openingGameConfig.启用正文词汇审查 !== false) {
                    校验响应未命中模板姓名黑名单(result.response, result.rawText, '开局主剧情', npcNameContext);
                }
                return result;
            }
        });
        检查开局请求();
        let aiData = aiResult.response;
        // 省次数模式：从这次请求的原始输出里拆出各阶段结果；缺分节时对应阶段自动降级回独立请求。
        const 开局省次数分节 = 开局省次数附加协议
            ? 提取省次数分节(aiResult.rawText).sections
            : {};
        if (开局省次数附加协议) {
            const 收到分节 = 开局省次数环节.filter(stage => Boolean(开局省次数分节[stage]));
            recordDiagnosticLog(收到分节.length === 0 ? 'warn' : 'info', [
                收到分节.length === 0 ? '开局省次数模式未收到任何分节，已全部降级为独立请求' : '开局省次数模式分节提取',
                {
                    enabledStages: 开局省次数环节,
                    receivedStages: 收到分节,
                    rawTextLength: typeof aiResult.rawText === 'string' ? aiResult.rawText.length : 0
                }
            ]);
        }
        recordDiagnosticLog('info', ['开局主剧情解析成功', {
            stage: 'opening_story',
            rawTextLength: typeof aiResult.rawText === 'string' ? aiResult.rawText.length : 0,
            logsCount: Array.isArray(aiData?.logs) ? aiData.logs.length : 0,
            commandCount: Array.isArray(aiData?.tavern_commands) ? aiData.tavern_commands.length : 0,
            hasShortTerm: typeof aiData?.shortTerm === 'string' && aiData.shortTerm.trim().length > 0,
            hasVariablePlan: typeof aiData?.t_var_plan === 'string' && aiData.t_var_plan.trim().length > 0,
            actionOptionsCount: Array.isArray(aiData?.action_options) ? aiData.action_options.length : 0,
            outputTokens: deps.估算AI输出Token(deps.获取原始AI消息(aiResult.rawText), apiForOpeningRequest?.model)
        }]);
        if (openingStreamHeartbeat) clearInterval(openingStreamHeartbeat);

        deps.设置开局主剧情进度({
            phase: 'done',
            text: '主剧情已生成，后续为独立初始化阶段。',
            rawText: typeof aiResult.rawText === 'string' ? aiResult.rawText : '',
            channelName: apiForOpeningRequest?.供应商 || '',
            modelName: apiForOpeningRequest?.model || ''
        });

        const rawCommandBaseState = options?.命令基态 || {
            角色: contextData.角色 || deps.角色,
            环境: contextData.环境 || deps.环境,
            社交: contextData.社交 || [],
            世界: contextData.世界 || deps.世界,
            战斗: contextData.战斗 || deps.战斗,
            玩家门派: contextData.玩家门派 || deps.玩家门派,
            任务列表: Array.isArray(contextData.任务列表) ? contextData.任务列表 : deps.任务列表,
            约定列表: Array.isArray(contextData.约定列表) ? contextData.约定列表 : deps.约定列表,
            剧情: deps.规范化剧情状态(contextData.剧情 || deps.剧情, contextData.环境 || deps.环境),
            剧情规划: deps.规范化剧情规划状态((contextData as any).剧情规划 ?? deps.剧情规划),
            女主剧情规划: deps.规范化女主剧情规划状态(contextData.女主剧情规划 ?? deps.女主剧情规划),
            同人剧情规划: deps.规范化同人剧情规划状态((contextData as any).同人剧情规划 ?? deps.同人剧情规划),
            同人女主剧情规划: deps.规范化同人女主剧情规划状态((contextData as any).同人女主剧情规划 ?? deps.同人女主剧情规划)
        };
        // 先发放基态的出身资产，再让变量命令基于同一份角色预检与结算。
        // 否则最终重放从未初始化的基态起步，随后首次发放资产会覆盖 AI 新增的背包与金钱。
        const commandBaseState: 开场命令基态 = {
            ...rawCommandBaseState,
            角色: deps.规范化角色物品容器映射(rawCommandBaseState.角色, {
                启用饱腹口渴系统: 规范化游戏设置(deps.gameConfig).启用饱腹口渴系统,
                题材模式: options?.开局配置?.题材模式,
                补建缺失装备引用: true
            })
        };
        const 保护开局门派 = <T extends 开场命令基态>(state: T): T => 保护开局生成门派状态(
            state,
            commandBaseState,
            options?.开局配置
        );
        let openingBodyText = 提取响应完整正文文本(aiData);
        let openingVariablePlanText = typeof aiData?.t_var_plan === 'string' ? aiData.t_var_plan.trim() : '';
        let openingPlanText = 提取响应规划文本(aiData);
        let responseForExecution: GameResponse = {
            ...aiData,
            tavern_commands: Array.isArray(aiData?.tavern_commands) ? [...aiData.tavern_commands] : []
        };
        let simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
        const 渲染开场结构化正文草稿 = () => {
            if (!useStreaming) return;
            const draftDisplayData: GameResponse = {
                ...aiData,
                tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
            };
            const draftTimestamp = Date.now();
            deps.设置历史记录(prev => 清理开局临时历史(prev.map(item => {
                if (
                    item.timestamp === streamMarker
                    && item.role === 'assistant'
                ) {
                    return {
                        ...item,
                        content: 'Opening Story',
                        structuredResponse: draftDisplayData,
                        rawJson: deps.获取原始AI消息(aiResult.rawText),
                        gameTime: 环境时间转标准串(simulatedOpeningState.环境) || item.gameTime || '未知时间',
                        inputTokens: openingInputTokens,
                        responseDurationSec: deps.计算回复耗时秒(openingRequestStartedAt, draftTimestamp),
                        outputTokens: deps.估算AI输出Token(deps.获取原始AI消息(aiResult.rawText), apiForOpeningRequest?.model)
                    };
                }
                return item;
            })));
        };
        渲染开场结构化正文草稿();
        const 立即并入开局变量状态 = (nextResponse: GameResponse) => {
            simulatedOpeningState = 保护开局门派(deps.processResponseCommands(nextResponse, commandBaseState));
            const appliedTime = 环境时间转标准串(simulatedOpeningState.环境);
            if (appliedTime) {
                deps.设置游戏初始时间(appliedTime);
            }
            return simulatedOpeningState;
        };
        let 主角开局生图已触发 = false;
        let 开局NPC生图已触发签名 = '';
        const 构建开局NPC生图签名 = (npcList: any[]): string => (
            (Array.isArray(npcList) ? npcList : [])
                .map((npc: any, index: number) => {
                    const id = typeof npc?.id === 'string' ? npc.id.trim() : '';
                    const name = typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '';
                    return id || name || `index:${index}`;
                })
                .filter(Boolean)
                .join('|')
        );
        const 尽早触发开局NPC生图 = (sourceState: any = simulatedOpeningState) => {
            const npcList = Array.isArray(sourceState?.社交) ? sourceState.社交 : [];
            if (npcList.length === 0) return;
            const signature = 构建开局NPC生图签名(npcList);
            if (!signature || 开局NPC生图已触发签名 === signature) return;
            开局NPC生图已触发签名 = signature;
            try {
                deps.触发新增NPC自动生图(npcList);
            } catch (error) {
                console.warn('开局 NPC 生图提前触发失败，已保持开局流程继续', error);
            }
        };
        const 尽早触发主角开局生图 = () => {
            if (主角开局生图已触发) return;
            主角开局生图已触发 = true;
            const trigger = deps.触发主角自动生图;
            void 安全触发开局主角自动生图(trigger, simulatedOpeningState.角色 || commandBaseState.角色, '主角开局生图触发');
        };
        let openingWorldInitUpdates: string[] = [];

        let openingPolishPrefetchConsumed = false;
        let openingMapPrefetchConsumed = false;
        const 消费开局阶段预取 = (stage: 'polish' | 'map') => {
            const consumed = stage === 'polish' ? openingPolishPrefetchConsumed : openingMapPrefetchConsumed;
            if (stage === 'polish') openingPolishPrefetchConsumed = true;
            else openingMapPrefetchConsumed = true;
            return consumed ? undefined : 开局省次数分节[stage];
        };
        const 开局文章优化变量可并行 = deps.文章优化功能已开启()
            && 接口配置是否可用(openingPolishApi)
            && 接口配置是否可用(openingVariableApi)
            && 获取开局阶段渠道键(openingPolishApi, apiForOpening) !== 获取开局阶段渠道键(openingVariableApi, apiForOpening);
        const 执行开局文章优化阶段 = () => 执行可重试开局阶段({
            stageId: 'polish', stageLabel: '开局文章优化',
            beforeAttempt: (attempt) => {
                设置开局文章优化进度({
                    phase: 'start',
                    text: attempt > 1
                        ? `正在重新优化开局正文...（第 ${attempt} 次手动重试）`
                        : (开局文章优化变量可并行 ? '正在并行优化开局正文...' : '正在优化开局正文...')
                });
            },
            onAutoRetry: (attempt, maxAttempts, reason) => {
                设置开局文章优化进度({
                    phase: 'start',
                    text: `开局文章优化请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                });
            },
            run: () => 执行开局正文润色(
                responseForExecution,
                aiResult.rawText,
                {
                    playerInput: '',
                    signal: controller.signal,
                    allowExpansionForLength: true,
                    minLength: openingGameConfig.字数要求,
                    classicNarrative: classic,
                    prefetchedRawText: 消费开局阶段预取('polish'),
                    onDelta: (_delta: string, accumulated: string) => {
                        if (!开局请求有效()) return;
                        设置开局文章优化进度({
                            phase: 'start',
                            text: '正在流式优化开局正文...',
                            rawText: accumulated
                        });
                    }
                }
            ),
            onError: (errorText, error) => {
                设置开局文章优化进度({
                    phase: 'error',
                    rawText: typeof error?.rawText === 'string' ? error.rawText : '',
                    text: `${errorText || '开局文章优化失败'}\n等待选择：重试当前阶段，或跳过继续。`
                });
            },
            onSkip: (errorText) => {
                设置开局文章优化进度({
                    phase: 'skipped',
                    text: `开局文章优化失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                });
            },
            getErrorText: (error: any) => error?.message || '开局文章优化失败'
        });
        const 应用开局文章优化结果 = (polishStage: any) => {
            const polished = polishStage?.result;
            if (polishStage?.completed && polished) {
                if (polished.applied) {
                    responseForExecution = {
                        ...polished.response,
                        tavern_commands: Array.isArray(responseForExecution.tavern_commands)
                            ? [...responseForExecution.tavern_commands]
                            : []
                    };
                    aiData = responseForExecution;
                    openingBodyText = 提取响应完整正文文本(aiData);
                    openingVariablePlanText = typeof aiData?.t_var_plan === 'string' ? aiData.t_var_plan.trim() : openingVariablePlanText;
                    openingPlanText = 提取响应规划文本(aiData) || openingPlanText;
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                    渲染开场结构化正文草稿();
                    设置开局文章优化进度({
                        phase: 'done',
                        text: `开局正文已优化（模型：${polished.response.body_optimized_model || '未知'}）。`,
                        rawText: polished.rawText || ''
                    });
                } else {
                    设置开局文章优化进度({
                        phase: 'skipped',
                        text: polished.error || '开局文章优化未应用，保留原文。',
                        rawText: polished.rawText || ''
                    });
                }
            }
        };
        let pendingOpeningPolishStage: Promise<any> | null = null;
        if (!deps.文章优化功能已开启()) {
            设置开局文章优化进度({
                phase: 'skipped',
                text: '文章优化功能未开启，已跳过。'
            });
        } else if (接口配置是否可用(openingPolishApi)) {
            if (开局文章优化变量可并行) {
                pendingOpeningPolishStage = 执行开局文章优化阶段();
                // 先登记拒绝处理，后续仍 await 原 Promise，保留取消/错误语义。
                void pendingOpeningPolishStage.catch(() => undefined);
            } else {
                应用开局文章优化结果(await 执行开局文章优化阶段());
            }
        } else {
            设置开局文章优化进度({
                phase: 'skipped',
                text: '文章优化独立链路未启用，已跳过。'
            });
        }

        if (接口配置是否可用(openingVariableApi)) {
            const variableStage = await 执行开局变量阶段(
                开局使用省次数模式 && !开局省次数分节.variable ? '省次数未返回变量分节，按所选模式独立生成。' : 开局文章优化变量可并行 ? '正在并行生成开局变量...' : '正在生成开局变量...',
                attempt => `正在重新生成开局变量...（第 ${attempt} 次手动重试）`,
                async (openingVariableRepair) => {
                    const openingCurrentGameTime = 环境时间转标准串(simulatedOpeningState.环境) || '未知时间';
                    const variableExtraPrompt = (deps.apiConfig?.功能模型占位?.变量生成模式 === 'single' || typeof 开局省次数分节.variable === 'string') ? (() => {
                        const openingVariableAudit = 构建开局变量生成审计重点({
                            fandomEnabled: openingRuntimeFandomBundle.enabled
                        });
                        const variableWorldbookExtra = 按功能开关过滤提示词内容(构建世界书注入文本({
                            books: deps.worldbooks,
                            scopes: ['variable_calibration'],
                            environment: simulatedOpeningState.环境,
                            social: simulatedOpeningState.社交,
                            history: [],
                            extraTexts: [openingBodyText, openingVariablePlanText],
                            gameConfig: openingGameConfig
                        }).combinedText, openingGameConfig);
                        return [
                            构建开局变量生成附加提示词(options?.开局配置),
                            openingVariableAudit,
                            variableWorldbookExtra
                        ]
                            .filter(Boolean)
                            .join('\n\n');
                    })() : '';
                    return 执行变量模型校准工作流(
                        {
                            playerInput: options?.开局额外要求 || '',
                            parsedResponse: responseForExecution,
                            // 省次数模式：本阶段结果已随开局主剧情带回，直接解析分节，不再单独请求。
                            prefetchedRawText: 开局省次数分节.variable,
                            // 补写首轮配对用主剧情实际请求+完整回答；缺分节降级独立请求时不传。
                            ...(typeof 开局省次数分节.variable === 'string' && aiResult.requestMessages?.length
                                ? { prefetchedFirstRound: { messages: aiResult.requestMessages, rawText: aiResult.rawText } }
                                : {}),
                            baseState: {
                                角色: commandBaseState.角色,
                                环境: commandBaseState.环境,
                                世界: commandBaseState.世界,
                                社交: commandBaseState.社交,
                                战斗: commandBaseState.战斗,
                                玩家门派: commandBaseState.玩家门派,
                                任务列表: commandBaseState.任务列表,
                                约定列表: commandBaseState.约定列表
                            },
                            promptPool: openingPromptSnapshot,
                            worldEvolutionEnabled: false,
                            builtinPromptEntries: deps.builtinPromptEntries,
                            worldbooks: deps.worldbooks,
                            signal: controller.signal,
                            extraPromptAppend: variableExtraPrompt,
                            openingConfig: options?.开局配置,
                            isOpeningRound: true,
                            openingVariableRepair: { ...openingVariableRepair, validateExecution: 构建开局变量落地预检(responseForExecution, commandBaseState, responseForExecution.tavern_commands || []) },
                            openingTaskContext: {
                                currentGameTime: openingCurrentGameTime,
                                openingRoleSetupText,
                                openingPartnerSetupText,
                                openingConfigText
                            },
                            onStepProgress: text => 设置开局变量生成进度({ phase: 'start', text }),
                            onStreamDelta: 开局变量计算非流式输出
                                ? undefined
                                : (_delta: string, accumulated: string) => {
                                    if (!开局请求有效()) return;
                                    设置开局变量生成进度({
                                        phase: 'start',
                                        text: '正在流式生成开局变量...',
                                        rawText: accumulated
                                    });
                                }
                        },
                        {
                            apiConfig: deps.apiConfig,
                            gameConfig: deps.gameConfig
                        }
                    );
                }
            );
            检查开局请求();
            const openingVariableResult = variableStage.result;
            const openingVariableStartIndex = (Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands.length : 0) + 1;
            if (variableStage?.completed) {
                const variableCommands = Array.isArray(openingVariableResult?.commands)
                    ? openingVariableResult.commands
                    : [];
                设置开局变量生成进度({
                    phase: 'done',
                    text: 开局变量补写完成文本(openingVariableResult) || (variableCommands.length > 0
                        ? '开局变量生成完成。' : '开局变量生成完成，本次未产生额外变量命令。'),
                    rawText: typeof openingVariableResult?.rawText === 'string' ? openingVariableResult.rawText : '',
                    commandTexts: 构建带索引命令文本(variableCommands, openingVariableStartIndex)
                });
                if (openingVariableResult && variableCommands.length > 0) {
                    responseForExecution = 合并变量生成结果到响应(responseForExecution, openingVariableResult);
                    aiData = {
                        ...aiData,
                        variable_calibration_report: responseForExecution.variable_calibration_report,
                        variable_calibration_commands: responseForExecution.variable_calibration_commands,
                        variable_calibration_model: responseForExecution.variable_calibration_model
                    };
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                    立即并入开局变量状态(responseForExecution);
                    设置开局变量生成进度({
                        phase: 'done',
                        text: 开局变量补写完成文本(openingVariableResult) || '开局变量生成完成，并已立即并入前台初始化状态。',
                        rawText: typeof openingVariableResult?.rawText === 'string' ? openingVariableResult.rawText : '',
                        commandTexts: 构建带索引命令文本(variableCommands, openingVariableStartIndex)
                    });
                    尽早触发开局NPC生图(simulatedOpeningState);
                    尽早触发主角开局生图();
                }
            }
        } else {
            设置开局变量生成进度({
                phase: 'skipped',
                text: '变量生成独立链路未启用，已跳过。'
            });
            尽早触发主角开局生图();
        }
        if (pendingOpeningPolishStage) {
            应用开局文章优化结果(await pendingOpeningPolishStage);
        }
        尽早触发主角开局生图();

        const worldEvolutionFeatureEnabled = deps.apiConfig?.功能模型占位?.世界演变功能启用 !== false;
        const planningFeatureEnabled = deps.apiConfig?.功能模型占位?.规划分析功能启用 !== false;
        const mapGenerationEnabled = deps.apiConfig?.功能模型占位?.地图生成功能启用 !== false;
        const 开局可用并行阶段 = [
            worldEvolutionFeatureEnabled && 接口配置是否可用(openingWorldApi)
                ? { id: 'world', channelKey: 获取开局阶段渠道键(openingWorldApi, apiForOpening) }
                : null,
            planningFeatureEnabled && 接口配置是否可用(openingPlanningApi)
                ? { id: 'planning', channelKey: 获取开局阶段渠道键(openingPlanningApi, apiForOpening) }
                : null,
            mapGenerationEnabled && 接口配置是否可用(openingMapApi)
                ? { id: 'map', channelKey: 获取开局阶段渠道键(openingMapApi, apiForOpening) }
                : null
        ].filter(Boolean) as Array<{ id: string; channelKey: string }>;
        const 开局后处理可并行 = 开局可用并行阶段.length > 1
            && new Set(开局可用并行阶段.map((item) => item.channelKey)).size === 开局可用并行阶段.length;
        let pendingOpeningWorldStage: Promise<any> | null = null;
        let pendingOpeningMapStage: Promise<any> | null = null;
        let openingMapProgressSettled = false;
        if (!worldEvolutionFeatureEnabled) {
            设置开局世界演变进度({
                phase: 'skipped',
                text: '动态世界功能未开启，已跳过。'
            });
        } else if (接口配置是否可用(openingWorldApi)) {
            const 运行开局动态世界阶段 = () => 执行可重试开局阶段({
                stageId: 'world', stageLabel: '开局动态世界',
                beforeAttempt: (attempt) => {
                    设置开局世界演变进度({
                        phase: 'start',
                        text: attempt > 1
                            ? `正在重新初始化动态世界...（第 ${attempt} 次手动重试）`
                            : (开局后处理可并行 ? '正在初始化动态世界...（与规划分析/地图更新并行）' : '正在初始化动态世界...')
                    });
                },
                onAutoRetry: (attempt, maxAttempts, reason) => {
                    设置开局世界演变进度({
                        phase: 'start',
                        text: `开局动态世界请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                    });
                },
                run: async () => {
                    const worldCommandTexts = 构建带索引命令文本(responseForExecution.tavern_commands || []);
                    const worldInitContext = 构建开局世界演变初始化上下文({
                        openingBodyText,
                        openingPlanText,
                        openingCommandTexts: worldCommandTexts,
                        currentGameTime: 环境时间转标准串(simulatedOpeningState.环境) || '未知时间'
                    });
                    const worldbookExtra = 按功能开关过滤提示词内容(构建世界书注入文本({
                        books: deps.worldbooks,
                        scopes: ['world_evolution'],
                        environment: simulatedOpeningState.环境,
                        world: simulatedOpeningState.世界,
                        history: [],
                        extraTexts: [openingBodyText, openingPlanText, ...worldCommandTexts],
                        gameConfig: openingGameConfig
                    }).combinedText, openingGameConfig);
                    const worldNovelDecompositionPrompt = await 获取激活小说拆分注入文本(
                        deps.apiConfig,
                        'world_evolution',
                        options?.开局配置,
                        simulatedOpeningState.剧情,
                        simulatedOpeningState.角色?.姓名 || deps.角色?.姓名 || ''
                    );
                    const worldExtraPrompt = [
                        开局世界演变初始化附加提示词,
                        worldInitContext,
                        worldbookExtra,
                        按功能开关过滤提示词内容(worldNovelDecompositionPrompt, openingGameConfig),
                        按功能开关过滤提示词内容(openingRuntimeFandomBundle.同人设定摘要, openingGameConfig),
                        启用修炼体系 ? openingRuntimeFandomBundle.境界母板补丁 : '',
                        openingTraditionalChinesePrompt
                    ]
                        .filter(Boolean)
                        .join('\n\n');
                    const worldContext = 构建世界演变上下文文本({
                        worldPrompt: openingWorldPrompt,
                        worldEvolutionPrompt: openingWorldEvolutionPrompt,
                        envData: simulatedOpeningState.环境,
                        worldData: simulatedOpeningState.世界,
                        storyData: simulatedOpeningState.剧情,
                        shortMemoryTexts: [],
                        scriptText: openingBodyText || '暂无',
                        currentTurnBody: openingBodyText,
                        currentTurnPlanText: openingPlanText,
                        currentTurnCommandsText: 构建带索引命令文本(responseForExecution.tavern_commands || [])
                            .map((line) => line.replace(/^\[#(\d+)\]\s*/, '#$1 '))
                            .join('\n'),
                        currentGameTime: 环境时间转标准串(simulatedOpeningState.环境) || '',
                        dynamicHints: Array.isArray(responseForExecution.dynamic_world) ? responseForExecution.dynamic_world : [],
                        dueHints: []
                    });
                    const 发起开局世界演变请求 = (streamOptions?: { stream?: boolean; onDelta?: (delta: string, accumulated: string) => void; onStreamEnd?: (info: any) => void }) => (
                        textAIService.generateWorldEvolutionUpdate(
                            worldContext,
                            openingWorldApi,
                            controller.signal,
                            worldExtraPrompt,
                            openingGameConfig.启用COT伪装注入 !== false ? 世界演变COT伪装历史消息提示词 : '',
                            构建世界演变COT提示词({ fandom: openingRuntimeFandomBundle.enabled }),
                            openingRuntimeFandomBundle.enabled,
                            openingGameConfig.独立APIGPT模式?.世界演变 === true,
                            streamOptions,
                            // 省次数模式：本阶段结果已随开局主剧情带回。
                            开局省次数分节.world
                        )
                    );
                    // 与游戏内世界演变同源的风险：命令块截断后仍能解析出部分合法命令，
                    // 「世界只初始化了一半」会被静默接受。这里校验结束标记并降级非流式重试。
                    const 完整性结果 = await 执行带完整性校验的请求({
                        功能名: '开局世界演变',
                        强制非流式: 开局世界演变非流式输出,
                        // 截断的命令块仍能解析出部分合法命令，合并就是「世界只初始化了一半」。
                        重试失败处置: '抛出错误',
                        发起流式请求: (streamOptions) => 发起开局世界演变请求({
                            stream: true,
                            onDelta: (_delta: string, accumulated: string) => {
                                if (!开局请求有效()) return;
                                设置开局世界演变进度({
                                    phase: 'start',
                                    text: '正在流式初始化动态世界...',
                                    rawText: accumulated
                                });
                            },
                            onStreamEnd: streamOptions.onStreamEnd
                        }),
                        发起非流式请求: () => 发起开局世界演变请求(),
                        onFallback: (info) => {
                            if (info.重试失败) {
                                console.warn('[开局世界演变] 降级非流式重试仍失败，丢弃本次不完整结果', info);
                                return;
                            }
                            console.warn('[开局世界演变] 流式输出疑似被上游中断，降级为非流式重新生成', info);
                        }
                    });
                    return 完整性结果.结果;
                },
                onError: (errorText) => {
                    设置开局世界演变进度({
                        phase: 'error',
                        text: `${errorText || '动态世界初始化失败'}\n等待选择：重试当前阶段，或跳过继续。`
                    });
                },
                onSkip: (errorText) => {
                    设置开局世界演变进度({
                        phase: 'skipped',
                        text: `动态世界初始化失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                    });
                },
                getErrorText: (error: any) => error?.message || '动态世界初始化失败'
            });
            const worldStage = 开局后处理可并行 ? null : await 运行开局动态世界阶段();
            if (开局后处理可并行) {
                pendingOpeningWorldStage = 运行开局动态世界阶段();
                void pendingOpeningWorldStage.catch(() => undefined);
            }
            const worldResult = worldStage?.result;
            if (worldStage?.completed && worldResult) {
                const worldInitCommands = 规范化世界演变命令列表(worldResult.commands as any);
                openingWorldInitUpdates = 整理客户可见世界大事(
                    Array.isArray(worldResult.updates)
                        ? worldResult.updates.map((item) => (item || '').trim()).filter(Boolean)
                        : [],
                    worldInitCommands
                );
                设置开局世界演变进度({
                    phase: worldInitCommands.length > 0 || openingWorldInitUpdates.length > 0
                        ? 'done'
                        : 'skipped',
                    text: (
                        worldInitCommands.length > 0 || openingWorldInitUpdates.length > 0
                            ? '动态世界初始化完成。'
                            : '动态世界初始化未产生更新。'
                    ),
                    // 玩家反馈：动态世界只有 9 秒且没有「查看原始回复」，分不清是真跑了还是被跳过。
                    // AI 返回的 rawText 可能为空，此时用实际产出（世界大事 + 命令）兜底，保证能看到证据。
                    rawText: worldResult.rawText || [
                        ...openingWorldInitUpdates.map((item) => `· ${item}`),
                        ...worldInitCommands.map((cmd) => JSON.stringify(cmd))
                    ].join('\n'),
                    commandTexts: 构建带索引命令文本(worldInitCommands)
                });
                if (worldInitCommands.length > 0) {
                    responseForExecution = {
                        ...responseForExecution,
                        tavern_commands: [
                            ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                            ...worldInitCommands
                        ]
                    };
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                }
            }
        } else {
            设置开局世界演变进度({
                phase: 'skipped',
                text: '动态世界接口未配置，已跳过。'
            });
        }

        const 运行开局地图阶段 = () => {
            const mapBaseState = simulatedOpeningState;
            const mapBaseResponse = responseForExecution;
            const mapBaseAiData = aiData;
            return 执行可重试开局阶段({
                stageId: 'map', stageLabel: '开局地图更新',
                beforeAttempt: (attempt) => {
                    设置开局地图更新进度({
                        phase: 'start',
                        text: attempt > 1
                            ? `正在重新执行开局地图更新...（第 ${attempt} 次手动重试）`
                            : (开局后处理可并行 ? '正在根据开局正文与初始化变量更新地图...（与动态世界/规划分析并行）' : '正在根据开局正文与初始化变量更新地图...')
                    });
                },
                onAutoRetry: (attempt, maxAttempts, reason) => {
                    设置开局地图更新进度({
                        phase: 'start',
                        text: `开局地图更新请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                    });
                },
                run: async () => {
                    const mapContextResponse: GameResponse = {
                        ...mapBaseAiData,
                        tavern_commands: Array.isArray(mapBaseResponse.tavern_commands)
                            ? [...mapBaseResponse.tavern_commands]
                            : []
                    };
                    const result = await 生成地图更新({
                        mode: 'auto_incremental',
                        apiSettings: deps.apiConfig,
                        环境: mapBaseState.环境,
                        世界: mapBaseState.世界,
                        社交: mapBaseState.社交,
                        角色: mapBaseState.角色,
                        gameConfig: openingGameConfig,
                        worldbooks: deps.worldbooks,
                        currentResponse: mapContextResponse,
                        stateBase: mapBaseState,
                        signal: controller.signal,
                        // 省次数模式：本阶段结果已随开局主剧情带回。
                        prefetchedRawText: 消费开局阶段预取('map'),
                        onDelta: 开局地图更新非流式输出
                            ? undefined
                            : (_delta: string, accumulated: string) => {
                                if (!开局请求有效()) return;
                                设置开局地图更新进度({
                                    phase: 'start',
                                    text: '正在流式更新开局地图...',
                                    rawText: accumulated
                                });
                            }
                    });
                    if (result.phase === 'error') {
                        throw new Error(result.statusText || '开局地图更新失败');
                    }
                    return result;
                },
                onError: (errorText) => {
                    设置开局地图更新进度({
                        phase: 'error',
                        text: `${errorText || '开局地图更新失败'}\n等待选择：重试当前阶段，或跳过继续。`
                    });
                },
                onSkip: (errorText) => {
                    设置开局地图更新进度({
                        phase: 'skipped',
                        text: `开局地图更新失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                    });
                },
                getErrorText: (error: any) => error?.message || '开局地图更新失败'
            });
        };
        if (!mapGenerationEnabled) {
            openingMapProgressSettled = true;
            设置开局地图更新进度({
                phase: 'skipped',
                text: '地图生成功能未开启，已跳过开局地图更新。'
            });
        } else if (!接口配置是否可用(openingMapApi)) {
            openingMapProgressSettled = true;
            设置开局地图更新进度({
                phase: 'skipped',
                text: '地图更新独立链路未启用，已跳过。'
            });
        } else if (开局后处理可并行) {
            pendingOpeningMapStage = 运行开局地图阶段();
            void pendingOpeningMapStage.catch(() => undefined);
        }

        if (!planningFeatureEnabled) {
            设置开局规划进度({
                phase: 'skipped',
                text: '规划分析功能未开启，已跳过。'
            });
        } else if (接口配置是否可用(openingPlanningApi)) {
            const planningStage = await 执行可重试开局阶段({
                stageId: 'planning', stageLabel: '开局规划分析',
                forceAutoRetry: true,
                beforeAttempt: (attempt) => {
                    设置开局规划进度({
                        phase: 'start',
                        text: attempt > 1
                            ? `正在重新初始化剧情与规划...（第 ${attempt} 次手动重试）`
                            : (开局后处理可并行 ? '正在初始化剧情与规划...（与动态世界/地图更新并行）' : '正在初始化剧情与规划...')
                    });
                },
                onAutoRetry: (attempt, maxAttempts, reason) => {
                    设置开局规划进度({
                        phase: 'start',
                        text: `开局规划请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                    });
                },
                run: async () => {
                    const heroineEnabled = options?.开局配置?.启用女主剧情规划 !== undefined
                        ? options.开局配置.启用女主剧情规划 === true
                        : openingGameConfig.启用女主剧情规划 === true;
                    const fandomEnabled = openingRuntimeFandomBundle.enabled;
                    const activeStoryPlan = fandomEnabled
                        ? deps.规范化同人剧情规划状态(simulatedOpeningState.同人剧情规划)
                        : deps.规范化剧情规划状态(simulatedOpeningState.剧情规划);
                    const activeHeroinePlan = heroineEnabled
                        ? (
                            fandomEnabled
                                ? deps.规范化同人女主剧情规划状态(simulatedOpeningState.同人女主剧情规划)
                                : deps.规范化女主剧情规划状态(simulatedOpeningState.女主剧情规划)
                        )
                        : undefined;
                    const activeStoryPlanTargets = fandomEnabled
                        ? ['同人剧情规划', 'gameState.同人剧情规划']
                        : ['剧情规划', 'gameState.剧情规划'];
                    const activeHeroinePlanTargets = fandomEnabled
                        ? ['同人女主剧情规划', 'gameState.同人女主剧情规划']
                        : ['女主剧情规划', 'gameState.女主剧情规划'];
                    const planningRecentBodiesText = 构建开局规划初始化正文上下文({
                        openingBodyText,
                        openingPlanText,
                        currentGameTime: 环境时间转标准串(simulatedOpeningState.环境) || '未知时间'
                    });
                    const planningAuditFocusText = 构建开局规划初始化审计重点({
                        fandomEnabled: openingRuntimeFandomBundle.enabled,
                        heroineEnabled
                    });
                    const planningWorldbookExtra = 按功能开关过滤提示词内容(构建世界书注入文本({
                        books: deps.worldbooks,
                        scopes: heroineEnabled ? ['story_plan', 'heroine_plan'] : ['story_plan'],
                        environment: simulatedOpeningState.环境,
                        social: simulatedOpeningState.社交,
                        world: simulatedOpeningState.世界,
                        history: [],
                        extraTexts: [openingBodyText, openingPlanText],
                        gameConfig: openingGameConfig
                    }).combinedText, openingGameConfig);
                    const planningNovelDecompositionPrompt = await 获取激活小说拆分注入文本(
                        deps.apiConfig,
                        'planning',
                        options?.开局配置,
                        simulatedOpeningState.剧情,
                        simulatedOpeningState.角色?.姓名 || deps.角色?.姓名 || ''
                    );
                    const genderRatioConstraintText = 构建规划性别比例约束摘要(
                        options?.开局配置?.modeRuntimeProfile?.npc?.genderRatio,
                        simulatedOpeningState.世界?.性别比例,
                        解析当前有效性别比例(simulatedOpeningState.环境, simulatedOpeningState.世界?.地图层级, simulatedOpeningState.世界?.性别比例, options?.开局配置?.modeRuntimeProfile?.npc?.genderRatio)
                    );
                    const planningExtraPrompt = [
                        开局规划初始化附加提示词,
                        planningWorldbookExtra,
                        按功能开关过滤提示词内容(planningNovelDecompositionPrompt, openingGameConfig),
                        按功能开关过滤提示词内容(openingRuntimeFandomBundle.同人设定摘要, openingGameConfig),
                        启用修炼体系 ? openingRuntimeFandomBundle.境界母板补丁 : '',
                        openingTraditionalChinesePrompt
                    ]
                        .filter(Boolean)
                        .join('\n\n');
                    const planningTimeouts = 获取游玩请求超时毫秒(openingGameConfig.游玩请求超时设置);
const 开局规划请求参数 = {
                        playerName: (simulatedOpeningState.角色?.姓名 || deps.角色?.姓名 || '').trim() || '未命名',
                        // [桥接体载体积] 与回合内规划分析一致：紧凑序列化，避免美化打印把
                        // 请求体撑过 Android WebView 原生桥上限（space=2 → space=0）。
                        currentStoryJson: JSON.stringify(裁剪修炼体系上下文数据({
                            剧情: simulatedOpeningState.剧情 || {},
                            [fandomEnabled ? '同人剧情规划' : '剧情规划']: activeStoryPlan || {}
                        }, openingGameConfig)),
                        currentHeroinePlanJson: JSON.stringify(裁剪修炼体系上下文数据(
                            heroineEnabled
                                ? { [fandomEnabled ? '同人女主剧情规划' : '女主剧情规划']: activeHeroinePlan || {} }
                                : {},
                            openingGameConfig
                        )),
                        worldJson: JSON.stringify(裁剪修炼体系上下文数据(simulatedOpeningState.世界 || {}, openingGameConfig)),
                        socialJson: JSON.stringify(裁剪修炼体系上下文数据(simulatedOpeningState.社交 || [], openingGameConfig)),
                        envJson: JSON.stringify(裁剪修炼体系上下文数据(simulatedOpeningState.环境 || {}, openingGameConfig)),
                        recentBodiesText: planningRecentBodiesText,
                        currentPlanText: openingPlanText,
                        auditFocusText: planningAuditFocusText,
                        genderRatioConstraintText,
                        heroineEnabled,
                        ntlEnabled: openingGameConfig.剧情风格 === 'NTL后宫',
                        fandomEnabled,
                        extraPrompt: planningExtraPrompt,
                        gptMode: openingGameConfig.独立APIGPT模式?.规划分析 === true
                    };
                    // 与游戏内规划分析同源的风险：补丁被截断后仍能解析出部分合法补丁，
                    // 「开局规划只写了一半」会被静默接受。这里校验结束标记并降级非流式重试。
                    const planningResult = (await 执行开局规划带超时(controller.signal, async (signal, 重置为完整预算) => {
                        const 完整性结果 = await 执行带完整性校验的请求({
                            功能名: '开局规划分析',
                            强制非流式: 开局规划分析非流式输出,
                            // 截断的规划补丁仍能解析出部分合法补丁，合并进去就是「开局规划只写了一半」。
                            重试失败处置: '抛出错误',
                            重试前重置超时: 重置为完整预算,
                            发起流式请求: (streamOptions) => textAIService.generatePlanningAnalysis(
                                开局规划请求参数,
                                openingPlanningApi,
                                signal,
                                {
                                    stream: true,
                                    onDelta: (_delta: string, accumulated: string) => {
                                        if (!开局请求有效()) return;
                                        设置开局规划进度({
                                            phase: 'start',
                                            text: '正在流式初始化剧情规划...',
                                            rawText: accumulated
                                        });
                                    },
                                    onStreamEnd: streamOptions.onStreamEnd
                                },
                                // 省次数模式：本阶段结果已随开局主剧情带回。
                                开局省次数分节.planning
                            ),
                            发起非流式请求: () => textAIService.generatePlanningAnalysis(
                                开局规划请求参数,
                                openingPlanningApi,
                                signal,
                                undefined,
                                开局省次数分节.planning
                            ),
                            onFallback: (info) => {
                                if (info.重试失败) {
                                    console.warn('[开局规划分析] 降级非流式重试仍失败，保留流式已收到的结果', info);
                                    return;
                                }
                                console.warn('[开局规划分析] 流式输出疑似被上游中断，降级为非流式重新生成', info);
                            }
                        });
                        return 完整性结果.结果;
                    }, planningTimeouts.firstResponseMs));
                    const planningCommands = [
                        ...过滤规划补丁命令(planningResult.commands, ['剧情', 'gameState.剧情']),
                        ...过滤规划补丁命令(planningResult.commands, activeStoryPlanTargets),
                        ...(heroineEnabled
                            ? 过滤规划补丁命令(planningResult.commands, activeHeroinePlanTargets)
                            : [])
                    ];
                    return {
                        planningResult,
                        planningCommands
                    };
                },
                onError: (errorText) => {
                    设置开局规划进度({
                        phase: 'error',
                        text: `${errorText || '剧情规划初始化失败'}\n等待选择：重试当前阶段，或跳过继续。`
                    });
                },
                onSkip: (errorText) => {
                    设置开局规划进度({
                        phase: 'skipped',
                        text: `剧情规划初始化失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                    });
                },
                getErrorText: (error: any) => error?.message || '剧情规划初始化失败'
            });
            const planningStageResult = planningStage.result;
            if (planningStage?.completed && planningStageResult) {
                const { planningResult, planningCommands } = planningStageResult;
                设置开局规划进度({
                    phase: planningResult.shouldUpdate && planningCommands.length > 0 ? 'done' : 'skipped',
                    text: planningResult.shouldUpdate && planningCommands.length > 0
                        ? '剧情规划初始化完成。'
                        : '剧情规划初始化未产生更新。',
                    // 玩家反馈：规划分析只有 9 秒且没有「查看原始回复」，分不清是否被跳过。
                    // AI 原文为空时用实际命令兜底，保证队列里能看到本阶段到底产出了什么。
                    rawText: (typeof planningResult?.rawText === 'string' && planningResult.rawText.trim())
                        ? planningResult.rawText
                        : 构建带索引命令文本(planningCommands).join('\n'),
                    commandTexts: 构建带索引命令文本(planningCommands)
                });
                if (planningResult.shouldUpdate && planningCommands.length > 0) {
                    responseForExecution = {
                        ...responseForExecution,
                        tavern_commands: [
                            ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                            ...planningCommands
                        ]
                    };
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                }
            }
        } else {
            设置开局规划进度({
                phase: 'skipped',
                text: '规划分析独立链路未启用，已跳过。'
            });
        }

        if (pendingOpeningWorldStage) {
            const worldStage = await pendingOpeningWorldStage;
            const worldResult = worldStage?.result;
            if (worldStage?.completed && worldResult) {
                const worldInitCommands = 规范化世界演变命令列表(worldResult.commands as any);
                openingWorldInitUpdates = 整理客户可见世界大事(
                    Array.isArray(worldResult.updates)
                        ? worldResult.updates.map((item) => (item || '').trim()).filter(Boolean)
                        : [],
                    worldInitCommands
                );
                设置开局世界演变进度({
                    phase: worldInitCommands.length > 0 || openingWorldInitUpdates.length > 0
                        ? 'done'
                        : 'skipped',
                    text: (
                        worldInitCommands.length > 0 || openingWorldInitUpdates.length > 0
                            ? '动态世界初始化完成。'
                            : '动态世界初始化未产生更新。'
                    ),
                    // 玩家反馈：动态世界只有 9 秒且没有「查看原始回复」，分不清是真跑了还是被跳过。
                    // AI 返回的 rawText 可能为空，此时用实际产出（世界大事 + 命令）兜底，保证能看到证据。
                    rawText: worldResult.rawText || [
                        ...openingWorldInitUpdates.map((item) => `· ${item}`),
                        ...worldInitCommands.map((cmd) => JSON.stringify(cmd))
                    ].join('\n'),
                    commandTexts: 构建带索引命令文本(worldInitCommands)
                });
                if (worldInitCommands.length > 0) {
                    responseForExecution = {
                        ...responseForExecution,
                        tavern_commands: [
                            ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                            ...worldInitCommands
                        ]
                    };
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                }
            }
        }

        if (!openingMapProgressSettled) {
            const mapStage = pendingOpeningMapStage
                ? await pendingOpeningMapStage
                : await 运行开局地图阶段();
            const mapResult = mapStage.result;
            if (mapStage?.completed && mapResult) {
                const mapCommands = Array.isArray(mapResult.commands) ? mapResult.commands : [];
                const mapStartIndex = (Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands.length : 0) + 1;
                设置开局地图更新进度({
                    phase: mapResult.phase,
                    text: mapResult.statusText || (mapCommands.length > 0 ? '开局地图更新完成。' : '开局地图无需更新。'),
                    rawText: mapResult.rawText,
                    commandTexts: 构建带索引命令文本(mapCommands, mapStartIndex)
                });
                if (mapCommands.length > 0) {
                    responseForExecution = {
                        ...responseForExecution,
                        tavern_commands: [
                            ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                            ...mapCommands
                        ]
                    };
                    simulatedOpeningState = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState, { applyState: false }));
                }
            }
        }

        const displayAiData: GameResponse = {
            ...aiData,
            logs: Array.isArray(responseForExecution.logs) ? [...responseForExecution.logs] : aiData.logs,
            tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
        };
        检查开局请求();
        const openingStateAfterCommands = 保护开局门派(deps.processResponseCommands(responseForExecution, commandBaseState));
        // 地图更新被禁用/跳过时的最终代码兜底：补全缺失祖先链，避免用错误的父级或只建无房场所。
        let openingMapFallbackMutated = false;
        try {
            const envNow = openingStateAfterCommands.环境;
            const existingLayers = Array.isArray((openingStateAfterCommands.世界 as any)?.地图层级)
                ? [...(openingStateAfterCommands.世界 as any).地图层级]
                : [];
            const initialLayerCount = existingLayers.length;
            const layerNames = new Set(existingLayers.map((l: any) => l?.名称).filter(Boolean));
            const rootNode = existingLayers.find((l: any) => l?.层级 === '寰宇');
            const rootParentRef = rootNode?.ID || rootNode?.名称 || '诸天万界';
            const bigPlace = envNow?.大地点 || '未知大陆';
            let seq = existingLayers.length;
            const usedIds = new Set(existingLayers.map((l: any) => l?.ID).filter(Boolean));
            const nextId = () => {
                let id = '';
                do {
                    seq += 1;
                    id = `DT-${String(seq).padStart(3, '0')}`;
                } while (usedIds.has(id));
                usedIds.add(id);
                return id;
            };
            const addLayer = (name: string, level: string, parentId: string) => {
                const cleanName = (name || '').trim();
                if (!cleanName || layerNames.has(cleanName)) return;
                existingLayers.push({ ID: nextId(), 名称: cleanName, 层级: level, 父级ID: parentId, 描述: '' });
                layerNames.add(cleanName);
            };
            if (!rootNode) addLayer('诸天万界', '寰宇', '');
            addLayer(bigPlace, '大地点', rootParentRef);
            addLayer(envNow?.中地点 || '', '中地点', bigPlace);
            addLayer(envNow?.小地点 || '', '小地点', envNow?.中地点 || bigPlace);
            const specificParts = (envNow?.具体地点 || '').split(/[>＞／/\\·•\-—|｜]+/u).map((s) => s.trim()).filter(Boolean);
            const venueName = specificParts[0] || '';
            const roomNameFromEnv = specificParts.length > 1 ? specificParts[specificParts.length - 1] : '';
            if (venueName) {
                addLayer(venueName, '区地点', envNow?.小地点 || envNow?.中地点 || bigPlace);
                if (roomNameFromEnv && roomNameFromEnv !== venueName) {
                    addLayer(roomNameFromEnv, '子地点', venueName);
                }
            }
            if (existingLayers.length > initialLayerCount) {
                openingStateAfterCommands.世界 = { ...openingStateAfterCommands.世界, 地图层级: existingLayers } as any;
                openingMapFallbackMutated = true;
            }
        } catch (_) { /* 静默 */ }
        openingStateAfterCommands.世界 = 补录环境所在房间(openingStateAfterCommands.世界, openingStateAfterCommands.环境);
        const repairedV1Opening = 自动补齐无房场所状态({
            world: openingStateAfterCommands.世界,
            env: openingStateAfterCommands.环境,
            social: openingStateAfterCommands.社交,
            bodyText: openingBodyText
        });
        if (repairedV1Opening.repaired) {
            openingStateAfterCommands.世界 = repairedV1Opening.world;
            openingStateAfterCommands.环境 = repairedV1Opening.env;
            openingMapFallbackMutated = true;
        }
        openingStateAfterCommands.环境 = 细化环境所在房间(
            openingStateAfterCommands.世界,
            openingStateAfterCommands.环境,
            openingStateAfterCommands.社交
        );
        openingStateAfterCommands.社交 = 修复开局伙伴社交列表(
            openingStateAfterCommands.社交,
            options?.开局配置,
            openingStateAfterCommands.角色 || commandBaseState.角色
        );
        // 修复开局伙伴社交列表可能补入 AI 尚未生成的种子伙伴（位置为空），
        // 这里再同步一次：把没有显式位置的在场 NPC 的 当前位置/位置路径 用当前环境地点填充，
        // 确保开局伙伴能正确显示在地图上（地图显示由社交 NPC 位置字段驱动）。
        openingStateAfterCommands.社交 = 补录公开局外人物({ social: openingStateAfterCommands.社交,
            playerName: openingStateAfterCommands.角色?.姓名, logs: displayAiData.logs || [], tasks: openingStateAfterCommands.任务列表 });
        openingStateAfterCommands.社交 = 同步在场NPC当前位置(openingStateAfterCommands.社交, openingStateAfterCommands.环境);
        // [玩家反馈三] AI 在开局场景里偶发返回空姓名或回退成「未命名」「未知角色」，
        // 一旦写入会覆盖玩家开局时设定的主角姓名，导致存档与界面都呈现「未命名」；
        // 用开局基态的角色姓名兜底回填（仅当 AI 姓名确实是占位符时才修补，绝不覆盖具体名字）。
        // 修补完成后无条件写回前端角色状态——即使存在 tavern_commands（下方整体写回块会
        // 被跳过），也不能漏掉角色写回，否则界面残留命令处理阶段写入的占位姓名。
        修补并回写开局主角角色(
            openingStateAfterCommands,
            commandBaseState.角色 || (deps as any).角色,
            deps,
            {
                启用饱腹口渴系统: openingGameConfig.启用饱腹口渴系统,
                题材模式: options?.开局配置?.题材模式
            }
        );
        const openingNewNpcList = deps.提取新增NPC列表(commandBaseState.社交, openingStateAfterCommands.社交);
        const hasOpeningCommands = Array.isArray(responseForExecution?.tavern_commands) && responseForExecution.tavern_commands.length > 0;
        if (!hasOpeningCommands || openingMapFallbackMutated) {
            deps.设置环境(deps.规范化环境信息(openingStateAfterCommands.环境));
            deps.设置世界(deps.规范化世界状态(openingStateAfterCommands.世界));
        }
        if (!hasOpeningCommands) {
            deps.设置战斗(deps.规范化战斗状态(openingStateAfterCommands.战斗));
            deps.设置剧情(deps.规范化剧情状态(openingStateAfterCommands.剧情, openingStateAfterCommands.环境));
            deps.设置剧情规划(deps.规范化剧情规划状态(openingStateAfterCommands.剧情规划));
            deps.设置女主剧情规划(deps.规范化女主剧情规划状态(openingStateAfterCommands.女主剧情规划));
            deps.设置同人剧情规划(deps.规范化同人剧情规划状态(openingStateAfterCommands.同人剧情规划));
            deps.设置同人女主剧情规划(deps.规范化同人女主剧情规划状态(openingStateAfterCommands.同人女主剧情规划));
        }
        deps.设置社交(deps.规范化社交列表(openingStateAfterCommands.社交));
        const opening命令后门派 = deps.规范化门派状态(openingStateAfterCommands.玩家门派);
        const opening命令后任务 = Array.isArray(openingStateAfterCommands.任务列表)
            ? openingStateAfterCommands.任务列表
            : [];
        const opening命令后约定 = Array.isArray(openingStateAfterCommands.约定列表)
            ? openingStateAfterCommands.约定列表
            : [];
        deps.设置玩家门派(opening命令后门派);
        deps.设置任务列表(opening命令后任务);
        deps.设置约定列表(opening命令后约定);
        deps.setWorldEvents(openingWorldInitUpdates.slice(0, 30));

        const openingCanonicalTime = 环境时间转标准串(openingStateAfterCommands?.环境);
        const openingTime = openingCanonicalTime
            || 环境时间转标准串(contextData?.环境)
            || '未知时间';
        const openingStoryAfterCalibration = await 同步剧情小说分解时间校准({
            nextStory: deps.规范化剧情状态(openingStateAfterCommands.剧情, openingStateAfterCommands.环境),
            currentGameTime: openingTime,
            openingConfig: options?.开局配置,
            allowBootstrapCurrentGroup: true
        });
        检查开局请求();
        if (openingCanonicalTime) {
            deps.设置游戏初始时间(openingCanonicalTime);
        }
        deps.设置剧情(openingStoryAfterCalibration);
        const openingFreshMemory: 记忆系统结构 = {
            回忆档案: [],
            即时记忆: [],
            短期记忆: [],
            中期记忆: [],
            长期记忆: []
        };

        const openingImmediateEntry = 构建即时记忆条目(openingTime, '', displayAiData, { 省略玩家输入: true });
        const openingShortEntry = 构建短期记忆条目(openingTime, displayAiData);
        const openingMemoryConfig = 规范化记忆配置(deps.memoryConfig);
        const openingAiTimestamp = Date.now();
        const openingMemoryAfterWrite = 写入四段记忆(
            规范化记忆系统(openingFreshMemory),
            openingImmediateEntry,
            openingShortEntry,
            {
                immediateLimit: openingMemoryConfig.即时消息上传条数N,
                shortLimit: openingMemoryConfig.短期记忆阈值,
                midLimit: openingMemoryConfig.中期记忆阈值,
                recordTime: openingTime,
                timestamp: openingTime
            }
        );
        deps.应用并同步记忆系统(openingMemoryAfterWrite);

        const newAiMsg: 聊天记录结构 = {
            role: 'assistant',
            content: 'Opening Story',
            structuredResponse: displayAiData,
            rawJson: deps.获取原始AI消息(aiResult.rawText),
            timestamp: openingAiTimestamp,
            gameTime: openingTime,
            inputTokens: openingInputTokens,
            responseDurationSec: deps.计算回复耗时秒(openingRequestStartedAt, openingAiTimestamp),
            outputTokens: deps.估算AI输出Token(deps.获取原始AI消息(aiResult.rawText), apiForOpening?.model)
        };
        const committedHistory = [newAiMsg];
        deps.设置历史记录(committedHistory);
        deps.记录变量生成上下文({
            playerInput: '',
            response: displayAiData
        });

        const openingNpcImageTargets = Array.isArray(openingStateAfterCommands.社交)
            ? openingStateAfterCommands.社交
            : openingNewNpcList;
        if (openingNpcImageTargets.length > 0) {
            尽早触发开局NPC生图({ 社交: openingNpcImageTargets });
        }

        if (openingBodyText.trim()) {
            deps.触发场景自动生图({
                response: displayAiData,
                bodyText: openingBodyText,
                env: openingStateAfterCommands.环境,
                turnNumber: 0,
                playerInput: '',
                source: 'auto',
                autoApply: true
            });
        }

        const opening玩家门派 = deps.规范化门派状态(openingStateAfterCommands.玩家门派);
        const opening任务列表 = Array.isArray(openingStateAfterCommands.任务列表)
            ? openingStateAfterCommands.任务列表
            : [];
        const opening约定列表 = Array.isArray(openingStateAfterCommands.约定列表)
            ? openingStateAfterCommands.约定列表
            : [];
        void deps.performAutoSave({
            history: committedHistory,
            role: openingStateAfterCommands.角色,
            env: openingStateAfterCommands.环境,
            social: openingStateAfterCommands.社交,
            world: openingStateAfterCommands.世界,
            battle: openingStateAfterCommands.战斗,
            sect: opening玩家门派,
            tasks: opening任务列表,
            agreements: opening约定列表,
            story: openingStoryAfterCalibration,
            storyPlan: openingStateAfterCommands.剧情规划,
            heroinePlan: openingStateAfterCommands.女主剧情规划,
            fandomStoryPlan: openingStateAfterCommands.同人剧情规划,
            fandomHeroinePlan: openingStateAfterCommands.同人女主剧情规划,
            memory: openingMemoryAfterWrite,
            openingConfig: options?.开局配置
        });
        void 安全触发开局主角自动生图(deps.触发主角自动生图, openingStateAfterCommands.角色, '主角开局最终生图补发');
    } catch (e: any) {
        if (openingStreamHeartbeat) clearInterval(openingStreamHeartbeat);
        if (deps.abortControllerRef.current !== controller) return;
        deps.设置开局主剧情进度({
            phase: 'error',
            text: e?.message || '主剧情生成失败。',
            rawText: typeof e?.rawText === 'string' ? e.rawText : ''
        });
        // 网络错误、取消和解析错误都先撤掉本次未完成的流式预览，保留已经生成的有效正文。
        deps.设置历史记录(prev => 清理开局临时历史(prev.filter(item =>
            !(item.timestamp === streamMarker && item.role === 'assistant' && !item.structuredResponse))));
        if (e?.name === 'AbortError') throw e;
        if (e instanceof textAIService.StoryResponseParseError || e?.name === 'StoryResponseParseError') {
            const parseErrorRaw = deps.提取解析失败原始信息(e);
            const parseErrorRawText = typeof e?.rawText === 'string' ? e.rawText : '';
            const parseErrorWithHint = 构建标签缺失补充提示({
                parseErrorDetail: parseErrorRaw,
                apiConfig: apiForOpening
            });
            const parseErrorTime = 环境时间转标准串(openingEnv)
                || 环境时间转标准串(contextData?.环境)
                || '未知时间';
            recordAiParseFailureDiagnostic({
                stage: 'opening_story',
                error: e,
                rawText: parseErrorRawText,
                apiConfig: apiForOpening,
                streaming: useStreaming,
                validateTagCompleteness: 规范化游戏设置(deps.gameConfig).启用标签检测完整性 === true,
                enableTagRepair: 规范化游戏设置(deps.gameConfig).启用标签修复 !== false,
                requireActionOptionsTag: 规范化游戏设置(deps.gameConfig).启用行动选项 !== false,
                inputTokens: openingInputTokens,
                outputTokens: deps.估算AI输出Token(parseErrorRawText, apiForOpening?.model),
                gameTime: parseErrorTime
            });
            if (deps.游戏设置启用自动重试(规范化游戏设置(deps.gameConfig))) {
                const failureText = `[开局生成失败] ${parseErrorWithHint}\n自动重试次数已耗尽，可使用快速重开再次尝试。`;
                if (useStreaming) {
                    deps.设置历史记录(prev => 写入开局失败提示(prev, parseErrorWithHint, failureText));
                } else {
                    deps.设置历史记录(prev => ([
                        ...prev,
                        {
                            role: 'system',
                            content: failureText,
                            timestamp: Date.now()
                        }
                    ]));
                }
                return;
            }
            const parseFailureResponse: GameResponse = {
                logs: [
                    { sender: '旁白', text: `【开局解析失败】${parseErrorWithHint}` },
                    { sender: '旁白', text: '可点击本回合右上角“查看/编辑原文”，修复后保存重解析。' }
                ]
            };
            const parseFailureAiMsg: 聊天记录结构 = {
                role: 'assistant',
                content: 'Opening Parse Failed',
                structuredResponse: parseFailureResponse,
                rawJson: parseErrorRawText || parseErrorRaw,
                timestamp: Date.now(),
                gameTime: parseErrorTime,
                inputTokens: openingInputTokens,
                responseDurationSec: deps.计算回复耗时秒(openingRequestStartedAt),
                outputTokens: deps.估算AI输出Token(parseErrorRawText, apiForOpening?.model)
            };
            const parseFailureSystemMsg: 聊天记录结构 = {
                role: 'system',
                content: `[开局生成失败] ${parseErrorWithHint}\n可编辑原文重解析，或使用快速重开重试。`,
                timestamp: Date.now() + 1
            };
            deps.设置历史记录(prev => [...prev, parseFailureAiMsg, parseFailureSystemMsg]);
            return;
        }
        console.error('Story Gen Failed', e);
        throw e;
    } finally {
        if (openingStreamHeartbeat) clearInterval(openingStreamHeartbeat);
        if (deps.abortControllerRef.current === controller) deps.abortControllerRef.current = null;
        // 异常退出也取消并行分支中尚未作答的决策，避免遗留弹窗及等待闭包。
        controller.abort();
    }
};
