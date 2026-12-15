import { runVariableSteps, type VariableStepCache, type VariableStepDetail } from './variableStepRunner';
import { validateVariableCommandBasics, 校验变量命令角色安全, 归一化亲密边界档案命令键, collectVariableCommandSafetyDiagnostics } from './variableCommandValidation';
import { buildNpcTemplateNameContext } from '../../services/npcTemplateNameContext';
import { normalizeNpcNameKey, isMultilingualNpcName } from '../../utils/npcName';
import * as textAIService from '../../services/ai/text';
import type { GameResponse, OpeningConfig, TavernCommand, 世界书结构, 内置提示词条目结构, 提示词结构 } from '../../types';
import { 获取变量计算接口配置, 接口配置是否可用, 变量校准功能已启用, 获取展开货币系统 } from '../../utils/apiConfig';
import { 规范化游戏设置 } from '../../utils/gameSettings';
import { 获取繁体输出指令 } from '../../utils/traditionalChinese';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { 构建世界书注入文本 } from '../../utils/worldbook';
import { 构建运行时额外提示词 } from '../../prompts/runtime/nsfw';
import {
    构建数值公式速查提示词, 构建变量相关规则提示词
} from '../../prompts/runtime/variableCalibrationReference';
import type { 响应命令处理状态 } from './responseCommandProcessor';
import { 构建同人运行时提示词包 } from '../../prompts/runtime/fandom';
import { 按功能开关过滤提示词内容, 裁剪修炼体系上下文数据 } from '../../utils/promptFeatureToggles';
import { 构建变量路径登记提示 } from '../../utils/variableRegistry';
import { 构建女性姓名候选提示词, 收集女性姓名候选已用名 } from '../../utils/femaleNameCandidatePrompt';
import { 公开局外人物审计规则 } from '../../prompts/runtime/publicNpcAudit';
import { 补录公开局外人物 } from '../../utils/publicOffscreenNpcs';
import { 是否仅闻名NPC } from '../../models/social';
import { 构建模板姓名黑名单提示词 } from '../../utils/templateNameBlacklist';
import { 执行带完整性校验的请求 } from './streamIntegrity';
import { 变量修改未应用 } from './variableEditState';
import { 获取游玩请求超时毫秒 } from '../../utils/gameRequestTimeouts';
import { createOpeningVariableRepairTarget, inspectOpeningVariableReply, type OpeningVariableCommandEntry, type OpeningVariableRepairIssue } from './openingVariableRepair';
import { describeVariableCommandBlockIssue, describeVariableReplyInterruption, inspectVariableCommandBlock } from '../../services/ai/variableCommandBlock';
import { 记录变量校验失败 } from './variableValidationDiagnostics';
import { 创建开局变量补写执行器, 开局变量补写失败, 开局变量补写复验失败, type 开局变量补写控制, type 开局变量补写摘要, type 重新生成开局变量 } from './openingVariableRepairWorkflow';

// 分步模型常把示例索引误带到 push 末尾。只处理结构确定的一维集合，
// 不改写 set/delete 或嵌套字段；结果仍须通过原有权限、类型、身份及落地预检。
export function normalizeStepCommand(command: TavernCommand, state: 变量模型校准参数['baseState']): TavernCommand {
    if (command.action === 'set' && normalizeStateCommandKey(command.key) === 'gameState.世界.性别比例'
        && typeof state.世界?.性别比例 === 'string' && command.value && typeof command.value === 'object'
        && Object.keys(command.value).length === 2) {
        const { 男, 女 } = command.value;
        if (Number.isSafeInteger(男) && Number.isSafeInteger(女) && 男 >= 0 && 女 >= 0 && 男 + 女 > 0) {
            const ratio = /^(\d+):(\d+)$/u.exec(state.世界.性别比例);
            const same = ratio && Number(ratio[1]) + Number(ratio[2]) > 0 && 男 * Number(ratio[2]) === 女 * Number(ratio[1]);
            return { ...command, value: same ? state.世界.性别比例 : `${男}:${女}` };
        }
    }
    if (command.action !== 'push') return command;
    const key = normalizeStateCommandKey(command.key).replace(/^gameState\./u, '').replace(/\[\d+\]$/u, '');
    const value = command.value;
    if (key === '环境.环境变量' && Array.isArray(state.环境?.环境变量)) {
        if (typeof value === 'string' && value.trim()) return { ...command, key, value: { 名称: '环境线索', 描述: value.trim(), 效果: '' } };
        if (value && typeof value === 'object' && !Array.isArray(value)) return { ...command, key };
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (key === '社交' && Array.isArray(state.社交) && typeof value.姓名 === 'string' && value.姓名.trim()) return { ...command, key };
        if (key === '角色.物品列表' && Array.isArray(state.角色?.物品列表) && typeof value.名称 === 'string' && value.名称.trim()) return { ...command, key };
    }
    return command;
}

export { 检测NPC死亡判定风险命令 } from '../../utils/npcDeathGuard';

type 变量模型基态 = Pick<
    响应命令处理状态,
    '角色' | '环境' | '世界' | '社交' | '战斗' | '玩家门派' | '任务列表' | '约定列表'
>;

export type 变量模型校准参数 = {
    /** 仅供本次队列阶段内重试复用，不写入存档。 */
    stepCache?: VariableStepCache;
    onStepProgress?: (text: string) => void;
    playerInput: string;
    parsedResponse: GameResponse;
    baseState: 变量模型基态;
    promptPool: 提示词结构[];
    worldEvolutionEnabled: boolean;
    worldEvolutionUpdated?: boolean;
    builtinPromptEntries?: 内置提示词条目结构[];
    worldbooks?: 世界书结构[];
    signal?: AbortSignal;
    extraPromptAppend?: string;
    variableEditRequest?: string;
    onEditReply?: (rawText: string) => void;
    recentRounds?: Array<{
        回合: number;
        玩家输入: string;
        正文: string;
        本回合命令: string[];
        校准说明: string[];
        校准命令: string[];
    }>;
    openingConfig?: OpeningConfig;
    isOpeningRound?: boolean;
    /** 仅实际开局初始化传入，普通续跑即使回到开局也不得复用。 */
    openingVariableRepair?: 开局变量补写控制;
    openingTaskContext?: {
        currentGameTime?: string;
        openingRoleSetupText?: string;
        openingPartnerSetupText?: string;
        openingConfigText?: string;
    };
    onStreamDelta?: (delta: string, accumulated: string) => void;
    /** 省次数模式：复用主剧情请求里已经带回的本阶段原始输出。 */
    prefetchedRawText?: string;
    /**
     * 省次数预取的首轮配对：主剧情实际发送的消息与完整回答（含分节之外的正文）。
     * 仅真正消费预取的那一批补写时使用；全量重 Roll 改走冻结的独立变量请求，不得复用本配对。
     */
    prefetchedFirstRound?: {
        messages: readonly { readonly role: string; readonly content: string }[];
        rawText: string;
    };
};

type 变量模型依赖 = {
    apiConfig: any;
    gameConfig: any;
};

export type 变量模型校准结果 = {
    commands: TavernCommand[];
    reports: string[];
    rawText: string;
    model: string;
    openingRepair?: 开局变量补写摘要;
    steps?: VariableStepDetail[];
};


const 大型数组限制映射: Record<string, number> = {
    社交: 60,
    活跃NPC列表: 40,
    进行中事件: 30,
    已结算事件: 20,
    江湖史册: 20,
    地图层级: 30,
    任务列表: 30,
    约定列表: 30
};

const 忽略字段集合 = new Set([
    '头像图片URL',
    '图片URL',
    '本地路径',
    'dataUrl',
    'base64',
    'rawJson',
    '图片档案',
    '生图历史',
    '最近生图结果'
]);

export const 清理变量模型上下文 = (value: unknown, parentKey = '', onTruncate?: (path: string) => void, path = '', maxArrayItems = Number.POSITIVE_INFINITY, excludeField?: (key: string) => boolean): unknown => {
    if (Array.isArray(value)) {
        const limit = Math.min(大型数组限制映射[parentKey] || value.length, maxArrayItems);
        if (value.length > limit) onTruncate?.(`${path}：${value.length}项仅读取前${limit}项`);
        return value.slice(0, limit).map((item, i) => 清理变量模型上下文(item, '', onTruncate, `${path}[${i}]`, maxArrayItems, excludeField));
    }
    if (!value || typeof value !== 'object') {
        return value;
    }

    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    Object.entries(source).forEach(([key, child]) => {
        if (忽略字段集合.has(key) || excludeField?.(key)) return;
        result[key] = 清理变量模型上下文(child, key, onTruncate, path ? `${path}.${key}` : key, maxArrayItems, excludeField);
    });
    return result;
};

