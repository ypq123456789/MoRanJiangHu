import { normalizeNpcNameKey } from '../../utils/npcName';
import type {
    WorldGenConfig,
    世界数据结构,
    战斗状态结构,
    详细门派结构,
    剧情系统结构,
    剧情规划结构,
    女主剧情规划结构,
    同人剧情规划结构,
    同人女主剧情规划结构,
    环境信息结构,
    聊天记录结构,
    角色数据结构,
    记忆系统结构,
    OpeningConfig
} from '../../types';
import { 补齐世界地图空间字段 } from '../../utils/mapSpatial';
import { 清洗身份混合分隔 } from '../../utils/identityText';
import { 是否无门派标识, 职位等级排序 } from '../../models/sect';
import { 生成开局门派名称, 是合法组织专名, 派生合法组织专名 } from '../../utils/openingSectName';
export { 是否无门派标识 } from '../../models/sect';
import { 读取主角声望 } from '../../models/world';
import type { 任务结构, 任务状态 } from '../../models/task';
import { 归一化六维到境界预算 } from '../../utils/attributeBudget';
import { 修复开局伙伴社交列表 } from '../../utils/openingCompanion';
import { 规范化任务列表自动结算 } from '../../utils/taskCompat';
import { buildWorldMapLayersFromDraft } from '../../utils/newGameDiy';
import { 构建默认技艺 } from '../../utils/skillDefaults';
import { 获取题材模式配置 } from '../../utils/topicModeProfiles';
import { 获取境界层级, 获取境界名称列表, 获取境界配置 } from '../../utils/realmConfig';
import { 纠正功法标准类型, 规范化功法传承来源, 规范化功法境界要求 } from '../../utils/cultivationSystem';
import { 候选名命中模板黑名单 } from '../../utils/templateNameBlacklist';
import { 获取当前境界配置 } from './stateTransforms';
import { normalizeCanonicalGameTime, 环境时间转标准串 } from './timeUtils';
import { 确保角色金钱BaseAmount } from '../../utils/currencyDisplay';
import { 构建地点树, 提取世界基底初始落点, 细化环境所在房间 } from '../../utils/locationTree';
import { 应用世界纪年到开局时间 } from '../../utils/worldEra';
import type { WorldFoundationResult } from '../../services/ai/storyTasks';

export type 开场命令基态 = {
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

const 取文本 = (value: any, fallback = ''): string => (
    typeof value === 'string' ? value.trim() : fallback
);

const 取首个已定义值 = (source: any, keys: string[]): any => {
    if (!source || typeof source !== 'object') return undefined;
    for (const key of keys) {
        if (source[key] !== undefined) return source[key];
    }
    return undefined;
};

const 取数字 = (value: any, fallback = 0): number => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
};

const 规范化性别比例 = (value: any) => {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed || undefined;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const keys = ['男', '女', '男娘', '扶她'] as const;
    const normalized: Record<string, number> = {};
    let hasValue = false;
    keys.forEach((key) => {
        const raw = Number(value[key]);
        const safeValue = Number.isFinite(raw) && raw >= 0 ? raw : 0;
        normalized[key] = safeValue;
        if (safeValue > 0) hasValue = true;
    });
    return hasValue ? normalized : undefined;
};

const 规范化主角参与度 = (value: any): number => {
    const next = Number(value);
    if (Number.isFinite(next)) {
        if (next < 0) return 0;
        if (next > 1) return 1;
        return next;
    }
    return 0;
};

const 推导触发距离 = (参与度: number): '远处' | '附近' | '当场' => {
    if (参与度 <= 0.2) return '远处';
    if (参与度 <= 0.5) return '附近';
    return '当场';
};

const 规范化触发距离 = (value: any, 参与度: number): '远处' | '附近' | '当场' | undefined => {
    if (value === '远处' || value === '附近' || value === '当场') return value;
    return 推导触发距离(参与度);
};

const 生成稳定哈希 = (text: string): number => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

const 按种子取项 = <T,>(items: T[], seed: number, offset = 0): T => (
    items[Math.abs(seed + offset) % items.length]
);

const 含幕后生成占位文本 = (value: any): boolean => (
    typeof value === 'string' && /待\s*AI|AI\s*生成|请由AI|开局模板|不得沿用固定|不再沿用固定青云模板|按品质保持一致|后续由变量生成继续补档|待AI生成|待AI评定|待AI评估/u.test(value)
);

const 门派职位贡献门槛: Record<string, number> = {
    杂役弟子: 0,
    外门弟子: 100,
    内门弟子: 350,
    真传弟子: 900,
    执事: 1600,
    长老: 3200,
    副掌门: 6500,
    掌门: 12000,
};

const 标准门派职位列表 = ['杂役弟子', '外门弟子', '内门弟子', '真传弟子', '执事', '长老', '副掌门', '掌门'];

const 地图层级顺序 = ['寰宇', '大地点', '中地点', '小地点', '区地点', '子地点'] as const;
const 地图层级集合 = new Set<string>(地图层级顺序);

const 规范化地图层级名称 = (value: any): any => {
    const text = 取文本(value);
    if (text === '具体地点') return '区地点';
    if (text === '室内' || text === '房间') return '子地点';
    return 地图层级集合.has(text) ? text : '区地点';
};

/** 模型常把连接词写进地名（「中州大地的」「青云山脉的区域」），这里去掉尾部的冗余连接词。 */
const 清洗地图地点名称 = (value: any): string => {
    const text = 取文本(value).replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const cleaned = text.replace(/(?:的|之|位于|地处)$/u, '').trim();
    return cleaned || text;
};

const 规范化世界基底地图层级 = (rawLayers: any[]): any[] => {
    const normalized = (Array.isArray(rawLayers) ? rawLayers : [])
        .map((layer) => ({
            原始ID: 取文本(layer?.ID || layer?.id),
            连通房间: 取字符串数组(layer?.连通房间),
            名称: 清洗地图地点名称(layer?.名称 || layer?.name),
            层级: 规范化地图层级名称(layer?.层级 || layer?.level),
            父级ID: 取文本(layer?.父级ID || layer?.parentId || layer?.parent || layer?.上级地点),
            清洗父级名称: 清洗地图地点名称(layer?.父级ID || layer?.parentId || layer?.parent || layer?.上级地点),
            描述: 取文本(layer?.描述 || layer?.description),
            控制势力: 取文本(layer?.控制势力 || layer?.主导势力 || layer?.所属势力 || layer?.controllingFaction),
            势力影响: 取文本(layer?.势力影响 || layer?.势力分布 || layer?.factionInfluence),
            势力标签: 取字符串数组(layer?.势力标签 || layer?.factionTags)
        }))
        .filter((layer) => layer.名称);
    if (!normalized.some((layer) => layer.层级 === '寰宇')) {
        normalized.unshift({
            原始ID: '',
            连通房间: [],
            名称: '诸天万界',
            层级: '寰宇',
            父级ID: '',
            清洗父级名称: '',
            描述: '诸天万界交汇之地',
            控制势力: '',
            势力影响: '',
            势力标签: []
        });
    }

    let seq = 0;
    const nextId = () => {
        seq += 1;
        return `DT-${String(seq).padStart(3, '0')}`;
    };
    const nameToId = new Map<string, string>();
    const rawIdToNewId = new Map<string, string>();
    const assignedIds = normalized.map((layer) => {
        const assignedId = nextId();
        if (!nameToId.has(layer.名称)) nameToId.set(layer.名称, assignedId);
        if (layer.原始ID && !rawIdToNewId.has(layer.原始ID)) rawIdToNewId.set(layer.原始ID, assignedId);
        return assignedId;
    });

    return normalized.map((layer, index) => ({
        ID: assignedIds[index],
        名称: layer.名称,
        层级: layer.层级,
        父级ID: layer.父级ID
            ? (rawIdToNewId.get(layer.父级ID) || nameToId.get(layer.清洗父级名称) || nameToId.get(layer.父级ID) || layer.父级ID)
            : '',
        描述: layer.描述,
        控制势力: layer.控制势力,
        势力影响: layer.势力影响,
        势力标签: layer.势力标签,
        ...(layer.层级 === '子地点' && layer.连通房间.length
            ? { 连通房间: layer.连通房间.map(ref => rawIdToNewId.get(ref) || ref) } : {}),
        归属: { 大地点: '', 中地点: '', 小地点: '' }
    }));
};

const 势力类型集合 = new Set(['门派', '家族', '商会', '镖局', '官府', '帮派', '散修联盟', '其他']);
const 势力关系集合 = new Set(['友好', '中立', '敌对', '从属', '联盟']);

const 规范化世界基底势力列表 = (rawFactions: any[]): any[] => {
    const source = Array.isArray(rawFactions) ? rawFactions : [];
    const ids = new Set<string>();
    const fallbackId = (index: number) => `FCT-${String(index + 1).padStart(3, '0')}`;
    return source
        .map((faction, index) => {
            const idRaw = 取文本(faction?.ID || faction?.id) || fallbackId(index);
            let id = idRaw;
            if (ids.has(id)) id = fallbackId(index);
            ids.add(id);
            const type = 取文本(faction?.类型 || faction?.type);
            const relationSource = faction?.关系网 && typeof faction.关系网 === 'object' && !Array.isArray(faction.关系网)
                ? faction.关系网
                : {};
            const relationEntries = Object.entries(relationSource)
                .map(([key, value]) => [取文本(key), 势力关系集合.has(取文本(value)) ? 取文本(value) : '中立'])
                .filter(([key]) => key);
            return {
                ID: id,
                名称: 取文本(faction?.名称 || faction?.name),
                主角声望: 读取主角声望(faction?.主角声望),
                类型: 势力类型集合.has(type) ? type : '其他',
                实力等级: Math.max(1, Math.min(10, 取数字(faction?.实力等级 || faction?.power || faction?.level, 5))),
                地盘归属: 取文本(faction?.地盘归属 || faction?.territory || faction?.所在地),
                描述: 取文本(faction?.描述 || faction?.description),
                代表性物品风格: 取文本(faction?.代表性物品风格 || faction?.itemStyle),
                关系网: Object.fromEntries(relationEntries),
                库藏物品池: Array.isArray(faction?.库藏物品池 || faction?.items)
                    ? (faction?.库藏物品池 || faction?.items).map((item: any) => ({
                        名称: 取文本(item?.名称 || item?.name),
                        类型: 取文本(item?.类型 || item?.type),
                        品质: 取文本(item?.品质 || item?.quality, '普通'),
                        描述: 取文本(item?.描述 || item?.description),
                        预置图片URL: 取文本(item?.预置图片URL)
                    })).filter((item: any) => item.名称)
                    : [],
                当前状态: 取文本(faction?.当前状态 || faction?.status)
            };
        })
        .filter((faction) => faction.名称);
};

/**
 * 标准化势力列表（运行时版本）：
 * 对齐 规范化世界基底势力列表 的结构，但不过滤掉缺名称的条目。
 * 当 AI 的部分更新命令导致某个势力条目缺失名称字段时，
 * 填充占位名 "势力 N" 而非直接透传空名称。
 */
const 标准化势力列表 = (rawFactions: any[]): any[] => {
    const source = Array.isArray(rawFactions) ? rawFactions : [];
    const ids = new Set<string>();
    const fallbackId = (index: number) => `FCT-${String(index + 1).padStart(3, '0')}`;
    const normalized = source
        .map((faction, index) => {
            const idRaw = 取文本(faction?.ID || faction?.id) || fallbackId(index);
            let id = idRaw;
            if (ids.has(id)) id = fallbackId(index);
            ids.add(id);
            const name = 取文本(faction?.名称 || faction?.name);
            const type = 取文本(faction?.类型 || faction?.type);
            const relationSource = faction?.关系网 && typeof faction.关系网 === 'object' && !Array.isArray(faction.关系网)
                ? faction.关系网
                : {};
            const relationEntries = Object.entries(relationSource)
                .map(([key, value]) => [取文本(key), 势力关系集合.has(取文本(value)) ? 取文本(value) : '中立'])
                .filter(([key]) => key);
            return {
                ID: id,
                名称: name || `势力 ${index + 1}`,
                主角声望: 读取主角声望(faction?.主角声望),
                类型: 势力类型集合.has(type) ? type : '其他',
                实力等级: Math.max(1, Math.min(10, 取数字(faction?.实力等级 || faction?.power || faction?.level, 5))),
                地盘归属: 取文本(faction?.地盘归属 || faction?.territory || faction?.所在地),
                描述: 取文本(faction?.描述 || faction?.description),
                代表性物品风格: 取文本(faction?.代表性物品风格 || faction?.itemStyle),
                关系网: Object.fromEntries(relationEntries),
                库藏物品池: Array.isArray(faction?.库藏物品池 || faction?.items)
                    ? (faction?.库藏物品池 || faction?.items).map((item: any) => ({
                        名称: 取文本(item?.名称 || item?.name),
                        类型: 取文本(item?.类型 || item?.type),
                        品质: 取文本(item?.品质 || item?.quality, '普通'),
                        描述: 取文本(item?.描述 || item?.description),
                        预置图片URL: 取文本(item?.预置图片URL)
                    })).filter((item: any) => item.名称)
                    : [],
                当前状态: 取文本(faction?.当前状态 || faction?.status)
            };
        });
    if (normalized.length <= 1) return normalized;

    // 双向对齐与冲突仲裁：确保任意两方 (i < j) 的关系唯一一致且不缺漏（缺失自动补为「中立」）
    const keyToId = new Map<string, string>();
    normalized.forEach((f) => {
        keyToId.set(f.ID, f.ID);
        if (f.名称 && !keyToId.has(f.名称)) keyToId.set(f.名称, f.ID);
    });
    const relStrength = (rel: string) => (/敌|仇|战|冲突/.test(rel) ? 3 : /友|盟/.test(rel) ? 2 : 1);
    const pairRel = new Map<string, string>();
    normalized.forEach((f) => {
        Object.entries(f.关系网 || {}).forEach(([rawTarget, rel]) => {
            const targetId = keyToId.get(取文本(rawTarget));
            if (!targetId || targetId === f.ID) return;
            const relText = 取文本(rel) || '中立';
            const pairKey = [f.ID, targetId].sort().join('||');
            const prev = pairRel.get(pairKey);
            if (!prev || relStrength(relText) > relStrength(prev)) {
                pairRel.set(pairKey, relText);
            }
        });
    });
    return normalized.map((f) => {
        const nextNet: Record<string, string> = {};
        normalized.forEach((other) => {
            if (other.ID === f.ID) return;
            const pairKey = [f.ID, other.ID].sort().join('||');
            nextNet[other.ID] = pairRel.get(pairKey) || '中立';
        });
        return { ...f, 关系网: nextNet };
    });
};

/**
 * 把势力的「地盘归属」对齐到地图上真实存在的节点。
 * 模型经常会写地图里没有的地名（例如「乱石岗」「各郡县」），
 * 结果势力在地图上找不到落点，面板看起来就是"地图空、势力飘着"。
 */
const 对齐势力地盘到地图节点 = (factions: any[], layers: any[]): any[] => {
    if (!factions.length) return factions;
    const names = layers.map((layer) => 取文本(layer?.名称)).filter(Boolean);
    const nameSet = new Set(names);
    const worldName = 取文本(layers.find((layer) => layer?.层级 === '寰宇')?.名称) || names[0] || '';
    return factions.map((faction) => {
        const territory = 取文本(faction?.地盘归属);
        if (territory && nameSet.has(territory)) return faction;
        // 模糊匹配：地名互相包含（「青石镇东市」↔「青石镇」）也算命中。
        const hit = territory
            ? names.find((name) => name && (territory.includes(name) || name.includes(territory)))
            : '';
        return { ...faction, 地盘归属: hit || worldName };
    });
};

export const 合并世界基底到开场状态 = <T extends { 世界?: 世界数据结构; 环境?: 环境信息结构; 游戏初始时间?: string }>(
    openingBase: T,
    foundation?: Pick<WorldFoundationResult, 'mapLayers' | 'factions' | '世界纪年'> | null
): T => {
    if (!foundation) return openingBase;
    const mapLayers = 规范化世界基底地图层级(foundation.mapLayers || []);
    const factions = 对齐势力地盘到地图节点(
        规范化世界基底势力列表(foundation.factions || []),
        mapLayers
    );
    // 开局纪年：玩家没有自定义开局时间（仍是 1:01:01:00:00 占位）时，用世界基底生成的纪年年份替换，
    // 否则“依据历史沿革确立真实纪年”永远落不了地——环境.时间 会一直是 1 年。
    const eraAppliedTime = mapLayers.length > 0 || factions.length > 0
        ? 应用世界纪年到开局时间(
            (typeof openingBase.游戏初始时间 === 'string' && openingBase.游戏初始时间)
                || 环境时间转标准串(openingBase.环境)
                || undefined,
            foundation.世界纪年
        )
        : undefined;
    if (mapLayers.length <= 0 && factions.length <= 0) {
        return eraAppliedTime
            ? {
                ...openingBase,
                ...(openingBase.环境 ? { 环境: { ...openingBase.环境, 时间: eraAppliedTime, 天气: { ...(openingBase.环境.天气 || { 天气: '', 结束日期: '' }), 结束日期: eraAppliedTime } } } : {}),
                游戏初始时间: eraAppliedTime
            }
            : openingBase;
    }
    const currentWorld = openingBase.世界 || 创建开场空白世界();
    const currentEnv = openingBase.环境;
    const 当前具体地点 = 取文本(currentEnv?.具体地点);
    const initialLoc = mapLayers.length > 0 ? 提取世界基底初始落点(mapLayers, currentEnv) : null;
    // 玩家反馈：主角又出生在城镇层而不是房间层。
    // 旧版只在「具体地点为空」时才用最深层落点——AI 一旦写了城镇名就不再下沉。
    // 现在只要最深层落点包含当前地点（说明当前只是上层节点），就继续下沉到地图树最底的房间；
    // 若 AI 写的是一个不在最深路径上的特殊地点，则保留它，避免剧情语义冲突。
    const 可下沉 = Boolean(initialLoc && (!当前具体地点 || initialLoc.具体地点.includes(当前具体地点)));
    let nextEnv = initialLoc && currentEnv && 可下沉
        ? {
            ...currentEnv,
            大地点: initialLoc.大地点 || 取文本(currentEnv.大地点),
            中地点: initialLoc.中地点 || 取文本(currentEnv.中地点),
            小地点: initialLoc.小地点 || 取文本(currentEnv.小地点),
            具体地点: initialLoc.具体地点
        }
        : currentEnv && 细化环境所在房间({ ...currentWorld, 地图层级: mapLayers as any }, currentEnv);
    if (eraAppliedTime && nextEnv) {
        nextEnv = {
            ...nextEnv,
            时间: eraAppliedTime,
            天气: { ...(nextEnv.天气 || { 天气: '', 结束日期: '' }), 结束日期: eraAppliedTime }
        };
    }
    const layersWithOpeningExit = ensureOpeningRoomExit(mapLayers as any[], nextEnv);
    return {
        ...openingBase,
        ...(nextEnv ? { 环境: nextEnv } : {}),
        ...(eraAppliedTime ? { 游戏初始时间: eraAppliedTime } : {}),
        世界: {
            ...currentWorld,
            地图层级: layersWithOpeningExit.length > 0 ? layersWithOpeningExit : currentWorld.地图层级,
            势力列表: factions.length > 0 ? factions as any : currentWorld.势力列表
        }
    };
};

/**
 * 只给「开局落点房间」补一条通往同场所相邻房间的通路，避免主角开局被困在没有出口的孤岛。
 * 生成侧不再对任意房间组凭空编通路：模型没写的门 / 走廊不能被当成事实画进地图、进入后续回合的地图提示词。
 */
const ensureOpeningRoomExit = (layers: any[], env: any): any[] => {
    if (!Array.isArray(layers) || layers.length === 0 || !env) return layers;
    const tree = 构建地点树({ 地图层级: layers } as any, env);
    const current = tree.当前节点;
    // 开局落点常是场所本身（具体地点 = 杨家旧屋），此时主角所在房间取该场所的第一个房间
    const openingRoom = current?.层级 === '子地点'
        ? current
        : current?.层级 === '区地点'
            ? current.子节点.find(node => node.层级 === '子地点') || null
            : null;
    if (!openingRoom || !openingRoom.父级ID) return layers;
    const venue = tree.节点映射.get(openingRoom.父级ID);
    if (!venue) return layers;
    const siblings = venue.子节点.filter(node => node.层级 === '子地点' && node.ID !== openingRoom.ID);
    if (siblings.length === 0) return layers;
    const hasOut = (openingRoom.连通房间 || []).some(ref => siblings.some(sib => sib.ID === ref || sib.名称 === ref));
    const hasIn = siblings.some(sib => (sib.连通房间 || []).some(ref => ref === openingRoom.ID || ref === openingRoom.名称));
    if (hasOut || hasIn) return layers;
    const target = siblings[0];
    return layers.map(layer => layer.层级 === '子地点' && (layer.ID === openingRoom.ID || (!layer.ID && layer.名称 === openingRoom.名称))
        ? { ...layer, 连通房间: [...new Set([...(Array.isArray(layer.连通房间) ? layer.连通房间 : []), target.名称])] }
        : layer);
};

const 补全门派职位 = (source: any, totalContribution = 0, fallback = '无'): string => {
    const customOrganizationKind = 推导组织语义(source);
    const explicitCustomRank = [
        source?.玩家职位,
        source?.门派职位,
        source?.弟子等级,
        source?.弟子级别,
        source?.弟子身份,
        source?.身份,
        source?.职位,
        source?.rank,
    ].map((item) => 取文本(item)).find(Boolean);
    if (customOrganizationKind && explicitCustomRank && !标准门派职位列表.includes(explicitCustomRank)) {
        return 清洗身份混合分隔(explicitCustomRank);
    }
    let contributionRank = fallback !== '无' || totalContribution > 0 ? '杂役弟子' : '无';
    Object.entries(门派职位贡献门槛).forEach(([rank, required]) => {
        if (totalContribution >= required) contributionRank = rank;
    });
    const candidates = [
        source?.玩家职位,
        source?.门派职位,
        source?.弟子等级,
        source?.弟子级别,
        source?.弟子身份,
        source?.身份,
        source?.职位,
        source?.rank,
        fallback,
    ].map((item) => 取文本(item)).filter(Boolean);
    const exact = candidates.find((item) => 标准门派职位列表.includes(item));
    if (exact) {
        const exactRequired = 门派职位贡献门槛[exact] ?? 0;
        if (totalContribution < exactRequired) return contributionRank;
        return (职位等级排序[contributionRank] || 0) > (职位等级排序[exact] || 0) ? contributionRank : exact;
    }
    const matched = candidates
        .map((item) => 标准门派职位列表.find((rank) => item.includes(rank)))
        .find(Boolean);
    if (matched) {
        const matchedRequired = 门派职位贡献门槛[matched] ?? 0;
        if (totalContribution < matchedRequired) return contributionRank;
        return (职位等级排序[contributionRank] || 0) > (职位等级排序[matched] || 0) ? contributionRank : matched;
    }
    if (fallback !== '无') {
        return (职位等级排序[contributionRank] || 0) > (职位等级排序[fallback] || 0) ? contributionRank : fallback;
    }
    return contributionRank;
};

