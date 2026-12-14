import { 构建地点树, 地点路径匹配分支 } from '../../utils/locationTree';
import { 提取NPC位置记录 } from '../../utils/mapNpcLocation';
import { 补录公开局外人物 } from '../../utils/publicOffscreenNpcs';
import type { TavernCommand } from '../../types';
import { hasExplicitReviewTimeEvidence, reviewNarratorTimeFacts } from './variableReviewTimeEvidence';
import { 校准角色数值范围 } from './variableCalibration';
import { 合并定向规范化变化, 变量值相同, type VariableEditRoot } from './variableEditState';
import { variableReviewCommandTouchesExcludedData } from './variableReviewSnapshot';
import { validateVariableCommandBasics, 校验变量命令角色安全, 归一化亲密边界档案命令键, variableCommandProtectionCode, readVariableCommandValue, type VariableCommandRejectionCode } from './variableCommandValidation';
import type { NpcTemplateNameContext } from '../../utils/npcTemplateNamePolicy';
import { normalizeNpcNameKey, isMultilingualNpcName, isNpcNameFormatValid, hasNpcNamePollution, textMentionsNpcName, 是代称式NPC称呼, 生成NPC稳定ID } from '../../utils/npcName';
import { 是否含姓名叙事污染 } from '../../utils/dialogueSpeakerGuard';
import {
    GameResponse,
    角色数据结构,
    环境信息结构,
    世界数据结构,
    战斗状态结构,
    详细门派结构,
    剧情系统结构,
    剧情规划结构,
    女主剧情规划结构,
    同人剧情规划结构,
    同人女主剧情规划结构
} from '../../types';
import { 检查汇率, 更新地点在场时间, 补充寰宇固定汇率, 获取节点到根路径, 构建汇率生成提示, 是否汇率过期 } from '../../utils/economyRules';
import { 获取展开货币系统 } from '../../utils/apiConfig';
import { applyStateCommand, normalizeStateCommandKey } from '../../utils/stateHelpers';
import { 规范化任务列表自动结算 } from '../../utils/taskCompat';
import { 结算已完成任务奖励 } from '../../utils/taskRewards';
import { sanitizeInventoryCommand } from './inventoryCommandGuard';
import { isDisposableReviewCleanup } from './variableReviewCleanup';
import { approvedEquipmentReviewMoves, isApprovedEquipmentReviewCommand } from './variableReviewEquipment';
import { 姓名含已知中文姓氏 } from '../../utils/chineseName';
import { 合并保留既有NPC列表, 命令存在社交删除风险, 是否占位名, 查找姓名保护对应NPC, 检测NPC姓名改写风险命令, 提取NPC档案覆写风险命令索引 } from '../../utils/npcRetentionGuard';
import { 提取NPC境界回退风险命令索引 } from '../../utils/npcRealmRegressionGuard';
import type { 境界配置 } from '../../utils/realmConfig';
import { 提取NPC死亡风险命令索引, 状态效果是死亡判定 } from '../../utils/npcDeathGuard';
import { 构建体内射精记录, 推进社交孕产状态, 规范化孕产时间 } from '../../utils/reproduction';
import { 自动增加BaseAmount } from '../../utils/currencyDisplay';
import { consumeScriptedMoneyDelta, peekScriptedMoneyDelta } from '../../utils/scriptedMoneyReconciler';
import { 提取金钱命令字段, 同步金钱命令写入 } from './stateTransforms';
import { 收集在档人物名集合, 校准规划关联人物一致性 } from '../../utils/planningConsistency';
import { 净化主角姓名命令 } from '../../utils/protagonistNameGuard';
import { 净化开局建档硬字段命令 } from '../../utils/openingProfileGuard';
import { 物品本体是储物容器 } from '../../utils/storageCarry';

/** 判断是否为具体地点变更命令（多货币汇率系统用） */
const 是否具体地点变更命令 = (key: string): boolean => {
    return ['环境.具体地点', '环境.位置', '环境.大地点', '环境.中地点', '环境.小地点'].includes(key);
};

/** 判断文本是否实质为空 */
const 实质为空文本 = (value: unknown): boolean => (
    value === undefined || value === null || (typeof value === 'string' && !value.trim())
);

/**
 * 合并保留势力列表名称：
 * 当 AI 命令部分更新势力导致某个势力的名称变成占位名时，
 * 用旧列表中对应 ID 的真实名称恢复。
 */
const 合并保留势力列表名称 = (previousList: any[], nextList: any[]): any[] => {
    if (!Array.isArray(previousList) || previousList.length <= 0) return nextList;
    if (!Array.isArray(nextList)) return [];
    // 预建 ID → 旧势力 映射和 名称 → 旧势力 映射
    const prevById = new Map<string, any>();
    const prevByName = new Map<string, any>();
    previousList.forEach((faction: any) => {
        if (!faction || typeof faction !== 'object') return;
        const id = typeof faction.ID === 'string' ? faction.ID.trim() : '';
        const name = typeof faction.名称 === 'string' ? faction.名称.trim() : '';
        if (id) prevById.set(id, faction);
        if (name && !是否占位名(name)) prevByName.set(name, faction);
    });
    return nextList.map((faction: any, index: number) => {
        if (!faction || typeof faction !== 'object') return faction;
        const name = typeof faction.名称 === 'string' ? faction.名称.trim() : '';
        const id = typeof faction.ID === 'string' ? faction.ID.trim() : '';
        // 如果名称有效且不是占位名，不需要恢复
        if (name && !是否占位名(name)) return faction;
        // 尝试用 ID 匹配旧势力
        const prevFaction = id && prevById.has(id) ? prevById.get(id) : undefined;
        if (prevFaction && typeof prevFaction.名称 === 'string' && prevFaction.名称.trim() && !是否占位名(prevFaction.名称)) {
            return { ...faction, 名称: prevFaction.名称 };
        }
        // 尝试用名称占位名对应的旧索引匹配（如果 ID 也匹配不上，用索引兜底）
        if (是否占位名(name) && index < previousList.length) {
            const prevByIndex = previousList[index];
            if (prevByIndex && typeof prevByIndex.名称 === 'string' && prevByIndex.名称.trim() && !是否占位名(prevByIndex.名称)) {
                // 仅当 ID 也匹配或两边 ID 都不存在时才用索引匹配
                const prevId = typeof prevByIndex.ID === 'string' ? prevByIndex.ID.trim() : '';
                if (!id || !prevId || id === prevId) {
                    return { ...faction, 名称: prevByIndex.名称 };
                }
            }
        }
        return faction;
    });
};

/**
 * 合并保留功法列表名称：
 * 当 AI 命令部分更新功法导致某个功法的名称变成 "未命名功法N" 时，
 * 用旧列表中对应索引的真实名称恢复。
 */
const 合并保留功法列表名称 = (previousList: any[], nextList: any[]): any[] => {
    if (!Array.isArray(previousList) || previousList.length <= 0) return nextList;
    if (!Array.isArray(nextList)) return [];
    // 预建 名称 → 旧功法 映射（只保存非占位名的功法）
    const prevByName = new Map<string, any>();
    previousList.forEach((skill: any) => {
        if (!skill || typeof skill !== 'object') return;
        const name = typeof skill.名称 === 'string' ? skill.名称.trim() : '';
        if (name && !是否占位名(name)) prevByName.set(name.toLowerCase(), skill);
    });
    return nextList.map((skill: any, index: number) => {
        if (!skill || typeof skill !== 'object') return skill;
        const name = typeof skill.名称 === 'string' ? skill.名称.trim() : '';
        // 如果名称有效且不是占位名，不需要恢复
        if (name && !是否占位名(name)) return skill;
        // 策略1：同索引匹配 — 如果旧列表同索引有真实名称，且 ID 一致（或两边都没有ID）
        if (index < previousList.length) {
            const prevByIndex = previousList[index];
            if (prevByIndex && typeof prevByIndex.名称 === 'string' && prevByIndex.名称.trim() && !是否占位名(prevByIndex.名称)) {
                const prevId = typeof prevByIndex.ID === 'string' ? prevByIndex.ID.trim() : '';
                const nextId = typeof skill.ID === 'string' ? skill.ID.trim() : '';
                // ID 一致或两边都没有 ID 时用索引匹配
                if (!prevId || !nextId || prevId === nextId) {
                    return { ...skill, 名称: prevByIndex.名称 };
                }
                // ID 不一致（顺序打乱），跳过索引匹配，fallback 到类型+品质匹配
            }
        }
        // 策略2：旧列表中查找匹配项（类型+品质组合匹配或循环遍历）
        // 如果新值有非占位名的类型和品质字段，尝试在旧列表中找到相同类型+品质的功法
        const skillType = typeof skill.类型 === 'string' ? skill.类型.trim() : '';
        const skillQuality = typeof skill.品质 === 'string' ? skill.品质.trim() : '';
        if (skillType || skillQuality) {
            for (const prevSkill of previousList) {
                if (!prevSkill || typeof prevSkill !== 'object') continue;
                const prevName = typeof prevSkill.名称 === 'string' ? prevSkill.名称.trim() : '';
                if (!prevName || 是否占位名(prevName)) continue;
                const prevType = typeof prevSkill.类型 === 'string' ? prevSkill.类型.trim() : '';
                const prevQuality = typeof prevSkill.品质 === 'string' ? prevSkill.品质.trim() : '';
                if (skillType === prevType && skillQuality === prevQuality) {
                    return { ...skill, 名称: prevName };
                }
            }
        }
        return skill;
    });
};

const 占位开局时间 = '1:01:01:00:00';