const 序列化变量模型状态 = (
    state: 变量模型基态,
    options?: { survivalNeedsEnabled?: boolean; cultivationSystemEnabled?: boolean }
): string => {
    const survivalNeedsEnabled = options?.survivalNeedsEnabled !== false;
    const cultivationSystemEnabled = options?.cultivationSystemEnabled !== false;
    const role = state.角色 && typeof state.角色 === 'object'
        ? {
            ...state.角色,
            ...(survivalNeedsEnabled
                ? {}
                : {
                    当前饱腹: undefined,
                    最大饱腹: undefined,
                    当前口渴: undefined,
                    最大口渴: undefined
                })
        }
        : state.角色;
    const payload = {
        角色: role,
        环境: state.环境,
        世界: state.世界,
        社交: state.社交,
        战斗: state.战斗,
        玩家门派: state.玩家门派,
        任务列表: state.任务列表,
        约定列表: state.约定列表
    };
    const trimmedPayload = cultivationSystemEnabled
        ? payload
        : 裁剪修炼体系上下文数据(payload, { 启用修炼体系: false });
    return JSON.stringify(清理变量模型上下文(trimmedPayload), null, 2);
};

const 读取文本 = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');


const 标准化人物匹配文本 = (value: unknown): string => (
    isMultilingualNpcName(读取文本(value))
        ? normalizeNpcNameKey(value)
        : 读取文本(value).replace(/\s+/g, '').replace(/[·・\-—_【】（）()《》“”"'，,。！？!?:：；;]/g, '')
);

const 非人物对白发送者集合 = new Set([
    '旁白',
    '判定',
    '系统',
    '提示',
    'disclaimer',
    '行动选项',
    '变量规划',
    '剧情规划'
]);

const 是否疑似主角发送者 = (sender: string, roleName: string): boolean => {
    const normalized = normalizeNpcNameKey(sender);
    const normalizedRole = normalizeNpcNameKey(roleName);
    if (!normalized) return true;
    if (normalizedRole && normalized === normalizedRole) return true;
    return normalized === '我' || normalized === '你' || normalized === '主角' || normalized === '玩家';
};

const 提取本回合对白发送者 = (response: GameResponse, roleName?: string): string[] => {
    const role = 读取文本(roleName);
    const seen = new Set<string>();
    const result: string[] = [];
    (Array.isArray(response?.logs) ? response.logs : []).forEach((log: any) => {
        const sender = 读取文本(log?.sender);
        const text = 读取文本(log?.text);
        if (!sender || !text) return;
        if (非人物对白发送者集合.has(sender) || 非人物对白发送者集合.has(sender.toLowerCase())) return;
        if (/^判定/.test(sender)) return;
        if (是否疑似主角发送者(sender, role)) return;
        const key = 标准化人物匹配文本(sender);
        if (!key || seen.has(key)) return;
        seen.add(key);
        result.push(sender);
    });
    return result.slice(0, 12);
};

export const 查找社交NPC索引 = (socialRaw: unknown, sender: string): number => {
    if (!Array.isArray(socialRaw)) return -1;
    const target = 标准化人物匹配文本(sender);
    if (!target) return -1;
    const 是主要角色 = (npc: any): boolean => npc?.是否主要角色 === true;
    const 姓名键 = isMultilingualNpcName(sender) ? normalizeNpcNameKey : 标准化人物匹配文本;
    const majorByName = socialRaw.findIndex(npc => 是主要角色(npc) && 姓名键(npc.姓名) === target);
    if (majorByName >= 0) return majorByName;
    const majorByAlias = socialRaw.findIndex(npc => 是主要角色(npc) && Array.isArray(npc.曾用名)
        && npc.曾用名.some((name: unknown) => 姓名键(name) === target));
    if (majorByAlias >= 0) return majorByAlias;
    // 外文 sender 只匹配精确姓名/曾用名，不借身份或简介的子串推断身份。
    if (isMultilingualNpcName(sender)) {
        const key = normalizeNpcNameKey(sender);
        return socialRaw.findIndex(npc => [npc?.姓名, ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])]
            .some(name => normalizeNpcNameKey(name) === key));
    }
    const 取姓名候选 = (npc: any): string[] => [npc?.姓名, ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])].map(标准化人物匹配文本).filter(Boolean);
    // 禁止用 npc.简介 参与对话说话人匹配：女一等早出场角色简介常提及敌对管事、同行者或其他人物，
    // 拿简介子串当说话人索引会把全新龙套/配角误绑到社交[0]上导致覆盖档案。
    const 取身份候选 = (npc: any): string[] => [npc?.身份].map(标准化人物匹配文本).filter(Boolean);
    // 精确姓名/曾用名相等的普通人物必须优先于一切「身份提到发送者」的模糊命中。
    const exactNonMajor = socialRaw.findIndex((npc: any) => npc && typeof npc === 'object'
        && !是主要角色(npc) && !是否仅闻名NPC(npc) && 取姓名候选(npc).some((item) => item === target));
    if (exactNonMajor >= 0) return exactNonMajor;
    // 中文昵称和身份称谓沿用旧匹配；外文姓名候选不做子串匹配。
    const 常规命中 = (candidates: string[]): boolean => candidates.some(item => item === target || item.includes(target) || target.includes(item));
    const 常规姓名命中 = (candidates: string[]): boolean => candidates.some(item => isMultilingualNpcName(item)
        ? normalizeNpcNameKey(item) === normalizeNpcNameKey(sender)
        : 常规命中([item]));
    // 主要角色身份匹配：仅接受简洁身份词的精确相等或末尾头衔后缀命中（如“明月圣女”<-“圣女”），
    // 严禁任何长句关系描述、简介片段或“发送者包含身份片段”反向命中误判成女一。
    const 主要角色身份命中 = (candidates: string[]): boolean => candidates.some((item) => {
        if (!item) return false;
        if (item === target) return true;
        if (target.length < 2 || !item.endsWith(target) || Array.from(item).length > 16) return false;
        const prefix = item.slice(0, item.length - target.length);
        return !/[，。；：、与和跟同被让给对向为]/.test(prefix);
    });
    // 仅闻名人物可以按本名或曾用名认出，简介中提到的人不能反向命中这份档案。
    const heardByName = socialRaw.findIndex(npc => 是否仅闻名NPC(npc) && 取姓名候选(npc).includes(target));
    if (heardByName >= 0) return heardByName;
    // 非主要角色按原名或身份常规双向匹配
    const nonMajor = socialRaw.findIndex((npc: any) => npc && typeof npc === 'object' && !是主要角色(npc) && !是否仅闻名NPC(npc)
        && (常规姓名命中(取姓名候选(npc)) || 常规命中(取身份候选(npc))));
    if (nonMajor >= 0) return nonMajor;
    // 最后按主要角色身份（精确相等或简洁结尾头衔）匹配
    return socialRaw.findIndex((npc: any) => npc && typeof npc === 'object' && 是主要角色(npc) && !是否仅闻名NPC(npc) && 主要角色身份命中(取身份候选(npc)));
};

const 对白人物基础缺口 = (npc: any, options?: { xianxiaMode?: boolean }): string[] => {
    const missing: string[] = [];
    ['姓名', '性别', '年龄', '身份', '境界', '简介', '关系状态', '出身背景'].forEach((key) => {
        if (文本疑似占位(npc?.[key])) missing.push(key);
    });
    ['是否主要角色', '是否在场'].forEach((key) => {
        if (typeof npc?.[key] !== 'boolean') missing.push(key);
    });
    if (!npc?.当前装备 || typeof npc.当前装备 !== 'object' || Array.isArray(npc.当前装备)) missing.push('当前装备');
    ['天赋列表', '背包', 'BUFF', 'DEBUFF', '技艺', '记忆'].forEach((key) => {
        if (!Array.isArray(npc?.[key])) missing.push(key);
    });
    ['力量', '敏捷', '体质', '根骨', '悟性', '福源', '境界层级', '攻击力', '防御力', '当前血量', '最大血量', '当前精力', '最大精力'].forEach((key) => {
        if (!Number.isFinite(Number(npc?.[key]))) missing.push(key);
    });
    if (NPC缺少七部位状态(npc)) missing.push('七部位血量与状态');
    if (options?.xianxiaMode === true && 缺少仙侠字段(npc)) missing.push('仙侠修真字段');
    return Array.from(new Set(missing));
};