const 取布尔 = (value: any, fallback = false): boolean => (
    typeof value === 'boolean' ? value : fallback
);

const 取字符串数组 = (value: any): string[] => (
    Array.isArray(value)
        ? value
            .map((item) => 取文本(item))
            .filter(Boolean)
        : []
);

/**
 * 容错版字符串数组 (#24)：AI 写切章命令时经常把数组值写成畸形形态——
 * `push 已完成摘要 = ["a","b"]`（值本身是数组 → 嵌套）、
 * `set 已完成摘要 = "文本"`（字符串 → 整字段丢失）、
 * `push 已完成摘要 = {回合:2, 摘要:"..."}`（对象条目 → 静默滤掉）。
 * 严格版 取字符串数组 会把这些全部丢成空数组，玩家看到的就是「已完成摘要被截断/清空」。
 * 这里做三层容错：递归拍平嵌套数组、裸字符串包成单元素数组、对象条目提取最长字符串值。
 * 只用于剧情累计字段，不全局替换严格版口径。
 */
const 取容错字符串数组 = (value: any): string[] => {
    const 提取对象文本 = (entry: any): string => {
        if (!entry || typeof entry !== 'object') return '';
        // 对象条目优先取「摘要/内容/描述/说明」这类语义字段，其次取最长文本值
        const semantic = ['摘要', '内容', '描述', '说明', '详情']
            .map((key) => 取文本((entry as any)[key]))
            .filter(Boolean)[0];
        if (semantic) return semantic;
        const texts = Object.entries(entry)
            .filter(([key]) => key !== '索引')
            .map(([, child]) => {
                if (typeof child === 'string') return child.trim();
                if (typeof child === 'number' || typeof child === 'boolean') return String(child);
                if (Array.isArray(child)) return 取容错字符串数组(child).join('；');
                return '';
            })
            .filter(Boolean);
        return texts.sort((a, b) => b.length - a.length)[0] || '';
    };
    const 递归收集 = (item: any, depth: number): string[] => {
        if (item === null || item === undefined) return [];
        if (typeof item === 'string') {
            const text = item.trim();
            return text ? [text] : [];
        }
        if (typeof item === 'number' || typeof item === 'boolean') return [String(item)];
        if (depth >= 4) return [];
        if (Array.isArray(item)) return item.flatMap((child) => 递归收集(child, depth + 1));
        if (typeof item === 'object') {
            const text = 提取对象文本(item);
            return text ? [text] : [];
        }
        return [];
    };
    if (value === null || value === undefined) return [];
    if (typeof value === 'string') {
        const text = value.trim();
        return text ? [text] : [];
    }
    if (Array.isArray(value)) return 递归收集(value, 0);
    if (typeof value === 'object') {
        const text = 提取对象文本(value);
        return text ? [text] : [];
    }
    return [];
};

type 组织题材 = '营地' | '组织' | '轮回小队' | '宗门' | '门派' | '';

const 获取开局题材分组 = (openingConfig?: OpeningConfig) => 获取题材模式配置(openingConfig?.题材模式).group;
const 开局题材属于 = (openingConfig: OpeningConfig | undefined, groups: string[]) => groups.includes(获取开局题材分组(openingConfig));
const 是末日题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['apocalypse']);
const 是无限流题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['infinite']);
const 是现代组织题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['modern', 'urban_xianxia']);
const 是西幻题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['western_fantasy']);
const 是仙侠宗门题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['xianxia']);
const 开局配置允许生成组织 = (openingConfig?: OpeningConfig): boolean => (
    Boolean(openingConfig) && openingConfig?.配置约束启用 !== false && openingConfig?.开局生成门派 === true
);

const 推导组织语义 = (source?: any, openingConfig?: OpeningConfig): 组织题材 => {
    const explicit = 取文本(source?.组织语义 || source?.组织类型 || source?.题材组织类型 || source?.类型 || source?.organizationKind);
    if (['营地', '组织', '轮回小队', '宗门', '门派'].includes(explicit)) return explicit as 组织题材;
    const runtimeProfile = openingConfig?.modeRuntimeProfile;
    const runtimeOrganizationName = 取文本(runtimeProfile?.organization?.organizationName);
    if (/轮回|主神|队伍房间|团战小队/u.test(runtimeOrganizationName)) return '轮回小队';
    if (runtimeProfile?.identity?.baseMode === '无限流' || runtimeProfile?.identity?.modeId === '无限流') return '轮回小队';
    if (runtimeProfile?.identity?.isApocalypse) return '营地';
    if (/营地|避难|安全区|车队|哨站|幸存/u.test(runtimeOrganizationName)) return '营地';
    if (/宗门|仙宗|道院|灵门|玄府|真宫/u.test(runtimeOrganizationName)) return '宗门';
    if (runtimeOrganizationName && runtimeOrganizationName !== '门派') return '组织';
    if (是无限流题材(openingConfig)) return '轮回小队';
    if (是末日题材(openingConfig)) return '营地';
    if (是现代组织题材(openingConfig) || 是西幻题材(openingConfig)) return '组织';
    if (是仙侠宗门题材(openingConfig)) return '宗门';
    const text = [
        source?.ID,
        source?.id,
        source?.名称,
        source?.name,
        source?.类型,
        source?.玩家职位,
        source?.门派职位,
        source?.简介,
        source?.描述,
        ...(Array.isArray(source?.门规) ? source.门规 : []),
        ...(Array.isArray(source?.兑换列表) ? source.兑换列表.map((item: any) => `${item?.物品名称 || ''}${item?.类型 || ''}${item?.要求职位 || ''}`) : []),
        ...(Array.isArray(source?.商城) ? source.商城.map((item: any) => `${item?.名称 || ''}${item?.物品名称 || ''}${item?.类型 || ''}${item?.描述 || ''}`) : []),
        ...(Array.isArray(source?.藏经阁列表) ? source.藏经阁列表.map((item: any) => `${item?.名称 || ''}${item?.类型 || ''}${item?.简介 || ''}${item?.要求职位 || ''}`) : []),
        ...(Array.isArray(source?.能力库) ? source.能力库.map((item: any) => `${item?.名称 || ''}${item?.类型 || ''}${item?.描述 || ''}`) : []),
        ...(Array.isArray(source?.重要成员) ? source.重要成员.map((item: any) => `${item?.身份 || ''}${item?.境界 || ''}${item?.简介 || ''}`) : []),
        ...(Array.isArray(source?.成员列表) ? source.成员列表.map((item: any) => `${item?.身份 || ''}${item?.境界 || ''}${item?.简介 || ''}`) : [])
    ].map((item) => 取文本(item)).filter(Boolean).join(' ');
    if (/主神|轮回|奖励点|支线剧情|基因锁|队伍房间|主神空间|恐怖片|团战|兑换强化|轮回者/u.test(text)) return '轮回小队';
    if (/末日|丧尸|感染|尸群|营地|避难|安全点|据点|车队|哨站|救援站|搜救|巡逻|后勤|弹药|口粮|净水|燃油|维修|隔离/u.test(text)) return '营地';
    if (/现代|都市|公司|项目组|事务所|社区中心|门店|合作团队|合同|客户|技术成员|行政联系人|外勤成员|电脑|手机|培训|项目/u.test(text)) return '组织';
    if (/仙宗|剑宗|道院|灵门|玄府|真宫|炼气|筑基|灵根|灵力|符箓|御气/u.test(text)) return '宗门';
    return '';
};

const 规范化章节时间校准 = (value: any): 剧情系统结构['章节时间校准'] => (
    Array.isArray(value)
        ? value
            .map((item: any) => ({
                关联分解组: Math.max(1, 取数字(item?.关联分解组, 1)),
                原始起始时间: 取文本(item?.原始起始时间),
                校准后起始时间: 取文本(item?.校准后起始时间),
                校准来源时间: 取文本(item?.校准来源时间)
            }))
            .filter((item) => item.原始起始时间 || item.校准后起始时间)
        : []
);

const 取数字数组 = (value: any): number[] => (
    Array.isArray(value)
        ? value
            .map((item) => Number(item))
            .filter((item) => Number.isFinite(item))
        : []
);

const 深拷贝 = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const 创建开场空白角色 = (): 角色数据结构 => ({
    姓名: '',
    头像图片URL: '',
    性别: '男',
    年龄: 16,
    出生日期: '',
    外貌: '',
    性格: '',
    称号: '',
    境界: '',
    境界层级: 1,
    灵根: '',
    灵根资质: '',
    当前灵力: 0,
    最大灵力: 0,
    当前神识: 0,
    最大神识: 0,
    丹田状态: '',
    道基状态: '',
    心魔值: 0,
    功德: 0,
    业力: 0,
    天赋列表: [],
    出身背景: { 名称: '', 描述: '', 效果: '' },
    所属门派ID: 'none',
    门派职位: '无',
    门派贡献: 0,
    金钱: 确保角色金钱BaseAmount({ 金元宝: 0, 银子: 0, 铜钱: 0 }),
    当前精力: 0,
    最大精力: 0,
    当前内力: 0,
    最大内力: 0,
    当前饱腹: 0,
    最大饱腹: 0,
    当前口渴: 0,
    最大口渴: 0,
    当前负重: 0,
    最大负重: 0,
    当前坐标X: 0,
    当前坐标Y: 0,
    力量: 0,
    敏捷: 0,
    体质: 0,
    根骨: 0,
    悟性: 0,
    福源: 0,
    头部当前血量: 0,
    头部最大血量: 0,
    头部状态: '',
    胸部当前血量: 0,
    胸部最大血量: 0,
    胸部状态: '',
    腹部当前血量: 0,
    腹部最大血量: 0,
    腹部状态: '',
    左手当前血量: 0,
    左手最大血量: 0,
    左手状态: '',
    右手当前血量: 0,
    右手最大血量: 0,
    右手状态: '',
    左腿当前血量: 0,
    左腿最大血量: 0,
    左腿状态: '',
    右腿当前血量: 0,
    右腿最大血量: 0,
    右腿状态: '',
    装备: {
        头部: '无',
        胸部: '无',
        盔甲: '无',
        内衬: '无',
        腿部: '无',
        手部: '无',
        足部: '无',
        主武器: '无',
        副武器: '无',
        暗器: '无',
        背部: '无',
        腰部: '无',
        饰品: '无',
        储物: '无',
        坐骑: '无'
    },
    物品列表: [],
    功法列表: [],
    技艺: 构建默认技艺('武侠'),
    当前经验: 0,
    升级经验: 0,
    玩家BUFF: [],
    突破条件: []
});

export const 创建空门派状态 = (): 详细门派结构 => ({
    ID: 'none',
    名称: '无门无派',
    简介: '尚未加入任何门派。',
    门规: [],
    门派资金: 0,
    门派物资: 0,
    建设度: 0,
    门派等级: '无',
    门派规模: '无',
    弟子总数: 0,
    战力分布: {},
    财富评级: '无',
    月俸规则: {
        基础俸禄: 0,
        贡献系数: 0,
        规模系数: 0,
        发放说明: '未加入门派时没有月俸。'
    },
    上次俸禄月份: '',
    玩家职位: '无',
    玩家贡献: 0,
    累计贡献: 0,
    任务列表: [],
    兑换列表: [],
    藏经阁列表: [],
    重要成员: []
});

export const 创建占位门派状态 = (charData: 角色数据结构): 详细门派结构 => {
    if (是否无门派标识(charData?.所属门派ID)) {
        return 创建空门派状态();
    }
    return 规范化门派状态({
        ID: charData.所属门派ID,
        名称: charData.所属门派ID,
        玩家职位: 补全门派职位(charData, 取数字(charData.门派贡献), '杂役弟子'),
        玩家贡献: 取数字(charData.门派贡献),
        累计贡献: 取数字(charData.门派贡献)
    });
};

export const 同步角色与门派状态 = <T extends { 角色?: any; 玩家门派?: any }>(state: T): T => {
    const role = state?.角色 && typeof state.角色 === 'object' ? state.角色 : undefined;
    let sect = 规范化门派状态(state?.玩家门派);
    const roleSectId = 取文本(role?.所属门派ID);
    const roleHasSect = Boolean(role) && !是否无门派标识(roleSectId);

    if (roleHasSect && 是否无门派标识(sect.ID)) {
        sect = 创建占位门派状态(role);
    }

    if (!role) {
        return {
            ...state,
            玩家门派: sect
        };
    }

    if (是否无门派标识(sect.ID)) {
        return {
            ...state,
            玩家门派: sect,
            角色: {
                ...role,
                所属门派ID: 'none',
                门派职位: '无',
                门派贡献: 0
            }
        };
    }

    // [修复] 确保活跃门派的重要成员包含主角本人。
    // 变量生成/runtimeVariableWorkflow 会过滤掉 AI 误写的主角 NPC 化条目（符合提示词 21.2），
    // 但过滤后没有把主角作为 是否玩家本人: true 的成员加回去，
    // 导致双人小队轮回者人数只有队友数（1人），主角被漏算。
    const playerMember = 创建玩家门派成员简报(role, sect.名称, sect.玩家职位);
    if (playerMember) {
        sect = { ...sect, 重要成员: 合并玩家到重要成员(sect.重要成员, playerMember) };
    }

    return {
        ...state,
        玩家门派: sect,
        角色: {
            ...role,
            所属门派ID: sect.ID,
            门派职位: sect.玩家职位,
            门派贡献: 取数字(sect.玩家贡献 ?? sect.累计贡献)
        }
    };
};

const 创建默认门派任务列表 = (sectName: string, seed = 0, openingConfig?: OpeningConfig): 详细门派结构['任务列表'] => {
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig) || 是西幻题材(openingConfig);
    if (isInfinite) {
        const locations = ['东偏厅', '临时集合点', '古宅入口', '物资角落', '后撤通道', '队伍房间'];
        const focuses = ['门窗破损', '新人惊慌', '补给散乱', '路线不明', '通讯失效', '火力缺口'];
        const location = 按种子取项(locations, seed, 3);
        const focus = 按种子取项(focuses, seed, 7);
        return [
            {
                id: 'sect_default_patrol',
                标题: `${location}据点加固`,
                描述: `${sectName}需要先处理${focus}的问题，由队长或资深者安排成员检查${location}，补出一处可短暂停留、有退路的临时防守点。`,
                类型: '日常',
                难度: '1星',
                发布日期: '1:01:01:00:00',
                截止日期: '1:01:02:23:59',
                刷新日期: '每日',
                奖励贡献: 35,
                奖励资金: 60,
                奖励物品: [],
                当前状态: '可接取'
            },
            {
                id: 'sect_default_gather',
                标题: '任务物资清点',
                描述: `${sectName}内部需要确认武器、医疗品、照明和通讯器材的可用状态，避免主神任务推进时因为补给不明而误判风险。`,
                类型: '建设',
                难度: '1星',
                发布日期: '1:01:01:00:00',
                截止日期: '1:01:03:23:59',
                刷新日期: '每旬',
                奖励贡献: 45,
                奖励资金: 80,
                奖励物品: [],
                当前状态: '可接取'
            },
            {
                id: 'sect_default_trial',
                标题: '新人分工复盘',
                描述: `${sectName}由资深者牵头梳理每名轮回者的能力、物品和心理状态，形成侦查、守门、医疗、记录与后撤分工。`,
                类型: '历练',
                难度: '2星',
                发布日期: '1:01:01:00:00',
                截止日期: '1:01:05:23:59',
                刷新日期: '每月',
                奖励贡献: 90,
                奖励资金: 140,
                奖励物品: [],
                当前状态: '可接取'
            }
        ];
    }
    const location = isApocalypse
        ? 按种子取项(['营地外哨', '废弃商超', '临时药房', '封锁线路口', '净水点', '车队停靠点'], seed, 3)
        : isModern
            ? 按种子取项(['办公室', '社区门口', '客户现场', '地铁站口', '合作门店', '资料室'], seed, 3)
            : 按种子取项(['山门外市集', '旧驿道', '外务堂', '藏经阁前院', '灵田边', '后山栈道'], seed, 3);
    const trouble = isApocalypse
        ? 按种子取项(['补给短缺', '夜巡空档', '伤员隔离', '路线失联', '噪音引尸', '燃油不足'], seed, 7)
        : isModern
            ? 按种子取项(['客户催办', '资料缺口', '邻里矛盾', '预算卡点', '外勤变故', '舆情压力'], seed, 7)
            : 按种子取项(['商队纠纷', '药材短缺', '散修试探', '旧账未清', '阵纹失修', '弟子争执'], seed, 7);
    const issuer = isApocalypse ? '营地值班组' : isModern ? '组织协调人' : '外务堂';
    const trialTitle = isApocalypse ? '结伴搜救' : isModern ? '外勤协作' : '门中历练';
    const trialDesc = isApocalypse
        ? `${sectName}安排成员结伴处理外出风险，目标会随附近尸群、物资点和路线变化，可从队友名录中挑选同行者。`
        : isModern
            ? `${sectName}安排成员结伴处理外勤事务，目标会随客户、社区和城市事件变化，可从成员名录中挑选协作者。`
            : `${sectName}安排年轻弟子结伴历练，目标会随附近局势变化，可从同门名录中挑选同行者。`;
    return [
    {
        id: 'sect_default_patrol',
        标题: `${location}巡查`,
        描述: `${sectName}近日受${trouble}牵动，${issuer}需要成员去${location}查明缘由，并把结果回报。`,
        类型: '日常',
        难度: '1星',
        发布日期: '1:01:01:00:00',
        截止日期: '1:01:03:23:59',
        刷新日期: '每日',
        奖励贡献: 35,
        奖励资金: 80,
        奖励物品: [],
        当前状态: '可接取'
    },
    {
        id: 'sect_default_gather',
        标题: `${trouble}委托`,
        描述: `${sectName}内部正在处理${trouble}，此事牵连主角当前处境与成员关系，适合接下后顺势追查。`,
        类型: '建设',
        难度: '1星',
        发布日期: '1:01:01:00:00',
        截止日期: '1:01:05:23:59',
        刷新日期: '每旬',
        奖励贡献: 55,
        奖励资金: 120,
        奖励物品: [],
        当前状态: '可接取'
    },
    {
        id: 'sect_default_trial',
        标题: trialTitle,
        描述: trialDesc,
        类型: '历练',
        难度: '2星',
        发布日期: '1:01:01:00:00',
        截止日期: '1:01:10:23:59',
        刷新日期: '每月',
        奖励贡献: 120,
        奖励资金: 260,
        奖励物品: [],
        当前状态: '可接取'
    }
];
};

const 门派任务状态转任务状态 = (status: string): 任务状态 => {
    if (status === '已完成') return '已完成';
    if (status === '已失败' || status === '已过期') return '已失败';
    return '进行中';
};

const 从门派任务创建通用任务列表 = (sectName: string, missions: 详细门派结构['任务列表'], openingConfig?: OpeningConfig): 任务结构[] => {
    const isInfinite = 是无限流题材(openingConfig);
    const isTopicOrganization = isInfinite || 是末日题材(openingConfig) || 是现代组织题材(openingConfig) || 是西幻题材(openingConfig);
    const contributionLabel = isInfinite ? '奖励点' : '组织信用';
    const taskContextLabel = isInfinite ? '团队任务' : isTopicOrganization ? '组织事务' : '门中事务';
    return (
    Array.isArray(missions) ? missions.map((mission) => ({
        标题: 取文本(mission?.标题, isInfinite ? '小队协同任务' : isTopicOrganization ? '组织事务' : '门派差遣'),
        描述: 取文本(mission?.描述, `${sectName}交付的一桩${taskContextLabel}。`),
        类型: isTopicOrganization ? '支线' : '门派',
        发布人: isInfinite ? `${sectName}队长` : sectName,
        发布地点: isInfinite ? '队伍集合点' : sectName,
        ...(isInfinite ? { 任务世界: '当前任务世界' } : {}),
        推荐境界: 取文本(mission?.难度, isInfinite ? '按任务风险' : isTopicOrganization ? '按组织事务' : '按门派差遣'),
        截止时间: 取文本(mission?.截止日期) || undefined,
        当前状态: 门派任务状态转任务状态(取文本(mission?.当前状态)),
        目标列表: [{
            描述: 取文本(mission?.描述, mission?.标题 || (isTopicOrganization ? '处理组织事务' : '处理门派事务')),
            当前进度: mission?.当前状态 === '已完成' ? 1 : 0,
            总需进度: 1,
            完成状态: mission?.当前状态 === '已完成'
        }],
        奖励描述: [
            mission?.奖励贡献 ? (isTopicOrganization ? `${contributionLabel} +${mission.奖励贡献}` : `门派贡献 +${mission.奖励贡献}`) : '',
            mission?.奖励资金 ? (isInfinite ? `生存补给额度 +${mission.奖励资金}` : isTopicOrganization ? `资源额度 +${mission.奖励资金}` : `铜钱 +${mission.奖励资金}`) : '',
            ...(Array.isArray(mission?.奖励物品) ? mission.奖励物品 : [])
        ].filter(Boolean),
        剧情暗线: `${isInfinite ? '团队任务：发布者一般是队长、资深者或团队协调人；奖励应由AI根据正文与变量规划生成，若涉及物品必须通过变量命令写入背包；契机必须来自小队协作、补给清点、侦查分工、防守加固或情报获取，不得复述主神发布的存活倒计时主线。' : isTopicOrganization ? '组织事务' : '门派任务'}：${sectName}的「${取文本(mission?.标题, isInfinite ? '小队协同任务' : isTopicOrganization ? '组织事务' : '门派差遣')}」必须结合当前剧情、地点、在场人物与${isInfinite ? '主神任务进度和小队状态' : isTopicOrganization ? '组织近况' : '门派近况'}推进。`
    })) : []
);
};

const 任务去重键 = (task: any): string => [
    取文本(task?.类型),
    取文本(task?.标题),
    Array.isArray(task?.目标列表) ? task.目标列表.map((item: any) => 取文本(item?.描述)).join('|') : 取文本(task?.描述)
].join('::').replace(/\s+/g, '');

