import { normalizeNpcNameKey } from '../utils/npcName';

import {
    角色数据结构,
    环境信息结构,
    聊天记录结构,
    接口设置结构,
    提示词结构,
    视觉设置结构,
    节日结构,
    GameResponse,
    游戏设置结构,
    记忆配置结构,
    记忆系统结构,
    WorldGenConfig,
    世界数据结构,
    战斗状态结构,
    详细门派结构,
    剧情系统结构,
    剧情规划结构,
    女主剧情规划结构,
    同人剧情规划结构,
    同人女主剧情规划结构,
    OpeningConfig,
    NPC结构,
    场外对话消息结构,
    场外交易记录结构,
    场外战果暂存结构,
    场景图片档案,
    场景生图任务记录,
    NPC生图任务记录,
    生图任务来源类型,
    香闺秘档部位类型,
    图片管理设置结构,
    内置提示词条目结构,
    世界书结构,
    世界书预设组结构,
    世界书作用域,
    TavernCommand,
    叙事状态结构,
    DirectorWorldBible
} from '../types';
import { 规范化导演圣经 } from '../models/directorBible';
import { useEffect, useMemo, useRef, useState } from 'react';
import { 创建变量修改撤销历史, 清空变量修改撤销历史, 读取变量修改撤销次数, 撤销最近一次变量修改, 执行当前变量修改, 选取变量修改回合, type VariableEditOptions } from './useGame/variableEditWorkflow';
import { createVariableReviewActions, findVariableReviewBeforeTurn, type VariableReviewActions } from './useGame/variableReviewActions';
import type { VariableReviewInput } from './useGame/variableReviewWorkflow';
import { createVariableReviewConfigurationActions } from '../services/variableReviewSettingsService';
import * as dbService from '../services/dbService';
import * as textAIService from '../services/ai/text';
import { 终止全部ComfyUI生图任务 } from '../services/ai/image';
import { recordDiagnosticLog } from '../services/diagnosticLog';
import { useGameState } from './useGameState';
import { useOpeningStageFailureDecision } from './useOpeningStageFailureDecision';
import { getCompletedTurnTimestamp, isTurnProcessing, shouldPlayTurnNotification } from '../utils/turnNotificationState';
import { 规范化接口设置, 获取当前接口配置, 获取主剧情接口配置, 获取剧情回忆接口配置, 获取记忆总结接口配置, 获取文章优化接口配置, 获取变量计算接口配置, 获取世界演变接口配置, 获取文生图接口配置, 获取场景文生图接口配置, 获取NSFW文生图接口配置, 获取生图词组转化器接口配置, 获取生图画师串预设, 获取词组转化器预设提示词, 接口配置是否可用, 刷新已发现ComfyUI后端缓存, 变量校准功能已启用 as 变量生成功能已启用 } from '../utils/apiConfig';
import type { 当前可用接口结构 } from '../utils/apiConfig';
import { 构建主要角色资源补全配置签名 } from '../utils/npcResourceCompletionSignature';
import {
    规范化记忆系统,
    规范化记忆配置,
    构建即时记忆条目,
    构建短期记忆条目,
    写入四段记忆,
    构建待处理记忆压缩任务,
    构建手动记忆压缩任务,
    应用记忆压缩结果,
    记忆压缩任务结构
} from './useGame/memoryUtils';
import { 执行带完整性校验的请求 } from './useGame/streamIntegrity';
import { 执行主剧情发送工作流, 提取自动重试原因文本 } from './useGame/sendWorkflow';
import { 执行正文润色 as 执行正文润色工作流, type 正文润色选项 } from './useGame/bodyPolish';
import { 执行角色对话 as 执行角色对话工作流, 计算角色对话重Roll目标, 构建场外对话记录块, 规范化场外对话列表 } from './useGame/roleChatWorkflow';
import { 执行角色群聊 as 执行角色群聊工作流 } from './useGame/groupRoleChatWorkflow';
import { 写入群聊摘要 } from './useGame/groupChatTranscriptBudget';
import { 构建上下文快照数据 } from './useGame/contextSnapshot';
import { 执行响应命令处理, type 响应命令处理状态 } from './useGame/responseCommandProcessor';
import { 创建会话生命周期工作流 } from './useGame/sessionLifecycleWorkflow';
import {
    构建系统提示词 as 构建系统提示词工作流,
    type 运行时提示词状态
} from './useGame/systemPromptBuilder';
import {
    创建开场基础状态,
    创建开场命令基态,
    构建前端清空开场状态,
    创建开场空白剧情,
    创建开场空白环境,
    创建开场空白世界,
    创建开场空白战斗,
    创建空剧情规划,
    创建空门派状态,
    创建空记忆系统,
    规范化世界状态,
    规范化战斗状态,
    规范化门派状态,
    同步角色与门派状态,
    规范化剧情状态,
    规范化剧情规划状态 as 基础规范化剧情规划状态,
    规范化女主剧情规划状态 as 基础规范化女主剧情规划状态,
    规范化同人剧情规划状态 as 基础规范化同人剧情规划状态,
    规范化同人女主剧情规划状态 as 基础规范化同人女主剧情规划状态,
    战斗结束自动清空,
    按回合窗口裁剪历史
} from './useGame/storyState';
import type { 开场命令基态 } from './useGame/storyState';
import { 执行世界演变更新工作流 } from './useGame/worldEvolutionWorkflow';
// 地图自动更新在「生成失败后点重新生成」的路径会走到下面的 执行地图自动更新 回调，
// 这里必须显式导入；漏掉时运行时报 ReferenceError「生成地图更新 is not defined」。
import { 生成地图更新 } from './useGame/mapUpdateWorkflow';
import { 主角角色锚点标识, 创建图片预设工作流, 提取NPC生图基础数据附带私密描述 } from './useGame/imagePresetWorkflow';
import { 创建设置持久化工作流 } from './useGame/config/settingsPersistenceWorkflow';
import { 创建历史回合工作流 } from './useGame/historyTurnWorkflow';
import { 创建存读档工作流 } from './useGame/saveLoad/saveLoadWorkflow';
import { 创建规划更新工作流 } from './useGame/planningUpdateWorkflow';
import { 创建NPC图片状态工作流, 合并NPC图片档案, 生成NPC生图记录ID } from './useGame/npcImageStateWorkflow';
import { 创建场景图片档案工作流, 按场景图上限裁剪档案, 生成场景生图记录ID, 规范化场景图片档案 } from './useGame/sceneImageArchiveWorkflow';
import { 创建场景生图触发工作流 } from './useGame/sceneImageTriggerWorkflow';
import { 创建手动图片动作工作流 } from './useGame/image/manualImageActionsWorkflow';
import { NPC是否扶她, NPC是否男性或男娘, NPC是否女性 } from '../utils/npcGenderFlags';
import { 创建手动NPC工作流 } from './useGame/manualNpcWorkflow';
import { 创建主角图片工作流 } from './useGame/playerImageWorkflow';
import { 创建运行时变量工作流 } from './useGame/runtimeVariableWorkflow';
import { 创建变量校准协调器 as 创建变量生成协调器 } from './useGame/variableCalibrationCoordinator';
import { use世界演变控制 } from './useGame/worldEvolutionControl';
import { normalizeCanonicalGameTime, 环境时间转标准串, 提取环境月日, 结构化时间转标准串 } from './useGame/timeUtils';
import { 构建NPC上下文, 提取NPC生图基础数据, 提取NPC香闺秘档部位生图数据, 提取主角生图基础数据 } from './useGame/npcContext';
import { 应用NPC记忆总结, 构建手动NPC记忆总结候选, 构建自动NPC记忆总结候选, 构建NPC记忆总结回退文案 } from './useGame/npcMemorySummary';
import { 规范化游戏设置 } from '../utils/gameSettings';
import { 同步内置提示词到最新 } from '../utils/builtinPromptSync';
import { 规范化视觉设置 } from '../utils/visualSettings';
import { 默认图片管理设置, 规范化图片管理设置 } from '../utils/imageManagerSettings';
import { 解析文生图功能配置 } from '../utils/imageFeatureConfig';
import { 规范化可选开局配置 } from '../utils/openingConfig';
import { 设置NPC调试日志, NPC调试日志已启用 } from '../utils/debugFlags';
import { 修复开局伙伴社交列表 } from '../utils/openingCompanion';
import {
    构建COT伪装提示词,
    构建酒馆预设消息链,
    构建运行时提示词池,
    规范化比较文本,
    酒馆预设模式可用
} from './useGame/promptRuntime';
import { 构建世界观种子提示词, 构建世界生成任务上下文提示词 } from '../prompts/runtime/worldSetup';
import { 世界观生成COT提示词, 世界观生成COT伪装历史消息提示词 } from '../prompts/runtime/worldGenerationCot';
import {
    默认文章优化提示词
} from '../prompts/runtime/defaults';
import { 构建文生图运行时额外提示词 } from '../prompts/runtime/nsfw';
import { 构建题材生图额外要求 } from '../utils/topicImageGuidance';
import { 自动角色锚点视觉年龄是否过期, 解析视觉年龄 } from '../utils/visualAge';
import { 构建AI角色声明提示词 } from '../prompts/runtime/roleIdentity';
import {
    构建字数要求提示词,
    构建免责声明输出要求提示词,
    获取输出协议提示词,
    获取行动选项提示词
} from '../prompts/runtime/protocolDirectives';
import { 构建剧情风格助手提示词 } from '../prompts/runtime/storyStyles';
import { 构建真实世界模式提示词 } from '../prompts/runtime/realWorldMode';
import { 核心_文章优化思维链 } from '../prompts/core/cotPolish';
import { 核心_开局思维链 } from '../prompts/core/cotOpening';
import { 数值_世界演化 } from '../prompts/stats/world';
import {
    规范化环境信息,
    构建完整地点文本,
    规范化角色物品容器映射,
    规范化社交列表
} from './useGame/stateTransforms';
import { 按世界演变分流净化响应 } from './useGame/storyResponseGuards';
import { 执行变量自动校准 } from './useGame/variableCalibration';
import { 执行变量模型校准工作流 } from './useGame/variableModelWorkflow';
import { 合并变量校准结果到响应 as 合并变量生成结果到响应 } from './useGame/variableCalibrationMerge';
import { 获取图片展示地址, 图片资源记录含可恢复地址, 压缩图片资源字段 } from '../utils/imageAssets';
import { 设置键 } from '../utils/settingsSchema';
import { 构建最近开局配置持久化, 解析最近开局配置持久化 } from '../utils/openingConfigPersistence';
import { countOpenAIChatMessagesTokens, countOpenAITextTokens } from '../utils/tokenEstimate';
import { 执行游戏后台重计算 } from '../utils/gameHeavyWorkerClient';
import { 保存NPC变量本地备份, 自动备份NPC变量 } from '../services/npcVariableBackup';
import { 合并保留既有NPC列表 } from '../utils/npcRetentionGuard';
import { 获取境界配置 } from '../utils/realmConfig';
import { 设置默认技艺运行时配置, 获取当前境界配置 } from './useGame/stateTransforms';
import { 最新AI消息可继续变量生成 } from '../utils/chatRecovery';

const 加载图片AI服务 = () => import('../services/ai/image/runtime');
const 加载NPC生图工作流 = () => import('./useGame/npcImageWorkflow');
import { 清空NPC生图等待队列 } from './useGame/npcImageQueue';
const 加载NPC香闺秘档生图工作流 = () => import('./useGame/npcSecretImageWorkflow');
const 加载场景生图工作流 = () => import('./useGame/sceneImageWorkflow');
import type { 回合快照结构 } from './useGame/turnSnapshot';

const 游戏初始时间占位值 = '1:01:01:00:00';

const 游戏时间排序值 = (raw?: string | null): number | null => {
    const canonical = normalizeCanonicalGameTime((raw || '').trim());
    if (!canonical || canonical === 游戏初始时间占位值) return null;
    const match = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if (![year, month, day, hour, minute].every(Number.isFinite)) return null;
    const dayValue = (Math.trunc(year) * 12 + Math.max(0, Math.trunc(month) - 1)) * 31 + Math.max(0, Math.trunc(day) - 1);
    return ((dayValue * 24) + Math.trunc(hour)) * 60 + Math.trunc(minute);
};

const 读取可信游戏时间 = (value?: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const canonical = normalizeCanonicalGameTime(value.trim());
    if (!canonical || canonical === 游戏初始时间占位值) return null;
    return canonical;
};

const 选取最早游戏时间 = (values: unknown[]): string | null => {
    return values
        .map((value, index) => {
            const time = 读取可信游戏时间(value);
            const sort = 游戏时间排序值(time);
            return time && sort != null ? { time, sort, index } : null;
        })
        .filter((item): item is { time: string; sort: number; index: number } => Boolean(item))
        .sort((a, b) => (a.sort - b.sort) || (a.index - b.index))[0]?.time || null;
};

export const 从历史与回忆恢复游戏初始时间 = (
    历史记录?: 聊天记录结构[],
    记忆系统?: 记忆系统结构
): string | null => {
    const 历史候选 = (Array.isArray(历史记录) ? 历史记录 : [])
        .map((item: any) => item?.gameTime);
    const 回忆档案 = Array.isArray(记忆系统?.回忆档案) ? 记忆系统.回忆档案 : [];
    const 开局回忆 = 回忆档案.filter((item: any) => item?.回合 === 1 || item?.名称 === '【回忆001】');
    const 非开局回忆 = 回忆档案.filter((item: any) => !(item?.回合 === 1 || item?.名称 === '【回忆001】'));
    const 回忆候选来源 = [...开局回忆, ...非开局回忆];
    const 回忆候选 = 回忆候选来源.flatMap((item: any) => [
        item?.记录时间,
        item?.时间戳,
        item?.gameTime,
        item?.游戏时间
    ]);
    return 选取最早游戏时间([...历史候选, ...回忆候选]);
};

export const 补全缺失游戏初始时间 = (
    游戏初始时间?: string,
    历史记录?: 聊天记录结构[],
    记忆系统?: 记忆系统结构
): string | null => {
    if (typeof 游戏初始时间 === 'string' && 游戏初始时间.trim()) return null;
    return 从历史与回忆恢复游戏初始时间(历史记录, 记忆系统);
};

export type 游戏初始时间修复结果 = {
    ok: boolean;
    message: string;
    value?: string;
};


type 最近开局配置结构 = {
    worldConfig: WorldGenConfig;
    charData: 角色数据结构;
    openingConfig?: OpeningConfig;
    openingStreaming: boolean;
    openingExtraPrompt: string;
};

type 快速重开模式 = 'world_only' | 'opening_only' | 'all';

