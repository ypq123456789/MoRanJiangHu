import { naturalProseSettingsService } from '../../services/naturalProseSettingsService';
import { buildNpcTemplateNameContext } from '../../services/npcTemplateNameContext';
import type { NpcTemplateNameContext } from '../../utils/npcTemplateNamePolicy';
import { 提取命中模板姓名黑名单 } from '../../utils/templateNameBlacklist';
import { 规范化正文发送者名 } from '../../utils/dialogueSpeakerGuard';
import { normalizeNpcNameKey } from '../../utils/npcName';
import * as textAIService from '../../services/ai/text';
import { 是否流式连接中断错误消息 } from '../../services/ai/chatCompletionClient';
import { 创建流活动快照, 记录流活动, 构建静默状态文案, type 流活动种类 } from '../../services/ai/streamResilience';
import { recordAiParseFailureDiagnostic } from '../../services/diagnosticContext';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import type { 战斗状态结构, 详细门派结构, GameResponse, TavernCommand, OpeningConfig, 聊天记录结构, 场外对话消息结构, 场外交易记录结构, 场外战果暂存结构, 记忆系统结构, 角色数据结构, 剧情系统结构, 剧情规划结构, 女主剧情规划结构, 同人剧情规划结构, 同人女主剧情规划结构, DirectorWorldBible, 世界书结构, 内置提示词条目结构, 叙事状态结构, 叙事平静值配置结构 } from '../../types';
import { 渲染主剧情回合V2 } from '../../engine/storyV2/storyTurnRenderer';
import { 执行导演后处理V2 } from '../../engine/storyV2/directorPostTurn';
import { 提取2_0流式正文预览, 从状态构建2_0导演圣经 } from '../../engine/storyV2/legacySaveBridge';
import { 构建场外交易注入块 } from '../../engine/plugins/tradePlugin';
import { 构建场外战果注入块 } from '../../engine/plugins/clashPlugin';
import { 构建同人运行时提示词包 } from '../../prompts/runtime/fandom';
import { 变更角色货币BaseAmount, 获取货币显示模式, 计算角色货币底层总值 } from '../../utils/currencyDisplay';
import { 推断单位仙侠 } from '../../utils/realmDisplay';
import { 同步角色储物负重上限 } from '../../utils/storageCarry';
import type { StoryV2Config, StoryV2EngineState } from '../../engine/storyV2/types';
import { 推断物品默认类型与描述, 规范化角色物品容器映射, 规范化社交列表 } from './stateTransforms';
import { 获取主剧情接口配置, 获取剧情回忆接口配置, 获取文章优化接口配置, 获取变量计算接口配置, 获取世界演变接口配置, 获取规划分析接口配置, 获取导演推演接口配置, 获取地图自动更新接口配置, 接口配置是否可用, 变量校准功能已启用 as 变量生成功能已启用, 省次数模式已启用, 获取省次数模式接口配置 } from '../../utils/apiConfig';
import { 构建省次数附加输出协议, 提取省次数分节, 过滤省次数流式草稿, type 省次数环节 } from '../../utils/singleCallMode';
import { 获取繁体输出指令 } from '../../utils/traditionalChinese';
import { 构建变量相关规则提示词 } from '../../prompts/runtime/variableCalibrationReference';
import { 规范化游戏设置 } from '../../utils/gameSettings';
import { 获取游玩请求超时毫秒, 获取单回合总等待上限毫秒, 创建单回合总等待超时错误 } from '../../utils/gameRequestTimeouts';
import { 计算正文字数容错字数, 正文字数差距在容错内 } from '../../utils/bodyLengthTolerance';
import { 构建主剧情世界书作用域 } from '../../utils/worldbook';
import { 规范化记忆配置, 规范化记忆系统, 构建即时记忆条目, 构建短期记忆条目, 写入四段记忆 } from './memoryUtils';
import { 提取剧情回忆标签 } from './memoryRecall';
import { 执行剧情回忆检索 } from './recallWorkflow';
import { 构建主剧情请求参数, type 主剧情系统上下文 } from './mainStoryRequest';
import { 环境时间转标准串 } from './timeUtils';
import { 维护到期世界池 } from '../../engine/storyV2/worldMaintenance';
import { formatHistoryToScript } from './historyUtils';
import { 酒馆预设模式可用 } from './promptRuntime';
import { 构建场外对话记录块 } from './roleChatWorkflow';
import { 检测文章优化协议确认污染, 选择经典文章优化提示词, type 正文润色选项 } from './bodyPolish';
import { 构建文章优化思维链 } from '../../prompts/core/cotPolish';
import { buildNaturalProsePrompt } from '../../utils/naturalProse';
import { 分析世界到期触发 } from './worldEvolutionUtils';
import { 按世界演变分流净化响应 } from './storyResponseGuards';
import type { 响应命令处理状态 } from './responseCommandProcessor';
import { 同步在场NPC当前位置 } from './responseCommandProcessor';
import { 补录环境所在房间, 细化环境所在房间 } from '../../utils/locationTree';
import { 同步地图节点人物列表, 自动补齐无房场所状态 } from '../../utils/mapNpcLocation';
import { 执行变量模型校准工作流 } from './variableModelWorkflow';
import { 补录公开局外人物 } from '../../utils/publicOffscreenNpcs';
import { 合并变量校准结果到响应 as 合并变量生成结果到响应 } from './variableCalibrationMerge';
import type { 自动存档快照结构 } from './saveCoordinator';
import type { 世界演变触发参数, 世界演变执行结果 } from './worldEvolutionWorkflow';
import type { 地图更新执行结果 } from './mapUpdateWorkflow';
import { 生成地图更新 } from './mapUpdateWorkflow';
import { 获取激活小说拆分注入文本 } from '../../services/novelDecompositionInjection';
import { 执行AgentLoop主剧情回合, AgentToolsUnsupportedError } from './agentLoopEngine';

const 合并导演角色变更 = (params: {
    latestRole?: 角色数据结构;
    preTurnRole: 角色数据结构;
    postTurnRole: 角色数据结构;
    openingConfig?: OpeningConfig;
}): 角色数据结构 => {
    const { latestRole, preTurnRole, postTurnRole, openingConfig } = params;
    if (!latestRole) return postTurnRole;

    const preItems = Array.isArray(preTurnRole?.物品列表) ? preTurnRole.物品列表 : [];
    const displayMode = 获取货币显示模式(openingConfig, latestRole);
    const isXianxia = 推断单位仙侠(latestRole) || /仙侠|玄幻/.test(String(openingConfig?.题材模式 || ''));
    const currencyOptions = {
        runtimeProfile: openingConfig?.modeRuntimeProfile,
        货币模式: displayMode,
        仙侠模式: isXianxia
    };
    if (JSON.stringify(preTurnRole) === JSON.stringify(latestRole)) {
        return postTurnRole;
    }

    let merged = JSON.parse(JSON.stringify(latestRole)) as 角色数据结构;
    // 玩家在后台生成期间可以换装或使用物品。只覆盖仍等于回合基线的字段。
    for (const key of Object.keys(postTurnRole) as Array<keyof 角色数据结构>) {
        if (key === '物品列表' || key === '金钱') continue;
        if (JSON.stringify(preTurnRole[key]) === JSON.stringify(latestRole[key])) {
            Object.assign(merged, { [key]: postTurnRole[key] });
        }
    }

    const moneyDelta = 计算角色货币底层总值(postTurnRole?.金钱, openingConfig?.modeRuntimeProfile, displayMode)
        - 计算角色货币底层总值(preTurnRole?.金钱, openingConfig?.modeRuntimeProfile, displayMode);
    if (JSON.stringify(preTurnRole.金钱) === JSON.stringify(latestRole.金钱)) {
        merged.金钱 = postTurnRole.金钱;
    } else if (moneyDelta !== 0) {
        merged = 变更角色货币BaseAmount(merged, moneyDelta, currencyOptions);
    }

    if (JSON.stringify(preTurnRole.物品列表) === JSON.stringify(latestRole.物品列表)) {
        merged.物品列表 = postTurnRole.物品列表;
        return 同步角色储物负重上限(merged) as 角色数据结构;
    }
    const itemKey = (item: any) => typeof item === 'string' ? item.trim()
        : String(item?.ID || item?.id || item?.名称 || '').trim();
    const countItems = (items: any[]): Map<string, { qty: number; template?: any }> => {
        const map = new Map<string, { qty: number; template?: any }>();
        for (const entry of (Array.isArray(items) ? items : [])) {
            const name = typeof entry === 'string' ? entry.trim() : String(entry?.名称 || '').trim();
            if (!name) continue;
            const qty = typeof entry === 'object' && entry !== null
                ? Math.max(1, Math.floor(Number(entry.堆叠数量 ?? entry.数量 ?? 1) || 1))
                : 1;
            const key = itemKey(entry);
            const prev = map.get(key);
            map.set(key, { qty: (prev?.qty || 0) + qty, template: prev?.template || entry });
        }
        return map;
    };

    const preMap = countItems(preItems);
    const postMap = countItems(postTurnRole?.物品列表 || []);
    const mergedItems: any[] = Array.isArray(merged.物品列表) ? [...merged.物品列表] : [];
    const allNames = new Set<string>([...preMap.keys(), ...postMap.keys()]);

    for (const name of allNames) {
        const diff = (postMap.get(name)?.qty || 0) - (preMap.get(name)?.qty || 0);
        if (diff > 0) {
            const tpl = postMap.get(name)?.template;
            const idx = mergedItems.findIndex((it: any) => itemKey(it) === name && !it?.已装备 && !it?.当前装备部位);
            if (idx >= 0 && typeof mergedItems[idx] === 'object') {
                const cur = Math.max(1, Math.floor(Number(mergedItems[idx].堆叠数量 ?? mergedItems[idx].数量 ?? 1) || 1));
                mergedItems[idx] = { ...mergedItems[idx], 数量: cur + diff, 堆叠数量: cur + diff };
            } else if (tpl && typeof tpl === 'object') {
                mergedItems.push({ ...JSON.parse(JSON.stringify(tpl)), 数量: diff, 堆叠数量: diff });
            } else {
                const { 类型, 描述 } = 推断物品默认类型与描述(name);
                mergedItems.push({ 名称: name, 类型, 描述, 数量: diff, 堆叠数量: diff });
            }
        } else if (diff < 0) {
            let toRemove = Math.abs(diff);
            for (let i = mergedItems.length - 1; i >= 0 && toRemove > 0; i -= 1) {
                const it = mergedItems[i];
                const itName = itemKey(it);
                if (itName !== name || it?.已装备 || it?.当前装备部位) continue;
                const cur = typeof it === 'object' ? Math.max(1, Math.floor(Number(it.堆叠数量 ?? it.数量 ?? 1) || 1)) : 1;
                if (cur <= toRemove) {
                    toRemove -= cur;
                    mergedItems.splice(i, 1);
                } else {
                    mergedItems[i] = { ...it, 数量: cur - toRemove, 堆叠数量: cur - toRemove };
                    toRemove = 0;
                }
            }
        }
    }
    merged.物品列表 = mergedItems;
    return 同步角色储物负重上限(merged) as 角色数据结构;
};
import { 同步剧情小说分解时间校准 } from '../../services/novelDecompositionCalibration';
import { 提取命中新女性角色姓名黑名单 } from '../../utils/femaleNameSelector';
import { 检测NPC姓名改写风险命令, 检测社交删除风险命令 } from '../../utils/npcRetentionGuard';
import { 检测NPC境界回退风险命令 } from '../../utils/npcRealmRegressionGuard';
import { 获取境界配置, type 境界配置 } from '../../utils/realmConfig';
import { 构建标签缺失补充提示 } from '../../utils/parseErrorHints';
import { resetScriptedMoneyDelta } from '../../utils/scriptedMoneyReconciler';
import { 构建待执行阶段摘要, 需要展示后续步骤入口 } from '../../utils/postStoryQueue';
import { 应用酒馆显示规则 } from './tavernDisplayResponse';
import type { 回合快照结构 } from './turnSnapshot';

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

type 正文字数不足信息 = {
    actual: number;
    required: number;
    shortage: number;
    tolerance: number;
    withinTolerance: boolean;
    message: string;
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
    phase: 'start' | 'done' | 'error' | 'skipped' | 'cancelled' | 'stream';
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

export const 构建中断流式草稿历史 = (params: {
    baseHistory: 聊天记录结构[];
    draftText?: string;
    draftTimestamp?: number;
    gameTime?: string;
    summary?: string;
    detailPrefix?: string;
}): 聊天记录结构[] | null => {
    const draft = typeof params.draftText === 'string' ? params.draftText.trim() : '';
    if (!draft) return null;
    const summary = (params.summary || '主剧情生成中断').trim();
    const detailPrefix = (params.detailPrefix || '本次主剧情后续处理失败').trim();
    const timestamp = Number.isFinite(Number(params.draftTimestamp)) && Number(params.draftTimestamp) > 0
        ? Number(params.draftTimestamp)
        : Date.now();
    return [
        ...params.baseHistory,
        {
            role: 'assistant',
            content: draft,
            timestamp,
            gameTime: params.gameTime
        },
        {
            role: 'system',
            content: `[系统提示]: ${detailPrefix}，已保留上方流式正文草稿，可复制或编辑后重解析。错误：${summary}`,
            timestamp: Date.now()
        }
    ];
};

const 格式化命令展示路径 = (key: string): string => key.replace(/^gameState\./, '');
const 队列命令展示数量上限 = 120;
const 队列命令展示单行上限 = 1800;
const 主剧情首次响应超时毫秒 = 90_000;
const 主剧情流式空闲超时毫秒 = 120_000;

const 读取接口主机 = (baseUrl?: string): string => {
    const raw = typeof baseUrl === 'string' ? baseUrl.trim() : '';
    if (!raw) return '';
    try {
        return new URL(raw).host;
    } catch {
        return raw.replace(/^https?:\/\//i, '').split('/')[0] || raw.slice(0, 120);
    }
};

export const 统计正文字符数 = (response: GameResponse): number => (
    (Array.isArray(response.logs) ? response.logs : [])
        .map((log) => (typeof log?.text === 'string' ? log.text : ''))
        .join('')
        .replace(/\s+/g, '')
        .length
);

export const 获取主剧情正文不足信息 = (response: GameResponse, minLength: number): 正文字数不足信息 | null => {
    const required = Number.isFinite(minLength) ? Math.max(50, Math.floor(minLength)) : 0;
    if (required <= 0) return null;
    const actual = 统计正文字符数(response);
    if (actual >= required) return null;
    const shortage = required - actual;
    const tolerance = 计算正文字数容错字数(required);
    const withinTolerance = 正文字数差距在容错内(actual, required);
    return {
        actual,
        required,
        shortage,
        tolerance,
        withinTolerance,
        message: withinTolerance
            ? `正文略短：当前约 ${actual} 字，低于设置要求 ${required} 字，差 ${shortage} 字（容错 ${tolerance} 字内）。`
            : `正文过短：当前约 ${actual} 字，低于设置要求 ${required} 字，差 ${shortage} 字。`
    };
};

export const 校验主剧情正文最低字数 = (response: GameResponse, minLength: number, rawText: string) => {
    const shortage = 获取主剧情正文不足信息(response, minLength);
    if (!shortage) return;
    if (shortage.withinTolerance) return;
    const error = new textAIService.StoryResponseParseError(
        `${shortage.message}请完整重写本回合正文，并保持标签协议完整。`,
        rawText,
        shortage.message
    );
    (error as any).reasonType = 'body_length_shortage';
    (error as any).bodyLengthShortage = shortage;
    throw error;
};

export const 是否正文字数不足错误 = (error: any): boolean => (
    error?.reasonType === 'body_length_shortage'
    || Boolean(error?.bodyLengthShortage)
    || /正文(?:过短|略短)/.test(String(error?.parseDetail || error?.message || ''))
);

type 对白协议缺失信息 = {
    message: string;
    dialogueLines: number;
    totalLines: number;
};

/**
 * 模型偶尔把一整轮人物对白写进【旁白】，且不写【角色名】标签。
 * 这类输出在解析后只剩旁白，玩家看到的就是"对白没有说话的人"。
 * 只在"全篇没有任何角色对白行 + 多数旁白行像口语对白"时判定，
 * 纯叙述回合（没有对话）不会被误伤。
 */
export const 获取主剧情对白协议缺失信息 = (response: GameResponse): 对白协议缺失信息 | null => {
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    const 有角色对白 = logs.some((log: any) => {
        const sender = String(log?.sender || '').trim();
        return Boolean(sender) && sender !== '旁白' && !/^(?:【)?(?:判定|NSFW判定)/.test(sender);
    });
    if (有角色对白) return null;
    const 旁白行 = logs
        .filter((log: any) => {
            const sender = String(log?.sender || '').trim();
            return !sender || sender === '旁白';
        })
        .flatMap((log: any) => String(log?.text || '').split('\n'))
        .map((line) => line.trim())
        .filter(Boolean);
    if (旁白行.length < 4) return null;
    // 口语对白特征：语气词收尾、问句、对话人称、祈使/反问、口语化脏话与抱怨。
    // 真实漏判（v2.0.16）：两人夜巡对话整段写进旁白，「少发两句牢骚」「你懂个屁」
    // 这类句子不在旧特征里，命中率不到 50% 就没拦住。这里补足口语标记并降到 40%。
    const 对话特征 = /[吧呢吗啊嘛哦哟么][，。！？!?]?$|[？?]|咱们|你们|我们|我说|你说|你懂|他娘的|娘的|难道|凭什么|谁[说让]|别[再急慌乱]|赶紧|少[抱怨说]|省得|还不|才好|发什么|什么癫|不就是|得了|罢了|行不|成不/u;
    // 第二人称 + 口语助词同时出现，基本就是对话（旁白很少连续用「你」）。
    const 对话人称密度 = (line: string) => (line.match(/[你我]/gu) || []).length;
    // 旧版限制 80 字，真实局里的对白动辄一百多字（「他娘的，这鬼天气才十月中就冷得跟腊月一样…」），
    // 长句全被长度过滤掉，命中数归零就不判违规了。放宽到 200 字。
    const 命中 = 旁白行.filter((line) => (
        line.length <= 200 && (对话特征.test(line) || 对话人称密度(line) >= 2)
    )).length;
    if (命中 < Math.ceil(旁白行.length * 0.4)) return null;
    return {
        message: `正文有 ${命中}/${旁白行.length} 行像人物对白，但没有任何一行使用【角色名】。请把每个人说出口的话都改成【姓名】开头——哪怕只是一句的路人，也要用【巡夜执事】这类身份称谓起头；旁白只写动作、环境与心理，不得把对白整段塞进旁白。`,
        dialogueLines: 命中,
        totalLines: 旁白行.length
    };
};

export const 校验主剧情对白协议 = (response: GameResponse, rawText: string) => {
    const missing = 获取主剧情对白协议缺失信息(response);
    if (!missing) return;
    const error = new textAIService.StoryResponseParseError(missing.message, rawText, missing.message);
    (error as any).reasonType = 'dialogue_protocol_missing';
    (error as any).dialogueProtocolMissing = missing;
    throw error;
};

export const 是否对白协议缺失错误 = (error: any): boolean => (
    error?.reasonType === 'dialogue_protocol_missing'
    || Boolean(error?.dialogueProtocolMissing)
);

export const 提取自动重试原因文本 = (error: any): string => {
    if (是否正文字数不足错误(error)) {
        return '正文过短，正在补足正文';
    }
    if (是否对白协议缺失错误(error)) {
        return '对白缺少说话人，正在重写本回合';
    }
    if (error instanceof textAIService.StoryResponseParseError || error?.name === 'StoryResponseParseError') {
        return '解析失败，正在重新生成';
    }
    if (typeof error?.message === 'string' && error.message.trim()) {
        return error.message.trim();
    }
    if (typeof error === 'string' && error.trim()) {
        return error.trim();
    }
    return '请求失败，正在重试';
};

/**
 * 判断错误是否属于「流式输出被上游意外终止」：
 * 典型场景是正文出现特定词汇（如“娼妇”）触发上游内容审核直接掐断流式通道，
 * 也可能由代理断流或流式空闲超时引起。命中后外层重试应降级为非流式请求。
 */
export const 是否流式意外终止错误 = (error: any): boolean => {
    if (!error || error?.name === 'AbortError') return false;
    if (error?.流式意外终止 === true) return true;
    const message = String(error?.message || '');
    const detail = String(error?.detail || '');
    if (是否流式连接中断错误消息(message) || 是否流式连接中断错误消息(detail)) return true;
    if (message.includes('模型流式连接中途断开') || detail.includes('模型流式连接中途断开')) return true;
    if (String(error?.name || '') === 'TimeoutError' && message.includes('流式输出空闲超时')) return true;
    return false;
};

export const 判定主剧情重试流式策略 = (params: {
    isStreaming: boolean;
    fallbackToNonStreaming: boolean;
    lastError?: any;
}): { useStreaming: boolean; fallbackToNonStreaming: boolean } => {
    const fallbackToNonStreaming = params.fallbackToNonStreaming
        || (params.isStreaming && Boolean(params.lastError) && 是否流式意外终止错误(params.lastError));
    return {
        useStreaming: params.isStreaming && !fallbackToNonStreaming,
        fallbackToNonStreaming
    };
};

export const 流式意外终止降级提示 = '流式输出被上游中断（常见于触发上游内容审核或代理断流），已自动切换为非流式重新生成';

export const 校验响应未命中女性姓名黑名单 = (
    response: GameResponse,
    rawText: string,
    stageLabel = '主剧情',
    currentSocial?: any[],
    nameContext: NpcTemplateNameContext = {}
) => {
    const hits = 提取命中新女性角色姓名黑名单({
        ...nameContext,
        response,
        currentSocial: currentSocial ?? nameContext.currentSocial
    });
    if (hits.length <= 0) return;
    const detail = `${stageLabel}命中女性模板姓名黑名单：${hits.join('、')}。请完整重新生成本回合正文和变量命令，改用更贴合世界观的原创真实姓名，并保持正文 sender 与社交姓名一致。`;
    const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
    (error as any).parseDetail = detail;
    throw error;
};

// 开局、普通回合共用此入口；保留旧女性校验导出以兼容现有调用。
export const 校验响应未命中模板姓名黑名单 = (
    response: GameResponse,
    rawText: string,
    stageLabel = '主剧情',
    nameContext: NpcTemplateNameContext = {}
) => {
    校验响应未命中女性姓名黑名单(response, rawText, stageLabel, nameContext.currentSocial, nameContext);
    const hits = 提取命中模板姓名黑名单({ ...nameContext, response });
    if (!hits.length) return;
    const detail = `${stageLabel}命中男性/中性模板姓名黑名单：${hits.join('、')}。请重新生成 AI 自由创造的新角色姓名，并保持正文 sender 与社交姓名一致。`;
    throw new textAIService.StoryResponseParseError(detail, rawText, detail);
};

export const 校验响应人称一致性 = (
    response: GameResponse,
    rawText: string,
    expectedPov: string
) => {
    const bodyText = 构建叙事人称检测文本(response);
    if (!bodyText) return;
    const sample = bodyText.slice(0, 2000);
    const playerName = typeof response?.角色?.姓名 === 'string' ? response.角色.姓名.trim() : '';
    const secondPersonNarrationCount = 统计明显第二人称叙述(sample);
    if (expectedPov === '第二人称') {
        const hasHeShe = playerName && new RegExp(转义正则片段(playerName)).test(sample);
        if (secondPersonNarrationCount <= 0 && hasHeShe) {
            const detail = `叙事人称不符：设置了第二人称但正文使用了第三人称（出现主角姓名"${playerName}"而未出现"你"）。请用第二人称"你"重新生成正文。`;
            const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
            (error as any).parseDetail = detail;
            throw error;
        }
    } else if (expectedPov === '第一人称') {
        const hasI = 统计明显第一人称叙述(sample) > 0;
        if (!hasI && secondPersonNarrationCount >= 2) {
            const detail = '叙事人称不符：设置了第一人称但正文使用了第二人称。请用第一人称"我"重新生成正文。';
            const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
            (error as any).parseDetail = detail;
            throw error;
        }
    } else if (expectedPov === '第三人称') {
        if (secondPersonNarrationCount >= 2) {
            const detail = `叙事人称不符：设置了第三人称但正文使用了第二人称。请用第三人称"${playerName || '他/她'}"重新生成正文。`;
            const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
            (error as any).parseDetail = detail;
            throw error;
        }
    }
};

const 名器档案占位名称集合 = new Set(['无', '无名器', '无对应名器', '普通', '正常', '暂无', '不详', '未知', '待补充']);

const 规范化名器档案名称 = (value: unknown): string => (
    typeof value === 'string'
        ? value.trim().replace(/[\s\u3000]+/g, '')
        : ''
);

const 收集有效名器档案名称 = (currentSocial: any[]): string[] => {
    if (!Array.isArray(currentSocial)) return [];
    const names = new Set<string>();
    currentSocial.forEach((npc) => {
        const archives = Array.isArray(npc?.名器档案) ? npc.名器档案 : [];
        archives.forEach((item: any) => {
            const name = 规范化名器档案名称(item?.名称);
            if (!name || name.length < 2 || 名器档案占位名称集合.has(name)) return;
            names.add(name);
        });
    });
    return Array.from(names).sort((a, b) => b.length - a.length);
};

export type 名器档案名称正文命中 = {
    名称: string;
    句子: string;
    logIndex: number;
    sentenceIndex: number;
    sender?: string;
};

const 构建玩家可见正文文本 = (response: GameResponse): string => (
    (Array.isArray(response?.logs) ? response.logs : [])
        .map((log: any) => typeof log?.text === 'string' ? log.text : '')
        .filter(Boolean)
        .join('\n')
);

const 切分正文句子 = (text: string): string[] => {
    const source = typeof text === 'string' ? text : '';
    if (!source.trim()) return [];
    const matches = source.match(/[^。！？!?；;\n]+[。！？!?；;]?|[^\n]+/g);
    return (matches || [source])
        .map(item => item.trim())
        .filter(Boolean);
};

export const 提取响应名器档案名称命中 = (
    response: GameResponse,
    currentSocial: any[]
): 名器档案名称正文命中[] => {
    const names = 收集有效名器档案名称(currentSocial);
    if (names.length <= 0) return [];
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    const hits: 名器档案名称正文命中[] = [];
    const seen = new Set<string>();
    logs.forEach((log: any, logIndex) => {
        const text = typeof log?.text === 'string' ? log.text : '';
        if (!text.trim()) return;
        切分正文句子(text).forEach((sentence, sentenceIndex) => {
            const normalizedSentence = 规范化名器档案名称(sentence);
            names.forEach((name) => {
                if (!normalizedSentence.includes(name)) return;
                const key = `${logIndex}:${sentenceIndex}:${name}`;
                if (seen.has(key)) return;
                seen.add(key);
                hits.push({
                    名称: name,
                    句子: sentence,
                    logIndex,
                    sentenceIndex,
                    sender: typeof log?.sender === 'string' ? log.sender : undefined
                });
            });
        });
    });
    return hits;
};

const 统计固定词出现次数 = (source: string, word: string): number => {
    if (!source || !word) return 0;
    let count = 0;
    let index = source.indexOf(word);
    while (index >= 0) {
        count += 1;
        index = source.indexOf(word, index + word.length);
    }
    return count;
};

const 提取空泛强调词滥用 = (bodyText: string): { word: string; count: number; reason: string } | null => {
    const compactText = (bodyText || '').replace(/\s+/g, '');
    if (!compactText) return null;

    const word = '极其';
    const count = 统计固定词出现次数(compactText, word);
    if (count <= 0) return null;
    if (compactText.includes(`${word}${word}`)) {
        return { word, count, reason: `连续重复「${word}」` };
    }
    if (count >= 4) {
        return { word, count, reason: `短段内高频出现 ${count} 次` };
    }
    return null;
};

const 校验响应正文未滥用空泛强调词 = (
    response: GameResponse,
    rawText: string,
    stageLabel = '主剧情'
) => {
    const issue = 提取空泛强调词滥用(构建玩家可见正文文本(response));
    if (!issue) return;
    const detail = `${stageLabel}正文滥用空泛强调词「${issue.word}」：${issue.reason}。请完整重写本回合正文，改用具体动作、感官、环境压力和可见阻力来表达强度，不能用大量「${issue.word}」硬抬情绪。`;
    const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
    (error as any).parseDetail = detail;
    throw error;
};

export const 校验响应未泄露名器档案名称 = (
    response: GameResponse,
    currentSocial: any[],
    rawText: string,
    stageLabel = '主剧情'
) => {
    void rawText;
    void stageLabel;
    return 提取响应名器档案名称命中(response, currentSocial);
};

export const 校验响应正文词汇审查 = (
    response: GameResponse,
    currentSocial: any[],
    rawText: string,
    stageLabel = '主剧情',
    enabled = true,
    nameContext: NpcTemplateNameContext = {}
) => {
    if (enabled === false) return;
    校验响应未命中模板姓名黑名单(
        response, rawText, stageLabel, { ...nameContext, currentSocial }
    );
    校验响应未泄露名器档案名称(
        response,
        currentSocial,
        rawText,
        stageLabel
    );
    校验响应正文未滥用空泛强调词(
        response,
        rawText,
        stageLabel
    );
};

type 名器句子审查决策 = {
    decision: 'keep' | 'rewrite';
    sentence?: string;
    reason?: string;
};

const 解析名器句子审查结果 = (bodyText: string): 名器句子审查决策 | null => {
    const source = (bodyText || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    if (!source) return null;
    const jsonText = (() => {
        if (source.startsWith('{') && source.endsWith('}')) return source;
        const match = source.match(/\{[\s\S]*\}/);
        return match ? match[0] : '';
    })();
    if (!jsonText) return null;
    try {
        const parsed = JSON.parse(jsonText);
        const rawDecision = typeof parsed?.decision === 'string' ? parsed.decision.trim().toLowerCase() : '';
        const decision = rawDecision === 'keep' || rawDecision === '保留'
            ? 'keep'
            : (rawDecision === 'rewrite' || rawDecision === '改写' ? 'rewrite' : '');
        if (!decision) return null;
        return {
            decision,
            sentence: typeof parsed?.sentence === 'string' ? parsed.sentence.trim() : '',
            reason: typeof parsed?.reason === 'string' ? parsed.reason.trim() : ''
        };
    } catch {
        return null;
    }
};

const 构建名器句子级审查提示 = (params: {
    stageLabel: string;
    hit: 名器档案名称正文命中;
    bodyText: string;
}) => [
    `你是《墨色江湖 2.0》的正文局部审查器，只判断一句正文里的“名器名称”是否自然。`,
    '任务：不要重写全文，只处理用户给出的一句话。',
    '判断标准：如果该名称在当前上下文里像角色自然说出的称呼、江湖传闻、玩家可理解的外号，且不破坏行文，就保留；如果它像内部档案字段、设定标签、生图/判定用名，或突然暴露私密档案导致违和，就只改写这一句。',
    '改写要求：保持原句事实、语气、人物关系、地点、动作和前后承接，不新增事件，不输出命令、记忆或解释。',
    '输出严格 JSON，放在 <正文> 标签内：{"decision":"keep","reason":"一句话理由","sentence":"原句"} 或 {"decision":"rewrite","reason":"一句话理由","sentence":"改写后的单句"}。',
    '',
    `【阶段】${params.stageLabel}`,
    `【命中的名器名称】${params.hit.名称}`,
    `【说话/叙述者】${params.hit.sender || '旁白'}`,
    '【命中句子】',
    params.hit.句子,
    '',
    '【正文上下文】',
    params.bodyText
].join('\n');

const 本地兜底改写名器句子 = (sentence: string, names: string[]): string => {
    let next = sentence || '';
    names.forEach((name) => {
        if (!name) return;
        next = next.replace(new RegExp(转义正则片段(name), 'g'), '那处隐秘体质');
    });
    return next || sentence;
};

const 替换响应日志句子 = (
    response: GameResponse,
    hit: 名器档案名称正文命中,
    nextSentence: string
): GameResponse => {
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    if (!nextSentence.trim() || hit.logIndex < 0 || hit.logIndex >= logs.length) return response;
    const nextLogs = logs.map((log: any, index) => {
        if (index !== hit.logIndex || typeof log?.text !== 'string') return log;
        const originalText = log.text;
        const replacedText = originalText.includes(hit.句子)
            ? originalText.replace(hit.句子, nextSentence.trim())
            : originalText.replace(new RegExp(转义正则片段(hit.名称), 'g'), '那处隐秘体质');
        return replacedText === originalText ? log : { ...log, text: replacedText };
    });
    return { ...response, logs: nextLogs };
};

const 执行响应名器档案名称句子级审查 = async (params: {
    response: GameResponse;
    currentSocial: any[];
    apiConfig?: any;
    signal?: AbortSignal;
    stageLabel?: string;
}): Promise<GameResponse> => {
    let nextResponse = params.response;
    const apiConfig = params.apiConfig;
    const stageLabel = params.stageLabel || '主剧情';
    const keptHits = new Set<string>();
    for (let guard = 0; guard < 5; guard += 1) {
        const hit = 提取响应名器档案名称命中(nextResponse, params.currentSocial)
            .find(item => !keptHits.has(`${item.logIndex}:${item.sentenceIndex}:${item.名称}:${item.句子}`));
        if (!hit) return nextResponse;
        const hitKey = `${hit.logIndex}:${hit.sentenceIndex}:${hit.名称}:${hit.句子}`;
        const bodyText = 构建玩家可见正文文本(nextResponse);
        if (!apiConfig || !接口配置是否可用(apiConfig)) {
            nextResponse = 替换响应日志句子(
                nextResponse,
                hit,
                本地兜底改写名器句子(hit.句子, [hit.名称])
            );
            continue;
        }
        try {
            const result = await textAIService.generatePolishedBody(
                hit.句子,
                构建名器句子级审查提示({ stageLabel, hit, bodyText }),
                apiConfig,
                params.signal,
                '',
                ''
            );
            const decision = 解析名器句子审查结果(result.bodyText || result.rawText || '');
            if (decision?.decision === 'keep') {
                keptHits.add(hitKey);
                continue;
            }
            const replacement = decision?.sentence && decision.sentence !== hit.句子
                ? decision.sentence
                : 本地兜底改写名器句子(hit.句子, [hit.名称]);
            nextResponse = 替换响应日志句子(nextResponse, hit, replacement);
        } catch {
            nextResponse = 替换响应日志句子(
                nextResponse,
                hit,
                本地兜底改写名器句子(hit.句子, [hit.名称])
            );
        }
    }
    return nextResponse;
};

const 叙事人称元信息行正则 = /(?:玩家输入|玩家指令|当前指令|系统提示|任务提示|行动选项|选项|提示|总结|Step|已知事实|协议命中|当前地点|当前时间)/i;
const 第二人称叙述动作正则 = /你\s*(?:走|来到|进入|推开|看见|望向|抬手|伸手|感到|觉得|意识到|决定|继续|停下|听见|发现|坐下|站起|转身|拿起|打开|闭上|回头|靠近|离开)/g;
const 第一人称叙述动作正则 = /我\s*(?:走|来到|进入|推开|看见|望向|抬手|伸手|感到|觉得|意识到|决定|继续|停下|听见|发现|坐下|站起|转身|拿起|打开|闭上|回头|靠近|离开)/g;

const 转义正则片段 = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const 移除引号内文本 = (value: string): string => {
    let text = value || '';
    const quoteRules = [
        /“[^”]*”/g,
        /「[^」]*」/g,
        /『[^』]*』/g,
        /"[^"]*"/g,
        /'[^']*'/g
    ];
    for (const rule of quoteRules) {
        text = text.replace(rule, '');
    }
    return text;
};

const 净化叙事人称检测文本 = (value: string): string => 移除引号内文本(value)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .filter(line => !叙事人称元信息行正则.test(line))
    .join('\n');

const 构建叙事人称检测文本 = (response: GameResponse): string => {
    if (!Array.isArray(response?.logs)) return '';
    return response.logs
        .filter((log: any) => {
            const sender = typeof log?.sender === 'string' ? log.sender.trim() : '';
            return !sender || sender === '旁白';
        })
        .map((log: any) => typeof log?.text === 'string' ? 净化叙事人称检测文本(log.text) : '')
        .filter(Boolean)
        .join('\n');
};

const 统计明显第二人称叙述 = (value: string): number => (value.match(第二人称叙述动作正则) || []).length;
const 统计明显第一人称叙述 = (value: string): number => (value.match(第一人称叙述动作正则) || []).length;


export const 校验响应未改写既有NPC姓名 = (
    response: GameResponse,
    currentSocial: any[],
    rawText: string,
    stageLabel = '主剧情'
) => {
    const issues = 检测NPC姓名改写风险命令(response?.tavern_commands || [], currentSocial);
    if (issues.length <= 0) return;
    const detail = `${stageLabel}试图改写已生成 NPC 姓名：${issues.join('；')}。前端不会修改既有变量，请完整重新生成本回合正文和变量命令；已有 NPC 姓名必须原样保留。`;
    const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
    (error as any).parseDetail = detail;
    throw error;
};

export const 校验响应未删除既有NPC = (
    response: GameResponse,
    currentSocial: any[],
    rawText: string,
    stageLabel = '主剧情'
) => {
    const issues = 检测社交删除风险命令(
        Array.isArray(response?.tavern_commands) ? response.tavern_commands : [],
        currentSocial
    );
    if (issues.length <= 0) return;
    const detail = `${stageLabel}试图删除或整组替换既有 NPC：${issues.join('；')}。请完整重新生成本回合正文和变量命令；未经玩家手动确认，任何 NPC 都只能更新字段、标记死亡或离场，不能从社交变量中删除。`;
    const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
    (error as any).parseDetail = detail;
    throw error;
};

export const 校验响应未无依据降低NPC境界 = (
    response: GameResponse,
    currentSocial: any[],
    rawText: string,
    stageLabel = '主剧情',
    realmConfig?: 境界配置
) => {
    const issues = 检测NPC境界回退风险命令(
        Array.isArray(response?.tavern_commands) ? response.tavern_commands : [],
        currentSocial,
        response,
        realmConfig
    );
    if (issues.length <= 0) return;
    const detail = `${stageLabel}试图无依据降低既有 NPC 境界：${issues.join('；')}。请完整重新生成本回合正文和变量命令；NPC 的境界文案与境界层级是持久真值，只有正文明确发生永久跌境、修为被废或证实旧档案有误时才能同步降低。`;
    const error = new textAIService.StoryResponseParseError(detail, rawText, detail);
    (error as any).parseDetail = detail;
    throw error;
};

const 构建正文文本 = (response: GameResponse): string => (
    (Array.isArray(response.logs) ? response.logs : [])
        .filter((log) => log && typeof log.text === 'string' && log.text.trim().length > 0)
        .map((log) => {
            const sender = (log.sender || '旁白').trim() || '旁白';
            const tag = sender.startsWith('【') ? sender : `【${sender}】`;
            return `${tag}${log.text.trim()}`;
        })
        .join('\n')
);

const 创建主剧情流式超时错误 = (stage: string, timeoutMs: number): Error => {
    const isFirstResponse = stage === '等待首次响应超时';
    const suffix = isFirstResponse ? '' : '无新增量';
    const error = new Error(`主剧情乾坤推演${stage}（${Math.max(1, Math.ceil(timeoutMs / 1000))} 秒${suffix}）`);
    error.name = 'TimeoutError';
    return error;
};

const 主剧情协议必需标签 = ['正文', '短期记忆', '命令'];

const 规范化已知对白姓名 = (value: unknown): string => (
    typeof value === 'string' ? 规范化正文发送者名(value) : ''
);

export const 收集主剧情已知对白说话人 = (
    playerRole?: Partial<角色数据结构> | null,
    socialList?: any[]
): string[] => {
    const names = new Set<string>();
    const addName = (value: unknown) => {
        const name = 规范化已知对白姓名(value);
        if (name && name !== '旁白' && name !== '奖励') names.add(name);
    };

    addName(playerRole?.姓名);
    (Array.isArray(socialList) ? socialList : []).forEach((npc: any) => {
        if (!npc || typeof npc !== 'object') return;
        const shouldTrust = npc.是否在场 === true
            || npc.是否主要角色 === true
            || npc.是否队友 === true
            || npc.对白登场 === true;
        if (!shouldTrust) return;
        addName(npc.姓名);
        addName(npc.名称);
    });

    return Array.from(names);
};

const 标签块已完整闭合 = (text: string, tag: string): boolean => {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`<\\s*${escaped}\\s*>[\\s\\S]*?<\\s*\\/\\s*${escaped}\\s*>`, 'i').test(text);
};