const 去重开局任务列表 = (tasks: 任务结构[]): 任务结构[] => {
    const seen = new Set<string>();
    const exactDeduped = tasks.filter((task) => {
        const key = 任务去重键(task);
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    return 规范化任务列表自动结算(exactDeduped) as 任务结构[];
};

/**
 * 聚宝阁默认符箓。名称取自带预设立绘的成品符（兑换后背包里直接有图），
 * 效果落在本作战斗体系实际使用的数值上（杀伤力 / 身法 / 防御），一次性消耗。
 * 以前默认列表硬编码「符纸一沓」——那是一沓白纸，不是能用的符（玩家反馈：符纸一沓并没有修复）。
 */
const 仙侠符箓表: Array<{ 名称: string; 品质: string; 描述: string; 使用效果: Array<{ 目标属性: string; 数值: number; 依据: string }> }> = [
    {
        名称: '火球符', 品质: '凡品',
        描述: '激发后掷出，火球炸裂灼伤单体，是入门弟子防身的常备符。',
        使用效果: [{ 目标属性: '杀伤力', 数值: 6, 依据: '火球炸裂：对敌方造成火属性伤害。' }]
    },
    {
        名称: '冰锥符', 品质: '凡品',
        描述: '激发后射出一枚冰锥，冻伤单体，寒气还会拖慢对方身法。',
        使用效果: [
            { 目标属性: '杀伤力', 数值: 4, 依据: '冰锥穿刺：对敌方造成冰属性伤害。' },
            { 目标属性: '敌方身法', 数值: -3, 依据: '寒气入体：目标身法下降。' }
        ]
    },
    {
        名称: '雷光符', 品质: '良品',
        描述: '激发后引落一道雷光重创单体，对身着金属甲胄者尤为克制。',
        使用效果: [{ 目标属性: '杀伤力', 数值: 12, 依据: '雷光贯体：对敌方造成雷属性伤害。' }]
    },
    {
        名称: '金刚符', 品质: '良品',
        描述: '贴身激发后真气护体，三息之内刀剑难伤。',
        使用效果: [{ 目标属性: '防御', 数值: 5, 依据: '金光护体：自身防御提升。' }]
    },
    {
        名称: '神行符', 品质: '良品',
        描述: '贴于腿上激发，身轻如燕，三息之内步法远胜平时。',
        使用效果: [{ 目标属性: '身法', 数值: 4, 依据: '御风而行：自身身法提升。' }]
    },
    {
        名称: '传音符', 品质: '良品',
        描述: '激发后凝声传讯，可向同门递信求援，紧要关头亦可作声东击西之用。',
        使用效果: [{ 目标属性: '身法', 数值: 2, 依据: '传音惊扰：略微扰动敌方心神、争取身法先机。' }]
    }
];

const 构建符箓商品 = (id: string, 符: (typeof 仙侠符箓表)[number], 兑换价格: number, 库存: number, 要求职位: string) => ({
    id,
    物品名称: 符.名称,
    类型: '符箓',
    品质: 符.品质,
    兑换价格,
    库存,
    要求职位,
    描述: 符.描述,
    使用效果: 符.使用效果
});

const 按种子抽取不重复项 = <T,>(list: readonly T[], seed: number, count: number, salt = 0): T[] => {
    if (!Array.isArray(list) || list.length === 0 || count <= 0) return [];
    const pool = [...list];
    let state = ((seed >>> 0) ^ ((salt * 2654435761) >>> 0)) || 1;
    for (let i = pool.length - 1; i > 0; i -= 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const j = state % (i + 1);
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
    }
    return pool.slice(0, Math.min(count, pool.length));
};

const 提取开局种子整数 = (openingConfig?: OpeningConfig): number => (
    typeof openingConfig?.开局随机种子 === 'number' && Number.isFinite(openingConfig.开局随机种子)
        ? Math.trunc(openingConfig.开局随机种子)
        : 0
);

const 仙侠入门丹药池 = [
    { key: 'huiqi', 物品名称: '回气丹', 类型: '丹药', 品质: '凡品', 兑换价格: 45, 库存: 5, 要求职位: '杂役弟子', 描述: '服下后丹田温热、气力回涌，回复内力 30 点，是弟子历练归来的常备丹。', 使用效果: [{ 目标属性: '当前内力', 数值: 30, 依据: '回气丹：服下后回复内力。' }] },
    { key: 'yinqi', 物品名称: '引气丹', 类型: '丹药', 品质: '凡品', 兑换价格: 40, 库存: 6, 要求职位: '杂役弟子', 描述: '药性温和清润，能助初学者梳理灵脉、回复内力 26 点。', 使用效果: [{ 目标属性: '当前内力', 数值: 26, 依据: '引气丹：服下后疏导灵气、回复内力。' }] },
    { key: 'bigu', 物品名称: '辟谷丹', 类型: '丹药', 品质: '凡品', 兑换价格: 28, 库存: 8, 要求职位: '杂役弟子', 描述: '以灵谷精粹炼就，服下一粒可抵数日饥渴并恢复精力 25 点。', 使用效果: [{ 目标属性: '当前精力', 数值: 25, 依据: '辟谷丹：服下后提振精力、稳固气力。' }] },
    { key: 'cuiti', 物品名称: '淬体丹', 类型: '丹药', 品质: '凡品', 兑换价格: 55, 库存: 4, 要求职位: '杂役弟子', 描述: '药力偏刚，适合打磨筋骨与外伤调息，可回复全身血量 28 点。', 使用效果: [{ 目标属性: '全身血量', 数值: 28, 依据: '淬体丹：强筋健骨、恢复气血。' }] },
    { key: 'jinchuang', 物品名称: '金创药', 类型: '丹药', 品质: '凡品', 兑换价格: 35, 库存: 6, 要求职位: '杂役弟子', 描述: '研细草药配成的疗伤散剂，敷服皆宜，可回复全身血量 25 点。', 使用效果: [{ 目标属性: '全身血量', 数值: 25, 依据: '金创药：止血生肌、恢复气血。' }] }
];

const 仙侠进阶丹药池 = [
    { key: 'juling', 物品名称: '聚灵丹', 类型: '丹药', 品质: '良品', 兑换价格: 105, 库存: 3, 要求职位: '外门弟子', 描述: '丹气凝而不散，打坐或交锋前服下可回复内力 55 点。', 使用效果: [{ 目标属性: '当前内力', 数值: 55, 依据: '聚灵丹：迅速聚拢灵息、回复内力。' }] },
    { key: 'huiling', 物品名称: '回灵丹', 类型: '丹药', 品质: '良品', 兑换价格: 95, 库存: 3, 要求职位: '外门弟子', 描述: '炼制火候精纯，急战之后可稳步回补灵力 50 点。', 使用效果: [{ 目标属性: '当前内力', 数值: 50, 依据: '回灵丹：回补消耗之灵力。' }] },
    { key: 'qingxin', 物品名称: '清心丹', 类型: '丹药', 品质: '良品', 兑换价格: 115, 库存: 2, 要求职位: '外门弟子', 描述: '入口清凉微苦，能安抚识海躁动并回复精力 45 点。', 使用效果: [{ 目标属性: '当前精力', 数值: 45, 依据: '清心丹：澄净心神、恢复精力。' }] },
    { key: 'humai', 物品名称: '护脉丹', 类型: '丹药', 品质: '良品', 兑换价格: 110, 库存: 2, 要求职位: '外门弟子', 描述: '专护经脉受损之症，内服可回复全身血量 45 点。', 使用效果: [{ 目标属性: '全身血量', 数值: 45, 依据: '护脉丹：温养受损经脉并恢复气血。' }] },
    { key: 'ningyuan', 物品名称: '凝元丹', 类型: '丹药', 品质: '良品', 兑换价格: 130, 库存: 2, 要求职位: '外门弟子', 描述: '丹元醇厚，适合外门弟子冲关或激斗后调元，回复内力 60 点。', 使用效果: [{ 目标属性: '当前内力', 数值: 60, 依据: '凝元丹：固元培本、恢复灵力。' }] },
    { key: 'peiyuan', 物品名称: '培元丹', 类型: '丹药', 品质: '上品', 兑换价格: 240, 库存: 1, 要求职位: '内门弟子', 描述: '上品温养灵丹，药效绵长，可稳步回复全身血量 80 点。', 使用效果: [{ 目标属性: '全身血量', 数值: 80, 依据: '培元丹：补益元气、大幅回血。' }] }
];

const 仙侠器物池 = [
    { key: 'julingyupei', 物品名称: '聚灵玉佩', 类型: '饰品', 品质: '良品', 兑换价格: 180, 库存: 1, 要求职位: '外门弟子', 描述: '温养在身侧能缓缓聚拢灵气，佩着打坐事半功倍。' },
    { key: 'yupei', 物品名称: '玉佩', 类型: '饰品', 品质: '良品', 兑换价格: 150, 库存: 2, 要求职位: '外门弟子', 描述: '青白温润的灵玉挂佩，可定神凝气，是弟子常见随身佩饰。' },
    { key: 'hushenfu', 物品名称: '护身符', 类型: '饰品', 品质: '上品', 兑换价格: 240, 库存: 1, 要求职位: '内门弟子', 描述: '刻有守心篆文的随身挂坠，遇袭时能分担少许煞气冲撞。' },
    { key: 'qingzhujian', 物品名称: '青竹飞剑', 类型: '武器', 品质: '良品', 兑换价格: 220, 库存: 1, 要求职位: '外门弟子', 描述: '以十年灵竹祭炼而成的轻身飞剑，御使灵动轻快。', 最小攻击: 12, 最大攻击: 20 },
    { key: 'qingyunrobe', 物品名称: '青云法袍', 类型: '防具', 品质: '良品', 兑换价格: 190, 库存: 1, 要求职位: '外门弟子', 描述: '缀有避尘法纹的制式法袍，兼顾体面与灵息护体。', 装备位置: '胸部', 覆盖部位: ['胸部', '腹部'], 物理防御: 4, 内功防御: 6 },
    { key: 'bichenboots', 物品名称: '避尘靴', 类型: '防具', 品质: '良品', 兑换价格: 165, 库存: 2, 要求职位: '外门弟子', 描述: '轻灵耐走的云纹履靴，跋涉泥泞灵泽亦不易沾尘。', 装备位置: '足部', 覆盖部位: ['左脚', '右脚'], 物理防御: 3, 内功防御: 3 },
    { key: 'chuwudai', 物品名称: '储物袋', 类型: '法宝', 品质: '良品', 兑换价格: 210, 库存: 1, 要求职位: '外门弟子', 描述: '内含一方须弥小空间的锦囊，出门历练装盛药材器物甚为方便。', 装备位置: '储物' },
    { key: 'xunlingpan', 物品名称: '寻灵罗盘', 类型: '法宝', 品质: '良品', 兑换价格: 175, 库存: 1, 要求职位: '外门弟子', 描述: '指针可感微弱灵脉波动，常用于山林探矿与识路定方。' },
    { key: 'yugushan', 物品名称: '玉骨扇', 类型: '武器', 品质: '上品', 兑换价格: 340, 库存: 1, 要求职位: '内门弟子', 描述: '灵玉琢骨、蚕丝绘面，既可借风催诀，亦可近身格挡点穴。', 最小攻击: 18, 最大攻击: 28 },
    { key: 'yanghunling', 物品名称: '养魂铃', 类型: '饰品', 品质: '上品', 兑换价格: 310, 库存: 1, 要求职位: '内门弟子', 描述: '清脆灵音能定神静魄，长时间调息时尤为受用。' },
    { key: 'zilu', 物品名称: '紫铜丹炉', 类型: '法宝', 品质: '良品', 兑换价格: 230, 库存: 1, 要求职位: '外门弟子', 描述: '导火均匀的小型药炉，适合外门弟子试炼入门丹丸。' }
];

const 仙侠灵材池 = [
    { key: 'ninglu', 物品名称: '凝露草', 类型: '材料', 品质: '凡品', 兑换价格: 38, 库存: 4, 要求职位: '杂役弟子', 描述: '晨间采自灵谷阴坡的草药，常作回气、清心类凡品丹药主辅材。' },
    { key: 'yuehua', 物品名称: '月华草', 类型: '材料', 品质: '良品', 兑换价格: 90, 库存: 3, 要求职位: '外门弟子', 描述: '叶背含银霜纹络，炼丹或调制敷伤灵膏时颇具灵韵。' },
    { key: 'lingzhu', 物品名称: '灵竹', 类型: '材料', 品质: '良品', 兑换价格: 105, 库存: 2, 要求职位: '外门弟子', 描述: '纹理细密坚韧，常作制符镇尺或入门飞剑胚材。' },
    { key: 'chiyang', 物品名称: '赤阳石', 类型: '材料', 品质: '上品', 兑换价格: 220, 库存: 1, 要求职位: '内门弟子', 描述: '内蕴阳火微息的灵矿，锻器刻阵时可增火行灵纹威力。' },
    { key: 'xingchen', 物品名称: '星辰砂', 类型: '材料', 品质: '上品', 兑换价格: 245, 库存: 1, 要求职位: '内门弟子', 描述: '细碎如银沙的炼器灵砂，刻画聚灵符阵时最省灵气。' },
    { key: 'leijimu', 物品名称: '雷击木', 类型: '材料', 品质: '上品', 兑换价格: 235, 库存: 1, 要求职位: '内门弟子', 描述: '饱受天雷淬炼而不朽的古木心，制作雷行法器或镇魂器物极佳。' }
];

const 武侠聚宝阁池 = {
    入门药: [
        { key: 'jinchuang', 物品名称: '金创药', 类型: '丹药', 品质: '凡品', 兑换价格: 30, 库存: 6, 要求职位: '杂役弟子', 描述: '敷在伤口上止血生肌，回复全身血量 25 点，行走江湖的常备药。', 使用效果: [{ 目标属性: '全身血量', 数值: 25, 依据: '金创药：外敷后回复血量。' }] },
        { key: 'huiqi', 物品名称: '回气丹', 类型: '丹药', 品质: '凡品', 兑换价格: 45, 库存: 4, 要求职位: '杂役弟子', 描述: '武林各派常配的调息丸药，服下后可回复内力 30 点。', 使用效果: [{ 目标属性: '当前内力', 数值: 30, 依据: '回气丹：内服调息回复内力。' }] },
        { key: 'jiedusan', 物品名称: '解毒散', 类型: '丹药', 品质: '良品', 兑换价格: 75, 库存: 3, 要求职位: '外门弟子', 描述: '可化解寻常蛇虫草毒并舒缓气血逆行，回复全身血量 20 点。', 使用效果: [{ 目标属性: '全身血量', 数值: 20, 依据: '解毒散：解毒稳脉并恢复血量。' }] }
    ],
    防具: [
        { key: 'softwrist', 物品名称: '软皮护腕', 类型: '防具', 品质: '凡品', 兑换价格: 80, 库存: 3, 要求职位: '杂役弟子', 描述: '硝制软革缝成的护腕，挡得住寻常刀擦。', 装备位置: '手部', 覆盖部位: ['左手', '右手'], 物理防御: 2, 内功防御: 0 },
        { key: 'bracer', 物品名称: '护腕', 类型: '防具', 品质: '良品', 兑换价格: 110, 库存: 2, 要求职位: '外门弟子', 描述: '镶有薄铁衬条的武师护腕，拼招格架时颇能护住腕脉。', 装备位置: '手部', 覆盖部位: ['左手', '右手'], 物理防御: 4, 内功防御: 1 },
        { key: 'qingshan', 物品名称: '青衫', 类型: '防具', 品质: '良品', 兑换价格: 120, 库存: 2, 要求职位: '外门弟子', 描述: '剪裁合身的江湖青衫，布料厚实耐扯，便于施展拳脚身法。', 装备位置: '胸部', 覆盖部位: ['胸部', '腹部'], 物理防御: 3, 内功防御: 2 }
    ],
    兵器: [
        { key: 'dagger', 物品名称: '精铁匕首', 类型: '武器', 品质: '良品', 兑换价格: 150, 库存: 2, 要求职位: '外门弟子', 描述: '门中库房统一配发的精铁短匕，轻便易藏，适合外门弟子近身防身。', 最小攻击: 9, 最大攻击: 16 },
        { key: 'steelsword', 物品名称: '青钢剑', 类型: '武器', 品质: '良品', 兑换价格: 210, 库存: 1, 要求职位: '外门弟子', 描述: '百炼青钢所铸佩剑，重心稳当，适合各路基础剑招。', 最小攻击: 13, 最大攻击: 21 },
        { key: 'willowblade', 物品名称: '柳叶刀', 类型: '武器', 品质: '良品', 兑换价格: 195, 库存: 1, 要求职位: '外门弟子', 描述: '刀身狭长微弧，挥劈疾快，乃江湖刀客常用利刃。', 最小攻击: 12, 最大攻击: 20 },
        { key: 'sleevedart', 物品名称: '袖箭', 类型: '武器', 品质: '良品', 兑换价格: 170, 库存: 2, 要求职位: '外门弟子', 描述: '机括紧凑的腕间暗器，近距离突施冷箭防不胜防。', 最小攻击: 10, 最大攻击: 18 }
    ],
    奇物: [
        { key: 'jade', 物品名称: '玉佩', 类型: '饰品', 品质: '良品', 兑换价格: 140, 库存: 1, 要求职位: '外门弟子', 描述: '素雅温润的江湖信物玉佩，清心定神。' },
        { key: 'ironore', 物品名称: '寒铁矿', 类型: '材料', 品质: '上品', 兑换价格: 220, 库存: 1, 要求职位: '内门弟子', 描述: '质地沉凝的上好矿石，重铸名刃不可或缺的胚料。' },
        { key: 'hestia', 物品名称: '百年何首乌', 类型: '材料', 品质: '上品', 兑换价格: 240, 库存: 1, 要求职位: '内门弟子', 描述: '深山古林采得的老药，是炼制大还丹与补益内力的良材。' }
    ]
};

const 创建默认兑换列表 = (sectName = '本门', openingConfig?: OpeningConfig): 详细门派结构['兑换列表'] => {
    const openingSeed = 提取开局种子整数(openingConfig);
    const seed = 生成稳定哈希(`${sectName}|${openingConfig?.题材模式 || ''}|${openingSeed}|exchange`);
    if (是无限流题材(openingConfig)) {
        return [
            { id: `infinite_shop_${生成稳定哈希(`${sectName}|hemostatic`).toString(36)}`, 物品名称: '止血喷雾', 类型: '医疗补给', 兑换价格: 30, 库存: 4 + (seed % 3), 要求职位: '新人' },
            { id: `infinite_shop_${生成稳定哈希(`${sectName}|flashlight`).toString(36)}`, 物品名称: '战术手电', 类型: '工具', 兑换价格: 45, 库存: 2 + (seed % 2), 要求职位: '新人' },
            { id: `infinite_shop_${生成稳定哈希(`${sectName}|vest`).toString(36)}`, 物品名称: '轻型防护背心', 类型: '上衣', 兑换价格: 120, 库存: 2, 要求职位: '正式队员' },
            { id: `infinite_shop_${生成稳定哈希(`${sectName}|stabilizer`).toString(36)}`, 物品名称: '精神稳定剂', 类型: '精神补给', 兑换价格: 180, 库存: 1 + (seed % 2), 要求职位: '资深者' }
        ] as any;
    }
    if (是末日题材(openingConfig)) {
        return [
            { id: `camp_shop_${生成稳定哈希(`${sectName}|water`).toString(36)}`, 物品名称: '净水片', 类型: '生存物资', 兑换价格: 25, 库存: 8, 要求职位: '营地成员' },
            { id: `camp_shop_${生成稳定哈希(`${sectName}|firstaid`).toString(36)}`, 物品名称: '基础急救包', 类型: '医疗物资', 兑换价格: 60, 库存: 3, 要求职位: '营地成员' },
            { id: `camp_shop_${生成稳定哈希(`${sectName}|toolkit`).toString(36)}`, 物品名称: '维修工具包', 类型: '工具', 兑换价格: 120, 库存: 2, 要求职位: '营地骨干' }
        ] as any;
    }
    if (是现代组织题材(openingConfig) || 是西幻题材(openingConfig)) {
        return [
            { id: `org_shop_${生成稳定哈希(`${sectName}|kit`).toString(36)}`, 物品名称: '外勤工具包', 类型: '工具', 兑换价格: 45, 库存: 4, 要求职位: '成员' },
            { id: `org_shop_${生成稳定哈希(`${sectName}|medical`).toString(36)}`, 物品名称: '便携急救包', 类型: '补给', 兑换价格: 60, 库存: 3, 要求职位: '成员' },
            { id: `org_shop_${生成稳定哈希(`${sectName}|access`).toString(36)}`, 物品名称: '资料调阅权限', 类型: '权限', 兑换价格: 140, 库存: 2, 要求职位: '专业骨干' }
        ] as any;
    }
    if (是仙侠宗门题材(openingConfig)) {
        const 入门符 = 按种子取项(仙侠符箓表.filter((符) => 符.品质 === '凡品'), seed, 17);
        const 进阶符列表 = 按种子抽取不重复项(仙侠符箓表.filter((符) => 符.品质 === '良品'), seed, 1 + (seed % 2), 5);
        const 入门丹列表 = 按种子抽取不重复项(仙侠入门丹药池, seed, 2, 11);
        const 进阶丹列表 = 按种子抽取不重复项(仙侠进阶丹药池, seed, 1, 19);
        const 器物列表 = 按种子抽取不重复项(仙侠器物池, seed, 2, 23);
        const 灵材列表 = 按种子抽取不重复项(仙侠灵材池, seed, 1, 31);
        return [
            ...入门丹列表.map((item) => ({
                id: `xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|${item.key}`).toString(36)}`,
                物品名称: item.物品名称,
                类型: item.类型,
                品质: item.品质,
                兑换价格: item.兑换价格,
                库存: item.库存,
                要求职位: item.要求职位,
                描述: item.描述,
                使用效果: item.使用效果
            })),
            构建符箓商品(`xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|paper|${入门符.名称}`).toString(36)}`, 入门符, 35, 6, '杂役弟子'),
            ...进阶符列表.map((进阶符, idx) =>
                构建符箓商品(
                    `xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|talisman|${进阶符.名称}|${idx}`).toString(36)}`,
                    进阶符,
                    90 + idx * 15,
                    3,
                    '外门弟子'
                )
            ),
            ...进阶丹列表.map((item) => ({
                id: `xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|${item.key}`).toString(36)}`,
                物品名称: item.物品名称,
                类型: item.类型,
                品质: item.品质,
                兑换价格: item.兑换价格,
                库存: item.库存,
                要求职位: item.要求职位,
                描述: item.描述,
                使用效果: item.使用效果
            })),
            ...器物列表.map((item) => ({
                id: `xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|${item.key}`).toString(36)}`,
                ...item,
                key: undefined
            })),
            ...灵材列表.map((item) => ({
                id: `xianxia_shop_${生成稳定哈希(`${sectName}|${openingSeed}|${item.key}`).toString(36)}`,
                物品名称: item.物品名称,
                类型: item.类型,
                品质: item.品质,
                兑换价格: item.兑换价格,
                库存: item.库存,
                要求职位: item.要求职位,
                描述: item.描述
            }))
        ] as any;
    }
    const 药 = 按种子取项(武侠聚宝阁池.入门药, seed, 3);
    const 护 = 按种子取项(武侠聚宝阁池.防具, seed, 7);
    const 兵列表 = 按种子抽取不重复项(武侠聚宝阁池.兵器, seed, 2, 13);
    const 奇 = 按种子取项(武侠聚宝阁池.奇物, seed, 29);
    // 聚宝阁只卖实物：可修习的典籍统一放藏经阁，避免这里出现「有名字没属性」的秘籍卡片
    return [药, 护, ...兵列表, 奇].map((item) => ({
        id: `sect_shop_${生成稳定哈希(`${sectName}|${openingSeed}|${item.key}`).toString(36)}`,
        ...item,
        key: undefined
    })) as any;
};

const 规范化兑换列表 = (items: any[], fallbackName: string, openingConfig?: OpeningConfig): 详细门派结构['兑换列表'] => {
    const normalized = (Array.isArray(items) ? items : [])
        .map((item: any, index: number) => ({
            id: 取文本(item?.id || item?.ID, `exchange_${生成稳定哈希(`${fallbackName}|${index}|${item?.物品名称 || item?.名称 || ''}`).toString(36)}`),
            物品名称: 取文本(item?.物品名称 || item?.名称 || item?.title),
            类型: 取文本(item?.类型 || item?.分类 || item?.category, '物品'),
            兑换价格: Math.max(1, 取数字(item?.兑换价格 ?? item?.价格 ?? item?.消耗 ?? item?.奖励点, 30)),
            库存: Math.max(0, 取数字(item?.库存 ?? item?.数量 ?? item?.stock, 1)),
            要求职位: 取文本(item?.要求职位 || item?.要求身份 || item?.门槛, 是无限流题材(openingConfig) ? '新人' : 是末日题材(openingConfig) ? '营地成员' : 是现代组织题材(openingConfig) || 是西幻题材(openingConfig) ? '成员' : '杂役弟子'),
            // 聚宝阁卡片复用物品栏展示：透传 AI 生成的描述/品质/重量，缺失时保持 undefined，由展示层决定兜底
            ...(取文本(item?.描述) ? { 描述: 取文本(item?.描述) } : {}),
            ...(取文本(item?.品质) ? { 品质: 取文本(item?.品质) } : {}),
            ...(取数字(item?.重量) > 0 ? { 重量: 取数字(item?.重量) } : {}),
            // 数值字段同样透传：默认列表与 AI 写明的使用效果、攻防数值要在兑换落袋后原样生效，
            // 补全函数只填缺失字段——这里若先把它们丢掉，成品符就只剩「按丹药兜底」的精力恢复。
            ...(Array.isArray(item?.使用效果) && item.使用效果.length > 0 ? { 使用效果: item.使用效果 } : {}),
            ...(取数字(item?.毒性) > 0 ? { 毒性: 取数字(item?.毒性) } : {}),
            ...(取文本(item?.装备位置) ? { 装备位置: 取文本(item?.装备位置) } : {}),
            ...(Array.isArray(item?.覆盖部位) && item.覆盖部位.length > 0 ? { 覆盖部位: item.覆盖部位 } : {}),
            ...(取数字(item?.物理防御) > 0 ? { 物理防御: 取数字(item?.物理防御) } : {}),
            ...(取数字(item?.内功防御) > 0 ? { 内功防御: 取数字(item?.内功防御) } : {}),
            ...(取文本(item?.武器子类) ? { 武器子类: 取文本(item?.武器子类) } : {}),
            ...(取数字(item?.最小攻击) > 0 ? { 最小攻击: 取数字(item?.最小攻击) } : {}),
            ...(取数字(item?.最大攻击) > 0 ? { 最大攻击: 取数字(item?.最大攻击) } : {})
        }))
        .map((item) => {
            // 「符纸一沓 / 空白符纸 / 一叠符纸」是没有用途的半成品（玩家反馈：聚宝阁至今还有）。
            // 换成成品符时连描述、使用效果一起换：旧描述写的是「一沓白纸」，挂在新名字下会对不上。
            if (!/符纸|空白符|一沓符|一叠符|符箓材料/u.test(item.物品名称)) return item;
            const 成品符 = 按种子取项(仙侠符箓表, Math.abs(生成稳定哈希(item.物品名称)), 0);
            return {
                ...item,
                物品名称: 成品符.名称,
                类型: '符箓',
                品质: 成品符.品质,
                描述: 成品符.描述,
                使用效果: 成品符.使用效果
            };
        })
        .filter((item) => item.物品名称 && !含幕后生成占位文本(item.物品名称));
    return normalized.length > 0 ? normalized : 创建默认兑换列表(fallbackName, openingConfig);
};

// 玩家反馈：AI 常把「秘籍/心法/武学典籍」写进聚宝阁兑换列表 → 藏经阁空着，
// 聚宝阁里却挂着一张既不能学、也没有任何属性的秘籍卡片。
// 归一化时把这类条目识别出来改投藏经阁（带品阶、简介与门槛），聚宝阁只留丹药/符箓/装备/材料等实物。
const 是秘籍类兑换条目 = (item: any): boolean => {
    const 类型 = 取文本(item?.类型 || item?.分类 || item?.category);
    const 名称 = 取文本(item?.物品名称 || item?.名称 || item?.title);
    if (!名称) return false;
    // 实物一律留在聚宝阁：哪怕名字里带「法」「符」，只要是丹药/符箓/装备就是可消耗的货品
    if (/符箓|丹药|装备|防具|饰品|材料|消耗|补给|食物|干粮|酒|工具/u.test(类型)) return false;
    // 任务道具只是「长得像秘籍」的剧情物件（商队账目手札 / 长老遗书残卷），搬去藏经阁玩家就再也拿不到
    if (/任务道具|任务物品|剧情道具|任务物件|信物/u.test(类型)) return false;
    if (/秘籍|秘典|功法|心法|身法|剑法|刀法|拳法|掌法|指法|棍法|枪法|武学|典籍|法门|真解|真经|吐纳|秘术|残卷/u.test(类型)) return true;
    return /(?:秘籍|秘典|真经|真解|心法|剑诀|刀诀|剑法|刀法|拳谱|身法|吐纳|残卷|图录|功法|秘术|手札)$/u.test(名称);
};

const 拆分秘籍类兑换条目 = (items: any[]): { 商品: any[]; 秘籍: any[] } => {
    const 商品: any[] = [];
    const 秘籍: any[] = [];
    (Array.isArray(items) ? items : []).forEach((item) => {
        if (item && typeof item === 'object' && 是秘籍类兑换条目(item)) {
            秘籍.push(item);
        } else {
            商品.push(item);
        }
    });
    return { 商品, 秘籍 };
};

const 秘籍条目转藏经条目 = (items: any[], sectName: string): any[] => (
    (Array.isArray(items) ? items : []).map((item, index) => {
        // 旧档 / 不同模型写出的字段别名都要认，否则一条 title+category 的老记录会变成「无名秘籍」，
        // 随后被 合并藏经条目 按名字去重直接吃掉（CodeRabbit 反馈）。
        const 名称 = 取文本(item?.物品名称 || item?.名称 || item?.title, '无名秘籍');
        const 原始类型 = 取文本(item?.类型 || item?.分类 || item?.category, '功法');
        const 类型 = /剑/u.test(名称)
            ? '剑法'
            : /身法|步法|遁法/u.test(名称)
                ? '身法'
                : /心法|内功|吐纳|真经/u.test(`${名称}${原始类型}`)
                    ? '心法'
                    : 原始类型;
        // 兑换价可能是 兑换价格/价格/消耗/奖励点（无限流用奖励点结算）
        const 价格 = Math.max(0, 取数字(item?.兑换价格 ?? item?.价格 ?? item?.消耗 ?? item?.奖励点 ?? item?.cost, 0));
        return {
            id: `sect_lib_moved_${生成稳定哈希(`${sectName}|${名称}|${index}`).toString(36)}`,
            名称,
            类型,
            品阶: 取文本(item?.品质 || item?.品阶 || item?.quality, '良品'),
            简介: 取文本(item?.描述 || item?.简介 || item?.description, `${sectName}藏经阁收录的${名称}，须先在藏经阁登记方可修习。`),
            要求职位: 取文本(item?.要求职位 || item?.要求身份 || item?.门槛 || item?.requiredRank, '外门弟子'),
            // 原本的兑换价就是「换到手要付的贡献」，改投藏经阁后按同一量级折算成累计贡献门槛
            要求累计贡献: 价格,
            // 迁移标记：让「题材资料库是否违和」跳过这些条目，避免下次规范化把整库换成默认藏经阁
            迁自兑换列表: true
        };
    })
);

const 合并藏经条目 = (base: any[], extra: any[]): any[] => {
    const 列表 = Array.isArray(base) ? [...base] : [];
    const 已收 = new Set(
        列表
            .map((book) => normalizeNpcNameKey(book?.名称 || book?.title))
            .filter(Boolean)
    );
    (Array.isArray(extra) ? extra : []).forEach((book) => {
        const key = normalizeNpcNameKey(book?.名称 || book?.title);
        if (key && 已收.has(key)) return;
        if (key) 已收.add(key);
        列表.push(book);
    });
    return 列表;
};

const 提取门派典籍前缀 = (sectName: string): string => {
    const compact = 取文本(sectName, '本门').replace(/(山庄|剑派|武馆|仙宗|剑宗|道院|灵门|玄府|真宫|宗|派|门|帮|堂|堡|庄|院|府)$/u, '');
    return compact || 取文本(sectName, '本门');
};

const 创建默认藏经阁列表 = (sectName = '本门', openingConfig?: OpeningConfig): NonNullable<详细门派结构['藏经阁列表']> => {
    const openingSeed = 提取开局种子整数(openingConfig);
    const seed = 生成稳定哈希(`${sectName}|${openingConfig?.题材模式 || ''}|${openingSeed}|藏经阁`);
    const prefix = 提取门派典籍前缀(sectName);
    if (是末日题材(openingConfig)) {
        return [
            {
                id: `camp_doc_${生成稳定哈希(`${sectName}|infection`).toString(36)}`,
                名称: '感染防护手册',
                类型: '防护训练',
                品阶: '基础',
                简介: `${sectName}整理的隔离、咬伤处理、血污清理和噪音控制流程，适合新成员先读。`,
                要求职位: '营地成员',
                要求累计贡献: 0
            },
            {
                id: `camp_doc_${生成稳定哈希(`${sectName}|shooting`).toString(36)}`,
                名称: '基础枪械演练',
                类型: '射击训练',
                品阶: '进阶',
                简介: `${sectName}用于教授持枪姿势、短点射、换弹、枪声管控和弹药节约的演练资料。`,
                要求职位: '外勤成员',
                要求累计贡献: 120
            },
            {
                id: `camp_doc_${生成稳定哈希(`${sectName}|rescue`).toString(36)}`,
                名称: '搜救路线课',
                类型: '搜救训练',
                品阶: '进阶',
                简介: `${sectName}标注安全屋、物资点、尸群绕行线和撤离信号，供一线搜救队复盘使用。`,
                要求职位: '搜救队员',
                要求累计贡献: 260
            }
        ] as any;
    }
    if (是无限流题材(openingConfig)) {
        return [
            {
                id: `infinite_ability_${生成稳定哈希(`${sectName}|psychic_scan`).toString(36)}`,
                名称: '精神力扫描',
                类型: '精神能力',
                品阶: '基础',
                简介: `${sectName}用于感知附近生命反应、敌意波动与异样气息的入门精神力法门，适合新人先建立周边警戒。`,
                要求职位: '新人',
                要求累计贡献: 0
            },
            {
                id: `infinite_ability_${生成稳定哈希(`${sectName}|telekinesis`).toString(36)}`,
                名称: '念动力牵引',
                类型: '超能力',
                品阶: '进阶',
                简介: `${sectName}以精神负荷牵引轻型物体、干扰敌方动作或在险境之中隔空触发远程机关的基础法门。`,
                要求职位: '正式队员',
                要求累计贡献: 120
            },
            {
                id: `infinite_ability_${生成稳定哈希(`${sectName}|firearm_module`).toString(36)}`,
                名称: '枪械速成模块',
                类型: '战斗模块',
                品阶: '进阶',
                简介: `${sectName}将持枪姿势、快速换弹、近距离点射和低噪声行动压缩成可在任务世界实战调用的战斗模块。`,
                要求职位: '资深者',
                要求累计贡献: 260
            },
            {
                id: `infinite_ability_${生成稳定哈希(`${sectName}|gene_lock`).toString(36)}`,
                名称: '基因锁一阶应激',
                类型: '血统强化',
                品阶: '上品',
                简介: `${sectName}记录濒死压力下短暂突破反应速度、疼痛耐受和战场判断的高风险强化方向。`,
                要求职位: '资深者',
                要求累计贡献: 520
            }
        ] as any;
    }
    if (是现代组织题材(openingConfig) || 是西幻题材(openingConfig)) {
        return [
            {
                id: `org_doc_${生成稳定哈希(`${sectName}|coordination`).toString(36)}`,
                名称: '现场协调手册',
                类型: '培训资料',
                品阶: '基础',
                简介: `${sectName}沉淀的沟通、记录、排期和风险报备方法，帮助成员把现实事务办稳。`,
                要求职位: '成员',
                要求累计贡献: 0
            },
            {
                id: `org_doc_${生成稳定哈希(`${sectName}|tech`).toString(36)}`,
                名称: '设备维护课',
                类型: '技能培训',
                品阶: '进阶',
                简介: `${sectName}用于教授电脑、手机、监控和常用设备排障的内部培训资料。`,
                要求职位: '技术成员',
                要求累计贡献: 120
            },
            {
                id: `org_doc_${生成稳定哈希(`${sectName}|field`).toString(36)}`,
                名称: '外勤应急指南',
                类型: '外勤训练',
                品阶: '进阶',
                简介: `${sectName}整理的路线规划、现场沟通、急救和突发事件留证流程。`,
                要求职位: '外勤成员',
                要求累计贡献: 260
            }
        ] as any;
    }
    const isXianxia = 是仙侠宗门题材(openingConfig);
    const martialPool = isXianxia
        ? ['灵剑诀', '玄法初解', '御气诀', '引灵指诀', '青霜剑诀', '雷音掌谱', '裂风刀诀', '太乙剑法', '符道浅谈', '玄元拳经']
        : ['快剑诀', '长刀法', '开碑拳谱', '棉掌初解', '点穴指法', '破风枪诀', '断门刀法', '连环腿法', '擒拿手札', '铁线拳经'];
    const innerPool = isXianxia
        ? ['凝真心法', '清虚吐纳篇', '抱朴灵息法', '归元引气诀', '玄微守一经', '灵台养神篇', '沧澜纳气法', '丹火淬元诀']
        : ['归元心法', '养息内功', '听风吐纳篇', '沉炉静气功', '抱元守一诀', '混元培气功', '洗髓调息法', '行气活络经'];
    const movementPool = isXianxia
        ? ['踏星步', '御风身法', '轻烟遁法', '流云步', '青冥缩地术', '灵鹤掠影步', '惊鸿踏水诀', '残影遁术']
        : ['燕回身法', '穿林步', '踏雪无痕', '掠影步', '移形换位步', '鹤立身法', '鬼影迷踪步', '追风赶月步'];
    const secretPool = isXianxia
        ? ['小五行灵术', '镇岳剑意诀', '破妄神识篇', '九转归藏功', '赤霄焚邪诀', '寒潭凝冰手', '玄阵通幽策']
        : ['重霄破阵刀', '落星九剑', '铁布金钟功', '惊涛叠浪掌', '无常夺命剑', '虎啸震山拳', '踏月分影手'];

    const [martialA, martialB] = 按种子抽取不重复项(martialPool, seed, 2, 3);
    const innerStyle = 按种子取项(innerPool, seed, 7);
    const movementStyle = 按种子取项(movementPool, seed, 13);
    const secretStyle = 按种子取项(secretPool, seed, 29);

    const classifyKungfuType = (name: string, fallback: string) => {
        if (/剑/u.test(name)) return '剑法';
        if (/刀/u.test(name)) return '刀法';
        if (/拳|掌|指|手|腿|枪/u.test(name)) return '功法';
        if (/步|身|遁/u.test(name)) return '身法';
        if (/心法|内功|吐纳|经|气|诀/u.test(name)) return fallback;
        return fallback;
    };

    const entryFocus = 按种子取项(['稳固气血吐纳', '打熬筋骨发力', '厘清起手招架', '调和丹田灵机'], seed, 41);
    const secretFocus = 按种子取项(['破敌防势、重创劲敌', '固守门户、反制围攻', '急转灵力、爆发杀招', '凝神御器、决胜数息'], seed, 53);

    return [
        {
            id: `sect_lib_${生成稳定哈希(`${sectName}|${openingSeed}|entry|${martialA}`).toString(36)}`,
            名称: `${prefix}入门${martialA}`,
            类型: classifyKungfuType(martialA, '功法'),
            品阶: '凡品',
            简介: `${sectName}传授新进弟子的基础传承，重在${entryFocus}，是最先可免费研习的入门法门。`,
            要求职位: '杂役弟子',
            要求累计贡献: 0
        },
        {
            id: `sect_lib_${生成稳定哈希(`${sectName}|${openingSeed}|inner|${innerStyle}`).toString(36)}`,
            名称: `${prefix}${innerStyle}`,
            类型: '心法',
            品阶: '良品',
            简介: `${sectName}外门常修的内炼法门，用以扩充气海脉络、稳住连战续航。`,
            要求职位: '外门弟子',
            要求累计贡献: 100 + ((seed % 5) * 10)
        },
        {
            id: `sect_lib_${生成稳定哈希(`${sectName}|${openingSeed}|movement|${movementStyle}`).toString(36)}`,
            名称: `${prefix}${movementStyle}`,
            类型: '身法',
            品阶: '良品',
            简介: `${sectName}弟子下山行走或闪避险招时仰仗的步法要诀，偏重身法先手。`,
            要求职位: '外门弟子',
            要求累计贡献: 240 + ((seed % 4) * 15)
        },
        {
            id: `sect_lib_${生成稳定哈希(`${sectName}|${openingSeed}|martialB|${martialB}`).toString(36)}`,
            名称: `${prefix}${martialB}`,
            类型: classifyKungfuType(martialB, '功法'),
            品阶: '上品',
            简介: `${sectName}内门实战主力法门之一，招势沉稳凌厉，需足够功勋方可借阅全本。`,
            要求职位: '内门弟子',
            要求累计贡献: 420 + ((seed % 5) * 20)
        },
        {
            id: `sect_lib_${生成稳定哈希(`${sectName}|${openingSeed}|secret|${secretStyle}`).toString(36)}`,
            名称: `${prefix}${secretStyle}`,
            类型: classifyKungfuType(secretStyle, '功法'),
            品阶: '极品',
            简介: `${sectName}深藏中高层典籍，偏重${secretFocus}，非得传弟子难窥门径。`,
            要求职位: '真传弟子',
            要求累计贡献: 850 + ((seed % 4) * 30)
        }
    ];
};

const 功法品质权重: Record<string, number> = { 凡品: 1, 良品: 2, 上品: 3, 极品: 4, 绝世: 5, 传说: 6 };

// 导出供藏经阁 UI 预览「学习后登记的功法」同一口径的数值（#6 藏经阁复用功法属性展示）
// 返回对象与 功法结构 字段一致，但 类型/品质 等经文本推导为宽 string；用 any 对齐库内其他功法工厂的宽返回
export const 从藏经阁条目创建功法 = (book: any, sectName: string, openingConfig?: OpeningConfig): any => {
    const bookName = 取文本(book?.名称, '未命名典籍');
    const inferredType = bookName.includes('剑') ? '剑法' : 取文本(book?.类型, '功法');
    const isInfinite = 是无限流题材(openingConfig) || /主神|轮回|奖励点|精神力|念动力|基因锁|枪械|血统|模块/u.test(`${bookName} ${inferredType} ${sectName}`);
    if (isInfinite) {
        const rawType = 取文本(book?.类型, '综合能力');
        const skillType = /精神|念动力|超能力/u.test(rawType + bookName)
            ? '术法'
            : /血统|基因锁/u.test(rawType + bookName)
            ? '神通'
            : /枪械|战斗|格斗|模块/u.test(rawType + bookName)
            ? '招式'
            : '被动';
        const quality = 功法品质权重[取文本(book?.品阶)] ? 取文本(book?.品阶) : '凡品';
        return {
            ID: `sect_${取文本(book?.id, bookName)}`,
            来源藏经ID: 取文本(book?.id),
            名称: bookName,
            描述: 取文本(book?.简介, '主神空间记录的能力强化。'),
            类型: skillType,
            品质: quality,
            来源: `${sectName || '轮回小队'}能力库`,
            当前重数: 1,
            最高重数: 8,
            当前熟练度: 0,
            升级经验: 100,
            突破条件: '通过任务世界实战、奖励点投入或极限压力触发提升',
            境界限制: 取文本(book?.要求职位, '新人可解锁'),
            大成方向: '在任务世界中形成稳定可控的高阶运用',
            圆满效果: `${bookName}满级后可显著提高剧情任务中的生存、侦查或战斗表现。`,
            武器限制: [],
            消耗类型: /精神|念动力|扫描/u.test(rawType + bookName) ? '神识' : '精力',
            消耗数值: 0,
            施展耗时: '即时',
            冷却时间: '按场景',
            基础伤害: /枪械|格斗|战斗|念动力/u.test(rawType + bookName) ? 8 : 0,
            加成属性: /精神|念动力|扫描/u.test(rawType + bookName) ? '悟性' : /基因锁|体能|格斗/u.test(rawType + bookName) ? '根骨' : '敏捷',
            加成系数: /枪械|念动力|基因锁|格斗/u.test(rawType + bookName) ? 0.35 : 0.15,
            内力系数: 0,
            伤害类型: /精神|念动力/u.test(rawType + bookName) ? '真实' : /枪械|格斗|战斗/u.test(rawType + bookName) ? '物理' : '混合',
            目标类型: /扫描|感知/u.test(rawType + bookName) ? '全体' : '自身',
            最大目标数: /扫描|感知/u.test(rawType + bookName) ? 6 : 1,
            重数描述映射: [{ 重数: 1, 描述: 取文本(book?.简介, '完成基础解锁，能在任务世界中低负荷调用。') }],
            附带效果: [],
            被动修正: [],
            境界特效: []
        };
    }
    const isXianxia = /仙侠|玄幻|修仙/u.test(String(openingConfig?.题材模式 || ''));
    // 「秘籍/秘典/吐纳/真经」是笼统写法：按内修法门处理。
    // 否则「吐纳心法（类型=秘籍）」会被当成外功，推导出的加成与实际功法对不上（玩家反馈：秘籍没有任何属性）。
    // 但名称后缀不能盖掉明确分类：「八卦掌法秘籍」仍是外功、「流云身法秘典」「追风真经」仍是轻功，
    // 而 纠正功法标准类型 对内功输入直接返回，不会回头纠正，所以必须在归一前先保留这些信号。
    // 泛化的「功法/武学」不在这里归一，仍交给 纠正功法标准类型 按名称词根（剑诀/掌法…）判定。
    const 明确外功或身法词根 = /身法|步法|轻功|遁法|腿法|拳法|掌法|剑法|刀法|枪法|棍法|指法|爪功|戟法|鞭法|锤法|斧法|剑诀|刀诀|拳谱|剑谱/u.test(bookName);
    const 归一功法类型 = inferredType === '身法' || 明确外功或身法词根
        ? inferredType
        : /心法|内功|吐纳|真经|秘籍|秘典|法诀/u.test(`${inferredType}${bookName}`)
            ? '心法'
            : inferredType;
    const rawMappedType = 归一功法类型 === '身法'
        ? (isXianxia ? '遁法' : '轻功')
        : 归一功法类型 === '心法'
            ? (isXianxia ? '法诀' : '内功')
            : 归一功法类型 === '杂学'
                ? '被动'
                : '外功';
    const resolvedType = 纠正功法标准类型(bookName, rawMappedType);
    const quality = 功法品质权重[取文本(book?.品阶)] ? 取文本(book?.品阶) : '凡品';
    const isInner = resolvedType === '内功' || resolvedType === '法诀';
    const isMove = resolvedType === '轻功' || resolvedType === '遁法';
    const energyUnit = isXianxia ? '灵力' : '内力';
    return {
        ID: `sect_${取文本(book?.id, bookName)}`,
        来源藏经ID: 取文本(book?.id),
        名称: bookName,
        描述: 取文本(book?.简介, '本门代代相传的修行典籍。'),
        类型: resolvedType,
        品质: quality,
        来源: 规范化功法传承来源(sectName ? `${sectName}传承` : '宗门传承', sectName),
        当前重数: 1,
        最高重数: 10,
        当前熟练度: 0,
        升级经验: 100,
        突破条件: '勤修不辍，实战参悟',
        境界限制: 规范化功法境界要求('', quality, isXianxia),
        大成方向: '稳固根基',
        圆满效果: `${bookName}修至圆满后解锁紫阶神通增益。`,
        武器限制: [],
        消耗类型: isInner ? energyUnit : (isMove ? energyUnit : energyUnit),
        消耗数值: isInner ? 0 : (isMove ? 4 : 6),
        施展耗时: isInner ? '周天常驻' : '1息',
        冷却时间: '0息',
        基础伤害: isInner || isMove ? 0 : 10,
        加成属性: isMove ? '敏捷' : isInner ? '根骨' : '力量',
        加成系数: isMove ? 0.35 : isInner ? 0.4 : 0.55,
        内力系数: isInner ? 0.5 : (isMove ? 0.15 : 0.25),
        伤害类型: isInner ? '内功' : '物理',
        目标类型: isInner || isMove ? '自身' : '单体',
        最大目标数: 1,
        重数描述映射: [{ 重数: 1, 描述: 取文本(book?.简介, '初窥门径。') }],
        附带效果: [],
        被动修正: [],
        境界特效: []
    };
};

const 创建开局散修基础功法 = (charData: 角色数据结构) => {
    const backgroundName = 取文本((charData as any)?.出身背景?.名称);
    const source = backgroundName ? `${backgroundName}旧学` : '开局经历';
    return {
        ID: 'opening_basic_breath',
        名称: '基础吐纳诀',
        描述: '由既有修炼经历沉淀出的入门吐纳法，足以解释主角开局内力与境界来源。',
        类型: '内功',
        品质: '凡品',
        来源: source,
        当前重数: 1,
        最高重数: 6,
        当前熟练度: 0,
        升级经验: 100,
        突破条件: '日常吐纳，循序渐进',
        境界限制: '无',
        大成方向: '稳固内息',
        圆满效果: '圆满后可略微提升内力恢复与修炼稳定性。',
        武器限制: [],
        消耗类型: '内力',
        消耗数值: 0,
        施展耗时: '1刻',
        冷却时间: '0息',
        基础伤害: 0,
        加成属性: '根骨',
        加成系数: 0,
        内力系数: 1,
        伤害类型: '内功',
        目标类型: '自身',
        最大目标数: 1,
        重数描述映射: [{ 重数: 1, 描述: '初步梳理气息，稳住丹田。' }],
        附带效果: [],
        被动修正: [],
        境界特效: []
    };
};

const 主角开局应有基础功法 = (charData: 角色数据结构): boolean => {
    const existing = Array.isArray((charData as any)?.功法列表) && (charData as any).功法列表.length > 0;
    if (existing) return false;
    const realmText = 取文本((charData as any)?.境界);
    const backgroundText = [
        取文本((charData as any)?.称号),
        取文本((charData as any)?.出身背景?.名称),
        取文本((charData as any)?.出身背景?.描述)
    ].join(' ');
    const impossibleText = `${realmText} ${backgroundText}`;
    if (/凡人|普通人|未入境|未修炼|不会武|不会功法|不通武艺/u.test(impossibleText)) return false;
    return 取数字((charData as any)?.当前内力) > 0
        || 取数字((charData as any)?.最大内力) > 0
        || 取数字((charData as any)?.境界层级) > 0
        || Boolean(realmText && !/无|未知|凡人|未入境/u.test(realmText));
};

const 补齐开局仙侠字段 = (charData: 角色数据结构, openingConfig?: OpeningConfig): 角色数据结构 => {
    if (openingConfig?.题材模式 !== '仙侠') return charData;
    const role = { ...(charData as any) };
    const rank = Math.max(1, 取数字(role.境界层级, 1));
    const rootText = `${取文本(role.灵根)} ${取文本(role.灵根资质)}`.trim();
    return {
        ...role,
        灵根: 取文本(role.灵根, '未鉴定灵根'),
        灵根资质: rootText ? 取文本(role.灵根资质, '普通') : '未鉴定',
        最大灵力: Math.max(0, 取数字(role.最大灵力, Math.ceil(24 + 取数字(role.根骨, 0) * 4 + 取数字(role.悟性, 0) * 3 + rank * 12))),
        当前灵力: Math.max(0, 取数字(role.当前灵力, Math.ceil(24 + 取数字(role.根骨, 0) * 4 + 取数字(role.悟性, 0) * 3 + rank * 12))),
        最大神识: Math.max(0, 取数字(role.最大神识, Math.ceil(12 + 取数字(role.悟性, 0) * 4 + rank * 8))),
        当前神识: Math.max(0, 取数字(role.当前神识, Math.ceil(12 + 取数字(role.悟性, 0) * 4 + rank * 8))),
        丹田状态: 取文本(role.丹田状态, '稳定'),
        道基状态: 取文本(role.道基状态, rank > 1 ? '已筑基痕迹' : '未筑道基'),
        心魔值: Math.max(0, 取数字(role.心魔值, 0)),
        功德: 取数字(role.功德, 0),
        业力: 取数字(role.业力, 0)
    } as 角色数据结构;
};

const 无限流违和能力词 = /剑法|刀法|拳谱|残卷|吐纳|内力|真经|宗门|门派|藏经阁|灵石|修仙|炼气|筑基|江湖|武学/u;

const 补齐开局角色功法 = (charData: 角色数据结构, sect: 详细门派结构, openingConfig?: OpeningConfig): 角色数据结构 => {
    const currentSkills = Array.isArray((charData as any)?.功法列表) ? 深拷贝((charData as any).功法列表) : [];
    const isInfinite = 是无限流题材(openingConfig) || 推导组织语义(sect) === '轮回小队';
    const cleanedSkills = isInfinite
        ? currentSkills.filter((skill: any) => !无限流违和能力词.test([skill?.名称, skill?.描述, skill?.类型, skill?.来源, skill?.消耗类型, skill?.圆满效果].map((value) => 取文本(value)).join(' ')))
        : currentSkills;
    if (cleanedSkills.length > 0) return { ...charData, 功法列表: cleanedSkills };
    if (['营地', '组织', '轮回小队'].includes(推导组织语义(sect))) {
        if (!isInfinite) return { ...charData, 功法列表: cleanedSkills };
    }
    if (!sect || 是否无门派标识(sect.ID) || !Array.isArray(sect.藏经阁列表) || sect.藏经阁列表.length === 0) {
        return { ...charData, 功法列表: cleanedSkills };
    }
    const contribution = Math.max(取数字((charData as any)?.门派贡献, 0), 取数字(sect.累计贡献, 0), 取数字(sect.玩家贡献, 0));
    const availableBook = sect.藏经阁列表.find((book: any) => 取数字(book?.要求累计贡献, 0) <= contribution) || sect.藏经阁列表[0];
    if (!availableBook) return { ...charData, 功法列表: cleanedSkills };
    return { ...charData, 功法列表: [从藏经阁条目创建功法(availableBook, sect.名称, openingConfig)] };
};

const 门派补位姓氏池 = ['萧', '顾', '谢', '裴', '陆', '季', '温', '程', '唐', '江', '傅', '苏', '岳', '宋', '许', '叶'];
const 门派补位双字名池 = [
    '玄机', '太虚', '清寒', '明远', '守拙', '望舒', '临渊', '子规',
    '听雪', '知微', '云霁', '鹤卿', '沧溟', '问道', '景行', '扶摇',
    '疏桐', '晚晴', '青崖', '栖迟', '怀瑾', '长风', '寒松', '归藏'
];
const 门派补位同义映射: Array<{ pattern: RegExp; rank: string }> = [
    { pattern: /副掌门|副宗主|副门主|副帮主|副阁主|副庄主|副教主|少掌门|少宗主|少庄主|少主/u, rank: '副掌门' },
    { pattern: /掌门|宗主|门主|帮主|庄主|阁主|谷主|教主|岛主|盟主|家主|掌教|观主|方丈|住持/u, rank: '掌门' },
    { pattern: /太上|长老|首座|护法|堂主|峰主|院主|掌事师[叔伯]|传功师[叔伯]|师叔祖|师伯|师叔/u, rank: '长老' },
    { pattern: /执事|管事|掌事|教习|总管|司务|值守|巡守|典座|知客/u, rank: '执事' },
    { pattern: /真传|亲传|嫡传|首席弟子|大师兄|大师姐/u, rank: '真传弟子' },
    { pattern: /内门/u, rank: '内门弟子' },
    { pattern: /外门/u, rank: '外门弟子' },
    { pattern: /杂役|记名|挂名|仆役|洒扫|火工|药童|书童|门丁/u, rank: '杂役弟子' }
];
const 门派层默认信息: Record<string, { duty: string; ageBase: number; realmRatio: number }> = {
    掌门: { duty: '掌门宗主', ageBase: 54, realmRatio: 0.85 },
    副掌门: { duty: '副掌门', ageBase: 46, realmRatio: 0.72 },
    长老: { duty: '传功长老', ageBase: 42, realmRatio: 0.58 },
    执事: { duty: '外务执事', ageBase: 32, realmRatio: 0.45 },
    真传弟子: { duty: '真传大弟子', ageBase: 23, realmRatio: 0.32 },
    内门弟子: { duty: '内门弟子', ageBase: 20, realmRatio: 0.2 },
    外门弟子: { duty: '外门弟子', ageBase: 18, realmRatio: 0.1 },
    杂役弟子: { duty: '杂役弟子', ageBase: 16, realmRatio: 0 }
};

const 解析补位成员境界 = (realmRatio: number, existingMembers?: any[], realmConfigOverride?: { levelNames?: string[] }): string => {
    let names = realmConfigOverride?.levelNames && realmConfigOverride.levelNames.length > 0
        ? realmConfigOverride.levelNames
        : [];
    if (names.length === 0 && Array.isArray(existingMembers)) {
        const joinedRealms = existingMembers.map((m: any) => 取文本(m?.境界)).join(' ');
        if (/炼气|筑基|金丹|元婴|化神|炼虚|合体|大乘|渡劫/.test(joinedRealms)) {
            names = 获取境界名称列表(获取境界配置('仙侠'));
        }
    }
    if (names.length === 0) {
        names = 获取境界名称列表(获取当前境界配置());
    }
    if (names.length > 0) {
        const idx = Math.min(names.length - 1, Math.max(0, Math.round(realmRatio * (names.length - 1))));
        return names[idx];
    }
    return '炼气一层';
};

const 判定门派成员归属层级 = (identity: string, targetRanks: string[]): string | null => {
    const clean = identity.trim();
    if (!clean) return null;
    const direct = [...targetRanks]
        .filter((rank) => clean.includes(rank))
        .sort((a, b) => b.length - a.length)[0];
    if (direct) return direct;
    for (const rule of 门派补位同义映射) {
        if (rule.pattern.test(clean) && targetRanks.includes(rule.rank)) {
            return rule.rank;
        }
    }
    return null;
};

const 补齐门派重要成员 = (
    sourceMembers: unknown,
    options?: { sectName?: string; organizationKind?: string; realmConfig?: { levelNames?: string[] } }
): 详细门派结构['重要成员'] => {
    if (!Array.isArray(sourceMembers)) return [];
    const usedIds = new Set<string>();
    const usedNames = new Set<string>();
    const members = sourceMembers
        .filter((item) => item && typeof item === 'object')
        .filter((item: any) => {
            const memberId = 取文本(item?.id);
            const memberName = 取文本(item?.姓名);
            const isPlayer = item?.是否玩家本人 === true;
            const nameKey = isPlayer ? `player:${memberName}` : memberName;
            if (memberId && usedIds.has(memberId)) return false;
            if (memberId) usedIds.add(memberId);
            if (nameKey && usedNames.has(nameKey)) return false;
            if (nameKey) usedNames.add(nameKey);
            return true;
        })
        .map((item: any) => ({
            ...item,
            ...(typeof item?.身份 === 'string' ? { 身份: 清洗身份混合分隔(item.身份) } : {}),
            ...(typeof item?.境界 === 'string' && item.境界.includes('练气') ? { 境界: item.境界.replace(/练气/g, '炼气') } : {})
        }));

    // 一个宗门/门派只能有一位最高领导（掌门/宗主/帮主等）：
    // 若存档或 AI 增量同时带来了多名掌门（例如系统补位生成的「程子规」与 AI 生成的「钟玉衡」），
    // 优先保留显式具名掌门（或玩家本人），自动移除多余的系统补位掌门，或将多余显式掌门降级为副掌门。
    const kind = options?.organizationKind || '';
    if (kind !== '轮回小队' && kind !== '营地' && kind !== '组织') {
        const leaderIndices: number[] = [];
        for (let i = 0; i < members.length; i += 1) {
            const matched = 判定门派成员归属层级(取文本(members[i]?.身份), 标准门派职位列表);
            if (matched === '掌门') leaderIndices.push(i);
        }
        if (leaderIndices.length > 1) {
            const isAutoPlaceholder = (mem: any) => String(mem?.id || '').startsWith('sect_auto_');
            const keeperIndex = leaderIndices.find((idx) => members[idx]?.是否玩家本人 === true)
                ?? leaderIndices.find((idx) => !isAutoPlaceholder(members[idx]))
                ?? leaderIndices[0];
            const toRemove = new Set<number>();
            for (const idx of leaderIndices) {
                if (idx === keeperIndex) continue;
                if (isAutoPlaceholder(members[idx])) {
                    toRemove.add(idx);
                } else {
                    members[idx] = {
                        ...members[idx],
                        身份: '副掌门'
                    };
                }
            }
            if (toRemove.size > 0) {
                for (let i = members.length - 1; i >= 0; i -= 1) {
                    if (toRemove.has(i)) members.splice(i, 1);
                }
            }
        }
    }

    // 仅在宗门已经建立起多人同门梯队（至少存在 2 名非玩家已知成员，如开局生成的宗门名录）时
    // 自动补全缺失的掌门，确保绝不出现「无掌门」；
    // 玩家反馈：层级不必逐层满编，中间层级空缺更真实（金字塔式人数，上少下多），
    // 因此不再为每个空缺职级硬塞一名占位同门。
    // 单人/零成员极简场景保留原样，避免破坏无已知同门/少量显式成员测试档案。
    const nonPlayerCount = members.filter((m: any) => m?.是否玩家本人 !== true && !String(m?.id || '').startsWith('sect_member_player_')).length;
    if (nonPlayerCount >= 2 && kind !== '轮回小队' && kind !== '营地' && kind !== '组织') {
        const coveredRanks = new Set<string>();
        const existingNames = new Set<string>(members.map((m: any) => 取文本(m?.姓名)).filter(Boolean));
        for (const mem of members) {
            const matched = 判定门派成员归属层级(取文本(mem?.身份), 标准门派职位列表);
            if (matched) coveredRanks.add(matched);
        }
        const seed = 生成稳定哈希(options?.sectName || '宗门');
        const sectDisplay = options?.sectName || '本门';
        // 只补最高层：掌门不能缺席；其余层级允许空缺，交由剧情/编制逐步补人。
        [...标准门派职位列表].reverse().filter((rank) => rank === '掌门').forEach((rank, idx) => {
            if (coveredRanks.has(rank)) return;
            const meta = 门派层默认信息[rank] || { duty: rank, ageBase: 24, realmRatio: 0.1 };
            let candidateName = '';
            for (let attempt = 0; attempt < 48; attempt += 1) {
                const surname = 按种子取项(门派补位姓氏池, seed, idx * 7 + attempt);
                const given = 按种子取项(门派补位双字名池, seed, idx * 13 + attempt * 3);
                const joined = `${surname}${given}`;
                if (!existingNames.has(joined)) {
                    candidateName = joined;
                    break;
                }
            }
            if (!candidateName) candidateName = `沈${rank.slice(0, 1)}${idx + 1}`;
            existingNames.add(candidateName);
            const id = `sect_auto_${idx}_${生成稳定哈希(`${sectDisplay}_${rank}`)}`;
            const gender = ((seed + idx) % 3 === 0) ? '女' : '男';
            members.push({
                id,
                姓名: candidateName,
                性别: gender,
                年龄: meta.ageBase + (seed % 5),
                身份: meta.duty,
                境界: 解析补位成员境界(meta.realmRatio, members, options?.realmConfig),
                简介: `${sectDisplay}${meta.duty}，镇守${rank}一职，维系宗门日常法度与传承运转。`,
                是否在场: false
            });
        });
    }

    return members as 详细门派结构['重要成员'];
};

const 创建玩家门派成员简报 = (
    charData: 角色数据结构,
    sectName: string,
    playerRank: string,
    openingConfig?: OpeningConfig
): 详细门派结构['重要成员'][number] | null => {
    const name = 取文本(charData?.姓名);
    if (!name) return null;
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig) || 是西幻题材(openingConfig);
    const gender = 取文本((charData as any)?.性别) === '女' ? '女' : '男';
    const age = 取数字((charData as any)?.年龄, 18);
    // 武侠/仙侠兜底不再用"初境"（映射表里不存在）：按题材现算首个境界名。
    const 题材首境界 = (() => {
        const levels = 获取境界配置(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile)?.levelNames;
        return (Array.isArray(levels) && levels.length > 0) ? levels[0] : '初境';
    })();
    const realm = 取文本((charData as any)?.境界, isInfinite ? '新人轮回者' : isApocalypse ? '幸存者' : isModern ? '普通成员' : 题材首境界);
    const identity = 取文本(playerRank, isInfinite ? '新人' : isApocalypse ? '营地成员' : isModern ? '成员' : '外门弟子');
    return {
        id: `sect_member_player_${生成稳定哈希(`${sectName}|${name}|player`).toString(36)}`,
        姓名: name,
        性别: gender as any,
        年龄: age,
        境界: realm,
        身份: identity,
        是否玩家本人: true,
        简介: isInfinite
            ? `${sectName}当前轮回者成员，也是玩家本人。`
            : isApocalypse
                ? `${sectName}当前营地成员，也是玩家本人。`
                : isModern
                    ? `${sectName}当前组织成员，也是玩家本人。`
                    : `${sectName}当前门派成员，也是玩家本人。`
    };
};

const 合并玩家到重要成员 = (
    members: 详细门派结构['重要成员'],
    playerMember: 详细门派结构['重要成员'][number] | null
): 详细门派结构['重要成员'] => {
    if (!playerMember) return members;
    const playerNameKey = normalizeNpcNameKey(playerMember.姓名);
    const existingIndex = members.findIndex((item: any) => (
        String(item?.id || '').trim() === playerMember.id
        || (playerNameKey && normalizeNpcNameKey(item?.姓名) === playerNameKey)
    ));
    if (existingIndex >= 0) {
        const next = [...members];
        next[existingIndex] = { ...next[existingIndex], ...playerMember, 简介: next[existingIndex]?.简介 || playerMember.简介 };
        return next;
    }
    return [playerMember, ...members];
};

const 按性别比例取性别 = (ratio: string | { 男: number; 女: number; 男娘: number; 扶她: number } | undefined, seed: number, index: number): string => {
    if (ratio && typeof ratio === 'object') {
        const total = ratio.男 + ratio.女 + ratio.男娘 + ratio.扶她;
        if (total <= 0) return '男';
        const pool: string[] = [];
        if (ratio.男 > 0) pool.push(...Array(Math.max(1, Math.round(ratio.男 / total * 20))).fill('男'));
        if (ratio.女 > 0) pool.push(...Array(Math.max(1, Math.round(ratio.女 / total * 20))).fill('女'));
        if (ratio.男娘 > 0) pool.push(...Array(Math.max(1, Math.round(ratio.男娘 / total * 20))).fill('男娘'));
        if (ratio.扶她 > 0) pool.push(...Array(Math.max(1, Math.round(ratio.扶她 / total * 20))).fill('扶她'));
        return 按种子取项(pool, seed, index * 3 + 1);
    }
    if (typeof ratio === 'string' && ratio.includes(':')) {
        const parts = ratio.split(':');
        const maleCount = parseInt(parts[0], 10) || 1;
        const femaleCount = parseInt(parts[1], 10) || 1;
        const pool = [...Array(maleCount).fill('男'), ...Array(femaleCount).fill('女')];
        return 按种子取项(pool, seed, index * 3 + 1);
    }
    return index % 3 === 1 ? '女' : '男';
};

const 创建默认同门名录 = (sectName: string, openingConfig?: OpeningConfig, playerName?: string): 详细门派结构['重要成员'] => {
    if (openingConfig?.开局生成同门 === false) return [];
    const seed = 生成稳定哈希(`${sectName}|${openingConfig?.题材模式 || ''}|同门`);
    const surnames = ['沈', '顾', '林', '陆', '许', '程', '韩', '苏', '叶', '周', '秦', '赵'];
    const givenNames = ['照临', '清砚', '明棠', '砚舟', '若衡', '怀瑾', '听澜', '云笙', '承岳', '知微', '景行', '映雪'];
    const playerKey = normalizeNpcNameKey(playerName);
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig);
    const isFantasy = 是西幻题材(openingConfig);
    // 玩家反馈：晋升之路的人数要像金字塔——越往上人越少、越往下人越多，中间层级允许空缺。
    // 古风宗门按固定梯队生成同门（掌门由补齐逻辑保证），副掌门/真传等中层按剧情空缺，不再逐层硬塞一人。
    const 古风同门金字塔身份 = ['掌事师叔', '外务执事', '真传师兄', '内门师兄', '内门师姐', '外门弟子', '外门弟子', '外门弟子', '杂役弟子', '杂役弟子', '杂役弟子', '杂役弟子'];
    const roles = isApocalypse
        ? ['营地负责人', '物资管理员', '巡逻队员', '医护志愿者', '维修工', '前哨哨兵', '搜救队员', '临时同行者']
        : isInfinite
            ? ['资深轮回者', '火力手', '精神力者', '医疗位', '新人引导者', '兑换规划员', '近战队员', '临时队友']
        : isModern
            ? ['项目负责人', '资深同事', '行政联系人', '技术成员', '外勤成员', '合作伙伴', '社区联络人', '实习成员']
            : isFantasy
                ? ['公会负责人', '资深冒险者', '骑士侍从', '见习法师', '炼金助手', '委托登记员', '佣兵同伴', '教会联络人']
            : 古风同门金字塔身份;
    const 是否按角色池随机 = isApocalypse || isInfinite || isModern || isFantasy;
    const count = isInfinite ? 1 : 是否按角色池随机 ? 6 + (seed % 5) : 古风同门金字塔身份.length;
    const genderRatio = openingConfig?.modeRuntimeProfile?.npc?.genderRatio;
    const 已用同门名 = new Set<string>();
    return Array.from({ length: count }, (_, index) => {
        let name = `${按种子取项(surnames, seed, index * 3)}${按种子取项(givenNames, seed, index * 5 + 1)}`;
        // 金字塔名录人变多后，同一姓氏/名字池容易撞名：按种子往后错位重取，保证同门不重名。
        for (let offset = 1; offset <= 12 && 已用同门名.has(`#${normalizeNpcNameKey(name)}`); offset += 1) {
            name = `${按种子取项(surnames, seed, index * 3 + offset)}${按种子取项(givenNames, seed, index * 5 + 1 + offset * 2)}`;
        }
        // 兜底1：随机生成的同门若与主角同名，直接跳过，避免主角被当作 NPC 进入社交/门派成员。
        // 兜底2：命中男性/中性模板姓名黑名单（如"林砚舟"）也跳过，避免开局同门反复撞同一批模板名。
        if (playerKey && normalizeNpcNameKey(name) === playerKey) return null;
        if (候选名命中模板黑名单(name)) return null;
        已用同门名.add(`#${normalizeNpcNameKey(name)}`);
        const identity = 是否按角色池随机
            ? 按种子取项(roles, seed, index * 7 + 2)
            : roles[Math.min(index, roles.length - 1)];

        const duty = isApocalypse
            ? 按种子取项(['物资清点', '外围巡逻', '伤员照护', '路线侦察', '设备维护', '夜间值守'], seed, index)
            : isInfinite
                ? 按种子取项(['主神任务复盘', '奖励点规划', '支线线索记录', '恐怖片情报整理', '武器维护', '新人心理稳定'], seed, index)
            : isModern
                ? 按种子取项(['客户沟通', '现场协调', '资料整理', '技术支持', '外勤跑动', '资源对接'], seed, index)
                : isFantasy
                    ? 按种子取项(['委托登记', '营地补给', '遗迹调查', '魔物警戒', '药剂整理', '路线护送'], seed, index)
                : 按种子取项(['外务传令', '照看新弟子', '巡守山门', '整理典籍', '采办物资', '维持门规'], seed, index);
    // 直接按题材现算境界配置，不依赖全局 _当前境界配置：后者由 useGame 的 useEffect 异步设置，
    // 开局同步生成同门时可能尚未就绪，会导致全部 NPC 兜底成"初境"（映射表里根本不存在的境界）。
    const realmCfg = 获取当前境界配置() || 获取境界配置(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile);
    const 取境界种子项 = (种子偏移: number) => {
        const levels = realmCfg?.levelNames;
        if (levels && levels.length >= 4) {
            const indices = [0, Math.floor(levels.length * 0.15), Math.floor(levels.length * 0.3), Math.floor(levels.length * 0.05)];
            return 按种子取项(indices.map(i => levels[Math.min(i, levels.length - 1)]), seed, 种子偏移);
        }
        // 兜底也不再用"初境"：现算题材配置的首个境界名（仙侠→炼气一层、武侠→开脉境一重等）。
        const fallbackLevels = 获取境界配置(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile)?.levelNames;
        return (Array.isArray(fallbackLevels) && fallbackLevels.length > 0) ? fallbackLevels[0] : '初境';
    };
    return {
        id: `sect_member_opening_${生成稳定哈希(`${sectName}|${name}|${index}`).toString(36)}`,
        姓名: name,
        性别: 按性别比例取性别(genderRatio, seed, index),
        年龄: identity.includes('执事') || identity.includes('掌事') ? 34 + (seed + index) % 18 : 16 + (seed + index) % 12,
        境界: 取境界种子项(index),
        身份: identity,
            简介: `${sectName}${identity}，负责${duty}。`
        };
    }).filter(Boolean) as 详细门派结构['重要成员'];
};

