import { 构建地点树, 地点路径匹配分支, type 地点树节点 } from './locationTree';
import type { 世界数据结构 } from '../models/world';
import type { 环境信息结构 } from '../models/environment';

export type NPC地图环境 = {
    大地点?: string;
    中地点?: string;
    小地点?: string;
    具体地点?: string;
};

type 地图节点摘录 = Pick<地点树节点, 'ID' | '名称'>;

const 取文本 = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

export const 归一化NPC地图文本 = (value: unknown): string => (
    String(value || '').trim().replace(/\s+/g, '').toLowerCase()
);

export const 地图文本相互命中 = (left: unknown, right: unknown): boolean => {
    const a = 归一化NPC地图文本(left);
    const b = 归一化NPC地图文本(right);
    if (!a || !b) return false;
    if (a === b) return true;
    return (a.length >= 2 && b.includes(a)) || (b.length >= 2 && a.includes(b));
};

const 拆分位置文本 = (value: unknown): string[] => {
    const text = 取文本(value);
    if (!text) return [];
    return [text, ...text.split(/[>＞／/\\·•\-—|｜,，、;；→]+/u)].map(取文本).filter(Boolean);
};

const 去重归一文本 = (items: unknown[]): string[] => {
    const seen = new Set<string>();
    const result: string[] = [];
    items.forEach((item) => {
        const normalized = 归一化NPC地图文本(item);
        if (!normalized || seen.has(normalized)) return;
        seen.add(normalized);
        result.push(normalized);
    });
    return result;
};

export const 提取NPC地图位置片段 = (npc: any): string[] => {
    if (!npc || typeof npc !== 'object') return [];
    const rawItems = [
        ...拆分位置文本(npc?.位置路径),
        ...拆分位置文本(npc?.当前位置),
        ...拆分位置文本(npc?.当前地点),
        ...拆分位置文本(npc?.所在地点),
        ...拆分位置文本(npc?.所在位置),
        ...拆分位置文本(npc?.具体地点),
        ...拆分位置文本(npc?.地点),
        ...拆分位置文本(npc?.位置),
        ...拆分位置文本(npc?.归属?.具体地点),
        ...拆分位置文本(npc?.归属?.小地点),
        ...拆分位置文本(npc?.归属?.中地点),
        ...拆分位置文本(npc?.归属?.大地点),
    ];
    return 去重归一文本(rawItems);
};

export const 提取NPC位置记录 = (npc: any): string[] => [
    npc?.位置路径, npc?.当前位置, npc?.当前地点, npc?.所在地点, npc?.所在位置,
    npc?.具体地点, npc?.地点, npc?.位置, npc?.归属?.具体地点
].map(取文本).filter(Boolean);

export const 提取NPC精确地图位置片段 = (npc: any): string[] =>
    去重归一文本(提取NPC位置记录(npc).flatMap(拆分位置文本));

export const NPC有显式地图位置 = (npc: any): boolean => 提取NPC地图位置片段(npc).length > 0;

export interface 地图人物标记 { name: string; player: boolean }
export type 地图绘制标记 = 地图人物标记 & { aggregate?: boolean; 聚合名单?: string[] };

/**
 * 一个房间里的人物超过单行能放下的数量时，把多余的人收成一个「+N」聚合标记。
 * 主角标记恒占一个名额：容量只有 1 时旧写法是 `markers.slice(0, 0)`，只剩一个 player:false 的「+2」，
 * 主角圆点于是从地图上消失（圆形房间比原来的方框窄，20px 格子变成直径 14.4px 的圆后容量恰好从 2 掉到 1）。
 */
export const 收拢房间人物标记 = (markers: 地图人物标记[], 单行容量: number): 地图绘制标记[] => {
    const 容量 = Math.max(1, Math.floor(单行容量));
    if (markers.length <= 容量) return markers.map(marker => ({ ...marker }));
    const 主角 = markers.find(marker => marker.player);
    const 其余 = markers.filter(marker => marker !== 主角);
    const 其余可保留 = Math.max(0, 容量 - (主角 ? 1 : 0));
    // 聚合标记带上被收拢的名单：标记本身 pointer-events:none，名单写进 <title> 才能被人看到
    const 收进聚合 = 其余.slice(其余可保留).map(marker => marker.name);
    return [
        ...(主角 ? [{ ...主角 }] : []),
        ...其余.slice(0, 其余可保留).map(marker => ({ ...marker })),
        ...(收进聚合.length > 0
            ? [{ name: `+${收进聚合.length}`, player: false, aggregate: true, 聚合名单: 收进聚合 }]
            : []),
    ];
};

