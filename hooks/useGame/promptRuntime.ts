import {
    角色数据结构,
    聊天记录结构,
    提示词结构,
    游戏设置结构,
    OpeningConfig
} from '../../types';
import { 默认COT伪装历史消息提示词 } from '../../prompts/runtime/defaults';
import { 构建主剧情COT内容, 核心_思维链, 核心_思维链_同人版 } from '../../prompts/core/cot';
import {
    构建女主主COT内容,
    核心_思维链_女主规划版,
    核心_思维链_NTL女主规划版,
    核心_思维链_同人女主规划版,
    核心_思维链_同人NTL女主规划版
} from '../../prompts/core/cotHeroine';
import { 写作_防止说话 } from '../../prompts/writing/noControl';
import { 写作_冲突节奏 } from '../../prompts/writing/conflictPacing';
import { 构建主剧情叙事总约束 } from '../../prompts/runtime/storyStyles';
import { 核心_输出格式, 构建正文输出格式 } from '../../prompts/core/format';
import { 写作_防全知, 构建防全知协议 } from '../../prompts/writing/antiOmniscient';
import { 写作_风格, 经典参考文风 } from '../../prompts/writing/style';
import { 是否内置提示词原文 } from '../../utils/builtinPromptSync';
import { 获取酒馆预设顺序, 获取预设已分类正则脚本 } from '../../utils/tavernPreset';
import { 酒馆宏引擎 } from '../../utils/tavernMacroEngine';
import { 对世界书执行酒馆正则, 对用户输入执行酒馆正则 } from '../../utils/tavernRegexEngine';
import {
    系统提示词模板有效,
    获取主系统提示词,
    获取PostHistory提示词,
    使用Instruct模板格式化消息,
    使用Context模板构建故事字符串,
    获取ChatStart文本,
    使用Reasoning模板格式化,
    从文本解析推理块,
    替换模板宏,
    预设包含附加模板,
} from '../../utils/tavernTemplateEngine';
import type { Instruct格式化消息 } from '../../utils/tavernTemplateEngine';
import { 按功能开关过滤提示词内容 } from '../../utils/promptFeatureToggles';
import { 提取响应规划文本 } from './thinkingContext';
import { 提取最新历史剧情规划 } from './historyUtils';
import { 变量命令提示词ID集合 } from '../../prompts/runtime/promptOwnership';

type 消息角色 = 'system' | 'user' | 'assistant';
type 内部消息来源 = 'preset' | 'worldbook' | 'history' | 'latest_input' | 'persona'
    | 'sysprompt_main' | 'sysprompt_post_history' | 'context_story_string'
    | 'context_chat_start' | 'instruct_wrapped';

type 内部酒馆消息 = {
    role: 消息角色;
    content: string;
    source: 内部消息来源;
};

export type 酒馆消息 = {
    role: 消息角色;
    content: string;
};

export type 酒馆上下文结构 = {
    shortMemoryContext: string;
    contextPieces: {
        叙事约束提示词: string;
        worldPrompt: string;
        地图建筑状态: string;
        同人设定摘要: string;
        境界体系提示词: string;
        otherPrompts: string;
        难度设置提示词: string;
        叙事人称提示词: string;
        字数设置提示词: string;
        COT提示词: string;
        格式提示词: string;
        文风提示词: string;
        离场NPC档案: string;
        长期记忆: string;
        中期记忆: string;
        在场NPC档案: string;
        剧情安排: string;
        女主剧情规划状态: string;
        世界状态: string;
        环境状态: string;
        角色状态: string;
        战斗状态: string;
        门派状态: string;
        任务状态: string;
        约定状态: string;
    };
};

export type 运行时提示词构建结果 = {
    promptPool: 提示词结构[];
    selectedCotPromptIds: string[];
};

const COT_PROMPT_SOURCE_MAP: Record<string, 提示词结构> = {
    [核心_思维链.id]: 核心_思维链,
    [核心_思维链_同人版.id]: 核心_思维链_同人版,
    [核心_思维链_女主规划版.id]: 核心_思维链_女主规划版,
    [核心_思维链_NTL女主规划版.id]: 核心_思维链_NTL女主规划版,
    [核心_思维链_同人女主规划版.id]: 核心_思维链_同人女主规划版,
    [核心_思维链_同人NTL女主规划版.id]: 核心_思维链_同人NTL女主规划版
};

const COT_PROMPT_IDS = new Set(Object.keys(COT_PROMPT_SOURCE_MAP));
const 构建经典正文COT = (id: string): string => {
    const fandom = id.includes('_fandom');
    return id.includes('_heroine')
        ? 构建女主主COT内容({ classic: true, fandom, ntl: id.includes('_ntl_') })
        : 构建主剧情COT内容({ classic: true, fandom });
};

const 经典写作原文 = new Map<string, { current: string; classic: string }>([
    [写作_风格.id, { current: 写作_风格.内容, classic: 经典参考文风 }],
    [写作_防全知.id, { current: 写作_防全知.内容, classic: 构建防全知协议(true) }],
    [核心_输出格式.id, { current: 核心_输出格式.内容, classic: 构建正文输出格式(true) }]
]);

export const 选择经典写作提示词 = (item: 提示词结构): 提示词结构 => {
    const defaults = 经典写作原文.get(item.id);
    return defaults && 是否内置提示词原文(item, defaults.current)
        ? { ...item, 内容: defaults.classic }
        : item;
};

const 生理系统关键词正则 = /(饱腹|口渴|水分|饥饿|脱水)/;
const 修炼体系禁用时移除提示词ID = new Set(['core_realm', 'stat_kungfu', 'stat_cultivation']);
const 主剧情剥离提示词ID = new Set([
    'core_story',
    'core_heroine_plan',
    'core_heroine_plan_ntl',
    'core_heroine_plan_cot',
    'core_heroine_plan_cot_ntl',
    ...变量命令提示词ID集合
]);
const NoControl关联整行规则 = [
    /^\s*-\s*若同时存在\s*`?<NoControl>`?.*$/u,
    /^\s*-\s*复核\s*`?<NoControl>`?.*$/u,
    /^.*It never overrides NoControl,.*$/u
];
const 防抢话关键词正则 = /(NoControl|防止说话|防抢话|禁止代写|不得代写|不代写玩家|不替玩家|绝不控制|禁止控制玩家|不控制玩家|玩家的台词|玩家言行|代替玩家发言)/iu;

const 获取提示词源 = (promptPool: 提示词结构[], id: string, fallback: 提示词结构): 提示词结构 => {
    return promptPool.find((item) => item.id === id) || fallback;
};

const 替换或注入提示词 = (
    promptPool: 提示词结构[],
    prompt: 提示词结构,
    enabled: boolean
): 提示词结构[] => {
    const nextPrompt = { ...prompt, 启用: enabled };
    const exists = promptPool.some((item) => item.id === prompt.id);
    if (!exists) return [...promptPool, nextPrompt];
    return promptPool.map((item) => item.id === prompt.id ? { ...item, 启用: enabled } : item);
};

export const 剥离NoControl关联提示词 = (content: string): string => (
    (content || '')
        .split('\n')
        .filter((line) => !NoControl关联整行规则.some((rule) => rule.test(line)))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
);