const 题材资料库是否违和 = (items: any[], organizationKind: 组织题材): boolean => {
    if (!Array.isArray(items) || items.length === 0) return false;
    // 由聚宝阁迁入的秘籍带「迁自兑换列表」标记：它们本来就是玩家存档里的条目，
    // 拿去判违和会让组织/营地题材在第二次规范化时把整座藏经阁换成默认库（CodeRabbit 反馈）。
    const 判定对象 = items.filter((item) => item?.迁自兑换列表 !== true);
    if (判定对象.length === 0) return false;
    const text = JSON.stringify(判定对象);
    if (organizationKind === '营地') {
        return /藏经阁|功法|心法|身法|剑法|刀法|拳谱|掌法|弟子|宗门|门派|吐纳|丹田|内功|轻功/u.test(text);
    }
    if (organizationKind === '组织') {
        return /藏经阁|功法|心法|身法|剑法|刀法|拳谱|掌法|弟子|宗门|门派|吐纳|丹田|内功|轻功/u.test(text);
    }
    return false;
};

const 按人数平衡分布 = (total: number, entries: Array<[string, number]>): Record<string, number> => {
    const safeTotal = Math.max(0, Math.floor(total));
    if (safeTotal <= 0) return {};
    const result: Record<string, number> = {};
    let used = 0;
    entries.forEach(([key, value]) => {
        const count = Math.max(0, Math.floor(value));
        result[key] = count;
        used += count;
    });
    const diff = safeTotal - used;
    if (diff !== 0 && entries.length > 0) {
        const target = entries[0][0];
        result[target] = Math.max(0, (result[target] || 0) + diff);
    }
    return result;
};