/** 地图画布、地点索引共用人物落点。已知同一场所的在场人物可跟随玩家细化到房间。 */
export const 构建地图人物标记 = (
    roots: 地点树节点[], currentId: string, social: any[], playerName: string
): Map<string, 地图人物标记[]> => {
    const nodes: { node: 地点树节点; name: string; ancestors: string[] }[] = [];
    const visited = new Set<string>();
    const collect = (node: 地点树节点, ancestors: string[]) => {
        if (visited.has(node.ID)) return;
        visited.add(node.ID);
        const name = 归一化NPC地图文本(node.名称);
        nodes.push({ node, name, ancestors });
        (node.子节点 || []).forEach(child => collect(child, [...ancestors, name]));
    };
    roots.forEach(root => collect(root, []));
    const nodeNames = new Set(nodes.map(entry => entry.name));
    const result = new Map<string, 地图人物标记[]>();
    const placed = new Set<string>();
    const add = (id: string, name: string, player: boolean) => {
        if (!id || !name || placed.has(name)) return;
        const group = result.get(id) || [];
        group.push({ name, player });
        placed.add(name);
        result.set(id, group);
    };
    add(currentId, playerName.trim(), true);
    const current = nodes.find(entry => entry.node.ID === currentId);
    const currentBranch = current ? [...current.ancestors, current.name] : [];
    for (const npc of social) {
        const records = 提取NPC位置记录(npc);
        const parts = 去重归一文本(records.flatMap(拆分位置文本));
        const name = 取文本(npc?.姓名) || 取文本(npc?.名称);
        // 同行且在场的队友当前正与主角身处同一现场，无论旧档/AI 位置字段是否残留异名或未收录别名，
        // 都直接锚定到主角所在当前节点，避免女主/同伴从舆图上凭空消失。
        if (npc?.是否在场 === true && npc?.是否队友 === true && currentId) {
            add(currentId, name, false);
            continue;
        }
        if (!parts.length) {
            if (npc?.是否在场 === true) add(currentId, name, false);
            continue;
        }
        const exact = nodes.filter(entry => parts.includes(entry.name));
        const candidates = exact.length ? exact : nodes.filter(entry =>
            entry.name.length >= 2 && parts.some(part => part.includes(entry.name)));
        const ancestorsMatched = (ancestors: string[]) => ancestors.filter(label =>
            parts.some(part => part.includes(label))).length;
        candidates.sort((a, b) => ancestorsMatched(b.ancestors) - ancestorsMatched(a.ancestors)
            || (exact.length ? 0 : b.name.length - a.name.length)
            || b.ancestors.length - a.ancestors.length
            || Number(npc.是否在场 === true && b.node.ID === currentId) - Number(npc.是否在场 === true && a.node.ID === currentId));
        const onPlayerBranch = records.every(record => 地点路径匹配分支(record, currentBranch));
        const paths = records.map(record => {
            const whole = 归一化NPC地图文本(record);
            return nodeNames.has(whole) ? [whole] : whole.split(/[>＞／/\\·•\-—|｜,，、;；→]+/u).filter(Boolean);
        });
        const explicitPaths = paths.filter(path => path.length > 1);
        const target = candidates.find(entry => {
            const branch = [...entry.ancestors, entry.name];
            // 已知路径只能沿本分支匹配。末端未收录时，最多回退到该路径里匹配的父节点。
            for (const path of explicitPaths) {
                if (地点路径匹配分支(path.join(' > '), branch)) continue;
                const stop = path.indexOf(entry.name);
                if (stop < 0 || !地点路径匹配分支(path.slice(0, stop + 1).join(' > '), branch)) return false;
            }
            return paths.every(path => path.length > 1 || branch.includes(path[0])
                || explicitPaths.some(full => full.includes(path[0]))
                || (!explicitPaths.length && !nodeNames.has(path[0]) && path[0].includes(entry.name)));
        })?.node;
        if (!target) {
            // AI 改写位置字段（末级房间未收录或夹带城西等未收录中间段）时，先沿当前分支回落到最后一个已收录节点；
            // 若该路径明确始于当前分支已知祖先且包含当前房间名，直接落到 currentId，防止被上收成隐藏的父级节点。
            if (npc?.是否在场 === true && name) {
                for (const path of paths) {
                    const firstKnown = path.findIndex(part => nodeNames.has(part));
                    if (firstKnown < 0) continue;
                    if (path.slice(0, firstKnown).some(part => !nodeNames.has(part))) continue;
                    const knownTail = path.slice(firstKnown).filter(part => nodeNames.has(part));
                    const ancestor = nodes.find(entry => entry.name === knownTail[knownTail.length - 1]);
                    if (!ancestor || !currentBranch.includes(ancestor.name)) continue;
                    const targetId = current && current.name && knownTail.includes(current.name)
                        ? currentId
                        : ancestor.node.ID;
                    add(targetId, name, false);
                    break;
                }
            }
            continue;
        }
        const inCurrentRoom = npc?.是否在场 === true && current?.node.层级 === '子地点' && onPlayerBranch;
        add(inCurrentRoom ? currentId : target.ID, name, false);
    }
    return result;
};