export const 构建正文对白人物审计提示 = (
    response: GameResponse,
    baseState: 变量模型基态,
    options?: { xianxiaMode?: boolean }
): string => {
    const senders = 提取本回合对白发送者(response, (baseState as any)?.角色?.姓名);
    const social = Array.isArray(baseState.社交) ? baseState.社交 : [];
    const mentions = 补录公开局外人物({ social, logs: response?.logs || [], playerName: baseState.角色?.姓名, tasks: baseState.任务列表 }).slice(social.length);
    const publicAudit = [
        公开局外人物审计规则,
        ...(mentions.length ? ['【本回合已具公开依据的局外人】', ...mentions.map(npc => `- ${npc.姓名}：${npc.简介}`)] : [])
    ].join('\n');
    if (senders.length <= 0) return response?.logs?.length ? publicAudit : '';
    const lines = senders.map((sender) => {
        const index = 查找社交NPC索引(baseState.社交, sender);
        if (index < 0) {
            return `- ${sender}：本回合有独立对白框，但当前 \`社交[]\` 未找到对应完整档案；必须通过 \`push 社交 = {...}\` 新建完整 NPC 档案，包含真实姓名（中文通常2-4字；外文保留原语言格式；已有姓名原样保留）、性别、年龄、境界、身份、简介、是否主要角色、是否在场、位置、记忆、天赋列表、出身背景、当前装备、背包、BUFF、DEBUFF、技艺、战斗数值与七部位状态；当前装备未确认的槽位写“无”，背包没有明确随身物就写空数组，禁止只写“剧情对话人物/未知身份/未知境界”。`;
        }
        const npc = Array.isArray(baseState.社交) ? (baseState.社交 as any[])[index] : null;
        // 姓名对不上的匹配只来自身份称谓线索，必须明确警示：不得把另一角色/新角色档案写进本条目。
        const targetKey = 标准化人物匹配文本(sender);
        const nameMatched = Boolean(npc && [npc?.姓名, ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])]
            .map((name: unknown) => 标准化人物匹配文本(name))
            .some((item) => item === targetKey));
        const 新人或他角引导 = '若发送者其实是另一位已建档人物或本回合新登场的独立人物，必须改为更新对应人物的原有索引或通过 `push 社交 = {...}` 新建独立档案，严禁把发送者的姓名、性别、身份、外貌、身材、衣着或私密档案写进本条目';
        if (!nameMatched && npc?.是否主要角色 === true) {
            return `- ${sender}：与主要角色 \`社交[${index}]\`（${读取文本(npc?.姓名) || `社交[${index}]`}）身份称谓相近（未按姓名精确命中），请先结合正文确认说话者是否就是「${读取文本(npc?.姓名) || `社交[${index}]`}」本人；只有确系本人时才更新 \`社交[${index}]\`，否则一律不得复用该索引（${新人或他角引导}）。`;
        }
        const 匹配依据警示 = nameMatched ? '' : `（注意：本条目是按身份线索匹配的，姓名与发送者并不一致；${新人或他角引导}）`;
        const gaps = 对白人物基础缺口(npc, { xianxiaMode: options?.xianxiaMode === true });
        if (!nameMatched || gaps.length <= 0) {
            return `- ${sender}：已匹配 \`社交[${index}]\`，仍需复核本回合对白是否带来位置、记忆、关系、指令、伤势、装备或技艺变化。${匹配依据警示}`;
        }
        return `- ${sender}：已匹配 \`社交[${index}]\`，但档案仍缺 ${gaps.join('、')}；本回合必须用 \`set 社交[${index}].字段 = ...\` 或必要的 \`push 社交[${index}].数组字段 = ...\` 补齐，不能继续保留半残“剧情对话人物”档案。`;
    });
    return [
        '【本回合正文对白人物审计】',
        publicAudit,
        '- 变量生成必须逐个核对本回合 `【角色名】` 对话框人物；凡是非旁白、非判定、非主角的人物，都必须在 `社交[]` 中有长期可承接档案。',
        '- 有对白框的人物一律优先视为持续承接对象；未建档就完整建档，半残档就补齐字段。正文中可用代称，但变量里必须落真实姓名，并把代称优先写入 `身份/简介/记忆`；只有确有旧称、化名、曾用称呼时才写 `曾用名`，不要给每个 NPC 强行生成曾用名。',
        '- NPC 当前装备与背包只记录正文、设定或既有变量明确成立的事实；不得凭身份、性别、门派、境界或“时间过去了”自动补佩剑、制服、内衣、袜鞋、干粮等默认物。',
        '- 若该人物已被判定为女性主要角色或长期关系对象，还要按 NPC 协议补齐外貌、身材、衣着、称呼、关系突破、私密档案和名器档案；不要等后续回合再补。',
        '',
        ...lines
    ].join('\n');
};

const 文本疑似占位 = (value: unknown): boolean => {
    const text = 读取文本(value);
    if (!text) return true;
    const normalized = text.replace(/\s+/g, '');
    if (/未知|不详|待补充|待后续|待完善|未提供|未填写|暂无/.test(normalized)) return true;
    return /^(普通|正常|略)$/.test(normalized);
};

const 私密字段缺少名器锚点 = (value: unknown): boolean => {
    const text = 读取文本(value);
    if (文本疑似占位(text)) return true;
    if (/名器|无名器|无对应名器/.test(text)) return false;
    if (/^[^：:]{2,12}[：:]/.test(text)) return false;
    return true;
};

const 名器档案不完整 = (value: unknown): boolean => {
    if (!Array.isArray(value) || value.length < 3) return true;
    const requiredParts = ['胸部', '小穴', '屁穴'];
    return requiredParts.some((part) => {
        const entry = value.find((item: any) => item?.部位 === part);
        if (!entry || typeof entry !== 'object') return true;
        if (文本疑似占位(entry?.名称)) return true;
        if (文本疑似占位(entry?.稳定描述)) return true;
        if (!entry?.效果 || typeof entry.效果 !== 'object' || 文本疑似占位(entry.效果?.说明)) return true;
        return false;
    });
};

const NPC七部位键列表 = ['头部', '胸部', '腹部', '左手', '右手', '左腿', '右腿'];

const NPC缺少七部位状态 = (npc: any): boolean => (
    NPC七部位键列表.some((part) => {
        const cur = Number(npc?.[`${part}当前血量`]);
        const max = Number(npc?.[`${part}最大血量`]);
        const status = 读取文本(npc?.[`${part}状态`]);
        return !Number.isFinite(cur) || !Number.isFinite(max) || max <= 0 || !status;
    })
);

const 仙侠字段列表 = ['灵根', '灵根资质', '当前灵力', '最大灵力', '当前神识', '最大神识', '丹田状态', '道基状态', '心魔值', '功德', '业力'];

const 缺少仙侠字段 = (target: any): boolean => (
    仙侠字段列表.some((key) => {
        const value = target?.[key];
        if (['当前灵力', '最大灵力', '当前神识', '最大神识', '心魔值', '功德', '业力'].includes(key)) {
            return !Number.isFinite(Number(value));
        }
        return 文本疑似占位(value);
    })
);

const 判断是否主要女性NPC = (npc: any): boolean => (
    读取文本(npc?.性别) === '女' && npc?.是否主要角色 === true
);

const 判断是否主要男性NPC = (npc: any, options?: { femboyNsfwEnabled?: boolean }): boolean => (
    options?.femboyNsfwEnabled === true
    && 读取文本(npc?.性别) === '男'
    && npc?.是否主要角色 === true
);