const 创建开局门派种子数据 = (
    charData: 角色数据结构,
    openingConfig?: OpeningConfig
) => {
    const sectName = 生成开局门派名称(charData, openingConfig);
    // 开局随机种子要混进来：旧版只按「门派名|姓名|出身」算 seed，同一角色档每局宗旨、
    // 人数、资金、戒律全部固定（玩家反馈「宗旨一直没变过」）。
    const 开局随机种子 = typeof openingConfig?.开局随机种子 === 'number' && Number.isFinite(openingConfig.开局随机种子)
        ? Math.trunc(openingConfig.开局随机种子)
        : '';
    const seed = 生成稳定哈希(`${sectName}|${取文本(charData?.姓名)}|${取文本((charData as any)?.出身背景?.名称)}|${开局随机种子}`);
    const isXianxia = 是仙侠宗门题材(openingConfig);
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig);
    const isFantasy = 是西幻题材(openingConfig);
    const total = isInfinite ? 2 + (seed % 3) : 36 + (seed % 185);
    const funds = 1800 + (seed % 9000);
    const material = 420 + (seed % 1800);
    const build = 220 + (seed % 720);
    const ideals = isApocalypse
        ? ['隔离优先，物资登记，结伴行动', '守住净水、药品与撤离路线', '不隐瞒伤情，不制造无谓噪音', '互保夜巡，遇险先救活人']
        : isInfinite
            ? ['任务优先，情报共享，奖励点透明', '新人互保，支线谨慎，回归结算不隐瞒', '兑换先活命，团战先保队形', '恐惧可说谎，主神规则不可赌']
        : isModern
            ? ['守约履责，信息透明，互相兜底', '按合同做事，按人情留余地', '问题不过夜，资源要留痕', '把事情办成，也把人照顾到']
            : isXianxia
                ? ['守正炼心，护持一方灵脉', '以剑问道，以戒束身', '扶危济困，斩妖护民', '内修清明，外守山河',
                    '不争一时长短，只求道统不绝', '以丹火济世，以符箓镇邪', '藏锋守拙，厚积薄发',
                    '广开山门，有教无类', '以阵法守山，以剑心问道', '宁可慢修，不可妄进']
                : isFantasy
                    ? ['守护委托契约，尊重公会誓约', '不欺弱旅，不私吞战利品', '调查优先，撤离有序', '同伴互保，风险明示']
                    : ['扶危济困，守信重义', '以武立身，以义束众', '护商路，平乡难，重同门', '练武不欺弱，行事有担当'];
    return {
        sectName,
        seed,
        total,
        funds,
        material,
        build,
        intro: isApocalypse
            ? `${sectName}${按种子取项(['占据旧商场侧翼', '守着一处净水点', '依托临时车队转移', '靠近封锁线边缘'], seed, 5)}，行动准则是${按种子取项(ideals, seed, 9)}。`
            : isInfinite
                ? `${sectName}${按种子取项(['刚结束上一场恐怖片任务', '在主神空间队伍房间休整', '围绕第一次团战风险重整分工', '正在核对支线剧情和奖励点账目'], seed, 5)}，小队准则是${按种子取项(ideals, seed, 9)}。`
            : isModern
                ? `${sectName}${按种子取项(['扎根城市街区', '围绕一个长期项目运转', '由熟人和合作方维系', '近来事务压力上升'], seed, 5)}，行事准则是${按种子取项(ideals, seed, 9)}。`
                : isFantasy
                    ? `${sectName}${按种子取项(['立在边境城镇', '承接王国与民间委托', '靠近旧遗迹道路', '由冒险者互助扩张而来'], seed, 5)}，行事准则是${按种子取项(ideals, seed, 9)}。`
                : `${sectName}${按种子取项(['立于山城要道', '据守旧岭山门', '传承数代', '近年声势渐起'], seed, 5)}，宗旨是${按种子取项(ideals, seed, 9)}。`,
        rules: isApocalypse
            ? ['伤情与感染风险必须登记', 按种子取项(['外出搜刮必须结伴', '夜间噪音严格管控', '药品弹药统一记录'], seed, 13), '路线、哨位和物资点不得私自泄露']
            : isInfinite
                ? ['主神任务情报必须共享', 按种子取项(['奖励点和支线剧情必须登记', '新人不得单独进入未知剧情点', '兑换强化必须说明风险'], seed, 13), '团战、污染和附身风险不得隐瞒']
            : isModern
                ? ['合作事项必须留痕', 按种子取项(['外勤风险要提前报备', '客户与邻里关系不得私自激化', '资金和资料流向必须清楚'], seed, 13), '成员隐私和关键资料不得外泄']
                : isFantasy
                    ? ['委托收益必须登记', 按种子取项(['遗迹探索不得单独行动', '魔物情报要及时共享', '战利品按契约分配'], seed, 13), '公会声望和通行凭证不得私卖']
                : [
                    '不可同门相残',
                    按种子取项(['任务所得须如实登记', '外出历练须回报见闻', '不得借门派名义欺压百姓'], seed, 13),
                    '藏经阁典籍不得私自外传'
                ],
        organizationKind: isApocalypse ? '营地' : isInfinite ? '轮回小队' : (isModern || isFantasy) ? '组织' : isXianxia ? '宗门' : '门派'
    };
};