export const NPC有精确地图位置 = (npc: any): boolean => 提取NPC精确地图位置片段(npc).length > 0;

export interface 房间层级越界项 {
    姓名: string;
    地点: string;
    层级: 地点树节点['层级'];
}

/**
 * 校验「所有角色都落在最末级地点（房间）」。
 * 舆图上只要有人停在有房间的场所上，说明人物标记挂在了建筑框而不是房间里，
 * 需要重新核对地图/位置字段，而不是把标记留在半截路径上。
 */
export const 校验人物房间层级 = (
    roots: 地点树节点[], currentId: string, social: any[], playerName: string
): { 全部在房间: boolean; 越界: 房间层级越界项[] } => {
    const 节点表 = new Map<string, 地点树节点>();
    const 收集 = (node: 地点树节点) => {
        if (!node || 节点表.has(node.ID)) return;
        节点表.set(node.ID, node);
        (node.子节点 || []).forEach(收集);
    };
    roots.forEach(收集);
    const markers = 构建地图人物标记(roots, currentId, social, playerName);
    const 越界: 房间层级越界项[] = [];
    for (const [id, list] of markers) {
        const node = 节点表.get(id);
        if (!node) continue;
        if (node.层级 === '子地点') continue;
        // 只有「该场所已经有房间」时才算越界：叶子场所（露天街巷、尚无房间的建筑）
        // 本身就是最深层级，远端 NPC 只写到城镇层也属正常粗粒度记录。
        const 有房间 = (node.子节点 || []).some(child => child.层级 === '子地点');
        if (!有房间) continue;
        list.forEach(marker => 越界.push({ 姓名: marker.name, 地点: node.名称, 层级: node.层级 }));
    }
    return { 全部在房间: 越界.length === 0, 越界 };
};

/**
 * 主角落点必须细到房间：停在「场所（区地点）」且该场所还没有任何房间时，
 * 舆图只能把主角画在建筑框上，等于「主角不在房间层级」。
 */
export const 检查主角落点房间 = (tree: { 当前节点: 地点树节点 | null }): string => {
    const current = tree?.当前节点;
    if (!current) return '';
    if (current.层级 === '子地点') return '';
    if (current.层级 !== '区地点') return '';
    if ((current.子节点 || []).some(child => child.层级 === '子地点')) return '';
    return `主角所在场所「${current.名称}」还没有房间节点，主角只能停在场所层。请为该场所登记房间（子地点），让主角落到具体房间。`;
};

export type 子地点线索来源 = 'social' | 'env' | 'body' | 'derived';