type 开局独立阶段进度 = {
    phase: 'start' | 'stream' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 世界生成选项 = {
    清空前端变量?: boolean;
};

type 上下文段 = {
    id: string;
    title: string;
    category: string;
    order: number;
    content: string;
    uploadTokens: number;
};

type 上下文快照 = {
    sections: 上下文段[];
    fullText: string;
    uploadTokens: number;
    runtimePromptStates: Record<string, 运行时提示词状态>;
};

type 发送结果 = {
    cancelled?: boolean;
    attachedRecallPreview?: string;
    preparedRecallTag?: string;
    needRecallConfirm?: boolean;
    needRerollConfirm?: boolean;
    parseErrorMessage?: string;
    parseErrorDetail?: string;
    parseErrorRawText?: string;
    errorDetail?: string;
    errorTitle?: string;
};

const 自动重试最大次数 = 3;

type 回忆检索进度 = {
    phase: 'start' | 'stream' | 'done' | 'error';
    text?: string;
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 正文润色进度 = {
    phase: 'start' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 变量生成进度 = {
    phase: 'start' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 独立阶段标识 = 'polish' | 'world' | 'planning' | 'variable' | 'map';
type 独立阶段失败决策 = 'retry' | 'skip';
type 独立阶段失败决策参数 = {
    stageId: 独立阶段标识;
    stageLabel: string;
    errorText: string;
    manualAttempt?: number;
};

type 规划分析进度 = {
    phase: 'start' | 'stream' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 世界演变进度 = {
    phase: 'start' | 'stream' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 地图更新进度 = {
    phase: 'start' | 'done' | 'error' | 'skipped' | 'cancelled';
    text?: string;
    rawText?: string;
    commandTexts?: string[];
    channelName?: string;
    modelName?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

type 变量生成上下文缓存项 = {
    回合: number;
    玩家输入: string;
    正文: string;
    本回合命令: string[];
    校准说明: string[];
    校准命令: string[];
};

type 发送选项 = {
    onRecallProgress?: (progress: 回忆检索进度) => void;
    onPolishProgress?: (progress: 正文润色进度) => void;
    onWorldEvolutionProgress?: (progress: 世界演变进度) => void;
    onPlanningProgress?: (progress: 规划分析进度) => void;
    /** 2.0 导演推演（伏笔核销/暗线推进/重规划）的进度与流式原始回复预览。 */
    onDirectorProgress?: (progress: 规划分析进度) => void;
    onVariableGenerationProgress?: (progress: 变量生成进度) => void;
    onMapUpdateProgress?: (progress: 地图更新进度) => void;
    onTokenUsageUpdate?: (stats: {
        promptTokens: number;
        cachedTokens: number;
        cacheHitRate: number;
        estimatedPromptTokens: number;
        contextLimitTokens: number;
    }) => void;
    onStageFailureDecision?: (params: 独立阶段失败决策参数) => Promise<独立阶段失败决策> | 独立阶段失败决策;
};

type 记忆总结阶段类型 = 'idle' | 'remind' | 'processing' | 'review';
type NPC记忆总结任务结构 = {
    id: string;
    类型: 'npc_memory';
    npcId: string;
    npcName: string;
    批次: string[];
    批次条数: number;
    起始索引: number;
    结束索引: number;
    起始时间: string;
    结束时间: string;
    提示词模板: string;
    触发方式: 'auto' | 'manual';
    预留原始条数: number;
};
type 右下角提示结构 = {
    id: string;
    title: string;
    message: string;
    tone?: 'info' | 'success' | 'error';
    previewUrl?: string;
};

export const useGame = () => {
    const gameState = useGameState();
    const {
        view, setView,
        hasSave, setHasSave,
        角色, 设置角色,
        环境, 设置环境,
        社交, 设置社交,
        世界, 设置世界,
        战斗, 设置战斗,
        玩家门派, 设置玩家门派,
        任务列表, 设置任务列表,
        约定列表, 设置约定列表,
        剧情, 设置剧情,
        剧情规划, 设置剧情规划,
        女主剧情规划, 设置女主剧情规划,
        同人剧情规划, 设置同人剧情规划,
        同人女主剧情规划, 设置同人女主剧情规划,
        导演圣经, 设置导演圣经,
        上一回合导演圣经, 设置上一回合导演圣经,
        开局配置, 设置开局配置,
        游戏初始时间, 设置游戏初始时间,
        历史记录, 设置历史记录,
        场外对话, 设置场外对话,
        场外交易暂存, 设置场外交易暂存,
        场外战果暂存, 设置场外战果暂存,
        记忆系统, 设置记忆系统,
        loading, setLoading,
        worldEvents, setWorldEvents,
        showSettings, setShowSettings,
        showInventory, setShowInventory,
        showEquipment, setShowEquipment,
        showBattle, setShowBattle,
        showSocial, setShowSocial,
        showTeam, setShowTeam,
        showKungfu, setShowKungfu,
        showSkills, setShowSkills,
        showWorld, setShowWorld,
        showMap, setShowMap,
        showSect, setShowSect,
        showTask, setShowTask,
        showAgreement, setShowAgreement,
        showStory, setShowStory,
        showHeroinePlan, setShowHeroinePlan,
        showInteractionHub, setShowInteractionHub,
        interactionHubTab, setInteractionHubTab,
        showMemory, setShowMemory,
        showSaveLoad, setShowSaveLoad,
        activeTab, setActiveTab,
        
        apiConfig, setApiConfig,
        visualConfig, setVisualConfig,
        imageManagerConfig, setImageManagerConfig,
        gameConfig, setGameConfig,
        memoryConfig, setMemoryConfig,
        prompts, setPrompts,
        ensurePromptsLoaded,
        festivals, setFestivals,
        currentTheme, setCurrentTheme,
        叙事平静值, 设置叙事平静值,
        叙事平静值配置, 设置叙事平静值配置,
        scrollRef, abortControllerRef, recallAbortControllerRef, variableGenerationAbortControllerRef
    } = gameState;
    const { currentFailure: openingStageFailure, requestDecision: 请求开局阶段失败决策, resolveDecision: resolveOpeningStageFailure } = useOpeningStageFailureDecision();
    useEffect(() => () => { abortControllerRef.current?.abort(); }, [abortControllerRef]);
    const 回合快照栈Ref = useRef<回合快照结构[]>([]);
    const 最近自动存档时间戳Ref = useRef<number>(0);
    const 最近自动存档签名Ref = useRef<string>('');
    const [可重Roll计数, set可重Roll计数] = useState(0);
    const [最近开局配置, 设置最近开局配置State] = useState<最近开局配置结构 | null>(null);
    // [修复] 最近开局配置持久化：此前只存内存，阶段失败后刷新页面建角/设想
    // 全丢、快速重开不可用。写入时同步落 db，挂载时恢复；清空同步清 db。
    const 设置最近开局配置 = (value: 最近开局配置结构 | null) => {
        设置最近开局配置State(value);
        void dbService.保存设置(设置键.最近开局配置, 构建最近开局配置持久化(value as any)).catch(error => {
            console.error('保存最近开局配置失败', error);
        });
    };
    useEffect(() => {
        let cancelled = false;
        void dbService.读取设置(设置键.最近开局配置).then(stored => {
            if (cancelled) return;
            const parsed = 解析最近开局配置持久化(stored);
            if (parsed) {
                设置最近开局配置State(prev => prev ?? (parsed as unknown as 最近开局配置结构));
            }
        }).catch(error => console.error('恢复最近开局配置失败', error));
        return () => { cancelled = true; };
    }, []);
    const apiConfigRef = useRef(apiConfig);
    const 社交Ref = useRef<any[]>(Array.isArray(社交) ? 社交 : []);
    const 场外对话Ref = useRef<场外对话消息结构[]>(Array.isArray(场外对话) ? 场外对话 : []);
    const 场外交易暂存Ref = useRef<场外交易记录结构[]>(Array.isArray(场外交易暂存) ? 场外交易暂存 : []);
    const 场外战果暂存Ref = useRef<场外战果暂存结构[]>(Array.isArray(场外战果暂存) ? 场外战果暂存 : []);
    const 会话代次Ref = useRef(0);
    const 更新会话代次 = () => {
        会话代次Ref.current += 1;
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setLoading(false);
        if (variableGenerationAbortControllerRef.current) {
            variableGenerationAbortControllerRef.current.abort();
            variableGenerationAbortControllerRef.current = null;
            set变量生成中(false);
        }
        清空开局阶段进度();
    };
    const 替换场外交易暂存 = (value: 场外交易记录结构[]) => {
        const next = Array.isArray(value) ? value : [];
        场外交易暂存Ref.current = next;
        设置场外交易暂存(next);
    };
    const 追加场外交易记录 = (record: 场外交易记录结构) => {
        替换场外交易暂存([...场外交易暂存Ref.current, record]);
    };
    const 清空场外交易暂存 = () => 替换场外交易暂存([]);
    const 替换场外战果暂存 = (value: 场外战果暂存结构[]) => {
        const next = Array.isArray(value) ? value : [];
        场外战果暂存Ref.current = next;
        设置场外战果暂存(next);
    };
    const 追加场外战果记录 = (record: 场外战果暂存结构) => {
        替换场外战果暂存([...场外战果暂存Ref.current, record]);
    };
    const 清空场外战果暂存 = () => 替换场外战果暂存([]);
    useEffect(() => {
        场外交易暂存Ref.current = Array.isArray(场外交易暂存) ? 场外交易暂存 : [];
    }, [场外交易暂存]);
    useEffect(() => {
        场外战果暂存Ref.current = Array.isArray(场外战果暂存) ? 场外战果暂存 : [];
    }, [场外战果暂存]);
    const 角色对话AbortControllerRef = useRef<AbortController | null>(null);
    const 角色对话请求版本Ref = useRef(0);
    const 中止角色对话底层 = (discardResult: boolean) => {
        if (discardResult) 角色对话请求版本Ref.current += 1;
        const controller = 角色对话AbortControllerRef.current;
        角色对话AbortControllerRef.current = null;
        if (controller && !controller.signal.aborted) {
            controller.abort(new DOMException('角色对话已停止', 'AbortError'));
        }
    };
    const 替换场外对话 = (value: 场外对话消息结构[]) => {
        中止角色对话底层(true);
        const normalized = 规范化场外对话列表(value);
        场外对话Ref.current = normalized;
        设置场外对话(normalized);
    };
    useEffect(() => {
        场外对话Ref.current = Array.isArray(场外对话) ? 场外对话 : [];
    }, [场外对话]);
    // [致命修复] 包装 设置社交：同步更新 社交Ref.current，避免异步 useEffect 延迟
    // 导致 图片档案工作流 读取到旧的社交列表，丢失已写入的香闺秘档部位档案。
    // 关键：必须在调用 设置社交 之前同步更新 社交Ref.current，
    // 否则连续的异步写入（如香闺秘档3部位顺序生成）会读到旧 ref，后写覆盖先写。
    const 同步设置社交 = (updater: any) => {
        const prev = 社交Ref.current;
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const nextList = Array.isArray(next) ? next : [];
        社交Ref.current = nextList;
        设置社交(nextList);
    };
    const visualConfigRef = useRef(visualConfig);
    const imageManagerConfigRef = useRef<图片管理设置结构>(imageManagerConfig || 默认图片管理设置);
    const [世界演变更新中, set世界演变更新中] = useState(false);
    const [世界演变状态文本, set世界演变状态文本] = useState('世界演变待命');
    // 世界演变“最近更新时间”应使用游戏内时间戳（用于展示/归档），而非现实时间。
    const [世界演变最近更新时间, set世界演变最近更新时间State] = useState<string | null>(null);
    // 仍然需要一个现实时间戳用于前端去抖/冷启动保护（避免依赖抖动导致 auto_due 连续触发）。
    const 世界演变最近现实更新时间戳Ref = useRef<number>(0);
    const set世界演变最近更新时间 = (value: string | null) => {
        set世界演变最近更新时间State(value);
        世界演变最近现实更新时间戳Ref.current = Date.now();
    };
    const [世界演变最近摘要, set世界演变最近摘要] = useState<string[]>([]);
    const [世界演变最近原始消息, set世界演变最近原始消息] = useState('');
    const [待处理记忆总结任务, set待处理记忆总结任务] = useState<记忆压缩任务结构 | null>(null);
    const [记忆总结阶段, set记忆总结阶段] = useState<记忆总结阶段类型>('idle');
    const [记忆总结草稿, set记忆总结草稿] = useState('');
    const [记忆总结错误, set记忆总结错误] = useState('');
    const [待处理NPC记忆总结队列, set待处理NPC记忆总结队列] = useState<NPC记忆总结任务结构[]>([]);
    const [NPC记忆总结阶段, setNPC记忆总结阶段] = useState<记忆总结阶段类型>('idle');
    const [NPC记忆总结草稿, setNPC记忆总结草稿] = useState('');
    const [NPC记忆总结错误, setNPC记忆总结错误] = useState('');
    const 自动记忆总结暂停Ref = useRef(false);
    const 开局社交刚初始化Ref = useRef(false);
    const 上下文快照缓存Ref = useRef<{
        value: 上下文快照;
        refs: unknown[];
    } | null>(null);
    const 世界演变进行中Ref = useRef(false);
    const 世界演变去重签名Ref = useRef('');
    const 规划分析进行中Ref = useRef(false);
    const 前台发送序号Ref = useRef(0);
    const 最近变量生成上下文Ref = useRef<变量生成上下文缓存项[]>([]);
    const NPC生图进行中Ref = useRef<Set<string>>(new Set());
    const 主角生图进行中Ref = useRef<Set<string>>(new Set());
    const 主角自动生图处理器Ref = useRef<(player: 角色数据结构) => void>(() => undefined);
    const 主角每回合生图检查器Ref = useRef<(player: 角色数据结构) => void>(() => undefined);
    const NPC香闺秘档生图进行中Ref = useRef<Set<string>>(new Set());
    const NPC自动生图签名Ref = useRef<Set<string>>(new Set());
    const NPC自动香闺秘档生图签名Ref = useRef<Set<string>>(new Set());
    const 角色锚点补全进行中Ref = useRef<Set<string>>(new Set());
    const NPC性别补正生图签名Ref = useRef('');
    const 主要角色资源补全签名Ref = useRef('');
    const 全部NPC头像补全签名Ref = useRef('');
    const 全部NPC头像补全进行中Ref = useRef(false);
    const 生图存档作用域Ref = useRef(`image_scope_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const 生图存档AbortControllerRef = useRef<AbortController>(new AbortController());
    const [NPC生图任务队列, setNPC生图任务队列] = useState<NPC生图任务记录[]>([]);
    const 场景生图自动应用任务Ref = useRef('');
    const 场景图片档案Ref = useRef<场景图片档案>({});
    const [场景图片档案, set场景图片档案] = useState<场景图片档案>({});
    const [场景生图任务队列, set场景生图任务队列] = useState<场景生图任务记录[]>([]);
    const 后台手动生图监控Ref = useRef<Array<{ npcId: string; since: number; npcName: string; 构图: '头像' | '半身' | '立绘' }>>([]);
    const 已提示后台生图任务Ref = useRef<Set<string>>(new Set());
    const 后台私密生图监控Ref = useRef<Array<{ npcId: string; since: number; npcName: string; 部位: 香闺秘档部位类型 }>>([]);
    const 已提示后台私密生图任务Ref = useRef<Set<string>>(new Set());
    const 后台场景生图监控Ref = useRef<Array<{ since: number; 摘要: string }>>([]);
    const 已提示后台场景生图任务Ref = useRef<Set<string>>(new Set());
    const 切换生图存档作用域 = () => {
        生图存档AbortControllerRef.current.abort();
        void 终止全部ComfyUI生图任务();
        生图存档AbortControllerRef.current = new AbortController();
        生图存档作用域Ref.current = `image_scope_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        场景生图自动应用任务Ref.current = '';
        NPC生图进行中Ref.current.clear();
        主角生图进行中Ref.current.clear();
        NPC香闺秘档生图进行中Ref.current.clear();
        NPC自动生图签名Ref.current.clear();
        NPC自动香闺秘档生图签名Ref.current.clear();
        角色锚点补全进行中Ref.current.clear();
        NPC性别补正生图签名Ref.current = '';
        全部NPC头像补全签名Ref.current = '';
        全部NPC头像补全进行中Ref.current = false;
        setNPC生图任务队列([]);
        set场景生图任务队列([]);
        后台手动生图监控Ref.current = [];
        后台私密生图监控Ref.current = [];
        后台场景生图监控Ref.current = [];
        已提示后台生图任务Ref.current.clear();
        已提示后台私密生图任务Ref.current.clear();
        已提示后台场景生图任务Ref.current.clear();
        清空NPC生图等待队列();
    };
    const [右下角提示列表, set右下角提示列表] = useState<右下角提示结构[]>([]);
    const [聊天区自动滚动抑制令牌, set聊天区自动滚动抑制令牌] = useState(0);
    const [聊天区强制置底令牌, set聊天区强制置底令牌] = useState(0);
    const [变量生成中, set变量生成中] = useState(false);
    const [后台队列处理中, set后台队列处理中] = useState(false);
    const [开局主剧情进度, set开局主剧情进度] = useState<开局独立阶段进度 | null>(null);
    const [开局导演进度, set开局导演进度] = useState<开局独立阶段进度 | null>(null);
    const [开局文章优化进度, set开局文章优化进度] = useState<开局独立阶段进度 | null>(null);
    const [开局变量生成进度, set开局变量生成进度] = useState<开局独立阶段进度 | null>(null);
    const [开局世界演变进度, set开局世界演变进度] = useState<开局独立阶段进度 | null>(null);
    const [开局规划进度, set开局规划进度] = useState<开局独立阶段进度 | null>(null);
    const [开局地图更新进度, set开局地图更新进度] = useState<开局独立阶段进度 | null>(null);
    const 变量队列代次Ref = useRef(0);
    const 变量修改撤销历史Ref = useRef(创建变量修改撤销历史());
    const 清空开局阶段进度 = () => {
        变量队列代次Ref.current += 1;
        清空变量修改撤销历史(变量修改撤销历史Ref.current);
        set开局主剧情进度(null);
        set开局导演进度(null);
        set开局文章优化进度(null);
        set开局变量生成进度(null);
        set开局世界演变进度(null);
        set开局规划进度(null);
        set开局地图更新进度(null);
    };
    const [内置提示词列表, set内置提示词列表] = useState<内置提示词条目结构[]>([]);
    const [世界书列表, set世界书列表] = useState<世界书结构[]>([]);
    const [世界书预设组列表, set世界书预设组列表] = useState<世界书预设组结构[]>([]);

    useEffect(() => {
        apiConfigRef.current = apiConfig;
    }, [apiConfig]);

    useEffect(() => {
        社交Ref.current = Array.isArray(社交) ? 社交 : [];
    }, [社交]);

    useEffect(() => {
        visualConfigRef.current = visualConfig;
    }, [visualConfig]);

    useEffect(() => {
        imageManagerConfigRef.current = 规范化图片管理设置(imageManagerConfig);
    }, [imageManagerConfig]);

    const 存档境界提示词内容 = prompts.find((item) => item.id === 'core_realm')?.内容 || '';
    useEffect(() => {
        if (开局配置) {
            设置默认技艺运行时配置(开局配置.题材模式, 开局配置.modeRuntimeProfile, 存档境界提示词内容);
        } else {
            // 缺开局配置的旧存档也要同步全局配置，否则会残留上一存档的
            // 自定义境界映射，误判 NPC 境界回退。
            设置默认技艺运行时配置('武侠', null, 存档境界提示词内容);
        }
    }, [开局配置, 存档境界提示词内容]);

    useEffect(() => {
        刷新NPC记忆总结队列(Array.isArray(社交) ? 社交 : [], { 静默: NPC记忆总结阶段 === 'processing' || NPC记忆总结阶段 === 'review' });
    }, [社交, memoryConfig]);

    useEffect(() => {
        // 将「NPC 调试日志」设置同步到共享开关，供私密生图 / 社交规范化调试读取。
        // 取代原先无界面入口的 localStorage 后门，玩家可通过设置正常开关。
        设置NPC调试日志(gameConfig?.启用NPC调试日志 === true);
    }, [gameConfig?.启用NPC调试日志]);

    const 处理中会话代次Ref = useRef<number | null>(null);
    const 上次空闲时正文时间Ref = useRef<number | undefined>(undefined);
    useEffect(() => {
        const generation = 会话代次Ref.current;
        const wasTurnProcessing = 处理中会话代次Ref.current === generation;
        const turnProcessing = isTurnProcessing({ loading, postStoryQueueRunning: 后台队列处理中 });
        处理中会话代次Ref.current = turnProcessing ? generation : null;
        if (turnProcessing) return;
        if (shouldPlayTurnNotification({
            wasTurnProcessing,
            loading,
            postStoryQueueRunning: 后台队列处理中,
            view,
            enabled: gameConfig.启用回合提示音 !== false,
            history: 历史记录,
            previousCompletedTurnAt: 上次空闲时正文时间Ref.current
        })) {
            import('../utils/turnNotificationSound').then(m => m.playTurnNotificationSound()).catch(() => {});
        }
        上次空闲时正文时间Ref.current = getCompletedTurnTimestamp(历史记录);
    }, [loading, 后台队列处理中, view, gameConfig.启用回合提示音, 历史记录]);

    // --- Actions ---
    const 深拷贝 = <T,>(data: T): T => {
        if (data === undefined || data === null) {
            return data;
        }
        if (typeof structuredClone === 'function') {
            return structuredClone(data);
        }
        return JSON.parse(JSON.stringify(data)) as T;
    };
    const 重置自动存档状态 = () => {
        最近自动存档时间戳Ref.current = 0;
        最近自动存档签名Ref.current = '';
    };
    const 清理回合自动存档并重置状态 = async (snapshot: 回合快照结构): Promise<void> => {
        重置自动存档状态();
        let autoSaveId = Number(snapshot?.关联自动存档ID);
        if (!(Number.isSafeInteger(autoSaveId) && autoSaveId > 0) && snapshot?.自动存档完成) {
            autoSaveId = Number(await snapshot.自动存档完成.catch(() => null));
        }
        if (!Number.isSafeInteger(autoSaveId) || autoSaveId <= 0) return;
        try {
            await dbService.删除存档(autoSaveId);
        } catch (error) {
            console.error('清理重ROLL自动存档失败', error);
        }
    };
    // [修复] 开局提示词基线：新鲜开局生成前捕获提示词池+世界书，
    // 快速重开/重 roll 时恢复，避免上一局 AI 写入的世界观/境界/思维链污染下一局
    const 最近开场基态时间Ref = useRef<number>(0);
    // worldbooks 为 null 表示捕获时世界书尚未加载完成，恢复时跳过世界书（绝不用空数组覆盖玩家世界书）
    const 开局提示词基线Ref = useRef<{ prompts: 提示词结构[]; worldbooks: 世界书结构[] | null; capturedAt: number } | null>(null);
    const 捕获开局提示词基线 = async (promptPool?: 提示词结构[]): Promise<void> => {
        const generation = 会话代次Ref.current;
        const baselinePool = Array.isArray(promptPool) && promptPool.length > 0 ? promptPool : prompts;
        if (!Array.isArray(baselinePool) || baselinePool.length === 0) return;
        // [修复] 世界书列表是异步加载的：state 为空时改从 db 读，仍为空则记 null（不捕获），
        // 防止把"未加载的空数组"当成基线，恢复时误清玩家世界书
        let baselineWorldbooks: 世界书结构[] | null = Array.isArray(世界书列表) && 世界书列表.length > 0
            ? 深拷贝(世界书列表)
            : null;
        if (!baselineWorldbooks) {
            try {
                const storedWorldbooks = await dbService.读取设置(设置键.世界书列表);
                if (Array.isArray(storedWorldbooks) && storedWorldbooks.length > 0) {
                    baselineWorldbooks = 深拷贝(storedWorldbooks);
                }
            } catch (error) {
                console.error('读取世界书基线来源失败', error);
            }
        }
        if (generation !== 会话代次Ref.current) return;
        const baseline = {
            prompts: 深拷贝(baselinePool),
            worldbooks: baselineWorldbooks,
            capturedAt: Date.now()
        };
        开局提示词基线Ref.current = baseline;
        try {
            await dbService.保存设置(设置键.开局提示词基线, baseline);
        } catch (error) {
            console.error('保存开局提示词基线失败', error);
        }
    };
    const 恢复开局提示词基线 = async (): Promise<{ prompts: 提示词结构[]; worldbooks: 世界书结构[] | null; capturedAt: number } | null> => {
        const generation = 会话代次Ref.current;
        let baseline = 开局提示词基线Ref.current;
        if (!baseline) {
            try {
                const stored = await dbService.读取设置(设置键.开局提示词基线);
                if (stored && Array.isArray((stored as any).prompts) && (stored as any).prompts.length > 0) {
                    baseline = stored as typeof baseline;
                }
            } catch (error) {
                console.error('读取开局提示词基线失败', error);
            }
        }
        if (generation !== 会话代次Ref.current || !baseline || !Array.isArray(baseline.prompts) || baseline.prompts.length === 0) return null;
        开局提示词基线Ref.current = baseline;
        const restoredPrompts = 同步内置提示词到最新(深拷贝(baseline.prompts)).pool;
        setPrompts(restoredPrompts);
        try {
            await dbService.保存设置(设置键.提示词池, restoredPrompts);
        } catch (error) {
            console.error('恢复提示词池基线失败', error);
        }
        if (generation !== 会话代次Ref.current) return null;
        if (Array.isArray(baseline.worldbooks) && baseline.worldbooks.length > 0) {
            const restoredWorldbooks = 深拷贝(baseline.worldbooks);
            set世界书列表(restoredWorldbooks);
            try {
                await dbService.保存设置(设置键.世界书列表, restoredWorldbooks);
            } catch (error) {
                console.error('恢复世界书基线失败', error);
            }
        }
        return baseline;
    };
    const 清除开局提示词基线 = async (): Promise<void> => {
        开局提示词基线Ref.current = null;
        try {
            await dbService.保存设置(设置键.开局提示词基线, null);
        } catch (error) {
            console.error('清除开局提示词基线失败', error);
        }
    };
    // 仅当最近一条 auto 存档属于本局开局（开场基态应用之后创建）时才删除，
    // 避免快速重开误删历史存档
    const 删除本局开局自动存档 = async (): Promise<void> => {
        const generation = 会话代次Ref.current;
        try {
            const latestAutoTimestamp = await dbService.读取最近自动存档时间戳();
            if (generation !== 会话代次Ref.current) return;
            if (latestAutoTimestamp > 0 && 最近开场基态时间Ref.current > 0 && latestAutoTimestamp >= 最近开场基态时间Ref.current) {
                try {
                    await dbService.删除最近自动存档();
                } catch (error) {
                    console.error('删除最近自动存档失败', error);
                } finally {
                    if (generation === 会话代次Ref.current) 重置自动存档状态();
                }
            }
        } catch (error) {
            console.error('删除本局开局自动存档失败', error);
        }
    };
    const 推送右下角提示 = (toast: Omit<右下角提示结构, 'id'>) => {
        const nextId = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        set右下角提示列表(prev => [...prev, { id: nextId, ...toast }].slice(-4));
        window.setTimeout(() => {
            set右下角提示列表(prev => prev.filter(item => item.id !== nextId));
        }, 4200);
    };
    const 应用视觉设置到状态 = (value: Partial<视觉设置结构> | null | undefined) => {
        const normalized = 规范化视觉设置(value || {});
        visualConfigRef.current = normalized;
        setVisualConfig(normalized);
        void dbService.保存设置(设置键.视觉设置, normalized);
    };
    const 应用图片管理设置到状态 = (value: Partial<图片管理设置结构> | null | undefined) => {
        const normalized = 规范化图片管理设置(value || 默认图片管理设置);
        imageManagerConfigRef.current = normalized;
        setImageManagerConfig(normalized);
        void dbService.保存设置(设置键.图片管理设置, normalized);
    };
    const 应用场景图片档案到状态 = (value: 场景图片档案 | null | undefined) => {
        const normalized = 按场景图上限裁剪档案(value || {}, 获取场景图历史上限()).档案;
        场景图片档案Ref.current = normalized;
        set场景图片档案(normalized);
        void dbService.保存设置(设置键.场景图片档案, normalized);
    };
    const 关闭右下角提示 = (toastId: string) => {
        if (!toastId) return;
        set右下角提示列表(prev => prev.filter(item => item.id !== toastId));
    };

    const 构建NPC记忆总结任务 = (
        npc: NPC结构,
        trigger: 'auto' | 'manual'
    ): NPC记忆总结任务结构 | null => {
        const candidate = trigger === 'manual'
            ? 构建手动NPC记忆总结候选(npc?.记忆, memoryConfig)
            : 构建自动NPC记忆总结候选(npc?.记忆, memoryConfig);
        if (!candidate || !npc?.id) return null;
        const promptTemplate = (规范化记忆配置(memoryConfig).NPC记忆总结提示词 || '').trim();
        return {
            id: `npc_memory_${npc.id}_${candidate.起始原始索引}_${candidate.结束原始索引}_${candidate.批次条数}_${trigger}`,
            类型: 'npc_memory',
            npcId: npc.id,
            npcName: npc.姓名 || npc.id,
            批次: candidate.批次.map((item, index) => `[${index}] [${item.时间 || '未知时间'}] ${item.内容}`),
            批次条数: candidate.批次条数,
            起始索引: candidate.起始原始索引,
            结束索引: candidate.结束原始索引,
            起始时间: candidate.起始时间,
            结束时间: candidate.结束时间,
            提示词模板: promptTemplate,
            触发方式: trigger,
            预留原始条数: candidate.预留原始条数
        };
    };

    const 构建NPC记忆总结用户提示词 = (task: NPC记忆总结任务结构): string => {
        const lines = [
            `请将以下 NPC 原始记忆压缩为一条总结记忆。`,
            `NPC：${task.npcName}`,
            `索引范围：${task.起始索引} - ${task.结束索引}`,
            `时间范围：${task.起始时间} - ${task.结束时间}`,
            `条目数量：${task.批次条数}`,
            `总结后仍保留的较新原始记忆条数：${task.预留原始条数}`,
            '输入条目如下：',
            ...task.批次
        ];
        return lines.join('\n');
    };

    const 清空NPC记忆总结流程 = (options?: { 保留队列?: boolean }) => {
        if (!options?.保留队列) {
            set待处理NPC记忆总结队列([]);
        }
        setNPC记忆总结阶段('idle');
        setNPC记忆总结草稿('');
        setNPC记忆总结错误('');
    };

    const 刷新NPC记忆总结队列 = (
        socialData: NPC结构[],
        options?: { 静默?: boolean }
    ) => {
        const normalizedList = 规范化社交列表安全(socialData, { 合并同名: false });
        const rebuiltQueue = normalizedList
            .map((npc) => 构建NPC记忆总结任务(npc, 'auto'))
            .filter((item): item is NPC记忆总结任务结构 => Boolean(item));

        set待处理NPC记忆总结队列((prev) => {
            const activeId = prev[0]?.id;
            if (!activeId) return rebuiltQueue;
            const activeTask = rebuiltQueue.find((item) => item.id === activeId);
            const rest = rebuiltQueue.filter((item) => item.id !== activeId);
            return activeTask ? [activeTask, ...rest] : rebuiltQueue;
        });

        if (rebuiltQueue.length === 0) {
            清空NPC记忆总结流程();
            return;
        }
        if (自动记忆总结暂停Ref.current) {
            setNPC记忆总结阶段('idle');
            return;
        }
        if (!options?.静默 && NPC记忆总结阶段 === 'idle') {
            setNPC记忆总结阶段('remind');
        }
    };

    /** 过滤社交列表中与主角同名的NPC条目 */
    const 应用同名NPC过滤 = (list: NPC结构[], playerName?: string): NPC结构[] => {
        const key = normalizeNpcNameKey(playerName);
        if (!key) return list;
        return list.filter((npc: any) => {
            const npcName = normalizeNpcNameKey(npc?.姓名);
            return !npcName || npcName !== key;
        });
    };

    const 应用并同步社交列表 = (
        nextSocial: NPC结构[],
        options?: { 静默NPC总结提示?: boolean }
    ): NPC结构[] => {
        const normalized = 应用同名NPC过滤(规范化社交列表安全(nextSocial, { 合并同名: false }), 角色?.姓名);
        同步设置社交(normalized);
        刷新NPC记忆总结队列(normalized, { 静默: options?.静默NPC总结提示 === true });
        void performAutoSave({ social: normalized, history: 历史记录, force: true });
        return normalized;
    };

    const 清空记忆总结流程 = (options?: { 保留任务?: boolean }) => {
        if (!options?.保留任务) {
            set待处理记忆总结任务(null);
        }
        set记忆总结阶段('idle');
        set记忆总结草稿('');
        set记忆总结错误('');
    };

    const 刷新记忆总结任务 = (
        memoryData: 记忆系统结构,
        options?: { 静默?: boolean }
    ) => {
        const nextTask = 构建待处理记忆压缩任务(
            规范化记忆系统(memoryData),
            规范化记忆配置(memoryConfig)
        );
        if (!nextTask) {
            清空记忆总结流程();
            return;
        }
        const sameTask = 待处理记忆总结任务?.id === nextTask.id;
        set待处理记忆总结任务(nextTask);
        if (sameTask && (记忆总结阶段 === 'processing' || 记忆总结阶段 === 'review')) {
            return;
        }
        if (!sameTask) {
            set记忆总结草稿('');
            set记忆总结错误('');
        }
        if (自动记忆总结暂停Ref.current) {
            set记忆总结阶段('idle');
            return;
        }
        if (!options?.静默) {
            set记忆总结阶段('remind');
        }
    };

    const 应用并同步记忆系统 = (
        nextMemory: 记忆系统结构,
        options?: { 静默总结提示?: boolean }
    ): 记忆系统结构 => {
        const normalized = 规范化记忆系统(nextMemory);
        设置记忆系统(normalized);
        刷新记忆总结任务(normalized, { 静默: options?.静默总结提示 === true });
        return normalized;
    };

    const 同步重Roll计数 = () => {
        set可重Roll计数(回合快照栈Ref.current.length);
    };

    const 清空重Roll快照 = () => {
        回合快照栈Ref.current = [];
        同步重Roll计数();
    };

    const 推入重Roll快照 = (snapshot: 回合快照结构) => {
        回合快照栈Ref.current.push(snapshot);
        // Cap snapshot stack to prevent unbounded memory growth;
        // each snapshot contains a deep copy of game state (~13 fields).
        const MAX_ROLL_SNAPSHOTS = 20;
        if (回合快照栈Ref.current.length > MAX_ROLL_SNAPSHOTS) {
            回合快照栈Ref.current = 回合快照栈Ref.current.slice(回合快照栈Ref.current.length - MAX_ROLL_SNAPSHOTS);
        }
        同步重Roll计数();
    };

    const 弹出重Roll快照 = (): 回合快照结构 | null => {
        const snapshot = 回合快照栈Ref.current.pop() || null;
        同步重Roll计数();
        return snapshot;
    };

    const 回档到快照 = (
        snapshot: 回合快照结构,
        options?: { 保留图片状态?: boolean }
    ) => {
        const snapshotEnv = 规范化环境信息(深拷贝(snapshot.回档前状态.环境));
        设置角色(规范化角色物品容器映射(深拷贝(snapshot.回档前状态.角色), { 当前时间: snapshotEnv }));
        设置环境(snapshotEnv);
        同步设置社交(应用同名NPC过滤(规范化社交列表(深拷贝(snapshot.回档前状态.社交)), 角色?.姓名));
        设置世界(规范化世界状态(深拷贝(snapshot.回档前状态.世界)));
        设置战斗(深拷贝(snapshot.回档前状态.战斗));
        设置玩家门派(深拷贝(snapshot.回档前状态.玩家门派));
        设置任务列表(深拷贝(snapshot.回档前状态.任务列表));
        设置约定列表(深拷贝(snapshot.回档前状态.约定列表));
        设置剧情(规范化剧情状态(深拷贝(snapshot.回档前状态.剧情)));
        设置剧情规划(规范化剧情规划状态(深拷贝(snapshot.回档前状态.剧情规划)));
        设置女主剧情规划(规范化女主剧情规划状态(深拷贝(snapshot.回档前状态.女主剧情规划)));
        设置同人剧情规划(规范化同人剧情规划状态(深拷贝(snapshot.回档前状态.同人剧情规划)));
        设置同人女主剧情规划(规范化同人女主剧情规划状态(深拷贝(snapshot.回档前状态.同人女主剧情规划)));
        设置导演圣经(snapshot.回档前状态.导演圣经 ? 规范化导演圣经(深拷贝(snapshot.回档前状态.导演圣经)) : undefined);
        设置上一回合导演圣经(undefined);
        应用并同步记忆系统(深拷贝(snapshot.回档前状态.记忆系统));
        设置叙事平静值(深拷贝(snapshot.回档前状态.叙事平静值 || { 平静计数: 0, 情节事件记录: [] }));
        替换场外对话(深拷贝(snapshot.回档前状态.场外对话));
        替换场外交易暂存(深拷贝(snapshot.回档前状态.场外交易暂存 || []));
        替换场外战果暂存(深拷贝(snapshot.回档前状态.场外战果暂存 || []));
        if (Array.isArray(snapshot.回档前状态.世界大事)) {
            setWorldEvents(深拷贝(snapshot.回档前状态.世界大事));
        }
        // [修复] 快照携带提示词池/世界书时一并回滚并持久化，
        // 防止上一局 AI 写入的 core_world/core_realm/core_cot 污染重 roll 后的生成
        if (Array.isArray(snapshot.回档前提示词池) && snapshot.回档前提示词池.length > 0) {
            const restoredPrompts = 同步内置提示词到最新(深拷贝(snapshot.回档前提示词池)).pool;
            setPrompts(restoredPrompts);
            void dbService.保存设置(设置键.提示词池, restoredPrompts).catch((error) => {
                console.error('回档恢复提示词池失败', error);
            });
        }
        // 快照里的空数组视为“捕获时世界书未加载”，跳过恢复，绝不用空数组覆盖玩家世界书
        if (Array.isArray(snapshot.回档前世界书) && snapshot.回档前世界书.length > 0) {
            const restoredWorldbooks = 深拷贝(snapshot.回档前世界书);
            set世界书列表(restoredWorldbooks);
            void dbService.保存设置(设置键.世界书列表, restoredWorldbooks).catch((error) => {
                console.error('回档恢复世界书列表失败', error);
            });
        }
        设置历史记录(深拷贝(snapshot.回档前历史));
        if (options?.保留图片状态 !== true) {
            应用视觉设置到状态(深拷贝(snapshot.回档前持久态?.视觉设置 || {}));
            应用场景图片档案到状态(深拷贝(snapshot.回档前持久态?.场景图片档案 || {}));
        }
    };

    // 编辑重跑 / 从历史节点分叉：快照在每次发送前都会推入（上限 20），
    // 快照.回档前历史.length 就是那回合 user 消息在当前历史里的下标，
    // 因此可以用 (userIndex, 玩家输入) 精确定位任意最近回合，把比它新的快照连同旧分支一起丢弃后回档重发。
    const 查找可重跑快照 = (userIndex: number, playerInput: string): 回合快照结构 | null => {
        const stack = 回合快照栈Ref.current;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
            const snapshot = stack[i];
            const historyLength = Array.isArray(snapshot?.回档前历史) ? snapshot.回档前历史.length : -1;
            if (historyLength !== userIndex) continue;
            if ((snapshot.玩家输入 || '').trim() !== (playerInput || '').trim()) continue;
            return snapshot;
        }
        return null;
    };

    const 可重跑回合索引 = useMemo(() => {
        const indexes = new Set<number>();
        const lengthToInput = new Map<number, string>();
        for (const snapshot of 回合快照栈Ref.current) {
            const length = Array.isArray(snapshot?.回档前历史) ? snapshot.回档前历史.length : -1;
            if (length >= 0 && !lengthToInput.has(length)) lengthToInput.set(length, (snapshot.玩家输入 || '').trim());
        }
        if (lengthToInput.size === 0) return indexes;
        (历史记录 || []).forEach((msg, idx) => {
            if (msg?.role !== 'user') return;
            const input = String(msg.content || '').trim();
            if (!input) return;
            if (lengthToInput.get(idx) === input) indexes.add(idx);
        });
        return indexes;
        // 依赖 可重Roll计数：快照栈是 ref，推入/弹出时同步计数会触发这里重算
    }, [历史记录, 可重Roll计数]);

    const 准备编辑重跑回合 = (userIndex: number, playerInput: string): { ok: boolean; message?: string; input?: string } => {
        if (loading) return { ok: false, message: '当前回合仍在处理中，请等待完成后再编辑重跑。' };
        if (变量生成中) return { ok: false, message: '变量生成进行中，请等待完成后再编辑重跑。' };
        if (后台队列处理中 || 世界演变更新中) return { ok: false, message: '后台队列仍在执行，请等待完成后再编辑重跑。' };
        const snapshot = 查找可重跑快照(userIndex, playerInput);
        if (!snapshot) return { ok: false, message: '该回合缺少可回档快照（仅支持最近回合，或读档后的最新一回合）。' };
        // 丢弃目标回合及其之后的所有快照：旧分支从活动历史中移除（各回合自动存档仍留在存档谱系树里）
        const stackIndex = 回合快照栈Ref.current.indexOf(snapshot);
        if (stackIndex >= 0) 回合快照栈Ref.current = 回合快照栈Ref.current.slice(0, stackIndex);
        else 回合快照栈Ref.current = [];
        同步重Roll计数();
        回档到快照(snapshot);
        void 清理回合自动存档并重置状态(snapshot);
        return { ok: true, input: snapshot.玩家输入 || playerInput };
    };


    // Frontend联动：当游戏时间命中节日设定时，自动同步“名称/简介/效果”到环境
    useEffect(() => {
        const md = 提取环境月日(环境);
        const matched = md ? festivals.find(f => f.月 === md.month && f.日 === md.day) : undefined;
        const nextFestival = matched
            ? {
                名称: matched.名称?.trim() || '',
                简介: matched.描述?.trim() || '',
                效果: matched.效果?.trim() || ''
            }
            : null;

        const currentFestival = 环境?.节日 || null;
        const sameFestival = !!(
            (!currentFestival && !nextFestival) ||
            (
                currentFestival &&
                nextFestival &&
                (currentFestival.名称 || '') === (nextFestival.名称 || '') &&
                (currentFestival.简介 || '') === (nextFestival.简介 || '') &&
                (currentFestival.效果 || '') === (nextFestival.效果 || '')
            )
        );

        if (sameFestival) return;
        设置环境(prev => ({
            ...prev,
            节日: nextFestival
        }));
    }, [环境?.时间, 环境?.节日, festivals, 设置环境]);

    useEffect(() => {
        const recoveredInitialTime = 补全缺失游戏初始时间(游戏初始时间, 历史记录, 记忆系统);
        if (!recoveredInitialTime) return;
        设置游戏初始时间(recoveredInitialTime);
    }, [历史记录, 游戏初始时间, 记忆系统, 设置游戏初始时间]);

    const 获取原始AI消息 = (rawText: string): string => (typeof rawText === 'string' ? rawText : '');
    const 计算回复耗时秒 = (startedAt: number, endedAt: number = Date.now()): number => {
        if (!Number.isFinite(startedAt) || startedAt <= 0) return 0;
        const elapsed = endedAt - startedAt;
        if (!Number.isFinite(elapsed) || elapsed <= 0) return 0;
        return Math.max(1, Math.round(elapsed / 1000));
    };
    const 估算消息Token = (
        messages: Array<{ role?: string; content?: string; name?: string }>,
        model?: string
    ): number => countOpenAIChatMessagesTokens(messages, model);
    const 估算AI输出Token = (rawText: string, model?: string): number => (
        countOpenAITextTokens(typeof rawText === 'string' ? rawText : '', model)
    );
    const 游戏时间转排序值 = (input?: string): number | null => {
        const canonical = normalizeCanonicalGameTime(input);
        if (!canonical) return null;
        const matched = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
        if (!matched) return null;
        return (
            Number(matched[1]) * 100000000 +
            Number(matched[2]) * 1000000 +
            Number(matched[3]) * 10000 +
            Number(matched[4]) * 100 +
            Number(matched[5])
        );
    };
    const 提取文本中的游戏时间列表 = (text?: string): string[] => {
        if (!text || typeof text !== 'string') return [];
        const matched = text.match(/\d{1,6}:\d{1,2}:\d{1,2}:\d{1,2}:\d{1,2}/g) || [];
        const deduped: string[] = [];
        matched.forEach((item) => {
            const canonical = normalizeCanonicalGameTime(item);
            if (canonical && !deduped.includes(canonical)) deduped.push(canonical);
        });
        return deduped;
    };
    const 当前时间已达到 = (currentTime?: string, targetTime?: string): boolean => {
        const currentSort = 游戏时间转排序值(currentTime);
        const targetSort = 游戏时间转排序值(targetTime);
        if (currentSort === null || targetSort === null) return false;
        return currentSort >= targetSort;
    };
    const 提取响应完整正文文本 = (response?: GameResponse): string => {
        const logs = Array.isArray(response?.logs) ? response.logs : [];
        return logs
            .map((item) => `${item?.sender || '旁白'}：${item?.text || ''}`.trim())
            .filter(Boolean)
            .join('\n')
            .trim();
    };
    type 最近正文回合结构 = {
        玩家输入: string;
        游戏时间: string;
        正文: string;
    };
    const 收集最近完整正文回合 = (params: {
        history: 聊天记录结构[];
        currentPlayerInput?: string;
        currentGameTime?: string;
        currentResponse?: GameResponse;
        maxTurns?: number;
    }): 最近正文回合结构[] => {
        const maxTurns = Math.max(1, Number(params.maxTurns) || 3);
        const collected: 最近正文回合结构[] = [];
        const pushTurn = (item: 最近正文回合结构) => {
            if (!item.正文.trim()) return;
            const signature = `${item.游戏时间}__${item.玩家输入}__${item.正文}`;
            if (collected.some((existing) => `${existing.游戏时间}__${existing.玩家输入}__${existing.正文}` === signature)) {
                return;
            }
            collected.push(item);
        };

        const currentBody = 提取响应完整正文文本(params.currentResponse);
        if (currentBody) {
            pushTurn({
                玩家输入: params.currentPlayerInput || '',
                游戏时间: params.currentGameTime || '',
                正文: currentBody
            });
        }

        const history = Array.isArray(params.history) ? params.history : [];
        for (let i = history.length - 1; i >= 0 && collected.length < maxTurns; i -= 1) {
            const item = history[i];
            if (item?.role !== 'assistant' || !item?.structuredResponse) continue;
            const body = 提取响应完整正文文本(item.structuredResponse);
            if (!body) continue;
            let playerInput = '';
            for (let j = i - 1; j >= 0; j -= 1) {
                if (history[j]?.role === 'user') {
                    playerInput = typeof history[j]?.content === 'string' ? history[j].content : '';
                    break;
                }
            }
            pushTurn({
                玩家输入: playerInput,
                游戏时间: item.gameTime || '',
                正文: body
            });
        }

        return collected.slice(0, maxTurns).reverse();
    };
    const 构建最近完整正文上下文 = (rounds: 最近正文回合结构[]): string => (
        (Array.isArray(rounds) ? rounds : [])
            .map((item, index) => [
                `【正文片段${index + 1}】`,
                item.游戏时间 ? `游戏时间：${item.游戏时间}` : '游戏时间：未知',
                item.玩家输入 ? `玩家输入：${item.玩家输入}` : '玩家输入：',
                '完整正文：',
                item.正文
            ].join('\n'))
            .join('\n\n')
            .trim()
    );
    const 去重文本数组 = (items: string[]): string[] => {
        const result: string[] = [];
        (Array.isArray(items) ? items : []).forEach((item) => {
            const text = typeof item === 'string' ? item.trim() : '';
            if (text && !result.includes(text)) result.push(text);
        });
        return result;
    };
    const 收集剧情规划时间触发原因 = (planLike?: 剧情规划结构, envLike?: 环境信息结构): string[] => {
        const currentTime = 环境时间转标准串(envLike);
        if (!currentTime) return [];
        const normalizedPlan = 规范化剧情规划状态(planLike);
        const reasons: string[] = [];
        (Array.isArray(normalizedPlan?.待触发事件) ? normalizedPlan.待触发事件 : []).forEach((item: any) => {
            const name = typeof item?.事件名 === 'string' ? item.事件名.trim() : '未命名事件';
            [item?.计划触发时间, item?.最早触发时间, item?.最晚触发时间].forEach((time) => {
                if (当前时间已达到(currentTime, time)) {
                    reasons.push(`剧情待触发事件「${name}」已到时间点 ${time}`);
                }
            });
        });
        (Array.isArray(normalizedPlan?.当前章任务) ? normalizedPlan.当前章任务 : []).forEach((item: any) => {
            const name = typeof item?.标题 === 'string' ? item.标题.trim() : '未命名任务';
            [item?.计划执行时间, item?.最早执行时间, item?.最晚执行时间].forEach((time) => {
                if (当前时间已达到(currentTime, time)) {
                    reasons.push(`剧情任务「${name}」已到执行时间 ${time}`);
                }
            });
        });
        return 去重文本数组(reasons);
    };
    const 收集女主规划时间触发原因 = (planLike?: 女主剧情规划结构, envLike?: 环境信息结构): string[] => {
        const currentTime = 环境时间转标准串(envLike);
        if (!currentTime) return [];
        const normalizedPlan = 规范化女主剧情规划状态(planLike);
        if (!normalizedPlan) return [];
        const reasons: string[] = [];
        (Array.isArray(normalizedPlan?.女主互动事件) ? normalizedPlan.女主互动事件 : []).forEach((item: any) => {
            const eventId = typeof item?.事件名 === 'string' ? item.事件名.trim() : '未知排期';
            const heroineName = typeof item?.女主姓名 === 'string' ? item.女主姓名.trim() : '未知女主';
            [item?.计划触发时间, item?.最早触发时间, item?.最晚触发时间].forEach((time) => {
                if (当前时间已达到(currentTime, time)) {
                    reasons.push(`女主互动事件「${heroineName}/${eventId}」已到时间点 ${time}`);
                }
            });
        });
        return 去重文本数组(reasons);
    };
    const 收集剧情正文命中原因 = (
        storyLike?: 剧情系统结构,
        planLike?: 剧情规划结构,
        latestBodyText?: string
    ): string[] => {
        const body = typeof latestBodyText === 'string' ? latestBodyText.trim() : '';
        if (!body) return [];
        const normalizedStory = 规范化剧情状态(storyLike);
        const normalizedPlan = 规范化剧情规划状态(planLike);
        const keywords = 去重文本数组([
            normalizedStory?.当前章节?.标题 || '',
            ...(Array.isArray(normalizedPlan?.待触发事件) ? normalizedPlan.待触发事件.map((item: any) => item?.事件名 || '') : []),
            ...(Array.isArray(normalizedPlan?.当前章任务) ? normalizedPlan.当前章任务.map((item: any) => item?.标题 || '') : [])
        ]).filter((item) => item.length >= 2);
        return keywords
            .filter((keyword) => body.includes(keyword))
            .map((keyword) => `最近正文命中剧情线索「${keyword}」`);
    };
    const 收集女主正文命中原因 = (planLike?: 女主剧情规划结构, latestBodyText?: string): string[] => {
        const body = typeof latestBodyText === 'string' ? latestBodyText.trim() : '';
        if (!body) return [];
        const normalizedPlan = 规范化女主剧情规划状态(planLike);
        if (!normalizedPlan) return [];
        const keywords = 去重文本数组([
            ...(Array.isArray(normalizedPlan?.女主条目) ? normalizedPlan.女主条目.map((item: any) => item?.女主姓名 || '') : [])
        ]).filter((item) => item.length >= 2);
        return keywords
            .filter((keyword) => body.includes(keyword))
            .map((keyword) => `最近正文命中女主线索「${keyword}」`);
    };
    const 过滤规划补丁命令 = (
        commands: TavernCommand[],
        allowedPrefixes: string[]
    ): TavernCommand[] => (
        (Array.isArray(commands) ? commands : [])
            .filter((cmd) => cmd && typeof cmd.key === 'string' && typeof cmd.action === 'string')
            .filter((cmd) => allowedPrefixes.some((prefix) => cmd.key === prefix || cmd.key.startsWith(`${prefix}.`) || cmd.key.startsWith(`${prefix}[`)))
    );
    const 提取原始报错详情 = (error: any): string => {
        const raw = error?.detail ?? error?.message ?? error ?? '未知错误';
        if (typeof raw === 'string') return raw;
        try {
            return JSON.stringify(raw, null, 2);
        } catch {
            return String(raw);
        }
    };
    const 格式化错误详情 = (error: any): string => {
        if (!error) return '未知错误';
        if (typeof error === 'string') return error;
        const lines: string[] = [];
        if (error?.name) lines.push(`Name: ${error.name}`);
        if (typeof error?.status === 'number') lines.push(`Status: ${error.status}`);
        if (typeof error?.message === 'string' && error.message.trim()) {
            lines.push(`Message: ${error.message}`);
        }
        const detail = error?.detail ?? error?.parseDetail;
        if (detail) {
            const detailText = typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2);
            lines.push('Detail:');
            lines.push(detailText);
        }
        if (lines.length > 0) return lines.join('\n');
        try {
            return JSON.stringify(error, null, 2);
        } catch {
            return String(error);
        }
    };
    const 提取解析失败原始信息 = (error: any): string => {
        if (!error) return '返回内容不符合标签协议';
        if (typeof error === 'string' && error.trim().length > 0) return error.trim();
        if (typeof error?.parseDetail === 'string' && error.parseDetail.trim().length > 0) {
            return error.parseDetail.trim();
        }
        if (typeof error?.message === 'string' && error.message.trim().length > 0) {
            return error.message.trim();
        }
        return '返回内容不符合标签协议';
    };

    const 构建记忆总结用户提示词 = (task: 记忆压缩任务结构): string => {
        const sourceLabel = task.来源层 === '短期' ? '短期记忆' : '中期记忆';
        const targetLabel = task.目标层 === '中期' ? '中期记忆' : '长期记忆';
        const lines = [
            `请将以下${sourceLabel}压缩为${targetLabel}。`,
            `时间范围：${task.起始时间} - ${task.结束时间}`,
            `条目数量：${task.批次条数}`,
            '输入条目如下：',
            ...task.批次.map((item, index) => `[${index + 1}] ${item}`),
            '再次强调：若无重要内容，输出空字符串。'
        ];
        return lines.join('\n');
    };

    const 清理记忆总结输出 = (rawText: string): string => {
        let text = (rawText || '').trim();
        if (!text) return '';
        text = text
            .replace(/^```(?:text|markdown)?\s*/i, '')
            .replace(/```$/i, '')
            .trim();
        if (!text) return '';
        if (/^(?:无|暂无|无重要内容|无需输出|空|空字符串|无重要事件)[。！!？?]*$/i.test(text)) {
            return '';
        }
        return text;
    };

    /**
     * 统一发起记忆总结请求：流式完成后校验结束标记，疑似被上游掐断则自动降级非流式重试一次。
     * 记忆总结输出通常只有几百字，非流式重试成本很低，远优于让玩家手动重来。
     */
    const 请求记忆总结文本 = async (
        summaryApi: 当前可用接口结构,
        systemPrompt: string,
        userPrompt: string,
        强制非流式: boolean
    ): Promise<string> => {
        const result = await 执行带完整性校验的请求({
            功能名: '记忆总结',
            强制非流式,
            // 记忆总结一旦应用就会**替换**原始记忆条目，半截草稿被误点应用是不可恢复的数据丢失。
            // 重试仍失败时抛错，由两条 catch 统一进入「清空草稿 + 错误提示 + review 可重试」状态。
            重试失败处置: '抛出错误',
            发起流式请求: (streamOptions) => textAIService.generateMemoryRecall(
                systemPrompt,
                userPrompt,
                summaryApi,
                undefined,
                streamOptions
            ),
            发起非流式请求: () => textAIService.generateMemoryRecall(systemPrompt, userPrompt, summaryApi),
            onFallback: (info) => {
                if (info.重试失败) {
                    console.warn('[记忆总结] 降级非流式重试仍失败，丢弃本次不完整草稿', info);
                    return;
                }
                recordDiagnosticLog('warn', ['记忆总结流式被上游掐断-降级非流式重试', {
                    sawDone: info.sawDone,
                    finishReason: info.finishReason,
                    已收到字符数: info.accumulatedLength
                }]);
                console.warn('[记忆总结] 流式输出疑似被上游中断，降级为非流式重新生成', info);
            }
        });
        return result.结果;
    };

    const handleStartMemorySummary = async (): Promise<void> => {
        if (!待处理记忆总结任务) return;
        const summaryApi = 获取记忆总结接口配置(apiConfig);
        if (!接口配置是否可用(summaryApi)) {
            set记忆总结错误('未配置可用接口，无法执行记忆总结。');
            set记忆总结阶段('review');
            return;
        }
        const task = 待处理记忆总结任务;
        set记忆总结阶段('processing');
        set记忆总结错误('');
        try {
            const 记忆总结非流式输出 = gameConfig?.启用非流式输出 || apiConfig.功能模型占位?.记忆总结非流式输出 === true;
            const raw = await 请求记忆总结文本(
                summaryApi,
                task.提示词模板,
                构建记忆总结用户提示词(task),
                记忆总结非流式输出
            );
            set记忆总结草稿(清理记忆总结输出(raw));
            set记忆总结阶段('review');
        } catch (error: any) {
            set记忆总结草稿('');
            set记忆总结错误(提取原始报错详情(error) || '记忆总结失败。');
            set记忆总结阶段('review');
        }
    };

    const handleCancelMemorySummary = () => {
        清空记忆总结流程({ 保留任务: true });
    };

    const handleBackToMemorySummaryRemind = () => {
        if (!待处理记忆总结任务) return;
        set记忆总结阶段('remind');
        set记忆总结错误('');
    };

    const handleUpdateMemorySummaryDraft = (nextDraft: string) => {
        set记忆总结草稿(nextDraft);
    };

    const handleStartManualMemorySummary = (
        来源层: '短期' | '中期',
        起始索引: number,
        结束索引: number
    ) => {
        const task = 构建手动记忆压缩任务(
            规范化记忆系统(记忆系统),
            规范化记忆配置(memoryConfig),
            来源层,
            起始索引,
            结束索引
        );
        if (!task) {
            return;
        }
        set待处理记忆总结任务(task);
        set记忆总结草稿('');
        set记忆总结错误('');
        set记忆总结阶段('remind');
    };

    const handleApplyMemorySummary = () => {
        if (!待处理记忆总结任务) return;
        const nextMemory = 应用记忆压缩结果(
            规范化记忆系统(记忆系统),
            待处理记忆总结任务,
            记忆总结草稿
        );
        set记忆总结阶段('idle');
        set记忆总结草稿('');
        set记忆总结错误('');
        const appliedMemory = 应用并同步记忆系统(nextMemory);
        void performAutoSave({ memory: appliedMemory });
    };

    const handleStartNpcMemorySummary = async (): Promise<void> => {
        const currentTask = 待处理NPC记忆总结队列[0];
        if (!currentTask) return;
        const summaryApi = 获取记忆总结接口配置(apiConfig);
        if (!接口配置是否可用(summaryApi)) {
            setNPC记忆总结错误('未配置可用接口，无法执行 NPC 记忆总结。');
            setNPC记忆总结阶段('review');
            return;
        }
        setNPC记忆总结阶段('processing');
        setNPC记忆总结错误('');
        try {
            const 记忆总结非流式输出 = gameConfig?.启用非流式输出 || apiConfig.功能模型占位?.记忆总结非流式输出 === true;
            const raw = await 请求记忆总结文本(
                summaryApi,
                currentTask.提示词模板,
                构建NPC记忆总结用户提示词(currentTask),
                记忆总结非流式输出
            );
            const cleaned = 清理记忆总结输出(raw);
            setNPC记忆总结草稿(cleaned || 构建NPC记忆总结回退文案(
                currentTask.批次.map((item) => {
                    const match = item.match(/^\[\d+\]\s+\[(.*?)\]\s+(.*)$/);
                    return {
                        时间: match?.[1] || '未知时间',
                        内容: match?.[2] || item
                    };
                })
            ));
            setNPC记忆总结阶段('review');
        } catch (error: any) {
            setNPC记忆总结草稿('');
            setNPC记忆总结错误(提取原始报错详情(error) || 'NPC 记忆总结失败。');
            setNPC记忆总结阶段('review');
        }
    };

    const handleCancelNpcMemorySummary = () => {
        // 关闭报错弹窗不等于问题已解决：队列和「上次失败原因」都要保留，
        // 否则玩家在「设置 → NPC管理」里看不到任何线索，也找不到再次触发的入口。
        setNPC记忆总结阶段('idle');
        setNPC记忆总结草稿('');
    };

    const handleBackToNpcMemorySummaryRemind = () => {
        if (!待处理NPC记忆总结队列[0]) return;
        setNPC记忆总结阶段('remind');
        setNPC记忆总结错误('');
    };

    const handleUpdateNpcMemorySummaryDraft = (nextDraft: string) => {
        setNPC记忆总结草稿(nextDraft);
    };

    const handleQueueManualNpcMemorySummary = (npcId: string) => {
        const targetNpc = (Array.isArray(社交) ? 社交 : []).find((npc) => npc?.id === npcId);
        if (!targetNpc) return;
        const manualTask = 构建NPC记忆总结任务(targetNpc, 'manual');
        if (!manualTask) return;
        set待处理NPC记忆总结队列((prev) => {
            const rest = prev.filter((item) => item.id !== manualTask.id);
            return [manualTask, ...rest];
        });
        setNPC记忆总结草稿('');
        setNPC记忆总结错误('');
        setNPC记忆总结阶段('remind');
    };

    const handleApplyNpcMemorySummary = () => {
        const currentTask = 待处理NPC记忆总结队列[0];
        if (!currentTask) return;
        const targetNpc = (Array.isArray(社交) ? 社交 : []).find((npc) => npc?.id === currentTask.npcId);
        if (!targetNpc) {
            刷新NPC记忆总结队列(Array.isArray(社交) ? 社交 : [], { 静默: true });
            清空NPC记忆总结流程({ 保留队列: true });
            return;
        }
        const candidate = currentTask.触发方式 === 'manual'
            ? 构建手动NPC记忆总结候选(targetNpc.记忆, memoryConfig)
            : 构建自动NPC记忆总结候选(targetNpc.记忆, memoryConfig);
        if (!candidate) {
            刷新NPC记忆总结队列(Array.isArray(社交) ? 社交 : [], { 静默: true });
            setNPC记忆总结阶段('idle');
            setNPC记忆总结草稿('');
            setNPC记忆总结错误('');
            return;
        }
        const nextNpc = 应用NPC记忆总结(targetNpc, candidate, NPC记忆总结草稿);
        const nextSocial = (Array.isArray(社交) ? 社交 : []).map((npc) => npc?.id === targetNpc.id ? nextNpc : npc);
        应用并同步社交列表(nextSocial);
        setNPC记忆总结阶段('idle');
        setNPC记忆总结草稿('');
        setNPC记忆总结错误('');
    };

    useEffect(() => {
        if (!待处理记忆总结任务) return;
        if (记忆总结阶段 !== 'remind') return;
        void handleStartMemorySummary();
    }, [待处理记忆总结任务, 记忆总结阶段]);

    useEffect(() => {
        if (!待处理记忆总结任务) return;
        if (记忆总结阶段 !== 'review') return;
        if (记忆总结错误) return;
        handleApplyMemorySummary();
    }, [待处理记忆总结任务, 记忆总结阶段, 记忆总结错误, 记忆总结草稿]);

    useEffect(() => {
        if (待处理记忆总结任务) return;
        if (!待处理NPC记忆总结队列[0]) return;
        if (NPC记忆总结阶段 !== 'remind') return;
        void handleStartNpcMemorySummary();
    }, [待处理记忆总结任务, 待处理NPC记忆总结队列, NPC记忆总结阶段]);

    useEffect(() => {
        if (待处理记忆总结任务) return;
        if (!待处理NPC记忆总结队列[0]) return;
        if (NPC记忆总结阶段 !== 'review') return;
        if (NPC记忆总结错误) return;
        handleApplyNpcMemorySummary();
    }, [待处理记忆总结任务, 待处理NPC记忆总结队列, NPC记忆总结阶段, NPC记忆总结错误, NPC记忆总结草稿]);

    const 构建标签解析选项 = (config: 游戏设置结构) => ({
        validateTagCompleteness: config?.启用标签检测完整性 === true,
        enableTagRepair: config?.启用标签修复 !== false,
        requireActionOptionsTag: config?.启用行动选项 !== false,
        validateDialogueFormat: config?.启用严格正文对白格式 !== false
    });

    const 追加系统消息 = (content: string, options?: { position?: 'tail' | 'after_last_turn' }) => {
        const text = (content || '').trim();
        if (!text) return;
        const position = options?.position || 'tail';
        const now = Date.now();
        const systemMsg: 聊天记录结构 = {
            role: 'system',
            content: text,
            timestamp: now
        };

        设置历史记录((prev) => {
            const history = Array.isArray(prev) ? [...prev] : [];
            if (position !== 'after_last_turn') {
                return [...history, systemMsg];
            }

            // 插入到“最近一个已完成回合（assistant structuredResponse）”的下方，避免落在玩家输入下方。
            let lastTurnIndex = -1;
            for (let i = history.length - 1; i >= 0; i -= 1) {
                const item = history[i];
                if (item?.role === 'assistant' && item?.structuredResponse) {
                    lastTurnIndex = i;
                    break;
                }
            }
            if (lastTurnIndex < 0) {
                return [...history, systemMsg];
            }

            // 放在该回合之后、下一条 user 消息之前。
            let insertAt = lastTurnIndex + 1;
            while (insertAt < history.length && history[insertAt]?.role !== 'user') {
                insertAt += 1;
            }
            history.splice(insertAt, 0, systemMsg);
            return history;
        });
    };

    const 获取场景图历史上限 = (): number => (
        规范化图片管理设置(imageManagerConfigRef.current || imageManagerConfig || 默认图片管理设置).场景图历史上限
    );

    const {
        加载场景图片档案,
        写入场景图片档案,
        应用场景图片为壁纸,
        清除场景壁纸,
        设置常驻壁纸,
        清除常驻壁纸,
        应用常驻壁纸为背景,
        删除场景图片记录,
        清空场景图片历史,
        保存场景图片本地副本
    } = 创建场景图片档案工作流({
        获取场景图历史上限,
        读取场景图片档案设置: () => dbService.读取设置(设置键.场景图片档案),
        保存场景图片档案设置: (archive) => dbService.保存设置(设置键.场景图片档案, archive),
        同步场景图片档案: (archive) => {
            场景图片档案Ref.current = archive;
            set场景图片档案(archive);
        },
        获取当前场景图片档案: () => 场景图片档案Ref.current || {},
        清理未引用图片资源: dbService.清理未引用图片资源,
        获取当前视觉设置: () => visualConfigRef.current || visualConfig,
        应用视觉设置到状态,
        深拷贝,
        加载图片AI服务
    });

    const {
        loadBuiltinPromptEntries,
        loadWorldbooks,
        loadWorldbookPresetGroups,
        saveSettings,
        saveBuiltinPromptEntries,
        saveWorldbooks,
        saveWorldbookPresetGroups,
        saveVisualSettings,
        saveImageManagerSettings,
        updateApiConfig,
        saveArtistPreset,
        deleteArtistPreset,
        saveModelConverterPreset,
        deleteModelConverterPreset,
        setModelConverterPresetEnabled,
        savePromptConverterPreset,
        deletePromptConverterPreset,
        exportPresets,
        importPresets,
        saveGameSettings,
        saveMemorySettings,
        updatePrompts,
        updateFestivals
    } = 创建设置持久化工作流({
        获取接口配置: () => apiConfigRef.current,
        同步接口配置: (config) => {
            apiConfigRef.current = config;
            setApiConfig(config);
            const feature = (config as any)?.功能模型占位;
            const registryUrl = feature?.图片后端注册表地址;
            const registryConnectToken = feature?.图片后端自动连接口令;
            if (registryUrl || registryConnectToken) {
                刷新已发现ComfyUI后端缓存(registryUrl, registryConnectToken).then((backends) => {
                    if (!backends?.length) return;
                    const normalizeUrl = (value: unknown) => String(value || '').trim().replace(/\/+$/, '');
                    const bestUrl = normalizeUrl(backends[0]?.url);
                    if (!bestUrl) return;
                    const cur = apiConfigRef.current as any;
                    const f = cur?.功能模型占位;
                    if (!f) return;
                    const isCnbUrl = (value: string) => /\.cnb\.run(?:[/:]|$)/i.test(value);
                    let nextFeature = f;
                    const syncComfyDiscoveredUrl = (
                        enabled: boolean,
                        backendType: unknown,
                        idKey: string,
                        urlKey: string
                    ) => {
                        if (!enabled || backendType !== 'comfyui') return;
                        const currentUrl = normalizeUrl(nextFeature?.[urlKey]);
                        const selectedId = String(nextFeature?.[idKey] || '').trim();
                        const matched = selectedId ? backends.find((item) => item.id === selectedId) : null;
                        const nextUrl = normalizeUrl(matched?.url || (!currentUrl || isCnbUrl(currentUrl) ? bestUrl : ''));
                        if (!nextUrl || nextUrl === currentUrl) return;
                        nextFeature = {
                            ...nextFeature,
                            [urlKey]: nextUrl,
                            ...(matched?.id ? { [idKey]: matched.id } : {})
                        };
                    };

                    syncComfyDiscoveredUrl(true, f.文生图后端类型, '当前图片后端发现ID', '文生图模型API地址');
                    syncComfyDiscoveredUrl(Boolean(f.场景生图独立接口启用), f.场景生图后端类型, '当前场景图片后端发现ID', '场景生图模型API地址');
                    syncComfyDiscoveredUrl(Boolean(f.NSFW生图独立接口启用), f.NSFW生图后端类型, '当前NSFW图片后端发现ID', 'NSFW生图模型API地址');

                    if (nextFeature !== f) {
                        const next = { ...cur, 功能模型占位: nextFeature };
                        apiConfigRef.current = next;
                        setApiConfig(next);
                        dbService.保存设置(设置键.API配置, next).catch(() => {});
                    }
                }).catch(() => {});
            }
            清空NPC生图等待队列();
        },
        设置内置提示词列表: set内置提示词列表,
        设置世界书列表: set世界书列表,
        设置世界书预设组列表: set世界书预设组列表,
        应用视觉设置到状态,
        应用图片管理设置到状态,
        获取当前场景图片档案: () => 场景图片档案Ref.current || {},
        同步场景图片档案: (archive) => {
            场景图片档案Ref.current = archive;
            set场景图片档案(archive);
        },
        获取场景图历史上限,
        设置游戏设置: setGameConfig,
        设置记忆配置: setMemoryConfig,
        设置提示词池: setPrompts,
        设置节日列表: setFestivals
    });

    useEffect(() => {
        void 加载场景图片档案();
    }, []);

    useEffect(() => {
        void loadBuiltinPromptEntries();
    }, []);

    useEffect(() => {
        void loadWorldbooks();
    }, []);

    useEffect(() => {
        void loadWorldbookPresetGroups();
    }, []);

    const 场景模式已开启 = (): boolean => {
        const feature = apiConfig?.功能模型占位 as any;
        return Boolean(
            feature?.文生图功能启用
            && feature?.场景生图启用
        );
    };

    const 创建场景生图任务 = (params: {
        source: 生图任务来源类型;
        modelName: string;
        画风?: 当前可用接口结构['画风'];
        画师串?: string;
        来源回合?: number;
        摘要?: string;
    }): 场景生图任务记录 => ({
        id: `scene_image_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        目标类型: 'scene',
        来源: params.source,
        状态: 'queued',
        创建时间: Date.now(),
        使用模型: params.modelName,
        构图: '场景',
        画风: params.画风,
        画师串: params.画师串,
        进度阶段: 'queued',
        进度文本: '任务已入队，等待生成场景壁纸。',
        来源回合: params.来源回合,
        摘要: params.摘要,
        已应用为壁纸: false
    });

    const 追加场景生图任务 = (task: 场景生图任务记录) => {
        set场景生图任务队列(prev => [task, ...(Array.isArray(prev) ? prev : [])].slice(0, 100));
    };

    const 更新场景生图任务 = (taskId: string, updater: (task: 场景生图任务记录) => 场景生图任务记录) => {
        set场景生图任务队列(prev => (Array.isArray(prev) ? prev : []).map((task) => (
            task.id === taskId ? updater(task) : task
        )));
    };

    const 删除场景生图任务 = (taskId: string) => {
        if (!taskId) return;
        set场景生图任务队列(prev => (Array.isArray(prev) ? prev : []).filter((task) => task?.id !== taskId));
    };

    const 清空场景生图任务队列 = (mode: 'all' | 'completed' = 'all') => {
        set场景生图任务队列(prev => {
            const baseList = Array.isArray(prev) ? prev : [];
            if (mode === 'all') return [];
            return baseList.filter((task) => task?.状态 === 'queued' || task?.状态 === 'running');
        });
    };

    const 清空物品图片历史 = () => {
        设置角色(prev => {
            if (!prev) return prev;
            const next = { ...prev };
            if (Array.isArray(next.物品列表)) {
                next.物品列表 = next.物品列表.map((item: any) => {
                    if (!item?.图片档案) return item;
                    return { ...item, 图片档案: { ...item.图片档案, 生图历史: [] } };
                });
            }
            return next;
        });
    };

    const 获取NPC唯一标识 = (npc: any, index?: number): string => {
        const id = typeof npc?.id === 'string' ? npc.id.trim() : '';
        if (id) return `id:${id}`;
        const name = typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '';
        if (name) return `name:${name}`;
        return `index:${index ?? -1}`;
    };

    const 读取香闺秘档部位描述字段 = (part: 香闺秘档部位类型): '胸部描述' | '小穴描述' | '屁穴描述' | '肉棒描述' => {
        if (part === '胸部') return '胸部描述';
        if (part === '小穴') return '小穴描述';
        if (part === '肉棒') return '肉棒描述';
        return '屁穴描述';
    };

    const 补齐NPC香闺秘档部位描述 = async (
        npc: any,
        part: 香闺秘档部位类型,
        context: { npcKey: string; taskSource: 生图任务来源类型; baseData: any; 描述字段: string }
    ): Promise<Record<string, string>> => {
        const field = 读取香闺秘档部位描述字段(part);
        const existing = typeof npc?.[field] === 'string' ? npc[field].trim() : '';
        if (existing) return { [field]: existing };
        const mainApi = 获取主剧情接口配置(apiConfigRef.current);
        if (!接口配置是否可用(mainApi)) {
            recordDiagnosticLog('warn', '[NPC私密部位生图链路] 部位描述为空但主剧情接口不可用，无法自动补齐', {
                npcKey: context.npcKey,
                part,
                taskSource: context.taskSource
            });
            return {};
        }
        const result = await textAIService.generateNpcSecretPartDescriptionPatch({
            npc,
            part,
            baseData: context.baseData
        }, mainApi!, 生图存档AbortControllerRef.current.signal);
        const value = typeof result.patch?.[field] === 'string' ? result.patch[field].trim() : '';
        if (!value) return {};
        const targetName = typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '';
        同步设置社交((prev: any[]) => {
            const nextList = (Array.isArray(prev) ? prev : []).map((item: any, index: number) => {
                const itemKey = 获取NPC唯一标识(item, index);
                const itemName = typeof item?.姓名 === 'string' ? item.姓名.trim() : '';
                if (itemKey !== context.npcKey && (!targetName || itemName !== targetName)) return item;
                return {
                    ...item,
                    [field]: value
                };
            });
            return 规范化社交列表安全(nextList, { 合并同名: false });
        });
        recordDiagnosticLog('info', '[NPC私密部位生图链路] 已自动补齐并写回部位描述', {
            npcKey: context.npcKey,
            part,
            field,
            descriptionLength: value.length
        });
        return { [field]: value };
    };

    const {
        更新NPC最近生图结果,
        写入NPC图片历史记录,
        更新NPC香闺秘档部位结果,
        写入NPC香闺秘档部位记录,
        获取生图阶段中文,
        创建NPC生图任务,
        追加NPC生图任务,
        更新NPC生图任务,
        删除NPC生图任务,
        清空NPC生图任务队列,
        删除NPC图片记录,
        清空NPC图片历史,
        选择NPC头像图片,
        清除NPC头像图片,
        选择NPC立绘图片,
        清除NPC立绘图片,
        选择NPC背景图片,
        清除NPC背景图片,
        保存NPC图片本地副本
    } = 创建NPC图片状态工作流({
        设置社交: 同步设置社交,
        规范化社交列表: 规范化社交列表安全,
        执行社交自动存档: (socialSnapshot) => {
            void performAutoSave({ social: socialSnapshot, history: 历史记录 });
        },
        获取社交列表: () => 社交Ref.current,
        获取NPC唯一标识,
        设置NPC生图任务队列: setNPC生图任务队列,
        加载图片AI服务
    });

    // [拆分] 文生图配置解析为纯函数（utils/imageFeatureConfig.ts），便于单测。
    // [修复] 总开关必须严格等于 文生图功能启用。旧版本 OR 上 NPC/物品/场景自动任务
    // 开关，导致玩家关掉总开关但子开关还在时，总开关仍为 true、自动生图照常被触发并报错
    // （玩家反馈）。总开关就是总开关——只有它自己决定全局文生图是否启用。
    const 读取文生图功能配置 = () => 解析文生图功能配置(apiConfig);
    const NPC符合自动生图条件 = (npc: any): boolean => {
        const config = 读取文生图功能配置();
        if (!config.总开关 || !config.NPC开关) return false;
        if (npc?.是否玩家本人 === true || npc?.来源 === '玩家门派.重要成员.玩家本人') return false;
        if (npc?.自动生图禁用 === true) return false;
        if (config.性别筛选 !== '全部') {
            const gender = typeof npc?.性别 === 'string' ? npc.性别.trim() : '';
            if (gender !== config.性别筛选) return false;
        }
        if (config.重要性筛选 === '仅重要' && npc?.是否主要角色 !== true) {
            return false;
        }
        return true;
    };

    const 提取新增NPC列表 = (beforeList: any[], afterList: any[]): any[] => {
        const beforeIdentitySet = new Set(
            (Array.isArray(beforeList) ? beforeList : []).map((npc) => {
                const id = typeof npc?.id === 'string' ? npc.id.trim() : '';
                const name = typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '';
                return `${id}::${name}`;
            })
        );
        return (Array.isArray(afterList) ? afterList : []).filter((npc, index) => {
            const id = typeof npc?.id === 'string' ? npc.id.trim() : '';
            const name = typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '';
            const identity = `${id}::${name}`;
            if (id || name) {
                return !beforeIdentitySet.has(identity);
            }
            return !Array.isArray(beforeList) || index >= beforeList.length;
        });
    };

    useEffect(() => {
        if (!后台手动生图监控Ref.current.length) return;
        const pendingMonitors = 后台手动生图监控Ref.current.filter((monitor) => {
            const matchedTask = (Array.isArray(NPC生图任务队列) ? NPC生图任务队列 : []).find((task) => (
                (task?.NPC标识 === monitor.npcId || task?.NPC标识 === `id:${monitor.npcId}`)
                && (task?.来源 === 'manual' || task?.来源 === 'retry')
                && (task?.创建时间 || 0) >= monitor.since
            ));
            if (!matchedTask || (matchedTask.状态 !== 'success' && matchedTask.状态 !== 'failed')) {
                return true;
            }
            if (已提示后台生图任务Ref.current.has(matchedTask.id)) {
                return false;
            }
            已提示后台生图任务Ref.current.add(matchedTask.id);
            推送右下角提示({
                title: matchedTask.状态 === 'success' ? '手动生图完成' : '手动生图失败',
                message: matchedTask.状态 === 'success'
                    ? `${monitor.npcName}的${monitor.构图}已生成完成。`
                    : `${monitor.npcName}的${monitor.构图}生成失败：${matchedTask.错误信息 || '未知错误'}`,
                tone: matchedTask.状态 === 'success' ? 'success' : 'error',
                previewUrl: matchedTask.状态 === 'success' ? 获取图片展示地址(matchedTask) : undefined
            });
            return false;
        });
        后台手动生图监控Ref.current = pendingMonitors;
    }, [NPC生图任务队列]);

    useEffect(() => {
        if (!后台私密生图监控Ref.current.length) return;
        const pendingMonitors = 后台私密生图监控Ref.current.filter((monitor) => {
            const matchedTask = (Array.isArray(NPC生图任务队列) ? NPC生图任务队列 : []).find((task) => (
                (task?.NPC标识 === monitor.npcId || task?.NPC标识 === `id:${monitor.npcId}`)
                && task?.来源 === 'manual'
                && task?.构图 === '部位特写'
                && task?.部位 === monitor.部位
                && (task?.创建时间 || 0) >= monitor.since
            ));
            if (!matchedTask || (matchedTask.状态 !== 'success' && matchedTask.状态 !== 'failed')) {
                return true;
            }
            if (已提示后台私密生图任务Ref.current.has(matchedTask.id)) {
                return false;
            }
            已提示后台私密生图任务Ref.current.add(matchedTask.id);
            推送右下角提示({
                title: matchedTask.状态 === 'success' ? '私密特写完成' : '私密特写失败',
                message: matchedTask.状态 === 'success'
                    ? `${monitor.npcName}的${monitor.部位}特写已生成完成。`
                    : `${monitor.npcName}的${monitor.部位}特写生成失败：${matchedTask.错误信息 || '未知错误'}`,
                tone: matchedTask.状态 === 'success' ? 'success' : 'error',
                previewUrl: matchedTask.状态 === 'success' ? 获取图片展示地址(matchedTask) : undefined
            });
            return false;
        });
        后台私密生图监控Ref.current = pendingMonitors;
    }, [NPC生图任务队列]);

    useEffect(() => {
        if (!后台场景生图监控Ref.current.length) return;
        const pendingMonitors = 后台场景生图监控Ref.current.filter((monitor) => {
            const matchedTask = (Array.isArray(场景生图任务队列) ? 场景生图任务队列 : []).find((task) => (
                task?.来源 === 'manual'
                && (task?.创建时间 || 0) >= monitor.since
            ));
            if (!matchedTask || (matchedTask.状态 !== 'success' && matchedTask.状态 !== 'failed')) {
                return true;
            }
            if (已提示后台场景生图任务Ref.current.has(matchedTask.id)) {
                return false;
            }
            已提示后台场景生图任务Ref.current.add(matchedTask.id);
            推送右下角提示({
                title: matchedTask.状态 === 'success' ? '场景生图完成' : '场景生图失败',
                message: matchedTask.状态 === 'success'
                    ? `${monitor.摘要 || '当前正文场景'}已生成完成。`
                    : `${monitor.摘要 || '当前正文场景'}生成失败：${matchedTask.错误信息 || '未知错误'}`,
                tone: matchedTask.状态 === 'success' ? 'success' : 'error',
                previewUrl: matchedTask.状态 === 'success' ? 获取图片展示地址(matchedTask) : undefined
            });
            return false;
        });
        后台场景生图监控Ref.current = pendingMonitors;
    }, [场景生图任务队列]);

    const 读取修炼体系开关 = (): boolean => gameConfig?.启用修炼体系 !== false;

    const 构建文生图额外要求 = (extra?: string): string => {
        const runtimeGameConfig = 规范化游戏设置(gameConfig);
        const runtimeImageExtraPrompt = 构建文生图运行时额外提示词(runtimeGameConfig.额外提示词 || '', runtimeGameConfig);
        const topicImageGuidance = 构建题材生图额外要求(开局配置?.题材模式, 开局配置?.modeRuntimeProfile);
        return [(extra || '').trim(), runtimeImageExtraPrompt, topicImageGuidance].filter(Boolean).join('\n\n').trim();
    };
    const {
        触发场景自动生图,
        生成场景壁纸
    } = 创建场景生图触发工作流({
        获取环境: () => 环境,
        获取角色: () => 角色,
        获取社交列表: () => 社交Ref.current,
        获取历史记录: () => 历史记录,
        获取接口配置: () => apiConfig,
        规范化环境信息,
        深拷贝,
        环境时间转标准串,
        构建完整地点文本,
        修炼体系已启用: 读取修炼体系开关,
        提取NPC生图基础数据: (npc) => 提取NPC生图基础数据(npc, {
            cultivationSystemEnabled: 读取修炼体系开关(),
            openingConfig: 开局配置
        }),
        读取文生图功能配置,
        场景模式已开启,
        构建文生图额外要求,
        加载场景生图工作流,
        获取场景文生图接口配置,
        获取生图词组转化器接口配置,
        获取生图画师串预设,
        获取当前PNG画风预设: (presetId?: string) => 获取当前PNG画风预设摘要(presetId, 'scene'),
        获取场景角色锚点: (...args) => 提取场景角色锚点(...args),
        获取词组转化器预设提示词,
        接口配置是否可用,
        创建场景生图任务,
        生成场景生图记录ID,
        追加场景生图任务,
        更新场景生图任务,
        更新场景图片档案: 写入场景图片档案,
        应用场景图片为壁纸,
        获取当前自动应用任务ID: () => 场景生图自动应用任务Ref.current,
        设置当前自动应用任务ID: (requestId) => {
            场景生图自动应用任务Ref.current = requestId;
        },
        获取当前生图存档作用域: () => 生图存档作用域Ref.current,
        生图存档作用域仍然有效: (scope) => Boolean(scope) && scope === 生图存档作用域Ref.current,
        获取生图AbortSignal: () => 生图存档AbortControllerRef.current.signal,
        记录后台场景监控: (item) => {
            后台场景生图监控Ref.current.push(item);
        },
        推送右下角提示
    });

    const 序列化变量校准命令 = (cmd: any): string => {
        const action = typeof cmd?.action === 'string' ? cmd.action : 'set';
        const key = typeof cmd?.key === 'string' ? cmd.key : '';
        if (action === 'delete') return `delete ${key}`;
        try {
            return `${action} ${key} = ${JSON.stringify(cmd?.value ?? null)}`;
        } catch {
            return `${action} ${key} = ${String(cmd?.value ?? null)}`;
        }
    };

    const 提取响应正文文本 = (response: any): string => {
        const logs = Array.isArray(response?.logs) ? response.logs : [];
        const lines = logs
            .map((log: any) => {
                const sender = typeof log?.sender === 'string' ? log.sender.trim() : '旁白';
                const text = typeof log?.text === 'string' ? log.text.trim() : '';
                return text ? `【${sender}】${text}` : '';
            })
            .filter(Boolean);
        return lines.join('\n');
    };

    const 清空变量生成上下文缓存 = () => {
        最近变量生成上下文Ref.current = [];
    };

    const 记录变量生成上下文 = (params: { playerInput: string; response: any }) => {
        const response = params.response;
        if (!response || typeof response !== 'object') return;
        const 正文 = 提取响应正文文本(response);
        const 本回合命令 = Array.isArray(response?.tavern_commands)
            ? response.tavern_commands.map(序列化变量校准命令).filter(Boolean)
            : [];
        const 校准说明 = Array.isArray(response?.variable_calibration_report)
            ? response.variable_calibration_report.map((entry: any) => (typeof entry === 'string' ? entry.trim() : '')).filter(Boolean)
            : [];
        const 校准补充命令 = Array.isArray(response?.variable_calibration_commands)
            ? response.variable_calibration_commands.map(序列化变量校准命令).filter(Boolean)
            : [];
        const 校准命令 = [...校准补充命令].filter(Boolean);
        if (!(params.playerInput || '').trim() && !正文 && 本回合命令.length <= 0 && 校准说明.length <= 0 && 校准命令.length <= 0) {
            return;
        }
        const entry: 变量生成上下文缓存项 = {
            回合: 最近变量生成上下文Ref.current.length + 1,
            玩家输入: (params.playerInput || '').trim(),
            正文,
            本回合命令,
            校准说明,
            校准命令
        };
        最近变量生成上下文Ref.current = [...最近变量生成上下文Ref.current, entry].slice(-2);
    };

    const 收集最近变量生成上下文 = (history: any[], limit = 2) => {
        if (最近变量生成上下文Ref.current.length > 0) {
            const safeLimit = Math.max(0, Math.min(3, limit));
            return 最近变量生成上下文Ref.current.slice(-safeLimit).map((item) => 深拷贝(item));
        }
        const safeLimit = Math.max(0, Math.min(3, limit));
        if (safeLimit <= 0 || !Array.isArray(history)) return [];
        let assistantTurn = 0;
        let latestUserInput = '';
        const records: Array<{
            回合: number;
            玩家输入: string;
            正文: string;
            本回合命令: string[];
            校准说明: string[];
            校准命令: string[];
        }> = [];
        history.forEach((item) => {
            if (item?.role === 'user') {
                latestUserInput = typeof item?.content === 'string' ? item.content.trim() : '';
                return;
            }
            if (item?.role !== 'assistant' || !item?.structuredResponse) return;
            assistantTurn += 1;
            const response = item.structuredResponse;
            const 校准说明 = Array.isArray(response?.variable_calibration_report)
                ? response.variable_calibration_report.map((entry: any) => (typeof entry === 'string' ? entry.trim() : '')).filter(Boolean)
                : [];
            const 校准补充命令 = Array.isArray(response?.variable_calibration_commands)
                ? response.variable_calibration_commands.map(序列化变量校准命令).filter(Boolean)
                : [];
            const 校准命令 = [...校准补充命令].filter(Boolean);
            const 本回合命令 = Array.isArray(response?.tavern_commands)
                ? response.tavern_commands.map(序列化变量校准命令).filter(Boolean)
                : [];
            const 正文 = 提取响应正文文本(response);
            if (!latestUserInput && !正文 && 本回合命令.length <= 0 && 校准说明.length <= 0 && 校准命令.length <= 0) return;
            records.push({
                回合: assistantTurn,
                玩家输入: latestUserInput,
                正文,
                本回合命令,
                校准说明,
                校准命令
            });
        });
        return records.slice(-safeLimit);
    };

    const 自动角色锚点已启用 = (): boolean => (
        规范化接口设置(apiConfigRef.current).功能模型占位.自动角色锚点启用 !== false
    );

    const 解析NPC当前视觉年龄 = (npc: any) => {
        const baseData = 提取NPC生图基础数据附带私密描述(npc, {
            cultivationSystemEnabled: 读取修炼体系开关(),
            openingConfig: 开局配置
        });
        return 解析视觉年龄({
            openingConfig: 开局配置,
            actualAge: npc?.年龄,
            explicitVisualAge: baseData?.外观年龄,
            topicMode: baseData?.题材模式,
            realmLevel: baseData?.境界层级 ?? npc?.境界层级,
            realmText: baseData?.境界 ?? npc?.境界,
            identity: baseData?.身份 ?? npc?.身份,
            appearance: baseData?.外貌 ?? npc?.外貌描写 ?? npc?.外貌,
            body: baseData?.身材 ?? npc?.身材描写 ?? npc?.身材,
            clothing: baseData?.衣着 ?? npc?.衣着风格 ?? npc?.衣着,
            // 视觉年龄约束 是上一轮解析产出的指令文本，不作为年龄判断输入（避免回灌误判 elderly）
            bio: [baseData?.简介, baseData?.核心性格特征, baseData?.性格].filter(Boolean).join('；'),
            race: (npc as any)?.种族,
            species: (npc as any)?.血统,
            additionalTexts: [npc?.灵根, npc?.灵根资质, npc?.男娘设定, npc?.扶她设定, npc?.性转记录]
        });
    };

    const 确保NPC生图前角色锚点 = async (npc: any) => {
        if (!自动角色锚点已启用()) return;
        const npcId = typeof npc?.id === 'string' ? npc.id.trim() : '';
        const existingAnchor = npcId ? 按NPC读取角色锚点(npcId) : null;
        const 需要刷新锚点 = existingAnchor
            ? 自动角色锚点视觉年龄是否过期(existingAnchor, 解析NPC当前视觉年龄(npc))
            : true;
        if (!npcId || (!需要刷新锚点 && existingAnchor) || 角色锚点补全进行中Ref.current.has(npcId)) return;
        角色锚点补全进行中Ref.current.add(npcId);
        try {
            const 锚点等待上限 = 20_000;
            await Promise.race([
                提取角色锚点(npcId, { 名称: typeof npc?.姓名 === 'string' ? npc.姓名.trim() : '' }),
                new Promise((_, reject) => {
                    window.setTimeout(() => reject(new Error('角色锚点提取超时，已跳过前置锚点继续生图。')), 锚点等待上限);
                })
            ]);
        } catch (error) {
            console.warn('生图前置角色锚点提取失败，继续使用基础资料生图', npcId, error);
        } finally {
            角色锚点补全进行中Ref.current.delete(npcId);
        }
    };

    const 执行单个NPC生图 = async (npc: any, options?: { force?: boolean; source?: 生图任务来源类型; 构图?: '头像' | '半身' | '立绘'; 画风?: 当前可用接口结构['画风']; 画师串?: string; 画师串预设ID?: string; PNG画风预设ID?: string; 额外要求?: string; 尺寸?: string }) => {
        await 确保NPC生图前角色锚点(npc);
        const { 执行NPC生图工作流 } = await 加载NPC生图工作流();
        return 执行NPC生图工作流(npc, {
            ...options,
            signal: 生图存档AbortControllerRef.current.signal,
            额外要求: 构建文生图额外要求(options?.额外要求)
        }, {
            apiConfig,
            获取NPC唯一标识,
            获取社交列表: () => 社交Ref.current,
            获取文生图接口配置,
            获取生图词组转化器接口配置,
            获取生图画师串预设,
            获取当前PNG画风预设: (presetId?: string) => 获取当前PNG画风预设摘要(presetId, 'npc'),
            获取NPC角色锚点: (npcId: string) => {
                const anchor = 按NPC读取角色锚点(npcId);
                // “生成时默认附加”关闭时：NPC 单图（含自动/手动）不应自动注入锚点。
                if (!anchor || anchor.生成时默认附加 !== true) return null;
                return anchor;
            },
            获取词组转化器预设提示词,
            接口配置是否可用,
            读取文生图功能配置,
            NPC符合自动生图条件,
            NPC生图进行中集合: NPC生图进行中Ref.current,
            提取NPC生图基础数据: (targetNpc) => 提取NPC生图基础数据附带私密描述(targetNpc, {
                cultivationSystemEnabled: 读取修炼体系开关(),
                openingConfig: 开局配置
            }),
            创建NPC生图任务,
            生成NPC生图记录ID,
            追加NPC生图任务,
            更新NPC生图任务,
            更新NPC最近生图结果
        });
    };

    const 执行NPC香闺秘档部位生图 = async (
        npc: any,
        part: 香闺秘档部位类型,
        options?: { source?: 生图任务来源类型; 画风?: 当前可用接口结构['画风']; 画师串?: string; 画师串预设ID?: string; PNG画风预设ID?: string; 额外要求?: string; 尺寸?: string }
    ) => {
        if ((part === '肉棒' || (part === '屁穴' && NPC是否男性或男娘(npc))) && !男娘NSFW内容已启用()) {
            throw new Error('男娘 / 扶她相关 NSFW 内容未启用，已阻止男性/男娘/扶她私密特写生成。');
        }
        await 确保NPC生图前角色锚点(npc);
        const { 执行NPC香闺秘档部位生图工作流 } = await 加载NPC香闺秘档生图工作流();
        return 执行NPC香闺秘档部位生图工作流(npc, part, {
            ...options,
            signal: 生图存档AbortControllerRef.current.signal,
            额外要求: 构建文生图额外要求(options?.额外要求)
        }, {
            apiConfig,
            获取NPC唯一标识,
            获取文生图接口配置: 获取NSFW文生图接口配置,
            获取生图词组转化器接口配置,
            获取生图画师串预设,
            获取当前PNG画风预设: (presetId?: string) => 获取当前PNG画风预设摘要(presetId, 'npc'),
            获取NPC角色锚点: 按NPC读取角色锚点,
            获取词组转化器预设提示词,
            接口配置是否可用,
            读取文生图功能配置,
            NPC私密部位生图进行中集合: NPC香闺秘档生图进行中Ref.current,
            提取NPC香闺秘档部位生图数据: (targetNpc, targetPart) => 提取NPC香闺秘档部位生图数据(targetNpc, targetPart, {
                cultivationSystemEnabled: 读取修炼体系开关(),
                openingConfig: 开局配置
            }),
            补齐NPC香闺秘档部位描述,
            创建NPC生图任务,
            生成NPC生图记录ID,
            追加NPC生图任务,
            更新NPC生图任务,
            写入NPC图片历史记录,
            更新NPC香闺秘档部位结果,
            写入NPC香闺秘档部位记录
        });
    };

    const 读取NPC图片记录列表 = (npc: any): any[] => {
        if (!npc || typeof npc !== 'object') return [];
        const archive = npc?.图片档案;
        const history = Array.isArray(archive?.生图历史) ? archive.生图历史.filter((item: any) => item && typeof item === 'object') : [];
        const recent = archive?.最近生图结果 && typeof archive.最近生图结果 === 'object'
            ? archive.最近生图结果
            : (npc?.最近生图结果 && typeof npc.最近生图结果 === 'object' ? npc.最近生图结果 : undefined);
        const merged = recent ? [recent, ...history] : history;
        return merged.filter((item: any, index: number, list: any[]) => {
            const itemId = typeof item?.id === 'string' ? item.id.trim() : '';
            return !itemId || list.findIndex((candidate: any) => candidate?.id === itemId) === index;
        });
    };

    const NPC是否已有成功构图 = (npc: any, 构图列表: Array<'头像' | '半身' | '立绘'>): boolean => {
        const allowed = new Set(构图列表);
        const hasSuccessfulHistory = 读取NPC图片记录列表(npc).some((item: any) => (
            item?.状态 === 'success'
            && typeof item?.构图 === 'string'
            && allowed.has(item.构图)
            && 图片资源记录含可恢复地址(item)
        ));
        if (hasSuccessfulHistory) return true;

        if (allowed.has('头像')) {
            const avatarUrl = typeof npc?.头像图片URL === 'string' ? npc.头像图片URL.trim() : '';
            if (avatarUrl) {
                return true;
            }
        }

        return false;
    };

    const 读取NPC最近成功头像记录 = (npc: any): any | null => {
        const records = 读取NPC图片记录列表(npc);
        return records.find((item: any) => (
            item?.状态 === 'success'
            && item?.构图 === '头像'
            && 图片资源记录含可恢复地址(item)
        )) || null;
    };

    const 读取NPC最近成功构图记录 = (npc: any, 构图: '头像' | '半身' | '立绘'): any | null => {
        const records = 读取NPC图片记录列表(npc);
        return records.find((item: any) => (
            item?.状态 === 'success'
            && item?.构图 === 构图
            && 图片资源记录含可恢复地址(item)
        )) || null;
    };

    const 读取NPC文本字段 = (npc: any, key: string): string => {
        const value = npc?.[key];
        if (typeof value === 'string') return value.trim();
        if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
        return '';
    };

    const 显式NPC生图性别集合 = new Set(['男', '女', '男娘', '扶她']);

    const NPC生图性别是否显式 = (value: string): boolean => 显式NPC生图性别集合.has(value);

    const 读取NPC需性别补正构图列表 = (npc: any): Array<'头像' | '半身' | '立绘'> => {
        const currentGender = 读取NPC文本字段(npc, '性别');
        if (!NPC生图性别是否显式(currentGender)) return [];
        return (['头像', '半身', '立绘'] as const).filter((构图) => {
            const record = 读取NPC最近成功构图记录(npc, 构图);
            if (!record) return false;
            const previousGender = typeof record?.NPC性别 === 'string' ? record.NPC性别.trim() : '';
            return !NPC生图性别是否显式(previousGender) || previousGender !== currentGender;
        });
    };

    const NPC性别已明确可补正头像 = (npc: any): boolean => {
        if (!npc || typeof npc !== 'object') return false;
        if (!NPC符合自动生图条件(npc)) return false;
        const gender = 读取NPC文本字段(npc, '性别');
        if (!NPC生图性别是否显式(gender)) return false;
        return 读取NPC需性别补正构图列表(npc).length > 0;
    };

    const NPC自动生图调试已启用 = (): boolean => {
        try {
            return NPC调试日志已启用();
        } catch {
            return false;
        }
    };

    const 输出NPC自动生图调试 = (message: string, payload?: any) => {
        if (!NPC自动生图调试已启用()) return;
        try {
            console.info(`[NPC_AUTO_IMAGE] ${message}`, payload ?? '');
        } catch {
            /* 调试日志绝不应干扰主流程 */
        }
    };

    const 男娘NSFW内容已启用 = (): boolean => (
        gameConfig?.启用NSFW模式 === true
        && gameConfig?.启用男娘NSFW内容 !== false
    );

    const 构建NPC自动构图签名列表 = (npc: any, 构图: '头像' | '半身' | '立绘'): string[] => {
        const id = 读取NPC文本字段(npc, 'id');
        const name = 读取NPC文本字段(npc, '姓名');
        const gender = 读取NPC文本字段(npc, '性别');
        return [
            id ? `id:${id}::${构图}` : '',
            name ? `name:${gender}:${name}::${构图}` : ''
        ].filter(Boolean);
    };

    const 标记NPC自动构图签名 = (npc: any, 构图: '头像' | '半身' | '立绘'): string[] | null => {
        const signatures = 构建NPC自动构图签名列表(npc, 构图);
        if (signatures.length <= 0) return null;
        if (signatures.some((signature) => NPC自动生图签名Ref.current.has(signature))) return null;
        signatures.forEach((signature) => NPC自动生图签名Ref.current.add(signature));
        return signatures;
    };

    const 清除NPC自动构图签名 = (signatures: string[] | null) => {
        (signatures || []).forEach((signature) => NPC自动生图签名Ref.current.delete(signature));
    };

    const 执行NPC自动构图任务 = async (
        npc: any,
        构图: '头像' | '半身' | '立绘',
        options?: { force?: boolean }
    ): Promise<boolean> => {
        const npcKey = 获取NPC唯一标识(npc);
        const npcName = 读取NPC文本字段(npc, '姓名') || 读取NPC文本字段(npc, '名称') || npcKey;
        if (!npcKey) {
            输出NPC自动生图调试('跳过：缺少 NPC 标识', { npcName, 构图 });
            return false;
        }
        if (NPC生图进行中Ref.current.has(npcKey)) {
            输出NPC自动生图调试('跳过：NPC 生图进行中', { npcKey, npcName, 构图 });
            return false;
        }
        if (!NPC符合自动生图条件(npc)) {
            输出NPC自动生图调试('跳过：不符合自动生图条件', { npcKey, npcName, 构图 });
            return false;
        }
        if (!options?.force && NPC是否已有成功构图(npc, [构图])) {
            输出NPC自动生图调试('跳过：已有成功构图', { npcKey, npcName, 构图 });
            return false;
        }

        const signatures = 标记NPC自动构图签名(npc, 构图);
        if (!signatures) {
            输出NPC自动生图调试('跳过：自动构图签名已存在', { npcKey, npcName, 构图 });
            return false;
        }
        try {
            输出NPC自动生图调试('开始执行自动构图任务', { npcKey, npcName, 构图 });
            await 执行单个NPC生图(npc, {
                source: 'auto',
                构图
            });
            输出NPC自动生图调试('自动构图任务结束', { npcKey, npcName, 构图 });
            return true;
        } catch (error) {
            输出NPC自动生图调试('自动构图任务异常', { npcKey, npcName, 构图, error });
            throw error;
        } finally {
            清除NPC自动构图签名(signatures);
        }
    };

    const 女性香闺秘档自动部位列表: 香闺秘档部位类型[] = ['胸部', '小穴', '屁穴'];
    const 男性香闺秘档自动部位列表: 香闺秘档部位类型[] = ['肉棒', '屁穴'];
    const 扶她香闺秘档自动部位列表: 香闺秘档部位类型[] = ['胸部', '小穴', '屁穴', '肉棒'];

    const NPC是否成人女性主要角色 = (npc: any): boolean => (
        npc?.是否主要角色 === true
        && NPC是否女性(npc)
    );

    const NPC是否成人男性主要角色 = (npc: any): boolean => (
        男娘NSFW内容已启用()
        && npc?.是否主要角色 === true
        && NPC是否男性或男娘(npc)
    );

    const NPC是否已有成功香闺秘档部位 = (npc: any, part: 香闺秘档部位类型): boolean => {
        const result = npc?.图片档案?.香闺秘档部位档案?.[part];
        return result?.状态 === 'success' && 图片资源记录含可恢复地址(result);
    };

    const 读取NPC香闺秘档缺失部位 = (npc: any): 香闺秘档部位类型[] => {
        if (gameConfig?.启用NSFW模式 !== true) return [];
        const parts = NPC是否扶她(npc)
            ? (npc?.是否主要角色 === true && 男娘NSFW内容已启用() ? 扶她香闺秘档自动部位列表 : [])
            : NPC是否成人女性主要角色(npc)
            ? 女性香闺秘档自动部位列表
            : NPC是否成人男性主要角色(npc)
                ? 男性香闺秘档自动部位列表
                : [];
        return parts.filter((part) => {
            // [修复] 只要NPC是符合条件的主要角色且该部位没有成功图片，就视为缺失
            // 不再要求必须有部位描述字段（胸部描述/小穴描述等）
            // 因为AI可能不会每次都生成这些描述字段，但NSFW生图仍应触发
            return !NPC是否已有成功香闺秘档部位(npc, part);
        });
    };

    const 构建NPC自动香闺秘档签名列表 = (npc: any, part: 香闺秘档部位类型): string[] => {
        const id = 读取NPC文本字段(npc, 'id');
        const name = 读取NPC文本字段(npc, '姓名');
        const gender = 读取NPC文本字段(npc, '性别');
        return [
            id ? `id:${id}::secret:${part}` : '',
            name ? `name:${gender}:${name}::secret:${part}` : ''
        ].filter(Boolean);
    };

    const 标记NPC自动香闺秘档签名 = (npc: any, part: 香闺秘档部位类型): string[] | null => {
        const signatures = 构建NPC自动香闺秘档签名列表(npc, part);
        if (signatures.length <= 0) return null;
        if (signatures.some((signature) => NPC自动香闺秘档生图签名Ref.current.has(signature))) return null;
        signatures.forEach((signature) => NPC自动香闺秘档生图签名Ref.current.add(signature));
        return signatures;
    };

    const 清除NPC自动香闺秘档签名 = (signatures: string[] | null) => {
        (signatures || []).forEach((signature) => NPC自动香闺秘档生图签名Ref.current.delete(signature));
    };

    const 执行NPC自动香闺秘档部位任务 = async (npc: any, part: 香闺秘档部位类型): Promise<boolean> => {
        if (!读取NPC香闺秘档缺失部位(npc).includes(part)) return false;
        const npcKey = 获取NPC唯一标识(npc);
        if (!npcKey || NPC生图进行中Ref.current.has(npcKey) || NPC香闺秘档生图进行中Ref.current.has(`${npcKey}::${part}`)) return false;

        const signatures = 标记NPC自动香闺秘档签名(npc, part);
        if (!signatures) return false;
        try {
            await 执行NPC香闺秘档部位生图(npc, part, { source: 'auto' });
            return true;
        } catch (error) {
            清除NPC自动香闺秘档签名(signatures);
            throw error;
        }
    };

    const 自动补齐NPC香闺秘档部位 = async (npc: any) => {
        const npcKey = 获取NPC唯一标识(npc);
        if (npcKey && NPC生图进行中Ref.current.has(npcKey)) return;
        if (!接口配置是否可用(获取NSFW文生图接口配置(apiConfig))) return;
        const missingParts = 读取NPC香闺秘档缺失部位(npc);
        for (const part of missingParts) {
            try {
                await 执行NPC自动香闺秘档部位任务(npc, part);
            } catch (error) {
                console.warn('主要角色香闺秘档自动补全失败', 读取NPC文本字段(npc, 'id') || 读取NPC文本字段(npc, '姓名'), part, error);
            }
        }
    };

    const 触发新增NPC自动生图 = (newNpcList: any[]) => {
        const npcList = Array.isArray(newNpcList) ? newNpcList : [];
        if (npcList.length === 0) return;
        window.setTimeout(() => {
            npcList.forEach((npc) => {
                void 执行NPC自动构图任务(npc, '头像').catch((error) => {
                    recordDiagnosticLog('warn', ['NPC自动生图失败', {
                        npc: 读取NPC文本字段(npc, 'id') || 读取NPC文本字段(npc, '姓名'),
                        composition: '头像',
                        message: error?.message || '',
                        stack: typeof error?.stack === 'string' ? error.stack : undefined
                    }]);
                    console.warn('新增 NPC 头像自动生图失败', 读取NPC文本字段(npc, 'id') || 读取NPC文本字段(npc, '姓名'), error);
                });
            });
        }, 500);
    };

    const 触发对白NPC头像补全 = (npcListRaw: any[]) => {
        const config = 读取文生图功能配置();
        if (!config.总开关 || !config.NPC开关) return;
        if (全部NPC头像补全进行中Ref.current) {
            输出NPC自动生图调试('跳过：全部 NPC 头像补全仍在进行中（对白NPC头像补全等待）');
            return;
        }
        const npcList = (Array.isArray(npcListRaw) ? npcListRaw : [])
            .filter((npc: any) => npc?.对白登场 === true || npc?.自动补全头像 === true);
        if (npcList.length === 0) return;
        npcList.forEach((npc) => {
            void 执行NPC自动构图任务(npc, '头像').catch(() => undefined);
        });
    };

    const 构建全部NPC头像缺口签名 = (npcListRaw: any[]): string => {
        const config = 读取文生图功能配置();
        if (!config.总开关 || !config.NPC开关 || config.重要性筛选 !== '全部') return '';
        return (Array.isArray(npcListRaw) ? npcListRaw : [])
            .filter((npc: any) => NPC符合自动生图条件(npc))
            .filter((npc: any) => !NPC是否已有成功构图(npc, ['头像']))
            .map((npc: any, index: number) => 获取NPC唯一标识(npc, index))
            .filter(Boolean)
            .join('|');
    };

    const 自动补全全部NPC头像 = async (targetNpcList?: any[]) => {
        const config = 读取文生图功能配置();
        if (!config.总开关 || !config.NPC开关 || config.重要性筛选 !== '全部') return;
        if (全部NPC头像补全进行中Ref.current) {
            输出NPC自动生图调试('跳过：全部 NPC 头像补全仍在进行中');
            return;
        }
        const 单个NPC自动补全等待上限 = 90_000;
        const 当前社交列表 = Array.isArray(社交Ref.current) ? 社交Ref.current : [];
        const 原始列表 = 当前社交列表.length > 0
            ? 当前社交列表
            : (Array.isArray(targetNpcList) ? targetNpcList : []);
        const npcList = 原始列表
            .filter((npc: any) => NPC符合自动生图条件(npc))
            .filter((npc: any) => !NPC是否已有成功构图(npc, ['头像']))
            .map((npc: any, index: number) => ({ npc, npcId: 获取NPC唯一标识(npc, index) }))
            .filter(({ npcId }) => Boolean(npcId));
        if (npcList.length === 0) return;
        输出NPC自动生图调试('全部 NPC 头像补全候选', {
            total: 原始列表.length,
            candidates: npcList.map(({ npc, npcId }) => ({
                npcId,
                姓名: 读取NPC文本字段(npc, '姓名'),
                性别: 读取NPC文本字段(npc, '性别'),
                已成功: NPC是否已有成功构图(npc, ['头像']),
                符合条件: NPC符合自动生图条件(npc)
            }))
        });

        const workerCount = Math.min(3, Math.max(1, npcList.length));
        let cursor = 0;
        const runOne = async ({ npc, npcId }: { npc: any; npcId: string }) => {
            try {
                const finished = await Promise.race([
                    执行NPC自动构图任务(npc, '头像'),
                    new Promise<boolean>((resolve) => {
                        window.setTimeout(() => resolve(false), 单个NPC自动补全等待上限);
                    })
                ]);
                if (finished === false) {
                    输出NPC自动生图调试(`单个 NPC 头像补全超过 ${单个NPC自动补全等待上限}ms，已跳过并继续后续 NPC`, { npcId });
                }
            } catch (error) {
                console.warn('全部NPC头像自动补全失败', npcId, error);
            }
        };
        全部NPC头像补全进行中Ref.current = true;
        try {
            await Promise.all(Array.from({ length: workerCount }, async () => {
                while (cursor < npcList.length) {
                    const current = npcList[cursor];
                    cursor += 1;
                    if (current) await runOne(current);
                }
            }));
        } finally {
            全部NPC头像补全进行中Ref.current = false;
        }
    };

    const 构建主要角色资源缺口签名 = (npcList: any[]): string => {
        return (Array.isArray(npcList) ? npcList : [])
            .filter((npc) => npc?.是否主要角色 === true && typeof npc?.id === 'string' && npc.id.trim())
            .map((npc) => {
                const npcId = npc.id.trim();
                const missingParts: string[] = [];
                if (自动角色锚点已启用() && !按NPC读取角色锚点(npcId)) {
                    missingParts.push('anchor');
                }
                if (!NPC是否已有成功构图(npc, ['头像'])) {
                    missingParts.push('avatar');
                }
                if ((NPC是否女性(npc) || (男娘NSFW内容已启用() && NPC是否男性或男娘(npc))) && !NPC是否已有成功构图(npc, ['半身', '立绘'])) {
                    missingParts.push('portrait');
                }
                const missingSecretParts = 读取NPC香闺秘档缺失部位(npc);
                if (missingSecretParts.length > 0) {
                    missingParts.push(`secret:${missingSecretParts.join(',')}`);
                }
                return missingParts.length > 0 ? `${npcId}:${missingParts.join(',')}` : '';
            })
            .filter(Boolean)
            .join('|');
    };

    const 自动补全主要角色图片与锚点 = async (targetNpcList?: any[]) => {
        const npcList = (Array.isArray(targetNpcList) ? targetNpcList : 社交)
            .filter((npc: any) => npc?.是否主要角色 === true && typeof npc?.id === 'string' && npc.id.trim());
        if (npcList.length === 0) return;
        const config = 读取文生图功能配置();
        const 自动补图已启用 = config.总开关 && config.NPC开关;
        const 普通生图接口可用 = 接口配置是否可用(获取文生图接口配置(apiConfig));
        const NSFW生图接口可用 = 接口配置是否可用(获取NSFW文生图接口配置(apiConfig));

        for (const npc of npcList) {
            const npcId = typeof npc?.id === 'string' ? npc.id.trim() : '';
            if (!npcId) continue;

            await 确保NPC生图前角色锚点(npc);
            if (!自动补图已启用) continue;

            if (普通生图接口可用 && !NPC是否已有成功构图(npc, ['头像'])) {
                if (全部NPC头像补全进行中Ref.current) {
                    输出NPC自动生图调试('跳过主要角色头像补全：全部 NPC 头像补全仍在进行中', { npcId });
                    continue;
                }
                try {
                    await 执行NPC自动构图任务(npc, '头像');
                } catch (error) {
                    console.warn('主要角色头像自动补全失败', npcId, error);
                }
            }

            if (普通生图接口可用 && (NPC是否女性(npc) || (男娘NSFW内容已启用() && NPC是否男性或男娘(npc))) && !NPC是否已有成功构图(npc, ['半身', '立绘'])) {
                if (全部NPC头像补全进行中Ref.current) {
                    输出NPC自动生图调试('跳过主要角色展示图补全：全部 NPC 头像补全仍在进行中', { npcId });
                    continue;
                }
                try {
                    await 执行NPC自动构图任务(npc, '半身');
                } catch (error) {
                    console.warn('主要角色展示图自动补全失败', npcId, error);
                }
            }

            if (NSFW生图接口可用) await 自动补齐NPC香闺秘档部位(npc);
        }

    };

    useEffect(() => {
        const missingSignature = 构建主要角色资源缺口签名(社交);
        if (!missingSignature) return;

        const feature = apiConfig?.功能模型占位 as any;
        const imageFeature = 读取文生图功能配置();
        const 普通生图接口 = 获取文生图接口配置(apiConfig);
        const NSFW生图接口 = 获取NSFW文生图接口配置(apiConfig);
        const 普通生图接口可用 = 接口配置是否可用(普通生图接口);
        const NSFW生图接口可用 = 接口配置是否可用(NSFW生图接口);
        const resourceSignature = [
            gameConfig?.启用NSFW模式 === true ? 'nsfw:on' : 'nsfw:off',
            gameConfig?.启用男娘NSFW内容 !== false ? 'femboy:on' : 'femboy:off',
            feature?.文生图功能启用 === true ? 'image:on' : 'image:off',
            feature?.NSFW生图独立接口启用 === true ? 'nsfw-api:on' : 'nsfw-api:shared',
            feature?.NSFW生图后端类型 || feature?.图片后端类型 || '',
            feature?.NSFW生图模型使用模型 || feature?.文生图模型使用模型 || '',
            feature?.NSFW生图模型API地址 || feature?.文生图模型API地址 || '',
            构建主要角色资源补全配置签名({
                NPC生图已启用: imageFeature.总开关 && imageFeature.NPC开关,
                普通生图接口可用,
                NSFW生图接口可用,
                普通生图接口,
                NSFW生图接口
            }),
            missingSignature
        ].join('__');
        if (主要角色资源补全签名Ref.current === resourceSignature) return;
        主要角色资源补全签名Ref.current = resourceSignature;

        const timerId = window.setTimeout(() => {
            void 自动补全主要角色图片与锚点(社交);
        }, 300);
        return () => window.clearTimeout(timerId);
    }, [社交, gameConfig?.启用NSFW模式, gameConfig?.启用男娘NSFW内容, apiConfig]);

    useEffect(() => {
        const feature = apiConfig?.功能模型占位 as any;
        const missingSignature = 构建全部NPC头像缺口签名(社交);
        if (!missingSignature) return;
        const resourceSignature = [
            feature?.文生图功能启用 === true ? 'image:on' : 'image:off',
            feature?.NPC生图启用 === true ? 'npc:on' : 'npc:off',
            feature?.NPC生图重要性筛选 || '',
            feature?.NPC生图性别筛选 || '',
            feature?.文生图后端类型 || feature?.图片后端类型 || '',
            feature?.文生图模型使用模型 || '',
            feature?.文生图模型API地址 || '',
            missingSignature
        ].join('__');
        if (全部NPC头像补全签名Ref.current === resourceSignature) return;
        全部NPC头像补全签名Ref.current = resourceSignature;

        const timerId = window.setTimeout(() => {
            void 自动补全全部NPC头像();
        }, 500);
        return () => window.clearTimeout(timerId);
    }, [社交, apiConfig]);

    useEffect(() => {
        const candidateList = (Array.isArray(社交) ? 社交 : []).filter((npc: any) => NPC性别已明确可补正头像(npc));
        if (candidateList.length <= 0) return;
        const signature = candidateList
            .map((npc: any, index: number) => {
                const npcId = 获取NPC唯一标识(npc, index);
                const gender = 读取NPC文本字段(npc, '性别');
                const 构图列表 = 读取NPC需性别补正构图列表(npc);
                return `${npcId}:${构图列表.join(',')}->${gender}`;
            })
            .filter(Boolean)
            .join('|');
        if (!signature || NPC性别补正生图签名Ref.current === signature) return;
        NPC性别补正生图签名Ref.current = signature;

        const timerId = window.setTimeout(() => {
            if (全部NPC头像补全进行中Ref.current) {
                输出NPC自动生图调试('跳过 NPC 性别补正生图：全部 NPC 头像补全仍在进行中');
                return;
            }
            candidateList.forEach((npc: any) => {
                const 构图列表 = 读取NPC需性别补正构图列表(npc);
                console.info('[npc.image.gender-refresh.trigger]', {
                    npcId: 读取NPC文本字段(npc, 'id') || 获取NPC唯一标识(npc),
                    npcName: 读取NPC文本字段(npc, '姓名'),
                    gender: 读取NPC文本字段(npc, '性别'),
                    layouts: 构图列表
                });
                构图列表.forEach((构图) => {
                    void 执行NPC自动构图任务(npc, 构图, { force: true }).catch((error) => {
                        recordDiagnosticLog('warn', ['NPC补正生图失败', {
                            npc: 读取NPC文本字段(npc, 'id') || 读取NPC文本字段(npc, '姓名'),
                            composition: 构图,
                            message: error?.message || '',
                            stack: typeof error?.stack === 'string' ? error.stack : undefined
                        }]);
                        console.warn('NPC 性别明确后的补正生图失败', 读取NPC文本字段(npc, 'id') || 读取NPC文本字段(npc, '姓名'), 构图, error);
                    });
                });
            });
        }, 500);
        return () => window.clearTimeout(timerId);
    }, [社交, apiConfig]);

    const 世界演变功能已开启 = (): boolean => {
        const feature = apiConfig?.功能模型占位 as any;
        return Boolean(
            feature?.世界演变功能启用 !== false
            && 接口配置是否可用(获取世界演变接口配置(apiConfig))
        );
    };

    const 文章优化功能已开启 = (): boolean => {
        const feature = apiConfig?.功能模型占位 as any;
        return Boolean(
            feature?.文章优化独立模型开关
            && typeof feature?.文章优化使用模型 === 'string'
            && feature.文章优化使用模型.trim().length > 0
        );
    };

    const 已进入主剧情回合 = (): boolean => {
        return Array.isArray(历史记录)
            && 历史记录.some(item => item?.role === 'user' && typeof item?.content === 'string' && item.content.trim().length > 0);
    };

    const 更新流式草稿为自动重试提示 = (
        history: 聊天记录结构[],
        attempt: number,
        maxAttempts: number,
        reason?: string
    ): 聊天记录结构[] => {
        const next = Array.isArray(history) ? [...history] : [];
        const retryText = `【自动重试中】第 ${attempt} / ${maxAttempts} 次${reason ? `：${reason}` : ''}`;
        for (let i = next.length - 1; i >= 0; i -= 1) {
            const item = next[i];
            if (item?.role === 'assistant' && !item?.structuredResponse) {
                next[i] = {
                    ...item,
                    content: retryText
                };
                return next;
            }
        }
        return [
            ...next,
            {
                role: 'assistant',
                content: retryText,
                timestamp: Date.now()
            }
        ];
    };

    const 游戏设置启用自动重试 = (config?: Partial<游戏设置结构> | null): boolean => {
        return config?.启用自动重试 === true;
    };

    const 提取自动重试原因 = (error: any): string => {
        return 提取自动重试原因文本(error);
    };

    const 是否可自动重试错误 = (error: any): boolean => {
        if (!error) return false;
        if (error?.name === 'AbortError') return false;
        // [修复] 上游安全策略拦截（finish_reason=SAFETY 等）与输出上限零正文的错误
        // 携带 不可重试 标记：同样内容的请求必然得到同样结果，重发只会重复消耗
        // 输入 Token（此类请求上游照常计费）。Codex P2 审查意见。
        if (error?.不可重试 === true || error?.name === 'TurnBudgetExceededError') return false;
        return error instanceof textAIService.StoryResponseParseError
            || error?.name === 'StoryResponseParseError'
            || true;
    };

    const 执行带自动重试的生成请求 = async <T,>(params: {
        enabled: boolean;
        action: (attempt: number, lastError?: any) => Promise<T>;
        onRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
    }): Promise<T> => {
        const maxAttempts = params.enabled ? 自动重试最大次数 : 1;
        let lastError: any = null;
        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
            try {
                return await params.action(attempt, lastError);
            } catch (error: any) {
                lastError = error;
                if (!params.enabled || attempt >= maxAttempts || !是否可自动重试错误(error)) {
                    throw error;
                }
                const reason = 提取自动重试原因(error);
                params.onRetry?.(attempt + 1, maxAttempts, reason);
            }
        }
        throw lastError;
    };
    const 执行正文润色 = async (
        baseResponse: GameResponse,
        rawText: string,
        options?: 正文润色选项
    ): Promise<{ response: GameResponse; applied: boolean; error?: string; rawText?: string }> => 执行正文润色工作流(
        baseResponse,
        rawText,
        {
            apiConfig,
            gameConfig,
            prompts,
            builtinPromptEntries: 内置提示词列表,
            环境,
            剧情,
            社交,
            战斗,
            角色,
            文章优化已开启: 文章优化功能已开启(),
            深拷贝,
            onDelta: options?.onDelta
        },
        options
    );

    const 终止当前角色对话 = (discardResult = true) => {
        中止角色对话底层(discardResult);
    };

    const 创建角色对话请求 = (externalSignal?: AbortSignal) => {
        终止当前角色对话(true);
        const controller = new AbortController();
        const version = 角色对话请求版本Ref.current;
        角色对话AbortControllerRef.current = controller;
        if (externalSignal) {
            if (externalSignal.aborted) controller.abort(externalSignal.reason);
            else externalSignal.addEventListener('abort', () => controller.abort(externalSignal.reason), { once: true });
        }
        return { controller, version };
    };

    const 追加场外对话 = (messages: 场外对话消息结构[]) => {
        if (messages.length === 0) return;
        设置场外对话((prev) => {
            const next = [...(Array.isArray(prev) ? prev : []), ...messages];
            场外对话Ref.current = next;
            return next;
        });
    };

    // 「角色对话」侧聊：独立模型扮演单名 NPC；成功后把一问一答追加进暂存，等下一次主回合打包注入。
    const 执行角色对话请求 = async (
        params: {
            npcId?: string;
            npcName?: string;
            玩家输入: string;
            已确认位置?: boolean;
            signal?: AbortSignal;
            onDelta?: (delta: string, accumulated: string) => void;
        }
    ): Promise<{ reply: string; npcName: string }> => {
        const request = 创建角色对话请求(params.signal);
        try {
            const result = await 执行角色对话工作流(
                {
                    apiConfig,
                    社交,
                    环境,
                    角色,
                    历史记录,
                    memoryConfig,
                    prompts,
                    游玩请求超时设置: gameConfig?.游玩请求超时设置
                },
                {
                    npcId: params.npcId,
                    npcName: params.npcName,
                    玩家输入: params.玩家输入,
                    暂存对话: 场外对话Ref.current,
                    已确认位置: params.已确认位置,
                    signal: request.controller.signal,
                    onDelta: (delta, accumulated) => {
                        if (request.version === 角色对话请求版本Ref.current) params.onDelta?.(delta, accumulated);
                    }
                }
            );
            if (request.version !== 角色对话请求版本Ref.current) throw new DOMException('角色对话结果已失效', 'AbortError');
            追加场外对话(result.新增消息);
            return { reply: result.reply, npcName: result.npcName };
        } finally {
            if (角色对话AbortControllerRef.current === request.controller) 角色对话AbortControllerRef.current = null;
        }
    };

    /**
     * 「角色对话」重ROLL：把上一次的 `[玩家原话, NPC 回复]` 从暂存里摘掉，
     * 用同一句原话重新生成一轮，成功后再把新的那一对写回去。
     *
     * 与主剧情回合的 re-roll 不同：这里不消耗游戏时间、不动世界状态、不动存档，
     * 只换一句台词，因此不需要完整快照栈，按对象定位即可。
     * 失败/取消时暂存保持原样（改写发生在请求成功之后），旧回复不会丢。
     */
    const 重Roll角色对话请求 = async (
        params: {
            npcId?: string;
            npcName?: string;
            已确认位置?: boolean;
            signal?: AbortSignal;
            onDelta?: (delta: string, accumulated: string) => void;
        }
    ): Promise<{ reply: string; npcName: string }> => {
        const 目标 = 计算角色对话重Roll目标(场外对话Ref.current, params);
        if (!目标) throw new Error('没有可重ROLL的回复：需要上一次的发言是角色回复。');
        const request = 创建角色对话请求(params.signal);
        try {
            const result = await 执行角色对话工作流(
                {
                    apiConfig,
                    社交,
                    环境,
                    角色,
                    历史记录,
                    memoryConfig,
                    prompts,
                    游玩请求超时设置: gameConfig?.游玩请求超时设置
                },
                {
                    npcId: params.npcId,
                    npcName: params.npcName,
                    玩家输入: 目标.玩家输入,
                    暂存对话: 目标.剩余暂存,
                    // 不写死 true：位置需要确认时由面板确认后显式传下来，
                    // 否则「重ROLL」会绕过普通发送必过的位置确认。
                    已确认位置: params.已确认位置 === true,
                    signal: request.controller.signal,
                    onDelta: (delta, accumulated) => {
                        if (request.version === 角色对话请求版本Ref.current) params.onDelta?.(delta, accumulated);
                    }
                }
            );
            // 停止角色对话走 stopRoleChat，它用 终止当前角色对话(false) —— 不递增版本，
            // 而工作流在中断时会把已生成的部分文本**正常返回**（中断时保留部分）。
            // 只看版本会把半截回复当成新回复写回，把原来那条完整回复覆盖掉，
            // 所以这里必须连 signal.aborted 一起判。
            if (request.controller.signal.aborted || request.version !== 角色对话请求版本Ref.current) {
                throw new DOMException('角色对话结果已失效', 'AbortError');
            }
            设置场外对话(() => {
                const next = 规范化场外对话列表([...目标.剩余暂存, ...result.新增消息]);
                场外对话Ref.current = next;
                return next;
            });
            return { reply: result.reply, npcName: result.npcName };
        } finally {
            if (角色对话AbortControllerRef.current === request.controller) 角色对话AbortControllerRef.current = null;
        }
    };

    const 执行角色群聊请求 = async (params: {
        参与者NPCIds: string[];
        玩家输入: string;
        继续群聊?: boolean;
        首位NPCId?: string;
        群聊ID?: string;
        自动回复上限?: number;
        已确认全部位置?: boolean;
        signal?: AbortSignal;
        onTurnDelta?: (payload: { npcId: string; npcName: string; text: string }) => void;
        onTurnComplete?: (payload: { message: 场外对话消息结构; turnIndex: number }) => void;
        shouldStopAfterTurn?: () => boolean;
    }) => {
        const request = 创建角色对话请求(params.signal);
        try {
            const result = await 执行角色群聊工作流(
                { apiConfig, 社交, 环境, 角色, 历史记录, memoryConfig, prompts, 游玩请求超时设置: gameConfig?.游玩请求超时设置 },
                {
                    ...params,
                    暂存对话: 场外对话Ref.current,
                    signal: request.controller.signal,
                    onTurnDelta: (payload) => {
                        if (request.version === 角色对话请求版本Ref.current) params.onTurnDelta?.(payload);
                    },
                    onTurnComplete: (payload) => {
                        if (request.version === 角色对话请求版本Ref.current) params.onTurnComplete?.(payload);
                    }
                }
            );
            if (request.version !== 角色对话请求版本Ref.current) throw new DOMException('角色群聊结果已失效', 'AbortError');
            // 长群聊记录的摘要要写回记录，下一轮直接复用，不能每轮重新生成。
            if (Array.isArray(result.摘要更新) && result.摘要更新.length > 0) {
                let 记录 = 场外对话Ref.current;
                for (const 条目 of result.摘要更新) 记录 = 写入群聊摘要(记录, 条目);
                替换场外对话(记录);
            }
            追加场外对话(result.新增消息);
            return result;
        } finally {
            if (角色对话AbortControllerRef.current === request.controller) 角色对话AbortControllerRef.current = null;
        }
    };

    const 清空场外对话暂存 = () => {
        终止当前角色对话(true);
        场外对话Ref.current = [];
        设置场外对话([]);
    };

    const 规范化剧情规划状态 = (raw?: any): 剧情规划结构 => 基础规范化剧情规划状态(raw);
    const 规范化女主剧情规划状态 = (raw?: any): 女主剧情规划结构 | undefined => 基础规范化女主剧情规划状态(raw);
    const 规范化同人剧情规划状态 = (raw?: any): 同人剧情规划结构 | undefined => 基础规范化同人剧情规划状态(raw);
    const 规范化同人女主剧情规划状态 = (raw?: any): 同人女主剧情规划结构 | undefined => 基础规范化同人女主剧情规划状态(raw);

    function 规范化社交列表安全(raw?: any[], options?: { 合并同名?: boolean; 保留非姓名库主要女性名?: boolean }) {
        const list = Array.isArray(raw) ? raw : [];
        return 规范化社交列表(list, {
            ...options,
            保留非姓名库主要女性名: options?.保留非姓名库主要女性名 === true || 开局配置?.同人融合?.enabled === true
        });
    }

    const 构建门派同门社交档案 = (member: any, index: number, sectText: string) => {
        const semantic = String((玩家门派 as any)?.组织语义 || (玩家门派 as any)?.组织类型 || (玩家门派 as any)?.题材组织类型 || '').trim();
        const isInfiniteSect = semantic === '轮回小队' || /主神|轮回|奖励点|支线剧情|基因锁|主神空间|恐怖片|轮回者/u.test(sectText);
        const isApocalypseSect = !isInfiniteSect && /末日|丧尸|营地|避难|安全点|据点|车队|搜救|后勤|巡逻|物资|燃油|口粮|弹药|尸群/u.test(sectText);
        const memberLabel = isInfiniteSect ? '队友' : isApocalypseSect ? '同伴' : '同门';
        const orgLabel = isInfiniteSect ? '轮回小队' : isApocalypseSect ? '营地' : '门派';
        const formatRelation = (value?: string) => {
            const text = String(value || '').trim() || memberLabel;
            if (isInfiniteSect) return text.replace(/同门/g, '队友').replace(/门派成员/g, '轮回小队成员').replace(/营地成员/g, '轮回小队成员');
            return isApocalypseSect ? text.replace(/同门/g, '同伴').replace(/门派成员/g, '营地成员') : text;
        };
        return {
            id: typeof member?.id === 'string' && member.id.trim()
                ? member.id.trim()
                : `sect_member_${玩家门派?.ID || 'unknown'}_${index}`,
            姓名: typeof member?.姓名 === 'string' && member.姓名.trim() ? member.姓名.trim() : `${memberLabel}${index + 1}`,
            性别: typeof member?.性别 === 'string' ? member.性别 : '未知',
            年龄: Number.isFinite(Number(member?.年龄)) ? Number(member.年龄) : undefined,
            境界: typeof member?.境界 === 'string' && member.境界.trim() ? member.境界.trim() : '未知境界',
            身份: typeof member?.身份 === 'string' && member.身份.trim()
                ? `${玩家门派?.名称 || orgLabel} · ${formatRelation(member.身份.trim())}`
                : `${玩家门派?.名称 || orgLabel}${memberLabel}`,
            是否在场: typeof member?.是否在场 === 'boolean' ? member.是否在场 : false,
            是否队友: false,
            是否主要角色: false,
            是否玩家本人: member?.是否玩家本人 === true,
            好感度: Number.isFinite(Number(member?.好感度)) ? Number(member.好感度) : 0,
            关系状态: formatRelation(member?.关系状态),
            简介: typeof member?.简介 === 'string' && member.简介.trim()
                ? formatRelation(member.简介.trim())
                : `${玩家门派?.名称 || orgLabel}名录中的${memberLabel}。`,
            头像图片URL: typeof member?.头像图片URL === 'string' ? member.头像图片URL : undefined,
            图片档案: member?.图片档案 && typeof member.图片档案 === 'object' ? member.图片档案 : undefined,
            天赋列表: Array.isArray(member?.天赋列表) ? member.天赋列表 : [],
            出身背景: member?.出身背景 && typeof member.出身背景 === 'object' ? member.出身背景 : undefined,
            力量: Number.isFinite(Number(member?.力量)) ? Number(member.力量) : undefined,
            敏捷: Number.isFinite(Number(member?.敏捷)) ? Number(member.敏捷) : undefined,
            体质: Number.isFinite(Number(member?.体质)) ? Number(member.体质) : undefined,
            根骨: Number.isFinite(Number(member?.根骨)) ? Number(member.根骨) : undefined,
            悟性: Number.isFinite(Number(member?.悟性)) ? Number(member.悟性) : undefined,
            福源: Number.isFinite(Number(member?.福源)) ? Number(member.福源) : undefined,
            境界层级: Number.isFinite(Number(member?.境界层级)) ? Number(member.境界层级) : undefined,
            保留开局伙伴设定属性: member?.保留开局伙伴设定属性 === true,
            记忆: Array.isArray(member?.记忆) ? member.记忆 : [],
            来源: '玩家门派.重要成员'
        };
    };

    useEffect(() => {
        if (开局社交刚初始化Ref.current) { 开局社交刚初始化Ref.current = false; return; }
        const members = Array.isArray(玩家门派?.重要成员) ? 玩家门派.重要成员 : [];
        if (!玩家门派 || 玩家门派.ID === 'none' || 玩家门派.名称 === '无门无派' || members.length === 0) return;
        const currentSocial = Array.isArray(社交Ref.current) ? 社交Ref.current : [];
        const normalizedKey = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, '').toLowerCase() : '');
        const known = new Set(currentSocial.flatMap((npc: any) => [npc?.id, npc?.ID, npc?.姓名, npc?.名称].map(normalizedKey)).filter(Boolean));
        const sectText = JSON.stringify(玩家门派 || {});
        const missing = members
            .filter((member: any) => member?.是否玩家本人 !== true)
            .map((member: any, index: number) => 构建门派同门社交档案(member, index, sectText))
            .filter((npc: any) => {
                const keys = [npc?.id, npc?.姓名].map(normalizedKey).filter(Boolean);
                return keys.length > 0 && keys.every((key) => !known.has(key));
            });
        if (missing.length === 0) return;
        let normalized = 规范化社交列表安全([...currentSocial, ...missing], { 合并同名: false });
        // 过滤与主角同名的NPC条目，防止主角被NPC化
        const playerNameKeySect = normalizeNpcNameKey(角色?.姓名);
        if (playerNameKeySect) {
            normalized = normalized.filter((npc: any) => {
                const npcName = normalizeNpcNameKey(npc?.姓名);
                return !npcName || npcName !== playerNameKeySect;
            });
        }
        同步设置社交(normalized);
        void performAutoSave({ social: normalized, history: 历史记录, force: true });
        触发新增NPC自动生图(missing);
    }, [玩家门派, 历史记录]);

    const 应用开场基态 = (openingBase: ReturnType<typeof 创建开场基础状态>) => {
        最近开场基态时间Ref.current = Date.now();
        // 开局基态可能带着建档里的初始装备引用，但物品列表尚未落地；
        // 这里同样允许补建，避免建档初始装备在任何后续规范化里被清成「无」。
        设置角色(规范化角色物品容器映射(openingBase.角色, {
            启用饱腹口渴系统: gameConfig?.启用饱腹口渴系统,
            题材模式: 开局配置?.题材模式,
            补建缺失装备引用: true
        }));
        设置环境(规范化环境信息(openingBase.环境));
        设置游戏初始时间(openingBase.游戏初始时间 || '');
        开局社交刚初始化Ref.current = true;
        同步设置社交(应用同名NPC过滤(规范化社交列表(openingBase.社交), 角色?.姓名));
        设置世界(openingBase.世界);
        设置战斗(openingBase.战斗);
        设置玩家门派(openingBase.玩家门派);
        设置任务列表(openingBase.任务列表 || []);
        设置约定列表(openingBase.约定列表 || []);
        设置剧情(规范化剧情状态(openingBase.剧情));
        设置剧情规划(规范化剧情规划状态(openingBase.剧情规划 || 创建空剧情规划()));
        设置女主剧情规划(openingBase.女主剧情规划);
        设置同人剧情规划(openingBase.同人剧情规划);
        设置同人女主剧情规划(openingBase.同人女主剧情规划);
        设置导演圣经((openingBase as any).导演圣经 ? 规范化导演圣经((openingBase as any).导演圣经) : undefined);
        设置上一回合导演圣经(undefined);
        应用并同步记忆系统(创建空记忆系统(), { 静默总结提示: true });
        设置历史记录([]);
        替换场外对话([]);
        替换场外交易暂存([]);
        替换场外战果暂存([]);
        清空变量生成上下文缓存();
        setWorldEvents([]);
    };

    const 构建系统提示词 = (
        promptPool: 提示词结构[],
        memoryData: 记忆系统结构,
        socialData: any[],
        statePayload: any,
        options?: {
            禁用中期长期记忆?: boolean;
            禁用短期记忆?: boolean;
            禁用世界演变分流?: boolean;
            禁用行动选项提示词?: boolean;
            注入剧情推动协议?: boolean;
            注入女主剧情规划协议?: boolean;
            世界书作用域?: 世界书作用域[];
            世界书附加文本?: string[];
            openingConfig?: OpeningConfig;
            启用2_0剧情引擎?: boolean;
        }
    ) => {
        const payload = {
            promptPool,
            memoryData,
            socialData,
            statePayload,
            gameConfig: options?.启用2_0剧情引擎 === undefined
                ? gameConfig
                : { ...gameConfig, 启用2_0剧情引擎: options.启用2_0剧情引擎 },
            memoryConfig,
            fallbackPlayerName: 角色?.姓名,
            builtinPromptEntries: 内置提示词列表,
            worldbooks: 世界书列表,
            worldEvolutionEnabled: 世界演变功能已开启(),
            options
        };
        return 执行游戏后台重计算(
            'buildSystemPrompt',
            payload,
            () => 构建系统提示词工作流(payload)
        );
    };

    const processResponseCommands = (
        response: GameResponse,
        baseState?: {
            角色: typeof 角色;
            环境: typeof 环境;
            社交: typeof 社交;
            世界: typeof 世界;
            战斗: typeof 战斗;
            玩家门派?: 详细门派结构;
            任务列表?: any[];
            约定列表?: any[];
            剧情: typeof 剧情;
            剧情规划: typeof 剧情规划;
            女主剧情规划?: 女主剧情规划结构;
            同人剧情规划?: 同人剧情规划结构;
            同人女主剧情规划?: 同人女主剧情规划结构;
        },
        options?: {
            applyState?: boolean;
            heroinePlanEnabled?: boolean;
            executionMode?: NonNullable<Parameters<typeof 执行响应命令处理>[4]>['executionMode'];
            onCommandDiagnostic?: NonNullable<Parameters<typeof 执行响应命令处理>[4]>['onCommandDiagnostic'];
            /** 开局首轮初始化专用：装备引用缺失物品时补建最小可用物品，避免装备凭空消失。 */
            补建缺失装备引用?: boolean;
        }
    ) => {
        const normalizedRuntimeConfig = 规范化游戏设置(gameConfig);
        const heroinePlanEnabled = 开局配置?.启用女主剧情规划 !== undefined
            ? 开局配置.启用女主剧情规划 === true
            : normalizedRuntimeConfig.启用女主剧情规划 === true;
        return 执行响应命令处理(
            response,
            {
                角色,
                环境,
                社交,
                世界,
                战斗,
                玩家门派,
                任务列表,
                约定列表,
                剧情,
                剧情规划,
                女主剧情规划,
                同人剧情规划,
                同人女主剧情规划
            },
            {
                规范化环境信息,
                规范化社交列表: 规范化社交列表安全,
                规范化世界状态,
                规范化战斗状态,
                规范化门派状态,
                规范化剧情状态,
                规范化剧情规划状态,
                规范化女主剧情规划状态,
                规范化同人剧情规划状态,
                规范化同人女主剧情规划状态,
                规范化角色物品容器映射,
                角色规范化选项: {
                    启用饱腹口渴系统: gameConfig?.启用饱腹口渴系统,
                    题材模式: 开局配置?.题材模式,
                    modeRuntimeProfile: 开局配置?.modeRuntimeProfile,
                    补建缺失装备引用: options?.补建缺失装备引用 === true
                },
                境界配置: 获取当前境界配置() || 获取境界配置(开局配置?.题材模式, 开局配置?.modeRuntimeProfile),
                战斗结束自动清空,
                设置角色,
                设置环境,
                设置社交,
                设置世界,
                设置战斗,
                设置玩家门派,
                设置任务列表,
                设置约定列表,
                设置剧情,
                设置剧情规划,
                设置女主剧情规划,
                设置同人剧情规划,
                设置同人女主剧情规划,
                命令后校准: (nextState) => {
                    const 清理题材物品 = (state: typeof nextState): typeof nextState => ({
                        ...state,
                        角色: 规范化角色物品容器映射(state.角色 || 角色, {
                            启用饱腹口渴系统: gameConfig?.启用饱腹口渴系统,
                            题材模式: 开局配置?.题材模式,
                            补建缺失装备引用: true
                        })
                    });
                    const 修复开局伙伴 = (state: typeof nextState): typeof nextState => ({
                        ...state,
                        社交: 修复开局伙伴社交列表(state.社交, 开局配置, state.角色 || 角色)
                    });
                    const finalizeState = (state: typeof nextState): typeof nextState => (
                        同步角色与门派状态(修复开局伙伴(清理题材物品(state))) as typeof nextState
                    );
                    if (!变量生成功能已启用(apiConfig)) {
                        return finalizeState(nextState);
                    }
                    const calibrated = 执行变量自动校准(nextState, {
                        规范化环境信息,
                        规范化社交列表: 规范化社交列表安全,
                        规范化世界状态,
                        规范化战斗状态,
                        规范化门派状态,
                        规范化剧情状态,
                        规范化剧情规划状态,
                        规范化女主剧情规划状态,
                        规范化同人剧情规划状态,
                        规范化同人女主剧情规划状态,
                        规范化角色物品容器映射: (raw?: any, calibrationOptions?: any) => 规范化角色物品容器映射(raw, {
                            ...calibrationOptions,
                            启用饱腹口渴系统: gameConfig?.启用饱腹口渴系统,
                            题材模式: 开局配置?.题材模式,
                            补建缺失装备引用: true
                        })
                    });
                    return {
                        ...calibrated,
                        state: finalizeState(calibrated.state)
                    };
                }
            },
            baseState,
            {
                ...options,
                isOpeningRound: options?.补建缺失装备引用 === true,
                heroinePlanEnabled: options?.heroinePlanEnabled ?? heroinePlanEnabled
            }
        );
    };

    const 执行世界演变更新 = async (params?: {
        来源?: 'manual' | 'auto_due' | 'story_dynamic' | 'story_dynamic_and_due';
        playerInput?: string;
        动态世界线索?: string[];
        到期摘要?: string[];
        force?: boolean;
        currentResponse?: GameResponse;
        signal?: AbortSignal;
        stateBase?: {
            角色: typeof 角色;
            环境: typeof 环境;
            社交: typeof 社交;
            世界: typeof 世界;
            战斗: typeof 战斗;
            剧情: typeof 剧情;
            剧情规划: typeof 剧情规划;
            女主剧情规划?: 女主剧情规划结构;
            同人剧情规划?: 同人剧情规划结构;
            同人女主剧情规划?: 同人女主剧情规划结构;
        };
    }) => 执行世界演变更新工作流(
        params,
        {
            apiSettings: apiConfig,
            gameConfig,
            角色,
            环境,
            世界,
            社交,
            剧情,
            导演圣经,
            记忆系统,
            历史记录,
            prompts,
            开局配置,
            worldbooks: 世界书列表,
            叙事平静值,
            叙事平静值配置,
            世界演变进行中Ref,
            世界演变去重签名Ref,
            已进入主剧情回合,
            按回合窗口裁剪历史,
            规范化环境信息,
            规范化世界状态,
            规范化剧情状态,
            processResponseCommands,
            setWorldEvents,
            set世界演变更新中,
            set世界演变状态文本,
            set世界演变最近更新时间,
            set世界演变最近摘要,
            set世界演变最近原始消息,
            追加系统消息
        }
    );

    const {
        后台执行统一规划分析
    } = 创建规划更新工作流({
        apiConfig,
        gameConfig,
        导演圣经,
        角色,
        环境,
        世界,
        战斗,
        玩家门派,
        任务列表,
        约定列表,
        历史记录,
        规划分析进行中Ref,
        开局配置,
        prompts,
        worldbooks: 世界书列表,
        规范化环境信息,
        规范化社交列表: 规范化社交列表安全,
        规范化世界状态,
        规范化战斗状态,
        规范化门派状态,
        规范化剧情状态,
        规范化剧情规划状态,
        规范化女主剧情规划状态,
        规范化同人剧情规划状态,
        规范化同人女主剧情规划状态,
        深拷贝,
        收集最近完整正文回合,
        构建最近完整正文上下文,
        去重文本数组,
        收集女主规划时间触发原因,
        收集女主正文命中原因,
        收集剧情规划时间触发原因,
        收集剧情正文命中原因,
        提取响应完整正文文本,
        设置剧情,
        设置剧情规划,
        设置女主剧情规划,
        设置同人剧情规划,
        设置同人女主剧情规划,
        performAutoSave: (...args) => performAutoSave(...args)
    });

    const { handleForceWorldEvolutionUpdate } = use世界演变控制({
        view,
        loading,
        apiConfig,
        环境,
        世界,
        世界演变更新中,
        变量生成中: 变量生成中,
        世界演变状态文本,
        世界演变最近更新时间,
        世界演变最近现实更新时间戳Ref,
        世界演变去重签名Ref,
        世界演变功能已开启,
        已进入主剧情回合,
        set世界演变状态文本,
        规范化世界状态,
        执行世界演变更新
    });

    const 等待世界演变空闲 = async (signal?: AbortSignal, timeoutMs = 20000): Promise<void> => {
        const startedAt = Date.now();
        while (世界演变进行中Ref.current) {
            if (signal?.aborted) {
                throw new DOMException('变量生成已取消', 'AbortError');
            }
            if (Date.now() - startedAt >= timeoutMs) {
                const timeoutError = new Error(`等待世界演变完成超时（${Math.max(1, Math.ceil(timeoutMs / 1000))} 秒）`);
                timeoutError.name = 'TimeoutError';
                throw timeoutError;
            }
            await new Promise<void>((resolve) => {
                window.setTimeout(resolve, 80);
            });
        }
    };

    let 执行重解析变量生成委托 = async (params: {
        snapshot: any;
        playerInput: string;
        parsedResponse: GameResponse;
    }): Promise<GameResponse> => params.parsedResponse;
    let 后台执行变量生成委托 = async (_params: any): Promise<void> => undefined;

    const {
        使用快照重建解析回合,
        updateHistoryItem,
        handleRegenerate,
        handleRetryLatestVariableGeneration,
        handleRetryLatestStage,
        handleRecoverFromParseErrorRaw,
        handlePolishTurn
    } = 创建历史回合工作流({
        历史记录,
        记忆系统,
        memoryConfig,
        gameConfig,
        apiConfig,
        prompts,
        内置提示词列表,
        世界书列表,
        loading,
        变量生成中: 变量生成中,
        记忆总结阶段,
        社交,
        visualConfig,
        visualConfigRef,
        场景图片档案Ref,
        scrollRef,
        获取会话代次: () => 会话代次Ref.current,
        获取变量队列代次: () => 变量队列代次Ref.current,
        设置开局变量续跑进度: progress => set开局变量生成进度(current => current ? progress : null),
        通知重解析异常: (message) => 推送右下角提示({ title: '回合重解析', message, tone: 'error' }),
        获取最新快照: () => 回合快照栈Ref.current[回合快照栈Ref.current.length - 1] || null,
        回档到快照,
        弹出重Roll快照,
        清理回合自动存档并重置状态,
        深拷贝,
        环境时间转标准串,
        获取开局配置: () => 开局配置,
        规范化记忆配置,
        规范化记忆系统,
        规范化社交列表: 规范化社交列表安全,
        规范化视觉设置,
        规范化场景图片档案,
        normalizeCanonicalGameTime,
        构建即时记忆条目,
        构建短期记忆条目,
        写入四段记忆,
        估算AI输出Token,
        提取解析失败原始信息,
        提取原始报错详情,
        构建标签解析选项,
        parseStoryRawText: textAIService.parseStoryRawText,
        执行正文润色,
        规范化游戏设置,
        processResponseCommands,
        按世界演变分流净化响应,
        世界演变功能已开启,
        执行世界演变更新,
        后台执行统一规划分析,
        执行地图自动更新: async ({ response, stateBase, onProgress }) => {
            const result = await 生成地图更新({
                mode: 'auto_incremental',
                apiSettings: apiConfig,
                环境: stateBase?.环境 || 环境,
                世界: stateBase?.世界 || 世界,
                社交: stateBase?.社交 || 社交,
                角色: stateBase?.角色 || 角色,
                gameConfig,
                worldbooks: 世界书列表,
                currentResponse: response,
                stateBase,
                onDelta: (_delta, accumulated) => {
                    onProgress?.({ phase: 'start', text: accumulated });
                }
            });
            if (result.commands.length > 0) {
                processResponseCommands({ ...response, tavern_commands: result.commands }, stateBase);
                void performAutoSave({ force: true });
            }
            const commandTexts = result.commands.map((cmd, index) => {
                const action = typeof cmd?.action === 'string' ? cmd.action : 'set';
                const key = typeof cmd?.key === 'string' ? cmd.key.replace(/^gameState\./, '') : '';
                if (action === 'delete') return `[#${index + 1}] delete ${key}`;
                try {
                    return `[#${index + 1}] ${action} ${key} = ${JSON.stringify(cmd?.value ?? null)}`;
                } catch {
                    return `[#${index + 1}] ${action} ${key} = ${String(cmd?.value ?? null)}`;
                }
            });
            onProgress?.({
                phase: result.phase,
                text: result.statusText || (result.ok ? '地图更新完成。' : '地图更新未产生更新。'),
                rawText: result.rawText,
                commandTexts
            });
            return result;
        },
        后台执行变量生成: (params) => 后台执行变量生成委托(params),
        执行重解析变量生成: (params) => 执行重解析变量生成委托(params),
        应用并同步记忆系统,
        performAutoSave: (...args) => performAutoSave(...args),
        设置剧情,
        设置历史记录,
        设置玩家门派,
        设置任务列表,
        设置约定列表,
        设置社交,
        设置导演圣经,
        设置上一回合导演圣经,
        setWorldEvents,
        设置剧情规划,
        设置世界,
        设置环境,
        设置角色,
        记录变量生成上下文,
        set聊天区自动滚动抑制令牌,
        获取NPC唯一标识,
        合并NPC图片档案
    });

    const {
        后台执行变量校准: 后台执行变量生成,
        后台执行变量修改,
        执行变量校准并合并响应: 执行变量生成并合并响应,
        执行重解析变量校准: 执行重解析变量生成
    } = 创建变量生成协调器({
        apiConfig,
        gameConfig,
        prompts,
        开局配置,
        内置提示词列表,
        世界书列表,
        世界演变进行中Ref,
        variableGenerationAbortControllerRef,
        set变量生成中: set变量生成中,
        深拷贝,
        世界演变功能已开启,
        等待世界演变空闲,
        收集最近变量生成上下文,
        执行变量模型校准工作流,
        合并变量生成结果到响应,
        变量生成功能已启用,
        获取变量计算接口配置,
        接口配置是否可用,
        序列化变量生成命令: 序列化变量校准命令,
        使用快照重建解析回合
    });
    后台执行变量生成委托 = 后台执行变量生成;
    执行重解析变量生成委托 = 执行重解析变量生成;

    const handleStop = () => {
        放弃待继续后续步骤();
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        if (recallAbortControllerRef.current) {
            recallAbortControllerRef.current.abort();
        }
        if (variableGenerationAbortControllerRef.current) {
            variableGenerationAbortControllerRef.current.abort();
        }
    };

    const handleCancelVariableGeneration = () => {
        if (variableGenerationAbortControllerRef.current) {
            variableGenerationAbortControllerRef.current.abort();
        }
    };

    const buildContextSnapshot = async (): Promise<上下文快照> => {
        const currentRefs = [
            apiConfig,
            gameConfig,
            memoryConfig,
            prompts,
            内置提示词列表,
            世界书列表,
            记忆系统,
            历史记录,
            社交,
            角色,
            环境,
            世界,
            战斗,
            玩家门派,
            任务列表,
            约定列表,
            剧情,
            剧情规划,
            女主剧情规划,
            同人剧情规划,
            同人女主剧情规划,
            导演圣经,
            开局配置
        ];
        const cached = 上下文快照缓存Ref.current;
        if (
            cached
            && cached.refs.length === currentRefs.length
            && cached.refs.every((item, index) => item === currentRefs[index])
        ) {
            return cached.value;
        }

        const nextSnapshot = await 构建上下文快照数据({
            apiConfig,
            gameConfig,
            memoryConfig,
            prompts,
            内置提示词列表,
            世界书列表,
            记忆系统,
            历史记录,
            社交,
            角色,
            环境,
            世界,
            战斗,
            玩家门派,
            任务列表,
            约定列表,
            剧情,
            剧情规划,
            女主剧情规划,
            同人剧情规划,
            同人女主剧情规划,
            导演圣经,
            开局配置,
            规范化环境信息,
            规范化剧情状态,
            规范化剧情规划状态,
            规范化女主剧情规划状态,
            规范化同人剧情规划状态,
            规范化同人女主剧情规划状态,
            按回合窗口裁剪历史,
            构建系统提示词
        });
        上下文快照缓存Ref.current = {
            value: nextSnapshot,
            refs: currentRefs
        };
        return nextSnapshot;
    };

    // --- 正文后暂停后续步骤（省额度模式）---
    // 玩家确认正文质量后再手动点「继续执行后续步骤」，避免不满意重ROLL 时连锁消耗变量/世界/规划/地图的额度。
    const [待继续后续步骤, set待继续后续步骤] = useState<{ 阶段摘要: string[]; 回合标识: number; 注册时间: number } | null>(null);
    const 待继续后续步骤执行Ref = useRef<{ 执行: () => Promise<void>; 放弃?: () => void } | null>(null);
    // 暂停续跑要读「玩家点击继续那一刻」的最新状态，而不是发送回合时的闭包快照。
    // 每次渲染同步一次引用（不深拷贝），续跑时再拷贝，避免暂停期间的改动被旧快照覆盖。
    const 最新回合基线Ref = useRef<null | (响应命令处理状态 & {
        导演圣经?: DirectorWorldBible;
        历史记录: 聊天记录结构[];
    })>(null);
    最新回合基线Ref.current = {
        角色,
        环境,
        社交,
        世界,
        战斗,
        玩家门派,
        任务列表,
        约定列表,
        剧情,
        剧情规划,
        女主剧情规划,
        导演圣经,
        历史记录
    };

    const 放弃待继续后续步骤 = () => {
        待继续后续步骤执行Ref.current?.放弃?.();
        待继续后续步骤执行Ref.current = null;
        set待继续后续步骤(null);
    };

    const 注册待继续后续步骤 = (payload: { 阶段摘要: string[]; 回合标识?: number; 执行: () => Promise<void>; 放弃?: () => void }) => {
        待继续后续步骤执行Ref.current?.放弃?.();
        待继续后续步骤执行Ref.current = payload;
        set待继续后续步骤({
            阶段摘要: Array.isArray(payload.阶段摘要) ? [...payload.阶段摘要] : [],
            回合标识: Number(payload.回合标识) || 0,
            注册时间: Date.now()
        });
    };

    const 继续执行后续步骤 = async () => {
        const pending = 待继续后续步骤执行Ref.current;
        if (!pending) {
            set待继续后续步骤(null);
            return;
        }
        // 兜底：暂停期间若发生过回档/读档/快速重开，历史记录的最后一轮已经不是注册时那一回合，
        // 此时旧闭包里的状态快照已经和新状态对不上，直接丢弃比把旧命令叠上去安全。
        const 当前回合标识 = (() => {
            for (let i = 历史记录.length - 1; i >= 0; i -= 1) {
                const item = 历史记录[i];
                if (item?.role === 'assistant') return Number(item.timestamp) || 0;
            }
            return 0;
        })();
        const 注册回合标识 = Number(待继续后续步骤?.回合标识) || 0;
        待继续后续步骤执行Ref.current = null;
        set待继续后续步骤(null);
        // 只要注册时的回合标识对不上（包括历史被清空导致当前标识为 0），就丢弃续跑：
        // 旧闭包里的状态快照已经和新局面对不上，执行只会把上一局的命令叠到当前状态上。
        if (!注册回合标识 || 注册回合标识 !== 当前回合标识) {
            pending.放弃?.();
            推送右下角提示({
                title: '后续步骤已取消',
                message: '上一回合已被回档或读档，本次未执行的后续步骤已失效。',
                tone: 'info'
            });
            return;
        }
        await pending.执行();
    };

    // --- Core Send Logic ---
    const handleSend = async (
        content: string,
        isStreaming: boolean = true,
        options?: 发送选项
    ): Promise<发送结果> => {
        放弃待继续后续步骤();
        // 主行动优先：先使正在进行的侧聊结果失效，避免迟到回复落入本次主回合快照。
        终止当前角色对话(true);
        清空开局阶段进度();
        if (variableGenerationAbortControllerRef.current) {
            variableGenerationAbortControllerRef.current.abort();
        }
        const generation = 会话代次Ref.current;
        const promptPool = (Array.isArray(prompts) && prompts.length > 0) ? prompts : await ensurePromptsLoaded();
        if (generation !== 会话代次Ref.current) return { cancelled: true };
        return 执行主剧情发送工作流(
            content,
            isStreaming,
            {
                历史记录,
                场外对话: 场外对话Ref.current,
                场外交易暂存: 场外交易暂存Ref.current,
                场外战果暂存: 场外战果暂存Ref.current,
                记忆系统,
                角色,
                环境,
                社交,
                世界,
                战斗,
                玩家门派,
                任务列表,
                约定列表,
                剧情,
                剧情规划,
                女主剧情规划,
                同人剧情规划,
                同人女主剧情规划,
                导演圣经,
                上一回合导演圣经,
                worldEvents,
                开局配置,
                游戏初始时间,
                叙事平静值,
                叙事平静值配置,
                loading,
                gameConfig,
                apiConfig,
                memoryConfig,
                visualConfig,
                sceneImageArchive: 场景图片档案,
                prompts: promptPool,
                内置提示词列表,
                世界书列表
            },
            {
                abortControllerRef,
                recallAbortControllerRef,
                前台发送序号Ref,
                获取会话代次: () => 会话代次Ref.current,
                获取最新角色Snapshot: () => 最新回合基线Ref.current?.角色 || 角色,
                setLoading,
                set后台队列处理中,
                注册待继续后续步骤,
                获取续跑状态快照: () => {
                    const latest = 最新回合基线Ref.current;
                    if (!latest) return null;
                    return {
                        命令基线: {
                            角色: 深拷贝(latest.角色),
                            环境: 深拷贝(latest.环境),
                            社交: 深拷贝(latest.社交),
                            世界: 深拷贝(latest.世界),
                            战斗: 深拷贝(latest.战斗),
                            玩家门派: 深拷贝(latest.玩家门派),
                            任务列表: 深拷贝(latest.任务列表),
                            约定列表: 深拷贝(latest.约定列表),
                            剧情: 深拷贝(latest.剧情),
                            女主剧情规划: 深拷贝(latest.女主剧情规划)
                        },
                        历史: 深拷贝(latest.历史记录),
                        场外对话: 深拷贝(场外对话Ref.current || []),
                        场外交易暂存: 深拷贝(场外交易暂存Ref.current || []),
                        场外战果暂存: 深拷贝(场外战果暂存Ref.current || [])
                    };
                },
                setShowSettings,
                设置角色,
                设置环境,
                设置社交: 同步设置社交,
                设置世界,
                设置剧情,
                设置剧情规划,
                设置女主剧情规划,
                设置任务列表,
                设置战斗,
                设置玩家门派,
                设置约定列表,
                设置导演圣经,
                设置上一回合导演圣经,
                setWorldEvents,
                设置历史记录,
                设置叙事平静值,
                应用并同步记忆系统,
                构建系统提示词,
                processResponseCommands,
                performAutoSave,
                清空场外对话暂存,
                清空场外交易暂存,
                清空场外战果暂存,
                执行NPC变量自动备份: (socialSnapshot, options) => {
                    void 自动备份NPC变量(socialSnapshot, options).catch((error) => {
                        recordDiagnosticLog('warn', ['NPC变量自动备份失败', {
                            message: error?.message || '',
                            stack: typeof error?.stack === 'string' ? error.stack : undefined
                        }]);
                        console.warn('NPC变量自动备份失败', error);
                    });
                },
                执行正文润色,
                执行世界演变更新,
                触发新增NPC自动生图,
                触发对白NPC头像补全,
                检查主角每回合生图: (player) => {
                    const handler = 主角每回合生图检查器Ref.current;
                    if (typeof handler !== 'function') return;
                    try {
                        handler(player);
                    } catch (error) {
                        console.warn('主角每回合生图检查器异常，已避免打断主线流程', error);
                    }
                },
                触发场景自动生图,
                应用常驻壁纸为背景,
                提取新增NPC列表,
                推入重Roll快照,
                弹出重Roll快照: () => 弹出重Roll快照() || undefined,
                回档到快照,
                深拷贝,
                按回合窗口裁剪历史,
                规范化环境信息,
                规范化剧情状态,
                规范化剧情规划状态,
                规范化女主剧情规划状态,
                规范化同人剧情规划状态,
                规范化同人女主剧情规划状态,
                规范化世界状态,
                游戏设置启用自动重试,
                执行带自动重试的生成请求,
                更新流式草稿为自动重试提示,
                提取解析失败原始信息,
                提取原始报错详情,
                格式化错误详情,
                获取原始AI消息,
                估算消息Token,
                估算AI输出Token,
                计算回复耗时秒,
                文章优化功能已开启,
                后台执行统一规划分析,
                后台执行变量生成,
                执行变量生成并合并响应
            },
            options
        );
    };

    const {
        savePngStylePreset: 保存PNG画风预设,
        deletePngStylePreset: 删除PNG画风预设,
        setCurrentPngStylePreset: 设置当前PNG画风预设,
        getCurrentPngStylePreset: 获取当前PNG画风预设摘要,
        parsePngStylePreset,
        exportPngStylePresets: 导出PNG画风预设,
        importPngStylePresets: 导入PNG画风预设,
        saveCharacterAnchor: 保存角色锚点,
        deleteCharacterAnchor: 删除角色锚点,
        setCurrentCharacterAnchor: 设置当前角色锚点,
        getCharacterAnchor: 读取角色锚点,
        getCharacterAnchorByNpcId: 按NPC读取角色锚点,
        getPlayerCharacterAnchor: 读取主角角色锚点,
        getSceneCharacterAnchors: 提取场景角色锚点,
        extractCharacterAnchor: 提取角色锚点,
        extractPlayerCharacterAnchor: 提取主角角色锚点
    } = 创建图片预设工作流({
        获取接口配置: () => apiConfigRef.current,
        更新接口配置: updateApiConfig,
        加载图片AI服务,
        推送右下角提示,
        保存图片资源: dbService.保存图片资源,
        获取社交列表: () => 社交Ref.current,
        获取角色: () => 角色,
        获取开局配置: () => 开局配置,
        isCultivationSystemEnabled: 读取修炼体系开关
    });

    const updateMemorySystem = (nextMemory: 记忆系统结构) => {
        const normalized = 规范化记忆系统(nextMemory);
        应用并同步记忆系统(normalized);
    };

    const 存档格式版本 = 3;
    const 自动存档最小间隔毫秒 = 30000;
    const 重置读档瞬态状态 = () => {
        更新会话代次();
        放弃待继续后续步骤();
        自动记忆总结暂停Ref.current = true;
        清空变量生成上下文缓存();
        世界演变进行中Ref.current = false;
        世界演变去重签名Ref.current = '';
        set世界演变更新中(false);
        set世界演变状态文本('世界演变待命');
        set世界演变最近更新时间(null);
        世界演变最近现实更新时间戳Ref.current = 0;
        set世界演变最近摘要([]);
        set世界演变最近原始消息('');
        set待处理记忆总结任务(null);
        set记忆总结阶段('idle');
        set记忆总结草稿('');
        set记忆总结错误('');
        set待处理NPC记忆总结队列([]);
        setNPC记忆总结阶段('idle');
        setNPC记忆总结草稿('');
        setNPC记忆总结错误('');
    };

    const 读档后重置上下文 = () => {
        清空变量生成上下文缓存();
        自动记忆总结暂停Ref.current = false;
    };

    const {
        handleSaveGame,
        performAutoSave,
        handleLoadGame
    } = 创建存读档工作流({
        存档格式版本,
        自动存档最小间隔毫秒,
        深拷贝,
        历史记录,
        场外对话,
        场外交易暂存: 场外交易暂存Ref.current,
        场外战果暂存: 场外战果暂存Ref.current,
        worldEvents,
        角色,
        环境,
        社交,
        世界,
        战斗,
        玩家门派,
        任务列表,
        约定列表,
        剧情,
        剧情规划,
        女主剧情规划,
        同人剧情规划,
        同人女主剧情规划,
        导演圣经,
        上一回合导演圣经,
        记忆系统,
        叙事平静值,
        openingConfig: 开局配置,
        提示词池: prompts,
        游戏初始时间,
        gameConfig,
        memoryConfig,
        获取当前视觉设置快照: () => 规范化视觉设置(深拷贝(visualConfigRef.current || visualConfig)),
        获取当前场景图片档案快照: () => 规范化场景图片档案(深拷贝(场景图片档案Ref.current || 场景图片档案)),
        获取角色锚点列表: () => 规范化接口设置(apiConfigRef.current).功能模型占位.角色锚点列表,
        获取当前角色锚点ID: () => 规范化接口设置(apiConfigRef.current).功能模型占位.当前角色锚点ID,
        构建完整地点文本,
        规范化环境信息,
        规范化世界状态,
        规范化战斗状态,
        规范化门派状态,
        规范化剧情状态,
        规范化剧情规划状态,
        规范化女主剧情规划状态,
        规范化同人剧情规划状态,
        规范化同人女主剧情规划状态,
        规范化记忆系统,
        规范化可选开局配置,
        规范化记忆配置,
        规范化游戏设置,
        规范化视觉设置,
        规范化场景图片档案,
        规范化角色物品容器映射,
        规范化社交列表: 规范化社交列表安全,
        获取当前提示词池: () => prompts,
        创建开场空白环境,
        创建开场空白世界,
        创建开场空白战斗,
        创建空门派状态,
        创建开场空白剧情,
        应用并同步记忆系统,
        setHasSave,
        setGameConfig,
        setMemoryConfig,
        设置视觉设置: 应用视觉设置到状态,
        设置场景图片档案: 应用场景图片档案到状态,
        设置游戏初始时间,
        设置角色锚点列表: (value) => {
            void updateApiConfig(config => ({
                ...config,
                功能模型占位: {
                    ...config.功能模型占位,
                    角色锚点列表: Array.isArray(value) ? value : []
                }
            }));
        },
        设置当前角色锚点ID: (value) => {
            void updateApiConfig(config => ({
                ...config,
                功能模型占位: {
                    ...config.功能模型占位,
                    当前角色锚点ID: typeof value === 'string' ? value : ''
                }
            }));
        },
        setView,
        setShowSaveLoad,
        设置最近开局配置,
        设置角色,
        设置环境,
        设置社交,
        设置世界,
        设置战斗,
        设置玩家门派,
        设置任务列表,
        设置约定列表,
        设置剧情,
        设置剧情规划,
        设置女主剧情规划,
        设置同人剧情规划,
        设置同人女主剧情规划,
        设置导演圣经,
        设置上一回合导演圣经,
        setWorldEvents,
        设置开局配置,
         设置提示词池: setPrompts,
         设置历史记录,
         设置叙事平静值,
         设置场外对话: 替换场外对话,
         设置场外交易暂存: 替换场外交易暂存,
         设置场外战果暂存: 替换场外战果暂存,
         推送通知: 推送右下角提示,
         清空重Roll快照,
        推入重Roll快照,
        重置自动存档状态,
        切换生图存档作用域,
        清除开局提示词基线,
        最近自动存档时间戳Ref,
        最近自动存档签名Ref,
        读档前重置瞬态状态: 重置读档瞬态状态,
        读档后重置上下文,
        读档后定位到最新回合: () => set聊天区强制置底令牌(prev => prev + 1)
    });

    const {
        handleStartNewGameWizard,
        generateOpeningStory,
        handleGenerateWorld,
        handleReturnToHome,
        handleQuickRestart
    } = 创建会话生命周期工作流({
        apiConfig,
        gameConfig,
        memoryConfig,
        view,
        prompts,
        历史记录,
        记忆系统,
        社交,
        环境,
        角色,
        世界,
        战斗,
        玩家门派,
        任务列表,
        约定列表,
        剧情,
        剧情规划,
        女主剧情规划,
        同人剧情规划,
        同人女主剧情规划,
        导演圣经,
        开局配置,
        内置提示词列表,
        世界书列表,
        loading,
        最近开局配置,
        worldEvents,
        abortControllerRef,
        放弃待继续后续步骤,
        ensurePromptsLoaded,
        setView,
        setPrompts,
        setLoading,
        setShowSettings,
        设置历史记录,
        设置最近开局配置,
        设置游戏设置: setGameConfig,
        清空重Roll快照,
        推入重Roll快照,
        重置自动存档状态,
        捕获开局提示词基线,
        恢复开局提示词基线,
        清除开局提示词基线,
        删除本局开局自动存档,
        设置角色,
        设置环境,
        设置游戏初始时间,
        设置社交,
        设置世界,
        设置战斗,
        设置玩家门派,
        设置任务列表,
        设置约定列表,
        设置剧情,
        设置剧情规划,
        设置女主剧情规划,
        设置同人剧情规划,
        设置同人女主剧情规划,
        设置导演圣经,
        设置上一回合导演圣经,
        清空场外交易暂存,
        清空场外战果暂存,
        更新会话代次,
        读取会话代次: () => 会话代次Ref.current,
        设置开局配置,
        设置叙事平静值,
        设置开局主剧情进度: set开局主剧情进度,
        设置开局导演进度: set开局导演进度,
        设置开局文章优化进度: set开局文章优化进度,
        设置开局变量生成进度: set开局变量生成进度,
        请求开局阶段失败决策,
        读取开局变量模型容量: api => variableReviewActionsRef.current?.getCachedVariableModelMetadata(api),
        设置开局世界演变进度: set开局世界演变进度,
        设置开局规划进度: set开局规划进度,
        设置开局地图更新进度: set开局地图更新进度,
        setWorldEvents,
        应用并同步记忆系统,
         清空变量生成上下文缓存,
        清空NPC生图等待队列,
        创建开场基础状态,
        构建前端清空开场状态,
        创建开场命令基态,
        创建开场空白环境,
        创建开场空白世界,
        创建开场空白战斗,
        创建空门派状态,
        创建开场空白剧情,
        创建空剧情规划,
        创建空记忆系统,
        应用开场基态,
        追加系统消息,
        记录变量生成上下文,
        深拷贝,
        performAutoSave,
        构建系统提示词,
        processResponseCommands,
        规范化环境信息,
        规范化剧情状态,
        规范化剧情规划状态,
        规范化女主剧情规划状态,
        规范化同人剧情规划状态,
        规范化同人女主剧情规划状态,
        规范化角色物品容器映射,
        规范化社交列表: 规范化社交列表安全,
        规范化世界状态,
        规范化战斗状态,
        规范化门派状态,
        游戏设置启用自动重试,
        执行带自动重试的生成请求,
        更新流式草稿为自动重试提示,
        提取解析失败原始信息,
        获取原始AI消息,
        估算消息Token,
        估算AI输出Token,
        计算回复耗时秒,
        文章优化功能已开启,
        执行正文润色,
        触发新增NPC自动生图,
        触发主角自动生图: (player) => {
            const handler = 主角自动生图处理器Ref.current;
            if (typeof handler !== 'function') return;
            try {
                handler(player);
            } catch (error) {
                console.warn('主角自动生图处理器异常，已避免打断开局流程', error);
            }
        },
        触发场景自动生图,
        提取新增NPC列表,
        获取当前视觉设置快照: () => 规范化视觉设置(深拷贝(visualConfigRef.current || visualConfig)),
        获取当前场景图片档案快照: () => 规范化场景图片档案(深拷贝(场景图片档案Ref.current || 场景图片档案)),
        设置场景图片档案: 应用场景图片档案到状态,
        设置角色锚点列表: (value) => {
            void updateApiConfig(config => ({
                ...config,
                功能模型占位: {
                    ...config.功能模型占位,
                    角色锚点列表: Array.isArray(value) ? value : []
                }
            }));
        },
        设置当前角色锚点ID: (value) => {
            void updateApiConfig(config => ({
                ...config,
                功能模型占位: {
                    ...config.功能模型占位,
                    当前角色锚点ID: typeof value === 'string' ? value : ''
                }
            }));
        },
        切换生图存档作用域
    });

    const {
        createNpcManually,
        updateNpcManually,
        deleteNpcManually,
        uploadNpcImageToSlot,
        updateNpcMajorRole,
        updateNpcPresence,
        removeNpc
    } = 创建手动NPC工作流({
        获取环境: () => 环境,
        环境时间转标准串,
        规范化社交列表: 规范化社交列表安全,
        设置社交: 同步设置社交,
        获取玩家门派: () => 玩家门派,
        设置玩家门派,
        执行社交自动存档: (socialSnapshot, sectSnapshot) => {
            void performAutoSave({ social: socialSnapshot, sect: sectSnapshot, history: 历史记录, force: true });
        },
        执行NPC变量本地备份: (socialSnapshot, options) => {
            void 保存NPC变量本地备份(socialSnapshot, {
                来源: 'before_manual_delete',
                标签: options?.标签
            }).catch((error) => {
                recordDiagnosticLog('warn', ['删除NPC前本地备份失败', {
                    message: error?.message || '',
                    stack: typeof error?.stack === 'string' ? error.stack : undefined
                }]);
                console.warn('删除 NPC 前本地备份失败', error);
            });
        },
        保存图片资源: dbService.保存图片资源
    });

    const restoreNpcVariableBackup = (backupSocialList: NPC结构[]) => {
        const retained = 合并保留既有NPC列表(backupSocialList, 社交, 角色?.姓名);
        const restored = 应用并同步社交列表(retained.列表, { 静默NPC总结提示: true });
        推送右下角提示({
            title: 'NPC 变量已恢复',
            message: retained.恢复数量 > 0
                ? `已从本地备份恢复 ${retained.恢复数量} 个缺失 NPC。`
                : '当前 NPC 列表已与备份对齐，没有发现缺失角色。',
            tone: 'success'
        });
        return restored;
    };

    const {
        updateRuntimeVariableSection,
        applyRuntimeVariableCommand,
        removeTask,
        removeAgreement
    } = 创建运行时变量工作流({
        获取历史记录: () => 历史记录,
        深拷贝,
        获取当前状态: () => ({
            角色,
            环境,
            社交,
            世界,
            战斗,
            剧情,
            剧情规划,
            女主剧情规划,
            同人剧情规划,
            同人女主剧情规划,
            玩家门派,
            任务列表,
            约定列表,
            记忆系统
        }),
        规范化角色物品容器映射,
        规范化环境信息,
        规范化社交列表: 规范化社交列表安全,
        规范化世界状态,
        规范化战斗状态,
        规范化剧情状态,
        规范化剧情规划状态,
        规范化女主剧情规划状态,
        规范化同人剧情规划状态,
        规范化同人女主剧情规划状态,
        规范化门派状态,
        规范化记忆系统,
        环境时间转标准串,
        获取开局配置: () => 开局配置,
        设置角色,
        设置环境,
        设置社交,
        设置世界,
        设置战斗,
        设置剧情,
        设置剧情规划,
        设置女主剧情规划,
        设置同人剧情规划,
        设置同人女主剧情规划,
        设置玩家门派,
        设置任务列表,
        设置约定列表,
        应用并同步记忆系统,
        performAutoSave,
        女主规划已启用: () => {
            const normalizedRuntimeConfig = 规范化游戏设置(gameConfig);
            return 开局配置?.启用女主剧情规划 !== undefined
                ? 开局配置.启用女主剧情规划 === true
                : normalizedRuntimeConfig.启用女主剧情规划 === true;
        }
    });

    const variableReviewBridge = {
        input: {
            currentState: { 角色, 环境, 社交, 世界, 战斗, 玩家门派, 任务列表, 约定列表, 剧情, 剧情规划, 女主剧情规划, 同人剧情规划, 同人女主剧情规划, 记忆系统 },
            history: 历史记录,
            turnInProgress: view !== 'game' || loading || 变量生成中 || 后台队列处理中 || 世界演变更新中
        } as VariableReviewInput,
        dependencies: { apiConfig, gameConfig, openingConfig: 开局配置, promptPool: prompts },
        setters: { 角色: 设置角色, 环境: 设置环境, 社交: 同步设置社交, 世界: 设置世界, 战斗: 设置战斗, 玩家门派: 设置玩家门派, 任务列表: 设置任务列表, 约定列表: 设置约定列表 },
        performAutoSave
    };
    const variableReviewBridgeRef = useRef(variableReviewBridge);
    variableReviewBridgeRef.current = variableReviewBridge;
    const commitVariableBusinessState = (next: 响应命令处理状态, changes: { path: string }[]) => {
        const bridge = variableReviewBridgeRef.current;
        const changedRoots = new Set(changes.map(change => change.path.split(/[.\[]/)[0]));
        Object.entries(bridge.setters).forEach(([root, setter]) => {
            if (changedRoots.has(root)) (setter as (value: any) => void)(next[root as keyof typeof next]);
        });
        bridge.input = { ...bridge.input, currentState: next };
    };
    const saveVariableBusinessState = async (next: 响应命令处理状态, history: 聊天记录结构[]) => {
        // 显式传入全部业务域，避免React状态尚未刷新时保存旧闭包中的值。
        const saved = await variableReviewBridgeRef.current.performAutoSave({
            role: next.角色, env: next.环境, social: next.社交, world: next.世界, battle: next.战斗,
            sect: next.玩家门派, tasks: next.任务列表, agreements: next.约定列表,
            story: next.剧情, storyPlan: next.剧情规划, heroinePlan: next.女主剧情规划,
            fandomStoryPlan: next.同人剧情规划, fandomHeroinePlan: next.同人女主剧情规划,
            history, force: true
        });
        if (!saved) throw new Error('存档入口未返回已保存的存档');
        return saved;
    };
    const 构建当前变量操作依赖 = () => ({
        getCurrent: () => {
            const live = variableReviewBridgeRef.current.input;
            return { state: { ...live.currentState, 社交: 社交Ref.current }, history: live.history };
        },
        getSession: () => 会话代次Ref.current,
        getGeneration: () => 变量队列代次Ref.current,
        busy: variableReviewBridgeRef.current.input.turnInProgress || Boolean(variableGenerationAbortControllerRef.current),
        pending: Boolean(待继续后续步骤执行Ref.current),
        undoHistory: 变量修改撤销历史Ref.current,
        commit: commitVariableBusinessState,
        save: saveVariableBusinessState
    });
    const handleEditLatestVariables = (request: string, options?: VariableEditOptions) => {
        const api = 获取变量计算接口配置(apiConfig);
        return 执行当前变量修改(request, options, {
            ...构建当前变量操作依赖(),
            channelName: api?.名称 || api?.供应商,
            modelName: api?.model,
            requestEdit: 后台执行变量修改,
            preview: (response, base, onCommandDiagnostic) => processResponseCommands(response, base, {
                executionMode: 'edit-preview', applyState: false, onCommandDiagnostic
            })
        });
    };
    const handleUndoLatestVariableEdit = (options?: VariableEditOptions) => (
        撤销最近一次变量修改(options, 构建当前变量操作依赖())
    );
    const latestVariableEditTurn = 选取变量修改回合(历史记录);
    const variableEditUndoCount = 读取变量修改撤销次数(变量修改撤销历史Ref.current, {
        turn: latestVariableEditTurn, session: 会话代次Ref.current, generation: 变量队列代次Ref.current
    });
    useEffect(() => {
        const journal = 变量修改撤销历史Ref.current;
        // 普通续跑落地会替换已完成回合，不沿用旧撤销，哪怕碰巧结算成相同值。
        if (journal.scope && !读取变量修改撤销次数(journal, {
            turn: 选取变量修改回合(variableReviewBridgeRef.current.input.history),
            session: 会话代次Ref.current, generation: 变量队列代次Ref.current
        })) 清空变量修改撤销历史(journal);
    }, [latestVariableEditTurn]);
    const variableReviewActionsRef = useRef<(VariableReviewActions & Pick<ReturnType<typeof createVariableReviewConfigurationActions>, 'getCachedVariableModelMetadata'>) | null>(null);
    if (!variableReviewActionsRef.current) {
        const configuration = createVariableReviewConfigurationActions(() => variableReviewBridgeRef.current.dependencies.apiConfig);
        variableReviewActionsRef.current = { ...createVariableReviewActions({
            getInput: () => {
                const latest = variableReviewBridgeRef.current.input;
                // 请求Ref即时更新，覆盖loading尚未触发React重渲染的短窗口。
                const requestActive = [abortControllerRef.current, variableGenerationAbortControllerRef.current].some(controller => controller && !controller.signal.aborted);
                return { ...latest, turnInProgress: latest.turnInProgress || requestActive, currentState: { ...latest.currentState, 社交: 社交Ref.current }, beforeTurn: findVariableReviewBeforeTurn(latest.history, 回合快照栈Ref.current) };
            },
            getDependencies: () => ({ ...variableReviewBridgeRef.current.dependencies, reviewSettings: configuration.peekSettings() }),
            saveSettings: configuration.saveVariableReviewSettings,
            getModelMetadata: configuration.getVariableReviewModelMetadata,
            commitState: commitVariableBusinessState,
            saveState: saveVariableBusinessState
        }), ...configuration };
    }
    const variableReviewRevision = useMemo(() => ({}), [角色, 环境, 社交, 世界, 战斗, 玩家门派, 任务列表, 约定列表, 剧情, 剧情规划, 女主剧情规划, 同人剧情规划, 同人女主剧情规划, 记忆系统, 历史记录, loading, 变量生成中, 后台队列处理中, 世界演变更新中, view, 可重Roll计数]);
    useEffect(() => () => variableReviewActionsRef.current?.cancelVariableReview(), []);

    const {
        generateNpcImageManually,
        generateNpcSecretPartImage,
        retryNpcImageGeneration
    } = 创建手动图片动作工作流({
        获取社交列表: () => 社交Ref.current,
        获取开局配置: () => 开局配置,
        NSFW模式已启用: () => gameConfig?.启用NSFW模式 === true,
        男娘NSFW内容已启用,
        记录后台手动生图监控: (payload) => {
            后台手动生图监控Ref.current.push(payload);
        },
        记录后台私密生图监控: (payload) => {
            后台私密生图监控Ref.current.push(payload);
        },
        推送右下角提示,
        执行单个NPC生图,
        执行NPC香闺秘档部位生图
    });

    const {
        updatePlayerAvatar: 更新玩家头像,
        updatePlayerPortrait: 更新玩家立绘,
        selectPlayerAvatarImage: 选择主角头像图片,
        clearPlayerAvatarImage: 清除主角头像图片,
        selectPlayerPortraitImage: 选择主角立绘图片,
        clearPlayerPortraitImage: 清除主角立绘图片,
        selectPlayerPortrait: 选择主角立绘,
        removePlayerImageRecord: 删除主角图片记录,
        generatePlayerImageManually: 生成主角图片,
        generatePlayerImagesAutomatically: 自动生成主角图片,
        ensurePlayerAvatarEachTurn: 检查主角每回合头像,
        generatePlayerSecretPartImage: 生成主角私密部位图片
    } = 创建主角图片工作流({
        获取角色: () => 角色,
        设置角色,
        规范化角色物品容器映射,
        执行自动存档: performAutoSave,
        获取历史记录: () => 历史记录,
        推送右下角提示,
        保存图片资源: dbService.保存图片资源,
        加载NPC生图工作流,
        apiConfig,
        获取文生图接口配置,
        获取生图词组转化器接口配置,
        获取生图画师串预设,
        获取当前PNG画风预设: (presetId?: string) => 获取当前PNG画风预设摘要(presetId, 'npc'),
        读取主角角色锚点,
        提取主角角色锚点,
        自动角色锚点已启用,
        获取词组转化器预设提示词,
        接口配置是否可用,
        读取文生图功能配置,
        主角生图进行中集合: 主角生图进行中Ref.current,
        提取主角生图基础数据: (character) => 提取主角生图基础数据(character, {
            cultivationSystemEnabled: 读取修炼体系开关(),
            openingConfig: 开局配置
        }),
        创建NPC生图任务,
        生成NPC生图记录ID,
        追加NPC生图任务,
        更新NPC生图任务,
        构建文生图额外要求
    });
    主角自动生图处理器Ref.current = (player: 角色数据结构) => {
        if (typeof 自动生成主角图片 !== 'function') {
            console.warn('主角自动生图方法尚未就绪，跳过本次自动触发');
            return;
        }
        void 自动生成主角图片(player).catch(() => undefined);
    };
    主角每回合生图检查器Ref.current = (player: 角色数据结构) => {
        if (typeof 检查主角每回合头像 !== 'function') {
            console.warn('主角每回合头像检查方法尚未就绪，跳过本次自动触发');
            return;
        }
        void 检查主角每回合头像(player).catch(() => undefined);
    };

    const 最新AI回合可继续变量生成 = 最新AI消息可继续变量生成(历史记录);

    const 修正游戏初始时间 = (nextTime: string): 游戏初始时间修复结果 => {
        const canonical = normalizeCanonicalGameTime((nextTime || '').trim());
        if (!canonical) {
            return { ok: false, message: '游戏初始时间格式无效。' };
        }
        设置游戏初始时间(canonical);
        return {
            ok: true,
            message: '已修正历程起始时间，请手动保存进度。',
            value: canonical
        };
    };

    return {
        state: gameState,
        meta: {
            canRerollLatest: 可重Roll计数 > 0,
            reRollCount: 可重Roll计数,
            rerollableUserIndexes: 可重跑回合索引,
            canRetryLatestVariableGeneration: 可重Roll计数 > 0 && 最新AI回合可继续变量生成,
            canEditLatestVariables: Boolean(latestVariableEditTurn),
            variableEditUndoCount,
            variableQueueGeneration: 变量队列代次Ref.current,
            canQuickRestart: Boolean(最近开局配置),
            worldEvolutionEnabled: 已进入主剧情回合() && apiConfig?.功能模型占位?.世界演变功能启用 !== false && 接口配置是否可用(获取世界演变接口配置(apiConfig)),
            worldEvolutionUpdating: 世界演变更新中,
            worldEvolutionStatus: 世界演变状态文本,
            worldEvolutionLastUpdatedAt: 世界演变最近更新时间,
            worldEvolutionLastSummary: 世界演变最近摘要,
            worldEvolutionLastRawText: 世界演变最近原始消息,
            memorySummaryOpen: Boolean(待处理记忆总结任务) && 记忆总结阶段 === 'review' && Boolean(记忆总结错误),
            memorySummaryStage: 记忆总结阶段,
            memorySummaryTask: 待处理记忆总结任务,
            memorySummaryDraft: 记忆总结草稿,
            memorySummaryError: 记忆总结错误,
            npcMemorySummaryOpen: !Boolean(待处理记忆总结任务) && Boolean(待处理NPC记忆总结队列[0]) && NPC记忆总结阶段 === 'review' && Boolean(NPC记忆总结错误),
            npcMemorySummaryStage: NPC记忆总结阶段,
            npcMemorySummaryTask: 待处理NPC记忆总结队列[0] || null,
            npcMemorySummaryDraft: NPC记忆总结草稿,
            npcMemorySummaryError: NPC记忆总结错误,
            npcMemorySummaryQueueLength: 待处理NPC记忆总结队列.length,
            imageGenerationQueue: NPC生图任务队列,
            sceneImageArchive: 场景图片档案,
            sceneImageQueue: 场景生图任务队列,
            variableGenerationRunning: 变量生成中,
            variableReviewRevision,
            postStoryQueueRunning: 后台队列处理中,
            pendingPostStoryQueue: 待继续后续步骤,
            openingStageFailure,
            openingMainStoryProgress: 开局主剧情进度,
            openingDirectorProgress: 开局导演进度,
            openingPolishProgress: 开局文章优化进度,
            openingWorldEvolutionProgress: 开局世界演变进度,
            openingPlanningProgress: 开局规划进度,
            openingVariableGenerationProgress: 开局变量生成进度,
            openingMapUpdateProgress: 开局地图更新进度,
            builtinPromptEntries: 内置提示词列表,
            worldbooks: 世界书列表,
            worldbookPresetGroups: 世界书预设组列表,
            notifications: 右下角提示列表,
            chatScrollSuppressToken: 聊天区自动滚动抑制令牌,
            chatForceScrollToken: 聊天区强制置底令牌
        },
        setters: {
            setShowSettings, setShowInventory, setShowEquipment, setShowBattle, setShowSocial, setShowTeam, setShowKungfu, setShowSkills, setShowWorld, setShowMap, setShowSect, setShowTask, setShowAgreement, setShowStory, setShowHeroinePlan, setShowMemory, setShowSaveLoad,
            setShowInteractionHub, setInteractionHubTab,
            setActiveTab, setCurrentTheme,
            setApiConfig, setVisualConfig, setImageManagerConfig, setPrompts,
            setCharacter: 设置角色,
            setSocial: 同步设置社交,
            setPlayerSect: 设置玩家门派,
            setWorld: 设置世界
        },
        actions: {
            resolveOpeningStageFailure,
            handleSend,
            handleStop,
            handleCancelVariableGeneration,
            handleContinuePostStoryQueue: 继续执行后续步骤,
            handleAbandonPostStoryQueue: 放弃待继续后续步骤,
            // 重ROLL 会回档到本回合之前，挂起的后续步骤必须一起丢弃，否则旧命令会叠到回档后的状态上。
            handleRegenerate: async () => {
                放弃待继续后续步骤();
                return handleRegenerate();
            },
            handleEditRerollFromTurn: (userIndex: number, playerInput: string) => {
                放弃待继续后续步骤();
                return 准备编辑重跑回合(userIndex, playerInput);
            },
            handleRetryLatestVariableGeneration,
            handleEditLatestVariables,
            handleUndoLatestVariableEdit,
            handleRetryLatestStage,
            handlePolishTurn,
            handleRoleChatSend: 执行角色对话请求,
            handleRoleChatReroll: 重Roll角色对话请求,
            handleGroupRoleChatSend: 执行角色群聊请求,
            stopRoleChat: () => 终止当前角色对话(false),
            discardRoleChat: () => 终止当前角色对话(true),
            清空场外对话暂存,
            追加场外交易记录,
            清空场外交易暂存,
            追加场外战果记录,
            清空场外战果暂存,
            handleRecoverFromParseErrorRaw,
            saveSettings, saveVisualSettings, saveImageManagerSettings, saveGameSettings, saveMemorySettings,
            saveBuiltinPromptEntries,
            saveWorldbooks, saveWorldbookPresetGroups,
            updatePrompts, updateFestivals,
            handleSaveGame, handleLoadGame, performAutoSave,
            修正游戏初始时间,
            updateHistoryItem,
            updateMemorySystem,
            createNpcManually,
            updateNpcManually,
            deleteNpcManually,
            restoreNpcVariableBackup,
            uploadNpcImageToSlot,
            updateRuntimeVariableSection,
            applyRuntimeVariableCommand,
            ...variableReviewActionsRef.current,
            handleStartNewGameWizard,
            handleGenerateWorld,
            handleQuickRestart,
            handleReturnToHome,
            updateNpcMajorRole,
            updateNpcPresence,
            removeNpc,
            removeTask,
            removeAgreement,
            generateNpcImageManually,
            generateNpcSecretPartImage,
            retryNpcImageGeneration,
            updatePlayerAvatar: 更新玩家头像,
            updatePlayerPortrait: 更新玩家立绘,
            generatePlayerImageManually: 生成主角图片,
            generatePlayerSecretPartImage: 生成主角私密部位图片,
            selectPlayerAvatarImage: 选择主角头像图片,
            clearPlayerAvatarImage: 清除主角头像图片,
            selectPlayerPortraitImage: 选择主角立绘图片,
            clearPlayerPortraitImage: 清除主角立绘图片,
            selectPlayerPortrait: 选择主角立绘,
            removePlayerImageRecord: 删除主角图片记录,
            generateSceneImageManually: 生成场景壁纸,
            selectNpcAvatarImage: 选择NPC头像图片,
            selectNpcPortraitImage: 选择NPC立绘图片,
            selectNpcBackgroundImage: 选择NPC背景图片,
            clearNpcAvatarImage: 清除NPC头像图片,
            clearNpcPortraitImage: 清除NPC立绘图片,
            clearNpcBackgroundImage: 清除NPC背景图片,
            removeNpcImageRecord: 删除NPC图片记录,
            clearNpcImageHistory: 清空NPC图片历史,
            removeNpcImageQueueTask: 删除NPC生图任务,
            clearNpcImageQueue: 清空NPC生图任务队列,
            saveNpcImageLocally: 保存NPC图片本地副本,
            applySceneImageWallpaper: 应用场景图片为壁纸,
            clearSceneWallpaper: 清除场景壁纸,
            removeSceneImageRecord: 删除场景图片记录,
            clearSceneImageHistory: 清空场景图片历史,
            removeSceneImageQueueTask: 删除场景生图任务,
            clearSceneImageQueue: 清空场景生图任务队列,
            clearItemImageHistory: 清空物品图片历史,
            saveSceneImageLocally: 保存场景图片本地副本,
            dismissNotification: 关闭右下角提示,
            appendSystemMessage: 追加系统消息,
            handleForceWorldEvolutionUpdate,
            getContextSnapshot: buildContextSnapshot,
            handleStartMemorySummary,
            handleCancelMemorySummary,
            handleBackToMemorySummaryRemind,
            handleUpdateMemorySummaryDraft,
            handleStartManualMemorySummary,
            handleApplyMemorySummary,
            handleStartNpcMemorySummary,
            handleCancelNpcMemorySummary,
            handleBackToNpcMemorySummaryRemind,
            handleUpdateNpcMemorySummaryDraft,
            handleQueueManualNpcMemorySummary,
            handleApplyNpcMemorySummary,
            saveArtistPreset,
            deleteArtistPreset,
            saveModelConverterPreset,
            deleteModelConverterPreset,
            setModelConverterPresetEnabled,
            savePromptConverterPreset,
            deletePromptConverterPreset,
            saveCharacterAnchor: 保存角色锚点,
            deleteCharacterAnchor: 删除角色锚点,
            setCurrentCharacterAnchor: 设置当前角色锚点,
            getCharacterAnchor: 读取角色锚点,
            getCharacterAnchorByNpcId: 按NPC读取角色锚点,
            getPlayerCharacterAnchor: 读取主角角色锚点,
            extractCharacterAnchor: 提取角色锚点,
            extractPlayerCharacterAnchor: 提取主角角色锚点,
            importPresets,
            exportPresets,
            savePngStylePreset: 保存PNG画风预设,
            deletePngStylePreset: 删除PNG画风预设,
            setCurrentPngStylePreset: 设置当前PNG画风预设,
            parsePngStylePreset,
            exportPngStylePresets: 导出PNG画风预设,
            importPngStylePresets: 导入PNG画风预设,
            setPersistentWallpaper: 设置常驻壁纸,
            clearPersistentWallpaper: 清除常驻壁纸,
            pushNotification: 推送右下角提示
        }
    };
};