const 剥离主剧情世界命令_COT = (content: string): string => {
    if (!content) return '';
    let out = content;
    out = out.replace(/\n\s*-\s*`(?:gameState\.)?世界`\s*/g, '\n');
    out = out.replace(/\n### 1\.5\)\s*世界动态演进预检[\s\S]*?(?=\n### 1\.6\))/g, '\n');
    out = out.replace(/\n\s*###\s*1\.5\)\s*世界动态演进预检[^\n]*/g, '\n');
    out = out.replace(/\n\s*-\s*世界动态[^\n]*/g, '\n');
    out = out.replace(/\n\s*-\s*结构化存储是否正确：`(?:gameState\.)?世界`[^\n]*/g, '\n');
    return out.replace(/\n{3,}/g, '\n\n').trim();
};

const 剥离主剧情世界命令_格式 = (content: string): string => {
    if (!content) return '';
    let out = content;
    out = out.replace(/\n□ 世界事件维护：[\s\S]*?(?=\n\n---)/g, '\n');
    out = out.replace(/\n\s*-\s*`(?:gameState\.)?世界[^\n]*/g, '\n');
    return out.replace(/\n{3,}/g, '\n\n').trim();
};

const 同人模式已启用 = (openingConfig?: OpeningConfig | null): boolean => {
    const title = typeof openingConfig?.同人融合?.作品名 === 'string'
        ? openingConfig.同人融合.作品名.trim()
        : '';
    return openingConfig?.同人融合?.enabled === true && title.length > 0;
};

const 选择剧情COT提示词ID = (
    config: 游戏设置结构,
    options?: { openingConfig?: OpeningConfig | null }
): string => {
    const heroineEnabled = options?.openingConfig?.启用女主剧情规划 !== undefined
        ? options.openingConfig.启用女主剧情规划 === true
        : config?.启用女主剧情规划 === true;
    const ntlEnabled = heroineEnabled && config?.剧情风格 === 'NTL后宫';
    const fandomEnabled = 同人模式已启用(options?.openingConfig);

    if (fandomEnabled && heroineEnabled) {
        return ntlEnabled
            ? 核心_思维链_同人NTL女主规划版.id
            : 核心_思维链_同人女主规划版.id;
    }
    if (fandomEnabled) {
        return 核心_思维链_同人版.id;
    }
    if (heroineEnabled) {
        return ntlEnabled
            ? 核心_思维链_NTL女主规划版.id
            : 核心_思维链_女主规划版.id;
    }
    return 核心_思维链.id;
};

const 提取AI身份名称 = (aiRoleDeclaration: string): string => {
    const source = typeof aiRoleDeclaration === 'string' ? aiRoleDeclaration : '';
    if (!source.trim()) return 'AI';
    const patterns = [
        /你是[“"'`]?([^”"'`\n]{1,80})[”"'`]?/u,
        /以[“"'`]?([^”"'`\n]{1,80})[”"'`]?的身份回复/u
    ];
    for (const pattern of patterns) {
        const matched = source.match(pattern);
        const candidate = matched?.[1]?.trim();
        if (candidate) return candidate;
    }
    return 'AI';
};

export const 构建COT伪装提示词 = (
    config: 游戏设置结构,
    aiRoleDeclaration?: string
): string => {
    const template = 默认COT伪装历史消息提示词.trim();
    const aiIdentity = 提取AI身份名称(aiRoleDeclaration || '');
    const withIdentity = template.replace(/<AI身份名称占位>/g, aiIdentity);
    if (config?.启用行动选项 !== false) {
        const baseLine = '好的，将以<正文></正文>包裹正文，<正文>前以<thinking>作为开头进行思考并以</thinking>闭合：';
        const actionRequiredLine = '好的，将以<正文></正文>包裹正文，并且本次会在<短期记忆>、<变量规划>、<剧情规划>等回合标签之后输出<行动选项></行动选项>，<正文>前以<thinking>作为开头进行思考并以</thinking>闭合：';
        return withIdentity.includes(baseLine)
            ? withIdentity.replace(baseLine, actionRequiredLine)
            : `${withIdentity}\n${actionRequiredLine}`;
    }
    return withIdentity;
};

export const 酒馆预设模式可用 = (config: 游戏设置结构): boolean => {
    if (config?.启用酒馆预设模式 !== true) return false;
    const preset = config?.酒馆预设;
    return Boolean(
        preset
        && Array.isArray(preset.prompts)
        && preset.prompts.length > 0
        && Array.isArray(preset.prompt_order)
        && preset.prompt_order.length > 0
    );
};

export const 规范化比较文本 = (text: string): string => (text || '').replace(/\s+/g, ' ').trim();

export const 酒馆预设包含防抢话 = (config?: Partial<游戏设置结构> | null): boolean => {
    if (!config?.酒馆预设 || !Array.isArray(config.酒馆预设.prompts)) return false;
    const preset = config.酒馆预设;
    const selectedOrder = 获取酒馆预设顺序(preset, config.酒馆预设角色ID);
    const enabledIds = new Set(
        (Array.isArray(selectedOrder?.order) ? selectedOrder.order : [])
            .filter((slot) => slot?.enabled !== false && typeof slot?.identifier === 'string')
            .map((slot) => String(slot.identifier).trim())
            .filter(Boolean)
    );
    return preset.prompts.some((prompt) => {
        const identifier = typeof prompt?.identifier === 'string' ? prompt.identifier.trim() : '';
        if (enabledIds.size > 0 && identifier && !enabledIds.has(identifier)) return false;
        const content = typeof prompt?.content === 'string' ? prompt.content : '';
        const name = typeof prompt?.name === 'string' ? prompt.name : '';
        return 防抢话关键词正则.test(`${identifier}\n${name}\n${content}`);
    });
};

const 从复合提示词中剥离子块 = (composed: string, block: string): string => {
    const source = typeof composed === 'string' ? composed : '';
    const target = typeof block === 'string' ? block : '';
    if (!source.trim() || !target.trim()) return source.trim();
    const normalizedTarget = 规范化比较文本(target);
    return source
        .split(/\n{2,}/)
        .map((item) => item.trim())
        .filter((item) => item && 规范化比较文本(item) !== normalizedTarget)
        .join('\n\n');
};

const 匹配酒馆格式占位符 = (content: string): boolean => (
    /\{\{\s*格式\s*\}\}/i.test(typeof content === 'string' ? content : '')
    || /\{\{\s*format\s*\}\}/i.test(typeof content === 'string' ? content : '')
);

const 匹配酒馆COT占位符 = (content: string): boolean => (
    /\{\{\s*cot\s*\}\}/i.test(typeof content === 'string' ? content : '')
);

const 构建酒馆动态状态后缀 = (
    contextPieces: 酒馆上下文结构['contextPieces'],
    shortMemoryContext: string,
    storyAppend: string,
    latestPlanAppend = ''
): string => [
    latestPlanAppend,
    contextPieces.离场NPC档案,
    contextPieces.剧情安排,
    storyAppend,
    contextPieces.在场NPC档案,
    contextPieces.女主剧情规划状态,
    contextPieces.世界状态,
    contextPieces.环境状态,
    contextPieces.角色状态,
    contextPieces.战斗状态,
    contextPieces.门派状态,
    contextPieces.任务状态,
    contextPieces.约定状态,
    shortMemoryContext
]
    .filter((item) => (item || '').trim().length > 0)
    .join('\n\n');

const 构建酒馆世界书文本 = (
    contextPieces: 酒馆上下文结构['contextPieces'],
    shortMemoryContext: string,
    options?: {
        包含COT提示词?: boolean;
        其他提示词覆盖?: string;
        COT提示词覆盖?: string;
        剧情安排后附加文本?: string;
        接管原版叙事指令?: boolean;
        仅静态部分?: boolean;
        经典叙事?: boolean;
    }
): string => {
    const otherPrompts = typeof options?.其他提示词覆盖 === 'string'
        ? options.其他提示词覆盖
        : contextPieces.otherPrompts;
    const includeCot = options?.包含COT提示词 !== false;
    const cotPrompt = typeof options?.COT提示词覆盖 === 'string' && options.COT提示词覆盖.trim()
        ? options.COT提示词覆盖.trim()
        : contextPieces.COT提示词;
    const storyAppend = typeof options?.剧情安排后附加文本 === 'string'
        ? options.剧情安排后附加文本.trim()
        : '';
    const staticParts = [
        构建主剧情叙事总约束(options?.经典叙事 === true),
        contextPieces.叙事约束提示词,
        contextPieces.worldPrompt,
        contextPieces.地图建筑状态,
        contextPieces.同人设定摘要,
        contextPieces.境界体系提示词,
        options?.仅静态部分 === true ? '' : contextPieces.离场NPC档案,
        otherPrompts,
        (options?.接管原版叙事指令 === true) ? '' : contextPieces.难度设置提示词,
        (options?.接管原版叙事指令 === true) ? '' : contextPieces.叙事人称提示词,
        (options?.接管原版叙事指令 === true) ? '' : contextPieces.字数设置提示词,
        contextPieces.长期记忆,
        contextPieces.中期记忆,
        ...(options?.仅静态部分 === true
            ? [includeCot ? cotPrompt : '']
            : [
                contextPieces.剧情安排,
                storyAppend,
                contextPieces.在场NPC档案,
                contextPieces.女主剧情规划状态,
                contextPieces.世界状态,
                contextPieces.环境状态,
                contextPieces.角色状态,
                contextPieces.战斗状态,
                contextPieces.门派状态,
                contextPieces.任务状态,
                contextPieces.约定状态,
                shortMemoryContext,
                includeCot ? cotPrompt : ''
            ])
    ];
    return staticParts
        .filter((item) => (item || '').trim().length > 0)
        .join('\n\n');
};

const 酒馆占位历史标题集合 = new Set(['Structured Response', 'Opening Story']);

const 序列化酒馆正文行 = (sender: unknown, text: unknown): string => {
    const normalizedSender = typeof sender === 'string' ? sender.trim() : '';
    const normalizedText = typeof text === 'string' ? text : '';
    if (!normalizedSender) return normalizedText;
    const normalizedTag = /^【[^】]+】$/.test(normalizedSender)
        ? normalizedSender
        : `【${normalizedSender}】`;
    return `${normalizedTag}${normalizedText}`;
};

const 提取酒馆聊天记录内容 = (
    item: 聊天记录结构,
    options?: { includePlan?: boolean }
): string => {
    const timePrefix = item?.gameTime ? `【${item.gameTime}】\n` : '';
    if (item?.role === 'user') {
        const userText = typeof item?.content === 'string' ? item.content.trim() : '';
        return userText ? `${timePrefix}玩家：${userText}` : '';
    }

    if (item?.role === 'assistant' && item?.structuredResponse) {
        const bodyLogs = Array.isArray(item.structuredResponse?.body_original_logs)
            ? item.structuredResponse.body_original_logs
            : [];
        const normalizedLogs = bodyLogs.length > 0
            ? bodyLogs
            : (Array.isArray(item.structuredResponse?.logs) ? item.structuredResponse.logs : []);
        const reconstructed = normalizedLogs
            .map((log: any) => 序列化酒馆正文行(log?.sender, log?.text))
            .filter((line) => line.trim().length > 0)
            .join('\n')
            .trim();
        const planText = options?.includePlan === true
            ? 提取响应规划文本(item.structuredResponse)
            : '';
        const sections = [
            reconstructed,
            planText ? `【上回合AI剧情规划】\n<剧情规划>\n${planText}\n</剧情规划>` : ''
        ].filter((section) => section.trim().length > 0);
        if (sections.length > 0) return `${timePrefix}${sections.join('\n')}`.trim();
    }

    const rawContent = typeof item?.content === 'string' ? item.content.trim() : '';
    if (!rawContent || 酒馆占位历史标题集合.has(rawContent)) return '';
    return `${timePrefix}${rawContent}`.trim();
};

const 构建酒馆聊天历史消息 = (
    chatHistory: 聊天记录结构[],
    options?: { includeLastPlan?: boolean }
): Array<{ role: 'user' | 'assistant'; content: string }> => {
    const history = Array.isArray(chatHistory) ? chatHistory : [];
    const includeLastPlan = options?.includeLastPlan !== false;
    const lastPlannableIndex = includeLastPlan
        ? history.reduce((lastIndex, item, index) => (
            item?.role === 'assistant' && item?.structuredResponse ? index : lastIndex
        ), -1)
        : -1;
    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

    history.forEach((item, index) => {
        if (item?.role !== 'user' && item?.role !== 'assistant') return;
        const content = 提取酒馆聊天记录内容(item, {
            includePlan: index === lastPlannableIndex
        });
        if (!content.length) return;
        messages.push({
            role: item.role as 'user' | 'assistant',
            content
        });
    });

    return messages;
};

const 提取玩家身份 = (
    playerRole?: 角色数据结构 | null,
    options?: { includeRealm?: boolean }
): string => {
    if (!playerRole) return '';
    const title = typeof playerRole?.称号 === 'string' ? playerRole.称号.trim() : '';
    const realm = options?.includeRealm === false
        ? ''
        : (typeof playerRole?.境界 === 'string' ? playerRole.境界.trim() : '');
    const sect = typeof playerRole?.门派职位 === 'string' ? playerRole.门派职位.trim() : '';
    return [title, realm, sect].filter(Boolean).join(' / ');
};

const 构建玩家设定文本 = (params: {
    playerName?: string;
    playerAge?: string;
    playerBirthday?: string;
    playerAppearance?: string;
    playerIdentity?: string;
}): string => {
    const playerName = (params.playerName || '').trim();
    const ageBirthday = (() => {
        const age = (params.playerAge || '').trim();
        const birthday = (params.playerBirthday || '').trim();
        if (age && birthday) return `${age}岁，生于${birthday}`;
        if (age) return `${age}岁`;
        if (birthday) return `生于${birthday}`;
        return '';
    })();
    return [
        playerName ? `姓名：${playerName}` : '',
        ageBirthday,
        (params.playerAppearance || '').trim() ? `外貌：${params.playerAppearance?.trim()}` : '',
        (params.playerIdentity || '').trim() ? `身份：${params.playerIdentity?.trim()}` : ''
    ]
        .filter(Boolean)
        .join('\n')
        .trim();
};

const 替换酒馆预设变量 = (params: {
    content: string;
    latestUserInput: string;
    playerName?: string;
    charCardDescription?: string;
    cotPrompt?: string;
    formatPrompt?: string;
    引擎?: 酒馆宏引擎;
}): { content: string; usedLatestInput: boolean } => {
    const source = typeof params.content === 'string' ? params.content : '';
    const latestUserInput = (params.latestUserInput || '').trim();
    const playerName = (params.playerName || '').trim();
    const charCardDescription = (params.charCardDescription || '').trim();
    const cotPrompt = (params.cotPrompt || '').trim();
    const formatPrompt = (params.formatPrompt || '').trim();

    let usedLatestInput = false;
    const inputPatterns = [
        /\{\{\s*userinput\s*\}\}/gi,
        /\{\{\s*input\s*\}\}/gi,
        /\{\{\s*lastinput\s*\}\}/gi,
        /<\s*userinput\s*>/gi,
        /<\s*user_input\s*>/gi,
        /<\s*input\s*>/gi
    ];

    let resolved = params.引擎 ? params.引擎.求值(source) : source;
    if (/\{\{\s*(input|userinput|lastinput|lastusermessage)\s*\}\}/i.test(source)) usedLatestInput = true;
    inputPatterns.forEach((pattern) => {
        if (pattern.test(resolved)) {
            usedLatestInput = true;
            resolved = resolved.replace(pattern, latestUserInput);
        }
    });

    if (playerName) {
        resolved = resolved.replace(/\{\{\s*user\s*\}\}/gi, playerName);
    }
    resolved = resolved.replace(/\{\{\s*char\s*\}\}/gi, charCardDescription);
    resolved = resolved.replace(/<\s*charname\s*>/gi, charCardDescription);
    resolved = resolved.replace(/\{\{\s*cot\s*\}\}/gi, cotPrompt);
    resolved = resolved.replace(/\{\{\s*格式\s*\}\}/gi, formatPrompt);
    resolved = resolved.replace(/\{\{\s*format\s*\}\}/gi, formatPrompt);

    return {
        content: resolved.trim(),
        usedLatestInput
    };
};

const 应用酒馆消息后处理 = (
    messages: 内部酒馆消息[],
    mode: NonNullable<游戏设置结构['酒馆提示词后处理']>
): 酒馆消息[] => {
    const mapped = messages.map<酒馆消息>((item) => {
        if (mode === '严格') {
            if (item.source === 'history' || item.source === 'latest_input') {
                return { role: item.role, content: item.content };
            }
            return { role: 'system', content: item.content };
        }
        if (mode === '半严格') {
            if (item.source === 'history' || item.source === 'latest_input') {
                return { role: item.role, content: item.content };
            }
            return {
                role: item.role === 'assistant' ? 'user' : item.role,
                content: item.content
            };
        }
        if (mode === '单一用户') {
            if (item.source === 'history' || item.source === 'latest_input') {
                return { role: item.role, content: item.content };
            }
            return {
                role: item.role === 'system' ? 'system' : 'user',
                content: item.content
            };
        }
        return { role: item.role, content: item.content };
    });

    const merged: 酒馆消息[] = [];
    mapped.forEach((item) => {
        const trimmed = (item.content || '').trim();
        if (!trimmed) return;
        const last = merged[merged.length - 1];
        if (last && last.role === item.role) {
            last.content = `${last.content}\n\n${trimmed}`.trim();
            return;
        }
        merged.push({ role: item.role, content: trimmed });
    });
    return merged;
};

/**
 * Instruct 模板后处理：当预设包含 instruct 模板时，
 * 将内部消息列表转换为带序列包装的纯文本消息列表。
 *
 * 行为对齐 SillyTavern formatInstructModeChat:
 * - 用 input_sequence / output_sequence / system_sequence 包装消息
 * - 支持 names_behavior (force/surround/none)
 * - 支持 first/last 序列
 * - 支持 system_same_as_user
 * - 合并连续同角色消息后，再用 instruct 序列包装
 */
const 应用Instruct模板后处理 = (
    messages: 内部酒馆消息[],
    instruct: import('../../models/system').Instruct模板结构,
    options: {
        playerName?: string;
        charName?: string;
        后处理模式: NonNullable<游戏设置结构['酒馆提示词后处理']>;
    }
): 酒馆消息[] => {
    // 1. 先应用基础后处理（角色映射和合并）
    const baseMessages = 应用酒馆消息后处理(messages, options.后处理模式);

    // 2. 如果 instruct 的 input_sequence 和 output_sequence 都为空，
    // 则 instruct 模板实际不生效，直接返回基础消息
    const hasInputSeq = Boolean((instruct.input_sequence || '').trim());
    const hasOutputSeq = Boolean((instruct.output_sequence || '').trim());
    const hasSystemSeq = Boolean((instruct.system_sequence || '').trim());
    if (!hasInputSeq && !hasOutputSeq && !hasSystemSeq) {
        return baseMessages;
    }

    // 3. 将合并后的消息转换为 Instruct 格式化消息
    const instructMessages: Instruct格式化消息[] = baseMessages.map((msg, idx, arr) => {
        // 判断首末位置
        const isFirstUser = msg.role === 'user'
            && !arr.slice(0, idx).some((m) => m.role === 'user');
        const isLastUser = msg.role === 'user'
            && !arr.slice(idx + 1).some((m) => m.role === 'user');
        const isLastAssistant = msg.role === 'assistant'
            && !arr.slice(idx + 1).some((m) => m.role === 'assistant');

        return {
            role: msg.role as 'system' | 'user' | 'assistant',
            content: msg.content,
            senderName: msg.role === 'user' ? options.playerName : options.charName,
            isFirstUser,
            isLastUser,
            isLastAssistant,
        };
    });

    // 4. 使用 instruct 模板格式化
    const formattedLines = 使用Instruct模板格式化消息({
        messages: instructMessages,
        instruct,
        vars: {
            userName: options.playerName || '',
            charName: options.charName || '',
        },
    });

    // 5. Instruct 模式输出为单条文本列表，每条一个角色片段
    // 将所有行合并为一个 system 消息（Instruct 模式通常用于补全式 API）
    // 但保留角色切换边界：相邻同 role 行合并，角色切换时分割
    const result: 酒馆消息[] = [];
    let currentRole: 消息角色 | null = null;
    let currentParts: string[] = [];

    // [修复] 角色按 baseMessages 的原始 role 逐条对应，不再靠行首序列猜测。
    // 猜测法有两个实测坑（vitest 诊断脚本 R5/R6 复现）：
    //   ① last_input_sequence 与 input_sequence 不一致时（Mistral/Llama3 变体常见），
    //      最后的用户输入行不以 input_sequence 开头 → 兜底标成 system，
    //      请求以 system 消息结尾，部分上游（Gemini 桥接/中转）直接返回空内容；
    //   ② system_same_as_user=true 时 system 行与 user 行共用 input_sequence，
    //      先命中 user 分支，system 消息被错标成 user。
    // baseMessages 已过滤空 content，与 formattedLines 一一对应（空行跳过不影响索引语义：
    // 空行对应的消息不存在）。
    let baseIndex = 0;
    formattedLines.forEach((line) => {
        if (!line.trim()) return;
        const 原始消息 = baseMessages[baseIndex];
        baseIndex += 1;
        const detectedRole: 消息角色 = 原始消息?.role === 'assistant'
            ? 'assistant'
            : (原始消息?.role === 'user' ? 'user' : 'system');

        if (currentRole !== null && currentRole !== detectedRole) {
            // 角色切换，flush
            if (currentParts.length > 0) {
                result.push({ role: currentRole, content: currentParts.join('\n') });
            }
            currentParts = [];
        }
        currentRole = detectedRole;
        currentParts.push(line.trim());
    });

    // flush 最后一段
    if (currentRole !== null && currentParts.length > 0) {
        result.push({ role: currentRole, content: currentParts.join('\n') });
    }

    return result;
};

export const 构建运行时提示词池 = (
    promptPool: 提示词结构[],
    config: 游戏设置结构,
    options?: {
        启用世界演变分流?: boolean;
        openingConfig?: OpeningConfig | null;
        强制剧情COT提示词ID?: string;
    }
): 运行时提示词构建结果 => {
    const selectedCotPromptId = typeof options?.强制剧情COT提示词ID === 'string' && options.强制剧情COT提示词ID.trim()
        ? options.强制剧情COT提示词ID.trim()
        : 选择剧情COT提示词ID(config, {
            openingConfig: options?.openingConfig
        });
    const selectedCotPrompt = 获取提示词源(
        promptPool,
        selectedCotPromptId,
        COT_PROMPT_SOURCE_MAP[selectedCotPromptId]
    );

    const classic = config.启用2_0剧情引擎 === false;
    const cotDefault = COT_PROMPT_SOURCE_MAP[selectedCotPromptId];
    const useClassicCot = classic && cotDefault && 是否内置提示词原文(selectedCotPrompt, cotDefault.内容);
    const selectedCotEnabled = !classic || selectedCotPrompt.启用 !== false
        // 未配置的变体默认由题材/女主开关选中。
        || (selectedCotPrompt === cotDefault && cotDefault.启用 === false);
    let effectivePromptPool = promptPool.filter((item) => !COT_PROMPT_IDS.has(item.id));
    if (classic) effectivePromptPool = effectivePromptPool.map(选择经典写作提示词);
    effectivePromptPool = [...effectivePromptPool, {
        ...selectedCotPrompt,
        内容: useClassicCot ? 构建经典正文COT(selectedCotPromptId) : selectedCotPrompt.内容,
        启用: selectedCotEnabled
    }];
    const shouldInjectNoControl = config.启用防止说话 !== false
        && !(酒馆预设模式可用(config) && 酒馆预设包含防抢话(config));
    effectivePromptPool = 替换或注入提示词(
        effectivePromptPool,
        获取提示词源(promptPool, 写作_防止说话.id, 写作_防止说话),
        shouldInjectNoControl
    );

    // 冲突节奏约束对所有难度档生效：旧存档的提示词池没有该条目时自动补注；
    // 玩家池里已有该条目时保留其内容与启用状态（尊重玩家手动关闭/修改）
    if (!effectivePromptPool.some((item) => item.id === 写作_冲突节奏.id)) {
        effectivePromptPool = [...effectivePromptPool, { ...写作_冲突节奏 }];
    }

    if (config.启用防止说话 === false) {
        effectivePromptPool = effectivePromptPool.map((item) => (
            typeof item?.内容 === 'string'
                ? { ...item, 内容: 剥离NoControl关联提示词(item.内容) }
                : item
        ));
    }

    if (config.启用饱腹口渴系统 === false) {
        effectivePromptPool = effectivePromptPool
            .filter((item) => !item.id.startsWith('diff_phys_'))
            .map((item) => {
                const content = typeof item.内容 === 'string' ? item.内容 : '';
                if (!生理系统关键词正则.test(content)) return item;
                const trimmed = content
                    .split('\n')
                    .filter((line) => !生理系统关键词正则.test(line))
                    .join('\n')
                    .replace(/\n{3,}/g, '\n\n')
                    .trim();
                return { ...item, 内容: trimmed };
            });
    }

    if (config.启用修炼体系 === false) {
        effectivePromptPool = effectivePromptPool.filter((item) => !修炼体系禁用时移除提示词ID.has(item.id));
    }

    effectivePromptPool = effectivePromptPool.map((item) => (
        typeof item?.内容 === 'string'
            ? { ...item, 内容: 按功能开关过滤提示词内容(item.内容, config) }
            : item
    ));

    effectivePromptPool = effectivePromptPool.filter((item) => !主剧情剥离提示词ID.has(item.id));

    if (options?.启用世界演变分流 === true) {
        effectivePromptPool = effectivePromptPool
            .filter((item) => item.id !== 'stat_world_evo')
            .map((item) => {
                if (COT_PROMPT_IDS.has(item.id)) {
                    return {
                        ...item,
                        内容: 剥离主剧情世界命令_COT(item.内容)
                    };
                }
                if (item.id === 'core_format') {
                    return {
                        ...item,
                        内容: 剥离主剧情世界命令_格式(item.内容)
                    };
                }
                if (item.id === 'core_rules') {
                    return {
                        ...item,
                        内容: (item.内容 || '').replace(/\n\s*-\s*`gameState\.世界`\s*/g, '\n')
                    };
                }
                return item;
            });
    }

    return {
        promptPool: effectivePromptPool,
        selectedCotPromptIds: [selectedCotPromptId]
    };
};

export const 构建酒馆预设消息链 = (params: {
    config: 游戏设置结构;
    context: 酒馆上下文结构;
    chatHistory: 聊天记录结构[];
    latestUserInput: string;
    playerName?: string;
    playerRole?: 角色数据结构 | null;
    overrideCotPrompt?: string;
    overrideStoryAppendPrompt?: string;
    worldbookExtraTexts?: string[];
}): 酒馆消息[] => {
    const preset = params.config?.酒馆预设 || null;
    const selectedOrder = 获取酒馆预设顺序(preset, params.config?.酒馆预设角色ID);
    if (!preset || !selectedOrder) return [];

    const promptMap = new Map(
        (Array.isArray(preset.prompts) ? preset.prompts : [])
            .map((item) => [item.identifier, item] as const)
    );
    const enabledOrderSlots = (Array.isArray(selectedOrder.order) ? selectedOrder.order : [])
        .filter((slot) => Boolean(slot) && slot.enabled !== false);
    const useFormatVariableInjection = enabledOrderSlots.some((slot) => {
        const identifier = typeof slot.identifier === 'string' ? slot.identifier.trim() : '';
        if (!identifier) return false;
        const prompt = promptMap.get(identifier);
        const rawContent = typeof prompt?.content === 'string' ? prompt.content : '';
        return 匹配酒馆格式占位符(rawContent);
    });
    // 预设是否主动引用 {{cot}} 占位符：引用则保留项目 COT（含时间/地点等数据完整性硬规则），
    // 未引用（如 izumi-0623/双人成行 自带完整思维链）则完全接管，不注入原版 COT。
    const useCotVariableInjection = enabledOrderSlots.some((slot) => {
        const identifier = typeof slot.identifier === 'string' ? slot.identifier.trim() : '';
        if (!identifier) return false;
        const prompt = promptMap.get(identifier);
        const rawContent = typeof prompt?.content === 'string' ? prompt.content : '';
        return 匹配酒馆COT占位符(rawContent);
    });
    const resolvedCotPrompt = typeof params.overrideCotPrompt === 'string' && params.overrideCotPrompt.trim()
        ? params.overrideCotPrompt.trim()
        : params.context.contextPieces.COT提示词;
    const keepBuiltinStyle = params.config?.酒馆预设保留内置文风 === true;
    const classic = params.config.启用2_0剧情引擎 === false;
    const builtinStyle = params.context.contextPieces.文风提示词?.trim();
    // 经典参考文风跨多个段落，在酒馆格式处理拆分段落前按原文移除。
    const otherPrompts = classic && !keepBuiltinStyle && builtinStyle
        ? params.context.contextPieces.otherPrompts.replace(builtinStyle, '').trim()
        : params.context.contextPieces.otherPrompts;
    const otherPromptsAfterFormat = useFormatVariableInjection
        ? 从复合提示词中剥离子块(
            otherPrompts,
            params.context.contextPieces.格式提示词
        )
        : otherPrompts;
    const worldbookOtherPrompts = (!classic && !keepBuiltinStyle && builtinStyle)
        ? 从复合提示词中剥离子块(otherPromptsAfterFormat, builtinStyle)
        : otherPromptsAfterFormat;
    const prefixCacheEnabled = params.config?.启用前缀缓存优化 === true;
    const worldbookText = 构建酒馆世界书文本(
        params.context.contextPieces,
        params.context.shortMemoryContext,
        {
            包含COT提示词: useCotVariableInjection,
            其他提示词覆盖: worldbookOtherPrompts,
            COT提示词覆盖: resolvedCotPrompt,
            剧情安排后附加文本: params.overrideStoryAppendPrompt,
            接管原版叙事指令: true,
            仅静态部分: prefixCacheEnabled,
            经典叙事: classic
        }
    );
    const dynamicTurnStateRaw = prefixCacheEnabled
        ? 构建酒馆动态状态后缀(
            params.context.contextPieces,
            params.context.shortMemoryContext,
            typeof params.overrideStoryAppendPrompt === 'string' ? params.overrideStoryAppendPrompt.trim() : '',
            提取最新历史剧情规划(params.chatHistory)
        )
        : '';
    const combinedWorldbookText = [
        worldbookText,
        ...(Array.isArray(params.worldbookExtraTexts) ? params.worldbookExtraTexts : [])
            .map((item) => (typeof item === 'string' ? item.trim() : ''))
            .filter(Boolean)
    ]
        .filter(Boolean)
        .join('\n\n')
        .trim();

    // ─── 酒馆正则引擎：对世界书内容和用户输入执行安全的正则替换 ───
    const classifiedRegexScripts = 获取预设已分类正则脚本(preset);
    const regexEnabledWorldbookText = classifiedRegexScripts.length > 0
        ? 对世界书执行酒馆正则(combinedWorldbookText, preset.extensions as Record<string, unknown> | undefined)
        : combinedWorldbookText;
    const regexEnabledDynamicStateText = dynamicTurnStateRaw
        ? (classifiedRegexScripts.length > 0
            ? 对世界书执行酒馆正则(dynamicTurnStateRaw, preset.extensions as Record<string, unknown> | undefined)
            : dynamicTurnStateRaw)
        : '';

    const historyMessages = 构建酒馆聊天历史消息(params.chatHistory, {
        includeLastPlan: !prefixCacheEnabled
    });
    const rawLatestInput = (params.latestUserInput || '').trim();
    const regexEnabledLatestInput = classifiedRegexScripts.length > 0 && rawLatestInput
        ? 对用户输入执行酒馆正则(rawLatestInput, preset.extensions as Record<string, unknown> | undefined)
        : rawLatestInput;
    const latestInput = regexEnabledLatestInput;
    const playerName = (params.playerName || '').trim();
    const playerRole = params.playerRole || null;
    const playerAge = typeof playerRole?.年龄 === 'number' && Number.isFinite(playerRole.年龄)
        ? String(Math.max(0, Math.floor(playerRole.年龄)))
        : '';
    const playerBirthday = typeof playerRole?.出生日期 === 'string' ? playerRole.出生日期.trim() : '';
    const playerAppearance = typeof playerRole?.外貌 === 'string' ? playerRole.外貌.trim() : '';
    const playerIdentity = 提取玩家身份(playerRole, {
        includeRealm: params.config?.启用修炼体系 !== false
    });
    const playerProfile = 构建玩家设定文本({
        playerName,
        playerAge,
        playerBirthday,
        playerAppearance,
        playerIdentity
    });
    const charCardDescription = typeof params.config?.酒馆角色卡描述 === 'string'
        ? params.config.酒馆角色卡描述
        : '';
    // ─── 模板系统：提取 Instruct / Context / Sysprompt / Reasoning ───
    const instruct = preset.instruct || null;
    const contextTemplate = preset.context || null;
    const sysprompt = preset.sysprompt || null;
    const reasoningTemplate = preset.reasoning || null;
    const hasInstruct = Boolean(instruct);
    const hasSysprompt = 系统提示词模板有效(sysprompt);
    const hasContext = Boolean(contextTemplate);
    const hasReasoning = Boolean(reasoningTemplate?.prefix && reasoningTemplate?.suffix);

    // ─── 酒馆宏引擎：同一实例按提示词顺序共享变量表 ───
    const 宏引擎 = new 酒馆宏引擎({
        user: playerName,
        char: charCardDescription,
        input: latestInput,
        lastUserMessage: latestInput,
        lastCharMessage: [...historyMessages].reverse().find((m) => m.role === 'assistant')?.content || '',
        lastChatMessage: historyMessages[historyMessages.length - 1]?.content || latestInput,
        cot: resolvedCotPrompt,
        format: params.context.contextPieces.格式提示词,
        scenario: params.context.contextPieces.worldPrompt || '',
        personality: charCardDescription,
        description: charCardDescription,
        persona: playerProfile,
    });
    const 宏求值 = (text: string): string => (text ? 宏引擎.求值(text) : text);

    // ─── Sysprompt: 主系统提示词和 post_history ───
    const syspromptMain = hasSysprompt ? 宏求值(获取主系统提示词(sysprompt)) : '';
    const syspromptPostHistory = hasSysprompt ? 宏求值(获取PostHistory提示词(sysprompt)) : '';

    // ─── Context Template: 故事字符串与 chat_start ───
    let contextStoryString = '';
    let contextChatStart = '';
    if (hasContext && contextTemplate) {
        contextStoryString = 宏求值(使用Context模板构建故事字符串({
            context: contextTemplate,
            vars: {
                persona: playerProfile || '',
                charDescription: charCardDescription,
                worldInfoBefore: regexEnabledWorldbookText,
                userName: playerName,
                charName: charCardDescription,
            },
        }));
        contextChatStart = 宏求值(获取ChatStart文本(contextTemplate));
    }

    // ─── Reasoning: 解析历史消息中可能存在的推理块 ───
    const resolveHistoryReasoning = (msg: { role: string; content: string }): { role: string; content: string; reasoning?: string } => {
        if (!hasReasoning || msg.role !== 'assistant') return msg;
        const parsed = 从文本解析推理块({
            text: msg.content,
            template: reasoningTemplate,
            strict: false,
        });
        if (!parsed) return msg;
        // 将推理块合并回文本（用模板格式包装）
        const { formatted } = 使用Reasoning模板格式化({
            reasoning: parsed.reasoning,
            content: parsed.content,
            template: reasoningTemplate,
            vars: { userName: playerName, charName: charCardDescription },
        });
        return { role: msg.role, content: formatted, reasoning: parsed.reasoning };
    };
    const historyWithReasoning = historyMessages.map(resolveHistoryReasoning);

    const 历史已包含最新输入 = (): boolean => {
        if (!latestInput) return false;
        for (let i = historyMessages.length - 1; i >= 0; i -= 1) {
            const item = historyMessages[i];
            if (item.role !== 'user') continue;
            return (item.content || '').trim() === latestInput;
        }
        return false;
    };
    const messages: 内部酒馆消息[] = [];
    /** 绝对深度注入项：injection_position=1 的提示词需在 chatHistory 之后按深度插入 */
    const absoluteInjectionItems: Array<{
        role: 消息角色;
        content: string;
        depth: number;
        order: number;
    }> = [];
    let worldbookInjected = false;
    let chatHistoryInjected = false;
    let latestInputInjected = false;
    let syspromptMainInjected = false;
    let syspromptPostHistoryInjected = false;
    let contextStoryStringInjected = false;
    let contextChatStartInjected = false;

    enabledOrderSlots.forEach((slot) => {
        const identifier = typeof slot.identifier === 'string' ? slot.identifier.trim() : '';
        if (!identifier) return;

        // ─── Sysprompt 'main' 标识符：用 sysprompt.content 替代 ───
        if (identifier === 'main' || identifier === 'system_prompt' || identifier === 'sysprompt') {
            if (hasSysprompt && syspromptMain) {
                messages.push({ role: 'system', content: syspromptMain, source: 'sysprompt_main' });
                syspromptMainInjected = true;
                return;
            }
            // 无 sysprompt 模板 → 使用预设中的内容
            const prompt = promptMap.get(identifier);
            const rawContent = typeof prompt?.content === 'string' ? prompt.content : '';
            const resolved = 替换酒馆预设变量({
                content: rawContent,
                latestUserInput: latestInput,
                playerName,
                charCardDescription,
                cotPrompt: resolvedCotPrompt,
                formatPrompt: params.context.contextPieces.格式提示词,
                引擎: 宏引擎
            });
            const content = resolved.content;
            if (content) {
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content, source: 'preset' });
            }
            return;
        }

        // ─── Sysprompt 'jailbreak' / 'post_history' 标识符：用 sysprompt.post_history 替代 ───
        if (identifier === 'jailbreak' || identifier === 'post_history' || identifier === 'postHistoryInstructions') {
            if (hasSysprompt && syspromptPostHistory) {
                messages.push({ role: 'system', content: syspromptPostHistory, source: 'sysprompt_post_history' });
                syspromptPostHistoryInjected = true;
                return;
            }
            const prompt = promptMap.get(identifier);
            const rawContent = typeof prompt?.content === 'string' ? prompt.content : '';
            const resolved = 替换酒馆预设变量({
                content: rawContent,
                latestUserInput: latestInput,
                playerName,
                charCardDescription,
                cotPrompt: resolvedCotPrompt,
                formatPrompt: params.context.contextPieces.格式提示词,
                引擎: 宏引擎
            });
            const content = resolved.content;
            if (content) {
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content, source: 'preset' });
            }
            return;
        }

        // ─── Context 'story_string' 标识符：用 context template 替代 ───
        if (identifier === 'story_string' || identifier === 'storyString') {
            if (hasContext && contextStoryString) {
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: contextStoryString, source: 'context_story_string' });
                contextStoryStringInjected = true;
                return;
            }
        }

        // ─── charDescription / charPersonality：角色卡字段源映射 ───
        if (identifier === 'charDescription' || identifier === 'characterDescription' || identifier === 'char_description') {
            if (hasContext && contextStoryString) {
                // context template 已包含角色描述 → 合并
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: contextStoryString, source: 'context_story_string' });
                contextStoryStringInjected = true;
                return;
            }
            // 无 context template → 使用角色卡描述
            if (charCardDescription) {
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: charCardDescription, source: 'preset' });
                return;
            }
            return;
        }
        if (identifier === 'charPersonality' || identifier === 'characterPersonality' || identifier === 'char_personality') {
            // 角色性格描述 — 来自 charCardDescription 的简要提取，暂用角色卡描述
            if (charCardDescription) {
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                // 优先使用预设中自带的 content
                const presetContent = typeof prompt?.content === 'string' ? 宏求值(prompt.content).trim() : '';
                const content = presetContent || charCardDescription;
                if (content) messages.push({ role, content, source: 'preset' });
            }
            return;
        }
        if (identifier === 'scenario' || identifier === 'scenarioDescription') {
            // 场景/开局设定 — 来自 世界背景 or 世界书摘要
            const worldPrompt = params.context.contextPieces.worldPrompt || '';
            const otherPrompts = worldbookOtherPrompts || params.context.contextPieces.otherPrompts || '';
            const scenarioText = [worldPrompt, otherPrompts].filter(Boolean).join('\n\n').trim();
            if (scenarioText) {
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: scenarioText, source: 'preset' });
                return;
            }
            // 使用预设自带内容
            const presetContent = typeof promptMap.get(identifier)?.content === 'string' ? 宏求值(promptMap.get(identifier)!.content).trim() : '';
            if (presetContent) {
                const prompt = promptMap.get(identifier)!;
                const role = prompt.role === 'user' || prompt.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: presetContent, source: 'preset' });
            }
            return;
        }

        // ─── Context 'chat_start' 标识符 ───
        if (identifier === 'chat_start' || identifier === 'chatStart') {
            if (hasContext && contextChatStart) {
                messages.push({ role: 'system', content: contextChatStart, source: 'context_chat_start' });
                contextChatStartInjected = true;
                return;
            }
        }

        if (identifier === 'worldInfoBefore' || identifier === 'worldInfoAfter') {
            if (!worldbookInjected && regexEnabledWorldbookText) {
                messages.push({ role: 'system', content: regexEnabledWorldbookText, source: 'worldbook' });
                worldbookInjected = true;
            }
            return;
        }
        if (identifier === 'chatHistory') {
            historyWithReasoning.forEach((msg) => messages.push({ role: msg.role as 消息角色, content: msg.content, source: 'history' }));
            if (历史已包含最新输入()) latestInputInjected = true;
            chatHistoryInjected = true;
            return;
        }
        if (identifier === 'personaDescription') {
            if (playerProfile) {
                const prompt = promptMap.get(identifier);
                const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';
                messages.push({ role, content: playerProfile, source: 'persona' });
            }
            return;
        }
        if (identifier === 'userInput' || identifier === 'user_input' || identifier === 'latestUserInput' || identifier === 'input') {
            if (latestInput) {
                messages.push({ role: 'user', content: latestInput, source: 'latest_input' });
                latestInputInjected = true;
            }
            return;
        }

        const prompt = promptMap.get(identifier);
        const rawContent = typeof prompt?.content === 'string' ? prompt.content : '';
        const resolved = 替换酒馆预设变量({
            content: rawContent,
            latestUserInput: latestInput,
            playerName,
            charCardDescription,
            cotPrompt: resolvedCotPrompt,
            formatPrompt: params.context.contextPieces.格式提示词,
            引擎: 宏引擎
        });
        const content = resolved.content;
        if (!content) return;
        if (resolved.usedLatestInput) latestInputInjected = true;
        const role = prompt?.role === 'user' || prompt?.role === 'assistant' ? prompt.role : 'system';

        // ─── 绝对深度注入 (injection_position=1) ───
        if (prompt?.injection_position === 1) {
            const depth = typeof prompt.injection_depth === 'number' && Number.isFinite(prompt.injection_depth)
                ? Math.max(0, Math.floor(prompt.injection_depth))
                : 4;
            const order = typeof prompt.injection_order === 'number' && Number.isFinite(prompt.injection_order)
                ? Math.floor(prompt.injection_order)
                : 100;
            absoluteInjectionItems.push({ role, content, depth, order });
            return;
        }

        // 默认：按相对顺序追加
        messages.push({ role, content, source: 'preset' });
    });

    // ─── 注入遗漏的组件（兜底） ───
    if (!syspromptMainInjected && hasSysprompt && syspromptMain) {
        messages.unshift({ role: 'system', content: syspromptMain, source: 'sysprompt_main' });
    }
    if (!contextStoryStringInjected && hasContext && contextStoryString) {
        // 插入到世界书之前或最前面
        const worldbookIdx = messages.findIndex((m) => m.source === 'worldbook');
        if (worldbookIdx >= 0) {
            messages.splice(worldbookIdx, 0, { role: 'system', content: contextStoryString, source: 'context_story_string' });
        } else {
            messages.unshift({ role: 'system', content: contextStoryString, source: 'context_story_string' });
        }
    }
    if (!worldbookInjected && regexEnabledWorldbookText) {
        messages.push({ role: 'system', content: regexEnabledWorldbookText, source: 'worldbook' });
    }
    if (!chatHistoryInjected) {
        // chat_start 应在历史之前
        if (!contextChatStartInjected && hasContext && contextChatStart) {
            messages.push({ role: 'system', content: contextChatStart, source: 'context_chat_start' });
            contextChatStartInjected = true;
        }
        historyWithReasoning.forEach((msg) => messages.push({ role: msg.role as 消息角色, content: msg.content, source: 'history' }));
        if (历史已包含最新输入()) latestInputInjected = true;
    } else if (!contextChatStartInjected && hasContext && contextChatStart) {
        // chatHistory 已注入但 chat_start 未注入 → 在 chatHistory 之前找位置
        const chatHistIdx = messages.findIndex((m) => m.source === 'history');
        if (chatHistIdx >= 0) {
            messages.splice(chatHistIdx, 0, { role: 'system', content: contextChatStart, source: 'context_chat_start' });
        } else {
            // 找不到 history → 直接 push
            messages.push({ role: 'system', content: contextChatStart, source: 'context_chat_start' });
        }
    }
    if (!latestInputInjected && latestInput) {
        messages.push({ role: 'user', content: latestInput, source: 'latest_input' });
    }
    // post_history 在聊天历史和最新输入之后注入
    if (!syspromptPostHistoryInjected && hasSysprompt && syspromptPostHistory) {
        messages.push({ role: 'system', content: syspromptPostHistory, source: 'sysprompt_post_history' });
    }

    // ─── 绝对深度注入：将 injection_position=1 的提示词按深度插入聊天历史 ───
    if (absoluteInjectionItems.length > 0) {
        // 找到聊天历史区域的起始和结束位置
        const historyStart = messages.findIndex((m) => m.source === 'history');
        const historyEnd = messages.findLastIndex((m) => m.source === 'history');
        const historyCount = historyStart >= 0 && historyEnd >= 0 ? (historyEnd - historyStart + 1) : 0;

        if (historyCount > 0) {
            // 按 order 排序，相同 order 按原始顺序
            const sorted = [...absoluteInjectionItems].sort((a, b) => a.order - b.order);

            sorted.forEach((item) => {
                // depth=0 表示聊天历史最末尾，depth=4 表示倒数第4条之前
                const insertIdx = Math.max(0, historyCount - item.depth);
                // 在消息链中，history 区域的起始位置 + insertIdx
                const targetIdx = historyStart + Math.min(insertIdx, historyCount);
                messages.splice(targetIdx, 0, {
                    role: item.role,
                    content: item.content,
                    source: 'preset' as 内部消息来源,
                });
            });
        } else {
            // 没有聊天历史 → 直接追加到末尾
            absoluteInjectionItems.forEach((item) => {
                messages.push({ role: item.role, content: item.content, source: 'preset' as 内部消息来源 });
            });
        }
    }

    // ─── 酒馆预设末位防线：防止后续预设指令把上帝视角切镜与反派降智全招重新覆盖回来 ───
    const injectNearLatestInput = (msg: 内部酒馆消息) => {
        const latestInputIdx = messages.findIndex((m) => m.source === 'latest_input');
        if (latestInputIdx >= 0) {
            messages.splice(latestInputIdx, 0, msg);
            return;
        }
        const postHistIdx = messages.findIndex((m) => m.source === 'sysprompt_post_history');
        if (postHistIdx >= 0) {
            messages.splice(postHistIdx, 0, msg);
            return;
        }
        messages.push(msg);
    };

    if (keepBuiltinStyle && params.context.contextPieces.文风提示词?.trim()) {
        injectNearLatestInput({
            role: 'system',
            content: classic
                ? params.context.contextPieces.文风提示词.trim()
                : [
                    '【最高优先级文风与防降智覆盖（已开启“保留内置白描行为逻辑文风”）】',
                    '若历史正文、世界书或当前酒馆预设的文风要求与本段冲突，本回合一律按以下规则执行：',
                    '1. 按完整行为逻辑或生活画面自然成段（旁白 1~5 句说透现象与背后习惯/算计，不机械单句一行），对白保持活人口语、长短随当下争执或盘算自然展开（禁止把一句话拆成几段装酷短句），禁止无因果的摆拍空镜；',
                    '2. 严禁【旁白】内用“与此同时 / 另一边 / 百丈外茶棚……”切去描写主角不在场的密谋或心理剧透；',
                    '3. 对手与知情者严守口风底线，绝不刚被拿住就把全套口令与幕后真主使竹筒倒豆子全招，必有保留、误导或延迟反制；',
                    '4. 前两回合写过的环境灯光雾气与摸手心动作禁止复读。',
                    '',
                    params.context.contextPieces.文风提示词.trim()
                ].join('\n'),
            source: 'preset'
        });
    }

    // ─── 前缀缓存优化：把动态状态块后置到最新 user 输入前，保证前方长预设与历史前缀跨回合稳定 ───
    if (regexEnabledDynamicStateText) {
        const dynamicMessage: 内部酒馆消息 = {
            role: 'user',
            content: `【本回合实时状态快照（动态后缀）】\n${regexEnabledDynamicStateText}`,
            source: 'preset'
        };
        const latestInputIdx = messages.findIndex((m) => m.source === 'latest_input');
        if (latestInputIdx >= 0) {
            messages.splice(latestInputIdx, 0, dynamicMessage);
        } else {
            const postHistIdx = messages.findIndex((m) => m.source === 'sysprompt_post_history');
            if (postHistIdx >= 0) {
                messages.splice(postHistIdx, 0, dynamicMessage);
            } else {
                messages.push(dynamicMessage);
            }
        }
    }

    // ─── Instruct 模板：当预设包含 instruct 时，对消息链进行序列包装 ───
    if (hasInstruct && instruct) {
        return 应用Instruct模板后处理(messages, instruct, {
            playerName,
            charName: charCardDescription,
            后处理模式: params.config?.酒馆提示词后处理 || '未选择',
        });
    }

    return 应用酒馆消息后处理(messages, params.config?.酒馆提示词后处理 || '未选择');
};