const 非房间占位词正则 = /^(?:未知|不明|未指定|待定|无|这里|此处|原地|附近|周围|四周|门口|门外|门前|门内|里面|内部|外面|外部|之中|中间|默认|占位|系统)(?:地点|位置|房间)?$/u;
const 房间名方向前缀 = '(?:东|西|南|北|中|前|后|左|右|上|下|内|外|偏|旧|小|大|破|废弃|天字[甲乙丙丁一二三四五]?号?|地字[甲乙丙丁一二三四五]?号?|[一二三四五六七八九十甲乙丙丁0-9]{1,2}号)';
const 房间核心词根 = '(?:杂物室|值班室|值守室|休息室|储藏室|地下室|暗室|密室|石室|静室|卧室|卧房|客房|厢房|偏房|耳房|柴房|书房|药房|丹房|厨房|牢房|正堂|大堂|前厅|后堂|内堂|偏厅|客厅|议事厅|大厅|后院|前院|中庭|庭院|天井|闸室|水闸|闸口|棚屋|草棚|木屋|破屋|仓库|货仓|库房|茶室|配殿|禅房|暖阁|阁楼|船舱|甲板|车厢|帐篷|营帐)';
const 正文房间锚定前置正则 = new RegExp(`(?:在|于|身处|位于|醒在|躺在|缩在|躲在|藏在|蹲在|站在|坐在|走进|推开|来到)[^，。！？；\\n]{0,4}?(${房间名方向前缀}?${房间核心词根})`, 'u');
const 正文房间锚定后置正则 = new RegExp(`(${房间名方向前缀}?${房间核心词根})(?=(?:的[窗门墙地角梁榻床桌梯瓦槛]|内|里|中|深处|门口|一角|角落))`, 'u');
const 正文房间直接正则 = new RegExp(`(${房间名方向前缀}?${房间核心词根})`, 'u');

const 是合法子地点候选 = (candidate: string, forbiddenKeys: Set<string>): boolean => {
    const clean = 取文本(candidate);
    if (!clean || clean.length < 2 || clean.length > 16) return false;
    if (非房间占位词正则.test(clean)) return false;
    if (/(?:默认|占位|未命名)/u.test(clean)) return false;
    return !forbiddenKeys.has(归一化NPC地图文本(clean));
};

const 派生场所默认子地点名 = (venueName: string): string => {
    const name = 取文本(venueName);
    if (/(?:渠|沟)$/u.test(name)) return '渠内深处';
    if (/(?:河|溪|涧|潭|池|沼|泽)$/u.test(name)) return '水畔近处';
    if (/(?:港|渡|渡口|码头|坞|滩|岸|桥)$/u.test(name)) return '临水近处';
    if (/(?:洞|窟|坑|矿|隧|隧道|甬道|暗道|通道|下水道)$/u.test(name)) return '深处一隅';
    if (/(?:街|巷|路|道|市|坊|场|广场|台|亭|坡|岭|峰|谷|林|原|野|荒|废墟)$/u.test(name)) return '近处一隅';
    if (/(?:客栈|旅店|旅社|酒楼|茶楼|酒馆|茶馆|驿站|驿)$/u.test(name)) return '大堂';
    if (/(?:院|宅|府|邸|庄|居|舍|屋|棚|庙|寺|观|庵|殿|阁|楼|堂|馆|铺|店|房|室|营|寨|堡|基地|医院|学校|大厦|中心|署|衙)$/u.test(name)) return '内室';
    return '内部一隅';
};

/**
 * 零成本提取当前场所（区地点）的子地点候选名：
 * 优先级：同分支在场 NPC 明确位置 > 环境具体地点括号/尾段 > 本回合正文房间线索 > 场所语义派生名。
 */