const 构建社交档案完整性审计提示 = (
    socialRaw: unknown,
    options?: { femboyNsfwEnabled?: boolean; xianxiaMode?: boolean }
): string => {
    if (!Array.isArray(socialRaw) || socialRaw.length <= 0) return '';
    const femboyNsfwEnabled = options?.femboyNsfwEnabled === true;

    const auditLines: string[] = [];
    socialRaw.forEach((npc: any, index: number) => {
        if (!npc || typeof npc !== 'object' || 是否仅闻名NPC(npc)) return;
        const 名称 = 读取文本(npc?.姓名) || `社交[${index}]`;
        const 通用缺口: string[] = [];
        if (文本疑似占位(npc?.身份)) 通用缺口.push('身份');
        if (文本疑似占位(npc?.境界)) 通用缺口.push('境界');
        if (文本疑似占位(npc?.简介)) 通用缺口.push('简介');
        if (文本疑似占位(npc?.关系状态)) 通用缺口.push('关系状态');
        if (!Array.isArray(npc?.记忆) || npc.记忆.length <= 0) 通用缺口.push('记忆');
        if (NPC缺少七部位状态(npc)) 通用缺口.push('七部位血量与状态');
        if (options?.xianxiaMode === true && 缺少仙侠字段(npc)) 通用缺口.push('仙侠修真字段(灵根/灵力/神识/丹田/道基/心魔/功德/业力)');

        const 重要女性缺口: string[] = [];
        const 重要男性缺口: string[] = [];
        if (判断是否主要女性NPC(npc)) {
            if (文本疑似占位(npc?.生日)) 重要女性缺口.push('生日');
            if (文本疑似占位(npc?.对主角称呼)) 重要女性缺口.push('对主角称呼');
            if (文本疑似占位(npc?.核心性格特征)) 重要女性缺口.push('核心性格特征');
            if (文本疑似占位(npc?.好感度突破条件)) 重要女性缺口.push('好感度突破条件');
            if (文本疑似占位(npc?.关系突破条件)) 重要女性缺口.push('关系突破条件');
            if (!Array.isArray(npc?.关系网变量) || npc.关系网变量.length < 2) 重要女性缺口.push('关系网变量(至少2条)');
            if (文本疑似占位(npc?.外貌描写)) 重要女性缺口.push('外貌描写');
            if (文本疑似占位(npc?.身材描写)) 重要女性缺口.push('身材描写');
            if (文本疑似占位(npc?.衣着风格)) 重要女性缺口.push('衣着风格');
            if (私密字段缺少名器锚点(npc?.胸部描述)) 重要女性缺口.push('胸部描述(需名器名称或无名器结论)');
            if (私密字段缺少名器锚点(npc?.小穴描述)) 重要女性缺口.push('小穴描述(需名器名称或无名器结论)');
            if (私密字段缺少名器锚点(npc?.屁穴描述)) 重要女性缺口.push('屁穴描述(需名器名称或无名器结论)');
            if (名器档案不完整(npc?.名器档案)) 重要女性缺口.push('名器档案(胸部/小穴/屁穴结构化效果)');
            if (文本疑似占位(npc?.性癖)) 重要女性缺口.push('性癖');
            if (文本疑似占位(npc?.敏感点)) 重要女性缺口.push('敏感点');
            if (!npc?.子宫 || 文本疑似占位(npc?.子宫?.状态) || 文本疑似占位(npc?.子宫?.宫口状态)) {
                重要女性缺口.push('子宫档案');
            }
            if (typeof npc?.是否处女 !== 'boolean') 重要女性缺口.push('是否处女');
            if (!npc?.失贞档案 || typeof npc?.失贞档案?.是否失贞 !== 'boolean') 重要女性缺口.push('失贞档案');
            if (!Array.isArray(npc?.首次亲密记录)) 重要女性缺口.push('首次亲密记录');
        }
        if (判断是否主要男性NPC(npc, { femboyNsfwEnabled })) {
            if (文本疑似占位(npc?.生日)) 重要男性缺口.push('生日');
            if (文本疑似占位(npc?.对主角称呼)) 重要男性缺口.push('对主角称呼');
            if (文本疑似占位(npc?.核心性格特征)) 重要男性缺口.push('核心性格特征');
            if (文本疑似占位(npc?.外貌描写)) 重要男性缺口.push('外貌描写');
            if (文本疑似占位(npc?.身材描写)) 重要男性缺口.push('身材描写');
            if (文本疑似占位(npc?.衣着风格)) 重要男性缺口.push('衣着风格');
            if (文本疑似占位(npc?.男娘设定)) 重要男性缺口.push('男娘设定');
            if (文本疑似占位(npc?.扶她设定)) 重要男性缺口.push('扶她设定');
            if (文本疑似占位(npc?.肉棒描述)) 重要男性缺口.push('肉棒描述');
            if (文本疑似占位(npc?.屁穴描述)) 重要男性缺口.push('屁穴描述');
            if (文本疑似占位(npc?.性癖)) 重要男性缺口.push('性癖');
            if (文本疑似占位(npc?.敏感点)) 重要男性缺口.push('敏感点');
            if (!Array.isArray(npc?.首次亲密记录)) 重要男性缺口.push('首次亲密记录');
        }

        const allMissing = [...通用缺口, ...重要女性缺口, ...重要男性缺口];
        if (allMissing.length <= 0) return;
        if (判断是否主要女性NPC(npc)) {
            auditLines.push(`- 社交[${index}] ${名称}：命中“女性 + 主要角色”，当前需补齐/修正：${allMissing.join('、')}。`);
            return;
        }
        if (判断是否主要男性NPC(npc, { femboyNsfwEnabled })) {
            auditLines.push(`- 社交[${index}] ${名称}：命中“男性 + 主要角色”，当前需补齐/修正：${allMissing.join('、')}。`);
            return;
        }
        auditLines.push(`- 社交[${index}] ${名称}：当前档案仍有结构缺口：${allMissing.join('、')}。`);
    });

    if (auditLines.length <= 0) return '';

    const visibleLines = auditLines.slice(0, 8);
    const remainingCount = auditLines.length - visibleLines.length;
    if (remainingCount > 0) {
        visibleLines.push(`- 其余还有 ${remainingCount} 个 NPC 档案存在待补齐项，本回合同样需要顺带复核。`);
    }

    return [
        '【当前社交档案完整性审计】',
        '- 每回合变量更新都要复核现有 `社交` 档案是否存在结构缺口、占位值或关键字段遗漏，不只看本回合新登场人物。',
        '- 若本回合正文、`<变量规划>`、当前状态与既有档案真值已经足以支撑缺项，就同步补齐；不要继续保留半残对象。',
        '- 对“女性 + 主要角色”的 NPC，每回合都要检查并补齐生日、对主角称呼、身材描写、衣着风格、胸部描述、小穴描述、屁穴描述、性癖、敏感点与子宫档案；变量层的 `胸部描述 / 小穴描述 / 屁穴描述` 必须分别写成“名器名称或无名器结论：具体档案描述”，但玩家可见正文禁止直呼名器名称，只能用代称、体质特征或自然描写；不要只写泛化形容词，也不要把名器判定只放在正文或记忆里。',
        '- `小穴描述`优先使用名器录的小穴名器名称，`屁穴描述`优先使用后庭篇名器名称，`胸部描述`若无胸乳类名器条目则写“无对应名器：...”并补足常态档案。',
        '- 同步维护 `名器档案`：至少胸部/小穴/屁穴三条，名称和三处描述一致；变量层写名称，正文层不写名称。若已启用名器世界书，效果字段必须从对应“固定机制效果表”复制，AI 只负责选择名器，不自行生成品质、修正、标签或说明。',
        femboyNsfwEnabled
            ? '- 对"男性/男娘/扶她 + 主要角色"的 NPC，在 NSFW 模式与"男娘 / 扶她相关 NSFW 内容"总开关同时开启时，也要维护长期私密档案：`男娘设定 / 扶她设定 / 肉棒描述 / 屁穴描述 / 性癖 / 敏感点`。若角色被设定为男娘或扶她，对应设定要写清性别表达、身体结构、衣着取向、身份边界与对外呈现；若不是，也要写明稳定否定说明或普通男性设定，避免空字段。'
            : '',
        '- 注意 NPC 的 `对主角称呼`、`身份` 应与 `性别` 一致：男性→用"公子/大哥/师父"等男性称谓；女性→用"姑娘/姐姐/小姐"等女性称谓；男娘→偏女性称谓为主但可允许男性称谓；扶她→默认女性称谓，但着装偏男性时不否认男性称谓。',
        '',
        ...visibleLines
    ].join('\n');
};