const 解析标准时间天值 = (raw?: string): number | null => {
    if (typeof raw !== 'string') return null;
    const match = raw.trim().match(/^(\d{1,6}):(\d{1,2}):(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (![year, month, day].every(Number.isFinite)) return null;
    return (Math.trunc(year) * 12 + Math.max(0, Math.trunc(month) - 1)) * 31 + Math.max(0, Math.trunc(day) - 1);
};

const 解析标准时间分值 = (raw?: string): number | null => {
    if (typeof raw !== 'string') return null;
    const match = raw.trim().match(/^(\d{1,6}):(\d{1,2}):(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if (![year, month, day, hour, minute].every(Number.isFinite)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
    const dayValue = (Math.trunc(year) * 12 + Math.max(0, Math.trunc(month) - 1)) * 31 + Math.max(0, Math.trunc(day) - 1);
    return ((dayValue * 24) + Math.trunc(hour)) * 60 + Math.trunc(minute);
};

const 是否环境时间命令 = (rawKey: string): boolean => {
    const normalizedKey = normalizeStateCommandKey(rawKey);
    return normalizedKey === 'gameState.环境.时间';
};

const 环境高层地点字段集合 = new Set([
    'gameState.环境.大地点',
    'gameState.环境.中地点',
    'gameState.环境.小地点'
]);

const 是否环境高层地点命令 = (rawKey: string): boolean => {
    const normalizedKey = normalizeStateCommandKey(rawKey);
    return 环境高层地点字段集合.has(normalizedKey);
};

const 读取环境地点字段 = (env: 环境信息结构 | undefined, rawKey: string): string => {
    const normalizedKey = normalizeStateCommandKey(rawKey);
    if (normalizedKey === 'gameState.环境.大地点') return typeof env?.大地点 === 'string' ? env.大地点 : '';
    if (normalizedKey === 'gameState.环境.中地点') return typeof env?.中地点 === 'string' ? env.中地点 : '';
    if (normalizedKey === 'gameState.环境.小地点') return typeof env?.小地点 === 'string' ? env.小地点 : '';
    return '';
};

const 规范化地点证据文本 = (value: unknown): string => (
    typeof value === 'string'
        ? value.replace(/[\s"'“”‘’`<>《》【】\[\]（）(){}，,。.!！?？:：;；、/\\|_-]+/g, '').toLowerCase()
        : ''
);

const 文本包含地点证据 = (factText: string, location: string): boolean => {
    const normalizedFact = 规范化地点证据文本(factText);
    const normalizedLocation = 规范化地点证据文本(location);
    if (!normalizedFact || !normalizedLocation) return false;
    if (normalizedFact.includes(normalizedLocation)) return true;
    return normalizedLocation.length >= 3 && normalizedLocation.includes(normalizedFact);
};

const 是否缺少高层地点变更依据 = (
    rawKey: string,
    currentEnv: 环境信息结构 | undefined,
    newValue: unknown,
    responseFactText: string
): boolean => {
    if (!是否环境高层地点命令(rawKey)) return false;
    if (typeof newValue !== 'string') return true;
    const nextLocation = newValue.trim();
    if (!nextLocation) return true;
    const previousLocation = 读取环境地点字段(currentEnv, rawKey).trim();
    if (!previousLocation || 规范化地点证据文本(previousLocation) === 规范化地点证据文本(nextLocation)) return false;
    return !文本包含地点证据(responseFactText, nextLocation);
};

const 是否游戏初始时间命令 = (rawKey: string): boolean => {
    const normalizedKey = normalizeStateCommandKey(rawKey || '');
    if (normalizedKey === 'gameState.游戏初始时间') return true;
    const trimmed = (rawKey || '').trim();
    return trimmed === '游戏初始时间' || trimmed === 'gameState.游戏初始时间';
};

const 是否女主规划命令 = (rawKey: string): boolean => {
    const normalizedKey = normalizeStateCommandKey(rawKey || '');
    return normalizedKey === 'gameState.女主剧情规划'
        || normalizedKey.startsWith('gameState.女主剧情规划.')
        || normalizedKey.startsWith('gameState.女主剧情规划[')
        || normalizedKey === 'gameState.同人女主剧情规划'
        || normalizedKey.startsWith('gameState.同人女主剧情规划.')
        || normalizedKey.startsWith('gameState.同人女主剧情规划[');
};

const 是否时间回退或异常重置 = (oldTime: unknown, newValue: unknown): boolean => {
    const newCanonical = typeof newValue === 'string' ? newValue.trim() : '';
    if (!newCanonical) return true;
    if (newCanonical === 占位开局时间) return true;
    const newMinutes = 解析标准时间分值(newCanonical);
    if (newMinutes == null) return true;
    const oldCanonical = typeof oldTime === 'string' ? oldTime.trim() : '';
    if (!oldCanonical || oldCanonical === 占位开局时间) return false;
    const oldMinutes = 解析标准时间分值(oldCanonical);
    if (oldMinutes == null) return false;
    return newMinutes < oldMinutes;
};

export type 响应命令处理状态 = {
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

export type 响应命令处理依赖 = {
    规范化环境信息: (envLike?: any) => 环境信息结构;
    规范化社交列表: (raw?: any[], options?: { 合并同名?: boolean }) => any[];
    规范化世界状态: (raw?: any) => 世界数据结构;
    规范化战斗状态: (raw?: any) => 战斗状态结构;
    规范化门派状态: (raw?: any) => 详细门派结构;
    规范化剧情状态: (raw?: any) => 剧情系统结构;
    规范化剧情规划状态: (raw?: any) => 剧情规划结构;
    规范化女主剧情规划状态: (raw?: any) => 女主剧情规划结构 | undefined;
    规范化同人剧情规划状态: (raw?: any) => 同人剧情规划结构 | undefined;
    规范化同人女主剧情规划状态: (raw?: any) => 同人女主剧情规划结构 | undefined;
    规范化角色物品容器映射: (raw?: any, options?: { 当前时间?: unknown; 事件文本?: string; 启用饱腹口渴系统?: boolean; 题材模式?: unknown }) => 角色数据结构;
    角色规范化选项?: { 启用饱腹口渴系统?: boolean; 题材模式?: unknown; modeRuntimeProfile?: any; 补建缺失装备引用?: boolean };
    境界配置?: 境界配置;
    获取运行时配置?: () => Parameters<typeof 检查汇率>[3];
    战斗结束自动清空: (battle: 战斗状态结构, story?: 剧情系统结构) => 战斗状态结构;
    设置角色?: (value: 角色数据结构) => void;
    设置环境?: (value: 环境信息结构) => void;
    设置社交?: (value: any[]) => void;
    设置世界?: (value: 世界数据结构) => void;
    设置战斗?: (value: 战斗状态结构) => void;
    设置玩家门派?: (value: 详细门派结构) => void;
    设置任务列表?: (value: any[]) => void;
    设置约定列表?: (value: any[]) => void;
    设置剧情?: (value: 剧情系统结构) => void;
    设置剧情规划?: (value: 剧情规划结构) => void;
    设置女主剧情规划?: (value: 女主剧情规划结构 | undefined) => void;
    设置同人剧情规划?: (value: 同人剧情规划结构 | undefined) => void;
    设置同人女主剧情规划?: (value: 同人女主剧情规划结构 | undefined) => void;
    命令后校准?: (state: 响应命令处理状态) => { state: 响应命令处理状态; corrections?: string[] } | 响应命令处理状态;
};

const 归一化文本键 = normalizeNpcNameKey;

const 噪声对白发送者片段正则 = /(?:轻声|低声|细语|小声|柔声|温声|沉声|冷声|厉声|压低|喃喃|喃语|嘀咕|说道|说着|问道|答道|开口|补充|解释|提醒|笑着|苦笑|皱眉|抬眼|抬头|看向|望向|回头|点头|摇头|叹息|擦净|将|把|并|却|已经|刚刚)/;
const 噪声对白发送者收尾正则 = /(?:地|着|了|道|问|说)$/;
const 噪声对白发送者完整短语正则 = /^(?:(?:他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人))?(?:只能|只好|只得|不得不|勉强|连忙|赶紧|急忙|仍旧|还是|却|并|但|又|便|就|再)?(?:强辩|辩解|解释|补充|提醒|回答|答话|应声|开口|说道|说着|问道|答道|低声|轻声|沉声|苦笑|皱眉|点头|摇头|叹息|看向|望向|回头|抬眼|抬头|擦净)$/;

const 是否噪声对白发送者 = (sender: string): boolean => {
    const name = (sender || '').trim();
    if (!name || hasNpcNamePollution(sender)) return true;
    if (!isNpcNameFormatValid(sender) || 是否含姓名叙事污染(sender)) return true;
    if (isMultilingualNpcName(name)) return false;
    if (/[，。！？；：、,.!?;:\s\n\r]/.test(name)) return true;
    if (/^[\u4e00-\u9fa5]{2,4}$/u.test(name) && !姓名含已知中文姓氏(name)) return true;
    if (噪声对白发送者完整短语正则.test(name)) return true;
    if (/^(?:他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人).{1,10}$/.test(name) && 噪声对白发送者片段正则.test(name)) return true;
    if (name.length >= 4 && 噪声对白发送者收尾正则.test(name) && 噪声对白发送者片段正则.test(name)) return true;
    return false;
};

const 是否对白NPC发送者 = (senderRaw: unknown, playerNameRaw: unknown): boolean => {
    const sender = typeof senderRaw === 'string' ? senderRaw.trim() : '';
    if (!sender) return false;
    if (/^【?(?:旁白|判定|NSFW判定|免责声明|系统|旁述|叙述|作者|提示|错误|主神|公告)】?$/i.test(sender)) return false;
    if (/^(?:disclaimer|system|narrator|assistant|user)$/i.test(sender)) return false;
    if (是否噪声对白发送者(sender)) return false;
    if (/^[\u4e00-\u9fa5]{2,4}$/u.test(sender) && !姓名含已知中文姓氏(sender)) return false;
    const playerName = 归一化文本键(playerNameRaw);
    if (playerName && 归一化文本键(sender) === playerName) return false;
    return isMultilingualNpcName(sender) || sender.length <= 16;
};

const 稳定哈希文本 = (text: string): string => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
};

const 补入对白发送者到社交 = (
    response: GameResponse,
    socialList: any[],
    playerName?: string
): any[] => {
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    if (logs.length <= 0) return socialList;

    const dialogueNameKeys = new Set<string>();
    logs.forEach((log: any) => {
        const sender = typeof log?.sender === 'string' ? log.sender.trim() : '';
        const key = 归一化文本键(sender);
        if (!是否对白NPC发送者(sender, playerName)) return;
        dialogueNameKeys.add(key);
    });

    const markedSocialList = (Array.isArray(socialList) ? socialList : []).map((npc: any) => {
        const keys = [npc?.id, ...读取NPC名称列表(npc)].map(归一化文本键).filter(Boolean);
        if (!keys.some((key) => dialogueNameKeys.has(key))) return npc;
        return {
            ...npc,
            对白登场: true,
            自动补全头像: true
        };
    });
    return markedSocialList;
};

const 拆分事实句 = (text: string): string[] => (
    (text || '')
        .split(/[。！？!?；;\n\r]+/)
        .map((item) => item.trim())
        .filter(Boolean)
);

const 非现实亲密语境正则 = /(?:脑海中|脑中|心里|心底|想象|幻想|妄想|臆想|脑补|浮现|闪过|梦见|梦境|梦中|梦里|如果|假如|倘若|若是|想要|想把|想将|计划|打算|威胁|恐吓|比喻|形容|演示|模拟|未遂|差点|险些|几乎|并未真正|没有真正|现实中并未|实际上并未|只是(?:[^。！？\n\r]{0,12})?(?:念头|想法|幻想|梦|比喻|威胁|表演|玩笑))/u;

const 是否非现实亲密语境 = (sentence: string): boolean => {
    if (!sentence) return false;
    if (!非现实亲密语境正则.test(sentence)) return false;
    return /(?:初夜|破处|失身|发生关系|亲密关系|房事|云雨|交合|同房|双修|床笫|肉体关系|性事|性交|阴道交|肛交|口交|乳交|手交|足交|股交|内射|中出|小穴|阴道|蜜穴|屁穴|后庭|肉棒|阴茎|性器|插(?:进|入)|贯穿|进入|占有)/u.test(sentence);
};

const 提取对白发送者集合 = (response: GameResponse, playerName?: string): Set<string> => {
    const result = new Set<string>();
    const logs = Array.isArray(response?.logs) ? response.logs : [];
    logs.forEach((log: any) => {
        const sender = typeof log?.sender === 'string' ? log.sender.trim() : '';
        if (!是否对白NPC发送者(sender, playerName)) return;
        result.add(归一化文本键(sender));
    });
    return result;
};

const 现场缺席事实正则 = /(不在(?:场|此处|现场|身边)|未在(?:场|此处|现场|身边)|离场|离开|退下|退走|散去|走远|远在|留守|待命|守在|守于|驻守|回到|返回|躲在|藏在|被押走|被带走|被拖走|逃走|逃离|不见踪影)/;
const 现场确认事实正则 = /(在场|在此|现场|身侧|身旁|旁边|面前|眼前|跟前|近前|席间|堂中|厅中|屋内|房内|院中|站在|立在|坐在|跪在|伏在|靠在|走进|进入|赶来|来到|现身|出声|开口|说道|问道|答道|回应|看着|望向|盯着|拔刀|出手|跪下|行礼|沉默|皱眉|冷笑|微笑)/;
const 同行确认事实正则 = /(同行|随行|随队|随我|随主角|跟随|跟着|一同|一起|同去|同往|同来|带着|领着|率领|听令|听命|出列|列队|编队|队伍|队友|同伴|伴随|护送|压阵|随身|并肩|并行)/;
// 「一起」「一同」「同伴」这类宽泛同行词本身不指明跟谁走：「周明在东厢与李四一起用膳」
// 也命中「一起」，但那是和 NPC 李四吃饭，不是跟着主角。要用它推翻「NPC 被记在别的房间」
// 的保护，句中必须再出现主角指向（你/我/您/主角/随我/随主角/追随主角）。
const 主角指向词正则 = /(你|我|您|主角|随我|随主角|追随主角)/;
// NPC 对白里的人称不构成叙事层面的主角指向：「周明在东厢坐在桌边，低声说道：我先睡了」
// 的对白「我」是周明自称，直接拿整句匹配主角指向词会让异地保护失效（CodeRabbit round4 复查）。
// 判定主角指向前先剔除引号包裹的对白，以及说话冒号之后的整段内容（冒号在事实句里基本只引出对白/心声，
// 剔除只会让指向判定更严格，不会误伤「周明站在你面前，低声说道：…」这类叙事部分已含指向词的句子）。
const 对白引号正则 = /[「『“]([^」』”]*)[」』”]/g;
const 剔除对白片段 = (sentence: string): string => {
    let text = (sentence || '').replace(对白引号正则, ' ');
    // 取第一个冒号（而不是最后一个）：「低声说道：我有一事：夜深了」这类多冒号对白，
    // 从引出对白的冒号起整段都是对白内容，最后一个冒号会把对白里的「我」留在叙事文本里。
    const colonIndex = text.indexOf('：') >= 0 ? text.indexOf('：') : text.indexOf(':');
    if (colonIndex >= 0) text = text.slice(0, colonIndex);
    return text;
};
// 「开口说话」只说明这个人出了声，不代表人在主角房间：隔壁议论、隔墙转述、回忆里的声音都会带说话动词
// （真实 AI 局：「周明在东厢低声说道」——人明确记在东厢，主角在杂役西厢）。
// 判断「他是否被钉在主角眼前」时要把这类纯说话动词剔除，只认位置 / 动作 / 视线类的现场词。
const 纯说话动作正则 = /^(出声|开口|说道|问道|答道|回应)$/;
const 现场词枚举正则 = new RegExp(现场确认事实正则.source, 'g');
/** 这句话里除了「说话」之外，是否还有把人物钉在主角眼前的现场词（位置 / 动作 / 视线）。 */
const 含非说话现场证据 = (sentence: string): boolean => (
    [...sentence.matchAll(现场词枚举正则)].some((matched) => !纯说话动作正则.test(matched[0]))
);
// 入队（是否队友）只认"耐久同伴语义"。旧版把 带着/领着/跟着/跟随/护送/压阵/随身/并肩/并行
// 等纯叙事移动动词也算入队确认，导致主线人物只要"跟着主角走/带着主角去/护送一程"
// 就被自动拉进队伍（玩家反馈：只要是主线人物就会自动入队）。现收紧为：
// 明确长期同行词（同行/随行/随队/随我/随主角/同去/同往/同来/队友/同伴/结伴）
// 或以主角为目标的追随（追随主角/追随我）。一次性护送、引路带路、短暂跟随、并肩不再入队；
// 真实入队主要靠变量模型的显式 `set 社交[i].是否队友 = true` 命令与这些强语义短语。
const 同行强确认事实正则 = /(同行|随行|随队|随我|随主角|同去|同往|同来|队友|同伴|结伴|追随主角|追随我)/;
// 短暂/临时/被拒绝的同行不是入队：即便句中出现了 强确认词（如"短暂同行一段路""婉拒了结伴同行的邀请"），
// 也要先被这里排除，避免与提示词"短暂同行保持 是否队友=false"自相矛盾。
const 同行临时或否定事实正则 = /(短暂|暂时|临时|片刻|一程|一段路|婉拒|拒绝|谢绝|推辞|回绝|不曾|并未)/;
const 同行离队事实正则 = /(离队|退队|不再同行|不再随行|分道扬镳|各自行动|分头行动|留守|待命|退下|退走|离开|散去|走远|留在|驻守)/;
// 已有队友（是否队友=true）的自动移出必须有明确"脱离队伍/分道扬镳"语义，
// 绝不能因"留在暗处警戒""提议离开枯井返回前堂""待外人散去"这类常规场景动作或对白话术误撤队友身份。
const 明确离队事实正则 = /(离队|退队|退出队伍|脱离队伍|不再同行|不再随行|分道扬镳|各自行动|分头行动|暂别离去|告别离去|独留原地|留在原地)/;
const 否定离队正则 = /(并未离队|没有离队|未曾离队|不曾离队|并未分开|没有分开|不曾分开|仍同行|一同离开|一起离开|随我离开|随你离开|随主角离开|随队离开|陪.{0,6}离开)/;
const 敌对或阻拦事实正则 = /(敌方|敌人|敌军|敌阵|敌手|对手|贼人|杀手|守卫|护院|拦路|拦住|阻拦|围住|围攻|袭击|攻击|交战|厮杀|追杀|堵截|拔刀相向|兵刃相向)/;
const 随行者占位名正则 = /^随行者([1-9]\d*)$/;

const NPC已死亡 = (npc: any): boolean => {
    const statusText = [
        npc?.状态,
        npc?.生死状态,
        npc?.生命状态,
        npc?.死亡描述,
        ...(Array.isArray(npc?.DEBUFF) ? npc.DEBUFF.flatMap((item: any) => [item?.名称, item?.描述, item?.效果]) : [])
    ].filter(Boolean).join(' ');
    return 死亡状态正则.test(statusText);
};

export const 判断NPC本回合是否在场 = (
    npc: any,
    responseFactText: string,
    dialogueSenderKeys: Set<string>
): boolean | undefined => {
    const names = 读取NPC名称列表(npc);
    const keys = names.map(归一化文本键).filter(Boolean);
    if (keys.some((key) => dialogueSenderKeys.has(key))) return true;
    if (names.length <= 0 || !names.some((name) => responseFactText.includes(name))) return undefined;
    const relatedSentences = 拆分事实句(responseFactText).filter((sentence) => names.some((name) => sentence.includes(name)));
    if (relatedSentences.length <= 0) return false;
    if (relatedSentences.some((sentence) => 现场缺席事实正则.test(sentence))) return false;
    if (relatedSentences.some((sentence) => 现场确认事实正则.test(sentence))) return true;
    if (relatedSentences.some((sentence) => 同行确认事实正则.test(sentence))) return true;
    return undefined;
};

export const 构建环境位置路径 = (env?: Partial<环境信息结构> | null): string => (
    [env?.大地点, env?.中地点, env?.小地点, env?.具体地点]
        .map((item) => typeof item === 'string' ? item.trim() : '')
        .filter(Boolean)
        .join(' > ')
);

export const 同步在场NPC当前位置 = (
    socialList: any[],
    env?: Partial<环境信息结构> | null,
    world?: 世界数据结构
): any[] => {
    if (!env || !Array.isArray(socialList) || socialList.length === 0) return socialList;
    const path = 构建环境位置路径(env);
    if (!path) return socialList;
    const tree = world?.地图层级?.length ? 构建地点树(world, env as 环境信息结构) : undefined;
    const room = tree?.当前节点?.层级 === '子地点' ? tree.当前节点 : undefined;
    const branch = tree?.面包屑.map(node => node.名称) || [];
    const current = room?.名称 || (env.具体地点 || env.小地点 || env.中地点 || env.大地点 || '').trim();
    const fullPath = room ? branch.join(' > ') : path;
    return socialList.map(npc => {
        if (!npc || npc.是否在场 !== true) return npc;
        const locations = 提取NPC位置记录(npc);
        if (npc.是否队友 !== true && locations.length && (!room || !locations.every(value => 地点路径匹配分支(value, branch)))) return npc;
        if (npc.当前位置 === current && npc.当前地点 === current && npc.位置路径 === fullPath) return npc;
        return { ...npc, 当前位置: current, 当前地点: current, 位置路径: fullPath };
    });
};

export const 同步当前视角在场状态 = (
    response: GameResponse,
    socialList: any[],
    playerName?: string,
    playerLocation?: string
): any[] => {
    if (!Array.isArray(socialList) || socialList.length <= 0) return socialList;
    const responseFactText = 提取响应事实文本(response);
    if (!responseFactText.trim()) return socialList;
    const dialogueSenderKeys = 提取对白发送者集合(response, playerName);
    const hasCurrentSceneAnchor = 拆分事实句(responseFactText).some((sentence) => (
        现场确认事实正则.test(sentence)
        && !现场缺席事实正则.test(sentence)
    )) || dialogueSenderKeys.size > 0;
    const 主角房间 = typeof playerLocation === 'string' ? playerLocation.trim() : '';
    return socialList.map((npc: any) => {
        if (!npc || typeof npc !== 'object') return npc;
        if (NPC已死亡(npc)) return { ...npc, 是否在场: false };
        const nextPresent = 判断NPC本回合是否在场(npc, responseFactText, dialogueSenderKeys);
        if (nextPresent === undefined) {
            if (hasCurrentSceneAnchor && npc.是否在场 === true) return { ...npc, 是否在场: false };
            return npc;
        }
        // 三个条件同时成立才拦：
        //   ① 推断依据只有「对白 sender」（正文里没有任何一句把他钉在主角眼前）
        //   ② AI 明确记了「是否在场=false」
        //   ③ 这个人被记在与主角不同的房间
        // 对白发送者只说明这个人开了口，不代表人在主角房间——隔壁议论、转述、回忆里的声音
        // 都会带 sender。真实 AI 局实测：周明、赵顺位置「东厢」、是否在场=false，主角在
        // 「杂役西厢」，两人只在正文里议论了几句，就被 sender 规则改成在场，地图上画到了主角房间外。
        // 三个条件缺一不可：只凭「没有正面确认句」就拦，会把「人在主角跟前说话」的常态
        // （杨青儿当面递账册）误判成不在场；正文明确写他站到主角面前时，以正文为准。
        // 反方向（正文写明离场 → 改成不在场）仍然允许，用于兜住 AI 漏改的情况。
        if (
            nextPresent === true
            && npc.是否在场 === false
            && 对白之外无现场证据(npc, responseFactText, dialogueSenderKeys, 主角房间)
            && NPC被记在别的房间(npc, 主角房间)
        ) {
            return npc;
        }
        return npc.是否在场 === nextPresent ? npc : { ...npc, 是否在场: nextPresent };
    });
};

/** 这个人物在正文里除了「开口说话」之外，没有被任何句子钉在主角眼前。 */
const 对白之外无现场证据 = (
    npc: any,
    responseFactText: string,
    dialogueSenderKeys: Set<string>,
    playerLocation: string = ''
): boolean => {
    const names = 读取NPC名称列表(npc);
    const isSpeaker = names.some((name) => dialogueSenderKeys.has(归一化文本键(name)));
    if (!isSpeaker) return false;
    const related = 拆分事实句(responseFactText).filter((sentence) => names.some((name) => sentence.includes(name)));
    // 正文写 NPC 进入主角所在房间（「周明走进杂役西厢」）本身就是现场证据（CodeRabbit round6 复查）：
    // 到达主角房间不依赖「你/我」指向词，句子点名主角房间 + 有非说话现场词（走进/来到都在
    // 现场确认事实正则里）即可。这句也不能是缺席句（「周明离开杂役西厢」）。异地动作判定
    // 之前先查：人已经走到主角房间，异地记录自然失效。
    const 主角房间名 = typeof playerLocation === 'string' ? playerLocation.trim() : '';
    if (主角房间名 && related.some((sentence) => {
        // 房间名与动作词都只在叙述文本里查（CodeRabbit round6 二次复查）：
        // 「低声说道：杂役西厢今晚安静」的房间名在对白里，不能和异地叙事的「坐在」拼成到达证据。
        const 叙述文本 = 剔除对白片段(sentence);
        return 叙述文本.includes(主角房间名)
            && 含非说话现场证据(叙述文本)
            && !现场缺席事实正则.test(sentence);
    })) return false;
    // 正文句子把 NPC 明确钉在他被记录的地点（「周明在东厢坐在桌边…」）时，这句的「坐在」
    // 只是在描述东厢里的事，不能作为把人钉到主角眼前的证据——异地动作句自身的现场词被排除
    // （CodeRabbit round4）。但只排除这一句：后续句子若有明确现场证据
    // （「随后周明来到你面前」），仍应覆盖异地记录把人翻成在场（CodeRabbit round5）；
    // 整段只有异地动作时继续维持缺席。
    const 记录地点 = [npc?.当前位置, npc?.当前地点]
        .map((value: unknown) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean) as string[];
    const 是异地动作句 = (sentence: string): boolean => (
        记录地点.length > 0
        && 记录地点.some((place) => sentence.includes(place))
        && 含非说话现场证据(sentence)
        && !主角指向词正则.test(剔除对白片段(sentence))
        && !现场缺席事实正则.test(sentence)
    );
    // 现场词路径与同行路径同样要求主角指向、同样先剔除对白（CodeRabbit round6）：
    //   ① 后续句不重复地名时（「周明仍坐在桌边翻账册」）没有主角指向的现场词不足以翻在场；
    //   ② 引号对白里的动作（「周明隔墙说道「你站在门外等我」」的「站在」）不是 NPC 的现场证据。
    // 「随后周明来到你面前」（叙事含 你 + 来到）仍能覆盖异地记录。
    const 异地动作句以外的现场词 = related.some((sentence) => (
        !是异地动作句(sentence)
        && 含非说话现场证据(剔除对白片段(sentence))
        && !现场缺席事实正则.test(sentence)
        && 主角指向词正则.test(剔除对白片段(sentence))
    ));
    if (!异地动作句以外的现场词) {
        return !related.some((sentence) => (
            同行确认事实正则.test(sentence)
            && !是异地动作句(sentence)
            && 主角指向词正则.test(剔除对白片段(sentence))
            && !同行临时或否定事实正则.test(sentence)
            && !同行离队事实正则.test(sentence)
            && !敌对或阻拦事实正则.test(sentence)
        ));
    }
    return false;
};

/** AI 把这个人物记在了一个明确存在、且不是主角所在房间的位置。 */
const NPC被记在别的房间 = (npc: any, playerLocation: string): boolean => {
    if (!playerLocation) return false;
    const recorded = [npc?.当前位置, npc?.当前地点]
        .map((value: unknown) => (typeof value === 'string' ? value.trim() : ''))
        .filter(Boolean);
    if (recorded.length <= 0) return false;
    return recorded.every((place) => place !== playerLocation);
};

const 提取响应实名 = (response: GameResponse, playerName?: string): string[] => {
    const names: string[] = [];
    const seen = new Set<string>();
    const push = (value: unknown) => {
        const name = typeof value === 'string' ? value.trim() : '';
        if (!是否对白NPC发送者(name, playerName)) return;
        const key = 归一化文本键(name);
        if (!key || seen.has(key) || 随行者占位名正则.test(name)) return;
        seen.add(key);
        names.push(name);
    };
    (Array.isArray(response?.logs) ? response.logs : []).forEach((log: any) => push(log?.sender));
    return names;
};

const 是否明确同行实名 = (name: string, responseFactText: string): boolean => {
    const key = 归一化文本键(name);
    if (!key) return false;
    return 拆分事实句(responseFactText).some((sentence) => (
        sentence.includes(name)
        && 同行强确认事实正则.test(sentence)
        && !同行临时或否定事实正则.test(sentence)
        && !同行离队事实正则.test(sentence)
        && !敌对或阻拦事实正则.test(sentence)
    ));
};

const 用实名替换随行占位 = (response: GameResponse, list: any[], playerName?: string): any[] => {
    const names = 提取响应实名(response, playerName);
    if (names.length <= 0 || !Array.isArray(list) || list.length <= 0) return list;
    const responseFactText = 提取响应事实文本(response);
    let next = [...list];
    let changed = false;
    const confirmedNames = names.filter((name) => 是否明确同行实名(name, responseFactText));
    names.forEach((name) => {
        if (!是否明确同行实名(name, responseFactText)) return;
        const nameKey = 归一化文本键(name);
        const existingIndex = next.findIndex((npc: any) => 归一化文本键(读取NPC名称(npc)) === nameKey);
        const placeholderIndex = next.findIndex((npc: any) => npc?.是否队友 === true && 随行者占位名正则.test(读取NPC名称(npc)));
        if (placeholderIndex < 0) {
            if (existingIndex >= 0) {
                const npc = next[existingIndex];
                if (npc?.是否队友 !== true || npc?.是否在场 !== true) {
                    next[existingIndex] = { ...npc, 是否队友: true, 是否在场: true };
                    changed = true;
                }
            }
            return;
        }
        const existing = existingIndex >= 0 ? next[existingIndex] : null;
        const placeholder = next[placeholderIndex];
        next[placeholderIndex] = {
            ...placeholder,
            ...(existing && typeof existing === 'object' ? existing : {}),
            id: existing?.id || `npc_companion_named_${稳定哈希文本(name)}`,
            姓名: name,
            是否在场: true,
            是否队友: true,
            关系状态: existing?.关系状态 && existing.关系状态 !== '未知' ? existing.关系状态 : '同行',
            简介: existing?.简介 || `原随行占位成员已在正文中点名为：${name}。`
        };
        if (existingIndex >= 0 && existingIndex !== placeholderIndex) {
            next = next.filter((_, index) => index !== existingIndex);
        }
        changed = true;
    });
    const confirmedNamedKeys = new Set(
        names
            .filter((name) => 是否明确同行实名(name, responseFactText))
            .map(归一化文本键)
            .filter(Boolean)
    );
    confirmedNamedKeys.forEach((key) => {
        const hasNamedCompanion = next.some((npc: any) => (
            npc?.是否队友 === true
            && 归一化文本键(读取NPC名称(npc)) === key
            && !随行者占位名正则.test(读取NPC名称(npc))
        ));
        if (!hasNamedCompanion) return;
        const placeholderIndex = next.findIndex((npc: any) => (
            npc?.是否队友 === true
            && 随行者占位名正则.test(读取NPC名称(npc))
        ));
        if (placeholderIndex < 0) return;
        next[placeholderIndex] = {
            ...next[placeholderIndex],
            是否队友: false,
            是否在场: false,
            关系状态: typeof next[placeholderIndex]?.关系状态 === 'string' && next[placeholderIndex].关系状态.trim()
                ? next[placeholderIndex].关系状态
                : '已由实名同行档案替代'
        };
        changed = true;
    });
    confirmedNames.forEach((name) => {
        const namedCompanionExists = next.some((npc: any) => (
            归一化文本键(读取NPC名称(npc)) === 归一化文本键(name)
            && npc?.是否队友 === true
        ));
        if (!namedCompanionExists) return;
        const placeholderIndex = next.findIndex((npc: any) => npc?.是否队友 === true && 随行者占位名正则.test(读取NPC名称(npc)));
        if (placeholderIndex < 0) return;
        next[placeholderIndex] = { ...next[placeholderIndex], 是否队友: false, 是否在场: false };
        changed = true;
    });
    return changed ? next : list;
};

export const 应用同行事实到队伍 = (
    response: GameResponse,
    socialList: any[],
    playerName?: string
): any[] => {
    if (!Array.isArray(socialList)) return socialList;
    const responseFactText = 提取响应事实文本(response);
    if (!responseFactText.trim()) return socialList;
    const sentences = 拆分事实句(responseFactText);
    let changed = false;
    const nextList = socialList.map((npc: any) => {
        if (!npc || typeof npc !== 'object') return npc;
        const name = 读取NPC名称(npc);
        if (!name || 归一化文本键(name) === 归一化文本键(playerName)) return npc;
        const relatedSentences = sentences.filter((sentence) => sentence.includes(name));
        if (relatedSentences.length <= 0) return npc;
        const relatedNarrativeSentences = relatedSentences
            .map((sentence) => 剔除对白片段(sentence))
            .filter((narrative) => narrative.includes(name));
        if (relatedNarrativeSentences.some((narrative) => 明确离队事实正则.test(narrative) && !否定离队正则.test(narrative))) {
            if (npc.是否队友 !== true) return npc;
            changed = true;
            return { ...npc, 是否队友: false };
        }
        if (!relatedSentences.some((sentence) => 同行强确认事实正则.test(sentence))) return npc;
        // 短暂/临时/被拒绝的同行不是入队
        if (relatedSentences.some((sentence) => 同行临时或否定事实正则.test(sentence))) return npc;
        // 敌对或阻拦事实不应设为队友
        if (relatedSentences.some((sentence) => 敌对或阻拦事实正则.test(sentence))) return npc;
        if (npc.是否队友 === true && npc.是否在场 === true) return npc;
        changed = true;
        return {
            ...npc,
            是否队友: true,
            是否在场: true,
            关系状态: typeof npc.关系状态 === 'string' && npc.关系状态.trim() && npc.关系状态 !== '未知'
                ? npc.关系状态
                : '同行'
        };
    });

    let renamed = 用实名替换随行占位(response, nextList, playerName);
    const namedCompanionCount = renamed.filter((npc: any) => {
        const name = 读取NPC名称(npc);
        return npc?.是否队友 === true
            && name
            && !随行者占位名正则.test(name)
            && 归一化文本键(name) !== 归一化文本键(playerName)
            && responseFactText.includes(name);
    }).length;
    if (namedCompanionCount > 0) {
        let remainingToConsume = namedCompanionCount;
        const compacted = renamed.map((npc: any) => {
            if (remainingToConsume <= 0) return npc;
            if (npc?.是否队友 === true && 随行者占位名正则.test(读取NPC名称(npc))) {
                remainingToConsume -= 1;
                return {
                    ...npc,
                    是否队友: false,
                    是否在场: false,
                    关系状态: typeof npc?.关系状态 === 'string' && npc.关系状态.trim()
                        ? npc.关系状态
                        : '已由实名同行档案替代'
                };
            }
            return npc;
        });
        if (remainingToConsume < namedCompanionCount) {
            renamed = compacted;
            changed = true;
        }
    }
    return changed || renamed !== socialList ? renamed : socialList;
};

const 装备槽位列表 = ['头部', '胸部', '盔甲', '内衬', '腿部', '手部', '足部', '主武器', '副武器', '暗器', '背部', '腰部', '饰品', '储物', '坐骑'] as const;
type 装备槽位 = typeof 装备槽位列表[number];
const 装备槽位集合 = new Set<string>(装备槽位列表);

const 是空装备值 = (value: unknown): boolean => (
    value === undefined
    || value === null
    || (typeof value === 'string' && /^(?:|无|空置|空|none|null|undefined)$/i.test(value.trim()))
);

const 提取响应事实文本 = (response: GameResponse): string => {
    const parts: string[] = [];
    if (typeof (response as any)?.body === 'string') parts.push((response as any).body);
    if (typeof (response as any)?.正文 === 'string') parts.push((response as any).正文);
    if (typeof (response as any)?.summary === 'string') parts.push((response as any).summary);
    if (Array.isArray(response?.logs)) {
        response.logs.forEach((log: any) => {
            if (typeof log?.content === 'string') parts.push(log.content);
            if (typeof log?.text === 'string') parts.push(log.text);
            if (typeof log?.message === 'string') parts.push(log.message);
        });
    }
    return parts.join('\n');
};

const 体内射精事实正则 = /(内射|中出|射(?:进|入|在)(?:了)?(?:[^。！？\n\r]{0,24})?(?:体内|阴道|小穴|蜜穴|子宫|宫口|最深处)|精液(?:[^。！？\n\r]{0,24})?(?:灌入|注入|射入|填满|流入|涌入|进入)(?:[^。！？\n\r]{0,24})?(?:体内|阴道|小穴|蜜穴|子宫|宫口|最深处)|(?:子宫|宫口|最深处)(?:[^。！？\n\r]{0,24})?(?:精液|白浊))/;
const 体内射精否定正则 = /(?:未|没|没有|并未|并没有|尚未|不曾|未曾|不要|不许|拒绝|避免|只是在外|体外|没有选择|并非)(?:[^。！？\n\r]{0,18})?(?:内射|中出|射(?:进|入)|精液|体内射精)|(?:内射|中出|体内射精)(?:[^。！？\n\r]{0,18})?(?:未发生|没有发生|并未发生|尚未发生|不成立)/;
const 初次关系事实正则 = /(破处|初夜|失身|不再是处女|不再未经人事|处子(?:之身)?(?:已|被|给|让)?|(?:初次|第一次|首次|首度)(?:[^。！？\n\r]{0,16})?(?:亲密关系|发生关系|房事|云雨|交合|同房|双修|床笫|肉体关系|性事|性交)|(?:发生|完成|坐实)(?:[^。！？\n\r]{0,16})?(?:初次关系|初次亲密|第一次关系)|(?:插(?:进|入)|贯穿|进入(?:了)?)(?:[^。！？\n\r]{0,24})?(?:小穴|阴道|蜜穴|最深处)|(?:小穴|阴道|蜜穴)(?:[^。！？\n\r]{0,24})?(?:被|已|让)?(?:进入|占有|贯穿|破开)|体内射精|内射|中出)/;
const 初次关系否定正则 = /(?:未|没|没有|并未|并没有|尚未|不曾|未曾|不要|不许|拒绝|避免|只是|并非|不是|误判)(?:[^。！？\n\r]{0,18})?(?:初夜|破处|失身|发生关系|亲密关系|房事|云雨|交合|同房|双修|床笫|肉体关系|性事|性交)|(?:初夜|破处|失身|发生关系|亲密关系)(?:[^。！？\n\r]{0,18})?(?:未发生|没有发生|并未发生|尚未发生|不成立)/;
const 亲密行为事实规则 = [
    { 类型: '口交', 正则: /口交|口淫|口活|深喉|吞精|含住|含弄|口含|吮吸|吮弄|舔弄|舔舐|吞吐/ },
    { 类型: '肛交', 正则: /肛交|后庭交合|进入(?:了)?屁穴|插(?:进|入)(?:了)?屁穴|屁穴(?:被|让)?(?:进入|贯穿|占有)/ },
    { 类型: '阴道交', 正则: /阴道交|破处|初夜|失贞|插(?:进|入)(?:了)?(?:小穴|阴道|蜜穴)|进入(?:了)?(?:小穴|阴道|蜜穴)|(?:小穴|阴道|蜜穴)(?:被|让)?(?:进入|贯穿|占有)|体内射精|内射|中出/ },
    { 类型: '乳交', 正则: /乳交|胸交|乳房(?:夹|包|贴).*?(?:肉棒|阴茎)|肉棒.*?(?:乳房|胸部).*?(?:夹|磨|蹭)/ },
    { 类型: '手交', 正则: /手交|(?:用手|掌心|手指)(?:[^。！？\n\r]{0,12})?(?:抚弄|套弄|握住|撸动|摩挲)(?:[^。！？\n\r]{0,12})?(?:肉棒|阴茎|龟头|下体|性器)/ },
    { 类型: '足交', 正则: /足交|脚交|足心(?:夹|磨|蹭)|脚掌(?:夹|磨|蹭)/ },
    { 类型: '股交', 正则: /股交|(?:腿交)(?!叠)|(?:腿间|大腿)(?:[^。！？\n\r]{0,10})?(?:夹住|夹着|磨蹭|摩擦|抽送|套弄|蹭弄)(?:[^。！？\n\r]{0,12})?(?:肉棒|阴茎|下体|性器)?/ }
] as const;

const 亲密行为明确性器上下文正则 = /肉棒|阴茎|龟头|下体|性器|阴道|小穴|蜜穴|屁穴|后庭/u;
const 亲密行为噪声片段正则 = /腿交叠|双腿交叠|两腿交叠|腿脚交叠|手指|脚趾|掌心出汗|手心出汗|腿间发力/u;
// 口交判定：仅靠口部动作词（含住/吮吸/舔弄…）触发时，同句必须出现性器对象。
// 玩家反馈案例：“低头含住你的指尖”曾被误判为口交——含住指尖/吮吸手指/舔弄耳垂这类不含性器的动作不算口交。
const 口交明确词正则 = /口交|口淫|口活|深喉|吞精/;
const 口交性器对象正则 = /肉棒|阴茎|龟头|阳具|性器|下体|阴囊|分身|蜜穴|小穴|阴蒂|花穴|阴道|秘处/;
const 私密状态未经历正则 = /(未经人事|未经房事|未曾人事|未曾经人事|尚未人事|尚未完全开发|未完全开发|处子|处女|完璧|无人采撷|未被使用|未曾使用|未开苞|初绽未开)/;

const 句子存在肯定事实 = (text: string, positive: RegExp, negative?: RegExp): boolean => (
    拆分事实句(text).some((sentence) => {
        if (是否非现实亲密语境(sentence)) return false;
        positive.lastIndex = 0;
        if (!positive.test(sentence)) return false;
        if (!negative) return true;
        negative.lastIndex = 0;
        return !negative.test(sentence);
    })
);

const 是否明确体内射精事实 = (text: string): boolean => 句子存在肯定事实(text, 体内射精事实正则, 体内射精否定正则);
const 是否明确初次关系事实 = (text: string): boolean => 句子存在肯定事实(text, 初次关系事实正则, 初次关系否定正则);

const 是否女性NPC = (npc: any): boolean => (
    typeof npc?.性别 === 'string' && npc.性别.trim() === '女'
);

const 是否扶她NPC = (npc: any): boolean => {
    const text = [npc?.性别, npc?.扶她设定, npc?.简介, npc?.身份].filter(Boolean).join(' ');
    return /扶她/.test(text);
};

const 是否男娘NPC = (npc: any): boolean => {
    const text = [npc?.性别, npc?.男娘设定, npc?.简介, npc?.身份].filter(Boolean).join(' ');
    return /男娘/.test(text);
};

const NPC允许亲密行为类型 = (npc: any, type: string): boolean => {
    if (type === '阴道交') return 是否女性NPC(npc) || 是否扶她NPC(npc);
    return true;
};

export const 提取亲密行为类型 = (text: string, npc: any): string[] => {
    const sentences = 拆分事实句(text);
    const types = new Set<string>();
    sentences.forEach((sentence) => {
        if (是否非现实亲密语境(sentence)) return;
        if (初次关系否定正则.test(sentence) || 体内射精否定正则.test(sentence)) return;
        亲密行为事实规则.forEach((rule) => {
            rule.正则.lastIndex = 0;
            if (!rule.正则.test(sentence)) return;
            if ((rule.类型 === '手交' || rule.类型 === '股交') && (!亲密行为明确性器上下文正则.test(sentence) || 亲密行为噪声片段正则.test(sentence))) {
                return;
            }
            // 口交：口部动作词（含住/吮吸/舔弄等）必须与性器对象同句；口交/口淫/口活/深喉/吞精等明确词无需上下文
            if (rule.类型 === '口交' && !口交明确词正则.test(sentence) && !口交性器对象正则.test(sentence)) {
                return;
            }
            if (NPC允许亲密行为类型(npc, rule.类型)) {
                types.add(rule.类型);
            }
        });
    });
    if (types.size === 0 && 是否明确初次关系事实(text) && NPC允许亲密行为类型(npc, '阴道交')) {
        types.add('阴道交');
    }
    return Array.from(types);
};

const 读取NPC名称 = (npc: any): string => (
    typeof npc?.姓名 === 'string' && npc.姓名.trim()
        ? npc.姓名.trim()
        : typeof npc?.名称 === 'string' && npc.名称.trim()
            ? npc.名称.trim()
            : ''
);

const 读取NPC名称列表 = (npc: any): string[] => {
    if (!npc || typeof npc !== 'object') return [];
    const values = [
        npc?.姓名,
        npc?.名称,
        ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])
    ];
    const seen = new Set<string>();
    const result: string[] = [];
    values.forEach((value) => {
        const name = typeof value === 'string' ? value.trim() : '';
        const key = 归一化文本键(name);
        if (!name || !key || seen.has(key)) return;
        seen.add(key);
        result.push(name);
    });
    return result;
};

const 文本包含任一NPC名称 = (text: string, npc: any): boolean => (
    读取NPC名称列表(npc).some((name) => text.includes(name))
);

const 提取亲密事实相关NPC索引 = (responseFactText: string, socialList: any[], options?: { vaginalOnly?: boolean }): number | null => {
    const candidates = (Array.isArray(socialList) ? socialList : [])
        .map((npc: any, index: number) => ({ npc, index, names: 读取NPC名称列表(npc) }))
        .filter((item) => !options?.vaginalOnly || NPC允许亲密行为类型(item.npc, '阴道交'));
    if (candidates.length <= 0) return null;

    const mentioned = candidates.filter((item) => item.names.some((name) => responseFactText.includes(name)));
    if (mentioned.length === 1) return mentioned[0].index;
    if (mentioned.length > 1) {
        const presentMentioned = mentioned.filter((item) => item.npc?.是否在场 === true);
        if (presentMentioned.length === 1) return presentMentioned[0].index;
        const mainMentioned = mentioned.filter((item) => item.npc?.是否主要角色 === true);
        if (mainMentioned.length === 1) return mainMentioned[0].index;
        return mentioned[0].index;
    }

    const presentCandidates = candidates.filter((item) => item.npc?.是否在场 === true);
    if (presentCandidates.length === 1) return presentCandidates[0].index;
    return null;
};

const 提取生理事实相关女性NPC索引 = (responseFactText: string, socialList: any[]): number | null => {
    if (!是否明确体内射精事实(responseFactText) && !是否明确初次关系事实(responseFactText)) return null;
    return 提取亲密事实相关NPC索引(responseFactText, socialList, { vaginalOnly: true });
};

const 构建体内射精记录描述 = (responseFactText: string, playerName?: string): string => {
    const normalized = responseFactText.replace(/\s+/g, ' ').trim();
    const match = normalized.match(/[^。！？\n\r]{0,36}(?:内射|中出|射(?:进|入)|精液|白浊|子宫|宫口)[^。！？\n\r]{0,56}[。！？]?/);
    const detail = (match?.[0] || '').trim();
    const actor = playerName || '主角';
    return detail ? `${actor}与其发生体内射精事件：${detail}` : `${actor}与其发生体内射精事件。`;
};

const 构建初夜描述 = (responseFactText: string, playerName?: string): string => {
    const normalized = responseFactText.replace(/\s+/g, ' ').trim();
    const detail = 拆分事实句(normalized)
        .find((sentence) => !是否非现实亲密语境(sentence) && 初次关系事实正则.test(sentence) && !初次关系否定正则.test(sentence))
        ?.slice(0, 96)
        .trim() || '';
    const actor = playerName || '主角';
    return detail ? `${actor}与其发生初次亲密关系：${detail}` : `${actor}与其发生初次亲密关系。`;
};

const 更新小穴经历状态描述 = (rawValue: unknown): string | undefined => {
    const text = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!text) return undefined;
    const stateNote = '已发生初次关系，原“未经人事”状态失效';
    if (text.includes(stateNote)) return text;
    if (私密状态未经历正则.test(text)) {
        return text.replace(私密状态未经历正则, stateNote);
    }
    return `${text}；状态：${stateNote}。`;
};

const 生成临时内射记录日期 = (envLike: any): string => (
    规范化孕产时间(envLike)
    || 规范化孕产时间(envLike?.时间)
    || (typeof envLike?.时间 === 'string' && envLike.时间.trim() ? envLike.时间.trim() : '')
    || new Date().toISOString()
);

const 应用生理事实到女性NPC = (
    response: GameResponse,
    socialList: any[],
    envLike: any,
    playerName?: string
): any[] => {
    const responseFactText = 提取响应事实文本(response);
    const targetIndex = 提取生理事实相关女性NPC索引(responseFactText, socialList);
    if (targetIndex === null) return socialList;

    const hasInternalEjaculation = 是否明确体内射精事实(responseFactText);
    const hasFirstSexFact = hasInternalEjaculation || 是否明确初次关系事实(responseFactText);
    const eventDate = 生成临时内射记录日期(envLike);
    const description = 构建体内射精记录描述(responseFactText, playerName);
    const firstNightDescription = 构建初夜描述(responseFactText, playerName);
    return socialList.map((npc: any, index: number) => {
        if (index !== targetIndex || !npc || typeof npc !== 'object') return npc;
        const currentWomb = npc.子宫 && typeof npc.子宫 === 'object' ? npc.子宫 : {};
        const currentRecords = Array.isArray(currentWomb.内射记录) ? currentWomb.内射记录 : [];
        const alreadyRecorded = currentRecords.some((record: any) => (
            typeof record?.日期 === 'string'
            && record.日期 === eventDate
            && typeof record?.描述 === 'string'
            && record.描述.includes('体内射精事件')
        ));
        const nextRecords = alreadyRecorded
            ? currentRecords
            : [
                ...currentRecords,
                构建体内射精记录({
                    npc,
                    子宫: currentWomb,
                    日期: eventDate,
                    描述: description,
                    父亲姓名: playerName || '主角',
                    事件文本: responseFactText
                })
            ];
        const nextVulvaDescription = hasFirstSexFact ? 更新小穴经历状态描述(npc.小穴描述) : undefined;
        const shouldRecordFirstNight = hasFirstSexFact && (npc.是否处女 === true || typeof npc.是否处女 !== 'boolean' || !npc.初夜夺取者);
        const intimacyTypes = 提取亲密行为类型(responseFactText, npc);
        const currentIntimacyRecords = Array.isArray(npc.首次亲密记录) ? npc.首次亲密记录 : [];
        const nextIntimacyRecords = (() => {
            if (intimacyTypes.length <= 0) return currentIntimacyRecords;
            const merged = new Map<string, any>();
            currentIntimacyRecords.forEach((record: any) => {
                if (record?.类型 && NPC允许亲密行为类型(npc, record.类型)) merged.set(record.类型, record);
            });
            intimacyTypes.forEach((type) => {
                const existing = merged.get(type);
                if (existing?.是否已发生 && existing?.第一次对象) return;
                merged.set(type, {
                    ...existing,
                    类型: type,
                    是否已发生: true,
                    第一次对象: existing?.第一次对象 || playerName || '主角',
                    第一次时间: existing?.第一次时间 || eventDate,
                    第一次描述: existing?.第一次描述 || (type === '阴道交' ? firstNightDescription : 构建初夜描述(responseFactText, playerName).replace('初次亲密关系', `第一次${type}`))
                });
            });
            return Array.from(merged.values());
        })();
        const nextSexLossArchive = hasFirstSexFact && NPC允许亲密行为类型(npc, '阴道交')
            ? {
                ...(npc.失贞档案 && typeof npc.失贞档案 === 'object' ? npc.失贞档案 : {}),
                是否失贞: true,
                第一次对象: (npc.失贞档案 as any)?.第一次对象 || npc.初夜夺取者 || playerName || '主角',
                第一次时间: (npc.失贞档案 as any)?.第一次时间 || npc.初夜时间 || eventDate,
                第一次描述: (npc.失贞档案 as any)?.第一次描述 || npc.初夜描述 || firstNightDescription
            }
            : npc.失贞档案;
        return {
            ...npc,
            ...(hasFirstSexFact ? {
                是否处女: false,
                初夜夺取者: npc.初夜夺取者 || playerName || '主角',
                初夜时间: npc.初夜时间 || eventDate,
                初夜描述: npc.初夜描述 || (shouldRecordFirstNight ? firstNightDescription : undefined),
                ...(nextVulvaDescription ? { 小穴描述: nextVulvaDescription } : {})
            } : {}),
            ...(nextSexLossArchive ? { 失贞档案: nextSexLossArchive } : {}),
            ...(nextIntimacyRecords.length > 0 ? { 首次亲密记录: nextIntimacyRecords } : {}),
            子宫: {
                状态: typeof currentWomb.状态 === 'string' && currentWomb.状态.trim()
                    ? currentWomb.状态
                    : '未受孕',
                宫口状态: typeof currentWomb.宫口状态 === 'string' && currentWomb.宫口状态.trim()
                    ? currentWomb.宫口状态
                    : '射精后待观察',
                ...currentWomb,
                内射记录: hasInternalEjaculation ? nextRecords : currentRecords
            }
        };
    });
};

const 是否明确非阴道首次亲密事实 = (text: string): boolean => (
    提取亲密行为类型(text, { 性别: '男' }).some((type) => type !== '阴道交')
);

const 构建首次亲密描述 = (responseFactText: string, playerName: string | undefined, type: string): string => {
    const normalized = responseFactText.replace(/\s+/g, ' ').trim();
    const sentence = 拆分事实句(normalized)
        .find((item) => !是否非现实亲密语境(item) && 提取亲密行为类型(item, { 性别: type === '阴道交' ? '女' : '男' }).includes(type))
        ?.slice(0, 96)
        .trim() || '';
    const actor = playerName || '主角';
    return sentence ? `${actor}与其发生第一次${type}：${sentence}` : `${actor}与其发生第一次${type}。`;
};

const 应用首次亲密事实到NPC = (
    response: GameResponse,
    socialList: any[],
    envLike: any,
    playerName?: string
): any[] => {
    const responseFactText = 提取响应事实文本(response);
    if (!是否明确非阴道首次亲密事实(responseFactText)) return socialList;
    const targetIndex = 提取亲密事实相关NPC索引(responseFactText, socialList);
    if (targetIndex === null) return socialList;
    const eventDate = 生成临时内射记录日期(envLike);
    return socialList.map((npc: any, index: number) => {
        if (index !== targetIndex || !npc || typeof npc !== 'object') return npc;
        const intimacyTypes = 提取亲密行为类型(responseFactText, npc).filter((type) => type !== '阴道交');
        if (intimacyTypes.length <= 0) return npc;
        const merged = new Map<string, any>();
        (Array.isArray(npc.首次亲密记录) ? npc.首次亲密记录 : []).forEach((record: any) => {
            if (record?.类型 && NPC允许亲密行为类型(npc, record.类型)) merged.set(record.类型, record);
        });
        intimacyTypes.forEach((type) => {
            const existing = merged.get(type);
            if (existing?.是否已发生 && existing?.第一次对象) return;
            merged.set(type, {
                ...existing,
                类型: type,
                是否已发生: true,
                第一次对象: existing?.第一次对象 || playerName || '主角',
                第一次时间: existing?.第一次时间 || eventDate,
                第一次描述: existing?.第一次描述 || 构建首次亲密描述(responseFactText, playerName, type)
            });
        });
        const nextRecords = Array.from(merged.values());
        const analRecord = nextRecords.find((record: any) => record?.类型 === '肛交' && record?.是否已发生);
        const nextSexLossArchive = 是否男娘NPC(npc) && analRecord
            ? {
                ...(npc.失贞档案 && typeof npc.失贞档案 === 'object' ? npc.失贞档案 : {}),
                是否失贞: true,
                第一次对象: (npc.失贞档案 as any)?.第一次对象 || analRecord.第一次对象 || playerName || '主角',
                第一次时间: (npc.失贞档案 as any)?.第一次时间 || analRecord.第一次时间 || eventDate,
                第一次描述: (npc.失贞档案 as any)?.第一次描述 || analRecord.第一次描述 || 构建首次亲密描述(responseFactText, playerName, '肛交')
            }
            : npc.失贞档案;
        return {
            ...npc,
            ...(nextSexLossArchive ? { 失贞档案: nextSexLossArchive } : {}),
            首次亲密记录: nextRecords
        };
    });
};

const 攻略目标事实正则 = /(攻略(?:目标|对象)|目标(?:女主|女性|女子|姑娘)|锁定(?:为)?(?:女主|攻略对象|攻略目标)|追求对象|心仪对象|倾慕对象|重点推进(?:对象)?|纳入(?:女主|攻略|关系)(?:线|对象|目标)?)/;
const 关系成立事实正则 = /(发生(?:了)?关系|确立(?:了)?关系|关系(?:已经|正式)?(?:成立|确定|突破|升温)|成为(?:道侣|伴侣|恋人|情人|红颜|妻子|夫人)|结为(?:道侣|伴侣|夫妻)|定情|互许终身|私定终身|双修关系|亲密关系(?:成立|确定|突破)?|初次亲密关系|初夜|破处|失身|内射|中出)/;
const 关系目标字段正则 = /(攻略|女主|目标|追求|心仪|倾慕|恋人|伴侣|道侣|情人|红颜|妻子|夫人|定情|亲密|初夜|失身|双修|发生关系|关系突破)/;

const 提取关系目标事实文本 = (response: GameResponse): string => {
    const parts = [提取响应事实文本(response)];
    if (Array.isArray(response?.tavern_commands)) {
        response.tavern_commands.forEach((cmd: any) => {
            parts.push(typeof cmd?.key === 'string' ? cmd.key : '');
            if (typeof cmd?.value === 'string') {
                parts.push(cmd.value);
            } else if (cmd?.value && typeof cmd.value === 'object') {
                try {
                    parts.push(JSON.stringify(cmd.value));
                } catch {
                    // ignore non-serializable command values
                }
            }
        });
    }
    return parts.filter(Boolean).join('\n');
};

const NPC字段是否含关系目标语义 = (npc: any): boolean => {
    const scalarText = [
        npc?.关系状态,
        npc?.身份,
        npc?.简介,
        npc?.核心性格特征,
        npc?.关系突破条件,
        npc?.好感度突破条件,
        npc?.对主角称呼,
        npc?.备注,
        npc?.标签
    ].filter((value) => typeof value === 'string').join(' ');
    if (关系目标字段正则.test(scalarText)) return true;
    const relationText = Array.isArray(npc?.关系网变量)
        ? npc.关系网变量.map((item: any) => [item?.对象姓名, item?.关系, item?.备注].filter(Boolean).join(' ')).join(' ')
        : '';
    if (关系目标字段正则.test(relationText)) return true;
    const memoryText = Array.isArray(npc?.记忆)
        ? npc.记忆.map((item: any) => typeof item?.内容 === 'string' ? item.内容 : '').join(' ')
        : '';
    return 关系目标字段正则.test(memoryText);
};

const 应用女性关系目标主要角色兜底 = (
    response: GameResponse,
    socialList: any[],
    options?: { heroinePlanEnabled?: boolean }
): any[] => {
    if (options?.heroinePlanEnabled === false) return socialList;
    if (!Array.isArray(socialList) || socialList.length <= 0) return socialList;
    const factText = 提取关系目标事实文本(response);
    const hasGlobalTargetFact = 攻略目标事实正则.test(factText) || 关系成立事实正则.test(factText);
    let changed = false;
    const nextList = socialList.map((npc: any) => {
        if (!npc || typeof npc !== 'object' || !是否女性NPC(npc) || npc?.是否主要角色 === true) return npc;
        const mentionedAsTarget = Boolean(hasGlobalTargetFact && 文本包含任一NPC名称(factText, npc));
        const fieldMarked = NPC字段是否含关系目标语义(npc);
        if (!mentionedAsTarget && !fieldMarked) return npc;
        changed = true;
        return { ...npc, 是否主要角色: true };
    });
    return changed ? nextList : socialList;
};

const 死亡事实肯定正则 = /(死亡|已死|身亡|阵亡|战死|气绝|断气|毙命|殒命|咽气|陨落|灰飞烟灭|魂飞魄散|形神俱灭|神魂俱灭|化为飞灰|尸骨无存|尸体|遗体|残尸|当场(?:死|亡|身亡|毙命)|再无(?:气息|生机)|命丧|头颅落地|心脉(?:断绝|俱断)|被[^。！？\n\r]{0,24}(?:杀死|轰杀|打到陨落|打成飞灰|碾碎|湮灭)|杀死(?:了)?|一分为二|切成两截|断成两截)/;
const 死亡事实否定正则 = /(未死|没死|没有死|并未死|尚未死|不曾死|差点|险些|几乎|差一点|差些|昏死|假死|装死|濒死|垂死|重伤|保住(?:了)?性命|留有一线生机|逃过一劫|要死了|爽死了|舒服死了|羞死了|吓死了|笑死了|累死了|疼死了)/;
const 死亡状态正则 = /(死亡|已死|身亡|阵亡|战死|气绝|断气|毙命|殒命|已故|陨落|灰飞烟灭|魂飞魄散|形神俱灭|神魂俱灭|化为飞灰|尸骨无存)/;

const 提取死亡事实句 = (responseFactText: string): string => {
    const sentences = 拆分事实句(responseFactText);
    return sentences.find((sentence) => 死亡事实肯定正则.test(sentence) && !死亡事实否定正则.test(sentence)) || '';
};

const 提取死亡事实相关NPC索引 = (deathSentence: string, socialList: any[]): number | null => {
    if (!deathSentence) return null;
    const candidates = (Array.isArray(socialList) ? socialList : [])
        .map((npc: any, index: number) => ({ npc, index, names: 读取NPC名称列表(npc) }))
        .filter((item) => item.names.length > 0);
    const mentioned = candidates.filter((item) => item.names.some((name) => deathSentence.includes(name)));
    const scoreCandidate = (item: { npc: any; index: number; names: string[] }) => {
        const nameScores = item.names.map((name) => {
            const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const 被动死亡 = new RegExp(`${escapedName}[^。！？\\n\\r]{0,20}(?:被[^。！？\\n\\r]{0,36})?(?:杀死|斩杀|击杀|害死|毙命|贯穿|斩落|刺死|砍死|轰杀|打到陨落|打成飞灰|碾碎|湮灭|切成两截|断成两截|一分为二)`).test(deathSentence);
            const 主体死亡 = new RegExp(`${escapedName}[^。！？\\n\\r]{0,36}(?:死亡|已死|身亡|阵亡|战死|气绝|断气|毙命|殒命|咽气|陨落|灰飞烟灭|魂飞魄散|形神俱灭|神魂俱灭|化为飞灰|尸骨无存|尸体|遗体|残尸|再无(?:气息|生机)|心脉(?:断绝|俱断)|一分为二|切成两截|断成两截)`).test(deathSentence);
            const 宾语死亡 = new RegExp(`(?:杀死|斩杀|击杀|害死|刺死|砍死|轰杀|打到陨落|打成飞灰|碾碎|湮灭|切成两截|断成两截|一分为二)(?:了)?[^。！？\\n\\r]{0,12}${escapedName}`).test(deathSentence);
            const 疑似施害者 = new RegExp(`${escapedName}[^。！？\\n\\r]{0,12}(?:杀死|斩杀|击杀|害死|刺死|砍死|轰杀|打到陨落|打成飞灰|碾碎|湮灭)`).test(deathSentence);
            return {
                name,
                score: (被动死亡 ? 4 : 0) + (主体死亡 ? 3 : 0) + (宾语死亡 ? 4 : 0) - (疑似施害者 ? 3 : 0)
            };
        }).sort((a, b) => b.score - a.score || deathSentence.indexOf(a.name) - deathSentence.indexOf(b.name));
        return {
            ...item,
            name: nameScores[0]?.name || item.names[0],
            score: nameScores[0]?.score || 0
        };
    };
    if (mentioned.length === 1) {
        const scored = scoreCandidate(mentioned[0]);
        return scored.score > 0 ? scored.index : null;
    }
    if (mentioned.length > 1) {
        const scored = mentioned
            .map(scoreCandidate)
            .sort((a, b) => b.score - a.score || deathSentence.indexOf(a.name) - deathSentence.indexOf(b.name));
        if (scored[0]?.score > 0 && scored[0].score > (scored[1]?.score ?? -Infinity)) return scored[0].index;
        const presentMentioned = mentioned.filter((item) => item.npc?.是否在场 === true);
        if (presentMentioned.length === 1) return presentMentioned[0].index;
        const firstIndex = (item: { names: string[] }) => Math.min(...item.names.map((name) => deathSentence.indexOf(name)).filter((index) => index >= 0));
        const exactNameFirst = [...mentioned].sort((a, b) => firstIndex(a) - firstIndex(b));
        return exactNameFirst[0].index;
    }
    return null;
};

const NPC死亡字段含无依据死亡状态 = (npc: any): boolean => {
    const statusText = [npc?.状态, npc?.生死状态, npc?.生命状态].filter(Boolean).join(' ');
    return 死亡状态正则.test(statusText);
};

const NPC已有死亡依据 = (npc: any): boolean => {
    return typeof npc?.死亡时间 === 'string' && npc.死亡时间.trim().length > 0;
};

const 清理无依据死亡状态 = (socialList: any[]): any[] => {
    if (!Array.isArray(socialList) || socialList.length <= 0) return socialList;
    let changed = false;
    const nextList = socialList.map((npc: any) => {
        if (!npc || typeof npc !== 'object') return npc;
        if (!NPC死亡字段含无依据死亡状态(npc) || NPC已有死亡依据(npc)) return npc;
        changed = true;
        const next = { ...npc };
        if (死亡状态正则.test(String(next.状态 || ''))) {
            const hp = Number(next.当前血量);
            const maxHp = Number(next.最大血量);
            if (Number.isFinite(hp) && hp <= 0 && Number.isFinite(maxHp) && maxHp > 0) {
                next.状态 = '重伤';
            } else {
                delete next.状态;
            }
        }
        if (死亡状态正则.test(String(next.生死状态 || ''))) delete next.生死状态;
        if (死亡状态正则.test(String(next.生命状态 || ''))) delete next.生命状态;
        if (死亡状态正则.test(String(next.死亡描述 || ''))) delete next.死亡描述;
        if (Array.isArray(next.DEBUFF)) {
            const filteredDebuff = next.DEBUFF.filter((item: any) => !状态效果是死亡判定(item));
            if (filteredDebuff.length > 0) {
                next.DEBUFF = filteredDebuff;
            } else {
                delete next.DEBUFF;
            }
        }
        return next;
    });
    return changed ? nextList : socialList;
};

const 生成死亡事实日期 = (envLike: any): string => (
    typeof envLike?.时间 === 'string' && envLike.时间.trim()
        ? envLike.时间.trim()
        : new Date().toISOString()
);

const 应用死亡事实到NPC = (
    response: GameResponse,
    socialList: any[],
    envLike: any
): any[] => {
    const responseFactText = 提取响应事实文本(response);
    const deathSentence = 提取死亡事实句(responseFactText);
    const targetIndex = 提取死亡事实相关NPC索引(deathSentence, socialList);
    if (targetIndex === null) return 清理无依据死亡状态(socialList);

    const eventDate = 生成死亡事实日期(envLike);
    return socialList.map((npc: any, index: number) => {
        if (index !== targetIndex || !npc || typeof npc !== 'object') return npc;
        const currentDebuffs = Array.isArray(npc.DEBUFF) ? npc.DEBUFF : [];
        const hasDeathDebuff = currentDebuffs.some((item: any) => 状态效果是死亡判定(item));
        const deathDebuff = {
            名称: '死亡',
            描述: deathSentence || '角色已死亡。',
            效果: '角色已死亡，气血归零，不能继续作为在场行动角色。',
            开始时间: eventDate,
            结束时间: '永久'
        };
        return {
            ...npc,
            当前血量: 0,
            状态: '死亡',
            生死状态: '死亡',
            生命状态: '死亡',
            是否在场: false,
            死亡时间: npc.死亡时间 || eventDate,
            死亡描述: npc.死亡描述 || deathSentence,
            DEBUFF: hasDeathDebuff
                ? currentDebuffs.map((item: any) => {
                    return 状态效果是死亡判定(item)
                        ? { ...deathDebuff, ...item, 名称: item?.名称 || '死亡' }
                        : item;
                })
                : [...currentDebuffs, deathDebuff]
        };
    });
};

const 装备移除触发正则 = /(卸下|脱下|取下|摘下|换下|换装|更换|丢弃|扔掉|遗弃|卖出|售卖|出售|卖给|卖了|卖掉|上架|典当|赠予|交给|交出|缴械|被夺|夺走|抢走|没收|遗失|失落|掉落|损坏|毁坏|破碎|断裂|烧毁|腐蚀|消耗|报废|解除装备|卸除装备)/;

const 命令是否有装备移除触发 = (cmd: any, responseFactText: string): boolean => {
    const commandText = [
        cmd?.key,
        typeof cmd?.value === 'string' ? cmd.value : '',
        typeof cmd?.reason === 'string' ? cmd.reason : '',
        typeof cmd?.原因 === 'string' ? cmd.原因 : '',
        typeof cmd?.说明 === 'string' ? cmd.说明 : '',
        responseFactText
    ].filter(Boolean).join('\n');
    return 装备移除触发正则.test(commandText);
};

const 净化角色装备命令 = (
    cmd: any,
    currentEquipment: Record<string, any>,
    responseFactText: string
): any | null => {
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    if (!normalizedKey.startsWith('gameState.角色.装备')) return cmd;
    const action = (cmd?.action || 'set') as string;
    const allowRemoval = 命令是否有装备移除触发(cmd, responseFactText);
    if (allowRemoval) return cmd;

    const rest = normalizedKey.slice('gameState.角色.装备'.length).replace(/^\./, '');
    if (!rest) {
        if (action === 'delete') return null;
        if (cmd?.value && typeof cmd.value === 'object' && !Array.isArray(cmd.value)) {
            const nextValue = { ...cmd.value };
            let changed = false;
            装备槽位列表.forEach((slot) => {
                if (!(slot in nextValue)) return;
                if (!是空装备值(nextValue[slot])) return;
                if (是空装备值(currentEquipment?.[slot])) return;
                nextValue[slot] = currentEquipment[slot];
                changed = true;
            });
            return changed ? { ...cmd, value: nextValue } : cmd;
        }
        if (是空装备值(cmd?.value) && Object.values(currentEquipment || {}).some((value) => !是空装备值(value))) {
            return null;
        }
        return cmd;
    }

    const slot = rest.split(/[.\[]/, 1)[0];
    if (!装备槽位集合.has(slot)) return cmd;
    if ((action === 'delete' || 是空装备值(cmd?.value)) && !是空装备值(currentEquipment?.[slot])) {
        return null;
    }
    return cmd;
};

const 是否社交生理高风险命令 = (cmd: any): boolean => {
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    if (!normalizedKey.startsWith('gameState.社交[')) return false;
    const action = (cmd?.action || 'set') as string;
    if (/\.初夜(?:夺取者|时间|描述)$/.test(normalizedKey) && !/\.死亡时间$/.test(normalizedKey)) return true;
    if (/\.失贞档案(?:$|\.)/.test(normalizedKey) && action !== 'delete') return true;
    if (/\.首次亲密记录(?:$|\[)/.test(normalizedKey) && action !== 'delete') return true;
    if (/\.是否处女$/.test(normalizedKey) && action !== 'delete' && cmd?.value === false) return true;
    if (/\.子宫(?:$|\.)/.test(normalizedKey) && action !== 'delete') return true;
    return false;
};

const 是否明确孕产事实 = (text: string): boolean => (
    句子存在肯定事实(
        text,
        /生理期|经期|月事|行经|癸水|天癸|排卵期|受孕期|受孕|怀孕|有孕|妊娠|孕|胎儿|胎动|临盆|生产|分娩|诞下|产下|产子|产女|生下|出生|降生|催生|催产|提前生育|提前生产|时间加速|岁月加速|光阴加速|时光加速|加速秘法/u
    )
);

const 净化社交生理命令 = (
    cmd: any,
    responseFactText: string
): any | null => {
    if (!是否社交生理高风险命令(cmd)) return cmd;
    if (
        是否明确体内射精事实(responseFactText)
        || 是否明确初次关系事实(responseFactText)
        || 是否明确非阴道首次亲密事实(responseFactText)
        || 是否明确孕产事实(responseFactText)
    ) return cmd;
    return null;
};

const 净化角色天赋背景命令 = (
    cmd: any,
    currentChar: any,
    openingProfileGuard = false
): any | null => {
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    if (!normalizedKey.startsWith('gameState.角色.天赋列表')
        && !normalizedKey.startsWith('gameState.角色.出身背景')) return cmd;
    const action = (cmd?.action || 'set') as string;
    if (action !== 'set') return cmd;
    if (normalizedKey === 'gameState.角色.天赋列表') {
        const existingList = Array.isArray(currentChar?.天赋列表) ? currentChar.天赋列表 : [];
        const newValue = cmd?.value;
        if (!Array.isArray(newValue)) return cmd;
        const merged = newValue.map((item: any) => {
            if (!item || typeof item !== 'object') return item;
            const name = typeof item?.名称 === 'string' ? item.名称.trim() : '';
            if (!name) return item;
            const match = existingList.find((e: any) => e?.名称 === name);
            if (!match) return item;
            if (openingProfileGuard) {
                // 开局阶段玩家原文优先：AI 只能补玩家留空的字段，不能改写描述/效果。
                return {
                    ...item,
                    ...Object.fromEntries(
                        Object.entries(match).filter(([, v]) => v !== undefined && v !== null && v !== '')
                    )
                };
            }
            return {
                ...match,
                ...Object.fromEntries(
                    Object.entries(item).filter(([k, v]) => {
                        if (k === '名称') return true;
                        return v !== undefined && v !== null && v !== '';
                    })
                )
            };
        });
        if (openingProfileGuard) {
            // AI 漏写/删掉的玩家天赋必须保留，不能在开局被静默删除。
            const mergedNames = new Set(merged.map((item: any) => item?.名称));
            for (const existing of existingList) {
                if (existing?.名称 && !mergedNames.has(existing.名称)) merged.push(existing);
            }
        }
        return { ...cmd, value: merged };
    }
    if (normalizedKey === 'gameState.角色.出身背景') {
        const existing = currentChar?.出身背景 || {};
        const newValue = cmd?.value;
        if (!newValue || typeof newValue !== 'object' || Array.isArray(newValue)) return cmd;
        const merged = openingProfileGuard
            ? {
                // 开局阶段玩家原文优先：AI 只能补玩家留空的字段。
                ...newValue,
                ...Object.fromEntries(
                    Object.entries(existing).filter(([, v]) => v !== undefined && v !== null && v !== '')
                )
            }
            : {
                ...existing,
                ...Object.fromEntries(
                    Object.entries(newValue).filter(([k, v]) => {
                        if (k === '名称') return true;
                        return v !== undefined && v !== null && v !== '';
                    })
                )
            };
        return { ...cmd, value: merged };
    }
    return cmd;
};

const 规范化命令姓名 = (value: unknown): string => (
    typeof value === 'string'
        ? value.trim()
        : ''
);

const 社交新增保留栏目名 = new Set([
    '队伍', '社交', '背包', '装备', '战斗', '世界', '地图', '门派', '任务', '约定', '剧情', '规划', '记忆',
    '玩家', '角色', '主角', '同伴', '队友', '同行', '随行者', '关系', '人物', 'NPC'
]);

const 是否保留栏目式社交姓名 = (name: string): boolean => {
    if (!name) return false;
    if (社交新增保留栏目名.has(name)) return true;
    return /^(?:队伍|社交|背包|装备|战斗|世界|地图|门派|任务|约定|剧情|规划|记忆)(?:数据|信息|列表|面板|状态|更新)?$/u.test(name);
};

const 提取社交姓名命令索引 = (rawKey: unknown): number | null => {
    const normalizedKey = normalizeStateCommandKey(typeof rawKey === 'string' ? rawKey : '');
    const match = normalizedKey.match(/^gameState\.社交\[(\d+)\]\.姓名$/);
    if (!match) return null;
    const index = Number(match[1]);
    return Number.isInteger(index) && index >= 0 ? index : null;
};

const 净化社交姓名命令 = (cmd: any, currentSocial: any[], responseFactText = '', variablePlanText = ''): any | null => {
    if (检测NPC姓名改写风险命令([cmd], currentSocial).length > 0) return null;
    const key = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    // 改名只允许「临时称呼 → 真名」，且代称→真名必须在本回合正文/对白/变量规划里找到新名字。
    const 允许本次改名 = (previousName: string, nextName: string): boolean => {
        if (!previousName || !nextName) return true;
        if (normalizeNpcNameKey(previousName) === normalizeNpcNameKey(nextName)) return true;
        const 当前是占位 = 是否占位名(previousName);
        const 当前是代称 = 是代称式NPC称呼(previousName);
        const 目标是真名 = !是否占位名(nextName) && !是代称式NPC称呼(nextName);
        if (!(当前是占位 || 当前是代称) || !目标是真名) return false;
        // 占位名（角色9 / 新NPC1）回填真名是既定通道，不额外要求证据；
        // 代称（青衣女子 / 王掌柜）长得更像人名，覆盖代价更高，必须有揭名依据。
        if (当前是占位) return true;
        return textMentionsNpcName(responseFactText, nextName)
            || (variablePlanText ? textMentionsNpcName(variablePlanText, nextName) : false);
    };
    let 存在非法改名 = false;
    // 完整对象更新/重复 push/数组重排也保留已有显示拼写。
    const preserveName = (npc: any): any => {
        const previous = 查找姓名保护对应NPC(npc, currentSocial);
        const previousName = 规范化命令姓名(previous?.姓名);
        const nextName = 规范化命令姓名(npc?.姓名 || npc?.名称 || npc?.name);
        if (previousName && normalizeNpcNameKey(previousName) === normalizeNpcNameKey(nextName)) {
            return { ...npc, 姓名: previous.姓名 };
        }
        if (!允许本次改名(previousName, nextName)) {
            存在非法改名 = true;
            return npc;
        }
        return npc;
    };
    if (/^gameState\.社交(?:\[\d+\])?$/.test(key)) {
        const nextValue = Array.isArray(cmd?.value) ? cmd.value.map(preserveName) : preserveName(cmd?.value);
        return 存在非法改名 ? null : { ...cmd, value: nextValue };
    }
    const index = 提取社交姓名命令索引(cmd?.key);
    if (index == null) return cmd;
    if ((cmd?.action || 'set') !== 'set') return cmd;
    const currentName = 规范化命令姓名(currentSocial?.[index]?.姓名);
    const nextName = 规范化命令姓名(cmd?.value);
    if (!currentName || !nextName) return cmd;
    if (normalizeNpcNameKey(currentName) === normalizeNpcNameKey(nextName)) return { ...cmd, value: currentSocial[index].姓名 };
    return 允许本次改名(currentName, nextName) ? cmd : null;
};

// 第1层防御：拦截越界的 `set 社交[N].子字段`（N >= 当前列表长度）。
// 这类命令会在 applyStateCommand 的中间路径自动创建无姓名空壳（稀疏空洞），
// 空壳随后被 标准化单个NPC 兜底成“角色N”，与对话框里的真实 sender 对不上。
// 合法的新建 NPC 应走 `push 社交 = {...}` 或整槽 `set 社交[N] = {...含姓名...}`，两者不受影响。
const 提取社交子字段命令索引 = (rawKey: unknown): number | null => {
    const normalizedKey = normalizeStateCommandKey(typeof rawKey === 'string' ? rawKey : '');
    const match = normalizedKey.match(/^gameState\.社交\[(\d+)\]\.[^\[.]+/u);
    if (!match) return null;
    const index = Number(match[1]);
    return Number.isInteger(index) && index >= 0 ? index : null;
};

const 净化越界社交索引命令 = (cmd: any, currentSocial: any[]): any | null => {
    const action = cmd?.action || 'set';
    if (action !== 'set' && action !== 'add' && action !== 'sub' && action !== 'push') return cmd;
    const index = 提取社交子字段命令索引(cmd?.key);
    if (index == null) return cmd;
    const list = Array.isArray(currentSocial) ? currentSocial : [];
    // 索引落在既有条目上 → 正常字段更新，放行。
    if (index < list.length) return cmd;
    // 越界子字段写入 → 会凭空造出无姓名空壳，丢弃该命令。
    return null;
};

const 提取新增社交命令姓名 = (cmd: any): string => {
    const action = cmd?.action || 'set';
    if (action !== 'push' && action !== 'add' && action !== 'set') return '';
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    const isWholeSocialAppend = normalizedKey === 'gameState.社交' && (action === 'push' || action === 'add');
    const isWholeSocialSlotSet = /^gameState\.社交\[\d+\]$/.test(normalizedKey) && action === 'set';
    if (!isWholeSocialAppend && !isWholeSocialSlotSet) return '';
    const value = cmd?.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
    return 规范化命令姓名(value?.姓名 || value?.名称);
};

const 是否新增社交对象命令 = (cmd: any, currentSocial?: any[]): boolean => {
    const action = cmd?.action || 'set';
    if (action !== 'push' && action !== 'add' && action !== 'set') return false;
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    const isWholeSocialAppend = normalizedKey === 'gameState.社交' && (action === 'push' || action === 'add');
    const isWholeSocialSlotSet = /^gameState\.社交\[\d+\]$/.test(normalizedKey) && action === 'set';
    if (!isWholeSocialAppend && !isWholeSocialSlotSet) return false;
    const value = cmd?.value;
    if (!(Boolean(value) && typeof value === 'object' && !Array.isArray(value))) return false;
    // 整槽 set 社交[N]：只有索引越界（N >= 当前列表长度）才是"新增空壳"；
    // 落在既有条目上的整槽 set 属于合并更新（允许不带姓名），不算新增。
    if (isWholeSocialSlotSet) {
        const slotMatch = normalizedKey.match(/^gameState\.社交\[(\d+)\]$/);
        const index = slotMatch ? Number(slotMatch[1]) : -1;
        const len = Array.isArray(currentSocial) ? currentSocial.length : 0;
        if (Number.isInteger(index) && index >= 0 && index < len) return false;
    }
    return true;
};

/**
 * 给「已经通过新增依据校验」的新 NPC 补稳定 ID。
 * 背景：AI 的 push 社交 通常不写 id，标准化时会被填成 npc_<下标>；而姓名规范化对代称式姓名
 * （青衣女子 / 白衣少女 / 老掌柜 等身份词结尾）要求「有稳定 ID + 有实质档案」才肯保留整条记录，
 * 于是新档开局大量代称角色会被当成占位空壳整条丢弃。这里补 ID 后，证据链判定仍然是唯一入口：
 * 真名在本回合正文/对白/变量规划里找不到的新增命令，仍然在上面的校验里被拒绝。
 */
const 补稳定NPCID = (cmd: any, name: string, social: any[]): any => {
    const value = cmd?.value;
    if (!value || typeof value !== 'object' || Array.isArray(value) || !name || !是否新增社交对象命令(cmd, social)) return cmd;
    const 现有小写ID = 规范化命令姓名(value?.id);
    const 现有大写ID = 规范化命令姓名(value?.ID);
    const 已稳定ID = [现有小写ID, 现有大写ID].find((id) => id && !/^npc_\d+$/.test(id)) || '';
    // 标准化只读 `id`：已有一个稳定 ID 时必须回填到 `id`，否则会被兜底成 npc_<下标>。
    // 没有任何稳定 ID 时按姓名派生（同名同 ID），并清掉残留的 npc_<下标>，避免它继续当匹配键。
    const nextValue: any = { ...value, id: 生成NPC稳定ID(name, social, 已稳定ID) };
    if (现有大写ID && (/^npc_\d+$/.test(现有大写ID) || 现有大写ID !== nextValue.id)) delete nextValue.ID;
    return { ...cmd, value: nextValue };
};

const 净化新增社交命令 = (
    cmd: any,
    currentSocial: any[],
    responseFactText: string,
    dialogueSenderKeys: Set<string>,
    playerName?: string,
    variablePlanText?: string
): any | null => {
    const key = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    // 所有整项写入都检查格式和叙事污染，包括整体 set；不能靠档案或正文依据绕过。
    const invalidName = (name: unknown): boolean => typeof name === 'string'
        && (!isNpcNameFormatValid(name) || 是否含姓名叙事污染(name) || 是否保留栏目式社交姓名(name.trim())
            || /^(?:未命名NPC|未命名|未知|无名|角色|NPC)\d*$/iu.test(name.trim()));
    if (/^gameState\.社交(?:\[\d+\])?$/.test(key)) {
        const entries = Array.isArray(cmd?.value) ? cmd.value : [cmd?.value];
        if (entries.some(npc => invalidName(npc?.姓名 || npc?.名称 || npc?.name))) return null;
    }
    if (/^gameState\.社交\[\d+\]\.姓名$/.test(key) && invalidName(cmd?.value)) return null;
    const nextName = 提取新增社交命令姓名(cmd);
    if (!nextName) {
        // 整体 push 社交 / 整槽 set 社交[N] 但漏写姓名 → 会造出无姓名空壳，直接丢弃；
        // 其余命令（非新增社交对象）放行交给后续逻辑。
        return 是否新增社交对象命令(cmd, currentSocial) ? null : cmd;
    }
    // 在 trim 之前检查原始姓名，避免尾部控制字符被清理后绕过新增校验。
    const rawName = cmd?.value?.姓名 || cmd?.value?.名称;
    if (typeof rawName === 'string' && hasNpcNamePollution(rawName)) return null;
    if (是否保留栏目式社交姓名(nextName)) return null;
    const nextKey = 归一化文本键(nextName);
    if (playerName && nextKey === 归一化文本键(playerName)) return null;
    const existing = (Array.isArray(currentSocial) ? currentSocial : []).some((npc: any) => (
        [npc?.id, ...读取NPC名称列表(npc)]
            .map(归一化文本键)
            .filter(Boolean)
            .includes(nextKey)
    ));
    if (existing) return cmd;
    if (dialogueSenderKeys.has(nextKey) || textMentionsNpcName(responseFactText, nextName)) return 补稳定NPCID(cmd, nextName, currentSocial);
    // `<变量规划>` 与变量命令同属本回合 AI 响应：NPC 协议允许"正文用代称叙述、变量层落真实姓名"，
    // 真名落在 `<变量规划>`（开局时它就是前台初始化说明稿）即构成合法新增依据；
    // 变量模型自行发明、规划里也没有的名字仍然会被拦截。
    if (variablePlanText && textMentionsNpcName(variablePlanText, nextName)) return 补稳定NPCID(cmd, nextName, currentSocial);
    return null;
};

const 规范化人物键 = normalizeNpcNameKey;

const 明确性别集合 = new Set(['男', '女', '男娘', '扶她']);

const 性别专属字段映射: Record<string, { 清除: string[]; 补齐占位: string[] }> = {
    '女': {
        清除: ['肉棒描述', '男娘设定', '扶她设定'],
        补齐占位: ['胸部描述', '小穴描述', '屁穴描述']
    },
    '男': {
        清除: ['胸部描述', '小穴描述', '屁穴描述', '子宫', '失贞档案', '名器档案', '扶她设定', '男娘设定'],
        补齐占位: []
    },
    '男娘': {
        清除: ['胸部描述', '小穴描述', '子宫', '失贞档案', '名器档案', '扶她设定'],
        补齐占位: ['肉棒描述', '屁穴描述', '男娘设定']
    },
    '扶她': {
        清除: [],
        补齐占位: ['胸部描述', '小穴描述', '屁穴描述', '肉棒描述', '扶她设定']
    },
};

const 处理性转档案重建 = (
    target: any,
    oldValue: string | undefined,
    newValue: string
): void => {
    if (!target || typeof target !== 'object') return;
    if (!明确性别集合.has(oldValue) || !明确性别集合.has(newValue)) return;
    if (oldValue === newValue) return;

    const mapping = 性别专属字段映射[newValue];
    if (!mapping) return;

    mapping.清除.forEach((field) => {
        if (field in target) {
            delete target[field];
        }
    });

    mapping.补齐占位.forEach((field) => {
        if (target[field] == null || target[field] === '') {
            target[field] = '待性转后重建';
        }
    });

    // 标记角色锚点失效，触发生图系统重制
    target.角色锚点失效 = true;

    const 记录 = `${oldValue}->${newValue}`;
    const 旧记录 = typeof target.性转记录 === 'string' ? target.性转记录.trim() : '';
    target.性转记录 = 旧记录 ? `${旧记录}; ${记录}` : 记录;
};

const 过滤玩家本人门派成员 = (sect: any, playerName?: string): any => {
    if (!sect || typeof sect !== 'object' || !Array.isArray(sect.重要成员)) return sect;
    const playerKey = 规范化人物键(playerName);
    const nextMembers = sect.重要成员.filter((member: any) => {
        if (!member || typeof member !== 'object') return true;
        if (member.是否玩家本人 === true) return false;
        const id = typeof member.id === 'string' ? member.id : '';
        if (id.includes('sect_member_player_')) return false;
        if (playerKey && 规范化人物键(member.姓名) === playerKey) return false;
        return true;
    });
    return nextMembers.length === sect.重要成员.length
        ? sect
        : { ...sect, 重要成员: nextMembers };
};

/**
 * 脚本化金钱增量对账：
 * 取出（或预览）本回合脚本/系统侧（拍卖行寄售结算等）登记的金钱增量并叠加到角色底层金额，
 * 保证它不会被 AI 变量模型基于旧快照的绝对 `set 角色.金钱` 命令覆盖掉。
 * 必须在所有 AI 命令应用完毕、且 `结算已完成任务奖励` 之后调用，落地前最后一步叠加。
 *
 * 关键：仅在「真正落地」(shouldApplyState=true) 时消费增量；
 * 模拟/预览 (applyState:false) 只预览、不消费，避免增量在真实状态更新前被提前吞掉，
 * 否则会出现 CodeRabbit 指出的「模拟阶段消费掉收入、真实落地时再次丢失」问题。
 *
 * @param 是否落地 为 true 时消费并清零累加器；为 false 时仅读取（peek）不消费。
 */
const 应用脚本化金钱对账 = (角色: 角色数据结构 | undefined, 是否落地: boolean): 角色数据结构 => {
    if (!角色 || typeof 角色 !== 'object') return 角色 as 角色数据结构;
    const delta = 是否落地 ? consumeScriptedMoneyDelta() : peekScriptedMoneyDelta();
    if (delta > 0) {
        return 自动增加BaseAmount(角色, delta);
    }
    return 角色;
};

const 标准化防重物品名 = (value: unknown): string => (
    typeof value === 'string'
        ? value.replace(/[《》【】\[\]「」『』“”"']/g, '').replace(/\s+/g, '').toLowerCase()
        : ''
);

const 是储物容器物品 = (item: any): boolean => (
    Boolean(item && typeof item === 'object' && (物品本体是储物容器(item) || String(item?.类型 || '').trim() === '储物'))
);

const 是背景占位条目 = (item: any): boolean => (
    typeof item?.ID === 'string'
    && item.ID.startsWith('bg_item_')
    && ['杂物', '杂项', ''].includes(String(item?.类型 || '').trim())
    && Number(item?.最大耐久 || 0) <= 1
    && Number(item?.价值 || 0) <= 0
);

/**
 * 源头阻断：当 `角色.物品列表` 已有出身背景物化的 `bg_item_*` 或同名储物容器时，
 * AI 在开局变量生成阶段若仍执行 `push 角色.物品列表 = { 名称: '旧储物袋', ... }`，
 * 就地转为更新既有条目并重映射随后引用该新 ID 的装备槽位，避免背包生成两份同款物品或双 `[装]`。
 */
const 重定向重复物品Push命令 = (
    cmd: TavernCommand,
    charBuffer: any,
    retargetedItemIds: Map<string, string>,
    isOpeningRound?: boolean
): TavernCommand => {
    const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '');
    const action = (cmd?.action || 'set') as string;
    if (normalizedKey === 'gameState.角色.物品列表' && (action === 'push' || action === 'add')) {
        const pushed = cmd?.value;
        if (!pushed || typeof pushed !== 'object' || Array.isArray(pushed)) return cmd;
        const pushedKey = 标准化防重物品名(pushed.名称);
        if (!pushedKey) return cmd;
        const items = Array.isArray(charBuffer?.物品列表) ? charBuffer.物品列表 : [];
        const existingIndex = items.findIndex((existing: any) => {
            if (!existing || typeof existing !== 'object') return false;
            const existingKey = 标准化防重物品名(existing.名称);
            if (!existingKey) return false;
            const isSameOrExtended = existingKey === pushedKey
                || (是背景占位条目(existing) && existingKey.length >= 2 && pushedKey.includes(existingKey));
            if (!isSameOrExtended) return false;
            if (typeof existing.ID === 'string' && existing.ID.startsWith('bg_item_')) {
                return 是背景占位条目(existing) || 是储物容器物品(pushed) || isOpeningRound === true;
            }
            if (是储物容器物品(existing) && 是储物容器物品(pushed) && existingKey === pushedKey) {
                return Boolean(pushed.当前装备部位) || isOpeningRound === true;
            }
            return false;
        });
        if (existingIndex < 0) return cmd;

        const existing = items[existingIndex];
        const merged: Record<string, any> = { ...existing };
        const pushedName = typeof pushed.名称 === 'string' ? pushed.名称.trim() : '';
        if (pushedName && 是背景占位条目(existing) && pushedName.replace(/\s+/g, '').length > String(existing.名称 || '').replace(/\s+/g, '').length) {
            merged.名称 = pushedName;
        }
        const incomingType = typeof pushed.类型 === 'string' ? pushed.类型.trim() : '';
        if (incomingType && (!merged.类型 || merged.类型 === '杂物' || merged.类型 === '杂项')) {
            merged.类型 = incomingType;
        }
        const incomingQuality = typeof pushed.品质 === 'string' ? pushed.品质.trim() : '';
        if (incomingQuality && (!merged.品质 || merged.品质 === '凡品')) {
            merged.品质 = incomingQuality;
        }
        const incomingDesc = typeof pushed.描述 === 'string' ? pushed.描述.trim() : '';
        if (incomingDesc && (!merged.描述 || incomingDesc.length > String(merged.描述).length)) {
            merged.描述 = incomingDesc;
        }
        ['重量', '价值', '当前耐久', '最大耐久', '攻击力', '最小攻击', '最大攻击', '攻速修正', '格挡率', '物理防御', '内功防御', '武器子类', '装备位置', '使用效果', '词条列表'].forEach((field) => {
            const val = pushed[field];
            const cur = merged[field];
            const valValid = Array.isArray(val) ? val.length > 0 : Number(val) > 0 || (typeof val === 'string' && val.trim().length > 0);
            const curValid = Array.isArray(cur) ? cur.length > 0 : Number(cur) > 0 || (typeof cur === 'string' && cur.trim().length > 0);
            if (valValid && !curValid) merged[field] = val;
        });
        if (Number(pushed.当前耐久) > Number(merged.当前耐久 || 0)) merged.当前耐久 = pushed.当前耐久;
        if (Number(pushed.最大耐久) > Number(merged.最大耐久 || 0)) merged.最大耐久 = pushed.最大耐久;
        if (Number(pushed.价值) > Number(merged.价值 || 0)) merged.价值 = pushed.价值;
        if (Number(pushed.重量) > 0 && !(Number(merged.重量) > 0.1)) merged.重量 = pushed.重量;
        // 已有条目没有装备位置而新推送明确带了腰部/对应槽位且当前该槽位空闲或指向该条目时才补入，不产生双 [装]。
        if (pushed.当前装备部位 && !merged.当前装备部位) {
            const slotRef = String(charBuffer?.装备?.[pushed.当前装备部位] || '').trim();
            if (!slotRef || slotRef === '无' || slotRef === existing.ID || slotRef === existing.名称 || slotRef === pushed.ID) {
                merged.当前装备部位 = pushed.当前装备部位;
            }
        }
        const pushedId = typeof pushed.ID === 'string' ? pushed.ID.trim() : '';
        const existingId = typeof existing.ID === 'string' ? existing.ID.trim() : '';
        if (pushedId && existingId && pushedId !== existingId) {
            retargetedItemIds.set(pushedId, existingId);
        }
        return { ...cmd, action: 'set', key: `角色.物品列表[${existingIndex}]`, value: merged };
    }

    if (retargetedItemIds.size > 0 && normalizedKey.startsWith('gameState.角色.装备')) {
        if (normalizedKey === 'gameState.角色.装备' && cmd?.value && typeof cmd.value === 'object' && !Array.isArray(cmd.value)) {
            let changed = false;
            const nextEquip = { ...cmd.value };
            for (const [slot, val] of Object.entries(nextEquip)) {
                if (typeof val === 'string' && retargetedItemIds.has(val.trim())) {
                    nextEquip[slot] = retargetedItemIds.get(val.trim());
                    changed = true;
                }
            }
            return changed ? { ...cmd, value: nextEquip } : cmd;
        }
        if (typeof cmd?.value === 'string' && retargetedItemIds.has(cmd.value.trim())) {
            return { ...cmd, value: retargetedItemIds.get(cmd.value.trim()) };
        }
    }

    return cmd;
};

export type 响应命令处理诊断 = {
    command: TavernCommand;
    status: 'accepted' | 'rejected';
    code?: VariableCommandRejectionCode;
    reason?: string;
    /** 仅开局预检提供：归一化和重定向前的 tavern_commands 零基序号。 */
    commandIndex?: number;
};

export const 执行响应命令处理 = (
    response: GameResponse,
    currentState: 响应命令处理状态,
    deps: 响应命令处理依赖,
    baseState?: Partial<响应命令处理状态>,
    options?: {
        applyState?: boolean;
        isOpeningRound?: boolean;
        executionMode?: 'normal' | 'review-preview' | 'review-apply' | 'edit-preview' | 'opening-validation';
        reviewNameContext?: NpcTemplateNameContext;
        reviewTimeReference?: unknown;
        reviewBeforeSocial?: any[];
        reviewNotes?: string;
        onCommandDiagnostic?: (diagnostic: 响应命令处理诊断) => void;
        heroinePlanEnabled?: boolean;
    }
): 响应命令处理状态 => {
    const openingValidation = options?.executionMode === 'opening-validation';
    if (openingValidation) {
        // 起始规范化、命令缓冲和诊断都只能接触本次隔离的副本。
        const input = { response, currentState, baseState };
        const isolated: typeof input = typeof structuredClone === 'function'
            ? structuredClone(input)
            : JSON.parse(JSON.stringify(input));
        ({ response, currentState, baseState } = isolated);
        if (!Array.isArray(response.tavern_commands) || !response.tavern_commands.length) return { ...currentState, ...baseState };
    }
    const reviewApply = options?.executionMode === 'review-apply';
    const reviewPreview = options?.executionMode === 'review-preview' || reviewApply;
    const editPreview = options?.executionMode === 'edit-preview';
    const patchPreview = reviewPreview || editPreview;
    const editBaseline = editPreview ? { ...currentState, ...baseState } : undefined;
    const equipmentReviewMoves = reviewPreview ? approvedEquipmentReviewMoves({ ...currentState, ...baseState }, response.tavern_commands || []) : [];
    if (reviewPreview) {
        currentState = JSON.parse(JSON.stringify(currentState));
        baseState = baseState ? JSON.parse(JSON.stringify(baseState)) : undefined;
        response = JSON.parse(JSON.stringify(response));
        // 空命令审查不能借规范化修改任何状态。
        if (!response.tavern_commands?.length) return { ...currentState, ...baseState };
        try {
            校验变量命令角色安全(response.tavern_commands, {
                baseState: { ...currentState, ...baseState }, parsedResponse: response,
                realmConfig: deps.境界配置,
                npcNameContext: options?.reviewNameContext || { currentSocial: (baseState || currentState).社交 },
                beforeSocial: options?.reviewBeforeSocial,
                reviewNotes: options?.reviewNotes
            });
        } catch (error: any) {
            response.tavern_commands.forEach(command => options?.onCommandDiagnostic?.({ command, status: 'rejected', code: variableCommandProtectionCode(error.message), reason: error.message }));
            return { ...currentState, ...baseState };
        }
    }
    if (editBaseline) {
        if (!response.tavern_commands?.length) return editBaseline;
        // 命令沙盒使用当前已结算状态，绝不进入后面的回合结算链路。
        currentState = JSON.parse(JSON.stringify(editBaseline));
        baseState = undefined;
        response = JSON.parse(JSON.stringify(response));
    }
    const shouldApplyState = !openingValidation && !patchPreview && options?.applyState !== false;
    const touchedRoots = new Set<string>();
    const executedCommands: TavernCommand[] = [];
    const reportCommandDiagnostic = (diagnostic: 响应命令处理诊断, commandIndex: number) =>
        options?.onCommandDiagnostic?.(openingValidation ? { ...diagnostic, commandIndex } : diagnostic);
    const heroinePlanEnabled = options?.heroinePlanEnabled !== false;
    let charBuffer = baseState?.角色 || currentState.角色;
    let envBuffer = (patchPreview ? (baseState?.环境 || currentState.环境) : deps.规范化环境信息(baseState?.环境 || currentState.环境));
    let socialBuffer = Array.isArray(baseState?.社交) ? baseState.社交 : currentState.社交;
    let worldBuffer = (patchPreview ? (baseState?.世界 || currentState.世界) : deps.规范化世界状态(baseState?.世界 || currentState.世界));
    let battleBuffer = (patchPreview ? (baseState?.战斗 || currentState.战斗) : deps.规范化战斗状态(baseState?.战斗 || currentState.战斗));
    let sectBuffer = (patchPreview ? (baseState?.玩家门派 || currentState.玩家门派) : deps.规范化门派状态(baseState?.玩家门派 || currentState.玩家门派));
    let tasksBuffer = Array.isArray(baseState?.任务列表) ? baseState.任务列表 : currentState.任务列表;
    let agreementsBuffer = Array.isArray(baseState?.约定列表) ? baseState.约定列表 : currentState.约定列表;
    let storyBuffer = (patchPreview ? (baseState?.剧情 || currentState.剧情) : deps.规范化剧情状态(baseState?.剧情 || currentState.剧情));
    let storyPlanBuffer = (patchPreview ? (baseState?.剧情规划 || currentState.剧情规划) : deps.规范化剧情规划状态(baseState?.剧情规划 || currentState.剧情规划));
    let heroinePlanBuffer = (patchPreview ? (baseState?.女主剧情规划 ?? currentState.女主剧情规划) : deps.规范化女主剧情规划状态(baseState?.女主剧情规划 ?? currentState.女主剧情规划));
    let fandomStoryPlanBuffer = (patchPreview ? (baseState?.同人剧情规划 ?? currentState.同人剧情规划) : deps.规范化同人剧情规划状态(baseState?.同人剧情规划 ?? currentState.同人剧情规划));
    let fandomHeroinePlanBuffer = (patchPreview ? (baseState?.同人女主剧情规划 ?? currentState.同人女主剧情规划) : deps.规范化同人女主剧情规划状态(baseState?.同人女主剧情规划 ?? currentState.同人女主剧情规划));
    const socialBeforeCommands = Array.isArray(socialBuffer) ? socialBuffer : [];
    const 补齐本回合公开人物 = (list: any[]) => {
        const recovered = 补录公开局外人物({ social: list, previousSocial: socialBeforeCommands,
            logs: response.logs, tasks: tasksBuffer, playerName: charBuffer?.姓名 });
        return recovered === list ? list : deps.规范化社交列表(recovered, { 合并同名: false });
    };
    const worldFactionsBeforeCommands = Array.isArray(worldBuffer?.势力列表) ? worldBuffer.势力列表 : [];
    const charGenderBeforeCommands = charBuffer?.性别;
    const charKungfuBeforeCommands = Array.isArray(charBuffer?.功法列表) ? charBuffer.功法列表 : [];

    const responseFactText = 提取响应事实文本(response);
    const 变量规划文本 = typeof response?.t_var_plan === 'string' ? response.t_var_plan.trim() : '';
    const dialogueSenderKeys = 提取对白发送者集合(response, charBuffer?.姓名);
    const retargetedItemIds = new Map<string, string>();
    if (Array.isArray(response.tavern_commands)) {
        // 主剧情偶尔把“亲密边界档案”的子字段写成扁平路径，先改写成注册表接受的嵌套路径再校验。
        response.tavern_commands = response.tavern_commands
            .map((cmd) => 归一化亲密边界档案命令键(cmd, { 社交: socialBuffer }));
        const deathRiskCommandIndices = 提取NPC死亡风险命令索引(response.tavern_commands, socialBuffer, response);
        const realmRegressionCommandIndices = 提取NPC境界回退风险命令索引(
            response.tavern_commands,
            socialBuffer,
            response,
            deps.境界配置
        );
        const profileOverwriteCommandIndices = 提取NPC档案覆写风险命令索引(
            response.tavern_commands,
            socialBuffer,
            response,
            openingValidation ? undefined : { beforeSocial: options?.reviewBeforeSocial, reviewNotes: options?.reviewNotes }
        );
        response.tavern_commands.forEach((cmd, commandIndex) => {
            const rejectCommand = (reason: string, code: VariableCommandRejectionCode = 'safety') =>
                reportCommandDiagnostic({ command: cmd, status: 'rejected', reason, code }, commandIndex);
            if (deathRiskCommandIndices.has(commandIndex)) {
                rejectCommand('正文没有足够证据确认 NPC 死亡，或命令缺少支持死亡判定的状态字段。', 'insufficientEvidence'); return;
            }
            if (realmRegressionCommandIndices.has(commandIndex)) {
                rejectCommand('正文没有足够证据表明 NPC 永久跌境、修为被废或旧档案有误，不能降低其境界。', 'insufficientEvidence'); return;
            }
            if (profileOverwriteCommandIndices.has(commandIndex)) {
                rejectCommand('无依据覆写既有 NPC 性别或核心身份体貌档案', 'insufficientEvidence'); return;
            }
            if (patchPreview) {
                const issue = validateVariableCommandBasics(cmd, { 角色: charBuffer, 环境: envBuffer, 社交: socialBuffer, 世界: worldBuffer, 战斗: battleBuffer, 玩家门派: sectBuffer, 任务列表: tasksBuffer, 约定列表: agreementsBuffer }, true);
                if (issue) { rejectCommand(issue.reason, issue.code); return; }
                const path = normalizeStateCommandKey(cmd.key);
                if (/^gameState\.(?:角色|环境|世界|战斗|玩家门派)$/.test(path)
                    || (editPreview && /^gameState\.(?:社交|任务列表|约定列表)$/.test(path) && cmd.action !== 'push')) {
                    rejectCommand(editPreview ? '请修改具体字段，不要替换完整业务对象或列表' : '审查不允许替换完整业务对象'); return;
                }
                if (editPreview && variableReviewCommandTouchesExcludedData(cmd)) {
                    rejectCommand('变量修改不允许写入图片、缓存或界面数据'); return;
                }
                if (editPreview && /^gameState\.环境\.时间(?:[.\[]|$)/.test(path)
                    && (path !== 'gameState.环境.时间' || cmd.action !== 'set')) {
                    rejectCommand('游戏时间只允许设置为有效时刻'); return;
                }
            }
            let safeCmd: any = cmd;
            // 普通执行与审查共用相同净化步骤；审查额外记录具体拒绝环节。
            // 开局变量阶段（含补写/全量重 Roll 的预检与落地）：玩家建档硬字段已由系统落地，
            // AI 只读不写；正常回合不启用，年龄推进/称号变化不受影响。
            const openingProfileGuard = openingValidation || options?.isOpeningRound === true;
            const stages: Array<[string, (value: any) => any]> = [
                // 主角姓名只由玩家决定：AI 静默改名/整对象覆盖冲掉姓名时，丢弃或保留原姓名。
                ['主角姓名被保护', value => 净化主角姓名命令(value, charBuffer)],
                ...(openingProfileGuard
                    ? [['开局建档硬字段被保护', (value: any) => 净化开局建档硬字段命令(value, charBuffer)] as [string, (value: any) => any]]
                    : []),
                ['装备修改缺少正文依据', value => isApprovedEquipmentReviewCommand(value, equipmentReviewMoves) ? value : 净化角色装备命令(value, charBuffer?.装备 || {}, responseFactText)],
                ['天赋/背景修改缺少正文依据', value => 净化角色天赋背景命令(value, charBuffer, openingProfileGuard)],
                ['生理字段缺少正文依据', value => 净化社交生理命令(value, responseFactText)],
                ['物品命令未通过安全净化', value => {
                    const match = normalizeStateCommandKey(value.key).match(/^gameState\.角色\.物品列表\[(\d+)\]$/u);
                    if (reviewPreview && value.action === 'delete' && match && isDisposableReviewCleanup({
                        ...currentState, 角色: charBuffer, 社交: socialBuffer, 世界: worldBuffer,
                        任务列表: tasksBuffer, 约定列表: agreementsBuffer
                    }, Number(match[1]))) return value;
                    return sanitizeInventoryCommand(value, charBuffer, responseFactText);
                }],
                ['NPC 姓名修改被保护', value => 净化社交姓名命令(value, socialBuffer, responseFactText, 变量规划文本)],
                ['越界社交索引', value => 净化越界社交索引命令(value, socialBuffer)],
                ['NPC 姓名非法/占位/污染，或缺少正文新增依据', value => 净化新增社交命令(value, socialBuffer, responseFactText, dialogueSenderKeys, charBuffer?.姓名, 变量规划文本)]
            ];
            for (const [reason, sanitize] of stages) {
                safeCmd = sanitize(safeCmd);
                if (!safeCmd) { rejectCommand(reason, /依据/.test(reason) ? 'insufficientEvidence' : 'safety'); return; }
            }
            if (!heroinePlanEnabled && 是否女主规划命令(safeCmd.key)) { rejectCommand('女主规划功能未启用'); return; }
            if (命令存在社交删除风险(safeCmd, socialBuffer)) { rejectCommand('NPC 删除保护', 'npcDeletion'); return; }
            const normalizedSafeKey = normalizeStateCommandKey(typeof safeCmd.key === 'string' ? safeCmd.key : '');
            const rawExecutableCmd = normalizedSafeKey === 'gameState.社交' && safeCmd.action === 'add'
                ? { ...safeCmd, action: 'push' as const }
                : safeCmd;
            const executableCmd = reviewPreview
                ? rawExecutableCmd
                : 重定向重复物品Push命令(rawExecutableCmd, charBuffer, retargetedItemIds, options?.isOpeningRound);
            if (是否游戏初始时间命令(safeCmd.key)) {
                rejectCommand(openingValidation ? '游戏初始时间是历程锚点，不允许用变量命令改写。' : '审查不允许更新时间'); return;
            }
            if (reviewPreview && /^gameState\.环境\.时间(?:[.\[]|$)/.test(normalizedSafeKey) &&
                (normalizedSafeKey !== 'gameState.环境.时间' || safeCmd.action !== 'set' ||
                    !hasExplicitReviewTimeEvidence(safeCmd.value, reviewNarratorTimeFacts(response.logs || []), options?.reviewTimeReference))) {
                rejectCommand('审查不允许更新时间：缺少可核实的明确正文时间证据', 'insufficientEvidence'); return;
            }
            if (是否环境时间命令(safeCmd.key) && safeCmd.action === 'set') {
                if (是否时间回退或异常重置(envBuffer?.时间, safeCmd.value)) {
                    rejectCommand('时间回退或异常重置'); return;
                }
            }
            if (safeCmd.action === 'set' && 是否缺少高层地点变更依据(safeCmd.key, envBuffer, safeCmd.value, responseFactText)) {
                rejectCommand('地点变更缺少正文依据', 'insufficientEvidence'); return;
            }
            // 对象副本拥有共享的原型；沙盒不能把内部对象路径交给状态应用器。
            if (openingValidation && /(?:^|[.\[\] ])(?:__proto__|constructor|prototype)(?:[.\[\] ]|$)/u.test(normalizedSafeKey)) {
                rejectCommand('开局预检不允许写入内部对象路径', 'unregisteredPath'); return;
            }
            if (openingValidation && (executableCmd.action === 'add' || executableCmd.action === 'sub')) {
                const numberLike = (value: unknown): boolean => (typeof value === 'number' || (typeof value === 'string' && !!value.trim()))
                    && Number.isFinite(Number(value));
                const current = readVariableCommandValue({ 角色: charBuffer, 环境: envBuffer, 社交: socialBuffer, 世界: worldBuffer,
                    战斗: battleBuffer, 玩家门派: sectBuffer, 任务列表: tasksBuffer, 约定列表: agreementsBuffer }, executableCmd.key);
                if (!numberLike(executableCmd.value) || (current != null && !numberLike(current))) {
                    rejectCommand('加减命令需要可计算的数值和数值字段，不能把无效值自动当成 0。', 'typeError'); return;
                }
                const arithmeticResult = (current == null ? 0 : Number(current))
                    + (executableCmd.action === 'add' ? Number(executableCmd.value) : -Number(executableCmd.value));
                if (!Number.isFinite(arithmeticResult)) {
                    rejectCommand('加减结果超出可计算范围，不能写入无穷大。', 'typeError'); return;
                }
            }
            let result: ReturnType<typeof applyStateCommand>;
            try {
                result = applyStateCommand(
                    charBuffer,
                    envBuffer,
                    socialBuffer,
                    worldBuffer,
                    battleBuffer,
                    storyBuffer,
                    storyPlanBuffer,
                    heroinePlanBuffer,
                    fandomStoryPlanBuffer,
                    fandomHeroinePlanBuffer,
                    sectBuffer,
                    tasksBuffer,
                    agreementsBuffer,
                    executableCmd.key,
                    executableCmd.value,
                    executableCmd.action
                );
            } catch (error) {
                if (!openingValidation || (!(error instanceof TypeError) && !(error instanceof RangeError) && !(error instanceof SyntaxError))) throw error;
                rejectCommand(`命令无法落地，请检查路径、索引及值的结构（${error.message.slice(0, 160)}）。`, 'typeError'); return;
            }
            executedCommands.push(executableCmd);
            touchedRoots.add(normalizedSafeKey.split(/[.\[]/)[1]);
            reportCommandDiagnostic({ command: executableCmd, status: 'accepted' }, commandIndex);
            charBuffer = result.char;
            envBuffer = result.env;
            socialBuffer = result.social;
            worldBuffer = result.world;
            battleBuffer = result.battle;
            sectBuffer = result.sect;

            // 多货币汇率系统：地点变更时触发汇率检查
            if (!openingValidation && !patchPreview && safeCmd.action === 'set' && 是否具体地点变更命令(safeCmd.key)) {
                const 当前节点 = worldBuffer?.地图层级?.find((n: any) => n.名称 === safeCmd.value);
                if (当前节点) {
                    const 运行时配置 = deps.获取运行时配置?.();
                    检查汇率(worldBuffer?.地图层级 || [], 当前节点.ID, envBuffer?.时间 || '', 运行时配置, worldBuffer);
                }
            }
            tasksBuffer = Array.isArray(result.tasks) ? result.tasks : [];
            agreementsBuffer = Array.isArray(result.agreements) ? result.agreements : [];
            storyBuffer = result.story;
            storyPlanBuffer = result.storyPlan;
            heroinePlanBuffer = result.heroinePlan;
            fandomStoryPlanBuffer = result.fandomStoryPlan;
            fandomHeroinePlanBuffer = result.fandomHeroinePlan;
        });

        if (openingValidation) {
            // 仅供预检：通过的命令按正常顺序给后续守卫提供基态，但绝不进入回合后处理或结算。
            return {
                角色: charBuffer, 环境: envBuffer, 社交: socialBuffer, 世界: worldBuffer, 战斗: battleBuffer,
                玩家门派: sectBuffer, 任务列表: tasksBuffer, 约定列表: agreementsBuffer,
                剧情: storyBuffer, 剧情规划: storyPlanBuffer, 女主剧情规划: heroinePlanBuffer,
                同人剧情规划: fandomStoryPlanBuffer, 同人女主剧情规划: fandomHeroinePlanBuffer
            };
        }

        if (editBaseline) {
            const next = { ...editBaseline };
            const applyRoot = <K extends VariableEditRoot>(root: K, candidate: 响应命令处理状态[K],
                normalize?: (value: 响应命令处理状态[K], edited: boolean) => 响应命令处理状态[K]) => {
                if (!touchedRoots.has(root) || 变量值相同(editBaseline[root], candidate)) return;
                next[root] = normalize ? 合并定向规范化变化(editBaseline[root], candidate,
                    normalize(currentState[root], false), normalize(candidate, true)) : candidate;
            };
            applyRoot('角色', charBuffer, (role, edited) => {
                const synced = edited ? 同步金钱命令写入(role, 提取金钱命令字段(executedCommands)) : role;
                const normalized = deps.规范化角色物品容器映射(synced, {
                    ...deps.角色规范化选项, 当前时间: editBaseline.环境
                });
                校准角色数值范围(normalized);
                return normalized;
            });
            applyRoot('环境', envBuffer, deps.规范化环境信息);
            applyRoot('社交', socialBuffer, list => deps.规范化社交列表(list, { 合并同名: false }));
            applyRoot('世界', worldBuffer, deps.规范化世界状态);
            applyRoot('战斗', battleBuffer, deps.规范化战斗状态);
            applyRoot('玩家门派', sectBuffer, deps.规范化门派状态);
            applyRoot('任务列表', tasksBuffer);
            applyRoot('约定列表', agreementsBuffer);
            return next;
        }

        if (reviewPreview) {
            const pureEquipmentRoot = (root: string) => {
                const commands = executedCommands.filter(command => normalizeStateCommandKey(command.key).startsWith(`gameState.${root}`));
                return commands.length > 0 && commands.every(command => isApprovedEquipmentReviewCommand(command, equipmentReviewMoves));
            };
            // 只执行候选命令及必要的目标域规范化。不得进入下方回合事实补全、结算和推进链路。
            if (touchedRoots.has('角色') && pureEquipmentRoot('角色')) {
                // 已验证的引用归位不运行自动穿戴/物品去重，保留旧档资产与特殊字段。
                for (const move of equipmentReviewMoves.filter(item => item.root === '角色.装备')) {
                    charBuffer.物品列表 = charBuffer.物品列表.map((item: any) => (move.itemId ? item.ID === move.itemId || item.id === move.itemId : item.名称 === move.reference) && item.当前装备部位
                        ? { ...item, 当前装备部位: move.target } : item);
                }
            } else if (touchedRoots.has('角色')) {
                charBuffer = 同步金钱命令写入(charBuffer, 提取金钱命令字段(executedCommands));
                // 时间纠错不能让角色规范化按新时刻触发BUFF到期或恢复结算。
                charBuffer = deps.规范化角色物品容器映射(charBuffer, { 当前时间: baseState?.环境 || currentState.环境, ...deps.角色规范化选项 });
                校准角色数值范围(charBuffer);
            }
            if (touchedRoots.has('社交') && !pureEquipmentRoot('社交')) {
                socialBuffer = deps.规范化社交列表(socialBuffer, { 合并同名: false });
                const retained = 合并保留既有NPC列表(socialBeforeCommands, socialBuffer, charBuffer?.姓名);
                socialBuffer = deps.规范化社交列表(retained.列表, { 合并同名: false });
            }
            if (touchedRoots.has('环境')) envBuffer = deps.规范化环境信息(envBuffer);
            if (touchedRoots.has('世界')) worldBuffer = deps.规范化世界状态(worldBuffer);
            if (touchedRoots.has('战斗')) battleBuffer = deps.规范化战斗状态(battleBuffer);
            if (touchedRoots.has('玩家门派')) sectBuffer = deps.规范化门派状态(sectBuffer);
            const playerKey = normalizeNpcNameKey(charBuffer?.姓名);
            if (touchedRoots.has('社交')) socialBuffer = socialBuffer.filter(npc => !playerKey || normalizeNpcNameKey(npc?.姓名) !== playerKey);
            const reviewedState = { ...currentState, ...baseState, 角色: charBuffer, 环境: envBuffer, 社交: socialBuffer, 世界: worldBuffer, 战斗: battleBuffer,
                玩家门派: sectBuffer, 任务列表: tasksBuffer, 约定列表: agreementsBuffer, 剧情: storyBuffer, 剧情规划: storyPlanBuffer,
                女主剧情规划: heroinePlanBuffer, 同人剧情规划: fandomStoryPlanBuffer, 同人女主剧情规划: fandomHeroinePlanBuffer };
            if (reviewApply && options?.applyState !== false) {
                if (touchedRoots.has('角色')) deps.设置角色?.(reviewedState.角色);
                if (touchedRoots.has('环境')) deps.设置环境?.(reviewedState.环境);
                if (touchedRoots.has('社交')) deps.设置社交?.(reviewedState.社交);
                if (touchedRoots.has('世界')) deps.设置世界?.(reviewedState.世界);
                if (touchedRoots.has('战斗')) deps.设置战斗?.(reviewedState.战斗);
                if (touchedRoots.has('玩家门派')) deps.设置玩家门派?.(reviewedState.玩家门派);
                if (touchedRoots.has('任务列表')) deps.设置任务列表?.(reviewedState.任务列表);
                if (touchedRoots.has('约定列表')) deps.设置约定列表?.(reviewedState.约定列表);
            }
            return reviewedState;
        }

        // 金钱命令写穿透：AI 本回合写过的金钱字段为权威，同步三层/旧别名/baseAmount，
        // 防止随后的金钱归一化用陈旧三层字段把刚写入的别名值反向吞掉
        // （面板读三层字段、提示词却让 AI 写 金元宝/银子/铜钱 别名，见变量提示词 13 条）
        const 金钱命令字段 = 提取金钱命令字段(response?.tavern_commands);
        if (金钱命令字段.size > 0) {
            charBuffer = 同步金钱命令写入(charBuffer, 金钱命令字段);
        }

        envBuffer = deps.规范化环境信息(envBuffer);
        socialBuffer = deps.规范化社交列表(socialBuffer, { 合并同名: false });
        // NPC性转检测与档案重建：对比命令前后社交列表中的性别变化
        const 旧社交性别映射 = new Map<string, string>();
        socialBeforeCommands.forEach((npc: any) => {
            const name = typeof npc?.姓名 === 'string' ? npc.姓名 : '';
            const gender = typeof npc?.性别 === 'string' ? npc.性别 : '';
            if (name && gender) 旧社交性别映射.set(name, gender);
        });
        socialBuffer = socialBuffer.map((npc: any) => {
            const name = typeof npc?.姓名 === 'string' ? npc.姓名 : '';
            const newGender = typeof npc?.性别 === 'string' ? npc.性别 : '';
            if (name && newGender && 旧社交性别映射.has(name)) {
                const oldGender = 旧社交性别映射.get(name);
                if (明确性别集合.has(oldGender) && 明确性别集合.has(newGender) && oldGender !== newGender) {
                    处理性转档案重建(npc, oldGender, newGender);
                }
            }
            return npc;
        });
        worldBuffer = deps.规范化世界状态(worldBuffer);
        // 势力名称保留：当 AI 命令部分更新势力导致名称丢失时，恢复旧的真实名称
        worldBuffer.势力列表 = 合并保留势力列表名称(worldFactionsBeforeCommands, worldBuffer?.势力列表 || []);
        sectBuffer = deps.规范化门派状态(sectBuffer);
        storyPlanBuffer = deps.规范化剧情规划状态(storyPlanBuffer);
        heroinePlanBuffer = deps.规范化女主剧情规划状态(heroinePlanBuffer);
        fandomStoryPlanBuffer = deps.规范化同人剧情规划状态(fandomStoryPlanBuffer);
        fandomHeroinePlanBuffer = deps.规范化同人女主剧情规划状态(fandomHeroinePlanBuffer);

        battleBuffer = deps.战斗结束自动清空(battleBuffer, storyBuffer);
        charBuffer = deps.规范化角色物品容器映射(charBuffer, {
            当前时间: envBuffer,
            事件文本: responseFactText,
            ...deps.角色规范化选项
        });
        // 功法名称保留：当 AI 命令部分更新功法导致名称丢失时，恢复旧的真实名称
        if (Array.isArray(charBuffer?.功法列表) && charKungfuBeforeCommands.length > 0) {
            charBuffer.功法列表 = 合并保留功法列表名称(charKungfuBeforeCommands, charBuffer.功法列表);
        }
        // 主角性转检测与档案重建：检查是否有 set 角色.性别 = * 命令
        const 主角性别命令 = response?.tavern_commands?.find((cmd: any) => {
            const key = typeof cmd?.key === 'string' ? cmd.key : '';
            return /^角色\.性别$/.test(key) && cmd?.action === 'set';
        });
        if (主角性别命令 && typeof 主角性别命令.value === 'string') {
            处理性转档案重建(charBuffer, charGenderBeforeCommands, 主角性别命令.value);
        }
        socialBuffer = deps.规范化社交列表(
            补入对白发送者到社交(response, socialBuffer, charBuffer?.姓名),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            应用生理事实到女性NPC(response, socialBuffer, envBuffer, charBuffer?.姓名),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            应用首次亲密事实到NPC(response, socialBuffer, envBuffer, charBuffer?.姓名),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            应用女性关系目标主要角色兜底(response, socialBuffer, { heroinePlanEnabled }),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            清理无依据死亡状态(socialBuffer),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            同步当前视角在场状态(response, socialBuffer, charBuffer?.姓名, envBuffer?.具体地点),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            应用同行事实到队伍(response, socialBuffer, charBuffer?.姓名),
            { 合并同名: false }
        );
        socialBuffer = deps.规范化社交列表(
            同步在场NPC当前位置(socialBuffer, envBuffer),
            { 合并同名: false }
        );
        const retention = 合并保留既有NPC列表(socialBeforeCommands, socialBuffer, charBuffer?.姓名);
        if (retention.是否变更) {
            socialBuffer = deps.规范化社交列表(retention.列表, { 合并同名: false });
        }
        socialBuffer = deps.规范化社交列表(
            推进社交孕产状态(socialBuffer, {
                当前时间: envBuffer,
                事件文本: responseFactText,
                父亲姓名: charBuffer?.姓名
            }),
            { 合并同名: false }
        );
        storyBuffer = deps.规范化剧情状态(storyBuffer);

        // 过滤与主角同名的NPC条目，防止主角被NPC化（tavern_commands分支也需要此防护）
        const playerNormKeyTavern = normalizeNpcNameKey(charBuffer?.姓名);
        if (playerNormKeyTavern) {
            socialBuffer = socialBuffer.filter((npc: any) => {
                const npcName = normalizeNpcNameKey(npc?.姓名);
                return !npcName || npcName !== playerNormKeyTavern;
            });
        }

        // 地点级性别比例恢复回合递减
        if (Array.isArray(worldBuffer?.地图层级)) {
            worldBuffer.地图层级 = worldBuffer.地图层级.map((layer: any) => {
                if (!layer || typeof layer !== 'object') {
                    return layer;
                }
                if (layer.性别比例恢复回合 === -1) {
                    return layer;
                }
                if (layer.性别比例恢复回合 === 0) {
                    const { 性别比例, 性别比例恢复回合, 性别比例变更原因, ...rest } = layer;
                    return rest;
                }
                if (layer.性别比例恢复回合 != null && layer.性别比例恢复回合 > 0) {
                    const 新剩余 = layer.性别比例恢复回合 - 1;
                    if (新剩余 <= 0) {
                        const { 性别比例, 性别比例恢复回合, 性别比例变更原因, ...rest } = layer;
                        return rest;
                    }
                    return { ...layer, 性别比例恢复回合: 新剩余 };
                }
                return layer;
            });
        }

        // 规划 ↔ 社交 一致性校准：命令写规划时可能把已退场/从未入档的角色
        // 带回关联人物，对照本回合最终社交名单打【人物核对】标记（只标记不剔除）。
        socialBuffer = 补齐本回合公开人物(socialBuffer);
        const 命令后在档人物名单 = 收集在档人物名集合(socialBuffer, charBuffer?.姓名);
        校准规划关联人物一致性(storyPlanBuffer, 命令后在档人物名单);
        校准规划关联人物一致性(fandomStoryPlanBuffer, 命令后在档人物名单);

        let finalState: 响应命令处理状态 = {
            角色: charBuffer,
            环境: deps.规范化环境信息(envBuffer),
            社交: socialBuffer,
            世界: worldBuffer,
            战斗: battleBuffer,
            玩家门派: deps.规范化门派状态(过滤玩家本人门派成员(sectBuffer, charBuffer?.姓名)),
            任务列表: 规范化任务列表自动结算(Array.isArray(tasksBuffer) ? tasksBuffer : []),
            约定列表: Array.isArray(agreementsBuffer) ? agreementsBuffer : [],
            剧情: storyBuffer,
            剧情规划: deps.规范化剧情规划状态(storyPlanBuffer),
            女主剧情规划: deps.规范化女主剧情规划状态(heroinePlanBuffer),
            同人剧情规划: deps.规范化同人剧情规划状态(fandomStoryPlanBuffer),
            同人女主剧情规划: deps.规范化同人女主剧情规划状态(fandomHeroinePlanBuffer)
        };
        const rewardSettlement = 结算已完成任务奖励({
            response,
            state: finalState,
            normalizeRole: deps.规范化角色物品容器映射,
            roleNormalizeOptions: deps.角色规范化选项
        });
        if (rewardSettlement.changed) {
            finalState = {
                ...finalState,
                角色: rewardSettlement.state.角色,
                玩家门派: deps.规范化门派状态(rewardSettlement.state.玩家门派),
                任务列表: 规范化任务列表自动结算(rewardSettlement.state.任务列表)
            };
        }
        const calibrated = deps.命令后校准?.(finalState);
        if (calibrated) {
            finalState = 'state' in calibrated ? calibrated.state : calibrated;
        }

        // 脚本化金钱增量对账：在 `设置角色` 落地前叠加，避免被 AI 绝对 set 覆盖
        // 模拟/预览(shouldApplyState=false)只预览不消费，仅真实落地时消费增量（修复 CodeRabbit High 风险）
        finalState = { ...finalState, 角色: 应用脚本化金钱对账(finalState.角色, shouldApplyState) };

        if (shouldApplyState) {
            deps.设置角色?.(finalState.角色);
            deps.设置环境?.(finalState.环境);
            deps.设置社交?.(finalState.社交);
            deps.设置世界?.(finalState.世界);
            deps.设置战斗?.(finalState.战斗);
            deps.设置玩家门派?.(finalState.玩家门派);
            deps.设置任务列表?.(finalState.任务列表);
            deps.设置约定列表?.(finalState.约定列表);
            deps.设置剧情?.(finalState.剧情);
            deps.设置剧情规划?.(finalState.剧情规划);
            deps.设置女主剧情规划?.(finalState.女主剧情规划);
            deps.设置同人剧情规划?.(finalState.同人剧情规划);
            deps.设置同人女主剧情规划?.(finalState.同人女主剧情规划);
        }

        return finalState;
    }

    const normalizedEnv = deps.规范化环境信息(envBuffer);
    const normalizedSocialBase = deps.规范化社交列表(
        同步在场NPC当前位置(
            应用同行事实到队伍(
                response,
                同步当前视角在场状态(
                    response,
                    清理无依据死亡状态(
                        应用女性关系目标主要角色兜底(
                            response,
                            应用首次亲密事实到NPC(
                                response,
                                应用生理事实到女性NPC(
                                    response,
                                    补入对白发送者到社交(response, socialBuffer, charBuffer?.姓名),
                                    envBuffer,
                                    charBuffer?.姓名
                                ),
                                envBuffer,
                                charBuffer?.姓名
                            ),
                            { heroinePlanEnabled }
                        )
                    ),
                    charBuffer?.姓名,
                    envBuffer?.具体地点
                ),
                charBuffer?.姓名
            ),
            normalizedEnv
        ),
        { 合并同名: false }
    );
    const socialRetention = 合并保留既有NPC列表(socialBeforeCommands, normalizedSocialBase, charBuffer?.姓名);
    let normalizedSocial = socialRetention.是否变更
        ? deps.规范化社交列表(socialRetention.列表, { 合并同名: false })
        : normalizedSocialBase;
    normalizedSocial = deps.规范化社交列表(
        推进社交孕产状态(normalizedSocial, {
            当前时间: normalizedEnv,
            事件文本: responseFactText,
            父亲姓名: charBuffer?.姓名
        }),
        { 合并同名: false }
    );

    // 过滤与主角同名的NPC条目，防止主角被NPC化
    const playerNormKey = normalizeNpcNameKey(charBuffer?.姓名);
    if (playerNormKey) {
        normalizedSocial = normalizedSocial.filter((npc: any) => {
            const npcName = normalizeNpcNameKey(npc?.姓名);
            return !npcName || npcName !== playerNormKey;
        });
    }

    // 规划 ↔ 社交 一致性校准（同上）：对照本回合最终社交名单打【人物核对】标记。
    normalizedSocial = 补齐本回合公开人物(normalizedSocial);
    const 预览在档人物名单 = 收集在档人物名集合(normalizedSocial, charBuffer?.姓名);
    校准规划关联人物一致性(storyPlanBuffer, 预览在档人物名单);
    校准规划关联人物一致性(fandomStoryPlanBuffer, 预览在档人物名单);

    let finalState: 响应命令处理状态 = {
        角色: charBuffer,
        环境: normalizedEnv,
        社交: normalizedSocial,
        世界: (() => {
            const normalized = deps.规范化世界状态(worldBuffer);
            normalized.势力列表 = 合并保留势力列表名称(worldFactionsBeforeCommands, normalized?.势力列表 || []);
            return normalized;
        })(),
        战斗: battleBuffer,
        玩家门派: deps.规范化门派状态(sectBuffer),
        任务列表: 规范化任务列表自动结算(Array.isArray(tasksBuffer) ? tasksBuffer : []),
        约定列表: Array.isArray(agreementsBuffer) ? agreementsBuffer : [],
        剧情: deps.规范化剧情状态(storyBuffer),
        剧情规划: deps.规范化剧情规划状态(storyPlanBuffer),
        女主剧情规划: deps.规范化女主剧情规划状态(heroinePlanBuffer),
        同人剧情规划: deps.规范化同人剧情规划状态(fandomStoryPlanBuffer),
        同人女主剧情规划: deps.规范化同人女主剧情规划状态(fandomHeroinePlanBuffer)
    };
    const rewardSettlement = 结算已完成任务奖励({
        response,
        state: finalState,
        normalizeRole: deps.规范化角色物品容器映射,
        roleNormalizeOptions: deps.角色规范化选项
    });
    if (rewardSettlement.changed) {
        finalState = {
            ...finalState,
            角色: rewardSettlement.state.角色,
            玩家门派: deps.规范化门派状态(rewardSettlement.state.玩家门派),
            任务列表: 规范化任务列表自动结算(rewardSettlement.state.任务列表)
        };
    }
    const calibrated = deps.命令后校准?.(finalState);
    if (calibrated) {
        finalState = 'state' in calibrated ? calibrated.state : calibrated;
    };
    // 脚本化金钱增量对账：在 `设置角色` 落地前叠加，避免被 AI 绝对 set 覆盖
    // 模拟/预览(shouldApplyState=false)只预览不消费，仅真实落地时消费增量（修复 CodeRabbit High 风险）
    finalState = { ...finalState, 角色: 应用脚本化金钱对账(finalState.角色, shouldApplyState) };

    if (shouldApplyState) {
        deps.设置角色?.(finalState.角色);
        deps.设置环境?.(finalState.环境);
        deps.设置社交?.(finalState.社交);
        deps.设置世界?.(finalState.世界);
        deps.设置战斗?.(finalState.战斗);
        deps.设置玩家门派?.(finalState.玩家门派);
        deps.设置任务列表?.(finalState.任务列表);
        deps.设置约定列表?.(finalState.约定列表);
        deps.设置剧情?.(finalState.剧情);
        deps.设置剧情规划?.(finalState.剧情规划);
        deps.设置女主剧情规划?.(finalState.女主剧情规划);
        deps.设置同人剧情规划?.(finalState.同人剧情规划);
        deps.设置同人女主剧情规划?.(finalState.同人女主剧情规划);
    }
    return finalState;
};