export const 提取场所子地点候选 = (params: {
    venueName: string;
    layers?: any[];
    env?: Partial<环境信息结构> | null;
    social?: any[];
    bodyText?: string;
}): { roomName: string; source: 子地点线索来源 } => {
    const venueName = 取文本(params.venueName);
    const venueKey = 归一化NPC地图文本(venueName);
    const forbiddenKeys = new Set<string>();
    if (venueKey) forbiddenKeys.add(venueKey);
    [params.env?.大地点, params.env?.中地点, params.env?.小地点].forEach((part) => {
        const k = 归一化NPC地图文本(part);
        if (k) forbiddenKeys.add(k);
    });
    (Array.isArray(params.layers) ? params.layers : []).forEach((node) => {
        if (node?.层级 !== '子地点') {
            const k = 归一化NPC地图文本(node?.名称);
            if (k) forbiddenKeys.add(k);
        }
    });
    const socialList = Array.isArray(params.social) ? params.social : [];
    socialList.forEach((npc) => {
        const npcNameKey = 归一化NPC地图文本(npc?.姓名 || npc?.名称);
        if (npcNameKey) forbiddenKeys.add(npcNameKey);
    });

    // 1. 同分支在场人物明确记录了场所下级子地点
    for (const npc of socialList) {
        if (npc?.是否在场 !== true) continue;
        for (const record of 提取NPC位置记录(npc)) {
            const segments = record.split(/[>＞／/\\·•\-—|｜]+/u).map(取文本).filter(Boolean);
            const venueIndex = segments.findIndex((seg) => 归一化NPC地图文本(seg) === venueKey);
            if (venueIndex >= 0 && venueIndex + 1 < segments.length) {
                const candidate = segments[venueIndex + 1];
                if (是合法子地点候选(candidate, forbiddenKeys)) {
                    return { roomName: candidate, source: 'social' };
                }
            }
        }
    }

    // 2. 环境具体地点里的括号/附注子地点
    const rawSpecific = 取文本(params.env?.具体地点);
    if (rawSpecific) {
        const parenMatch = rawSpecific.match(/^(.+?)[（(]([^()（）]{2,14})[）)]$/u);
        if (parenMatch && 地图文本相互命中(parenMatch[1], venueName) && 是合法子地点候选(parenMatch[2], forbiddenKeys)) {
            return { roomName: 取文本(parenMatch[2]), source: 'env' };
        }
    }

    // 3. 本回合正文里的明确空间锚定线索
    const bodyText = 取文本(params.bodyText);
    if (bodyText) {
        const anchoredMatches = [
            bodyText.match(正文房间锚定后置正则)?.[1],
            bodyText.match(正文房间锚定前置正则)?.[1],
            bodyText.slice(0, 500).match(正文房间直接正则)?.[1]
        ].map(取文本).filter(Boolean);
        for (const candidate of anchoredMatches) {
            if (是合法子地点候选(candidate, forbiddenKeys)) {
                return { roomName: candidate, source: 'body' };
            }
        }
    }

    // 4. 确定性场景语义派生兜底（0成本，确保始终落到具体子地点）
    const derived = 派生场所默认子地点名(venueName);
    const roomName = 是合法子地点候选(derived, forbiddenKeys) ? derived : '内部一隅';
    return { roomName, source: 'derived' };
};

export interface 缺失子地点补录方案 {
    venue: 地点树节点;
    roomNode: {
        ID: string;
        名称: string;
        层级: '子地点';
        父级ID: string;
        描述: string;
        控制势力: string;
        势力影响: string;
        势力标签: string[];
        房间格序: number;
        归属: { 大地点: string; 中地点: string; 小地点: string };
    };
    nextSpecificLocation: string;
    source: 子地点线索来源;
}

const 分配新地图节点ID = (layers: any[]): string => {
    const usedIds = new Set(
        (Array.isArray(layers) ? layers : [])
            .map((node) => 取文本(node?.ID || node?.id))
            .filter(Boolean)
    );
    let seq = 0;
    for (const id of usedIds) {
        const matched = /^DT-(\d+)$/i.exec(id);
        if (matched && Number.isSafeInteger(Number(matched[1]))) {
            seq = Math.max(seq, Number(matched[1]));
        }
    }
    let nextId = '';
    do {
        seq += 1;
        nextId = `DT-${String(seq).padStart(3, '0')}`;
    } while (usedIds.has(nextId));
    return nextId;
};

/**
 * 当主角当前落点停在「尚无任何子地点（房间）的区地点（场所）」时，
 * 零成本构造自动补齐的子地点节点与同步细化后的 环境.具体地点。
 */