const 构建主角私密档案审计提示 = (baseState: 变量模型基态): string => {
    const role = (baseState as any)?.角色;
    if (!role || typeof role !== 'object') return '';
    const gender = 读取文本(role?.性别);
    if (!gender || gender === '男') return '';

    const missingFields: string[] = [];
    const checkField = (key: string, label: string) => {
        if (文本疑似占位(role?.[key])) missingFields.push(label);
    };

    if (gender === '女') {
        checkField('胸部描述', '胸部描述');
        checkField('小穴描述', '小穴描述');
        checkField('屁穴描述', '屁穴描述');
    } else if (gender === '男娘') {
        checkField('肉棒描述', '肉棒描述');
        checkField('屁穴描述', '屁穴描述');
    } else if (gender === '扶她') {
        checkField('胸部描述', '胸部描述');
        checkField('小穴描述', '小穴描述');
        checkField('屁穴描述', '屁穴描述');
        checkField('肉棒描述', '肉棒描述');
    } else {
        return '';
    }
    checkField('性癖', '性癖');
    checkField('敏感点', '敏感点');

    if (missingFields.length === 0) return '';

    return [
        '【当前主角私密档案审计】',
        `- 主角性别为「${gender}」，当前以下私密档案字段仍为占位或缺失：${missingFields.join('、')}。`,
        '- 根据变量模型职责第 11.1 条，主角若是女性、男娘或扶她，必须维护完整的私密档案字段。',
        '- 描述标准与 NPC 一致：必须详细写明真实常态，不得使用"普通/正常/略/未知/待补充"等泛化占位词。',
        '- 胸部描述、小穴描述、屁穴描述需包含名器名称或"无对应名器"结论，并在名器档案中同步维护结构化效果。',
        '- 本回合请以当前正文、变量规划、角色设定和世界观为依据，在本回合的 `<命令>` 中补齐上述缺失字段。',
    ].join('\n');
};

const 构建环境天气审计提示 = (baseState: 变量模型基态): string => {
    const env = (baseState as any)?.环境;
    if (!env || typeof env !== 'object') return '';

    const weather = env?.天气;
    const currentWeather = typeof weather?.天气 === 'string' ? weather.天气.trim() : '';
    const weatherEndDate = typeof weather?.结束日期 === 'string' ? weather.结束日期.trim() : '';

    const isMissing = !currentWeather || currentWeather === '未知' || currentWeather === '无';
    const hasNoEndDate = currentWeather && currentWeather !== '未知' && currentWeather !== '无' && !weatherEndDate;

    if (!isMissing && !hasNoEndDate) return '';

    const lines: string[] = [
        '【当前环境天气审计】',
    ];
    if (isMissing) {
        lines.push(
            '- 当前 `环境.天气.天气` 为空或「未知/无」，缺少有效的天气描述。',
            '- 天气缺失会导致顶栏天象变更面板空白、场景生图缺天气标签、世界叙事失去环境锚点。',
            '- 请根据本回合正文/变量规划的地点、季节、时间、事件氛围，在本回合 `<命令>` 中补全 `环境.天气`：至少写入 `天气` 字段（如「晴」「阴」「小雨」「大雪」「雾霾」「雷暴」等具体天气），并设定合理的 `结束日期`。',
            '- 若正文没有明确天气描写，可根据地点气候带、季节和当前事件氛围合理推断一个稳定常态天气。',
        );
    } else if (hasNoEndDate) {
        lines.push(
            '- 当前天气为「' + currentWeather + '」，但 环境.天气.结束日期 为空。',
            '- 请根据天气类型、季节和剧情节奏设定合理的结束日期（例如小雨可能持续半天、暴雪可能持续数日）。',
        );
    }

    return lines.join('\n');
};

const 名器世界书触发词 = [
    '名器',
    '名器录',
    '初次判定',
    '索引表',
    '名器概率表',
    '臀部名器',
    '索引表-臀部',
    '后庭名器',
    '索引表-后庭'
].join('\n');

const 序列化命令去重键 = (cmd: TavernCommand): string => {
    let valueText = 'null';
    try {
        valueText = JSON.stringify(cmd?.value ?? null);
    } catch {
        valueText = String(cmd?.value ?? null);
    }
    return [
        cmd?.action || 'set',
        normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : ''),
        valueText
    ].join('::');
};



/** 开局内存快照：只复制数据，保留 signal/回调等运行时对象的身份。 */
const 冻结开局变量输入 = <T,>(value: T): T => {
    if (Array.isArray(value)) return Object.freeze(value.map(item => 冻结开局变量输入(item))) as T;
    if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
        return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, child]) => [key, 冻结开局变量输入(child)]))) as T;
    }
    return value;
};