export const 主剧情流式草稿已具备完整协议 = (
    draftText: string,
    options?: {
        requireActionOptionsTag?: boolean;
        requireDynamicWorldTag?: boolean;
    }
): boolean => {
    const text = typeof draftText === 'string' ? draftText.trim() : '';
    if (!text) return false;
    const requiredTags = [
        ...主剧情协议必需标签,
        ...(options?.requireActionOptionsTag ? ['行动选项'] : []),
        ...(options?.requireDynamicWorldTag ? ['动态世界'] : [])
    ];
    return requiredTags.every((tag) => 标签块已完整闭合(text, tag));
};

export const 尝试解析完整主剧情流式草稿 = (
    draftText: string,
    requestOptions?: {
        validateTagCompleteness?: boolean;
        enableTagRepair?: boolean;
        requireActionOptionsTag?: boolean;
        requireDynamicWorldTag?: boolean;
        validateDialogueFormat?: boolean;
        knownSpeakers?: string[];
    }
): textAIService.StoryResponseResult | null => {
    const rawText = typeof draftText === 'string' ? draftText.trim() : '';
    if (!主剧情流式草稿已具备完整协议(rawText, requestOptions)) return null;
    try {
        const response = textAIService.parseStoryRawText(rawText, {
            validateTagCompleteness: requestOptions?.validateTagCompleteness,
            enableTagRepair: requestOptions?.enableTagRepair,
            requireActionOptionsTag: requestOptions?.requireActionOptionsTag,
            requireDynamicWorldTag: requestOptions?.requireDynamicWorldTag,
            validateDialogueFormat: requestOptions?.validateDialogueFormat,
            knownSpeakers: requestOptions?.knownSpeakers
        });
        const hasBody = Array.isArray(response.logs)
            && response.logs.some((log) => typeof log?.text === 'string' && log.text.trim().length > 0);
        return hasBody ? { response, rawText } : null;
    } catch {
        return null;
    }
};

const 构建标签协议失败自动回炉提示 = (reason: string, requireActionOptionsTag: boolean): string => [
    '【标签协议失败自动回炉】',
    `上一版被拒绝原因：${reason || '返回内容不符合标签协议'}`,
    '请不要解释原因，不要输出协议说明，不要输出补丁，只能完整重写本回合。',
    '硬性要求：顶层标签必须完整闭合，至少包含 <正文>...</正文>、<短期记忆>...</短期记忆>、<命令>...</命令>。',
    requireActionOptionsTag
        ? '当前已开启行动选项，必须额外补全 <行动选项>...</行动选项>。'
        : '若未开启行动选项，不要额外编造无关顶层标签。',
    '如果接近输出上限，优先收束正文并闭合所有已打开标签。'
].join('\n');

const 是否正文质量审查错误 = (error: any): boolean => {
    const text = String(error?.parseDetail || error?.message || '');
    return /正文.*(?:空泛强调词|高频套话|硬抬情绪|低质量)|(?:空泛强调词|高频套话|硬抬情绪)/u.test(text);
};

const 构建正文质量失败自动重写提示 = (reason: string): string => [
    '【自动重试正文质量修正】',
    `上一版被拒绝原因：${reason || '正文质量审查未通过'}`,
    '请完整重新生成本回合，不要只输出补丁，不要解释原因。',
    '硬性要求：删除空泛强调词堆叠，尤其不要连续或高频使用“极其、非常、无比、极度”等万能加强词。',
    '硬性要求：用具体动作、感官反馈、环境压力、可见阻力和人物反应来表达强度，不要用重复副词硬抬情绪。',
    '仍需保持 <正文>、<短期记忆>、<命令> 等标签协议完整闭合。'
].join('\n');

const 执行主剧情流式请求带空闲超时 = async <T,>(
    parentSignal: AbortSignal,
    task: (
        signal: AbortSignal,
        markStreamActivity: (kind?: 流活动种类) => void,
        resetWaitBudget: () => void
    ) => Promise<T>,
    resolveCompletedDraft?: () => T | null,
    requestTimeouts?: { firstResponseMs?: number; idleMs?: number },
    onSilenceStatus?: (text: string | null) => void
): Promise<T> => {
    if (parentSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }

    const requestController = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let acceptDraft: ((draft: T) => void) | undefined;
    let rejectTimeout: ((reason: Error) => void) | undefined;
    let hasStreamActivity = false;
    const streamTrace = {
        requestStartAt: Date.now(),
        firstDeltaAt: null as number | null,
        lastDeltaAt: null as number | null,
        deltaCount: 0
    };

    const clearTimer = () => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    };
    const abortByParent = () => {
        requestController.abort(parentSignal.reason || new DOMException('Aborted', 'AbortError'));
    };
    const startTimer = () => {
        clearTimer();
        const timeoutMs = hasStreamActivity
            ? (requestTimeouts?.idleMs || 主剧情流式空闲超时毫秒)
            : (requestTimeouts?.firstResponseMs || 主剧情首次响应超时毫秒);
        timer = setTimeout(() => {
            const completedResult = hasStreamActivity ? resolveCompletedDraft?.() : null;
            if (completedResult) {
                const diagnosticInfo = {
                    reason: 'acceptedDraft_and_aborted_stream',
                    timeoutMs,
                    hasStreamActivity,
                    firstDeltaAt: streamTrace.firstDeltaAt,
                    lastDeltaAt: streamTrace.lastDeltaAt,
                    deltaCount: streamTrace.deltaCount,
                    idleSinceLastDeltaMs: streamTrace.lastDeltaAt ? Date.now() - streamTrace.lastDeltaAt : null,
                    totalElapsedMs: Date.now() - streamTrace.requestStartAt,
                    completedResult
                };
                console.warn('[主剧情流式超时] 已收到完整协议草稿，接受当前草稿并中止尾部挂起连接', {
                    timeoutMs,
                    hasStreamActivity,
                    timeoutStage: '流式输出空闲超时',
                    firstDeltaAt: streamTrace.firstDeltaAt,
                    lastDeltaAt: streamTrace.lastDeltaAt,
                    deltaCount: streamTrace.deltaCount,
                    idleSinceLastDeltaMs: streamTrace.lastDeltaAt ? Date.now() - streamTrace.lastDeltaAt : null,
                    totalElapsedMs: Date.now() - streamTrace.requestStartAt
                });
                recordDiagnosticLog('warn', ['主剧情流式超时-接受完整草稿', diagnosticInfo]);
                acceptDraft?.(completedResult);
                try {
                    requestController.abort(new DOMException('Completed stream draft accepted', 'AbortError'));
                } catch {
                    requestController.abort();
                }
                return;
            }
            const timeoutStage = hasStreamActivity ? '流式输出空闲超时' : '等待首次响应超时';
            const timeoutError = 创建主剧情流式超时错误(timeoutStage, timeoutMs);
            const diagnosticInfo = {
                timeoutMs,
                hasStreamActivity,
                timeoutStage,
                requestStartAt: streamTrace.requestStartAt,
                firstDeltaAt: streamTrace.firstDeltaAt,
                lastDeltaAt: streamTrace.lastDeltaAt,
                deltaCount: streamTrace.deltaCount,
                idleSinceLastDeltaMs: streamTrace.lastDeltaAt ? Date.now() - streamTrace.lastDeltaAt : null,
                totalElapsedMs: Date.now() - streamTrace.requestStartAt
            };
            console.warn(`[主剧情流式超时] ${timeoutStage}，准备中止本次请求并交给自动重试`, {
                ...diagnosticInfo,
                reason: timeoutError.message
            });
            recordDiagnosticLog('warn', ['主剧情流式超时', diagnosticInfo]);
            try {
                requestController.abort(timeoutError);
            } catch {
                requestController.abort();
            }
            rejectTimeout?.(timeoutError);
        }, timeoutMs);
    };
    // 静默状态看门狗：区分思考中/只有心跳/完全静默并显示等待秒数，
    // 让玩家能判断是卡死还是慢。心跳与裸字节只记录、不重置空闲超时计时，
    // 否则上游只发心跳时请求永远不会超时。
    let activitySnapshot = 创建流活动快照();
    let lastSilenceText: string | null = null;
    const silenceWatchdog = onSilenceStatus ? setInterval(() => {
        const text = 构建静默状态文案(activitySnapshot);
        if (text !== lastSilenceText) {
            lastSilenceText = text;
            onSilenceStatus(text);
        }
    }, 1000) : null;

    const markStreamActivity = (kind: 流活动种类 = 'text') => {
        activitySnapshot = 记录流活动(activitySnapshot, kind);
        if (kind === 'heartbeat' || kind === 'byte') return;
        hasStreamActivity = true;
        const now = Date.now();
        if (streamTrace.firstDeltaAt === null) streamTrace.firstDeltaAt = now;
        streamTrace.lastDeltaAt = now;
        streamTrace.deltaCount++;
        startTimer();
    };

    // 断点续写等非流式后续请求发起前切回首响应预算，避免沿用
    // 流式阶段的空闲计时导致续写刚发起就被中止；用户取消仍走 parentSignal。
    const resetWaitBudget = () => {
        hasStreamActivity = false;
        activitySnapshot = 创建流活动快照();
        startTimer();
    };

    parentSignal.addEventListener('abort', abortByParent, { once: true });
    startTimer();

    try {
        return await Promise.race([
            task(requestController.signal, markStreamActivity, resetWaitBudget),
            new Promise<T>((resolve, reject) => {
                acceptDraft = resolve;
                rejectTimeout = reject;
            })
        ]);
    } catch (error) {
        const signalReason = requestController.signal.reason as any;
        if (requestController.signal.aborted && signalReason?.name === 'TimeoutError') {
            throw signalReason;
        }
        throw error;
    } finally {
        clearTimer();
        if (silenceWatchdog) clearInterval(silenceWatchdog);
        if (lastSilenceText !== null) onSilenceStatus?.(null);
        parentSignal.removeEventListener('abort', abortByParent);
    }
};

const 获取队列调试时间 = (): number => (
    typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()
);

const 记录队列工作流调试 = (label: string, details: Record<string, unknown> = {}, warn = false) => {
    const payload = {
        at: new Date().toISOString(),
        label,
        ...details
    };
    const log = warn ? console.warn : console.debug;
    log("[MoRanQueueDebug] workflow", payload);
};

const 计时同步队列步骤 = <T,>(label: string, run: () => T, details: Record<string, unknown> = {}): T => {
    const startedAt = 获取队列调试时间();
    try {
        return run();
    } finally {
        const durationMs = Math.round(获取队列调试时间() - startedAt);
        if (durationMs > 80) {
            记录队列工作流调试(label, { ...details, durationMs }, true);
        }
    }
};

const 让出主线程 = (): Promise<void> => new Promise((resolve) => {
    if (typeof window === 'undefined') {
        setTimeout(resolve, 0);
        return;
    }
    window.setTimeout(resolve, 0);
});

const 获取响应命令数量 = (response: Partial<GameResponse> | null | undefined): number => (
    Array.isArray(response?.tavern_commands) ? response.tavern_commands.length : 0
);

const 截断队列命令展示文本 = (value: string): string => {
    if (value.length <= 队列命令展示单行上限) return value;
    const headLength = Math.floor(队列命令展示单行上限 * 0.68);
    const tailLength = 队列命令展示单行上限 - headLength;
    return [
        value.slice(0, headLength),
        `[队列调试] 单条命令展示文本过长，已截断：原始 ${value.length} 字符。`,
        value.slice(value.length - tailLength)
    ].join("\n");
};

const 安全序列化队列命令值 = (value: unknown, key: string): string => 计时同步队列步骤(
    "serializeCommandValue",
    () => {
        let serialized = "";
        try {
            serialized = JSON.stringify(value ?? null);
        } catch {
            serialized = String(value ?? null);
        }
        if (serialized.length > 队列命令展示单行上限) {
            记录队列工作流调试("serializeCommandValue.large", {
                key,
                length: serialized.length
            }, true);
        }
        return 截断队列命令展示文本(serialized);
    },
    { key }
);

const 序列化命令文本 = (cmd: any): string => {
    const action = typeof cmd?.action === 'string' ? cmd.action : 'set';
    const key = 格式化命令展示路径(typeof cmd?.key === 'string' ? cmd.key : '');
    if (action === 'delete') return `${action} ${key}`;
    return `${action} ${key} = ${安全序列化队列命令值(cmd?.value ?? null, key)}`;
};

const 构建带索引命令文本 = (commands: any[], startIndex: number): string[] => {
    const list = Array.isArray(commands) ? commands : [];
    if (list.length > 队列命令展示数量上限) {
        记录队列工作流调试("buildCommandDisplayText.largeList", {
            commandCount: list.length,
            renderedCount: 队列命令展示数量上限
        }, true);
    }
    const rendered = list
        .slice(0, 队列命令展示数量上限)
        .map((cmd, index) => {
            const body = 序列化命令文本(cmd);
            return body.trim() ? `[#${startIndex + index}] ${body}` : '';
        })
        .filter(Boolean);
    if (list.length > 队列命令展示数量上限) {
        rendered.push(`[队列调试] 命令列表过长，已截断展示：共 ${list.length} 条，仅展示前 ${队列命令展示数量上限} 条。`);
    }
    return rendered;
};

type 队列阶段模型信息 = {
    channelName?: string;
    modelName?: string;
};

type 队列阶段计时进度 = {
    phase?: string;
    startedAt?: number;
    finishedAt?: number;
    elapsedMs?: number;
};

const 队列阶段已结束 = (phase?: string): boolean => (
    phase === 'done'
    || phase === 'error'
    || phase === 'skipped'
    || phase === 'cancelled'
);

const 获取队列阶段渠道键 = (config: any, mainConfig?: any | null): string => {
    if (!config) return '';
    return [
        String(config.id || config.名称 || config.供应商 || '').trim(),
        String(config.baseUrl || '').trim().replace(/\/+$/, ''),
        String(config.apiKey || '').trim()
    ].filter(Boolean).join('|') || String(mainConfig?.id || mainConfig?.名称 || mainConfig?.供应商 || '').trim();
};