const 推导门派规模数据 = (source: any, displayName: string) => {
    const organizationKind = 推导组织语义(source);
    const isApocalypse = organizationKind === '营地';
    const isInfinite = organizationKind === '轮回小队';
    const isModern = organizationKind === '组织';
    const sourceMembers = Array.isArray(source?.重要成员)
        ? source.重要成员
        : Array.isArray(source?.成员列表)
            ? source.成员列表
            : Array.isArray(source?.队员列表)
                ? source.队员列表
                : [];
    const resources = source?.资源 && typeof source.资源 === 'object' && !Array.isArray(source.资源) ? source.资源 : {};
    const rawTotal = 取数字(source?.弟子总数 ?? source?.成员总数 ?? source?.门人总数 ?? source?.人数, 0);
    const importantCount = sourceMembers.length;
    const total = isInfinite
        ? Math.max(1, importantCount || (rawTotal > 0 && rawTotal <= 12 ? rawTotal : 0))
        : Math.max(rawTotal, importantCount);
    const funds = 取数字(source?.门派资金 ?? source?.资金 ?? resources?.奖励点 ?? resources?.资金, isInfinite ? 0 : 1200);
    const material = 取数字(source?.门派物资 ?? source?.物资 ?? resources?.物资, 350);
    const build = 取数字(source?.建设度 ?? source?.建设 ?? resources?.建设, 180);
    const score = total * 2 + Math.floor(funds / 500) + Math.floor(material / 80) + Math.floor(build / 50);
    const rawLevel = 含幕后生成占位文本(source?.门派等级) ? '' : 取文本(source?.门派等级);
    const rawScale = 含幕后生成占位文本(source?.门派规模) ? '' : 取文本(source?.门派规模);
    const rawWealth = 含幕后生成占位文本(source?.财富评级) ? '' : 取文本(source?.财富评级);
    const level = rawLevel
        || (isApocalypse
            ? (score >= 120 ? '大型安全区' : score >= 70 ? '稳定营地' : score >= 35 ? '小型据点' : score >= 12 ? '临时营地' : '求生小队')
            : isInfinite
                ? (total >= 9 ? '精英轮回队' : total >= 5 ? '稳定轮回队' : total >= 3 ? '新人轮回队' : '临时轮回小队')
            : isModern
                ? (score >= 120 ? '成熟组织' : score >= 70 ? '稳定团队' : score >= 35 ? '小型团队' : score >= 12 ? '临时项目组' : '个人协作点')
                : (score >= 120 ? '一流大派' : score >= 70 ? '二流门派' : score >= 35 ? '三流门派' : score >= 12 ? '地方小派' : '草创门派'));
    const scale = rawScale
        || (isApocalypse
            ? (total >= 500 ? '大型安全区' : total >= 120 ? '中型营地' : total >= 30 ? '小型营地' : '临时小队')
            : isInfinite
                ? (total >= 9 ? '大型轮回队' : total >= 5 ? '标准小队' : total >= 3 ? '小型轮回小队' : '双人小队')
            : isModern
                ? (total >= 500 ? '集团级组织' : total >= 120 ? '中型组织' : total >= 30 ? '小型组织' : '小团队')
                : (total >= 500 ? '大宗门' : total >= 120 ? '中型门派' : total >= 30 ? '小型门派' : '草创小门'));
    const wealth = rawWealth
        || (isApocalypse
            ? (funds >= 30000 ? '补给充足' : funds >= 10000 ? '库存稳定' : funds >= 2500 ? '勉强周转' : '严重短缺')
            : isInfinite
                ? (funds >= 30000 ? '奖励点充足' : funds >= 10000 ? '兑换储备稳定' : funds >= 2500 ? '点数紧张' : '资源见底')
            : isModern
                ? (funds >= 30000 ? '现金流充足' : funds >= 10000 ? '运转稳定' : funds >= 2500 ? '预算有限' : '资金紧张')
                : (funds >= 30000 ? '富甲一方' : funds >= 10000 ? '殷实' : funds >= 2500 ? '尚可' : '拮据'));
    const rawDistribution = source?.战力分布 && typeof source.战力分布 === 'object' && !Array.isArray(source.战力分布)
        ? source.战力分布
        : {};
    const stipend = source?.月俸规则 && typeof source.月俸规则 === 'object' && !Array.isArray(source.月俸规则)
        ? source.月俸规则
        : {};
    return {
        门派等级: level,
        门派规模: scale,
        弟子总数: total,
        战力分布: rawDistribution,
        财富评级: wealth,
        月俸规则: {
            基础俸禄: 取数字(stipend?.基础俸禄, level.includes('一流') ? 36 : level.includes('二流') ? 26 : level.includes('三流') ? 18 : 12),
            贡献系数: 取数字(stipend?.贡献系数, 0.02),
            规模系数: 取数字(stipend?.规模系数, total >= 500 ? 0.06 : total >= 120 ? 0.04 : 0.02),
            发放说明: 取文本(stipend?.发放说明, isApocalypse
                ? `${displayName}按贡献、岗位、风险和库存情况分配口粮、药品、弹药、燃油或通行资源。`
                : isInfinite
                    ? `${displayName}按主神任务贡献、支线剧情、队伍分工和回归结算分配奖励点、兑换权限或补给额度。`
                : isModern
                    ? `${displayName}按岗位、贡献、项目预算和合作关系结算工资、补贴、分成或资源支持。`
                    : `${displayName}按月根据职位、累计贡献、贡献等级、门派规模与财富状况发放俸禄。`)
        },
        上次俸禄月份: 取文本(source?.上次俸禄月份)
    };
};

export const 创建开局门派状态 = (
    charData: 角色数据结构,
    openingConfig?: OpeningConfig
): 详细门派结构 => {
    const shouldCreateSect = 开局配置允许生成组织(openingConfig);
    if (!shouldCreateSect) return 创建空门派状态();

    const seedData = 创建开局门派种子数据(charData, openingConfig);
    const baseName = seedData.sectName;
    const contribution = Math.max(0, 取数字(charData?.门派贡献, 0));
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig) || 是西幻题材(openingConfig);
    const sourceRank = 取文本((charData as any)?.门派职位);
    const playerRank = isApocalypse
        ? (是否无门派标识(sourceRank) ? '营地成员' : sourceRank)
        : isInfinite
            ? (是否无门派标识(sourceRank) ? '新人' : sourceRank)
        : isModern
            ? (是否无门派标识(sourceRank) ? '成员' : sourceRank)
            : 补全门派职位(charData, contribution, '外门弟子');
    const playerMember = 创建玩家门派成员简报(charData, baseName, playerRank, openingConfig);
    const normalized = 规范化门派状态({
        ID: baseName,
        名称: baseName,
        玩家职位: playerRank,
        玩家贡献: contribution,
        累计贡献: contribution,
        简介: seedData.intro,
        门规: seedData.rules,
        门派资金: seedData.funds,
        门派物资: seedData.material,
        建设度: seedData.build,
        组织语义: seedData.organizationKind,
        弟子总数: seedData.total,
        兑换列表: 创建默认兑换列表(baseName, openingConfig),
        藏经阁列表: 创建默认藏经阁列表(baseName, openingConfig),
        任务列表: [],
        重要成员: 合并玩家到重要成员(创建默认同门名录(baseName, openingConfig, charData?.姓名), playerMember)
    }, 获取境界配置(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile));
    return normalized;
};

export const 规范化门派状态 = (raw?: any, realmConfig?: { levelNames?: string[] }): 详细门派结构 => {
    const base = 创建空门派状态();
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const organizationKind = 推导组织语义(source);
    const isApocalypseOrganization = organizationKind === '营地';
    const isInfiniteOrganization = organizationKind === '轮回小队';
    const isModernOrganization = organizationKind === '组织';
    const sourceId = 取首个已定义值(source, ['ID', 'id', 'Id', '组织ID', '门派ID']);
    const sourceName = 取首个已定义值(source, ['名称', 'name', 'Name', '组织名称', '门派名称']);
    const sourcePlayerRank = 取首个已定义值(source, ['玩家职位', '门派职位', '职位', '身份', 'rank']);
    const id = 取文本(sourceId, base.ID);
    const 原始名称 = 取文本(sourceName, base.名称);
    // AI 常把宗旨句子截断当门派名（真实局「学与旧交会」）：不合专名规范就派生成稳定专名。
    // 只对武侠/仙侠的宗门门派校验（推导组织语义对未显式标注的武侠门派返回 ''）——
    // 无限流「第七轮回小队」、末日营地、现代公司有自己的命名习惯，不能套用古风专名校验。
    const 是武侠类组织 = !isApocalypseOrganization && !isInfiniteOrganization && !isModernOrganization;
    const name = (!是武侠类组织 || 是否无门派标识(原始名称) || 是合法组织专名(原始名称))
        ? 原始名称
        : 派生合法组织专名(原始名称);
    const playerRankSource = 取文本(sourcePlayerRank, base.玩家职位);
    const idInactive = sourceId !== undefined && 是否无门派标识(id);
    const nameInactive = sourceName !== undefined && 是否无门派标识(name);
    const playerRankInactive = sourcePlayerRank !== undefined && 是否无门派标识(playerRankSource);
    const hasActiveId = sourceId !== undefined && !是否无门派标识(id);
    const hasActiveName = sourceName !== undefined && !是否无门派标识(name) && name !== base.名称;
    const hasActiveRank = sourcePlayerRank !== undefined && !是否无门派标识(playerRankSource);
    const hasExplicitInactiveMarker = (
        idInactive
        || (nameInactive && !hasActiveId && !hasActiveRank)
        || (playerRankInactive && !hasActiveId && !hasActiveName)
    );
    const hasActiveMarker = hasActiveId || hasActiveName || hasActiveRank;
    const isActiveSect = hasActiveMarker && !hasExplicitInactiveMarker;
    if (!isActiveSect) return base;
    const displayName = isActiveSect && name === base.名称 ? (id === 'none' ? '青云山庄' : id) : name;
    const 需替换脏门派名 = Boolean(
        原始名称
        && displayName
        && 原始名称 !== displayName
        && !是否无门派标识(原始名称)
        && 原始名称.length >= 2
    );
    const 替换门派脏名引用 = (text: string): string => {
        if (!text) return text;
        let next = 需替换脏门派名 ? text.split(原始名称).join(displayName) : text;
        if (是武侠类组织 && displayName && !是否无门派标识(displayName)) {
            next = next.replace(
                /^([\u4e00-\u9fa5]{2,8}?)(?=(?:立于山城要道|据守旧岭山门|传承数代|近年声势渐起)，宗旨是)/u,
                (m) => (是合法组织专名(m) ? m : displayName)
            );
            next = next.replace(
                /^([\u4e00-\u9fa5]{2,8}?)(?=(?:掌门|副掌门|长老|掌事师叔|外务执事|藏经阁值守|内门师兄|内门师姐|内门弟子|外门弟子|杂役弟子|当前门派成员)[，,])/u,
                (m) => (是合法组织专名(m) ? m : displayName)
            );
        }
        return next;
    };
    const rawExchange = Array.isArray(source?.兑换列表)
        ? source.兑换列表
        : Array.isArray(source?.商城)
            ? source.商城
            : Array.isArray(source?.团队商城)
                ? source.团队商城
                : [];
    const { 商品: sourceExchange, 秘籍: sourceManuals } = 拆分秘籍类兑换条目(rawExchange);
    const sourceLibrary = Array.isArray(source?.藏经阁列表)
        ? source.藏经阁列表
        : Array.isArray(source?.能力库)
            ? source.能力库
            : Array.isArray(source?.技能库)
                ? source.技能库
                : [];
    const sourceMembers = Array.isArray(source?.重要成员)
        ? source.重要成员
        : Array.isArray(source?.成员列表)
            ? source.成员列表
            : Array.isArray(source?.队员列表)
                ? source.队员列表
                : [];
    const playerContribution = 取数字(source?.玩家贡献 ?? source?.贡献 ?? source?.门派贡献 ?? source?.奖励点, base.玩家贡献);
    const totalContribution = Math.max(
        playerContribution,
        取数字(source?.累计贡献 ?? source?.历史贡献 ?? source?.累计生成贡献, playerContribution)
    );
    const playerRank = 补全门派职位(source, totalContribution, isActiveSect ? '杂役弟子' : base.玩家职位);
    const scaleData = 推导门派规模数据(source, displayName);
    const defaultLibraryConfig = isApocalypseOrganization
        ? ({ 题材模式: '末日丧尸' } as OpeningConfig)
        : isInfiniteOrganization
            ? ({ 题材模式: '无限流' } as OpeningConfig)
        : isModernOrganization
            ? ({ 题材模式: '现代都市' } as OpeningConfig)
            : organizationKind === '宗门'
                ? ({ 题材模式: '仙侠' } as OpeningConfig)
                : undefined;
    const rawLibrary = sourceLibrary;
    const shouldReplaceLibrary = 题材资料库是否违和(rawLibrary, organizationKind);
    const sourceIntro = 替换门派脏名引用(取文本(source?.简介 || source?.描述 || source?.intro));
    const safeIntro = sourceIntro && !含幕后生成占位文本(sourceIntro)
        ? sourceIntro
        : isApocalypseOrganization
            ? `${displayName}在灾后维持一处可承接的幸存者关系网，围绕补给、巡逻、救援、隔离和路线选择运转。`
            : isInfiniteOrganization
                ? `${displayName}在主神空间中维持一支轮回者小队，围绕任务情报、奖励点、支线剧情、兑换强化和回归结算运转。`
            : isModernOrganization
                ? `${displayName}在现代城市中维持一组可承接的现实关系，围绕工作、合作、资源、人情和城市事务运转。`
                : `${displayName}立足一方，门中事务围绕修行、贡献、同门互助与外务历练展开。`;
    const safeRules = Array.isArray(source?.门规) && source.门规.length > 0
        ? source.门规.map((item: any) => 替换门派脏名引用(取文本(item))).filter((item: string) => item && !含幕后生成占位文本(item))
        : [];
    const safeTasks = Array.isArray(source?.任务列表)
        ? source.任务列表
            .filter((item: any) => !含幕后生成占位文本(item?.标题) && !含幕后生成占位文本(item?.描述))
            .map((item: any) => (
                item && typeof item === 'object'
                    ? {
                        ...item,
                        ...(typeof item.标题 === 'string' ? { 标题: 替换门派脏名引用(item.标题) } : {}),
                        ...(typeof item.描述 === 'string' ? { 描述: 替换门派脏名引用(item.描述) } : {}),
                    }
                    : item
            ))
        : [];
    const normalizedMembers = isActiveSect
        ? 补齐门派重要成员(sourceMembers, { sectName: displayName, organizationKind, realmConfig }).map((mem: any) => (
            mem && typeof mem === 'object'
                ? {
                    ...mem,
                    ...(typeof mem.简介 === 'string' ? { 简介: 替换门派脏名引用(mem.简介) } : {}),
                    ...(typeof mem.身份 === 'string' ? { 身份: 替换门派脏名引用(mem.身份) } : {}),
                }
                : mem
        ))
        : [];
    return {
        ID: id,
        名称: displayName,
        组织语义: organizationKind || undefined,
        简介: isActiveSect ? safeIntro : base.简介,
        门规: safeRules.length > 0
            ? safeRules
            : (isActiveSect
                ? isApocalypseOrganization
                    ? ['伤情与感染风险必须登记', '外出搜刮必须结伴', '路线、哨位和物资点不得私自泄露']
                    : isInfiniteOrganization
                        ? ['主神任务情报必须共享', '奖励点和支线剧情必须登记', '团战、污染和附身风险不得隐瞒']
                    : isModernOrganization
                        ? ['合作事项必须留痕', '资金和资料流向必须清楚', '成员隐私和关键资料不得外泄']
                        : ['不可同门相残', '任务所得须如实登记', '藏经阁典籍不得私自外传']
                : []),
        门派资金: 取数字(source?.门派资金 ?? source?.资金 ?? source?.资源?.奖励点 ?? source?.资源?.资金, isActiveSect ? 1200 : base.门派资金),
        门派物资: 取数字(source?.门派物资 ?? source?.物资 ?? source?.资源?.物资, isActiveSect ? 350 : base.门派物资),
        建设度: 取数字(source?.建设度 ?? source?.建设 ?? source?.资源?.建设, isActiveSect ? 180 : base.建设度),
        ...scaleData,
        玩家职位: playerRank,
        玩家贡献: playerContribution,
        累计贡献: totalContribution,
        任务列表: safeTasks,
        兑换列表: isActiveSect ? 规范化兑换列表(sourceExchange, displayName, defaultLibraryConfig) : [],
        藏经阁列表: (() => {
            const 基础库 = sourceLibrary.length > 0
                ? (shouldReplaceLibrary ? 创建默认藏经阁列表(displayName, defaultLibraryConfig) : sourceLibrary)
                : (isActiveSect ? 创建默认藏经阁列表(displayName, defaultLibraryConfig) : []);
            if (!isActiveSect && 基础库.length === 0) return [];
            return 合并藏经条目(基础库, 秘籍条目转藏经条目(sourceManuals, displayName));
        })(),
        重要成员: normalizedMembers
    };
};