export const 构建缺失子地点补录方案 = (params: {
    layers: any[];
    env?: Partial<环境信息结构> | null;
    social?: any[];
    bodyText?: string;
}): 缺失子地点补录方案 | null => {
    const layers = Array.isArray(params.layers) ? params.layers : [];
    if (layers.length === 0) return null;
    const social = Array.isArray(params.social) ? params.social : [];
    const tree = 构建地点树(
        { 地图层级: layers } as unknown as 世界数据结构,
        (params.env || null) as 环境信息结构 | null,
        social as any
    );
    if (!检查主角落点房间(tree)) return null;
    const venue = tree.当前节点;
    if (!venue || venue.层级 !== '区地点') return null;

    const { roomName, source } = 提取场所子地点候选({
        venueName: venue.名称,
        layers,
        env: params.env,
        social,
        bodyText: params.bodyText
    });

    const pickByLayer = (layerName: 地点树节点['层级']) =>
        tree.面包屑.find((node) => node.层级 === layerName)?.名称 || '';

    const roomNode = {
        ID: 分配新地图节点ID(layers),
        名称: roomName,
        层级: '子地点' as const,
        父级ID: venue.ID,
        描述: `${venue.名称}内的${roomName}。`,
        控制势力: 取文本(venue.控制势力),
        势力影响: 取文本(venue.势力影响),
        势力标签: Array.isArray(venue.势力标签) ? [...venue.势力标签] : [],
        房间格序: 0,
        归属: {
            大地点: pickByLayer('大地点') || 取文本(params.env?.大地点),
            中地点: pickByLayer('中地点') || 取文本(params.env?.中地点),
            小地点: pickByLayer('小地点') || 取文本(params.env?.小地点)
        }
    };

    const rawSpecific = 取文本(params.env?.具体地点);
    const specificSegments = rawSpecific
        ? rawSpecific.split(/[>＞／/\\·•\-—|｜]+/u).map(取文本).filter(Boolean)
        : [];
    const alreadyHasRoom = specificSegments.some((seg) => 归一化NPC地图文本(seg) === 归一化NPC地图文本(roomName));
    const nextSpecificLocation = alreadyHasRoom
        ? rawSpecific
        : (rawSpecific ? `${rawSpecific} > ${roomName}` : `${venue.名称} > ${roomName}`);

    return { venue, roomNode, nextSpecificLocation, source };
};

/**
 * 流程终态兜底：若地图更新被关闭/跳过或旧逻辑未落房，直接以 0 成本自动补齐房间与环境落点。
 */
export const 自动补齐无房场所状态 = <W extends 世界数据结构, E extends 环境信息结构>(params: {
    world: W;
    env: E;
    social?: any[];
    bodyText?: string;
}): { world: W; env: E; repaired: boolean; source?: 子地点线索来源; roomName?: string } => {
    const layers = Array.isArray(params.world?.地图层级) ? params.world.地图层级 : [];
    const patch = 构建缺失子地点补录方案({
        layers,
        env: params.env,
        social: params.social,
        bodyText: params.bodyText
    });
    if (!patch) {
        return { world: params.world, env: params.env, repaired: false };
    }
    const nextWorld = {
        ...params.world,
        地图层级: [...layers, patch.roomNode]
    } as W;
    const nextEnv = patch.nextSpecificLocation && 取文本(params.env?.具体地点) !== patch.nextSpecificLocation
        ? ({ ...params.env, 具体地点: patch.nextSpecificLocation } as E)
        : params.env;
    return {
        world: nextWorld,
        env: nextEnv,
        repaired: true,
        source: patch.source,
        roomName: patch.roomNode.名称
    };
};

export const NPC位置命中名称 = (npc: any, name: unknown): boolean => {
    const target = 归一化NPC地图文本(name);
    if (!target) return false;
    return 提取NPC地图位置片段(npc).some((part) => 地图文本相互命中(part, target));
};

export const 构建当前地点候选 = (
    env?: NPC地图环境 | null,
    currentLocationName?: string
): string[] => 去重归一文本([
    currentLocationName,
    env?.具体地点,
    env?.小地点,
    env?.中地点,
    env?.大地点,
]);

export const 构建当前叶子地点候选 = (
    env?: NPC地图环境 | null,
    currentLocationName?: string
): string[] => 去重归一文本([
    currentLocationName,
    env?.具体地点,
]);

export const NPC显式位置命中任一 = (npc: any, names: unknown[]): boolean => {
    const parts = 提取NPC地图位置片段(npc);
    if (parts.length === 0) return false;
    return names.some((name) => parts.some((part) => 地图文本相互命中(part, name)));
};

export const NPC精确位置命中任一 = (npc: any, names: unknown[]): boolean => {
    const parts = 提取NPC精确地图位置片段(npc);
    if (parts.length === 0) return false;
    return names.some((name) => parts.some((part) => 地图文本相互命中(part, name)));
};

export const 选择NPC精确匹配地图节点 = (
    npc: any,
    nodes: 地图节点摘录[]
): 地图节点摘录 | null => {
    if (!Array.isArray(nodes) || nodes.length === 0) return null;
    const parts = 提取NPC精确地图位置片段(npc);
    if (parts.length === 0) return null;
    const exact = nodes.find((node) => {
        const nodeName = 归一化NPC地图文本(node?.名称);
        return Boolean(nodeName && parts.some((part) => part === nodeName));
    });
    if (exact) return exact;
    return nodes.find((node) => {
        const nodeName = 归一化NPC地图文本(node?.名称);
        return Boolean(nodeName && parts.some((part) => 地图文本相互命中(part, nodeName)));
    }) || null;
};