const 构建队列阶段模型信息 = (
    stageLabel: string,
    config: any,
    mainConfig?: any | null
): 队列阶段模型信息 => {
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

const 合并变量结果到展示响应 = (
    displayResponse: GameResponse,
    mergedParsed: GameResponse
): GameResponse => ({
    ...displayResponse,
    tavern_commands: Array.isArray(mergedParsed.tavern_commands) ? mergedParsed.tavern_commands : [],
    variable_calibration_report: mergedParsed.variable_calibration_report,
    variable_calibration_commands: mergedParsed.variable_calibration_commands,
    variable_calibration_model: mergedParsed.variable_calibration_model
});

const 附加队列阶段模型信息 = <T extends { channelName?: string; modelName?: string }>(
    progress: T,
    info: 队列阶段模型信息
): T => ({
    ...progress,
    channelName: progress.channelName || info.channelName,
    modelName: progress.modelName || info.modelName
});

export type 发送选项 = {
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

export type 发送结果 = {
    cancelled?: boolean;
    /** 正文（含文章优化）已完成，但变量/世界/规划/地图等待玩家确认后再执行 */
    pausedAfterStory?: boolean;
    attachedRecallPreview?: string;
    preparedRecallTag?: string;
    needRecallConfirm?: boolean;
    recallFailed?: boolean;
    needRerollConfirm?: boolean;
    parseErrorMessage?: string;
    parseErrorDetail?: string;
    parseErrorRawText?: string;
    errorDetail?: string;
    errorTitle?: string;
    recoveryHint?: string;
};

type 主剧情发送当前状态 = {
    历史记录: 聊天记录结构[];
    场外对话?: 场外对话消息结构[];
    记忆系统: 记忆系统结构;
    角色: 角色数据结构;
    环境: any;
    社交: any[];
    世界: any;
    战斗: any;
    玩家门派: any;
    任务列表: any[];
    约定列表: any[];
    剧情: 剧情系统结构;
    剧情规划: 剧情规划结构;
    女主剧情规划?: 女主剧情规划结构;
    同人剧情规划?: 同人剧情规划结构;
    同人女主剧情规划?: 同人女主剧情规划结构;
    导演圣经?: DirectorWorldBible;
    上一回合导演圣经?: DirectorWorldBible;
    worldEvents?: string[];
    场外交易暂存?: 场外交易记录结构[];
    场外战果暂存?: 场外战果暂存结构[];
    开局配置?: OpeningConfig;
    游戏初始时间?: string;
    loading: boolean;
    gameConfig: any;
    apiConfig: any;
    memoryConfig: any;
    visualConfig: any;
    sceneImageArchive: any;
    prompts: any[];
    内置提示词列表: 内置提示词条目结构[];
    世界书列表: 世界书结构[];
    叙事平静值?: 叙事状态结构;
    叙事平静值配置?: 叙事平静值配置结构;
};

type 主剧情发送依赖 = {
    abortControllerRef: { current: AbortController | null };
    /** 注册「正文后暂停」的续跑入口；未提供时退回自动执行全部后续阶段 */
    注册待继续后续步骤?: (payload: { 阶段摘要: string[]; 回合标识?: number; 放弃?: () => void; 执行: () => Promise<void> }) => void;
    /** 暂停续跑前读取最新状态：玩家可能在暂停期间改过背包/装备/功法/社交，也可能追加过系统消息或场外对话 */
    获取续跑状态快照?: () => {
        命令基线?: Partial<{
            角色: any;
            环境: any;
            社交: any[];
            世界: any;
            战斗: any;
            玩家门派: any;
            任务列表: any[];
            约定列表: any[];
            剧情: any;
            女主剧情规划: any;
        }>;
        历史?: 聊天记录结构[];
        场外对话?: 场外对话消息结构[];
        场外交易暂存?: 场外交易记录结构[];
        场外战果暂存?: 场外战果暂存结构[];
    } | null;
    recallAbortControllerRef: { current: AbortController | null };
    前台发送序号Ref?: { current: number };
    获取会话代次?: () => number;
    获取最新角色Snapshot?: () => 角色数据结构 | undefined;
    setLoading: (value: boolean) => void;
    set后台队列处理中: (value: boolean) => void;
    setShowSettings: (value: boolean) => void;
    设置角色?: (value: 角色数据结构) => void;
    设置环境?: (value: any) => void;
    设置社交?: (value: any[]) => void;
    设置世界?: (value: any) => void;
    设置剧情: (value: 剧情系统结构) => void;
    设置剧情规划?: (value: 剧情规划结构) => void;
    设置女主剧情规划?: (value: 女主剧情规划结构 | undefined) => void;
    设置任务列表?: (value: any[]) => void;
    设置约定列表?: (value: any[]) => void;
    设置玩家门派?: (value: 详细门派结构) => void;
    设置战斗?: (value: 战斗状态结构) => void;
    设置导演圣经?: (value: DirectorWorldBible | undefined) => void;
    设置上一回合导演圣经?: (value: DirectorWorldBible | undefined) => void;
    setWorldEvents?: (value: string[]) => void;
    设置历史记录: (value: 聊天记录结构[] | ((prev: 聊天记录结构[]) => 聊天记录结构[])) => void;
    设置叙事平静值: (value: 叙事状态结构) => void;
    应用并同步记忆系统: (memory: 记忆系统结构, options?: { 静默总结提示?: boolean }) => void;
    清空场外对话暂存?: () => void;
    清空场外交易暂存?: () => void;
    清空场外战果暂存?: () => void;
    构建系统提示词: (promptPool: any[], memoryData: 记忆系统结构, socialData: any[], statePayload: any, options?: any) => Promise<主剧情系统上下文 & {
        runtimePromptStates: Record<string, any>;
    }> | (主剧情系统上下文 & {
        runtimePromptStates: Record<string, any>;
    });
    processResponseCommands: (
        response: GameResponse,
        baseState?: Partial<响应命令处理状态>,
        options?: {
            applyState?: boolean;
            executionMode?: 'normal' | 'review-preview' | 'review-apply';
            onCommandDiagnostic?: (diagnostic: { command: TavernCommand; status: 'accepted' | 'rejected'; code?: string; reason?: string }) => void;
        }
    ) => 响应命令处理状态;
    performAutoSave: (snapshot?: 自动存档快照结构) => Promise<{ id?: number } | null>;
    执行NPC变量自动备份?: (socialList: any[], options?: { 标签?: string }) => void | Promise<void>;
    执行正文润色: (
        baseResponse: GameResponse,
        rawText: string,
        options?: 正文润色选项
    ) => Promise<{ response: GameResponse; applied: boolean; error?: string; rawText?: string }>;
    执行世界演变更新: (params?: 世界演变触发参数) => Promise<世界演变执行结果>;
    触发新增NPC自动生图: (npcs: any[]) => void;
    触发对白NPC头像补全: (npcs: any[]) => void;
    检查主角每回合生图: (player: 角色数据结构) => void;
    触发场景自动生图: (params: {
        response: GameResponse;
        bodyText?: string;
        env?: any;
        turnNumber?: number;
        playerInput?: string;
        source?: 'auto' | 'manual' | 'retry';
        autoApply?: boolean;
    }) => void;
    应用常驻壁纸为背景: () => Promise<void> | void;
    提取新增NPC列表: (beforeList: any[], afterList: any[]) => any[];
    推入重Roll快照: (snapshot: 回合快照结构) => void;
    弹出重Roll快照: () => 回合快照结构 | undefined;
    回档到快照: (snapshot: 回合快照结构, options?: { 保留图片状态?: boolean }) => void;
    深拷贝: <T>(value: T) => T;
    按回合窗口裁剪历史: (history: 聊天记录结构[], rounds: number) => 聊天记录结构[];
    规范化环境信息: (envLike?: any) => any;
    规范化剧情状态: (raw?: any, envLike?: any) => 剧情系统结构;
    规范化剧情规划状态: (raw?: any) => 剧情规划结构;
    规范化女主剧情规划状态: (raw?: any) => 女主剧情规划结构 | undefined;
    规范化同人剧情规划状态: (raw?: any) => 同人剧情规划结构 | undefined;
    规范化同人女主剧情规划状态: (raw?: any) => 同人女主剧情规划结构 | undefined;
    规范化世界状态: (raw?: any) => any;
    游戏设置启用自动重试: (config?: any) => boolean;
    执行带自动重试的生成请求: <T>(params: {
        enabled: boolean;
        action: (attempt: number, lastError?: any) => Promise<T>;
        onRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
    }) => Promise<T>;
    更新流式草稿为自动重试提示: (history: 聊天记录结构[], attempt: number, maxAttempts: number, reason?: string) => 聊天记录结构[];
    提取解析失败原始信息: (error: any) => string;
    提取原始报错详情: (error: any) => string;
    格式化错误详情: (error: any) => string;
    获取原始AI消息: (rawText: string) => string;
    估算消息Token: (messages: Array<{ role?: string; content?: string; name?: string }>, model?: string) => number;
    估算AI输出Token: (text: string, model?: string) => number;
    计算回复耗时秒: (startedAt: number, finishedAt?: number) => number;
    文章优化功能已开启: () => boolean;
    后台执行统一规划分析: (params: {
        state: {
            环境: any;
            社交: any[];
            世界: any;
            剧情: 剧情系统结构;
            剧情规划: 剧情规划结构;
            女主剧情规划?: 女主剧情规划结构;
            同人剧情规划?: 同人剧情规划结构;
            同人女主剧情规划?: 同人女主剧情规划结构;
        };
        playerInput: string;
        gameTime: string;
        response: GameResponse;
        shouldApply?: () => boolean;
        onRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
        onStreamDelta?: (delta: string, accumulated: string) => void;
        signal?: AbortSignal;
        prefetchedRawText?: string;
    }) => Promise<{ updated: boolean; message: string; rawText?: string; commands: any[]; storyPlanCommands?: any[]; heroinePlanCommands?: any[] }>;
    后台执行变量生成: (params: {
        snapshot: 回合快照结构;
        parsedResponse: GameResponse;
        displayResponse?: GameResponse;
        rawText: string;
        playerInput: string;
        inputTokens?: number;
        responseDurationSec?: number;
        worldEvolutionUpdated?: boolean;
        extraPromptAppend?: string;
        prefetchedRawText?: string;
        onProgress?: (progress: 变量生成进度) => void;
    }) => Promise<void>;
    执行变量生成并合并响应: (params: {
        snapshot: 回合快照结构;
        parsedResponse: GameResponse;
        mergeTargetResponse?: GameResponse;
        stepCache?: import('./variableStepRunner').VariableStepCache;
        displayResponse?: GameResponse;
        rawText: string;
        playerInput: string;
        inputTokens?: number;
        responseDurationSec?: number;
        worldEvolutionUpdated?: boolean;
        extraPromptAppend?: string;
        prefetchedRawText?: string;
        onProgress?: (progress: 变量生成进度) => void;
    }) => Promise<{
        mergedParsed: GameResponse;
        mergedDisplayResponse: GameResponse;
        variableCalibration: {
            commands: any[];
            reports: string[];
            rawText: string;
            model: string;
        } | null;
    } | null>;
};

const 提取全部情节事件 = (rawText: string): Array<{ prefix: string; event: string }> => {
    const results: Array<{ prefix: string; event: string }> = [];
    const regex = /<情节事件>([\s\S]*?)<\/情节事件>/gi;
    let match;
    while ((match = regex.exec(rawText)) !== null) {
        const full = match[1].trim();
        const pm = full.match(/^(介入|退出|结束|延续)[：:]?\s*/);
        if (pm) {
            results.push({ prefix: pm[1], event: full.slice(pm[0].length).trim() });
        }
    }
    return results;
};

const 计算本回合目标计数 = (
    tags: Array<{ prefix: string }>,
    当前计数: number,
    config: 叙事平静值配置结构
): number => {
    const 上限 = config.上限 ?? 32;
    const 无标签增量 = config.无标签增量 ?? 2;
    const 延续增量 = config.延续增量 ?? 1;
    if (tags.length === 0) {
        return Math.min(当前计数 + 无标签增量, 上限);
    }
    const candidates = tags.map(t => {
        if (t.prefix === '介入' || t.prefix === '退出' || t.prefix === '结束') return 0;
        return Math.min(当前计数 + 延续增量, 上限);
    });
    return Math.min(...candidates);
};

export const 执行主剧情发送工作流 = async (
    content: string,
    isStreaming: boolean,
    currentState: 主剧情发送当前状态,
    deps: 主剧情发送依赖,
    options?: 发送选项
): Promise<发送结果> => {
    const sendGeneration = deps.获取会话代次?.();
    let historyBeforeSend = [...currentState.历史记录];
    const lastMessage = historyBeforeSend.length > 0 ? historyBeforeSend[historyBeforeSend.length - 1] : null;

    if (
        lastMessage
        && lastMessage.role === 'system'
        && typeof lastMessage.content === 'string'
        && lastMessage.content.startsWith('[系统错误]:')
        && historyBeforeSend.length >= 2
    ) {
        const userMessageCandidate = historyBeforeSend[historyBeforeSend.length - 2];
        if (userMessageCandidate.role === 'user') {
            historyBeforeSend = historyBeforeSend.slice(0, -2);
            deps.设置历史记录(historyBeforeSend);
        }
    }

    if (!content.trim() || currentState.loading) return {};

    // 省次数模式：整回合只发一次请求（主剧情），其余环节从这一次输出的分节里拆。
    // 接口不可用时静默回退普通链路，避免打开开关后整个回合无法进行。
    const 省次数模式开启 = 省次数模式已启用(currentState.apiConfig);
    const 省次数指定接口 = 省次数模式开启 ? 获取省次数模式接口配置(currentState.apiConfig) : null;
    const 使用省次数模式 = Boolean(省次数指定接口 && 接口配置是否可用(省次数指定接口));
    if (省次数模式开启 && !使用省次数模式) {
        recordDiagnosticLog('warn', ['省次数模式接口不可用，已回退主剧情接口', {
            hasConfig: Boolean(省次数指定接口),
            model: 省次数指定接口?.model || ''
        }]);
    }
    const activeApi = 使用省次数模式
        ? (省次数指定接口 as NonNullable<typeof 省次数指定接口>)
        : 获取主剧情接口配置(currentState.apiConfig);
    if (!接口配置是否可用(activeApi)) {
        alert('请先在设置中填写 API 地址/API Key，并选择主剧情使用模型');
        deps.setShowSettings(true);
        return { cancelled: true };
    }
    // 「按现有开关自动决定」：参与环节完全沿用用户已经配置的各阶段开关与接口可用性。
    const 省次数启用环节: 省次数环节[] = [];
    if (deps.文章优化功能已开启() && 接口配置是否可用(获取文章优化接口配置(currentState.apiConfig))) {
        省次数启用环节.push('polish');
    }
    if (变量生成功能已启用(currentState.apiConfig) && 接口配置是否可用(获取变量计算接口配置(currentState.apiConfig))) {
        省次数启用环节.push('variable');
    }
    if (currentState.apiConfig?.功能模型占位?.世界演变功能启用 !== false) 省次数启用环节.push('world');
    if (currentState.apiConfig?.功能模型占位?.规划分析功能启用 !== false) 省次数启用环节.push('planning');
    if (currentState.apiConfig?.功能模型占位?.地图生成功能启用 !== false) 省次数启用环节.push('map');
    const runtimeGameConfigV2 = 规范化游戏设置(currentState.gameConfig);
    const classic = runtimeGameConfigV2.启用2_0剧情引擎 === false;
    const naturalProseSnapshotPending = naturalProseSettingsService.load().then(
        value => ({ value, error: undefined }), error => ({ value: undefined, error })
    );
    const stageModelInfo = {
        recall: 构建队列阶段模型信息('剧情回忆', 获取剧情回忆接口配置(currentState.apiConfig), activeApi),
        polish: 构建队列阶段模型信息('文章优化', 获取文章优化接口配置(currentState.apiConfig), activeApi),
        variable: 构建队列阶段模型信息('变量生成', 获取变量计算接口配置(currentState.apiConfig), activeApi),
        world: 构建队列阶段模型信息('动态世界', 获取世界演变接口配置(currentState.apiConfig), activeApi),
        planning: 构建队列阶段模型信息('规划分析', 获取规划分析接口配置(currentState.apiConfig), activeApi),
        director: 构建队列阶段模型信息('2.0 导演推演', 获取导演推演接口配置(currentState.apiConfig), activeApi),
        map: 构建队列阶段模型信息('地图更新', 获取地图自动更新接口配置(currentState.apiConfig), activeApi)
    };
    const stageTiming: Partial<Record<独立阶段标识 | 'recall' | 'director', { startedAt: number; finishedAt?: number }>> = {};
    const 附加队列阶段运行信息 = <T extends 队列阶段计时进度 & { channelName?: string; modelName?: string }>(
        stageId: 独立阶段标识 | 'recall' | 'director',
        progress: T,
        info: 队列阶段模型信息
    ): T => {
        const now = Date.now();
        const current = stageTiming[stageId] || { startedAt: now };
        if (progress.phase === 'start' || progress.phase === 'stream') {
            current.startedAt = current.startedAt || now;
            current.finishedAt = undefined;
        } else if (队列阶段已结束(progress.phase)) {
            current.finishedAt = current.finishedAt || now;
        }
        stageTiming[stageId] = current;
        const finishedAt = current.finishedAt;
        const elapsedMs = typeof progress.elapsedMs === 'number'
            ? progress.elapsedMs
            : Math.max(0, (finishedAt || now) - current.startedAt);
        return 附加队列阶段模型信息({
            ...progress,
            startedAt: progress.startedAt || current.startedAt,
            finishedAt: progress.finishedAt || finishedAt,
            elapsedMs
        }, info);
    };
    if (options) {
        const originalOptions = options;
        options = {
            ...originalOptions,
            onRecallProgress: originalOptions.onRecallProgress
                ? (progress) => originalOptions.onRecallProgress?.(附加队列阶段运行信息('recall', progress, stageModelInfo.recall))
                : undefined,
            onPolishProgress: originalOptions.onPolishProgress
                ? (progress) => originalOptions.onPolishProgress?.(附加队列阶段运行信息('polish', progress, stageModelInfo.polish))
                : undefined,
            onVariableGenerationProgress: originalOptions.onVariableGenerationProgress
                ? (progress) => originalOptions.onVariableGenerationProgress?.(附加队列阶段运行信息('variable', progress, stageModelInfo.variable))
                : undefined,
            onWorldEvolutionProgress: originalOptions.onWorldEvolutionProgress
                ? (progress) => originalOptions.onWorldEvolutionProgress?.(附加队列阶段运行信息('world', progress, stageModelInfo.world))
                : undefined,
            onPlanningProgress: originalOptions.onPlanningProgress
                ? (progress) => originalOptions.onPlanningProgress?.(附加队列阶段运行信息('planning', progress, stageModelInfo.planning))
                : undefined,
            onDirectorProgress: originalOptions.onDirectorProgress
                ? (progress) => originalOptions.onDirectorProgress?.(附加队列阶段运行信息('director', progress, stageModelInfo.director))
                : undefined,
            onMapUpdateProgress: originalOptions.onMapUpdateProgress
                ? (progress) => originalOptions.onMapUpdateProgress?.(附加队列阶段运行信息('map', progress, stageModelInfo.map))
                : undefined
        };
    }

    const mainRequestStartedAt = Date.now();
    // let：「正文后暂停后续步骤」恢复时需要换一个新的 AbortController，
    // 否则暂停期间 ref 已被上游 finally 清空，玩家无法再停止后续队列。
    let controller = new AbortController();
    deps.abortControllerRef.current = controller;
    const recallConfig = currentState.apiConfig?.功能模型占位 || ({} as any);
    const recallFeatureEnabled = Boolean(recallConfig.剧情回忆独立模型开关);
    const recallMinRound = Math.max(1, Number(recallConfig.剧情回忆最早触发回合) || 10);
    const normalizedMemBeforeSend = 规范化记忆系统(currentState.记忆系统);
    const nextRound = (Array.isArray(normalizedMemBeforeSend.回忆档案) ? normalizedMemBeforeSend.回忆档案.length : 0) + 1;
    const recallRoundReady = nextRound >= recallMinRound;
    const extracted = 提取剧情回忆标签(content);
    let sendInput = extracted.cleanInput || content.trim();
    // 润色阶段在省次数模式下不再单独发请求，因此必须把它本该收到的用户配置与运行时约束提前写进协议。
    // 注意：必须放在 sendInput 初始化之后，否则 let 的暂时性死区会抛 ReferenceError。
    const 省次数润色补充指令 = 使用省次数模式 && 省次数启用环节.includes('polish')
        ? (() => {
            const feature = currentState.apiConfig?.功能模型占位;
            const 配置提示词 = feature?.文章优化提示词;
            const 自定义提示词 = classic ? 选择经典文章优化提示词(配置提示词)
                : (typeof 配置提示词 === 'string' ? 配置提示词.trim() : '');
            const 运行时配置 = 规范化游戏设置(currentState.gameConfig);
            const 字数要求 = Number(运行时配置.字数要求) || 0;
            const 叙事人称 = 运行时配置.叙事人称 || '第二人称';
            return [
                自定义提示词 ? `【用户配置的文章优化提示词 · 必须遵守】\n${自定义提示词}` : '',
                classic ? 构建文章优化思维链(true) : '',
                '【本回合润色硬约束 · 必须遵守】',
                `- 润色后正文保持在 ${字数要求} 字左右，不得压缩成大纲、摘要或设定说明。`,
                '- 角色对白必须单独成行并以【角色名】开头；旁白只写动作、环境与心理，不得把对白混进旁白行。',
                '- 禁止在【旁白】/【角色名】行用（）或()补充描写；括号信息改写成独立句并入动作链。',
                `- 叙事人称固定为${叙事人称}。`,
                `- 本回合玩家输入：${sendInput || '（无）'}。只能保留与输入一致的玩家发言，不得替主角补写未输入的关键决策与台词。`,
                获取繁体输出指令(currentState.gameConfig)
            ].filter(Boolean).join('\n');
        })()
        : '';
    // 变量阶段在省次数模式下也不再单独请求，原独立请求里的校准规则必须一起进主剧情提示词。
    const 省次数变量补充规则 = 使用省次数模式 && 省次数启用环节.includes('variable')
        ? 构建变量相关规则提示词({
            // 该函数当前只按 gameConfig 过滤内置纪律条目，promptPool 传空数组即可，
            // 避免把「内置提示词条目结构」误当成「提示词结构」。
            promptPool: [],
            gameConfig: 规范化游戏设置(currentState.gameConfig)
        })
        : '';
    const 省次数附加协议 = 使用省次数模式
        ? 构建省次数附加输出协议(省次数启用环节, 省次数润色补充指令, 省次数变量补充规则)
        : '';
    let recallTag = extracted.recallTag;
    let attachedRecallPreview = '';
    // 动态超时：基础 + 每 10 回合追加，封顶上限。上下文越长，检索越慢，死板 25s 不够用。
    const recallMemoryConfig = 规范化记忆配置(currentState.memoryConfig);
    const recallBaseSeconds = Math.max(5, Number(recallMemoryConfig.剧情回忆检索基础超时秒数) || 25);
    const recallPer10Seconds = Math.max(0, Number(recallMemoryConfig.剧情回忆检索每10回合追加秒数) || 6);
    const recallMaxSeconds = Math.max(recallBaseSeconds, Number(recallMemoryConfig.剧情回忆检索最大超时秒数) || 180);
    const recallScaledSeconds = recallBaseSeconds + Math.floor(Math.max(0, nextRound - 1) / 10) * recallPer10Seconds;
    const recallTimeoutMs = Math.min(recallMaxSeconds, recallScaledSeconds) * 1000;
    const recallMaxAttempts = 2;

    const createRecallTimeoutError = () => {
        const error = new Error(`剧情回忆检索超时（${Math.max(1, Math.ceil(recallTimeoutMs / 1000))} 秒）`);
        error.name = 'TimeoutError';
        return error;
    };

    const runRecallAttempt = async () => {
        const recallController = new AbortController();
        deps.recallAbortControllerRef.current = recallController;
        const abortRecall = () => recallController.abort();
        controller.signal.addEventListener('abort', abortRecall, { once: true });

        try {
            return await new Promise<Awaited<ReturnType<typeof 执行剧情回忆检索>>>((resolve, reject) => {
                const timeoutId = window.setTimeout(() => {
                    recallController.abort();
                    reject(createRecallTimeoutError());
                }, recallTimeoutMs);

                执行剧情回忆检索(
                    sendInput,
                    normalizedMemBeforeSend,
                    currentState.apiConfig,
                    {
                        signal: recallController.signal,
                        onDelta: (_delta, accumulated) => {
                            options?.onRecallProgress?.({ phase: 'stream', text: accumulated });
                        }
                    },
                    currentState.gameConfig
                ).then(resolve).catch(reject).finally(() => {
                    window.clearTimeout(timeoutId);
                });
            });
        } finally {
            controller.signal.removeEventListener('abort', abortRecall);
            if (deps.recallAbortControllerRef.current === recallController) {
                deps.recallAbortControllerRef.current = null;
            }
        }
    };

    if (recallFeatureEnabled && recallRoundReady && !recallTag) {
        try {
            options?.onRecallProgress?.({ phase: 'start', text: '正在检索剧情回忆...' });
            let recalled = null;
            for (let attempt = 1; attempt <= recallMaxAttempts; attempt += 1) {
                options?.onRecallProgress?.({
                    phase: 'start',
                    text: attempt > 1
                        ? `正在重试剧情回忆检索（${attempt}/${recallMaxAttempts}）...`
                        : '正在检索剧情回忆...'
                });
                try {
                    recalled = await runRecallAttempt();
                    break;
                } catch (error: any) {
                    if (error?.name === 'AbortError') {
                        throw error;
                    }
                    if (attempt >= recallMaxAttempts) {
                        throw error;
                    }
                    options?.onRecallProgress?.({
                        phase: 'error',
                        text: `${error?.message || '剧情回忆检索失败'}\n正在自动重试...`
                    });
                }
            }
            if (!recalled) {
                deps.abortControllerRef.current = null;
                deps.recallAbortControllerRef.current = null;
                options?.onRecallProgress?.({ phase: 'error', text: '已开启剧情回忆模型，但未配置可用接口。' });
                deps.setShowSettings(true);
                return {
                    cancelled: true,
                    recallFailed: true,
                    errorTitle: '剧情回忆未配置',
                    errorDetail: '已开启剧情回忆模型，但未配置可用接口。'
                };
            }
            attachedRecallPreview = recalled.previewText;
            options?.onRecallProgress?.({ phase: 'done', text: recalled.previewText });
            const silentConfirm = Boolean(currentState.apiConfig?.功能模型占位?.剧情回忆静默确认);
            if (!silentConfirm) {
                deps.abortControllerRef.current = null;
                deps.recallAbortControllerRef.current = null;
                return {
                    cancelled: true,
                    attachedRecallPreview: recalled.previewText,
                    preparedRecallTag: recalled.tagContent,
                    needRecallConfirm: true
                };
            }
            recallTag = recalled.tagContent;
        } catch (error: any) {
            console.error('剧情回忆检索失败', error);
            options?.onRecallProgress?.({ phase: 'error', text: error?.message || '剧情回忆检索失败' });
            deps.abortControllerRef.current = null;
            deps.recallAbortControllerRef.current = null;
            return {
                cancelled: true,
                recallFailed: true,
                errorTitle: '剧情回忆检索失败',
                errorDetail: error?.message || '未知错误'
            };
        }
    }

    if (!sendInput.trim()) {
        deps.abortControllerRef.current = null;
        deps.recallAbortControllerRef.current = null;
        return { cancelled: true };
    }
    if (deps.获取会话代次?.() !== sendGeneration) return { cancelled: true };
    const 本次发送序号 = deps.前台发送序号Ref ? (deps.前台发送序号Ref.current += 1) : 0;
    const 本次仍是最新前台回合 = () => !deps.前台发送序号Ref || deps.前台发送序号Ref.current === 本次发送序号;

    const canonicalTime = 环境时间转标准串(currentState.环境);
    const currentGameTime = canonicalTime || '未知时间';
    const memBeforeSend = normalizedMemBeforeSend;
    let resolve自动存档完成: (id: number | null) => void = () => undefined;
    let 自动存档完成已收束 = false;
    const 自动存档完成 = new Promise<number | null>((resolve) => {
        resolve自动存档完成 = resolve;
    });
    const 收束自动存档完成 = (id: number | null) => {
        if (自动存档完成已收束) return;
        自动存档完成已收束 = true;
        resolve自动存档完成(id);
    };
    // 单回合总等待上限（默认 0=不限）：从回合开始计时，覆盖主剧情重试与后台队列；
    // 到限中止当前控制器并标记不可重试，走失败决策而不是静默再等一轮。
    const 单回合总等待上限毫秒 = 获取单回合总等待上限毫秒(runtimeGameConfigV2.游玩请求超时设置);
    let 总预算到限错误: (Error & { 不可重试: boolean }) | null = null;
    let 总预算计时器: ReturnType<typeof setTimeout> | null = null;
    if (单回合总等待上限毫秒 > 0) {
        const 剩余毫秒 = Math.max(0, 单回合总等待上限毫秒 - (Date.now() - mainRequestStartedAt));
        总预算计时器 = setTimeout(() => {
            总预算到限错误 = 创建单回合总等待超时错误(Math.round(单回合总等待上限毫秒 / 60000));
            recordDiagnosticLog('warn', ['单回合总等待上限到限', { 上限毫秒: 单回合总等待上限毫秒 }]);
            try { controller.abort(总预算到限错误); } catch { controller.abort(); }
        }, 剩余毫秒);
    }
    const 清除总预算计时器 = () => {
        if (总预算计时器) { clearTimeout(总预算计时器); 总预算计时器 = null; }
    };
    void 自动存档完成.then(清除总预算计时器);
    const 本回合重Roll快照: 回合快照结构 = {
        剧情回合序号: nextRound,
        审查基准来源: '真实回合前',
        玩家输入: sendInput,
        游戏时间: currentGameTime,
        自动存档完成,
        回档前状态: {
            角色: deps.深拷贝(currentState.角色),
            环境: deps.规范化环境信息(deps.深拷贝(currentState.环境)),
            社交: deps.深拷贝(currentState.社交),
            世界: deps.深拷贝(currentState.世界),
            战斗: deps.深拷贝(currentState.战斗),
            玩家门派: deps.深拷贝(currentState.玩家门派),
            任务列表: deps.深拷贝(currentState.任务列表),
            约定列表: deps.深拷贝(currentState.约定列表),
            剧情: deps.深拷贝(currentState.剧情),
            剧情规划: deps.深拷贝(currentState.剧情规划),
            女主剧情规划: deps.深拷贝(currentState.女主剧情规划),
            同人剧情规划: deps.深拷贝(currentState.同人剧情规划),
            同人女主剧情规划: deps.深拷贝(currentState.同人女主剧情规划),
            导演圣经: deps.深拷贝(currentState.导演圣经),
            记忆系统: deps.深拷贝(memBeforeSend),
            叙事平静值: deps.深拷贝(currentState.叙事平静值 || { 平静计数: 0, 情节事件记录: [] }),
            场外对话: deps.深拷贝(currentState.场外对话 || []),
            场外交易暂存: deps.深拷贝(currentState.场外交易暂存 || []),
            场外战果暂存: deps.深拷贝(currentState.场外战果暂存 || []),
            世界大事: Array.isArray(currentState.worldEvents) ? deps.深拷贝(currentState.worldEvents) : []
        },
        回档前持久态: {
            视觉设置: deps.深拷贝(currentState.visualConfig),
            场景图片档案: deps.深拷贝(currentState.sceneImageArchive)
        },
        回档前历史: deps.深拷贝(historyBeforeSend)
    };
    deps.推入重Roll快照(本回合重Roll快照);
    if (classic && currentState.导演圣经) {
        deps.设置上一回合导演圣经?.(本回合重Roll快照.回档前状态.导演圣经);
    }
    void Promise.resolve(deps.执行NPC变量自动备份?.(currentState.社交, {
        标签: `回合发送前 · ${currentGameTime}`
    })).catch((error) => {
        recordDiagnosticLog('warn', ['NPC变量自动备份失败', {
            message: error?.message || '',
            stack: typeof error?.stack === 'string' ? error.stack : undefined
        }]);
        console.warn('NPC变量自动备份失败', error);
    });

    const normalizedMemoryConfig = 规范化记忆配置(currentState.memoryConfig);
    const immediateUploadLimit = Math.max(1, Number(normalizedMemoryConfig.即时消息上传条数N) || 10);
    const roundsBeforeCurrentInput = Math.max(0, immediateUploadLimit - 1);
    const contextHistory = deps.按回合窗口裁剪历史(historyBeforeSend, roundsBeforeCurrentInput);
    const updatedMemSys = 规范化记忆系统(memBeforeSend);

    const newUserMsg: 聊天记录结构 = {
        role: 'user',
        content: sendInput,
        timestamp: Date.now(),
        gameTime: currentGameTime
    };
    const updatedContextHistory = [...contextHistory, newUserMsg];
    const updatedDisplayHistory = [...historyBeforeSend, newUserMsg];
    deps.设置历史记录(updatedDisplayHistory);
    deps.setLoading(true);

    const 独立阶段自动重试已启用 = deps.游戏设置启用自动重试(规范化游戏设置(currentState.gameConfig));
    const 请求独立阶段失败决策 = async (params: 独立阶段失败决策参数): Promise<独立阶段失败决策> => {
        const message = [
            `${params.stageLabel}请求失败：`,
            params.errorText || '未知错误',
            '',
            '选择“重试”会重新执行当前阶段；选择“跳过”会保留当前结果并继续后续阶段。'
        ].join('\n');
        if (options?.onStageFailureDecision) {
            const result = await Promise.resolve(options.onStageFailureDecision(params));
            return result === 'retry' ? 'retry' : 'skip';
        }
        if (typeof window !== 'undefined') {
            return window.confirm(`${message}\n\n确定要重试当前阶段吗？`) ? 'retry' : 'skip';
        }
        return 'skip';
    };
    const 执行可重试独立阶段 = async <T,>(params: {
        stageId: 独立阶段标识;
        stageLabel: string;
        run: () => Promise<T>;
        beforeAttempt?: (attempt: number) => void;
        onAutoRetry?: (attempt: number, maxAttempts: number, reason: string) => void;
        onError?: (errorText: string) => void;
        onSkip?: (errorText: string) => void;
        getErrorText?: (error: any) => string;
        useGlobalAutoRetry?: boolean;
        skipFailureDecision?: boolean;
    }): Promise<{ completed: boolean; result?: T }> => {
        let manualAttempt = 0;
        while (true) {
            if (controller.signal.aborted) {
                throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
            }
            manualAttempt += 1;
            params.beforeAttempt?.(manualAttempt);
            try {
                const result = await deps.执行带自动重试的生成请求<T>({
                    enabled: params.useGlobalAutoRetry !== false && 独立阶段自动重试已启用,
                    action: params.run,
                    onRetry: params.onAutoRetry
                });
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }
                return { completed: true, result };
            } catch (error: any) {
                if (error?.name === 'AbortError') {
                    throw error;
                }
                const errorText = params.getErrorText
                    ? params.getErrorText(error)
                    : (
                        deps.提取原始报错详情(error)
                        || deps.格式化错误详情(error)
                        || error?.message
                        || '未知错误'
                );
                params.onError?.(errorText);
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }
                if (params.skipFailureDecision) {
                    params.onSkip?.(errorText);
                    return { completed: false };
                }
                const decision = await 请求独立阶段失败决策({
                    stageId: params.stageId,
                    stageLabel: params.stageLabel,
                    errorText,
                    manualAttempt
                });
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }
                if (decision === 'retry') {
                    continue;
                }
                params.onSkip?.(errorText);
                return { completed: false };
            }
        }
    };

    let 后台队列已启动 = false;
    let 已注册暂停续跑 = false;
    let streamMarker = 0;
    let latestStreamDraftText = '';
    // 流式输出被上游意外终止（如内容审核掐断、代理断流、流式空闲超时）后置为 true，
    // 后续自动重试改用非流式请求，避免同一内容在流式通道上反复被掐断。
    let 流式意外终止需降级非流式 = false;

    try {
        const naturalProseLoaded = await naturalProseSnapshotPending;
        if (naturalProseLoaded.error) throw naturalProseLoaded.error;
        const naturalProseSnapshot = naturalProseLoaded.value;
        const useStoryV2Turn = Boolean(
            !使用省次数模式
            && !构建同人运行时提示词包({ openingConfig: currentState.开局配置 }).enabled
            && runtimeGameConfigV2.启用Agent引擎模式 !== true
            && runtimeGameConfigV2.启用2_0剧情引擎 !== false
            && (currentState.导演圣经 || deps.设置导演圣经)
        );
        if (useStoryV2Turn) {
            const 是否当前V2会话仍有效 = () => 本次仍是最新前台回合()
                && deps.获取会话代次?.() === sendGeneration && !controller.signal.aborted;
            if (!是否当前V2会话仍有效()) return { cancelled: true };
            if (isStreaming) {
                streamMarker = Date.now();
                deps.设置历史记录([
                    ...updatedDisplayHistory,
                    {
                        role: 'assistant',
                        content: '',
                        timestamp: streamMarker,
                        gameTime: currentGameTime
                    }
                ]);
            }
            const worldPromptContent = (Array.isArray(currentState.prompts)
                ? currentState.prompts.find((p: any) => p?.id === 'core_world')?.内容
                : '') || '';
            const currentDirectorBible = deps.深拷贝(currentState.导演圣经)
                || 从状态构建2_0导演圣经({
                    worldPrompt: worldPromptContent,
                    role: currentState.角色,
                    social: currentState.社交,
                    world: currentState.世界,
                    story: currentState.剧情,
                    storyPlan: currentState.剧情规划
                });
            const preTurnDirectorBible = deps.深拷贝(currentDirectorBible);
            deps.设置导演圣经?.(currentDirectorBible);
            const 场外对话提示块V2 = 构建场外对话记录块(currentState.场外对话);
            const 场外交易提示块V2 = 构建场外交易注入块(currentState.场外交易暂存);
            const 场外战果提示块V2 = 构建场外战果注入块(currentState.场外战果暂存);
            const effectiveV2Input = [
                sendInput,
                recallTag ? `【历史回忆检索参考】\n${recallTag}` : '',
                场外对话提示块V2 ? `【场外交流摘要】\n${场外对话提示块V2}` : '',
                场外交易提示块V2,
                场外战果提示块V2
            ].filter(Boolean).join('\n\n');
            const v2State: StoryV2EngineState = {
                turnIndex: nextRound,
                gameInitialTime: currentState.游戏初始时间 || currentGameTime || '1:01:01:06:00',
                worldPrompt: worldPromptContent,
                directorBible: currentDirectorBible,
                角色: deps.深拷贝(currentState.角色),
                环境: deps.规范化环境信息(deps.深拷贝(currentState.环境)),
                社交: deps.深拷贝(Array.isArray(currentState.社交) ? currentState.社交 : []),
                世界: deps.规范化世界状态(deps.深拷贝(currentState.世界)),
                剧情: deps.规范化剧情状态(deps.深拷贝(currentState.剧情), currentState.环境),
                剧情规划: deps.规范化剧情规划状态(deps.深拷贝(currentState.剧情规划)),
                女主剧情规划: deps.规范化女主剧情规划状态(deps.深拷贝(currentState.女主剧情规划)),
                记忆系统: deps.深拷贝(updatedMemSys),
                历史记录: deps.按回合窗口裁剪历史(contextHistory, Math.max(1, Number(normalizedMemoryConfig.即时消息上传条数N) || 6)),
                任务列表: Array.isArray(currentState.任务列表) ? deps.深拷贝(currentState.任务列表) : [],
                世界大事: Array.isArray(currentState.worldEvents) ? [...currentState.worldEvents] : []
            };
            const planningApiV2 = 获取规划分析接口配置(currentState.apiConfig);
            // 2.0 导演推演独立接口：未开导演推演独立模型时回落规划分析接口（其本身再回落主剧情接口），行为向后兼容。
            const directorApiV2 = 获取导演推演接口配置(currentState.apiConfig);
            const v2Config: StoryV2Config = {
                gameConfig: runtimeGameConfigV2,
                apiConfig: activeApi,
                directorApiConfig: 接口配置是否可用(directorApiV2)
                    ? directorApiV2
                    : (接口配置是否可用(planningApiV2) ? planningApiV2 : activeApi),
                openingConfig: currentState.开局配置 || ({} as OpeningConfig),
                worldConfig: {
                    worldName: currentState.开局配置?.modeRuntimeProfile?.identity?.displayName || currentState.开局配置?.题材模式 || '墨色江湖 2.0'
                },
                promptPool: currentState.prompts,
                builtinPromptEntries: currentState.内置提示词列表,
                worldbooks: currentState.世界书列表
            };
            let latestRawDraftForV2Timeout = '';
            const renderedTurn = await deps.执行带自动重试的生成请求({
                enabled: deps.游戏设置启用自动重试(runtimeGameConfigV2),
                action: async (_attempt, lastError) => {
                    latestRawDraftForV2Timeout = '';
                    if (isStreaming && lastError && 是否流式意外终止错误(lastError)) {
                        流式意外终止需降级非流式 = true;
                    }
                    const turnUseStreaming = isStreaming && !流式意外终止需降级非流式;
                    return 渲染主剧情回合V2(v2State, v2Config, effectiveV2Input, {
                        signal: controller.signal,
                        stream: turnUseStreaming,
                        minBodyLength: runtimeGameConfigV2.字数要求,
                        shortBodyMode: runtimeGameConfigV2.字数不足处理方式,
                        executeStreamWithTimeout: (reqSignal, runFn) => 执行主剧情流式请求带空闲超时(
                            reqSignal || controller.signal,
                            (timeoutSignal, markActivity) => runFn(timeoutSignal, markActivity),
                            () => {
                                const draft = (latestRawDraftForV2Timeout || '').trim();
                                if (!draft || !draft.includes('</正文>')) return null;
                                if (runtimeGameConfigV2.启用行动选项 !== false && !draft.includes('</行动选项>')) return null;
                                return draft;
                            },
                            获取游玩请求超时毫秒(runtimeGameConfigV2.游玩请求超时设置),
                            (silenceText) => {
                                if (!streamMarker) return;
                                deps.设置历史记录((prev) => prev.map((item) => (
                                    item.timestamp === streamMarker
                                    && item.role === 'assistant'
                                    && !item.structuredResponse
                                        ? { ...item, streamStatusText: silenceText || undefined }
                                        : item
                                )));
                            }
                        ),
                        onDelta: turnUseStreaming
                            ? (_delta, accumulated) => {
                                latestRawDraftForV2Timeout = accumulated;
                                const preview = 提取2_0流式正文预览(accumulated);
                                if (!preview) return;
                                latestStreamDraftText = preview;
                                if (streamMarker) {
                                    deps.设置历史记录((prev) => prev.map((item) => (
                                        item.timestamp === streamMarker && item.role === 'assistant' && !item.structuredResponse
                                            ? { ...item, content: preview }
                                            : item
                                    )));
                                }
                            }
                            : undefined,
                        // 内层格式/字数重试（renderer 内最多 3 次）不再静默换流：用与外层自动重试一致的提示样式告知玩家。
                        onRetry: (attempt, maxAttempts, reason) => {
                            if (isStreaming) {
                                deps.设置历史记录((prev) => deps.更新流式草稿为自动重试提示(prev, attempt, maxAttempts, reason));
                            }
                        }
                    });
                },
                onRetry: (attempt, maxAttempts, reason) => {
                    const 重试原因 = 流式意外终止需降级非流式 && isStreaming
                        ? 流式意外终止降级提示
                        : reason;
                    if (isStreaming) {
                        deps.设置历史记录((prev) => deps.更新流式草稿为自动重试提示(prev, attempt, maxAttempts, 重试原因));
                    }
                }
            });
            if (controller.signal.aborted) {
                throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
            }
            let displayResponse: GameResponse = renderedTurn.response;
            if (deps.文章优化功能已开启()) {
                try {
                    options?.onPolishProgress?.({ phase: 'start', text: '正在润色 2.0 本回合正文...' });
                    const polished = await deps.执行正文润色(displayResponse, renderedTurn.rawText, {
                        playerInput: sendInput,
                        signal: controller.signal,
                        minLength: runtimeGameConfigV2.字数要求,
                        classicNarrative: false
                    });
                    if (polished.applied) {
                        displayResponse = polished.response;
                        options?.onPolishProgress?.({ phase: 'done', text: '正文润色完成。' });
                    } else {
                        options?.onPolishProgress?.({ phase: 'skipped', text: polished.error || '保持原稿。' });
                    }
                } catch (polishErr: any) {
                    if (polishErr?.name === 'AbortError') throw polishErr;
                    options?.onPolishProgress?.({ phase: 'skipped', text: '正文润色失败，已保留原稿。' });
                }
            } else {
                options?.onPolishProgress?.({ phase: 'skipped', text: '正文优化功能未开启，已跳过。' });
            }
            if (!是否当前V2会话仍有效()) return { cancelled: true };
            const v2EstimatedInputTokens = Math.max(1, Math.round((renderedTurn.contextChars || 0) / 2));
            const v2PromptTokens = renderedTurn.tokenUsage?.promptTokens || v2EstimatedInputTokens;
            options?.onTokenUsageUpdate?.({
                promptTokens: v2PromptTokens,
                cachedTokens: renderedTurn.tokenUsage?.cachedTokens || 0,
                cacheHitRate: renderedTurn.tokenUsage?.cacheHitRate || 0,
                estimatedPromptTokens: v2EstimatedInputTokens,
                contextLimitTokens: 256000
            });
            const aiTimestamp = streamMarker || Date.now();
            const newAiMsgV2: 聊天记录结构 = {
                role: 'assistant',
                content: 'Structured Response',
                structuredResponse: displayResponse,
                rawJson: renderedTurn.rawText,
                timestamp: aiTimestamp,
                gameTime: currentGameTime,
                inputTokens: v2PromptTokens,
                responseDurationSeconds: Math.max(0, Math.round((renderedTurn.elapsedMs || 0) / 100) / 10),
                outputTokens: deps.估算AI输出Token(renderedTurn.rawText, activeApi?.model)
            };
            const committedHistoryV2 = [...updatedDisplayHistory, newAiMsgV2];
            const provisionalMemoryV2 = 写入四段记忆(
                updatedMemSys,
                构建即时记忆条目(currentGameTime, sendInput, displayResponse),
                构建短期记忆条目(currentGameTime, displayResponse),
                {
                    immediateLimit: normalizedMemoryConfig.即时消息上传条数N,
                    shortLimit: normalizedMemoryConfig.短期记忆阈值,
                    midLimit: normalizedMemoryConfig.中期记忆阈值,
                    recordTime: currentGameTime,
                    timestamp: currentGameTime
                }
            );
            deps.设置历史记录(committedHistoryV2);
            deps.应用并同步记忆系统(provisionalMemoryV2);
            deps.设置上一回合导演圣经?.(preTurnDirectorBible);
            deps.清空场外对话暂存?.();
            deps.清空场外交易暂存?.();
            deps.清空场外战果暂存?.();

            let 续跑历史V2: 聊天记录结构[] | null = null;
            let 续跑场外对话V2: 场外对话消息结构[] | null = null;
            let 续跑交易暂存V2: 场外交易记录结构[] | null = null;
            let 续跑战果暂存V2: 场外战果暂存结构[] | null = null;


            const runV2PostTurn = async () => {
                let directorCompleted = false;
                // 导演完成 ≠ 结果已保留：之后还要跑命令处理 / 变量生成 / 地图更新，直到 deps.设置* 全部提交后状态才真正落地。
                // 失败归因按这三段分别记录，否则 processResponseCommands 抛错会被误记成「自动存档失败」并谎称「结果已保留」。
                let 状态已提交 = false;
                let 已进入自动存档 = false;
                // 记录导演流式期间收到的原始回复，供终态事件保留展示（新请求开始时清空）。
                let directorRawText = '';
                try {
                    // 导演是独立请求：开始/结束事件只走 onDirectorProgress，不再占用规划分析通道。
                    options?.onDirectorProgress?.({ phase: 'start', text: '2.0 导演推演（独立请求）：正在核销伏笔、推进暗线与检测重规划...' });
                    options?.onWorldEvolutionProgress?.({ phase: 'start', text: '正在结算离屏人物倒计时与势力暗账...' });
                    const directorUseStreaming = runtimeGameConfigV2.启用非流式输出 !== true
                        && currentState.apiConfig?.功能模型占位?.导演推演非流式输出 !== true;
                    const postRes = await 执行导演后处理V2({
                        state: v2State,
                        apiConfig: v2Config.directorApiConfig || v2Config.apiConfig,
                        storyResponse: displayResponse,
                        playerInput: sendInput,
                        openingConfig: currentState.开局配置,
                        stream: directorUseStreaming,
                        signal: controller.signal,
                        onDelta: directorUseStreaming && options?.onDirectorProgress
                            ? (_delta, accumulated) => {
                                if (controller.signal.aborted) return;
                                directorRawText = accumulated;
                                options?.onDirectorProgress?.({
                                    phase: 'stream',
                                    text: '2.0 导演推演中（流式原始回复）：',
                                    rawText: accumulated
                                });
                            }
                            : undefined
                    });
                    if (!是否当前V2会话仍有效()) {
                        收束自动存档完成(null);
                        return;
                    }
                    let finalEnvV2 = deps.规范化环境信息(postRes.nextState.环境);
                    const rawFinalRoleV2 = 规范化角色物品容器映射(postRes.nextState.角色, {
                        启用饱腹口渴系统: runtimeGameConfigV2.启用饱腹口渴系统,
                        题材模式: currentState.开局配置?.题材模式
                    });
                    let finalRoleV2 = rawFinalRoleV2;
                    let finalSocialV2 = 规范化社交列表(postRes.nextState.社交, { 合并同名: false });
                    let finalWorldV2 = deps.规范化世界状态(postRes.nextState.世界);
                    let finalStoryV2 = deps.规范化剧情状态(postRes.nextState.剧情, finalEnvV2);
                    let finalStoryPlanV2 = deps.规范化剧情规划状态(postRes.nextState.剧情规划);
                    let finalHeroinePlanV2 = postRes.nextState.女主剧情规划
                        ? deps.规范化女主剧情规划状态(postRes.nextState.女主剧情规划)
                        : currentState.女主剧情规划;
                    const finalMemoryV2 = 规范化记忆系统(postRes.nextState.记忆系统);
                    const finalWorldEventsV2 = Array.isArray(postRes.nextState.世界大事) ? postRes.nextState.世界大事 : [];
                    let finalTasksV2 = Array.isArray(postRes.nextState.任务列表) ? postRes.nextState.任务列表 : [];
                    let finalSectV2 = deps.深拷贝(currentState.玩家门派);
                    let finalAgreementsV2 = Array.isArray(currentState.约定列表) ? deps.深拷贝(currentState.约定列表) : [];
                    let finalBattleV2 = {
                        ...deps.深拷贝(currentState.战斗),
                        是否战斗中: false
                    };
                    let workingDisplayResponseV2: GameResponse = {
                        ...displayResponse,
                        tavern_commands: Array.isArray(displayResponse.tavern_commands)
                            ? [...displayResponse.tavern_commands]
                            : []
                    };

                    // 终态保留最后一次收到的原始回复，完成后仍可展开查看/复制。
                    const heroinePlanNote = postRes.heroinePlanUpdated
                        ? '，女主规划已同步更新'
                        : '';
                    const worldEventNote = postRes.directorWorldEventCount > 0
                        ? `，新签发 ${postRes.directorWorldEventCount} 条世界事件`
                        : '';
                    options?.onDirectorProgress?.({
                        phase: 'done',
                        text: postRes.replanned
                            ? `2.0 导演已完成动态重规划${postRes.replanReason ? `：${postRes.replanReason}` : ''}${heroinePlanNote}${worldEventNote}`
                            : `2.0 导演推演与伏笔台账更新完成${heroinePlanNote}${worldEventNote}。`,
                        rawText: directorRawText || undefined
                    });
                    options?.onWorldEvolutionProgress?.({
                        phase: 'done',
                        text: postRes.offscreenSpillovers.length > 0
                            ? `已结算 ${postRes.offscreenSpillovers.length} 条离屏局势外溢`
                            : '离屏局势稳定推进'
                    });

                    directorCompleted = true;
                    const 构建2_0回合命令基态 = (): Partial<响应命令处理状态> => ({
                        角色: finalRoleV2,
                        环境: finalEnvV2,
                        社交: finalSocialV2,
                        世界: finalWorldV2,
                        战斗: finalBattleV2,
                        玩家门派: finalSectV2,
                        任务列表: finalTasksV2,
                        约定列表: finalAgreementsV2,
                        剧情: finalStoryV2,
                        剧情规划: finalStoryPlanV2,
                        女主剧情规划: finalHeroinePlanV2,
                        同人剧情规划: currentState.同人剧情规划,
                        同人女主剧情规划: currentState.同人女主剧情规划
                    });
                    const 应用2_0回合增量命令 = (commands: any[]) => {
                        if (!Array.isArray(commands) || commands.length === 0) return;
                        const base = 构建2_0回合命令基态();
                        const nextCmdState = deps.processResponseCommands(
                            { ...workingDisplayResponseV2, tavern_commands: commands },
                            base,
                            { applyState: false }
                        );
                        const rawNextRole = 规范化角色物品容器映射(nextCmdState.角色, {
                            启用饱腹口渴系统: runtimeGameConfigV2.启用饱腹口渴系统,
                            题材模式: currentState.开局配置?.题材模式
                        });
                        finalRoleV2 = rawNextRole;
                        finalEnvV2 = deps.规范化环境信息(nextCmdState.环境);
                        finalSocialV2 = 规范化社交列表(nextCmdState.社交, { 合并同名: false });
                        const nextWorld = deps.规范化世界状态(nextCmdState.世界);
                        if (
                            (!Array.isArray(nextWorld.地图层级) || nextWorld.地图层级.length === 0)
                            && Array.isArray(finalWorldV2.地图层级)
                            && finalWorldV2.地图层级.length > 0
                        ) {
                            nextWorld.地图层级 = finalWorldV2.地图层级;
                        }
                        finalWorldV2 = nextWorld;
                        finalStoryV2 = nextCmdState.剧情 ?? finalStoryV2;
                        finalStoryPlanV2 = nextCmdState.剧情规划 ?? finalStoryPlanV2;
                        finalHeroinePlanV2 = nextCmdState.女主剧情规划 ?? finalHeroinePlanV2;
                        finalSectV2 = nextCmdState.玩家门派 ?? finalSectV2;
                        finalTasksV2 = Array.isArray(nextCmdState.任务列表) ? nextCmdState.任务列表 : finalTasksV2;
                        finalAgreementsV2 = Array.isArray(nextCmdState.约定列表) ? nextCmdState.约定列表 : finalAgreementsV2;
                        finalBattleV2 = {
                            ...(nextCmdState.战斗 || finalBattleV2),
                            是否战斗中: false
                        };
                    };

                    应用2_0回合增量命令(workingDisplayResponseV2.tavern_commands || []);
                    const v2VarFeatureOn = 变量生成功能已启用(currentState.apiConfig);
                    const v2VarConfig = 获取变量计算接口配置(currentState.apiConfig);
                    const v2VarEnabled = v2VarFeatureOn && 接口配置是否可用(v2VarConfig);
                    if (!v2VarEnabled) {
                        options?.onVariableGenerationProgress?.({
                            phase: 'skipped',
                            text: v2VarFeatureOn
                                ? '变量生成接口未配置，已跳过。'
                                : '变量生成功能已关闭，已跳过。'
                        });
                    } else {
                        const v2VarNonStream = runtimeGameConfigV2.启用非流式输出 === true
                            || currentState.apiConfig?.功能模型占位?.变量计算非流式输出 === true;
                        const v2VarStartIndex = (Array.isArray(workingDisplayResponseV2.tavern_commands)
                            ? workingDisplayResponseV2.tavern_commands.length
                            : 0) + 1;
                        const stepCache = new Map();
                        const varStage = await 执行可重试独立阶段({
                            stageId: 'variable',
                            stageLabel: '变量生成',
                            beforeAttempt: (attempt) => {
                                options?.onVariableGenerationProgress?.({
                                    phase: 'start',
                                    text: attempt > 1
                                        ? `正在重新执行 2.0 变量生成...（第 ${attempt} 次手动重试）`
                                        : '正在根据本轮正文核对并生成变量更新...'
                                });
                            },
                            onAutoRetry: (attempt, maxAttempts, reason) => {
                                options?.onVariableGenerationProgress?.({
                                    phase: 'start',
                                    text: `变量生成请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                                });
                            },
                            run: () => {
                                const base = 构建2_0回合命令基态();
                                return 执行变量模型校准工作流({
                                    playerInput: sendInput,
                                    parsedResponse: workingDisplayResponseV2,
                                    baseState: {
                                        角色: base.角色!,
                                        环境: base.环境!,
                                        世界: base.世界!,
                                        社交: base.社交!,
                                        战斗: base.战斗!,
                                        玩家门派: base.玩家门派!,
                                        任务列表: base.任务列表!,
                                        约定列表: base.约定列表!
                                    },
                                    promptPool: currentState.prompts,
                                    worldEvolutionEnabled: false,
                                    builtinPromptEntries: currentState.内置提示词列表,
                                    worldbooks: currentState.世界书列表,
                                    signal: controller.signal,
                                    openingConfig: currentState.开局配置,
                                    stepCache,
                                    onStepProgress: text => options?.onVariableGenerationProgress?.({ phase: 'start', text }),
                                    onStreamDelta: v2VarNonStream
                                        ? undefined
                                        : (_delta, accumulated) => {
                                            if (controller.signal.aborted) return;
                                            options?.onVariableGenerationProgress?.({
                                                phase: 'start',
                                                text: '正在流式生成变量命令...',
                                                rawText: accumulated
                                            });
                                        }
                                }, {
                                    apiConfig: currentState.apiConfig,
                                    gameConfig: runtimeGameConfigV2
                                });
                            },
                            onError: (errorText) => {
                                options?.onVariableGenerationProgress?.({
                                    phase: 'error',
                                    text: `${errorText || '变量生成失败'}\n等待选择：重试当前阶段，或跳过继续。`
                                });
                            },
                            onSkip: (errorText) => {
                                options?.onVariableGenerationProgress?.({
                                    phase: 'skipped',
                                    text: `变量生成失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                                });
                            },
                            getErrorText: (error: any) => (
                                deps.提取原始报错详情(error)
                                || error?.message
                                || '变量生成失败'
                            )
                        });
                        if (!是否当前V2会话仍有效()) {
                            收束自动存档完成(null);
                            return;
                        }
                        const varRes = varStage.result;
                        if (varStage.completed) {
                            const varCommands = Array.isArray(varRes?.commands) ? varRes.commands : [];
                            if (varRes && varCommands.length > 0) {
                                workingDisplayResponseV2 = 合并变量生成结果到响应(workingDisplayResponseV2, varRes);
                                应用2_0回合增量命令(varCommands);
                                options?.onVariableGenerationProgress?.({
                                    phase: 'done',
                                    text: `变量生成完成，应用 ${varCommands.length} 条变量命令。`,
                                    rawText: varRes.rawText,
                                    commandTexts: 构建带索引命令文本(varCommands, v2VarStartIndex)
                                });
                            } else {
                                options?.onVariableGenerationProgress?.({
                                    phase: 'done',
                                    text: '变量生成完成，本回合未产生额外变量更新。',
                                    rawText: varRes?.rawText || ''
                                });
                            }
                        }
                    }

                    const v2MapEnabled = currentState.apiConfig?.功能模型占位?.地图生成功能启用 !== false;
                    const v2MapConfig = 获取地图自动更新接口配置(currentState.apiConfig);
                    if (!v2MapEnabled) {
                        options?.onMapUpdateProgress?.({
                            phase: 'skipped',
                            text: '地图生成功能未开启，已跳过本轮地图更新。'
                        });
                    } else if (!接口配置是否可用(v2MapConfig)) {
                        options?.onMapUpdateProgress?.({
                            phase: 'skipped',
                            text: '地图更新接口未配置，已跳过。'
                        });
                    } else {
                        const v2MapStartIndex = (Array.isArray(workingDisplayResponseV2.tavern_commands)
                            ? workingDisplayResponseV2.tavern_commands.length
                            : 0) + 1;
                        const mapStage = await 执行可重试独立阶段({
                            stageId: 'map',
                            stageLabel: '地图更新',
                            beforeAttempt: (attempt) => {
                                options?.onMapUpdateProgress?.({
                                    phase: 'start',
                                    text: attempt > 1
                                        ? `正在重新执行 2.0 地图更新...（第 ${attempt} 次手动重试）`
                                        : '正在检查并更新世界地图...'
                                });
                            },
                            onAutoRetry: (attempt, maxAttempts, reason) => {
                                options?.onMapUpdateProgress?.({
                                    phase: 'start',
                                    text: `地图更新请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ''}`
                                });
                            },
                            run: async () => {
                                const base = 构建2_0回合命令基态();
                                const result = await 生成地图更新({
                                    mode: 'auto_incremental',
                                    apiSettings: currentState.apiConfig,
                                    环境: base.环境,
                                    世界: base.世界,
                                    社交: base.社交,
                                    角色: base.角色,
                                    gameConfig: runtimeGameConfigV2,
                                    worldbooks: currentState.世界书列表,
                                    currentResponse: workingDisplayResponseV2,
                                    stateBase: {
                                        环境: base.环境,
                                        世界: base.世界,
                                        社交: base.社交,
                                        角色: base.角色
                                    },
                                    signal: controller.signal
                                });
                                if (result.phase === 'error') {
                                    const wrappedError = new Error(result.statusText || '地图更新失败');
                                    (wrappedError as Error & { stageResult?: 地图更新执行结果 }).stageResult = result;
                                    throw wrappedError;
                                }
                                return result;
                            },
                            getErrorText: (error: any) => (
                                error?.stageResult?.statusText
                                || deps.提取原始报错详情(error)
                                || error?.message
                                || '地图更新失败'
                            ),
                            onError: (errorText) => {
                                options?.onMapUpdateProgress?.({
                                    phase: 'error',
                                    text: `${errorText || '地图更新失败'}\n等待选择：重试当前阶段，或跳过继续。`
                                });
                            },
                            onSkip: (errorText) => {
                                options?.onMapUpdateProgress?.({
                                    phase: 'skipped',
                                    text: `地图更新失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ''}`
                                });
                            }
                        });
                        if (!是否当前V2会话仍有效()) {
                            收束自动存档完成(null);
                            return;
                        }
                        const mapRes = mapStage.result;
                        if (mapStage.completed && mapRes) {
                            const mapCommands = Array.isArray(mapRes.commands) ? mapRes.commands : [];
                            if (mapCommands.length > 0) {
                                workingDisplayResponseV2 = {
                                    ...workingDisplayResponseV2,
                                    tavern_commands: [
                                        ...(Array.isArray(workingDisplayResponseV2.tavern_commands)
                                            ? workingDisplayResponseV2.tavern_commands
                                            : []),
                                        ...mapCommands
                                    ]
                                };
                                应用2_0回合增量命令(mapCommands);
                            }
                            options?.onMapUpdateProgress?.({
                                phase: mapRes.phase,
                                text: mapRes.statusText || (mapCommands.length > 0 ? '地图更新完成。' : '世界地图暂无新增地点。'),
                                rawText: mapRes.rawText,
                                commandTexts: 构建带索引命令文本(mapCommands, v2MapStartIndex)
                            });
                        }
                    }

                    if (!是否当前V2会话仍有效()) { 收束自动存档完成(null); return; }
                    finalRoleV2 = 合并导演角色变更({
                        latestRole: deps.获取最新角色Snapshot?.(), preTurnRole: v2State.角色,
                        postTurnRole: finalRoleV2, openingConfig: currentState.开局配置
                    });
                    finalWorldV2 = 补录环境所在房间(finalWorldV2, finalEnvV2);
                    const repairedV2Turn = 自动补齐无房场所状态({
                        world: finalWorldV2,
                        env: finalEnvV2,
                        social: finalSocialV2,
                        bodyText: (Array.isArray(workingDisplayResponseV2.logs) ? workingDisplayResponseV2.logs : [])
                            .map((l: any) => (l?.text || '').trim())
                            .filter(Boolean)
                            .join('\n')
                    });
                    finalWorldV2 = repairedV2Turn.world;
                    finalEnvV2 = repairedV2Turn.env;
                    finalEnvV2 = 细化环境所在房间(finalWorldV2, finalEnvV2, finalSocialV2);
                    finalSocialV2 = 同步在场NPC当前位置(finalSocialV2, finalEnvV2, finalWorldV2);
                    finalWorldV2 = 同步地图节点人物列表(
                        finalWorldV2,
                        finalEnvV2,
                        finalSocialV2,
                        finalRoleV2?.姓名 || ''
                    );
                    const finalGameTimeV2 = 环境时间转标准串(finalEnvV2) || currentGameTime;

                    deps.设置角色?.(finalRoleV2);
                    deps.设置环境?.(finalEnvV2);
                    deps.设置社交?.(finalSocialV2);
                    deps.设置世界?.(finalWorldV2);
                    deps.设置剧情(finalStoryV2);
                    deps.设置剧情规划?.(finalStoryPlanV2);
                    if (finalHeroinePlanV2) deps.设置女主剧情规划?.(finalHeroinePlanV2);
                    deps.设置任务列表?.(finalTasksV2);
                    deps.设置约定列表?.(finalAgreementsV2);
                    deps.设置战斗?.(finalBattleV2);
                    deps.设置玩家门派?.(finalSectV2);
                    deps.设置导演圣经?.(postRes.nextState.directorBible);
                    deps.setWorldEvents?.(finalWorldEventsV2);
                    deps.应用并同步记忆系统(finalMemoryV2);
                    状态已提交 = true;

                    const finalAiMsgV2: 聊天记录结构 = {
                        ...newAiMsgV2,
                        structuredResponse: workingDisplayResponseV2,
                        gameTime: finalGameTimeV2
                    };
                    const latestHistory = deps.获取续跑状态快照?.()?.历史;
                    const baseHistoryForCommit = latestHistory?.some(m => m.role === 'assistant' && m.timestamp === aiTimestamp)
                        ? latestHistory : 续跑历史V2 || committedHistoryV2;
                    const finalHistoryV2 = baseHistoryForCommit.map((m) => (
                        m.role === 'assistant' && m.timestamp === aiTimestamp ? finalAiMsgV2 : m
                    ));
                    deps.设置历史记录(finalHistoryV2);

                    const newNpcsV2 = deps.提取新增NPC列表(currentState.社交, finalSocialV2);
                    if (newNpcsV2.length > 0) deps.触发新增NPC自动生图(newNpcsV2);
                    deps.触发对白NPC头像补全(finalSocialV2);
                    deps.检查主角每回合生图(finalRoleV2);
                    const bodyTextV2 = (Array.isArray(workingDisplayResponseV2.logs) ? workingDisplayResponseV2.logs : [])
                        .map((l: any) => (l?.text || '').trim())
                        .filter(Boolean)
                        .join('\n');
                    if (bodyTextV2) {
                        deps.触发场景自动生图({
                            response: workingDisplayResponseV2,
                            bodyText: bodyTextV2,
                            env: finalEnvV2,
                            turnNumber: nextRound,
                            playerInput: sendInput,
                            source: 'auto',
                            autoApply: true
                        });
                    }
                    if (runtimeGameConfigV2.启用回合结束自动存档 !== false) {
                        已进入自动存档 = true;
                        const savedV2 = await deps.performAutoSave({
                            history: finalHistoryV2,
                            role: finalRoleV2,
                            env: finalEnvV2,
                            social: finalSocialV2,
                            world: finalWorldV2,
                            battle: finalBattleV2,
                            sect: finalSectV2,
                            tasks: finalTasksV2,
                            agreements: finalAgreementsV2,
                            story: finalStoryV2,
                            storyPlan: finalStoryPlanV2,
                            heroinePlan: finalHeroinePlanV2,
                            fandomStoryPlan: currentState.同人剧情规划,
                            fandomHeroinePlan: currentState.同人女主剧情规划,
                            directorBible: postRes.nextState.directorBible,
                            lastTurnDirectorBible: preTurnDirectorBible,
                            worldEvents: finalWorldEventsV2,
                            memory: finalMemoryV2,
                            场外对话: 续跑场外对话V2 ?? [],
                            场外交易暂存: 续跑交易暂存V2 ?? [],
                            场外战果暂存: 续跑战果暂存V2 ?? []
                        });
                        const validId = typeof savedV2?.id === 'number' && Number.isFinite(savedV2.id) ? savedV2.id : null;
                        if (validId !== null) {
                            本回合重Roll快照.关联自动存档ID = validId;
                        }
                        收束自动存档完成(validId);
                    } else {
                        收束自动存档完成(null);
                    }
                } catch (postErr: any) {
                    收束自动存档完成(null);
                    if (postErr?.name === 'AbortError' || !是否当前V2会话仍有效()) {
                        options?.onDirectorProgress?.({
                            phase: 'cancelled',
                            text: '2.0 后台导演推演已取消，当前正文已保留。',
                            rawText: directorRawText || undefined
                        });
                        options?.onWorldEvolutionProgress?.({ phase: 'cancelled', text: '2.0 离屏演化已取消。' });
                        return;
                    }
                    // 这个 catch 包住导演之后的全部后续阶段。按实际执行到的位置归因：
                    //   导演未完成      → 导演推演本身失败（正文已保留，推演结果没有落地）
                    //   导演完成未提交  → 命令处理 / 变量生成 / 地图更新 失败（推演结果还没有写进状态）
                    //   已提交、进存档  → 状态已落地，只是自动存档失败
                    // 只有第三段才能说「结果已保留」；只有真正进入 performAutoSave 之后才算存档失败。
                    const 失败阶段 = !directorCompleted ? 'director_post_turn'
                        : !状态已提交 ? 'director_post_apply'
                            : 已进入自动存档 ? 'director_post_save' : 'director_post_commit';
                    const 失败标题 = !directorCompleted ? '2.0 导演推演失败'
                        : !状态已提交 ? '2.0 导演推演成功，后续命令处理失败'
                            : 已进入自动存档 ? '2.0 导演推演成功，后续自动存档失败'
                                : '2.0 导演推演成功，状态提交后处理失败';
                    console.warn(!directorCompleted
                        ? '2.0 导演后处理失败，已保留正文并跳过本轮后台记账'
                        : !状态已提交
                            ? '2.0 导演推演成功，但后续命令处理/变量/地图更新失败，正文已保留，推演结果未写入状态'
                            : 已进入自动存档
                                ? '2.0 导演推演成功，状态已保留，但后续自动存档失败'
                                : '2.0 导演推演成功，状态已保留，但提交后处理失败', postErr);
                    // 导演失败必须留堆栈：只有 console.warn 的话线上诊断包查不到出错文件与行号。
                    // 原文长度优先读错误自带的 rawText：非流式返回非法 JSON 时流式回调从未执行，
                    // directorRawText 仍是空串，只有 postErr.rawText 里才有真正的原文。
                    const 失败原文 = typeof (postErr as { rawText?: unknown })?.rawText === 'string'
                        ? (postErr as { rawText: string }).rawText
                        : directorRawText;
                    recordDiagnosticLog('error', [失败标题, {
                        stage: 失败阶段,
                        message: postErr instanceof Error ? postErr.message : String(postErr),
                        stack: typeof (postErr as { stack?: unknown })?.stack === 'string' ? (postErr as { stack: string }).stack : undefined,
                        turnIndex: v2State.turnIndex,
                        heroinePlanKeys: v2State.女主剧情规划 && typeof v2State.女主剧情规划 === 'object'
                            ? Object.keys(v2State.女主剧情规划)
                            : [],
                        rawTextLength: (失败原文 || '').length
                    }]);
                    if (!directorCompleted) {
                        const latest = deps.获取续跑状态快照?.()?.命令基线;
                        const social = latest?.社交 || v2State.社交;
                        const publicSocial = 补录公开局外人物({ social, logs: displayResponse.logs, playerName: v2State.角色.姓名,
                            directorBible: preTurnDirectorBible, tasks: latest?.任务列表 || v2State.任务列表 });
                        if (publicSocial !== social) deps.设置社交?.(规范化社交列表(publicSocial, { 合并同名: false }));
                        options?.onDirectorProgress?.({
                            phase: 'error',
                            text: postErr?.message || '2.0 导演推演失败',
                            rawText: directorRawText || undefined
                        });
                        options?.onWorldEvolutionProgress?.({ phase: 'error', text: '导演推演失败，本回合离屏演化未完成。' });
                    }
                } finally {
                    if (deps.abortControllerRef.current === controller) {
                        deps.set后台队列处理中(false);
                        deps.abortControllerRef.current = null;
                    }
                }
            };

            if (runtimeGameConfigV2.启用正文后暂停后续步骤 === true && deps.注册待继续后续步骤) {
                const v2PauseStages = [
                    '2.0 导演推演与伏笔核销',
                    '2.0 离屏人物与势力演化',
                    ...(变量生成功能已启用(currentState.apiConfig) && 接口配置是否可用(获取变量计算接口配置(currentState.apiConfig))
                        ? ['变量生成']
                        : []),
                    ...(currentState.apiConfig?.功能模型占位?.地图生成功能启用 !== false
                        && 接口配置是否可用(获取地图自动更新接口配置(currentState.apiConfig))
                        ? ['地图更新']
                        : [])
                ];
                已注册暂停续跑 = true;
                deps.注册待继续后续步骤({
                    阶段摘要: v2PauseStages,
                    放弃: () => 收束自动存档完成(null),
                    回合标识: aiTimestamp,
                    执行: async () => {
                        const 续跑快照 = deps.获取续跑状态快照?.() || null;
                        续跑历史V2 = Array.isArray(续跑快照?.历史) && 续跑快照.历史.length > 0 ? 续跑快照.历史 : null;
                        续跑场外对话V2 = Array.isArray(续跑快照?.场外对话) ? 续跑快照.场外对话 : null;
                        续跑交易暂存V2 = Array.isArray(续跑快照?.场外交易暂存) ? 续跑快照.场外交易暂存 : null;
                        续跑战果暂存V2 = Array.isArray(续跑快照?.场外战果暂存) ? 续跑快照.场外战果暂存 : null;
                        controller = new AbortController();
                        deps.abortControllerRef.current = controller;
                        deps.set后台队列处理中(true);
                        await runV2PostTurn();
                    }
                });
                return { attachedRecallPreview, pausedAfterStory: true };
            }

            deps.set后台队列处理中(true);
            后台队列已启动 = true;
            void runV2PostTurn();
            return { attachedRecallPreview };
        }
        const recallContextActiveForMain = recallFeatureEnabled && Boolean(recallTag);
        // 场外对话（侧聊/交易/交锋暂存）原文：主回合成功吸收后由清空回调清空。
        const 场外对话提示块 = [
            构建场外对话记录块(currentState.场外对话),
            构建场外交易注入块(currentState.场外交易暂存),
            构建场外战果注入块(currentState.场外战果暂存)
        ].filter(Boolean).join('\n\n');
        const builtContext = await deps.构建系统提示词(
            currentState.prompts,
            updatedMemSys,
            currentState.社交,
            {
                角色: currentState.角色,
                环境: deps.规范化环境信息(currentState.环境),
                世界: currentState.世界,
                战斗: currentState.战斗,
                玩家门派: currentState.玩家门派,
                任务列表: currentState.任务列表,
                约定列表: currentState.约定列表,
                剧情: deps.规范化剧情状态(currentState.剧情, currentState.环境),
                ...(classic ? { 剧情规划: currentState.剧情规划, 导演圣经: currentState.导演圣经 } : {}),
                女主剧情规划: deps.规范化女主剧情规划状态(currentState.女主剧情规划),
                开局配置: currentState.开局配置,
                游戏初始时间: currentState.游戏初始时间 || '',
                叙事平静值: currentState.叙事平静值,
                叙事平静值配置: currentState.叙事平静值配置
            },
            {
                ...(recallContextActiveForMain
                    ? { 禁用中期长期记忆: true, 禁用短期记忆: true }
                    : {}),
                世界书作用域: 构建主剧情世界书作用域(酒馆预设模式可用(规范化游戏设置(currentState.gameConfig))),
                世界书附加文本: [formatHistoryToScript(updatedContextHistory), recallTag || ''],
                ...(classic ? { 启用2_0剧情引擎: false } : {})
            }
        );

        if (isStreaming) {
            streamMarker = Date.now();
            deps.设置历史记录([
                ...updatedDisplayHistory,
                {
                    role: 'assistant',
                    content: '',
                    timestamp: streamMarker,
                    gameTime: currentGameTime
                }
            ]);
        }

        const {
            runtimeGameConfig,
            tavernPresetModeEnabled,
            runtimeCotPseudoEnabled,
            deepSeekPrefixMode,
            glmPrefixMode,
            glmHTMLCommentThinking,
            lengthRequirementPrompt,
            disclaimerRequirementPrompt,
            outputProtocolPrompt,
            styleAssistantPrompt,
            realWorldModePrompt,
            cotPseudoPrompt,
            orderedMessages,
            extraPromptForService
        } = 构建主剧情请求参数({
            gameConfig: currentState.gameConfig,
            apiConfig: currentState.apiConfig,
            builtContext,
            updatedContextHistory,
            updatedMemSys,
            sendInput,
            recallTag,
            场外对话提示: 场外对话提示块 || undefined,
            novelDecompositionPrompt: await 获取激活小说拆分注入文本(
                currentState.apiConfig,
                'main_story',
                currentState.开局配置,
                deps.规范化剧情状态(currentState.剧情, currentState.环境),
                currentState.角色?.姓名 || ''
            ),
            playerRole: currentState.角色,
            builtinPromptEntries: currentState.内置提示词列表,
            worldbooks: currentState.世界书列表
        });
        // 附加协议放在消息链末尾；尾部是 assistant 前缀时插到前缀之前，避免破坏续写结构。
        const 省次数请求消息 = 省次数附加协议
            ? (() => {
                const 列表 = [...orderedMessages];
                const 尾部 = 列表[列表.length - 1];
                const 协议消息 = { role: 'user' as const, content: 省次数附加协议 };
                if (尾部?.role === 'assistant' && (尾部 as any).prefix === true) {
                    return [...列表.slice(0, -1), 协议消息, 尾部];
                }
                return [...列表, 协议消息];
            })()
            : orderedMessages;
        const inputTokens = deps.估算消息Token(orderedMessages, activeApi?.model);
        const knownDialogueSpeakers = 收集主剧情已知对白说话人(currentState.角色, currentState.社交);
        recordDiagnosticLog('info', ['主剧情请求开始', {
            stage: 'main_story',
            model: activeApi?.model || '',
            supplier: activeApi?.供应商 || '',
            baseUrlHost: 读取接口主机(activeApi?.baseUrl),
            streaming: isStreaming,
            maxTokens: activeApi?.maxTokens,
            inputTokens,
            messageCount: orderedMessages.length,
            // 酒馆预设模式 + 消息链尾部角色：定位「200 空内容」类问题时，
            // 尾部为 system（instruct 序列错标）与酒馆提示词触发上游审核是两大嫌疑，
            // 这两个字段能让诊断日志直接区分。
            tavernPresetMode: tavernPresetModeEnabled === true,
            lastMessageRole: orderedMessages[orderedMessages.length - 1]?.role || '',
            validateTagCompleteness: runtimeGameConfig.启用标签检测完整性 === true,
            enableTagRepair: runtimeGameConfig.启用标签修复 !== false,
            requireActionOptionsTag: runtimeGameConfig.启用行动选项 !== false,
            knownDialogueSpeakerCount: knownDialogueSpeakers.length,
            autoRetryEnabled: deps.游戏设置启用自动重试(runtimeGameConfig)
        }]);

        const npcNameContext = await buildNpcTemplateNameContext(currentState, currentState.开局配置, sendInput);
        const agentNaturalProse = classic ? buildNaturalProsePrompt(naturalProseSnapshot, true) : '';
        let 本回合禁用Agent引擎 = false;
        const 启用Agent主剧情闭环 = runtimeGameConfig.启用Agent引擎模式 === true;
        if (启用Agent主剧情闭环) {
            recordDiagnosticLog('info', ['主剧情Agent闭环启动', {
                model: activeApi?.model || '',
                supplier: activeApi?.供应商 || '',
                tavernPresetMode: tavernPresetModeEnabled === true,
                prefixCacheEnabled: runtimeGameConfig.启用前缀缓存优化 === true,
                inputTokens
            }]);
        }
        const aiResult = await deps.执行带自动重试的生成请求<textAIService.StoryResponseResult>({
            enabled: deps.游戏设置启用自动重试(runtimeGameConfig),
            onRetry: (attempt, maxAttempts, reason) => {
                const 重试原因 = 流式意外终止需降级非流式 && isStreaming
                    ? 流式意外终止降级提示
                    : reason;
                recordDiagnosticLog('warn', ['主剧情重试', {
                    attempt,
                    maxAttempts,
                    reason: 重试原因,
                    streaming: isStreaming,
                    降级非流式: 流式意外终止需降级非流式
                }]);
                if (isStreaming) {
                    deps.设置历史记录(prev => deps.更新流式草稿为自动重试提示(prev, attempt, maxAttempts, 重试原因));
                }
            },
            action: async (attempt, lastError) => {
                const lastErrorIsBodyLengthShortage = 是否正文字数不足错误(lastError);
                const lastErrorIsBodyQualityIssue = 是否正文质量审查错误(lastError);
                // 上一次尝试若是流式被上游意外终止（含 storyTasks 标记的“流式意外终止”），本次起降级为非流式
                const streamRetryStrategy = 判定主剧情重试流式策略({
                    isStreaming,
                    fallbackToNonStreaming: 流式意外终止需降级非流式,
                    lastError
                });
                流式意外终止需降级非流式 = streamRetryStrategy.fallbackToNonStreaming;
                const 本次使用流式 = streamRetryStrategy.useStreaming;
                const protocolRetryPrompt = (
                    attempt > 1
                    && !lastErrorIsBodyLengthShortage
                    && runtimeGameConfig.启用标签协议失败自动回炉 !== false
                    && (lastError instanceof textAIService.StoryResponseParseError || lastError?.name === 'StoryResponseParseError')
                )
                    ? 构建标签协议失败自动回炉提示(
                        String(lastError?.parseDetail || lastError?.message || '返回内容不符合标签协议').trim(),
                        runtimeGameConfig.启用行动选项 !== false
                    )
                    : '';
                const retryFormatPrompt = attempt > 1
                    ? (lastErrorIsBodyLengthShortage ? [
                        '【自动重试正文补足】',
                        `上一版被拒绝原因：${lastError?.parseDetail || lastError?.message || '正文低于字数要求'}`,
                        '请完整重新生成本回合，不要只输出补丁。',
                        `硬性要求：<正文> 内可见正文必须达到至少 ${runtimeGameConfig.字数要求} 字。`,
                        '优先补充动作过程、感官反馈、环境承接、NPC反应、结果余波和必要对白；不要压缩成总结、提纲或清单。',
                        '仍需保持 <正文>、<短期记忆>、<命令> 等标签协议完整闭合。'
                    ].join('\n') : (lastErrorIsBodyQualityIssue
                        ? 构建正文质量失败自动重写提示(
                            lastError?.parseDetail || lastError?.message || '正文质量审查未通过'
                        )
                        : [
                        '【自动重试格式修正】',
                        `上一版被拒绝原因：${lastError?.parseDetail || lastError?.message || '正文协议不合格'}`,
                        '请完整重新生成本回合，不要只输出补丁。',
                        '硬性要求：<正文> 内所有角色对白必须单独成行，并以【角色名】开头；没有【角色名】的行只能写旁白、动作、环境或判定。',
                        '硬性要求：【旁白】、【角色名】、【判定】标签后必须直接跟本行正文内容，禁止空标签后下一行接裸文或裸引号。',
                        '硬性要求：【角色名】行只写该角色说出口的台词；台词后的动作、环境、心理或叙事结果必须另起【旁白】行，禁止对白与旁白混在同一行。',
                        '硬性要求：【角色名】只能是真实人物/NPC/临时龙套名；双手、指尖、眼睛、嘴唇、长剑、茶盏、衣袖、声音、气息、灵气、剑光等身体部位、物件或抽象对象必须写入【旁白】。',
                        '如果一句话是某个角色说出口的内容，不允许写成无标签普通段落。'
                    ].join('\n')))
                    : '';
                const requestStory = (
                    signal: AbortSignal,
                    markStreamActivity?: (kind?: 流活动种类) => void,
                    resetWaitBudget?: () => void
                ) => textAIService.generateStoryResponse(
                        '',
                        '',
                        '',
                        activeApi,
                        signal,
                        本次使用流式
                            ? {
                                stream: true,
                                onContinuationStart: () => resetWaitBudget?.(),
                                onStreamActivity: (kind) => {
                                    // 正文/思考活动已由 onDelta 计入，这里只补心跳与字节信号。
                                    if (kind === 'heartbeat' || kind === 'byte') markStreamActivity?.(kind);
                                },
                                onDelta: (_delta, accumulated) => {
                                    markStreamActivity?.(_delta ? 'text' : 'thinking');
                                    // 完整累计文本要留给流式超时恢复用（恢复解析需要 <短期记忆>/<命令> 等块）；
                                    // 只把过滤后的正文推给界面，避免省次数分节在流式过程中闪现。
                                    latestStreamDraftText = accumulated;
                                    const 可见草稿 = 省次数附加协议 ? 过滤省次数流式草稿(accumulated) : accumulated;
                                    deps.设置历史记录(prev => prev.map(item => {
                                        if (
                                            item.timestamp === streamMarker
                                            && item.role === 'assistant'
                                            && !item.structuredResponse
                                        ) {
                                            return { ...item, content: 可见草稿 };
                                        }
                                        return item;
                                    }));
                                }
                            }
                            : undefined,
                        extraPromptForService,
                        {
                            orderedMessages: 省次数请求消息,
                            stripSingleCallSections: Boolean(省次数附加协议),
                            naturalProse: naturalProseSnapshot,
                            classicNarrative: classic,
                            enableCotInjection: runtimeCotPseudoEnabled,
                            leadingSystemPrompt: builtContext.contextPieces.AI角色声明,
                            styleAssistantPrompt: tavernPresetModeEnabled
                                ? ''  // 酒馆模式：外部预设主导风格，不注入项目风格助手
                                : [styleAssistantPrompt, realWorldModePrompt].filter(Boolean).join('\n\n'),
                            outputProtocolPrompt: tavernPresetModeEnabled
                                ? ''  // 酒馆模式：不注入项目输出协议
                                : outputProtocolPrompt,
                            cotPseudoHistoryPrompt: cotPseudoPrompt,
                            lengthRequirementPrompt: [tavernPresetModeEnabled ? '' : lengthRequirementPrompt, retryFormatPrompt, protocolRetryPrompt, (() => {
                                const pov = runtimeGameConfig.叙事人称;
                                if (pov === '第一人称') return '【人称硬约束】本回合正文必须使用第一人称"我"指代主角，严禁使用"你/他/她"指代主角。';
                                if (pov === '第三人称') return '【人称硬约束】本回合正文必须使用第三人称指代主角（用主角姓名或"他/她"），严禁使用"我/你"指代主角。';
                                return '【人称硬约束】本回合正文必须使用第二人称"你"指代主角，严禁使用"我/他/她"或主角姓名指代主角。旁白中出现主角姓名作为叙述主语时，必须改为"你"。';
                            })()].filter(Boolean).join('\n\n'),
                            disclaimerRequirementPrompt: tavernPresetModeEnabled ? '' : disclaimerRequirementPrompt,
                            validateTagCompleteness: runtimeGameConfig.启用标签检测完整性 === true,
                            enableTagRepair: runtimeGameConfig.启用标签修复 !== false,
                            validateDialogueFormat: runtimeGameConfig.启用严格正文对白格式 !== false,
                            knownSpeakers: knownDialogueSpeakers,
                            requireActionOptionsTag: runtimeGameConfig.启用行动选项 !== false,
                            errorDetailLimit: Number.POSITIVE_INFINITY,
                            prefixMode: deepSeekPrefixMode || glmPrefixMode,
                            disableThinking: (runtimeGameConfig.DeepSeek策略?.续聊Thinking !== true) && (runtimeGameConfig.GLM策略?.续聊Thinking !== true),
                            stripReasoning: (runtimeGameConfig.DeepSeek策略?.续聊Thinking !== true) && (runtimeGameConfig.GLM策略?.续聊Thinking !== true),
                            includeReasoning: (runtimeGameConfig.DeepSeek策略?.续聊Thinking === true) || (runtimeGameConfig.GLM策略?.续聊Thinking === true),
                            glmHTMLCommentThinking: glmHTMLCommentThinking
                        }
                    );

                let storyResult: textAIService.StoryResponseResult | undefined;
                if (启用Agent主剧情闭环 && !本回合禁用Agent引擎) {
                    try {
                        const agentInitialState = {
                            角色: deps.深拷贝(currentState.角色),
                            环境: deps.规范化环境信息(deps.深拷贝(currentState.环境)),
                            社交: deps.深拷贝(currentState.社交),
                            世界: deps.深拷贝(currentState.世界),
                            战斗: deps.深拷贝(currentState.战斗),
                            玩家门派: deps.深拷贝(currentState.玩家门派),
                            任务列表: deps.深拷贝(currentState.任务列表),
                            约定列表: deps.深拷贝(currentState.约定列表),
                            剧情: deps.深拷贝(currentState.剧情),
                            剧情规划: deps.深拷贝(currentState.剧情规划),
                            女主剧情规划: deps.深拷贝(currentState.女主剧情规划),
                            同人剧情规划: deps.深拷贝(currentState.同人剧情规划),
                            同人女主剧情规划: deps.深拷贝(currentState.同人女主剧情规划)
                        };
                        const agentRun = await 执行AgentLoop主剧情回合({
                            apiConfig: activeApi,
                            orderedMessages: agentNaturalProse
                                ? [{ role: 'system', content: agentNaturalProse }, ...orderedMessages]
                                : orderedMessages,
                            initialState: agentInitialState,
                            depsOrSimulator: (fakeResponse, currentDraft, onDiag) => deps.processResponseCommands(
                                fakeResponse,
                                currentDraft,
                                {
                                    applyState: false,
                                    executionMode: 'review-apply',
                                    onCommandDiagnostic: onDiag
                                }
                            ),
                            maxIterations: 6,
                            stream: 本次使用流式,
                            signal: controller.signal,
                            knownSpeakers: knownDialogueSpeakers,
                            validateTagCompleteness: runtimeGameConfig.启用标签检测完整性 === true,
                            enableTagRepair: runtimeGameConfig.启用标签修复 !== false,
                            requireActionOptionsTag: runtimeGameConfig.启用行动选项 !== false,
                            validateDialogueFormat: runtimeGameConfig.启用严格正文对白格式 !== false,
                            retryGuidancePrompt: [retryFormatPrompt, protocolRetryPrompt].filter(Boolean).join('\n\n'),
                            estimatedPromptTokens: inputTokens,
                            onTokenUsageUpdate: options?.onTokenUsageUpdate,
                            onStepProgress: (stepInfo) => {
                                const usageDesc = stepInfo.usage
                                    ? ` | 输入 ${(stepInfo.usage.promptTokens / 1000).toFixed(1)}k · 缓存 ${stepInfo.usage.cacheHitRate}%`
                                    : '';
                                recordDiagnosticLog('info', [
                                    `主剧情Agent步骤 [第${stepInfo.step}/${stepInfo.maxSteps}步]${stepInfo.toolSummaries.length ? ` ${stepInfo.toolSummaries.join('、')}` : ''}${usageDesc}`,
                                    stepInfo
                                ]);
                                if (isStreaming && !latestStreamDraftText.includes('<正文>')) {
                                    deps.设置历史记录(prev => prev.map(item => (
                                        item.timestamp === streamMarker && item.role === 'assistant' && !item.structuredResponse
                                            ? { ...item, content: stepInfo.statusText }
                                            : item
                                    )));
                                }
                            },
                            onStreamDraftDelta: (accumulated) => {
                                latestStreamDraftText = accumulated;
                                if (!isStreaming) return;
                                deps.设置历史记录(prev => prev.map(item => (
                                    item.timestamp === streamMarker && item.role === 'assistant' && !item.structuredResponse
                                        ? { ...item, content: accumulated }
                                        : item
                                )));
                            }
                        });
                        storyResult = agentRun.storyResult;
                        recordDiagnosticLog('info', [
                            `主剧情Agent闭环完成 [${agentRun.iterations}步 · ${agentRun.usedCommitTool ? 'commit工具提交' : '正文标签收口'} · 命令${agentRun.sandbox.accumulatedCommands.length}条 · 缓存${agentRun.lastUsage?.cacheHitRate ?? 0}%]`,
                            {
                                iterations: agentRun.iterations,
                                usedCommitTool: agentRun.usedCommitTool,
                                loadedSkills: agentRun.sandbox.loadedSkills,
                                commandCount: agentRun.sandbox.accumulatedCommands.length,
                                toolTrace: agentRun.sandbox.toolTrace,
                                cacheHitRate: agentRun.lastUsage?.cacheHitRate,
                                usage: agentRun.lastUsage
                            }
                        ]);
                    } catch (agentError: any) {
                        if (agentError?.agentToolsUnsupported === true || agentError instanceof AgentToolsUnsupportedError) {
                            本回合禁用Agent引擎 = true;
                            recordDiagnosticLog('warn', ['Agent引擎降级为常规主剧情生成', {
                                reason: String(agentError?.message || '模型接口不支持 tool_calls'),
                                model: activeApi?.model || ''
                            }]);
                        } else {
                            throw agentError;
                        }
                    }
                }

                if (!storyResult) {
                    try {
                        storyResult = !本次使用流式
                            ? await requestStory(controller.signal)
                            : await 执行主剧情流式请求带空闲超时(
                                controller.signal,
                                (signal, markStreamActivity, resetWaitBudget) => requestStory(signal, markStreamActivity, resetWaitBudget),
                                () => 尝试解析完整主剧情流式草稿(
                                    省次数附加协议 ? 提取省次数分节(latestStreamDraftText).storyText : latestStreamDraftText,
                                    {
                                    validateTagCompleteness: runtimeGameConfig.启用标签检测完整性 === true,
                                    enableTagRepair: runtimeGameConfig.启用标签修复 !== false,
                                    requireActionOptionsTag: runtimeGameConfig.启用行动选项 !== false,
                                    validateDialogueFormat: runtimeGameConfig.启用严格正文对白格式 !== false,
                                    knownSpeakers: knownDialogueSpeakers
                                }),
                                获取游玩请求超时毫秒(runtimeGameConfig.游玩请求超时设置),
                                (silenceText) => {
                                    deps.设置历史记录(prev => prev.map(item => (
                                        item.timestamp === streamMarker
                                        && item.role === 'assistant'
                                        && !item.structuredResponse
                                            ? { ...item, streamStatusText: silenceText || undefined }
                                            : item
                                    )));
                                }
                            );
                    } catch (streamError: any) {
                        // 流式被上游意外终止时立即标记，让 onRetry 与下一次尝试切换到非流式
                        if (本次使用流式 && !流式意外终止需降级非流式 && 是否流式意外终止错误(streamError)) {
                            流式意外终止需降级非流式 = true;
                            recordDiagnosticLog('warn', ['主剧情流式意外终止-降级非流式', {
                                attempt,
                                message: String(streamError?.message || ''),
                                errorName: String(streamError?.name || ''),
                                已被服务层标记: streamError?.流式意外终止 === true
                            }]);
                        }
                        throw streamError;
                    }
                }
                const rawStoryText = deps.获取原始AI消息(storyResult.rawText);
                options?.onTokenUsageUpdate?.({
                    promptTokens: storyResult.tokenUsage?.promptTokens || inputTokens,
                    cachedTokens: storyResult.tokenUsage?.cachedTokens || 0,
                    cacheHitRate: storyResult.tokenUsage?.cacheHitRate || 0,
                    estimatedPromptTokens: inputTokens,
                    contextLimitTokens: 256000
                });
                const reviewedResponse = runtimeGameConfig.启用正文词汇审查 === false
                    ? storyResult.response
                    : await 执行响应名器档案名称句子级审查({
                        response: storyResult.response,
                        currentSocial: currentState.社交,
                        apiConfig: activeApi,
                        signal: controller.signal,
                        stageLabel: "主剧情"
                    });
                const reviewedStoryResult = reviewedResponse === storyResult.response
                    ? storyResult
                    : { ...storyResult, response: reviewedResponse };
                校验响应正文词汇审查(
                    reviewedStoryResult.response,
                    currentState.社交,
                    rawStoryText,
                    "主剧情",
                    runtimeGameConfig.启用正文词汇审查 !== false,
                    npcNameContext
                );
                校验响应人称一致性(
                    reviewedStoryResult.response,
                    rawStoryText,
                    runtimeGameConfig.叙事人称 || '第二人称'
                );
                校验响应未改写既有NPC姓名(
                    reviewedStoryResult.response,
                    currentState.社交,
                    rawStoryText,
                    "主剧情"
                );
                校验响应未删除既有NPC(
                    reviewedStoryResult.response,
                    currentState.社交,
                    rawStoryText,
                    "主剧情"
                );
                校验响应未无依据降低NPC境界(
                    reviewedStoryResult.response,
                    currentState.社交,
                    rawStoryText,
                    "主剧情",
                    获取境界配置(currentState.开局配置?.题材模式, currentState.开局配置?.modeRuntimeProfile)
                );
                return reviewedStoryResult;
            }
        });
        recordDiagnosticLog('info', ['主剧情解析成功', {
            stage: 'main_story',
            rawTextLength: typeof aiResult.rawText === 'string' ? aiResult.rawText.length : 0,
            logsCount: Array.isArray(aiResult.response?.logs) ? aiResult.response.logs.length : 0,
            commandCount: Array.isArray(aiResult.response?.tavern_commands) ? aiResult.response.tavern_commands.length : 0,
            hasShortTerm: typeof aiResult.response?.shortTerm === 'string' && aiResult.response.shortTerm.trim().length > 0,
            hasVariablePlan: typeof aiResult.response?.t_var_plan === 'string' && aiResult.response.t_var_plan.trim().length > 0,
            hasStoryPlan: typeof aiResult.response?.t_plan === 'string' && aiResult.response.t_plan.trim().length > 0,
            actionOptionsCount: Array.isArray(aiResult.response?.action_options) ? aiResult.response.action_options.length : 0,
            outputTokens: deps.估算AI输出Token(deps.获取原始AI消息(aiResult.rawText), activeApi?.model)
        }]);

        const worldEvolutionFeatureEnabled = currentState.apiConfig?.功能模型占位?.世界演变功能启用 !== false;
        const planningFeatureEnabled = currentState.apiConfig?.功能模型占位?.规划分析功能启用 !== false;
        const worldEvolutionSplitEnabled = worldEvolutionFeatureEnabled && 接口配置是否可用(获取世界演变接口配置(currentState.apiConfig));
        // 让出主线程，避免连续深拷贝 + processResponseCommands 阻塞 UI 导致"未响应"
        await 让出主线程();
        // let：暂停续跑时要用玩家在暂停期间改动过的最新状态重建基态，避免旧快照把改动写回去。
        let mainCommandBaseState = {
            角色: deps.深拷贝(currentState.角色),
            环境: deps.深拷贝(currentState.环境),
            社交: deps.深拷贝(currentState.社交),
            世界: deps.深拷贝(currentState.世界),
            战斗: deps.深拷贝(currentState.战斗),
            玩家门派: deps.深拷贝(currentState.玩家门派),
            任务列表: deps.深拷贝(currentState.任务列表),
            约定列表: deps.深拷贝(currentState.约定列表),
            剧情: deps.深拷贝(currentState.剧情),
            女主剧情规划: deps.深拷贝(currentState.女主剧情规划)
        };
        await 让出主线程();
        let aiData = 按世界演变分流净化响应(aiResult.response, worldEvolutionSplitEnabled).response;
        let displayAiData = aiData;

        const socialBeforeMainCommands = deps.深拷贝(currentState.社交);
        const rawAiText = deps.获取原始AI消息(aiResult.rawText);
        // 省次数模式：从这一次请求的原始输出里拆出各阶段结果；缺分节时对应阶段自动降级回独立请求。
        let 省次数分节 = 省次数附加协议 ? 提取省次数分节(aiResult.rawText).sections : {};
        if (省次数附加协议) {
            const 收到分节 = 省次数启用环节.filter(stage => Boolean(省次数分节[stage]));
            // 缺分节会让对应阶段退回独立请求，「开了省次数但看起来没省」通常就是这里：
            // 主剧情没有按协议输出 <省次数附加>，或者输出被 max_tokens 截断。
            recordDiagnosticLog(收到分节.length === 0 ? 'warn' : 'info', [
                收到分节.length === 0 ? '省次数模式未收到任何分节，已全部降级为独立请求' : '省次数模式分节提取',
                {
                    enabledStages: 省次数启用环节,
                    receivedStages: 收到分节,
                    rawTextLength: typeof aiResult.rawText === 'string' ? aiResult.rawText.length : 0
                }
            ]);
        }
        let mainLengthShortage = 获取主剧情正文不足信息(aiData, runtimeGameConfig.字数要求);
        const shortBodyOnlyWarn = runtimeGameConfig.字数不足处理方式 === '仅提示';
        let shouldRegenerateForLength = Boolean(mainLengthShortage && !mainLengthShortage.withinTolerance && !shortBodyOnlyWarn);
        const allowShortDraftForPolish = Boolean(shouldRegenerateForLength && deps.文章优化功能已开启());
        if (mainLengthShortage && !shouldRegenerateForLength) {
            options?.onPolishProgress?.({
                phase: "skipped",
                text: mainLengthShortage.withinTolerance
                    ? `${mainLengthShortage.message} 已保留本回合正文，仅提示不重新生成。`
                    : `${mainLengthShortage.message} 已按设置保留本回合正文，仅提示不重新生成。`
            });
        }
        if (mainLengthShortage && shouldRegenerateForLength && !allowShortDraftForPolish) {
            校验主剧情正文最低字数(aiData, runtimeGameConfig.字数要求, rawAiText);
        }
        if (mainLengthShortage && shouldRegenerateForLength && allowShortDraftForPolish) {
            options?.onPolishProgress?.({
                phase: "start",
                text: `${mainLengthShortage.message} 已先保留为剧情大纲，并交给文章优化扩写。`
            });
        }
        // 字数正常时再查对白协议：整轮对白被写进【旁白】、没有任何【角色名】行时重写一次。
        if (!mainLengthShortage && !shortBodyOnlyWarn) {
            校验主剧情对白协议(aiData, rawAiText);
        }
        if (mainLengthShortage && shouldRegenerateForLength && !allowShortDraftForPolish && 接口配置是否可用(activeApi)) {
            options?.onPolishProgress?.({
                phase: "start",
                text: `${mainLengthShortage.message} 正在基于原文补足正文，不重新生成整回合。`
            });
            const sourceBody = 构建正文文本(aiData);
            const expandPrompt = [
                classic ? '你是《墨色江湖》的正文补足器。' : '你是《墨色江湖 2.0》的正文补足器。',
                classic && (!tavernPresetModeEnabled || runtimeGameConfig.酒馆预设保留内置文风)
                    ? builtContext.contextPieces.文风提示词 : '',
                classic ? buildNaturalProsePrompt(naturalProseSnapshot, true) : '',
                '任务不是重新生成整回合，而是在不改变事实、不新增命令含义的前提下，只扩写用户给出的 <正文>。',
                '必须保留原正文里的判定结果、人物关系、地点、物品、台词含义和事件顺序。',
                `本次 <正文> 可见字数目标至少 ${runtimeGameConfig.字数要求} 字；可以补充动作过程、感官反馈、环境承接、NPC反应和结果余波。`,
                '所有角色对白必须继续使用【角色名】开头；旁白使用【旁白】。',
                '【角色名】只能是真实人物/NPC/临时龙套名；双手、指尖、眼睛、嘴唇、长剑、茶盏、衣袖、声音、气息、灵气、剑光等身体部位、物件或抽象对象必须写入【旁白】。',
                '物品、角色天赋、出身背景等可查看档案引用必须使用《名称》，不得使用【名称】，避免与旁白、角色名、判定协议标签混淆。',
                '只输出 <thinking>...</thinking><正文>...</正文>，不要输出命令、记忆或解释。'
            ].filter(Boolean).join('\n');
            const expanded = await textAIService.generatePolishedBody(
                sourceBody,
                expandPrompt,
                activeApi,
                controller.signal,
                '',
                ''
            );
            const expandedPollution = 检测文章优化协议确认污染(expanded.rawText || expanded.bodyText || '');
            if (expandedPollution.polluted) {
                throw new textAIService.StoryResponseParseError(
                    `${expandedPollution.reason}已打断本次正文补足，请重试。`,
                    expanded.rawText || rawAiText,
                    expandedPollution.reason
                );
            }
            const expandedResponse = textAIService.parseStoryRawText(
                `<正文>\n${expanded.bodyText}\n</正文>\n<短期记忆>无</短期记忆>`,
                {
                    validateDialogueFormat: runtimeGameConfig.启用严格正文对白格式 !== false,
                    enableTagRepair: true,
                    knownSpeakers: knownDialogueSpeakers
                }
            );
            const expandedAiData: GameResponse = {
                ...aiData,
                logs: expandedResponse.logs,
                body_original_logs: Array.isArray((aiData as any).body_original_logs) && (aiData as any).body_original_logs.length > 0
                    ? (aiData as any).body_original_logs
                    : aiData.logs
            };
            const expandedShortage = 获取主剧情正文不足信息(expandedAiData, runtimeGameConfig.字数要求);
            if (expandedShortage && !expandedShortage.withinTolerance) {
                throw new textAIService.StoryResponseParseError(
                    `${expandedShortage.message}原文补足后仍不足，请重试。`,
                    expanded.rawText || rawAiText,
                    expandedShortage.message
                );
            }
            aiData = expandedAiData;
            displayAiData = expandedAiData;
            mainLengthShortage = expandedShortage;
            shouldRegenerateForLength = false;
            options?.onPolishProgress?.({
                phase: "done",
                text: '已基于原文补足正文，保留本回合原有命令与记忆。'
            });
        }

        if (!deps.文章优化功能已开启()) {
            options?.onPolishProgress?.({
                phase: 'skipped',
                text: '正文优化功能未开启，已跳过。'
            });
        }

        let responseForExecution: GameResponse = {
            ...aiData,
            tavern_commands: Array.isArray(aiData.tavern_commands) ? [...aiData.tavern_commands] : []
        };
        await 让出主线程();
        let simulatedState = 计时同步队列步骤(
            "main.simulateResponseCommands",
            () => deps.processResponseCommands(responseForExecution, mainCommandBaseState, { applyState: false }),
            { commandCount: 获取响应命令数量(responseForExecution) }
        );
        const turnSnapshot: 回合快照结构 = {
            审查基准来源: '真实回合前',
            玩家输入: sendInput,
            游戏时间: currentGameTime,
            回档前状态: {
                角色: deps.深拷贝(currentState.角色),
                环境: deps.规范化环境信息(deps.深拷贝(currentState.环境)),
                社交: deps.深拷贝(currentState.社交),
                世界: deps.深拷贝(currentState.世界),
                战斗: deps.深拷贝(currentState.战斗),
                玩家门派: deps.深拷贝(currentState.玩家门派),
                任务列表: deps.深拷贝(currentState.任务列表),
                约定列表: deps.深拷贝(currentState.约定列表),
                剧情: deps.深拷贝(currentState.剧情),
                剧情规划: deps.深拷贝(currentState.剧情规划),
                女主剧情规划: deps.深拷贝(currentState.女主剧情规划),
                同人剧情规划: deps.深拷贝(currentState.同人剧情规划),
                同人女主剧情规划: deps.深拷贝(currentState.同人女主剧情规划),
                导演圣经: deps.深拷贝(currentState.导演圣经),
                记忆系统: deps.深拷贝(memBeforeSend),
                叙事平静值: deps.深拷贝(currentState.叙事平静值 || { 平静计数: 0, 情节事件记录: [] })
            },
            回档前持久态: {
                视觉设置: deps.深拷贝(currentState.visualConfig),
                场景图片档案: deps.深拷贝(currentState.sceneImageArchive)
            },
            回档前历史: deps.深拷贝(historyBeforeSend)
        };

        let finalParsedResponse: GameResponse = responseForExecution;
        // 暂停续跑时，正文命令已经在暂停前由 main.applyImmediateResponseCommands 应用过一次，当前状态里已包含结果。
        // 续跑若整体重放：add/sub 会重复生效，set 会覆盖玩家在暂停期间对同一字段的手动改动。
        // 因此这里只把「正文之后的增量命令」（变量/世界/规划/地图）合到最新状态上。
        let 续跑跳过命令数 = 0;
        const 截取续跑增量命令 = (response: GameResponse): GameResponse => {
            if (续跑跳过命令数 <= 0) return response;
            const commands = Array.isArray(response?.tavern_commands) ? response.tavern_commands : [];
            return {
                ...response,
                tavern_commands: commands.length > 续跑跳过命令数 ? commands.slice(续跑跳过命令数) : []
            };
        };
        let finalDisplayResponse: GameResponse = {
            ...displayAiData,
            tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
        };
        let planningDisplayMetadata: Partial<GameResponse> = {};
        const mainStoryVariableResponse: GameResponse = {
            ...displayAiData,
            tavern_commands: Array.isArray(aiData?.tavern_commands) ? [...aiData.tavern_commands] : []
        };
        const 立即并入变量生成状态 = (nextResponse: GameResponse) => {
            simulatedState = 计时同步队列步骤(
                "variable.applyImmediateResponseCommands",
                () => deps.processResponseCommands(截取续跑增量命令(nextResponse), mainCommandBaseState),
                { commandCount: 获取响应命令数量(nextResponse) }
            );
            return simulatedState;
        };
        await 让出主线程();
        // 回合主流程命令应用前：清空上一轮（可能中断未消费）残留的脚本化金钱增量，
        // 避免污染本轮。拍卖结算增量会由 App.tsx 的结算 effect 在本回合稍后登记进来。
        resetScriptedMoneyDelta();
        const immediateState = 计时同步队列步骤(
            "main.applyImmediateResponseCommands",
            () => deps.processResponseCommands(finalParsedResponse, mainCommandBaseState),
            { commandCount: 获取响应命令数量(finalParsedResponse) }
        );
        let finalState = immediateState;
        finalDisplayResponse = {
            ...finalDisplayResponse,
            logs: Array.isArray(finalParsedResponse.logs) ? [...finalParsedResponse.logs] : finalDisplayResponse.logs
        };

        finalDisplayResponse = await 应用酒馆显示规则(finalDisplayResponse, runtimeGameConfig);
        const nextGameTime = 环境时间转标准串(immediateState.环境) || "未知时间";
        const immediateEntry = 构建即时记忆条目(nextGameTime, sendInput, finalDisplayResponse);
        const shortEntry = 构建短期记忆条目(nextGameTime, finalDisplayResponse);
        const aiTurnTimestamp = Date.now();
        const responseDurationSec = deps.计算回复耗时秒(mainRequestStartedAt, aiTurnTimestamp);
        const nextMemory = 写入四段记忆(
            规范化记忆系统(memBeforeSend),
            immediateEntry,
            shortEntry,
            {
                immediateLimit: normalizedMemoryConfig.即时消息上传条数N,
                shortLimit: normalizedMemoryConfig.短期记忆阈值,
                midLimit: normalizedMemoryConfig.中期记忆阈值,
                recordTime: nextGameTime,
                timestamp: nextGameTime
            }
        );
        deps.应用并同步记忆系统(nextMemory);
        // 主回合已成功落地（记忆已写入）：暂存的场外对话与插件事件由本回合正文吸收，至此清空。
        deps.清空场外对话暂存?.();
        deps.清空场外交易暂存?.();
        deps.清空场外战果暂存?.();

        const newAiMsg: 聊天记录结构 = {
            role: "assistant",
            content: "Structured Response",
            structuredResponse: finalDisplayResponse,
            rawJson: rawAiText,
            timestamp: aiTurnTimestamp,
            gameTime: nextGameTime,
            inputTokens,
            responseDurationSec,
            outputTokens: deps.估算AI输出Token(rawAiText, activeApi?.model),
            autoScrollToTurnStart: true
        };
        if (isStreaming) {
            deps.设置历史记录(prev => {
                const streamIndex = prev.findIndex(item => (
                    item.timestamp === streamMarker
                    && item.role === "assistant"
                    && !item.structuredResponse
                ));
                const fallbackIndex = streamIndex >= 0
                    ? streamIndex
                    : (() => {
                        for (let index = prev.length - 1; index >= 0; index -= 1) {
                            const item = prev[index];
                            if (item?.role === "assistant" && !item.structuredResponse) return index;
                        }
                        return -1;
                    })();
                if (fallbackIndex < 0) return [...prev, { ...newAiMsg }];
                return prev.map((item, index) => index === fallbackIndex ? { ...newAiMsg } : item);
            });
        } else {
            deps.设置历史记录([...updatedDisplayHistory, newAiMsg]);
        }

        let 本回合更新后的叙事平静值: 叙事状态结构 | null = null;
        const 叙事平静值配置 = currentState.叙事平静值配置 ?? 规范化游戏设置(currentState.gameConfig)?.叙事平静值配置;
        if (叙事平静值配置?.启用) {
            const 当前叙事状态 = currentState.叙事平静值 || { 平静计数: 0, 情节事件记录: [] };
            const 本回合事件列表 = 提取全部情节事件(rawAiText);
            const 可记录事件 = 本回合事件列表.filter(t => t.prefix !== '延续');
            const 新状态 = {
                平静计数: 计算本回合目标计数(本回合事件列表, 当前叙事状态.平静计数 ?? 0, 叙事平静值配置),
                情节事件记录: [...(当前叙事状态.情节事件记录 || [])]
            };
            if (可记录事件.length > 0) {
                for (const ev of 可记录事件) {
                    新状态.情节事件记录 = [
                        ...新状态.情节事件记录.slice(-29),
                        `[回合${nextRound}] ${ev.prefix}：${ev.event}`
                    ];
                }
            }
            本回合更新后的叙事平静值 = 新状态;
            deps.设置叙事平静值(新状态);
        }

        const pushedNpcList = deps.提取新增NPC列表(socialBeforeMainCommands, finalState.社交);
        if (pushedNpcList.length > 0) {
            deps.触发新增NPC自动生图(pushedNpcList);
        }
        deps.触发对白NPC头像补全(finalState.社交);
        deps.检查主角每回合生图(finalState.角色);

        const latestBodyText = (Array.isArray(finalDisplayResponse.logs) ? finalDisplayResponse.logs : [])
            .map((log) => `${log?.sender || "旁白"}：${log?.text || ""}`)
            .filter((line) => line.trim().length > 0)
            .join("\n");
        if (latestBodyText.trim()) {
            void Promise.resolve(deps.应用常驻壁纸为背景()).catch((error) => {
                recordDiagnosticLog('warn', ['应用常驻壁纸失败', {
                    message: error?.message || '',
                    stack: typeof error?.stack === 'string' ? error.stack : undefined
                }]);
                console.error("应用常驻壁纸失败", error);
            });
            deps.触发场景自动生图({
                response: finalDisplayResponse,
                bodyText: latestBodyText,
                env: finalState.环境,
                turnNumber: nextRound,
                playerInput: sendInput,
                source: "auto",
                autoApply: true
            });
        }

        const 回合结束自动存档已开启 = runtimeGameConfig.启用回合结束自动存档 !== false;
        // [省额度模式] 正文（含文章优化）完成后先不跑变量/世界/规划/地图，
        // 等玩家确认正文质量后一键继续。玩家反馈 CLI 每日额度有限，正文不满意重ROLL 时不该连带消耗后续阶段。
        const 启用正文后暂停后续步骤 = runtimeGameConfig.启用正文后暂停后续步骤 === true;
        const 文章优化开启 = deps.文章优化功能已开启();
        const 变量生成配置 = 获取变量计算接口配置(currentState.apiConfig);
        const 变量生成总开关开启 = 变量生成功能已启用(currentState.apiConfig);
        const 变量生成开启 = 变量生成总开关开启 && 接口配置是否可用(变量生成配置);
        const 文章优化配置 = 获取文章优化接口配置(currentState.apiConfig);
        let 文章优化变量可并行 = 文章优化开启
            && 变量生成开启
            && 接口配置是否可用(文章优化配置)
            && 获取队列阶段渠道键(文章优化配置, activeApi) !== 获取队列阶段渠道键(变量生成配置, activeApi);
        // 暂停模式下文章优化已经在「正文写完」时跑过，继续时不能再跑一次，否则等于白花一次调用。
        let 文章优化已由暂停前执行 = false;
        // 暂停期间玩家可能追加系统消息 / 新开侧聊与插件暂存，续跑时抓一份最新快照，存档以它为准。
        let 续跑存档历史: 聊天记录结构[] | null = null;
        let 续跑场外对话: 场外对话消息结构[] | null = null;
        let 续跑交易暂存: 场外交易记录结构[] | null = null;
        let 续跑战果暂存: 场外战果暂存结构[] | null = null;

        const 执行文章优化阶段 = async (启用并行文案: boolean = 文章优化变量可并行) => {
            if (!文章优化开启) return null;
            const polishStage = await 执行可重试独立阶段({
                stageId: "polish",
                stageLabel: "文章优化",
                beforeAttempt: (attempt) => {
                    options?.onPolishProgress?.({
                        phase: "start",
                        text: attempt > 1
                            ? `正在重新提取并润色<正文>内容...（第 ${attempt} 次手动重试）`
                            : (启用并行文案 ? "正在并行提取并润色<正文>内容..." : "正在后台提取并润色<正文>内容...")
                    });
                },
                onAutoRetry: (attempt, maxAttempts, reason) => {
                    options?.onPolishProgress?.({
                        phase: "start",
                        text: `正文优化请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                    });
                },
                run: () => deps.执行正文润色(
                    aiData,
                    rawAiText,
                    {
                        playerInput: sendInput,
                        signal: controller.signal,
                        allowExpansionForLength: allowShortDraftForPolish,
                        minLength: runtimeGameConfig.字数要求,
                        classicNarrative: classic,
                        prefetchedRawText: 省次数分节.polish
                    }
                ),
                onError: (errorText) => {
                    options?.onPolishProgress?.({
                        phase: "error",
                        text: `${errorText || "正文优化失败，已保留原文。"}\n等待选择：重试当前阶段，或跳过继续。`
                    });
                },
                onSkip: (errorText) => {
                    options?.onPolishProgress?.({
                        phase: "skipped",
                        text: `正文优化失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ""}`
                    });
                }
            });
            return polishStage;
        };

        const 应用文章优化结果 = (polishStage: Awaited<ReturnType<typeof 执行文章优化阶段>>) => {
            const polished = polishStage?.result;
            if (polishStage?.completed && polished) {
                if (polished.applied) {
                    displayAiData = polished.response;
                    finalDisplayResponse = {
                        ...displayAiData,
                        tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
                    };
                    options?.onPolishProgress?.({
                        phase: "done",
                        text: `已应用优化结果（模型：${polished.response.body_optimized_model || "未知"}）`,
                        rawText: polished.rawText
                    });
                    const polishedAiMsg: 聊天记录结构 = {
                        ...newAiMsg,
                        structuredResponse: finalDisplayResponse
                    };
                    deps.设置历史记录(prev => {
                        const targetIndex = prev.findIndex(item => item.timestamp === aiTurnTimestamp && item.role === "assistant");
                        const fallbackIndex = targetIndex >= 0
                            ? targetIndex
                            : (() => {
                                for (let index = prev.length - 1; index >= 0; index -= 1) {
                                    const item = prev[index];
                                    if (item?.role === "assistant" && !item.structuredResponse) return index;
                                }
                                return -1;
                            })();
                        if (fallbackIndex < 0) return [...prev, { ...polishedAiMsg, autoScrollToTurnIcon: false, autoScrollToTurnStart: true }];
                        return prev.map((item, index) => {
                            if (index !== fallbackIndex) return item;
                            return {
                                ...item,
                                ...polishedAiMsg,
                                autoScrollToTurnIcon: false,
                                autoScrollToTurnStart: item.autoScrollToTurnStart === true || polishedAiMsg.autoScrollToTurnStart === true
                            };
                        });
                    });
                } else {
                    options?.onPolishProgress?.({
                        phase: "done",
                        text: polished.error || "优化未生效，已保留原文。",
                        rawText: polished.rawText
                    });
                }
            }
        };

        // 队列内统一走这里：暂停前已经跑过文章优化时直接跳过，避免重复消耗一次调用来回改写同一段正文。
        const 运行队列内文章优化阶段 = async () => {
            if (文章优化已由暂停前执行) return null;
            文章优化已由暂停前执行 = true;
            return 执行文章优化阶段();
        };

        const 后台队列任务 = async () => {
            try {
                let variableGenerationResult: Awaited<ReturnType<typeof deps.执行变量生成并合并响应>> = null;
                const 变量生成前命令数 = Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands.length : 0;
                const stepCache = new Map();
                const 执行变量生成阶段 = async (baseDisplayResponse: GameResponse) => 执行可重试独立阶段({
                    stageId: "variable",
                    stageLabel: "变量生成",
                    beforeAttempt: (attempt) => {
                        options?.onVariableGenerationProgress?.({
                            phase: "start",
                            text: attempt > 1
                                ? `正在重新执行变量生成...（第 ${attempt} 次手动重试）`
                                : 使用省次数模式 && !省次数分节.variable ? "省次数未返回变量分节，按所选模式独立生成。"
                                : (文章优化变量可并行 ? "正在并行执行变量生成..." : "正在执行变量生成...")
                        });
                    },
                    onAutoRetry: (attempt, maxAttempts, reason) => {
                        options?.onVariableGenerationProgress?.({
                            phase: "start",
                            text: `变量生成请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                        });
                    },
                    run: () => deps.执行变量生成并合并响应({
                        snapshot: turnSnapshot,
                        parsedResponse: mainStoryVariableResponse,
                        mergeTargetResponse: responseForExecution,
                        displayResponse: baseDisplayResponse,
                        rawText: rawAiText,
                        playerInput: sendInput,
                        inputTokens,
                        responseDurationSec: deps.计算回复耗时秒(mainRequestStartedAt),
                        worldEvolutionUpdated: false,
                        stepCache,
                        prefetchedRawText: 省次数分节.variable,
                        onProgress: options?.onVariableGenerationProgress
                    }),
                    onError: (errorText) => {
                        options?.onVariableGenerationProgress?.({
                            phase: "error",
                            text: `${errorText || "变量生成失败"}\n等待选择：重试当前阶段，或跳过继续。`
                        });
                    },
                    onSkip: (errorText) => {
                        options?.onVariableGenerationProgress?.({
                            phase: "skipped",
                            text: `变量生成失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ""}`
                        });
                    },
                    getErrorText: (error: any) => (
                        deps.提取原始报错详情(error)
                        || error?.message
                        || "变量生成失败"
                    )
                });
                let variableStage: Awaited<ReturnType<typeof 执行变量生成阶段>> | null = null;
                if (!变量生成开启) {
                    options?.onVariableGenerationProgress?.({
                        phase: "skipped",
                        text: 变量生成总开关开启
                            ? "变量生成接口未配置，已跳过。"
                            : "变量生成功能已关闭，已跳过。"
                    });
                    const polishStage = await 运行队列内文章优化阶段();
                    应用文章优化结果(polishStage);
                } else {
                    if (文章优化变量可并行) {
                        const baseDisplayResponse = finalDisplayResponse;
                        const [polishStage, parallelVariableStage] = await Promise.all([
                            运行队列内文章优化阶段(),
                            执行变量生成阶段(baseDisplayResponse)
                        ]);
                        应用文章优化结果(polishStage);
                        variableStage = parallelVariableStage;
                    } else {
                        const polishStage = await 运行队列内文章优化阶段();
                        应用文章优化结果(polishStage);
                        variableStage = await 执行变量生成阶段(finalDisplayResponse);
                    }
                }
                variableGenerationResult = variableStage?.result ?? null;
                if (variableStage?.completed && variableGenerationResult?.mergedParsed) {
                    responseForExecution = variableGenerationResult.mergedParsed;
                    finalParsedResponse = variableGenerationResult.mergedParsed;
                    finalDisplayResponse = 合并变量结果到展示响应(displayAiData, variableGenerationResult.mergedParsed);
                    displayAiData = finalDisplayResponse;
                    await 让出主线程();
                    simulatedState = 计时同步队列步骤(
                        "variable.simulateMergedResponseCommands",
                        () => deps.processResponseCommands(截取续跑增量命令(responseForExecution), mainCommandBaseState, { applyState: false }),
                        { commandCount: 获取响应命令数量(responseForExecution) }
                    );
                    if (Array.isArray(responseForExecution.tavern_commands) && responseForExecution.tavern_commands.length > 0) {
                        await 让出主线程();
                        立即并入变量生成状态(responseForExecution);
                    }
                    if (variableGenerationResult.variableCalibration) {
                        options?.onVariableGenerationProgress?.({
                            phase: "done",
                            text: `变量生成完成，新增 ${variableGenerationResult.variableCalibration.commands.length} 条变量命令${variableGenerationResult.variableCalibration.model ? `（${variableGenerationResult.variableCalibration.model}）` : ""}，并已立即并入当前前台状态。`,
                            rawText: variableGenerationResult.variableCalibration.rawText,
                            commandTexts: 构建带索引命令文本(
                                variableGenerationResult.variableCalibration.commands,
                                变量生成前命令数 + 1
                            )
                        });
                    }
                }
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }
                let worldEvolutionResult: 世界演变执行结果 | null = null;
                let planningResult: Awaited<ReturnType<typeof deps.后台执行统一规划分析>> | null = null;
                let mapUpdateResult: 地图更新执行结果 | null = null;
                const 变量生成后命令数 = Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands.length : 0;
                const mapGenerationEnabled = currentState.apiConfig?.功能模型占位?.地图生成功能启用 !== false;
                const parallelStageEntries = [
                    { id: 'world', enabled: worldEvolutionSplitEnabled, config: 获取世界演变接口配置(currentState.apiConfig) },
                    { id: 'planning', enabled: planningFeatureEnabled, config: 获取规划分析接口配置(currentState.apiConfig) },
                    { id: 'map', enabled: mapGenerationEnabled, config: 获取地图自动更新接口配置(currentState.apiConfig) }
                ].filter((item) => item.enabled && 接口配置是否可用(item.config));
                const parallelChannelKeys = parallelStageEntries.map((item) => 获取队列阶段渠道键(item.config, activeApi)).filter(Boolean);
                const 后处理三阶段可并行 = parallelStageEntries.length >= 2
                    && parallelChannelKeys.length === parallelStageEntries.length
                    && new Set(parallelChannelKeys).size === parallelChannelKeys.length;

                const 执行动态世界阶段 = async (
                    stateSnapshot: typeof simulatedState,
                    responseSnapshot: GameResponse,
                    displaySnapshot: GameResponse
                ): Promise<世界演变执行结果 | null> => {
                    if (!worldEvolutionFeatureEnabled) {
                        options?.onWorldEvolutionProgress?.({
                            phase: "skipped",
                            text: "动态世界功能未开启，已跳过本轮世界推演。"
                        });
                        return null;
                    }
                    if (!worldEvolutionSplitEnabled) {
                        options?.onWorldEvolutionProgress?.({
                            phase: "skipped",
                            text: "动态世界接口未配置，已跳过。"
                        });
                        return null;
                    }
                    const worldStage = await 执行可重试独立阶段({
                        stageId: "world",
                        stageLabel: "动态世界",
                        beforeAttempt: (attempt) => {
                            options?.onWorldEvolutionProgress?.({
                                phase: "start",
                                text: attempt > 1
                                    ? `正在重新执行动态世界更新...（第 ${attempt} 次手动重试）`
                                    : (后处理三阶段可并行 ? "正在并行执行动态世界更新..." : "正在执行动态世界更新...")
                            });
                        },
                        onAutoRetry: (attempt, maxAttempts, reason) => {
                            options?.onWorldEvolutionProgress?.({
                                phase: "start",
                                text: `动态世界请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                            });
                        },
                        run: async () => {
                            const worldContextResponse: GameResponse = {
                                ...displaySnapshot,
                                tavern_commands: Array.isArray(responseSnapshot.tavern_commands) ? [...responseSnapshot.tavern_commands] : []
                            };
                            // 到期摘要过去只被 import、从未传入：进行中事件与后台 NPC 行动到期时
                            // 世界演变模型看不到「该结算/续段了」的提示，于是只有待执行→进行中的
                            // 导演确定性迁移在动（风云），群英和史册长期不变。这里补上真实输入。
                            const dueAnalysis = 分析世界到期触发(stateSnapshot.世界, stateSnapshot.环境);
                            const result = await deps.执行世界演变更新({
                                来源: "story_dynamic",
                                playerInput: sendInput,
                                动态世界线索: [],
                                到期摘要: dueAnalysis.summaryHints,
                                applyCommands: false,
                                currentResponse: worldContextResponse,
                                stateBase: stateSnapshot,
                                signal: controller.signal,
                                prefetchedRawText: 省次数分节.world,
                                onStreamDelta: options?.onWorldEvolutionProgress
                                    ? (_delta, accumulated) => {
                                        options?.onWorldEvolutionProgress?.({
                                            phase: "stream",
                                            text: accumulated
                                        });
                                    }
                                    : undefined
                            });
                            if (result.phase === "error") {
                                const wrappedError = new Error(result.statusText || "动态世界更新失败");
                                (wrappedError as Error & { stageResult?: 世界演变执行结果 }).stageResult = result;
                                throw wrappedError;
                            }
                            return result;
                        },
                        getErrorText: (error: any) => (
                            error?.stageResult?.statusText
                            || deps.提取原始报错详情(error)
                            || error?.message
                            || "动态世界更新失败"
                        ),
                        onError: (errorText) => {
                            options?.onWorldEvolutionProgress?.({
                                phase: "error",
                                text: `${errorText || "动态世界更新失败"}\n等待选择：重试当前阶段，或跳过继续。`
                            });
                        },
                        onSkip: (errorText) => {
                            options?.onWorldEvolutionProgress?.({
                                phase: "skipped",
                                text: `动态世界更新失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ""}`
                            });
                        }
                    });
                    return worldStage.result || null;
                };

                const 执行规划分析阶段 = async (
                    stateSnapshot: typeof simulatedState,
                    responseSnapshot: GameResponse
                ): Promise<Awaited<ReturnType<typeof deps.后台执行统一规划分析>> | null> => {
                    if (!planningFeatureEnabled) {
                        options?.onPlanningProgress?.({
                            phase: "skipped",
                            text: "规划分析功能未开启，已跳过本轮规划分析。"
                        });
                        return null;
                    }
                    const planningStage = await 执行可重试独立阶段({
                        stageId: "planning",
                        stageLabel: "规划分析",
                        useGlobalAutoRetry: false,
                        beforeAttempt: (attempt) => {
                            options?.onPlanningProgress?.({
                                phase: "start",
                                text: attempt > 1
                                    ? `正在重新分析并修订剧情规划...（第 ${attempt} 次手动重试）`
                                    : (后处理三阶段可并行 ? "正在并行分析并修订剧情规划..." : "正在分析并修订剧情规划...")
                            });
                        },
                        onAutoRetry: (attempt, maxAttempts, reason) => {
                            options?.onPlanningProgress?.({
                                phase: "start",
                                text: `规划分析请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                            });
                        },
                        run: () => deps.后台执行统一规划分析({
                            state: {
                                环境: stateSnapshot.环境,
                                社交: stateSnapshot.社交,
                                世界: stateSnapshot.世界,
                                剧情: stateSnapshot.剧情,
                                剧情规划: stateSnapshot.剧情规划,
                                女主剧情规划: stateSnapshot.女主剧情规划,
                                同人剧情规划: stateSnapshot.同人剧情规划,
                                同人女主剧情规划: stateSnapshot.同人女主剧情规划
                            },
                            playerInput: sendInput,
                            gameTime: 环境时间转标准串(stateSnapshot.环境) || "未知时间",
                            response: responseSnapshot,
                            shouldApply: 本次仍是最新前台回合,
                            onRetry: (attempt, maxAttempts, reason) => {
                                options?.onPlanningProgress?.({
                                    phase: "start",
                                    text: `规划分析请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                                });
                            },
                            onStreamDelta: options?.onPlanningProgress
                                ? (_delta, accumulated) => {
                                    options?.onPlanningProgress?.({
                                        phase: "stream",
                                        text: accumulated
                                    });
                                }
                                : undefined,
                            signal: controller.signal,
                            prefetchedRawText: 省次数分节.planning
                        }),
                        onError: (errorText) => {
                            options?.onPlanningProgress?.({
                                phase: "error",
                                text: `${errorText || "规划分析失败"}\n规划分析失败不会阻塞本回合，已自动跳过。`
                            });
                        },
                        onSkip: (errorText) => {
                            options?.onPlanningProgress?.({
                                phase: "skipped",
                                text: `规划分析失败，已自动跳过；本回合正文和其他后台结果保留。${errorText ? `\n${errorText}` : ""}`
                            });
                        },
                        getErrorText: (error: any) => (
                            deps.提取原始报错详情(error)
                            || error?.message
                            || "规划分析失败"
                        ),
                        skipFailureDecision: true
                    });
                    return planningStage.result || null;
                };

                const 执行地图更新阶段 = async (
                    stateSnapshot: typeof simulatedState,
                    responseSnapshot: GameResponse,
                    displaySnapshot: GameResponse
                ): Promise<地图更新执行结果 | null> => {
                    if (!mapGenerationEnabled) {
                        options?.onMapUpdateProgress?.({
                            phase: 'skipped',
                            text: '地图生成功能未开启，已跳过本轮地图更新。'
                        });
                        return null;
                    }
                    const mapUpdateStage = await 执行可重试独立阶段({
                        stageId: "map",
                        stageLabel: "地图更新",
                        beforeAttempt: (attempt) => {
                            options?.onMapUpdateProgress?.({
                                phase: "start",
                                text: attempt > 1
                                    ? `正在重新执行地图更新...（第 ${attempt} 次手动重试）`
                                    : (后处理三阶段可并行 ? "正在并行执行地图更新..." : "正在执行地图更新...")
                            });
                        },
                        onAutoRetry: (attempt, maxAttempts, reason) => {
                            options?.onMapUpdateProgress?.({
                                phase: "start",
                                text: `地图更新请求失败，正在自动重试（${attempt}/${maxAttempts}）${reason ? `：${reason}` : ""}`
                            });
                        },
                        run: async () => {
                            const mapContextResponse: GameResponse = {
                                ...displaySnapshot,
                                tavern_commands: Array.isArray(responseSnapshot.tavern_commands) ? [...responseSnapshot.tavern_commands] : []
                            };
                            const result = await 生成地图更新({
                                mode: 'auto_incremental',
                                apiSettings: currentState.apiConfig,
                                环境: stateSnapshot.环境,
                                世界: stateSnapshot.世界,
                                社交: stateSnapshot.社交,
                                角色: stateSnapshot.角色,
                                gameConfig: currentState.gameConfig,
                                worldbooks: currentState.世界书列表,
                                currentResponse: mapContextResponse,
                                stateBase: stateSnapshot,
                                signal: controller.signal,
                                prefetchedRawText: 省次数分节.map
                            });
                            if (result.phase === 'error') {
                                const wrappedError = new Error(result.statusText || '地图更新失败');
                                (wrappedError as Error & { stageResult?: 地图更新执行结果 }).stageResult = result;
                                throw wrappedError;
                            }
                            return result;
                        },
                        getErrorText: (error: any) => (
                            error?.stageResult?.statusText
                            || deps.提取原始报错详情(error)
                            || error?.message
                            || "地图更新失败"
                        ),
                        onError: (errorText) => {
                            options?.onMapUpdateProgress?.({
                                phase: "error",
                                text: `${errorText || "地图更新失败"}\n等待选择：重试当前阶段，或跳过继续。`
                            });
                        },
                        onSkip: (errorText) => {
                            options?.onMapUpdateProgress?.({
                                phase: "skipped",
                                text: `地图更新失败，已按用户选择跳过。${errorText ? `\n${errorText}` : ""}`
                            });
                        }
                    });
                    return mapUpdateStage.result || null;
                };

                if (后处理三阶段可并行) {
                    const parallelState = simulatedState;
                    const parallelResponse = {
                        ...responseForExecution,
                        tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
                    } as GameResponse;
                    const parallelDisplay = {
                        ...displayAiData,
                        tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
                    } as GameResponse;
                    [worldEvolutionResult, planningResult, mapUpdateResult] = await Promise.all([
                        执行动态世界阶段(parallelState, parallelResponse, parallelDisplay),
                        执行规划分析阶段(parallelState, parallelResponse),
                        执行地图更新阶段(parallelState, parallelResponse, parallelDisplay)
                    ]);
                } else {
                    worldEvolutionResult = await 执行动态世界阶段(simulatedState, responseForExecution, displayAiData);
                    if (!本次仍是最新前台回合()) {
                        options?.onWorldEvolutionProgress?.({
                            phase: "skipped",
                            text: "新的正文回合已经开始，本轮动态世界结果已作为过期后台结果丢弃。"
                        });
                        return;
                    }
                    if (controller.signal.aborted) {
                        throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                    }
                    if (worldEvolutionResult && worldEvolutionResult.commands.length > 0) {
                        responseForExecution = {
                            ...responseForExecution,
                            tavern_commands: [
                                ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                                ...worldEvolutionResult.commands
                            ]
                        };
                        await 让出主线程();
                        simulatedState = 计时同步队列步骤(
                            "world.simulateMergedResponseCommands",
                            () => deps.processResponseCommands(截取续跑增量命令(responseForExecution), mainCommandBaseState, { applyState: false }),
                            { commandCount: 获取响应命令数量(responseForExecution), worldCommandCount: worldEvolutionResult.commands.length }
                        );
                    }
                    planningResult = await 执行规划分析阶段(simulatedState, responseForExecution);
                    if (!本次仍是最新前台回合()) {
                        options?.onPlanningProgress?.({
                            phase: "skipped",
                            text: "新的正文回合已经开始，本轮规划分析结果已作为过期后台结果丢弃。"
                        });
                        return;
                    }
                    if (controller.signal.aborted) {
                        throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                    }
                    if (planningResult?.commands?.length) {
                        responseForExecution = {
                            ...responseForExecution,
                            tavern_commands: [
                                ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                                ...planningResult.commands
                            ]
                        };
                        await 让出主线程();
                        simulatedState = 计时同步队列步骤(
                            "planning.simulateMergedResponseCommands",
                            () => deps.processResponseCommands(截取续跑增量命令(responseForExecution), mainCommandBaseState, { applyState: false }),
                            { commandCount: 获取响应命令数量(responseForExecution), planningCommandCount: planningResult.commands.length }
                        );
                    }
                    mapUpdateResult = await 执行地图更新阶段(simulatedState, responseForExecution, displayAiData);
                }
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }

                if (!本次仍是最新前台回合()) {
                    options?.onMapUpdateProgress?.({
                        phase: "skipped",
                        text: "新的正文回合已经开始，本轮后处理结果已作为过期后台结果丢弃。"
                    });
                    return;
                }

                let 当前命令偏移 = 变量生成后命令数;
                if (worldEvolutionResult) {
                    options?.onWorldEvolutionProgress?.({
                        phase: worldEvolutionResult.phase,
                        text: worldEvolutionResult.statusText || (worldEvolutionResult.ok ? "动态世界更新完成。" : "动态世界未产生更新。"),
                        rawText: worldEvolutionResult.rawText,
                        commandTexts: 构建带索引命令文本(worldEvolutionResult.commands, 当前命令偏移 + 1)
                    });
                    if (后处理三阶段可并行 && worldEvolutionResult.commands.length > 0) {
                        responseForExecution = {
                            ...responseForExecution,
                            tavern_commands: [
                                ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                                ...worldEvolutionResult.commands
                            ]
                        };
                    }
                    当前命令偏移 += worldEvolutionResult.commands.length;
                }

                if (planningResult) {
                    options?.onPlanningProgress?.({
                        phase: planningResult.updated ? "done" : "skipped",
                        text: planningResult.message,
                        rawText: planningResult.rawText,
                        commandTexts: 构建带索引命令文本(planningResult.commands, 当前命令偏移 + 1)
                    });
                    if (planningResult.updated || planningResult.commands.length > 0) {
                        planningDisplayMetadata = {
                            planning_analysis_updated: planningResult.updated,
                            planning_analysis_report: planningResult.message,
                            planning_analysis_commands: Array.isArray(planningResult.commands) ? [...planningResult.commands] : []
                        };
                    }
                    if (后处理三阶段可并行 && planningResult.commands.length > 0) {
                        responseForExecution = {
                            ...responseForExecution,
                            tavern_commands: [
                                ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                                ...planningResult.commands
                            ]
                        };
                    }
                    当前命令偏移 += planningResult.commands.length;
                }

                if (mapUpdateResult) {
                    options?.onMapUpdateProgress?.({
                        phase: mapUpdateResult.phase,
                        text: mapUpdateResult.statusText || (mapUpdateResult.ok ? "地图更新完成。" : "地图更新未产生更新。"),
                        rawText: mapUpdateResult.rawText,
                        commandTexts: 构建带索引命令文本(mapUpdateResult.commands, 当前命令偏移 + 1)
                    });
                    if (mapUpdateResult.commands.length > 0) {
                        responseForExecution = {
                            ...responseForExecution,
                            tavern_commands: [
                                ...(Array.isArray(responseForExecution.tavern_commands) ? responseForExecution.tavern_commands : []),
                                ...mapUpdateResult.commands
                            ]
                        };
                    }
                    当前命令偏移 += mapUpdateResult.commands.length;
                }

                if (后处理三阶段可并行 && (
                    (worldEvolutionResult?.commands.length || 0) > 0
                    || (planningResult?.commands.length || 0) > 0
                    || (mapUpdateResult?.commands.length || 0) > 0
                )) {
                    await 让出主线程();
                    simulatedState = 计时同步队列步骤(
                        "parallelPost.simulateMergedResponseCommands",
                        () => deps.processResponseCommands(截取续跑增量命令(responseForExecution), mainCommandBaseState, { applyState: false }),
                        {
                            commandCount: 获取响应命令数量(responseForExecution),
                            worldCommandCount: worldEvolutionResult?.commands.length || 0,
                            planningCommandCount: planningResult?.commands.length || 0,
                            mapCommandCount: mapUpdateResult?.commands.length || 0
                        }
                    );
                } else if (!后处理三阶段可并行 && mapUpdateResult && mapUpdateResult.commands.length > 0) {
                    await 让出主线程();
                    simulatedState = 计时同步队列步骤(
                        "map.simulateMergedResponseCommands",
                        () => deps.processResponseCommands(截取续跑增量命令(responseForExecution), mainCommandBaseState, { applyState: false }),
                        { commandCount: 获取响应命令数量(responseForExecution), mapCommandCount: mapUpdateResult.commands.length }
                    );
                }
                finalParsedResponse = responseForExecution;
                finalDisplayResponse = {
                    ...displayAiData,
                    ...planningDisplayMetadata,
                    tavern_commands: Array.isArray(responseForExecution.tavern_commands) ? [...responseForExecution.tavern_commands] : []
                };

                await 让出主线程();
                if (controller.signal.aborted) {
                    throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
                }
                finalState = 计时同步队列步骤(
                    "queue.finalApplyResponseCommands",
                    () => deps.processResponseCommands(截取续跑增量命令(finalParsedResponse), mainCommandBaseState),
                    { commandCount: 获取响应命令数量(finalParsedResponse) }
                );
                // 经典流（不用 2.0 导演）此前不跑确定性世界池维护：世界演变模型即使回复，
                // 只要没写出可执行命令，群英/事件/史册就纹丝不动。与导演流对齐：
                // 最终状态落地后按当前游戏时间做到期结算/续段/归档，并写回世界状态。
                const 经典流维护 = 维护到期世界池(finalState.世界, 环境时间转标准串(finalState.环境) || currentGameTime);
                if (经典流维护.变更数量 > 0) {
                    finalState = { ...finalState, 世界: 经典流维护.world };
                    deps.设置世界?.(finalState.世界);
                }
                const repairedV1Turn = 自动补齐无房场所状态({
                    world: finalState.世界,
                    env: finalState.环境,
                    social: finalState.社交,
                    bodyText: (Array.isArray(displayAiData?.logs) ? displayAiData.logs : [])
                        .map((l: any) => (l?.text || '').trim())
                        .filter(Boolean)
                        .join('\n')
                });
                if (repairedV1Turn.repaired) {
                    finalState = {
                        ...finalState,
                        世界: repairedV1Turn.world,
                        环境: deps.规范化环境信息(repairedV1Turn.env)
                    };
                    deps.设置世界?.(finalState.世界);
                    deps.设置环境?.(finalState.环境);
                }
                const calibratedFinalStory = await 同步剧情小说分解时间校准({
                    previousStory: currentState.剧情,
                    nextStory: finalState.剧情,
                    currentGameTime: 环境时间转标准串(finalState.环境) || currentGameTime,
                    openingConfig: currentState.开局配置
                });
                finalState = {
                    ...finalState,
                    剧情: deps.规范化剧情状态(calibratedFinalStory, finalState.环境)
                };
                deps.设置剧情(finalState.剧情);
                finalDisplayResponse = {
                    ...finalDisplayResponse,
                    logs: displayAiData.logs || finalDisplayResponse.logs
                };

                const queuedAiMsg: 聊天记录结构 = {
                    ...newAiMsg,
                    structuredResponse: finalDisplayResponse
                };
                deps.设置历史记录(prev => {
                    const targetIndex = prev.findIndex(item => item.timestamp === aiTurnTimestamp && item.role === "assistant");
                    const fallbackIndex = targetIndex >= 0
                        ? targetIndex
                        : (() => {
                            for (let index = prev.length - 1; index >= 0; index -= 1) {
                                const item = prev[index];
                                if (item?.role === "assistant" && !item.structuredResponse) return index;
                            }
                            return -1;
                        })();
                    if (fallbackIndex < 0) return [...prev, { ...queuedAiMsg, autoScrollToTurnIcon: false, autoScrollToTurnStart: true }];
                    return prev.map((item, index) => {
                        if (index !== fallbackIndex) return item;

                        return {
                            ...item,
                            ...queuedAiMsg,
                            autoScrollToTurnIcon: false,
                            autoScrollToTurnStart: item.autoScrollToTurnStart === true || queuedAiMsg.autoScrollToTurnStart === true
                        };
                    });
                });

                const queuedNpcList = deps.提取新增NPC列表(socialBeforeMainCommands, finalState.社交);
                if (queuedNpcList.length > 0) {
                    deps.触发新增NPC自动生图(queuedNpcList);
                }
                deps.触发对白NPC头像补全(finalState.社交);
                deps.检查主角每回合生图(finalState.角色);

                if (回合结束自动存档已开启) {
                    // 优先用暂停续跑时抓到的最新历史（其中可能包含暂停期间追加的系统消息），
                    // 并把本回合 assistant 消息替换为合并了变量/规划结果的最终版本，避免重复或丢失。
                    const 构建续跑存档历史 = (): 聊天记录结构[] => {
                        const base = Array.isArray(续跑存档历史) ? [...续跑存档历史] : [...updatedDisplayHistory];
                        const targetIndex = base.findIndex((item) => (
                            item?.role === 'assistant' && Number(item?.timestamp) === Number(queuedAiMsg.timestamp)
                        ));
                        if (targetIndex >= 0) {
                            base[targetIndex] = queuedAiMsg;
                            return base;
                        }
                        return [...base, queuedAiMsg];
                    };
                    try {
                        const saved = await deps.performAutoSave({
                            history: 构建续跑存档历史(),
                            role: finalState.角色,
                            env: finalState.环境,
                            social: finalState.社交,
                            world: finalState.世界,
                            battle: finalState.战斗,
                            sect: finalState.玩家门派,
                            tasks: finalState.任务列表,
                            agreements: finalState.约定列表,
                            story: finalState.剧情,
                            storyPlan: finalState.剧情规划,
                            heroinePlan: finalState.女主剧情规划,
                            fandomStoryPlan: finalState.同人剧情规划,
                            fandomHeroinePlan: finalState.同人女主剧情规划,
                            memory: nextMemory,
                            ...(classic && currentState.导演圣经 ? { lastTurnDirectorBible: currentState.导演圣经 } : {}),
                            叙事平静值: 本回合更新后的叙事平静值 || undefined,
                            // 本回合已把暂存的场外对话吸收进正文/记忆，自动存档必须落盘“已清空”的状态，
                            // 否则存档会写回旧的暂存（currentState 仍是发起回合时的闭包快照），读档后重复注入一次。
                            // 暂停模式例外：暂停期间新开的场外对话属于下一轮，不能被本回合存档清掉。
                            场外对话: 续跑场外对话 ?? [],
                            场外交易暂存: 续跑交易暂存 ?? [],
                            场外战果暂存: 续跑战果暂存 ?? [],
                            force: true
                        });
                        const autoSaveId = Number(saved?.id);
                        const validAutoSaveId = Number.isSafeInteger(autoSaveId) && autoSaveId > 0
                            ? autoSaveId
                            : null;
                        if (validAutoSaveId !== null) {
                            本回合重Roll快照.关联自动存档ID = validAutoSaveId;
                        }
                        收束自动存档完成(validAutoSaveId);
                    } catch (autoSaveError) {
                        收束自动存档完成(null);
                        throw autoSaveError;
                    }
                }
            } catch (backgroundError: any) {
                收束自动存档完成(null);
                if (backgroundError?.name === "AbortError") {
                    const 队列取消文案 = 总预算到限错误
                        ? `${总预算到限错误.message}当前正文保留。`
                        : "后台队列已取消，当前正文保留。";
                    options?.onPolishProgress?.({
                        phase: "cancelled",
                        text: 队列取消文案
                    });
                    options?.onVariableGenerationProgress?.({
                        phase: "cancelled",
                        text: 队列取消文案
                    });
                    options?.onWorldEvolutionProgress?.({
                        phase: "cancelled",
                        text: 队列取消文案
                    });
                    options?.onPlanningProgress?.({
                        phase: "cancelled",
                        text: 队列取消文案
                    });
                    options?.onMapUpdateProgress?.({
                        phase: "cancelled",
                        text: 队列取消文案
                    });
                    recordDiagnosticLog('info', ['后台队列已取消', {
                        reason: backgroundError?.message || 'parent signal aborted'
                    }]);
                    return;
                }
                recordDiagnosticLog('error', ['后台队列执行失败', {
                    message: backgroundError?.message || '',
                    name: backgroundError?.name || typeof backgroundError,
                    stack: typeof backgroundError?.stack === 'string' ? backgroundError.stack : undefined
                }]);
                console.error("后台队列执行失败", backgroundError);
                options?.onPlanningProgress?.({
                    phase: "error",
                    text: backgroundError?.message || "后台队列执行失败"
                });
                options?.onMapUpdateProgress?.({
                    phase: "error",
                    text: backgroundError?.message || "后台队列执行失败"
                });
            } finally {
                收束自动存档完成(null);
                deps.set后台队列处理中(false);
                if (deps.abortControllerRef.current === controller) {
                    deps.abortControllerRef.current = null;
                }
            }
        };

        const 暂停阶段摘要 = 构建待执行阶段摘要({
            变量生成: 变量生成功能已启用(currentState.apiConfig) && 接口配置是否可用(获取变量计算接口配置(currentState.apiConfig)),
            动态世界: worldEvolutionSplitEnabled,
            规划分析: planningFeatureEnabled,
            地图更新: currentState.apiConfig?.功能模型占位?.地图生成功能启用 !== false
        });
        if (启用正文后暂停后续步骤 && 需要展示后续步骤入口(暂停阶段摘要) && deps.注册待继续后续步骤) {
            // 文章优化改写的仍是正文本身，属于「确认正文质量」的一环，放在暂停点之前跑，
            // 让玩家看到并确认的就是最终正文；变量/世界/规划/地图留到一键继续时再执行。
            try {
                const 暂停前优化阶段 = await 执行文章优化阶段(false);
                应用文章优化结果(暂停前优化阶段);
            } catch (暂停前优化错误: any) {
                if (暂停前优化错误?.name !== 'AbortError') throw 暂停前优化错误;
                // 玩家在文章优化期间点了停止：正文已经生成并计费，不能因为优化被取消就把整回合回滚，
                // 否则等于把玩家已经花掉的那次调用丢掉。这里只标记优化已取消，正文照常保留。
                options?.onPolishProgress?.({
                    phase: "cancelled",
                    text: "文章优化已取消，当前正文保留；后续步骤仍可在确认正文后继续。"
                });
            }
            文章优化已由暂停前执行 = true;
            // 继续时文章优化已经跑完，变量生成不再有并行对象，阶段文案也要跟着改。
            文章优化变量可并行 = false;
            // 正文命已经由 main.applyImmediateResponseCommands 应用到状态里，续跑只追加后续阶段的增量命令。
            续跑跳过命令数 = Array.isArray(responseForExecution.tavern_commands)
                ? responseForExecution.tavern_commands.length
                : 0;
            已注册暂停续跑 = true;
            deps.注册待继续后续步骤({
                阶段摘要: 暂停阶段摘要,
                放弃: () => 收束自动存档完成(null),
                回合标识: aiTurnTimestamp,
                执行: async () => {
                    // 省次数分节是暂停前基于旧状态生成的；玩家可能已经改过变量，
                    // 续跑时若继续复用其中的 set 命令会覆盖暂停期间的修改，因此强制走独立请求。
                    省次数分节 = {};
                    // 暂停期间玩家可能改过背包/装备/功法/社交，也可能追加过系统消息或场外对话。
                    // 续跑前用最新状态重建命令基态与存档快照，避免旧回合快照把暂停期间的改动写回去。
                    const 续跑快照 = deps.获取续跑状态快照?.() || null;
                    if (续跑快照?.命令基线) {
                        mainCommandBaseState = { ...mainCommandBaseState, ...续跑快照.命令基线 };
                    }
                    续跑存档历史 = Array.isArray(续跑快照?.历史) && 续跑快照!.历史!.length > 0
                        ? 续跑快照!.历史!
                        : null;
                    续跑场外对话 = Array.isArray(续跑快照?.场外对话) ? 续跑快照!.场外对话! : null;
                    续跑交易暂存 = Array.isArray(续跑快照?.场外交易暂存) ? 续跑快照!.场外交易暂存! : null;
                    续跑战果暂存 = Array.isArray(续跑快照?.场外战果暂存) ? 续跑快照!.场外战果暂存! : null;
                    // 不检查旧 signal：暂停前它只在「文章优化被玩家中止」时才会 abort，
                    // 那种场景正文仍然保留、也应该允许继续；真正的过期回合已由发送/重ROLL/读档主动清空 + 回合标识校验拦掉。
                    controller = new AbortController();
                    deps.abortControllerRef.current = controller;
                    deps.set后台队列处理中(true);
                    await 后台队列任务();
                }
            });
            return { attachedRecallPreview, pausedAfterStory: true };
        }

        deps.set后台队列处理中(true);
        后台队列已启动 = true;
        void 后台队列任务();
        return { attachedRecallPreview };
    } catch (error: any) {
        收束自动存档完成(null);
        清除总预算计时器();
        if (总预算到限错误 && error?.name === 'AbortError') {
            // 总预算到限不是玩家主动取消：换成预算错误走下方失败决策（保留草稿/重ROLL），不静默重试。
            error = 总预算到限错误;
        }
        if (error.name === 'AbortError') {
            const snapshot = deps.弹出重Roll快照();
            if (snapshot) {
                deps.回档到快照(snapshot);
            } else {
                deps.设置历史记录(historyBeforeSend);
                deps.应用并同步记忆系统(memBeforeSend);
            }
            recordDiagnosticLog('info', ['主剧情请求被用户取消', {
                draftTextLength: (latestStreamDraftText || '').length,
                gameTime: currentGameTime,
                hadSnapshot: !!snapshot
            }]);
            return { cancelled: true };
        }

        if (error instanceof textAIService.StoryResponseParseError || error?.name === 'StoryResponseParseError') {
            deps.应用并同步记忆系统(memBeforeSend);
            const parseErrorRaw = deps.提取解析失败原始信息(error);
            const parseErrorRawText = typeof error?.rawText === 'string' ? error.rawText : '';
            const preservedDraftHistory = 构建中断流式草稿历史({
                baseHistory: updatedDisplayHistory,
                draftText: latestStreamDraftText || parseErrorRawText,
                draftTimestamp: streamMarker,
                gameTime: currentGameTime,
                summary: parseErrorRaw,
                detailPrefix: '主剧情解析失败'
            });
            deps.设置历史记录(preservedDraftHistory || historyBeforeSend);
            const parseFailureGameConfig = 规范化游戏设置(currentState.gameConfig);
            const parseFailureApi = 获取主剧情接口配置(currentState.apiConfig);
            const parseErrorWithHint = 构建标签缺失补充提示({
                parseErrorDetail: parseErrorRaw,
                apiConfig: parseFailureApi
            });
            const parseErrorTitle = /叙事人称不符/.test([
                parseErrorRaw,
                error?.parseDetail,
                error?.message
            ].filter(Boolean).join('\n'))
                ? '叙事人称不符'
                : '标签结构不完整';
            recordAiParseFailureDiagnostic({
                stage: 'main_story',
                error,
                rawText: parseErrorRawText,
                apiConfig: parseFailureApi,
                streaming: isStreaming,
                validateTagCompleteness: parseFailureGameConfig.启用标签检测完整性 === true,
                enableTagRepair: parseFailureGameConfig.启用标签修复 !== false,
                requireActionOptionsTag: parseFailureGameConfig.启用行动选项 !== false,
                inputTokens: deps.估算消息Token(
                    Array.isArray(currentState.历史记录)
                        ? currentState.历史记录.map((item: any) => ({ role: item?.role, content: item?.content || item?.rawJson || '' }))
                        : [],
                    parseFailureApi?.model
                ),
                outputTokens: deps.估算AI输出Token(parseErrorRawText, parseFailureApi?.model),
                gameTime: currentGameTime
            });
            if (deps.游戏设置启用自动重试(规范化游戏设置(currentState.gameConfig))) {
                if (!preservedDraftHistory) {
                    deps.设置历史记录([...updatedDisplayHistory, {
                        role: 'system',
                        content: `[系统错误]: ${parseErrorRaw}`,
                        timestamp: Date.now()
                    }]);
                }
                return {
                    cancelled: true,
                    needRerollConfirm: true,
                    parseErrorMessage: parseErrorWithHint,
                    parseErrorDetail: parseErrorWithHint,
                    parseErrorRawText,
                    errorTitle: parseErrorTitle,
                    recoveryHint: '可直接手动补全缺失标签后恢复，或尝试自动修复恢复；如果不想保留这版内容，也可以直接重ROLL。'
                };
            }
            return {
                cancelled: true,
                needRerollConfirm: true,
                parseErrorMessage: parseErrorWithHint,
                parseErrorDetail: parseFailureGameConfig.启用标签协议失败自动回炉 === false
                    ? `${parseErrorWithHint}\n\n当前已关闭“标签协议失败自动回炉”。最佳选择是直接重ROLL；若想保留这版内容，可点“查看/编辑原文”后修复缺失标签再重解析。`
                    : parseErrorWithHint,
                parseErrorRawText,
                errorTitle: parseErrorTitle,
                recoveryHint: '可直接手动补全缺失标签后恢复，或尝试自动修复恢复；如果不想保留这版内容，也可以直接重ROLL。'
            };
        }

        if (error?.name === 'TimeoutError') {
            recordDiagnosticLog('warn', ['主剧情流式超时-外部兜底', {
                errorMessage: error?.message || '',
                draftTextLength: (latestStreamDraftText || '').length,
                gameTime: currentGameTime,
                stack: typeof error?.stack === 'string' ? error.stack : undefined
            }]);
        } else {
            recordDiagnosticLog('error', ['主剧情请求未预期错误', {
                message: error?.message || '',
                name: error?.name || typeof error,
                gameTime: currentGameTime,
                draftTextLength: (latestStreamDraftText || '').length,
                stack: typeof error?.stack === 'string' ? error.stack : undefined
            }]);
        }

        const detail = deps.格式化错误详情(error);
        const summary = typeof error?.message === 'string' && error.message.trim().length > 0
            ? error.message
            : (typeof error === 'string' ? error : '未知错误');
        const errorMsg: 聊天记录结构 = {
            role: 'system',
            content: `[系统错误]: ${summary}`,
            timestamp: Date.now()
        };
        const preservedDraftHistory = 构建中断流式草稿历史({
            baseHistory: updatedDisplayHistory,
            draftText: latestStreamDraftText,
            draftTimestamp: streamMarker,
            gameTime: currentGameTime,
            summary,
            detailPrefix: '主剧情请求失败'
        });
        const nextHistory = preservedDraftHistory || [...updatedDisplayHistory, errorMsg];
        deps.设置历史记录(nextHistory);
        if (preservedDraftHistory) {
            return {
                cancelled: true,
                needRerollConfirm: true,
                parseErrorMessage: summary,
                parseErrorDetail: `${summary}\n\n已保留上方流式正文草稿。你可以在下面直接补全草稿后恢复，也可以点“重ROLL”回到本回合开始前。`,
                parseErrorRawText: latestStreamDraftText,
                errorTitle: '主剧情已中断，草稿已保留',
                recoveryHint: '若这版草稿还有价值，可以直接在此补全文本、补齐标签后恢复；如果这版已经跑偏，直接重ROLL最安全。'
            };
        }
        return {
            cancelled: true,
            errorDetail: detail,
            errorTitle: '请求失败'
        };
    } finally {
        if (!后台队列已启动 && !已注册暂停续跑) {
            收束自动存档完成(null);
        }
        if (本次仍是最新前台回合() && deps.获取会话代次?.() === sendGeneration) deps.setLoading(false);
        if (!后台队列已启动 && deps.abortControllerRef.current === controller) {
            deps.abortControllerRef.current = null;
        }
        deps.recallAbortControllerRef.current = null;
    }
};