export const 保护开局生成门派状态 = <T extends { 玩家门派?: any; 角色?: any }>(
    nextState: T,
    baseState: { 玩家门派?: any; 角色?: any },
    openingConfig?: OpeningConfig
): T => {
    const baseSect = 规范化门派状态(baseState?.玩家门派);
    const nextSect = 规范化门派状态(nextState?.玩家门派);
    const shouldKeepGeneratedSect = 开局配置允许生成组织(openingConfig)
        && !是否无门派标识(baseSect.ID)
        && 是否无门派标识(nextSect.ID);
    if (!shouldKeepGeneratedSect) return nextState;

    const nextRole = nextState?.角色 && typeof nextState.角色 === 'object'
        ? {
            ...nextState.角色,
            所属门派ID: baseSect.ID,
            门派职位: baseSect.玩家职位,
            门派贡献: Math.max(
                取数字(nextState.角色?.门派贡献),
                取数字(baseSect.玩家贡献),
                取数字(baseSect.累计贡献)
            )
        }
        : nextState?.角色;

    return {
        ...nextState,
        玩家门派: baseSect,
        角色: nextRole
    };
};

const 默认开局时间 = '1:01:01:00:00';
const 规范化开场开局时间 = (value?: string): string => normalizeCanonicalGameTime(value || '') || 默认开局时间;

export const 创建开场空白环境 = (startTime = 默认开局时间): 环境信息结构 => ({
    时间: 规范化开场开局时间(startTime),
    大地点: '',
    中地点: '',
    小地点: '',
    具体地点: '',
    节日: null,
    天气: { 天气: '', 结束日期: 规范化开场开局时间(startTime) },
    环境变量: []
});

const 规范化地点归属 = (raw?: any) => ({
    大地点: 取文本(raw?.大地点),
    中地点: 取文本(raw?.中地点),
    小地点: 取文本(raw?.小地点)
});

export const 创建开场空白世界 = (): 世界数据结构 => ({
    活跃NPC列表: [],
    待执行事件: [],
    进行中事件: [],
    已结算事件: [],
    世界镜头规划: [],
    江湖史册: [],
    地图: [],
    建筑: [],
    地图层级: [],
    地图建筑: [],
    地图道路: [],
    地图人物: [],
    势力列表: [],
    势力互动历史: [],
     拍卖行待投放物品: [],
     性别比例: undefined
 });

export const 是否有效地图层级节点 = (value: unknown): value is Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const node = value as Record<string, unknown>;
    return [node.ID, node.名称, node.层级].some(
        (field) => typeof field === 'string' && field.trim().length > 0
    );
};

export const 规范化世界状态 = (raw?: any): 世界数据结构 => {
    const world = raw && typeof raw === 'object' ? raw : {};
    const normalizedWorld: 世界数据结构 = {
        ...(world.场所交易账本 && typeof world.场所交易账本 === 'object'
            ? { 场所交易账本: Object.fromEntries(Object.entries(world.场所交易账本).filter(([, ledger]: [string, any]) =>
                ledger && Number.isSafeInteger(ledger.余额) && ledger.余额 >= 0 && Array.isArray(ledger.库存))) }
            : {}),
        活跃NPC列表: Array.isArray(world?.活跃NPC列表)
            ? world.活跃NPC列表
                .map((item: any) => ({
                    姓名: 取文本(item?.姓名),
                    所属势力: 取文本(item?.所属势力),
                    当前位置: 取文本(item?.当前位置),
                    位置路径: 取文本(item?.位置路径),
                    当前状态: 取文本(item?.当前状态),
                    当前行动: 取文本(item?.当前行动),
                    行动开始时间: 取文本(item?.行动开始时间),
                    行动结束时间: 取文本(item?.行动结束时间)
                }))
                .filter((item) => item.姓名 || item.当前状态 || item.当前行动)
            : [],
        待执行事件: Array.isArray(world?.待执行事件)
            ? world.待执行事件
                .map((item: any) => ({
                    事件名: 取文本(item?.事件名),
                    类型: 取文本(item?.类型),
                    事件说明: 取文本(item?.事件说明),
                    计划执行时间: 取文本(item?.计划执行时间),
                    最早执行时间: 取文本(item?.最早执行时间),
                    最晚执行时间: 取文本(item?.最晚执行时间),
                    前置条件: 取字符串数组(item?.前置条件),
                    触发条件: 取字符串数组(item?.触发条件),
                    阻断条件: 取字符串数组(item?.阻断条件),
                    执行后影响: 取字符串数组(item?.执行后影响),
                    错过后影响: 取字符串数组(item?.错过后影响),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联势力: 取字符串数组(item?.关联势力),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    当前状态: 取文本(item?.当前状态),
                    主角参与度: 规范化主角参与度(item?.主角参与度),
                    触发距离: 规范化触发距离(item?.触发距离, 规范化主角参与度(item?.主角参与度)),
                    关系强度: typeof item?.关系强度 === 'number' && Number.isFinite(item.关系强度) ? Math.max(0, Math.min(1, item.关系强度)) : undefined
                }))
                .filter((item) => item.事件名 || item.事件说明)
            : [],
        进行中事件: Array.isArray(world?.进行中事件)
            ? world.进行中事件
                .map((item: any) => ({
                    事件名: 取文本(item?.事件名),
                    类型: 取文本(item?.类型),
                    事件说明: 取文本(item?.事件说明),
                    开始时间: 取文本(item?.开始时间),
                    预计结束时间: 取文本(item?.预计结束时间),
                    当前进展: 取文本(item?.当前进展),
                    已产生影响: 取字符串数组(item?.已产生影响),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联势力: 取字符串数组(item?.关联势力),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    主角参与度: 规范化主角参与度(item?.主角参与度),
                    触发距离: 规范化触发距离(item?.触发距离, 规范化主角参与度(item?.主角参与度)),
                    关系强度: typeof item?.关系强度 === 'number' && Number.isFinite(item.关系强度) ? Math.max(0, Math.min(1, item.关系强度)) : undefined
                }))
                .filter((item) => item.事件名 || item.事件说明)
            : [],
        已结算事件: Array.isArray(world?.已结算事件)
            ? world.已结算事件
                .map((item: any) => ({
                    事件名: 取文本(item?.事件名),
                    类型: 取文本(item?.类型),
                    事件说明: 取文本(item?.事件说明),
                    结算时间: 取文本(item?.结算时间),
                    事件结果: 取字符串数组(item?.事件结果),
                    长期影响: 取字符串数组(item?.长期影响),
                    是否进入史册: 取布尔(item?.是否进入史册),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联势力: 取字符串数组(item?.关联势力),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    主角参与度: typeof item?.主角参与度 === 'number' && Number.isFinite(item.主角参与度) ? Math.max(0, Math.min(1, item.主角参与度)) : undefined
                }))
                .filter((item) => item.事件名 || item.事件说明)
            : [],
        世界镜头规划: Array.isArray(world?.世界镜头规划)
            ? world.世界镜头规划
                .map((item: any) => ({
                    镜头标题: 取文本(item?.镜头标题),
                    镜头内容: 取文本(item?.镜头内容),
                    触发时间: 取文本(item?.触发时间),
                    触发条件: 取字符串数组(item?.触发条件),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    沉淀内容: 取字符串数组(item?.沉淀内容),
                    当前状态: 取文本(item?.当前状态),
                    主角参与度: typeof item?.主角参与度 === 'number' && Number.isFinite(item.主角参与度) ? Math.max(0, Math.min(1, item.主角参与度)) : undefined,
                    触发距离: 规范化触发距离(item?.触发距离, typeof item?.主角参与度 === 'number' && Number.isFinite(item.主角参与度) ? Math.max(0, Math.min(1, item.主角参与度)) : 0)
                }))
                .filter((item) => item.镜头标题 || item.镜头内容)
            : [],
        江湖史册: Array.isArray(world?.江湖史册)
            ? world.江湖史册
                .map((item: any) => ({
                    标题: 取文本(item?.标题),
                    归档时间: 取文本(item?.归档时间),
                    归档内容: 取字符串数组(item?.归档内容),
                    长期影响: 取字符串数组(item?.长期影响),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联势力: 取字符串数组(item?.关联势力),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分歧线: 取字符串数组(item?.关联分歧线)
                }))
                .filter((item) => item.标题 || item.归档内容.length > 0)
            : [],
        地图: Array.isArray(world?.地图)
            ? world.地图
                .map((item: any) => ({
                    名称: 取文本(item?.名称),
                    坐标: 取文本(item?.坐标),
                    描述: 取文本(item?.描述),
                    归属: 规范化地点归属(item?.归属),
                    内部建筑: 取字符串数组(item?.内部建筑)
                }))
                .filter((item) => item.名称 || item.描述)
            : [],
        建筑: Array.isArray(world?.建筑)
            ? world.建筑
                .map((item: any) => ({
                    名称: 取文本(item?.名称),
                    描述: 取文本(item?.描述),
                    归属: 规范化地点归属(item?.归属)
                }))
                .filter((item) => item.名称 || item.描述)
            : [],
        // 老存档里也存在「中州大地的」这类把连接词写进地名的数据，加载时统一清洗一次。
        // 注意：子节点的父级ID 可能是父节点旧名称，父节点改名后必须同步改写，否则会断链。
        地图层级: (() => {
            const layers = Array.isArray(world?.地图层级)
                ? world.地图层级.filter(是否有效地图层级节点)
                : [];
            const cleaned = layers.map((layer: any) => {
                const 清洗后名称 = 清洗地图地点名称(layer?.名称) || 取文本(layer?.名称);
                // 名称没变就保留原对象，避免无谓复制破坏引用（老存档诊断依赖它）
                return 清洗后名称 === layer?.名称 ? layer : { ...layer, 名称: 清洗后名称 };
            });
            // 老存档的子节点可能用「父节点名称」当父级ID。父节点一旦被清洗改名，
            // 这些引用就会断链（地图提示词树与连续地图都会把子节点当成根节点）。
            const 旧名到新引用 = new Map<string, string>();
            layers.forEach((layer: any, index: number) => {
                const 旧名 = 取文本(layer?.名称);
                const 新节点 = cleaned[index];
                if (旧名 && 旧名 !== 新节点?.名称) {
                    旧名到新引用.set(旧名, 取文本(新节点?.ID) || 取文本(新节点?.名称) || 旧名);
                }
            });
            if (旧名到新引用.size === 0) return cleaned;
            return cleaned.map((layer: any) => {
                const 新引用 = 旧名到新引用.get(取文本(layer?.父级ID));
                return 新引用 ? { ...layer, 父级ID: 新引用 } : layer;
            });
        })(),
        地图建筑: Array.isArray(world?.地图建筑) ? world.地图建筑 : [],
        地图道路: Array.isArray(world?.地图道路) ? world.地图道路 : [],
        地图人物: Array.isArray(world?.地图人物) ? world.地图人物 : [],
        // 势力系统：标准化处理，确保每个势力项结构完整
        势力列表: 标准化势力列表(world?.势力列表),
        势力互动历史: Array.isArray(world?.势力互动历史) ? world.势力互动历史 : [],
        拍卖行待投放物品: Array.isArray(world?.拍卖行待投放物品) ? world.拍卖行待投放物品 : [],
        性别比例: 规范化性别比例(world?.性别比例)
    };

    // 不再调用补齐——旧坐标系统已废弃，新地图系统不需要空间坐标补全
    return normalizedWorld;
};

export const 创建开场空白战斗 = (): 战斗状态结构 => ({
    是否战斗中: false,
    敌方: []
});

const 读取敌方境界阶位 = (enemy: any): number => {
    const text = [enemy?.境界, enemy?.简介, enemy?.名字].map((value) => 取文本(value)).join(' ');
    return 获取境界层级(text, 获取当前境界配置());
};

const 规范化敌方基础属性 = (rawEnemy: any) => {
    const rank = 读取敌方境界阶位(rawEnemy);
    const text = [rawEnemy?.名字, rawEnemy?.境界, rawEnemy?.简介, ...(Array.isArray(rawEnemy?.技能) ? rawEnemy.技能 : [])].map((value) => 取文本(value)).join(' ');
    const realmLevel = Math.max(1, Math.ceil(取数字(rawEnemy?.境界层级, rank)), rank);
    const attrs = 归一化六维到境界预算(rawEnemy, {
        境界层级: realmLevel,
        偏向权重: {
            力量: /刀|斧|锤|拳|猛|力/.test(text) ? 3 : 0,
            敏捷: /剑|刺|影|弓|暗器|快/.test(text) ? 3 : 0,
            体质: /盾|甲|体|横练|护/.test(text) ? 3 : 0,
            根骨: /内功|道|术|气|长老/.test(text) ? 3 : 0,
            悟性: /术|阵|符|谋|智|师/.test(text) ? 3 : 0
        }
    });
    return {
        ...attrs,
        境界层级: realmLevel
    };
};

const 规范化敌方条目 = (rawEnemy: any): 战斗状态结构['敌方'][number] => {
    const attrs = 规范化敌方基础属性(rawEnemy);
    return {
        名字: 取文本(rawEnemy?.名字),
        境界: 取文本(rawEnemy?.境界),
        简介: 取文本(rawEnemy?.简介),
        技能: 取字符串数组(rawEnemy?.技能),
        ...attrs,
        战斗力: 取数字(rawEnemy?.战斗力, Math.ceil(attrs.力量 * 1.5 + attrs.敏捷 * 0.8 + attrs.境界层级 * 4)),
        防御力: 取数字(rawEnemy?.防御力, Math.ceil(attrs.体质 * 1.3 + attrs.根骨 * 0.9 + attrs.境界层级 * 3)),
        当前血量: 取数字(rawEnemy?.当前血量, Math.ceil(72 + attrs.体质 * 4.2 + attrs.根骨 * 2.4 + attrs.力量 * 1.2 + attrs.境界层级 * 12)),
        最大血量: 取数字(rawEnemy?.最大血量, Math.ceil(72 + attrs.体质 * 4.2 + attrs.根骨 * 2.4 + attrs.力量 * 1.2 + attrs.境界层级 * 12)),
        当前精力: 取数字(rawEnemy?.当前精力, Math.ceil(36 + attrs.体质 * 3.2 + attrs.根骨 * 2.2 + attrs.境界层级 * 9)),
        最大精力: 取数字(rawEnemy?.最大精力, Math.ceil(36 + attrs.体质 * 3.2 + attrs.根骨 * 2.2 + attrs.境界层级 * 9)),
        当前内力: 取数字(rawEnemy?.当前内力, Math.ceil(18 + attrs.根骨 * 3.6 + attrs.悟性 * 3.2 + attrs.境界层级 * 10)),
        最大内力: 取数字(rawEnemy?.最大内力, Math.ceil(18 + attrs.根骨 * 3.6 + attrs.悟性 * 3.2 + attrs.境界层级 * 10))
    };
};

export const 规范化战斗状态 = (raw?: any): 战斗状态结构 => {
    const battle = raw && typeof raw === 'object' ? raw : {};
    return {
        是否战斗中: battle?.是否战斗中 === true,
        敌方: Array.isArray(battle?.敌方)
            ? battle.敌方.map(规范化敌方条目).filter((item) => item.名字 || item.简介)
            : []
    };
};

export const 创建开场空白剧情 = (): 剧情系统结构 => ({
    当前章节: {
        标题: '',
        当前分解组: 1,
        原著章节标题: '',
        原著推进状态: '未开始',
        原著换章条件: [],
        原著切换说明: [],
        已完成摘要: [],
        当前待解问题: [],
        切章后沉淀要点: []
    },
    下一章预告: {
        标题: '',
        大纲: [],
        进入条件: [],
        风险提示: []
    },
    历史卷宗: [],
    章节时间校准: []
});

export const 规范化剧情状态 = (raw?: any): 剧情系统结构 => {
    const story = raw && typeof raw === 'object' ? raw : {};
    const chapter = story?.当前章节 && typeof story.当前章节 === 'object' ? story.当前章节 : {};
    const preview = story?.下一章预告 && typeof story.下一章预告 === 'object' ? story.下一章预告 : {};
    return {
        当前章节: {
            标题: 取文本(chapter?.标题),
            当前分解组: Math.max(1, 取数字(chapter?.当前分解组, 1)),
            原著章节标题: 取文本(chapter?.原著章节标题),
            原著推进状态: chapter?.原著推进状态 === '已完成'
                ? '已完成'
                : chapter?.原著推进状态 === '推进中'
                    ? '推进中'
                    : '未开始',
            原著换章条件: 取字符串数组(chapter?.原著换章条件),
            原著切换说明: 取字符串数组(chapter?.原著切换说明),
            已完成摘要: 取容错字符串数组(chapter?.已完成摘要),
            当前待解问题: 取容错字符串数组(chapter?.当前待解问题),
            切章后沉淀要点: 取容错字符串数组(chapter?.切章后沉淀要点)
        },
        下一章预告: {
            标题: 取文本(preview?.标题),
            大纲: 取字符串数组(preview?.大纲),
            进入条件: 取字符串数组(preview?.进入条件),
            风险提示: 取字符串数组(preview?.风险提示)
        },
        历史卷宗: Array.isArray(story?.历史卷宗)
            ? story.历史卷宗
                .map((item: any) => ({
                    标题: 取文本(item?.标题),
                    所属章节范围: 取文本(item?.所属章节范围),
                    所属分解组: Math.max(1, 取数字(item?.所属分解组, 1)),
                    章节总结: 取字符串数组(item?.章节总结),
                    延续事项: 取字符串数组(item?.延续事项),
                    关系变化: 取字符串数组(item?.关系变化),
                    势力变化: 取字符串数组(item?.势力变化),
                    地点变化: 取字符串数组(item?.地点变化),
                    资源变化: 取字符串数组(item?.资源变化),
                    分歧线变化: 取字符串数组(item?.分歧线变化),
                    记录时间: 取文本(item?.记录时间)
                }))
                .filter((item) => item.标题 || item.章节总结.length > 0)
            : [],
        章节时间校准: 规范化章节时间校准(story?.章节时间校准)
    };
};

export const 创建空剧情规划 = (): 剧情规划结构 => ({
    当前章目标: [],
    当前章任务: [],
    跨章延续事项: [],
    待触发事件: [],
    镜头规划: [],
    换章规则: {
        本章完成判定: [],
        允许切章条件: [],
        禁止切章条件: [],
        切章后需沉淀内容: [],
        切章后需清空字段: [],
        切章后需重建字段: []
    }
});