export const 执行变量模型校准工作流 = async (
    params: 变量模型校准参数,
    deps: 变量模型依赖
): Promise<变量模型校准结果 | null> => {
    const isEdit = Boolean(params.variableEditRequest?.trim());
    // 在首个 await 前复制；姓名上下文异步读取期间，前台也可能完成文章优化或改变设置。
    const mode = deps.apiConfig?.功能模型占位?.变量生成模式;
    const split = !isEdit && mode !== 'single' && typeof params.prefetchedRawText !== 'string';
    if (split || (!isEdit && params.isOpeningRound === true && params.openingVariableRepair)) {
        params = 冻结开局变量输入(params);
        deps = 冻结开局变量输入(deps);
    }
    const runtimeGameConfig = 规范化游戏设置(deps.gameConfig);
    const 启用饱腹口渴系统 = runtimeGameConfig.启用饱腹口渴系统 !== false;
    const 启用修炼体系 = runtimeGameConfig.启用修炼体系 !== false;
    const 启用男娘NSFW内容 = runtimeGameConfig.启用NSFW模式 === true && runtimeGameConfig.启用男娘NSFW内容 !== false;
    if (!变量校准功能已启用(deps.apiConfig)) return null;

    const resolvedVariableApi = 获取变量计算接口配置(deps.apiConfig);
    if (!接口配置是否可用(resolvedVariableApi)) return null;
    const initialOpeningRepair = !isEdit && params.isOpeningRound === true ? params.openingVariableRepair : undefined;
    const variableApi = initialOpeningRepair ? 冻结开局变量输入(resolvedVariableApi) : resolvedVariableApi;
    initialOpeningRepair?.assertCurrent();
    params.signal?.throwIfAborted();

    const resolvedNpcNameContext = await buildNpcTemplateNameContext(params.baseState, params.openingConfig, params.playerInput);
    const npcNameContext = initialOpeningRepair ? 冻结开局变量输入(resolvedNpcNameContext) : resolvedNpcNameContext;

    const runtimeExtraPrompt = 按功能开关过滤提示词内容(
        构建运行时额外提示词(runtimeGameConfig.额外提示词 || '', split ? undefined : runtimeGameConfig),
        runtimeGameConfig
    );
    let preparedOpeningRequest: ReturnType<typeof textAIService.prepareVariableCalibrationRequest> | undefined;
    // 在拼接旧的全域规则、审计、世界书和状态 JSON 之前分流。
    if (split) {
        return runVariableSteps({
            params, api: variableApi, gameConfig: runtimeGameConfig,
            concurrency: mode === 'serial' ? 1 : deps.apiConfig?.功能模型占位?.变量生成并发数 ?? 3,
            extra: [runtimeExtraPrompt, 获取繁体输出指令(runtimeGameConfig)].filter(Boolean).join('\n'),
            validate: (result, control) => 校验并规整变量结果(result, control, false),
            checkBatch: commands => collectVariableCommandSafetyDiagnostics(commands, { ...params, npcNameContext })
        });
    }
    const worldPrompt = (() => {
        const hit = (Array.isArray(params.promptPool) ? params.promptPool : []).find((item) => item?.id === 'core_world');
        return typeof hit?.内容 === 'string' ? hit.内容.trim() : '';
    })();
    const realmPrompt = (() => {
        if (!启用修炼体系) return '';
        const hit = (Array.isArray(params.promptPool) ? params.promptPool : []).find((item) => item?.id === 'core_realm');
        const raw = typeof hit?.内容 === 'string' ? hit.内容.trim() : '';
        return raw.includes('开局后此处会被完整替换') ? '' : raw;
    })();
    const fandomPromptBundle = 构建同人运行时提示词包({
        openingConfig: params.openingConfig,
        worldPrompt,
        realmPrompt
    });
    const socialCompletenessAuditPrompt = isEdit ? '' : 构建社交档案完整性审计提示(params.baseState.社交, {
        femboyNsfwEnabled: 启用男娘NSFW内容,
        xianxiaMode: params.openingConfig?.题材模式 === '仙侠'
    });
    const dialogueNpcAuditPrompt = isEdit ? '' : 构建正文对白人物审计提示(params.parsedResponse, params.baseState, {
        xianxiaMode: params.openingConfig?.题材模式 === '仙侠'
    });
    const playerXianxiaAuditPrompt = !isEdit && params.openingConfig?.题材模式 === '仙侠' && 缺少仙侠字段((params.baseState as any)?.角色)
        ? '【当前主角仙侠字段审计】\n- 当前存档为仙侠模式，角色档案需要补齐/修正：灵根、灵根资质、当前灵力、最大灵力、当前神识、最大神识、丹田状态、道基状态、心魔值、功德、业力。'
        : '';
    const playerPrivateArchiveAuditPrompt = isEdit ? '' : 构建主角私密档案审计提示(params.baseState);
    const weatherAuditPrompt = isEdit ? '' : 构建环境天气审计提示(params.baseState);
    const variableRegistryPrompt = 构建变量路径登记提示(params.baseState as any);
    const femaleNameCandidatePrompt = isEdit ? '' : 构建女性姓名候选提示词({
        usedNames: 收集女性姓名候选已用名(params.baseState),
        seed: [
            params.baseState?.角色?.姓名,
            params.baseState?.环境?.时间,
            params.baseState?.环境?.大地点,
            params.baseState?.环境?.中地点,
            params.baseState?.环境?.小地点,
            params.baseState?.环境?.具体地点
        ].filter(Boolean).join('|'),
        count: 100,
        fandomEnabled: params.openingConfig?.同人融合?.enabled === true
    });
    const templateNameBlacklistPrompt = 构建模板姓名黑名单提示词();
    const existingItems = Array.isArray(params.baseState.角色?.物品列表) ? params.baseState.角色.物品列表 : [];
    const needsInventoryDedupAudit = !isEdit && existingItems.length > 0 && (
        params.isOpeningRound === true
        || existingItems.some((item: any) => (
            (typeof item?.ID === 'string' && item.ID.startsWith('bg_item_'))
            || item?.类型 === '储物'
            || /储物|乾坤袋|纳戒/.test(String(item?.名称 || ''))
        ))
    );
    const inventoryDedupAuditPrompt = needsInventoryDedupAudit
        ? [
            '【已有物品与储物容器防重清单】',
            '以下物品已存在于当前 `角色.物品列表`（请优先核对索引与 ID；需要补充属性/类型/描述/耐久/词条时请直接 `set 角色.物品列表[i].字段 = ...`，严禁再次 `push 角色.物品列表` 新增同名物品或第二个同类储物袋）：',
            ...existingItems.map((item: any, idx: number) => (
                `- [${idx}] ID=${String(item?.ID || '无')} | 名称=${String(item?.名称 || '未命名')} | 类型=${String(item?.类型 || '杂物')} | 当前装备部位=${String(item?.当前装备部位 || '无')}`
            ))
        ].join('\n')
        : '';
    const sectRosterAuditPrompt = (() => {
        if (isEdit || params.isOpeningRound !== true) return '';
        const roleSectId = String(params.baseState.角色?.所属门派ID || '').trim();
        const sectId = String(params.baseState.玩家门派?.ID || '').trim();
        const sectName = String(params.baseState.玩家门派?.名称 || '').trim();
        const isUnjoined = (!roleSectId || roleSectId === 'none' || roleSectId === '无')
            && (!sectId || sectId === 'none' || sectId === '无')
            && (!sectName || sectName === '无门无派' || sectName === '散修');
        if (isUnjoined) return '';
        const existingMembers = Array.isArray(params.baseState.玩家门派?.重要成员) ? params.baseState.玩家门派.重要成员 : [];
        if (existingMembers.filter((m: any) => m?.是否玩家本人 !== true).length >= 8) return '';
        return [
            '【开局门派梯队完整性强制要求】',
            `- 当前主角已存在所属宗门/组织（门派名：${sectName || sectId || roleSectId}），不得只在 \`玩家门派.重要成员[]\` 中保留主角本人。`,
            '- 本回合必须补全 `玩家门派.重要成员[]` 完整晋升梯队：最高层级的 `掌门` 严格只有 1 名（若已有掌门则不得再新增第二名掌门），且 `杂役弟子、外门弟子、内门弟子、真传弟子、执事、长老、副掌门、掌门` 这 8 个层级每层至少有 1 名具名成员（可结合世界观与宗门设定现场拟定姓名、身份、境界与性格简介）。'
        ].join('\n');
    })();
    // 修改变量是已结算变量的定向修正：额外提示词/世界书/同人摘要里的时间推进与
    // 状态结算规则会诱导模型顺带改时辰、精力、饱腹、口渴（实测「银两+1」改了 6-7 项），
    // 编辑模式只保留路径登记与繁体指令。
    const mergedExtraPrompt = isEdit ? [
        variableRegistryPrompt,
        获取繁体输出指令(runtimeGameConfig)
    ].filter(Boolean).join('\n\n') : [
        runtimeExtraPrompt,
        playerXianxiaAuditPrompt,
        playerPrivateArchiveAuditPrompt,
        inventoryDedupAuditPrompt,
        sectRosterAuditPrompt,
        weatherAuditPrompt,
        按功能开关过滤提示词内容(构建世界书注入文本({
            books: Array.isArray(params.worldbooks) ? params.worldbooks : [],
            scopes: ['variable_calibration'],
            environment: params.baseState.环境,
            social: params.baseState.社交,
            extraTexts: [
                params.playerInput,
                runtimeGameConfig.启用NSFW模式 === true ? 名器世界书触发词 : ''
            ],
            gameConfig: runtimeGameConfig
        }).combinedText, runtimeGameConfig),
        按功能开关过滤提示词内容(fandomPromptBundle.同人设定摘要, runtimeGameConfig),
        dialogueNpcAuditPrompt,
        socialCompletenessAuditPrompt,
        femaleNameCandidatePrompt,
        templateNameBlacklistPrompt,
        variableRegistryPrompt,
        获取繁体输出指令(runtimeGameConfig),
        按功能开关过滤提示词内容((params.extraPromptAppend || '').trim(), runtimeGameConfig)
    ].filter(Boolean).join('\n\n');

    const calibrationRulesContext = isEdit ? 构建数值公式速查提示词(runtimeGameConfig) : 构建变量相关规则提示词({
        promptPool: Array.isArray(params.promptPool) ? params.promptPool : [],
        gameConfig: runtimeGameConfig
    });
    const calibrationRulesContextWithFandom = isEdit ? calibrationRulesContext : [
        calibrationRulesContext,
        按功能开关过滤提示词内容(fandomPromptBundle.变量校准补丁, runtimeGameConfig),
        启用修炼体系 ? fandomPromptBundle.境界母板补丁 : ''
    ]
        .filter(Boolean)
        .join('\n\n');

    const 展开货币系统 = 获取展开货币系统(params.openingConfig?.modeRuntimeProfile);
    const 变量模型请求参数 = {
        stateJson: 序列化变量模型状态(params.baseState, {
            survivalNeedsEnabled: 启用饱腹口渴系统,
            cultivationSystemEnabled: 启用修炼体系
        }),
        expandedCurrencySystem: 展开货币系统,
        世界: params.baseState?.世界,
        openingConfig: params.openingConfig,
        response: params.parsedResponse,
        calibrationRulesContext: calibrationRulesContextWithFandom,
        worldEvolutionEnabled: params.worldEvolutionEnabled,
        worldEvolutionUpdated: params.worldEvolutionUpdated === true,
        builtinPromptEntries: params.builtinPromptEntries,
        survivalNeedsEnabled: 启用饱腹口渴系统,
        cultivationSystemEnabled: 启用修炼体系,
        recentRounds: params.recentRounds,
        isOpeningRound: !isEdit && params.isOpeningRound === true,
        openingTaskContext: isEdit ? undefined : params.openingTaskContext,
        variableEditRequest: params.variableEditRequest,
        onEditReply: isEdit ? params.onEditReply : undefined,
        ...(initialOpeningRepair ? { captureOpeningRequest: true } : {})
    };
    const 独立GPT模式 = runtimeGameConfig.独立APIGPT模式?.变量生成 === true;
    preparedOpeningRequest = initialOpeningRepair
        ? textAIService.prepareVariableCalibrationRequest(变量模型请求参数, variableApi, mergedExtraPrompt, 独立GPT模式)
        : undefined;
    /**
     * 变量模型的命令块截断后往往仍能解析出**部分合法子集**（`解析命令块` 有 JSON 修复与逐行降级），
     * 所以 `dedupedCommands.length === 0` 的兜底不会触发，会出现「一半变量命令被静默合并」。
     * 这里用统一的完整性保护：走流式时校验结束标记，疑似被上游掐断就降级非流式重试一次。
     */
    const 请求变量模型 = async (retryHint = '', prefetchedRawText?: string, control?: 开局变量补写控制) => {
        control?.assertCurrent();
        params.signal?.throwIfAborted();
        const 附加提示词 = [mergedExtraPrompt, retryHint].filter(Boolean).join('\n\n');
        const onDelta = params.onStreamDelta ? (delta: string, accumulated: string) => {
            control?.assertCurrent();
            params.signal?.throwIfAborted();
            params.onStreamDelta?.(delta, accumulated);
        } : undefined;
        const 发起请求 = async (stream: boolean, onEnd?: Parameters<typeof textAIService.executePreparedVariableCalibrationUpdate>[3]) => {
            control?.assertCurrent();
            params.signal?.throwIfAborted();
            const result = preparedOpeningRequest
                ? await textAIService.executePreparedVariableCalibrationUpdate(preparedOpeningRequest, params.signal, stream ? onDelta : undefined, onEnd, prefetchedRawText)
                : await textAIService.generateVariableCalibrationUpdate(变量模型请求参数, variableApi, params.signal, 附加提示词,
                    stream ? onDelta : undefined, 独立GPT模式, onEnd, prefetchedRawText);
            // 迟到的断流结果不能触发旧批次的完整性降级请求。
            control?.assertCurrent();
            params.signal?.throwIfAborted();
            return result;
        };
        let discardedStreamText: string | undefined;
        let integrityFailureReason: string | undefined;
        const 结果 = await 执行带完整性校验的请求({
            功能名: isEdit ? '修改变量' : '变量生成',
            强制非流式: !params.onStreamDelta,
            // 截断的命令块仍能解析出**部分合法命令**，`dedupedCommands.length === 0` 的兜底不触发，
            // 会静默合并一半变量命令。重试也失败时必须整体丢弃，宁可本轮不校正变量。
            重试失败处置: '抛出错误',
            发起流式请求: async (streamOptions) => {
                const streamResult = await 发起请求(true, streamOptions.onStreamEnd);
                discardedStreamText = streamResult?.rawText;
                return streamResult;
            },
            发起非流式请求: () => 发起请求(false),
            onFallback: (info) => {
                if (isEdit) {
                    // 上游错误详情可能回显请求消息；本次要求不进入诊断日志。
                    console.warn('[修改变量] 流式完整性保护', { 重试失败: info.重试失败 === true });
                    return;
                }
                if (info.重试失败) {
                    console.warn('[变量生成] 降级非流式重试仍失败，丢弃本次不完整结果', info);
                    return;
                }
                if (!params.signal?.aborted) {
                    const block = typeof discardedStreamText === 'string' ? inspectVariableCommandBlock(discardedStreamText) : undefined;
                    const detail = block && block.kind !== 'complete' && block.kind !== 'absent'
                        ? describeVariableCommandBlockIssue(block.kind) + ' '
                        : block?.kind === 'complete' && block.recoveredUnclosed
                            ? describeVariableCommandBlockIssue('unclosed') + ' ' : '';
                    integrityFailureReason = `${detail}${describeVariableReplyInterruption(info) || 'AI 流式响应疑似中断。'}`;
                    记录变量校验失败(control ? '开局变量流式生成' : '变量流式生成',
                        `${integrityFailureReason}已改用非流式重新请求。`, discardedStreamText);
                }
                console.warn('[变量生成] 流式输出疑似被上游中断，降级为非流式重新生成', info);
            }
        }).catch((error: unknown) => {
            params.signal?.throwIfAborted();
            control?.assertCurrent();
            if (error instanceof Error && error.name === 'StreamIntegrityError' && integrityFailureReason) {
                error.message = `${integrityFailureReason}自动改用非流式重新生成也失败，本次命令未写入。`;
            }
            throw error;
        });
        return 结果.结果;
    };

    async function 校验并规整变量结果(
        result: Awaited<ReturnType<typeof textAIService.executePreparedVariableCalibrationUpdate>>,
        openingRepair = initialOpeningRepair,
        使用预取结果 = false
    ): Promise<变量模型校准结果> {
        openingRepair?.assertCurrent();
        params.signal?.throwIfAborted();
        const baseCommands = !isEdit && Array.isArray(params.parsedResponse?.tavern_commands)
            ? params.parsedResponse.tavern_commands
            : [];
        const existingKeys = new Set(baseCommands.map(序列化命令去重键));
        const originalCommands = Array.isArray(result.commands) ? result.commands : [];
        const inspected = openingRepair ? inspectOpeningVariableReply(result.rawText, originalCommands, result.openingRequest?.end) : undefined;
        const 记录本次校验失败 = (detail: string) => 记录变量校验失败(openingRepair ? '开局变量生成' : '变量生成', detail, result.rawText);
        if (inspected && 'reason' in inspected) {
            记录本次校验失败(inspected.reason);
            throw new 开局变量补写失败(`开局变量回复未通过校验：${inspected.reason}\n本批命令未写入。`);
        }
        if (!openingRepair && !isEdit) {
            // 普通回合保留现有多段/无标签等兼容格式，仅拦截明确没有正常闭合的标签。
            const block = inspectVariableCommandBlock(result.rawText);
            if (block.kind === 'unclosed' || block.kind === 'malformed' || block.kind === 'unexpectedClose') {
                const reason = describeVariableCommandBlockIssue(block.kind);
                记录本次校验失败(reason);
                throw Object.assign(new Error(`变量回复未通过校验：${reason} 本批命令未写入。`), { parseDetail: reason });
            }
        }
        const slots: Array<{ command: TavernCommand; issue?: OpeningVariableRepairIssue }> = inspected && 'slots' in inspected
            ? inspected.slots : originalCommands.map(command => ({ command }));
        const allEntries = slots.map(({ command, issue }, index) => ({
            command: 归一化亲密边界档案命令键(split && !issue ? normalizeStepCommand(command, params.baseState) : command, params.baseState), index, issue
        }));
        let accepted: OpeningVariableCommandEntry[] = [];
        const issues = new Map<number, OpeningVariableRepairIssue[]>();
        const addIssue = (target: Map<number, OpeningVariableRepairIssue[]>, index: number, issue: OpeningVariableRepairIssue) => {
            const existing = target.get(index) || [];
            if (!existing.some(item => item.code === issue.code && item.reason === issue.reason && item.source === issue.source)) {
                target.set(index, [...existing, issue]);
            }
        };
        const rejectedReports: string[] = [];
        for (const entry of allEntries) {
            const { command, index } = entry;
            // 空对象没有交易事实，不创建缺失账本，更不能清空已有账本。
            if (split && !entry.issue && command.action === 'set' && normalizeStateCommandKey(command.key) === 'gameState.世界.场所交易账本'
                && command.value && typeof command.value === 'object' && !Array.isArray(command.value) && !Object.keys(command.value).length) continue;
            const validation = entry.issue ?? validateVariableCommandBasics(command, params.baseState, split || Boolean(openingRepair));
            if (validation) {
                addIssue(issues, index, { ...validation, source: 'basic' });
                rejectedReports.push(`第 ${index + 1} 条变量命令已拦截（${command.action} ${normalizeStateCommandKey(command.key)}）：${validation.reason}`);
                continue;
            }
            const dedupeKey = 序列化命令去重键(command);
            if (existingKeys.has(dedupeKey)) continue;
            existingKeys.add(dedupeKey);
            accepted.push(entry);
        }

        if (split && !openingRepair && issues.size) throw new Error(rejectedReports.join('；'));
        if (isEdit && issues.size > 0) throw new 变量修改未应用('模型返回了未登记或不合法的变量命令，已保留原结果。');
        const safetyContext = { ...params, npcNameContext };
        const formatResult = (finalCommands: TavernCommand[], validationReports: string[] = []): 变量模型校准结果 => ({
            commands: finalCommands,
            reports: [...(Array.isArray(result.reports) ? result.reports : []), ...validationReports]
                .map(item => (item || '').trim()).filter(Boolean),
            rawText: typeof result.rawText === 'string' ? result.rawText : '',
            model: variableApi.model
        });

        if (openingRepair && inspected) {
            const 收集开局校验诊断 = (entries: OpeningVariableCommandEntry[], output: Map<number, OpeningVariableRepairIssue[]>) => {
                if (!entries.length) return;
                const commands = entries.map(entry => entry.command);
                const safety = collectVariableCommandSafetyDiagnostics(commands, safetyContext);
                for (const { code, reason, commandIndices } of safety) {
                    if (!commandIndices.length || commandIndices.some(i => !entries[i])) {
                        // 不能在归因未知时把健康的命令也交给模型重跑。
                        throw new 开局变量补写失败(`角色安全校验发现问题，但无法定位到单条命令：${reason}\n本批命令未写入。`);
                    }
                    for (const i of commandIndices) addIssue(output, entries[i].index, { code, reason, source: 'guard' });
                }
                if (!safety.length) {
                    // 落地处理内的拒绝也参与补写；仅在校验过安全的序列上模拟，不触发状态更新。
                    for (const { index, code, reason } of openingRepair.validateExecution?.(commands) || []) {
                        const entry = entries[index];
                        if (!entry) throw new 开局变量补写失败(`落地预检发现问题，但无法定位到单条命令：${reason}\n本批命令未写入。`);
                        addIssue(output, entry.index, { code: code || 'safety', reason, source: 'execution' });
                    }
                }
            };
            // 被拦截的命令可能是之后索引/联动字段的前提。反复收集到剩余命令全通过，不按数量退回全量重做。
            const 格式化开局校验诊断 = () => [...issues].sort(([left], [right]) => left - right).map(([index, findings]) =>
                `第 ${index + 1} 条命令（${normalizeStateCommandKey(allEntries[index].command.key)}）：${[...new Set(findings.map(issue => issue.reason))].join('；')}`
            ).join('\n');
            try {
                while (accepted.length) {
                    const found = new Map<number, OpeningVariableRepairIssue[]>();
                    收集开局校验诊断(accepted, found);
                    if (!found.size) break;
                    for (const [index, findings] of found) for (const issue of findings) addIssue(issues, index, issue);
                    accepted = accepted.filter(entry => !found.has(entry.index));
                }
            } catch (error) {
                openingRepair.assertCurrent();
                params.signal?.throwIfAborted();
                if (error instanceof Error && error.name === 'AbortError') throw error;
                const reason = error instanceof 开局变量补写失败 ? error.message : '角色安全校验或落地预检未能完成，本批命令未写入。';
                const detail = [reason, 格式化开局校验诊断()].filter(Boolean).join('\n');
                记录本次校验失败(detail);
                throw new 开局变量补写失败(detail);
            }
            if (!issues.size) return formatResult(accepted.map(entry => entry.command));
            记录本次校验失败(格式化开局校验诊断());
            const targets = [...issues].sort(([left], [right]) => left - right).map(([index, findings]) => createOpeningVariableRepairTarget({
                entry: allEntries[index], issues: findings, baseState: params.baseState, storyCommands: baseCommands, accepted
            }));
            // 预取批次的首轮是主剧情请求+完整回答：独立变量请求从未发送、变量分节也只是回答的一部分，
            // 用它们配对会丢掉省次数协议、主剧情专属背景与分节外正文。独立批次（含全量重 Roll）仍用冻结请求配对。
            const 预取首轮 = 使用预取结果 && params.prefetchedFirstRound?.messages.length && params.prefetchedFirstRound.rawText.trim()
                ? params.prefetchedFirstRound : undefined;
            const runRepair = 创建开局变量补写执行器({
                targets, accepted, response: params.parsedResponse, baseState: params.baseState,
                firstText: 预取首轮?.rawText ?? result.rawText,
                prefix: 预取首轮 ? undefined : result.openingRequest?.prefix,
                initialMessages: 预取首轮?.messages ?? result.openingRequest?.messages ?? preparedOpeningRequest?.messages ?? [],
                api: variableApi, signal: params.signal,
                timeoutMs: 获取游玩请求超时毫秒(runtimeGameConfig.游玩请求超时设置).firstResponseMs,
                languageDirective: 获取繁体输出指令(runtimeGameConfig), control: openingRepair,
                merge: (repairs, summary) => {
                    const failedAgain = new Map<number, OpeningVariableRepairIssue[]>();
                    const keys = new Set([...baseCommands, ...accepted.map(entry => entry.command)].map(序列化命令去重键));
                    const writeOwners = new Map<string, number>();
                    const merged = [...accepted];
                    for (const [index, replacements] of [...repairs].sort(([left], [right]) => left - right)) {
                        for (const command of replacements) {
                            const validation = validateVariableCommandBasics(command, params.baseState, true);
                            if (validation) {
                                addIssue(failedAgain, index, { ...validation, source: 'basic' });
                                continue;
                            }
                            const key = 序列化命令去重键(command);
                            if (keys.has(key)) {
                                addIssue(failedAgain, index, { code: 'safety', reason: '补写命令与已保留或其他补写命令重复，不要重复结算。', source: 'execution' });
                                continue;
                            }
                            const writeKey = `${command.action}:${normalizeStateCommandKey(command.key)}`;
                            const owner = writeOwners.get(writeKey);
                            if (owner !== undefined && owner !== index && command.action === 'set') {
                                addIssue(failedAgain, index, { code: 'safety', reason: '与其他补写槽写入同一字段冲突，请只保留一处修正。', source: 'execution' });
                                continue;
                            }
                            writeOwners.set(writeKey, index);
                            keys.add(key);
                            merged.push({ index, command });
                        }
                    }
                    if (failedAgain.size) throw new 开局变量补写复验失败(failedAgain);
                    merged.sort((left, right) => left.index - right.index);
                    收集开局校验诊断(merged, failedAgain);
                    if (failedAgain.size) throw new 开局变量补写复验失败(failedAgain);
                    const skippedText = summary.omittedCount ? `，未落地 ${summary.omittedCount} 条不适用的命令` : '';
                    return { ...formatResult(merged.map(entry => entry.command),
                        [`开局变量补写：保留 ${accepted.length} 条，修正 ${summary.repairedCount ?? 0} 条${skippedText}。`]), openingRepair: summary };
                }
            });
            openingRepair.onPrepared(runRepair);
            return runRepair();
        }

        const commands = accepted.map(entry => entry.command);
        try {
            校验变量命令角色安全(commands, safetyContext);
        } catch (error) {
            if (isEdit) throw new 变量修改未应用('模型返回的命令未通过角色或变量安全校验，已保留原结果。');
            const reason = error instanceof Error ? error.message : '变量命令未通过角色安全校验。';
            记录本次校验失败([...rejectedReports, reason].join('\n'));
            throw error;
        }
        if (!isEdit && rejectedReports.length) 记录本次校验失败(rejectedReports.join('\n'));
        return formatResult(commands, rejectedReports);
    }

    const 构建变量重试提示 = (error: any, rawText?: string): string => [
        '【自动重试：变量生成结果未通过前端校验】',
        `失败原因：${error?.parseDetail || error?.message || String(error || '未知错误')}`,
        isEdit ? '请基于同一份已结算变量重新输出最小修改命令；不要重算回合或补齐无关变量。'
            : '请基于同一正文和同一当前变量状态重新生成一版完整变量结果。',
        '不要解释错误；不要输出补丁说明；直接重新输出 <thinking>、<说明>、<命令> 三个顶层标签。',
        '必须避开失败原因中指出的问题；若涉及已有 NPC，只允许更新字段，不得删除、替换、改名或整组覆盖社交列表。',
        rawText ? `【上一版未通过校验的变量模型原始输出】\n${rawText}` : ''
    ].filter(Boolean).join('\n\n');

    if (initialOpeningRepair) {
        const 执行完整批次 = async (control: 开局变量补写控制, prefetchedRawText?: string): Promise<变量模型校准结果> => {
            const batchControl: 开局变量补写控制 = {
                ...control,
                // 首次 run 在调用处附上冻结基态的预检；新批控制通常只重绑进度/代次回调。
                validateExecution: control.validateExecution ?? initialOpeningRepair.validateExecution,
                getModelCapacity: control.getModelCapacity ?? initialOpeningRepair.getModelCapacity
            };
            batchControl.assertCurrent();
            params.signal?.throwIfAborted();
            const result = await 请求变量模型('', prefetchedRawText, batchControl);
            return 校验并规整变量结果(result, batchControl, typeof prefetchedRawText === 'string');
        };
        const runFullGeneration: 重新生成开局变量 = control => 执行完整批次(control);
        initialOpeningRepair.assertCurrent();
        // 不依赖网络成功后的 continuation prefix；首请求失败时也保留同一完整入口。
        initialOpeningRepair.onFullGenerationPrepared?.(runFullGeneration);
        return 执行完整批次(initialOpeningRepair, params.prefetchedRawText);
    }

    const firstResult = await 请求变量模型('', isEdit ? undefined : params.prefetchedRawText);
    try {
        return await 校验并规整变量结果(firstResult);
    } catch (error: any) {
        if (params.signal?.aborted || error?.name === 'AbortError' || error instanceof 开局变量补写失败) throw error;
        const retryResult = await 请求变量模型(构建变量重试提示(error, isEdit ? undefined : firstResult.rawText));
        return 校验并规整变量结果(retryResult);
    }
};