export const 选择NPC匹配地图节点 = (
    npc: any,
    nodes: 地图节点摘录[],
    options: {
        env?: NPC地图环境 | null;
        currentLocationName?: string;
    } = {}
): 地图节点摘录 | null => {
    if (!Array.isArray(nodes) || nodes.length === 0) return null;
    const parts = 提取NPC地图位置片段(npc);

    const exact = nodes.find((node) => {
        const nodeName = 归一化NPC地图文本(node?.名称);
        return Boolean(nodeName && parts.some((part) => part === nodeName));
    });
    if (exact) return exact;

    const fuzzy = nodes.find((node) => NPC位置命中名称(npc, node?.名称));
    if (fuzzy) return fuzzy;

    const currentLeafNames = 构建当前叶子地点候选(options.env, options.currentLocationName);
    const currentNode = nodes.find((node) => currentLeafNames.some((name) => 地图文本相互命中(node?.名称, name)));
    if (!currentNode) return null;

    const hasExplicitLocation = parts.length > 0;
    if (!hasExplicitLocation && npc?.是否在场 === true) return currentNode;
    if (hasExplicitLocation && NPC显式位置命中任一(npc, currentLeafNames)) return currentNode;
    return null;
};

export const NPC属于地图视图 = (
    npc: any,
    nodes: 地图节点摘录[],
    options: {
        env?: NPC地图环境 | null;
        currentLocationName?: string;
        viewNodeName?: string;
        viewPathNames?: string[];
    } = {}
): boolean => {
    if (选择NPC匹配地图节点(npc, nodes, options)) return true;

    const viewNames = 去重归一文本([
        options.viewNodeName,
        ...(Array.isArray(options.viewPathNames) ? options.viewPathNames : []),
    ]);
    const currentNames = 构建当前地点候选(options.env, options.currentLocationName);
    const parts = 提取NPC地图位置片段(npc);

    if (parts.length > 0) {
        return viewNames.some((name) => parts.some((part) => 地图文本相互命中(part, name)));
    }

    if (npc?.是否在场 !== true) return false;
    return viewNames.length === 0 || viewNames.some((name) => currentNames.some((current) => 地图文本相互命中(name, current)));
};

/**
 * 将社交档案的人物落点同步回写到 世界.地图层级[].人物ID列表：
 * 与 LocationBrowser / RegionMap 共用同一套 构建地点树 + 构建地图人物标记，
 * 确保在场角色（如女主/同伴）与已知位置 NPC 都能落入最末级房间/节点的人物列表，且离场后同步移除。
 */
export const 同步地图节点人物列表 = (
    world: 世界数据结构,
    env?: Partial<环境信息结构> | null,
    socialList?: any[],
    playerName = ''
): 世界数据结构 => {
    if (!world || !Array.isArray(world.地图层级) || world.地图层级.length === 0) return world;
    const social = Array.isArray(socialList) ? socialList : [];
    const tree = 构建地点树(world, (env || null) as any, social);
    const roots = tree.根节点 ? [tree.根节点] : [];
    if (roots.length === 0) return world;
    const markers = 构建地图人物标记(roots, tree.当前节点?.ID || '', social, playerName);
    const idByName = new Map<string, string>();
    social.forEach((npc: any) => {
        const name = 取文本(npc?.姓名) || 取文本(npc?.名称);
        const id = 取文本(npc?.ID) || name;
        if (name && id) idByName.set(name, id);
    });
    let changed = false;
    const nextLayers = world.地图层级.map((node: any) => {
        const list = markers.get(node?.ID) || [];
        const nextIds = Array.from(new Set(
            list
                .filter((marker) => !marker.player)
                .map((marker) => idByName.get(marker.name) || marker.name)
                .filter(Boolean)
        ));
        const prevIds = Array.isArray(node?.人物ID列表) ? node.人物ID列表 : [];
        if (prevIds.length === nextIds.length && prevIds.every((val: string, idx: number) => val === nextIds[idx])) {
            return node;
        }
        changed = true;
        return { ...node, 人物ID列表: nextIds };
    });
    return changed ? { ...world, 地图层级: nextLayers } : world;
};