export const 规范化剧情规划状态 = (raw?: any): 剧情规划结构 => {
    const plan = raw && typeof raw === 'object' ? raw : {};
    const chapterRule = plan?.换章规则 && typeof plan.换章规则 === 'object' ? plan.换章规则 : {};
    const 当前章目标 = 取字符串数组(plan?.当前章目标);
    const 当前章任务 = Array.isArray(plan?.当前章任务)
        ? plan.当前章任务
            .map((item: any) => ({
                标题: 取文本(item?.标题),
                任务说明: 取文本(item?.任务说明),
                计划执行时间: 取文本(item?.计划执行时间),
                最早执行时间: 取文本(item?.最早执行时间),
                最晚执行时间: 取文本(item?.最晚执行时间),
                前置条件: 取字符串数组(item?.前置条件),
                触发条件: 取字符串数组(item?.触发条件),
                阻断条件: 取字符串数组(item?.阻断条件),
                执行动作: 取字符串数组(item?.执行动作),
                完成判定: 取字符串数组(item?.完成判定),
                失败后转移: 取字符串数组(item?.失败后转移),
                完成后沉淀: 取字符串数组(item?.完成后沉淀),
                关联人物: 取字符串数组(item?.关联人物),
                关联地点: 取字符串数组(item?.关联地点),
                关联势力: 取字符串数组(item?.关联势力),
                当前状态: 取文本(item?.当前状态)
            }))
            .filter((item) => item.标题 || item.任务说明)
        : [];
    const 跨章延续事项 = Array.isArray(plan?.跨章延续事项)
        ? plan.跨章延续事项
            .map((item: any) => ({
                标题: 取文本(item?.标题),
                延续原因: 取字符串数组(item?.延续原因),
                当前状态: 取字符串数组(item?.当前状态),
                延续到何时: 取文本(item?.延续到何时),
                后续接续条件: 取字符串数组(item?.后续接续条件),
                终止条件: 取字符串数组(item?.终止条件)
            }))
            .filter((item) => item.标题 || item.当前状态.length > 0)
        : [];
    const 待触发事件 = Array.isArray(plan?.待触发事件)
        ? plan.待触发事件
            .map((item: any) => ({
                事件名: 取文本(item?.事件名),
                事件说明: 取文本(item?.事件说明),
                计划触发时间: 取文本(item?.计划触发时间),
                最早触发时间: 取文本(item?.最早触发时间),
                最晚触发时间: 取文本(item?.最晚触发时间),
                前置条件: 取字符串数组(item?.前置条件),
                触发条件: 取字符串数组(item?.触发条件),
                阻断条件: 取字符串数组(item?.阻断条件),
                成功结果: 取字符串数组(item?.成功结果),
                失败结果: 取字符串数组(item?.失败结果),
                当前状态: 取文本(item?.当前状态)
            }))
            .filter((item) => item.事件名 || item.事件说明)
        : [];
    const 镜头规划 = Array.isArray(plan?.镜头规划)
        ? plan.镜头规划
            .map((item: any) => ({
                镜头标题: 取文本(item?.镜头标题),
                镜头内容: 取文本(item?.镜头内容),
                触发时间: 取文本(item?.触发时间),
                前置条件: 取字符串数组(item?.前置条件),
                触发条件: 取字符串数组(item?.触发条件),
                阻断条件: 取字符串数组(item?.阻断条件),
                关联任务: 取字符串数组(item?.关联任务),
                关联人物: 取字符串数组(item?.关联人物),
                关联地点: 取字符串数组(item?.关联地点),
                沉淀内容: 取字符串数组(item?.沉淀内容),
                当前状态: 取文本(item?.当前状态)
            }))
            .filter((item) => item.镜头标题 || item.镜头内容)
        : [];

    const hasActivePlan = 当前章目标.length > 0 || 当前章任务.length > 0 || 跨章延续事项.length > 0 || 待触发事件.length > 0;
    const rawCompletion = 取字符串数组(chapterRule?.本章完成判定);
    const rawAllow = 取字符串数组(chapterRule?.允许切章条件);
    const rawForbid = 取字符串数组(chapterRule?.禁止切章条件);
    const rawArchive = 取字符串数组(chapterRule?.切章后需沉淀内容);
    const rawClear = 取字符串数组(chapterRule?.切章后需清空字段);
    const rawRebuild = 取字符串数组(chapterRule?.切章后需重建字段);

    return {
        当前章目标,
        当前章任务,
        跨章延续事项,
        待触发事件,
        镜头规划,
        换章规则: {
            本章完成判定: rawCompletion.length > 0 || !hasActivePlan ? rawCompletion : [当前章目标[0] || '当前章核心矛盾达成明确终局结果'],
            允许切章条件: rawAllow.length > 0 || !hasActivePlan ? rawAllow : [当前章目标[1] || '当前阶段关键目标已落实并开启下一章契机'],
            禁止切章条件: rawForbid.length > 0 || !hasActivePlan ? rawForbid : ['当前核心危机尚未解除或待解伏笔仍悬而未决'],
            切章后需沉淀内容: rawArchive.length > 0 || !hasActivePlan ? rawArchive : ['将本幕核心决策结果、已核销线索与人物关系变动沉淀进历史卷宗'],
            切章后需清空字段: rawClear.length > 0 || !hasActivePlan ? rawClear : ['剧情规划.当前章目标', '剧情规划.当前章任务', '剧情.当前章节.当前待解问题'],
            切章后需重建字段: rawRebuild.length > 0 || !hasActivePlan ? rawRebuild : ['剧情.当前章节.标题', '剧情规划.当前章目标', '剧情规划.换章规则', '剧情规划.待触发事件']
        }
    };
};

export const 创建空女主剧情规划 = (): 女主剧情规划结构 => ({
    阶段推进: [],
    女主条目: [],
    女主互动事件: [],
    女主镜头规划: []
});

export const 规范化女主剧情规划状态 = (raw?: any): 女主剧情规划结构 | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const plan = raw;
    return {
        阶段推进: Array.isArray(plan?.阶段推进)
            ? plan.阶段推进
                .map((item: any) => ({
                    阶段名: 取文本(item?.阶段名),
                    阶段目标: 取字符串数组(item?.阶段目标),
                    主推女主: 取字符串数组(item?.主推女主),
                    次推女主: 取字符串数组(item?.次推女主),
                    禁止越级对象: 取字符串数组(item?.禁止越级对象),
                    关联剧情任务: 取字符串数组(item?.关联剧情任务),
                    阶段完成判定: 取字符串数组(item?.阶段完成判定),
                    切换条件: 取字符串数组(item?.切换条件)
                }))
                .filter((item) => item.阶段名 || item.阶段目标.length > 0)
            : [],
        女主条目: Array.isArray(plan?.女主条目)
            ? plan.女主条目
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    类型: 取文本(item?.类型),
                    当前关系状态: 取文本(item?.当前关系状态),
                    当前阶段: 取文本(item?.当前阶段),
                    已成立事实: 取字符串数组(item?.已成立事实),
                    阶段目标: 取字符串数组(item?.阶段目标),
                    推进方式: 取字符串数组(item?.推进方式),
                    阻断因素: 取字符串数组(item?.阻断因素),
                    允许突破条件: 取字符串数组(item?.允许突破条件),
                    失败后回退: 取字符串数组(item?.失败后回退)
                }))
                .filter((item) => item.女主姓名)
            : [],
        女主互动事件: Array.isArray(plan?.女主互动事件)
            ? plan.女主互动事件
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    事件名: 取文本(item?.事件名),
                    事件说明: 取文本(item?.事件说明),
                    计划触发时间: 取文本(item?.计划触发时间),
                    最早触发时间: 取文本(item?.最早触发时间),
                    最晚触发时间: 取文本(item?.最晚触发时间),
                    前置条件: 取字符串数组(item?.前置条件),
                    触发条件: 取字符串数组(item?.触发条件),
                    阻断条件: 取字符串数组(item?.阻断条件),
                    成功结果: 取字符串数组(item?.成功结果),
                    失败结果: 取字符串数组(item?.失败结果),
                    关联剧情任务: 取字符串数组(item?.关联剧情任务),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.女主姓名 || item.事件名)
            : [],
        女主镜头规划: Array.isArray(plan?.女主镜头规划)
            ? plan.女主镜头规划
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    镜头标题: 取文本(item?.镜头标题),
                    镜头内容: 取文本(item?.镜头内容),
                    触发时间: 取文本(item?.触发时间),
                    触发条件: 取字符串数组(item?.触发条件),
                    关联事件: 取字符串数组(item?.关联事件),
                    关联剧情任务: 取字符串数组(item?.关联剧情任务),
                    沉淀内容: 取字符串数组(item?.沉淀内容),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.女主姓名 || item.镜头标题)
            : []
    };
};

export const 创建空同人剧情规划 = (): 同人剧情规划结构 => ({
    当前对齐信息: {
        当前分解组: 1,
        当前章节范围: '',
        当前章节标题: [],
        当前承接方式: '',
        当前原著状态: [],
        当前已形成偏转: []
    },
    当前章目标: [],
    当前章任务: [],
    分歧线: [],
    待触发事件: [],
    镜头规划: [],
    换组规则: {
        当前组完成判定: [],
        下一组进入条件: [],
        禁止换组条件: [],
        换组后沉淀内容: [],
        换组后需清空字段: [],
        换组后需重建字段: []
    }
});

export const 规范化同人剧情规划状态 = (raw?: any): 同人剧情规划结构 | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const plan = raw;
    const align = plan?.当前对齐信息 && typeof plan.当前对齐信息 === 'object' ? plan.当前对齐信息 : {};
    const switchRule = plan?.换组规则 && typeof plan.换组规则 === 'object' ? plan.换组规则 : {};
    return {
        当前对齐信息: {
            当前分解组: Math.max(1, 取数字(align?.当前分解组, 1)),
            当前章节范围: 取文本(align?.当前章节范围),
            当前章节标题: 取字符串数组(align?.当前章节标题),
            当前承接方式: 取文本(align?.当前承接方式),
            当前原著状态: 取字符串数组(align?.当前原著状态),
            当前已形成偏转: 取字符串数组(align?.当前已形成偏转)
        },
        当前章目标: 取字符串数组(plan?.当前章目标),
        当前章任务: Array.isArray(plan?.当前章任务)
            ? plan.当前章任务
                .map((item: any) => ({
                    标题: 取文本(item?.标题),
                    任务说明: 取文本(item?.任务说明),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联原著事件: 取字符串数组(item?.关联原著事件),
                    保持不变的原著基线: 取字符串数组(item?.保持不变的原著基线),
                    当前偏转点: 取字符串数组(item?.当前偏转点),
                    计划执行时间: 取文本(item?.计划执行时间),
                    最早执行时间: 取文本(item?.最早执行时间),
                    最晚执行时间: 取文本(item?.最晚执行时间),
                    前置条件: 取字符串数组(item?.前置条件),
                    触发条件: 取字符串数组(item?.触发条件),
                    阻断条件: 取字符串数组(item?.阻断条件),
                    执行动作: 取字符串数组(item?.执行动作),
                    完成判定: 取字符串数组(item?.完成判定),
                    偏转后果: 取字符串数组(item?.偏转后果),
                    未偏转后果: 取字符串数组(item?.未偏转后果),
                    完成后沉淀: 取字符串数组(item?.完成后沉淀),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.标题 || item.任务说明)
            : [],
        分歧线: Array.isArray(plan?.分歧线)
            ? plan.分歧线
                .map((item: any) => ({
                    分歧线名: 取文本(item?.分歧线名),
                    起点事件: 取文本(item?.起点事件),
                    关联分解组: 取数字数组(item?.关联分解组),
                    偏转原因: 取字符串数组(item?.偏转原因),
                    与原著不同之处: 取字符串数组(item?.与原著不同之处),
                    当前阶段: 取文本(item?.当前阶段),
                    影响范围: 取字符串数组(item?.影响范围),
                    下一步扩大条件: 取字符串数组(item?.下一步扩大条件),
                    回收条件: 取字符串数组(item?.回收条件),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.分歧线名 || item.起点事件)
            : [],
        待触发事件: Array.isArray(plan?.待触发事件)
            ? plan.待触发事件
                .map((item: any) => ({
                    事件名: 取文本(item?.事件名),
                    事件说明: 取文本(item?.事件说明),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联原著事件: 取字符串数组(item?.关联原著事件),
                    计划触发时间: 取文本(item?.计划触发时间),
                    最早触发时间: 取文本(item?.最早触发时间),
                    最晚触发时间: 取文本(item?.最晚触发时间),
                    前置条件: 取字符串数组(item?.前置条件),
                    触发条件: 取字符串数组(item?.触发条件),
                    阻断条件: 取字符串数组(item?.阻断条件),
                    触发后影响: 取字符串数组(item?.触发后影响),
                    错过后影响: 取字符串数组(item?.错过后影响),
                    若偏转则转入哪条分歧线: 取字符串数组(item?.若偏转则转入哪条分歧线),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.事件名 || item.事件说明)
            : [],
        镜头规划: Array.isArray(plan?.镜头规划)
            ? plan.镜头规划
                .map((item: any) => ({
                    镜头标题: 取文本(item?.镜头标题),
                    关联分解组: 取数字数组(item?.关联分解组),
                    镜头内容: 取文本(item?.镜头内容),
                    触发时间: 取文本(item?.触发时间),
                    触发条件: 取字符串数组(item?.触发条件),
                    关联人物: 取字符串数组(item?.关联人物),
                    关联地点: 取字符串数组(item?.关联地点),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    作用: 取字符串数组(item?.作用),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.镜头标题 || item.镜头内容)
            : [],
        换组规则: {
            当前组完成判定: 取字符串数组(switchRule?.当前组完成判定),
            下一组进入条件: 取字符串数组(switchRule?.下一组进入条件),
            禁止换组条件: 取字符串数组(switchRule?.禁止换组条件),
            换组后沉淀内容: 取字符串数组(switchRule?.换组后沉淀内容),
            换组后需清空字段: 取字符串数组(switchRule?.换组后需清空字段),
            换组后需重建字段: 取字符串数组(switchRule?.换组后需重建字段)
        }
    };
};

export const 创建空同人女主剧情规划 = (): 同人女主剧情规划结构 => ({
    阶段推进: [],
    女主条目: [],
    女主互动事件: [],
    女主镜头规划: []
});

export const 规范化同人女主剧情规划状态 = (raw?: any): 同人女主剧情规划结构 | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const plan = raw;
    return {
        阶段推进: Array.isArray(plan?.阶段推进)
            ? plan.阶段推进
                .map((item: any) => ({
                    阶段名: 取文本(item?.阶段名),
                    关联分解组: 取数字数组(item?.关联分解组),
                    主推女主: 取字符串数组(item?.主推女主),
                    次推女主: 取字符串数组(item?.次推女主),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    阶段目标: 取字符串数组(item?.阶段目标),
                    禁止越级对象: 取字符串数组(item?.禁止越级对象),
                    完成判定: 取字符串数组(item?.完成判定),
                    切换条件: 取字符串数组(item?.切换条件)
                }))
                .filter((item) => item.阶段名 || item.阶段目标.length > 0)
            : [],
        女主条目: Array.isArray(plan?.女主条目)
            ? plan.女主条目
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    类型: 取文本(item?.类型),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联原著关系线: 取字符串数组(item?.关联原著关系线),
                    保持不变的原著基线: 取字符串数组(item?.保持不变的原著基线),
                    当前偏转点: 取字符串数组(item?.当前偏转点),
                    所属分歧线: 取字符串数组(item?.所属分歧线),
                    当前关系状态: 取文本(item?.当前关系状态),
                    当前阶段: 取文本(item?.当前阶段),
                    已成立事实: 取字符串数组(item?.已成立事实),
                    阶段目标: 取字符串数组(item?.阶段目标),
                    推进方式: 取字符串数组(item?.推进方式),
                    阻断因素: 取字符串数组(item?.阻断因素),
                    允许突破条件: 取字符串数组(item?.允许突破条件),
                    失败后回退: 取字符串数组(item?.失败后回退)
                }))
                .filter((item) => item.女主姓名)
            : [],
        女主互动事件: Array.isArray(plan?.女主互动事件)
            ? plan.女主互动事件
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    事件名: 取文本(item?.事件名),
                    事件说明: 取文本(item?.事件说明),
                    关联分解组: 取数字数组(item?.关联分解组),
                    关联原著事件: 取字符串数组(item?.关联原著事件),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    计划触发时间: 取文本(item?.计划触发时间),
                    最早触发时间: 取文本(item?.最早触发时间),
                    最晚触发时间: 取文本(item?.最晚触发时间),
                    前置条件: 取字符串数组(item?.前置条件),
                    触发条件: 取字符串数组(item?.触发条件),
                    阻断条件: 取字符串数组(item?.阻断条件),
                    成功结果: 取字符串数组(item?.成功结果),
                    失败结果: 取字符串数组(item?.失败结果),
                    与主剧情联动: 取字符串数组(item?.与主剧情联动),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.女主姓名 || item.事件名)
            : [],
        女主镜头规划: Array.isArray(plan?.女主镜头规划)
            ? plan.女主镜头规划
                .map((item: any) => ({
                    女主姓名: 取文本(item?.女主姓名),
                    关联分解组: 取数字数组(item?.关联分解组),
                    镜头标题: 取文本(item?.镜头标题),
                    镜头内容: 取文本(item?.镜头内容),
                    触发时间: 取文本(item?.触发时间),
                    触发条件: 取字符串数组(item?.触发条件),
                    关联事件: 取字符串数组(item?.关联事件),
                    关联分歧线: 取字符串数组(item?.关联分歧线),
                    沉淀内容: 取字符串数组(item?.沉淀内容),
                    当前状态: 取文本(item?.当前状态)
                }))
                .filter((item) => item.女主姓名 || item.镜头标题)
            : []
    };
};

export const 创建开场基础状态 = (charData: 角色数据结构, worldConfig: WorldGenConfig, openingConfig?: OpeningConfig) => {
    const 开局时间 = 规范化开场开局时间(openingConfig?.自定义开局时间);
    const 玩家门派 = 创建开局门派状态(charData, openingConfig);
    const 门派任务: 任务结构[] = [];
    const 角色基态 = 补齐开局角色功法(深拷贝(charData), 玩家门派, openingConfig) as any;
    if (!是否无门派标识(玩家门派.ID)) {
        角色基态.所属门派ID = 玩家门派.ID;
        角色基态.门派职位 = 玩家门派.玩家职位;
        角色基态.门派贡献 = 玩家门派.玩家贡献;
    }
    const 补齐后角色 = 补齐开局仙侠字段(角色基态, openingConfig);
    const 角色 = {
        ...补齐后角色,
        金钱: 确保角色金钱BaseAmount(
            (补齐后角色 as any).金钱,
            openingConfig?.modeRuntimeProfile,
            openingConfig?.modeRuntimeProfile?.economy?.currencyDisplayMode as any
        )
    };
    const 社交 = 修复开局伙伴社交列表([], openingConfig, 角色);
    const 世界 = 创建开场空白世界();
    // 注入开局性别比例到世界层，作为世界性别比例的初始值
    if (openingConfig?.modeRuntimeProfile?.npc?.genderRatio) {
        世界.性别比例 = openingConfig.modeRuntimeProfile.npc.genderRatio as any;
    }
    const 地图草稿层级 = Array.isArray(worldConfig?.mapDiyDraft?.nodes) && worldConfig.mapDiyDraft.nodes.length > 0
        ? buildWorldMapLayersFromDraft(worldConfig.mapDiyDraft)
        : [];
    if (地图草稿层级.length > 0) {
        世界.地图层级 = 地图草稿层级 as any;
    }
    const 开局任务 = 去重开局任务列表(门派任务);
    return {
        角色,
        环境: 创建开场空白环境(开局时间),
        游戏初始时间: 开局时间,
        社交,
        世界,
        战斗: 创建开场空白战斗(),
        玩家门派,
        任务列表: 开局任务,
        约定列表: [],
        剧情: 创建开场空白剧情(),
        剧情规划: 创建空剧情规划(),
        女主剧情规划: undefined as 女主剧情规划结构 | undefined,
        同人剧情规划: undefined as 同人剧情规划结构 | undefined,
        同人女主剧情规划: undefined as 同人女主剧情规划结构 | undefined
    };
};

export const 创建开场命令基态 = (openingBase?: Partial<ReturnType<typeof 创建开场基础状态>>): 开场命令基态 => ({
    角色: openingBase?.角色 ? {
        ...深拷贝(openingBase.角色),
        金钱: 确保角色金钱BaseAmount((openingBase.角色 as any).金钱)
    } : 创建开场空白角色(),
    环境: openingBase?.环境 ? 深拷贝(openingBase.环境) : 创建开场空白环境(),
    社交: Array.isArray(openingBase?.社交) ? 深拷贝(openingBase.社交) : [],
    世界: openingBase?.世界 ? 深拷贝(openingBase.世界) : 创建开场空白世界(),
    战斗: openingBase?.战斗 ? 深拷贝(openingBase.战斗) : 创建开场空白战斗(),
    玩家门派: openingBase?.玩家门派 ? 规范化门派状态(openingBase.玩家门派) : 创建空门派状态(),
    任务列表: Array.isArray(openingBase?.任务列表) ? 深拷贝(openingBase.任务列表) : [],
    约定列表: Array.isArray(openingBase?.约定列表) ? 深拷贝(openingBase.约定列表) : [],
    剧情: openingBase?.剧情 ? 规范化剧情状态(openingBase.剧情) : 创建开场空白剧情(),
    剧情规划: openingBase?.剧情规划 ? 规范化剧情规划状态(openingBase.剧情规划) : 创建空剧情规划(),
    女主剧情规划: openingBase?.女主剧情规划 ? 规范化女主剧情规划状态(openingBase.女主剧情规划) : undefined,
    同人剧情规划: openingBase?.同人剧情规划 ? 规范化同人剧情规划状态(openingBase.同人剧情规划) : undefined,
    同人女主剧情规划: openingBase?.同人女主剧情规划 ? 规范化同人女主剧情规划状态(openingBase.同人女主剧情规划) : undefined
});

export const 构建前端清空开场状态 = (
    openingBase: ReturnType<typeof 创建开场基础状态>
): ReturnType<typeof 创建开场基础状态> => ({
    ...openingBase,
    角色: 创建开场空白角色(),
    环境: 创建开场空白环境(),
    社交: [],
    世界: 创建开场空白世界(),
    战斗: 创建开场空白战斗(),
    玩家门派: 创建空门派状态(),
    任务列表: [],
    约定列表: [],
    剧情: 创建开场空白剧情(),
    剧情规划: 创建空剧情规划(),
    女主剧情规划: undefined,
    同人剧情规划: undefined,
    同人女主剧情规划: undefined
});

export const 创建空记忆系统 = (): 记忆系统结构 => ({
    回忆档案: [],
    即时记忆: [],
    短期记忆: [],
    中期记忆: [],
    长期记忆: []
});

export const 战斗结束自动清空 = (battleLike: any): 战斗状态结构 => {
    const battle = 规范化战斗状态(battleLike);
    const 存活敌方 = battle.敌方.filter((enemy) => enemy.当前血量 > 0 || enemy.最大血量 <= 0);
    if (battle.是否战斗中 !== true || 存活敌方.length <= 0) {
        return 创建开场空白战斗();
    }
    return {
        ...battle,
        敌方: 存活敌方
    };
};

export const 按回合窗口裁剪历史 = (sourceHistory: 聊天记录结构[], roundLimit: number): 聊天记录结构[] => {
    const history = Array.isArray(sourceHistory) ? sourceHistory : [];
    const normalizedLimit = Math.max(0, Math.floor(Number(roundLimit) || 0));
    if (normalizedLimit <= 0) return [];

    const turnAnchors = history
        .map((item, idx) => (item.role === 'assistant' && item.structuredResponse ? idx : -1))
        .filter((idx) => idx >= 0);

    if (turnAnchors.length <= normalizedLimit) return [...history];

    const firstVisibleTurnPos = turnAnchors.length - normalizedLimit;
    if (firstVisibleTurnPos <= 0) return [...history];

    const prevTurnAnchor = turnAnchors[firstVisibleTurnPos - 1];
    const sliceStart = Math.min(history.length, prevTurnAnchor + 1);
    return history.slice(sliceStart);
};
