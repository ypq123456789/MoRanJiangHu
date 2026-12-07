import { 读取主角声望 } from '../models/world';
import { 是否无门派标识 } from '../models/sect';

export type 势力关系边 = {
    sourceId: string;
    sourceName: string;
    targetId: string;
    targetName: string;
    relation: string;
    directed?: boolean;
};

export type 势力关系色调 = 'good' | 'neutral' | 'bad';

export type 势力关系图节点 = {
    id: string;
    name: string;
    scope: string;
    x: number;
    y: number;
    reputation?: number;
    isPlayerFaction?: boolean;
};

export type 势力关系图边 = 势力关系边 & {
    sourceX: number;
    sourceY: number;
    targetX: number;
    targetY: number;
    tone: 势力关系色调;
};

const 取文本 = (value: unknown): string => typeof value === 'string' ? value.trim() : '';

export const 是内部ID = (value: string): boolean => /^(FCT-\d+|sect_[a-z0-9_/-]+|sect-member-[a-z0-9_/-]+)$/i.test(value.trim());

const 取势力范围 = (record: Record<string, unknown>): string => (
    取文本(record.地盘归属)
    || 取文本(record.势力范围)
    || 取文本(record.范围)
    || 取文本(record.所在地)
    || 取文本(record.区域)
    || '未分域'
);

const 取势力显示名 = (record: Record<string, unknown>, fallback = ''): string => {
    const name = 取文本(record.名称) || 取文本(record.name) || 取文本(record.显示名称) || 取文本(record.title);
    if (name && !是内部ID(name)) return name;
    return fallback;
};

export const 构建世界显示名解析器 = (
    factions: unknown,
    sects?: unknown
): ((value: unknown, fallback?: string) => string) => {
    const index = new Map<string, string>();
    const addRecord = (item: unknown, arrayIndex: number) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const record = item as Record<string, unknown>;
        const name = 取势力显示名(record);
        if (!name) return;
        [record.ID, record.id, record.名称, record.name].forEach((raw) => {
            const key = 取文本(raw);
            if (key) index.set(key, name);
        });
        index.set(name, name);
        index.set(`势力 ${arrayIndex + 1}`, name);
    };

    (Array.isArray(factions) ? factions : []).forEach(addRecord);
    (Array.isArray(sects) ? sects : (sects ? [sects] : [])).forEach(addRecord);

    return (value: unknown, fallback = ''): string => {
        const text = 取文本(value);
        if (!text) return fallback;
        if (index.has(text)) return index.get(text) || fallback;
        if (/[,，、\s]+/.test(text)) {
            const parts = text
                .split(/[,，、\s]+/u)
                .map((part) => index.get(part.trim()) || (是内部ID(part) ? '' : part.trim()))
                .filter(Boolean);
            return Array.from(new Set(parts)).join('、') || fallback;
        }
        if (是内部ID(text)) return fallback;
        return text;
    };
};

const 规范关系 = (value: unknown): string => {
    if (typeof value === 'string') return value.trim() || '未知';
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const record = value as Record<string, unknown>;
        for (const key of ['关系', 'relation', '类型', 'type']) {
            const text = 取文本(record[key]);
            if (text) return text;
        }
    }
    return '未知';
};

const 是否主从关系文本 = (relation: string): boolean => (
    /^(?:附属|宗主|从属|附庸|傀儡|下属)$/i.test(取文本(relation))
    || /从属|附庸|附属|宗主|傀儡|vassal|suzerain/i.test(取文本(relation))
);

const 读取关系强度 = (relation: string): number => {
    const tone = 归类势力关系色调(relation);
    if (tone === 'bad') return 3;
    if (tone === 'good') return 2;
    return 1;
};

/**
 * 统一仲裁两个势力之间的方向性关系（特别是 `附属` ↔ `宗主` 与历史遗留的双向 `从属`）。
 * 返回 `vassalSide` 表示哪一方处于附属地位，指向另一方（宗主）。
 */
export const 仲裁双向势力关系 = (params: {
    idA: string;
    idB: string;
    powerA?: number;
    powerB?: number;
    relAToB?: string;
    relBToA?: string;
}): {
    relAToB: string;
    relBToA: string;
    directed: boolean;
    vassalSide?: 'A' | 'B';
    edgeRelation: string;
} => {
    const { idA, idB, powerA = 5, powerB = 5 } = params;
    const rawA = 取文本(params.relAToB) || '中立';
    const rawB = 取文本(params.relBToA) || '中立';
    const sA = 读取关系强度(rawA);
    const sB = 读取关系强度(rawB);
    const winning = sB > sA ? rawB : rawA;

    if (!是否主从关系文本(winning) && !(是否主从关系文本(rawA) && sA >= sB) && !(是否主从关系文本(rawB) && sB >= sA)) {
        const symmetric = winning || '中立';
        return { relAToB: symmetric, relBToA: symmetric, directed: false, edgeRelation: symmetric };
    }

    // 主从关系只在一方宣称敌对时才让位于敌对，否则均归并为「附属 ↔ 宗主」
    if (sA === 3 || sB === 3) {
        const badRel = sA === 3 ? rawA : rawB;
        return { relAToB: badRel, relBToA: badRel, directed: false, edgeRelation: badRel };
    }

    const aClaimsBIsSuzerain = /^(?:宗主)$/i.test(rawA);
    const aClaimsBIsVassal = /^(?:附属)$/i.test(rawA);
    const bClaimsAIsSuzerain = /^(?:宗主)$/i.test(rawB);
    const bClaimsAIsVassal = /^(?:附属)$/i.test(rawB);

    let vassalSide: 'A' | 'B';
    if ((aClaimsBIsSuzerain || bClaimsAIsVassal) && !aClaimsBIsVassal && !bClaimsAIsSuzerain) {
        vassalSide = 'A';
    } else if ((aClaimsBIsVassal || bClaimsAIsSuzerain) && !aClaimsBIsSuzerain && !bClaimsAIsVassal) {
        vassalSide = 'B';
    } else if (powerA !== powerB) {
        vassalSide = powerA < powerB ? 'A' : 'B';
    } else {
        const aIsLegacySub = 是否主从关系文本(rawA) && !是否主从关系文本(rawB);
        const bIsLegacySub = 是否主从关系文本(rawB) && !是否主从关系文本(rawA);
        if (aIsLegacySub) vassalSide = 'A';
        else if (bIsLegacySub) vassalSide = 'B';
        else vassalSide = idA <= idB ? 'A' : 'B';
    }

    if (vassalSide === 'A') {
        return { relAToB: '宗主', relBToA: '附属', directed: true, vassalSide: 'A', edgeRelation: '附属' };
    }
    return { relAToB: '附属', relBToA: '宗主', directed: true, vassalSide: 'B', edgeRelation: '附属' };
};

/**
 * 规范化全量势力关系网：
 * 1. 把旧版双向/单向 `从属` 自动拆成相对关系（弱方看强方为 `宗主`，强方看弱方为 `附属`）；
 * 2. 对 `敌对` / `友好` / `联盟` 做对称化与冲突仲裁；
 * 3. 可选按所有节点补全缺失的 `中立` 边。
 */
export const 规范化势力列表关系网 = <T extends Record<string, any>>(
    factions: T[],
    options?: { fillMissingNeutral?: boolean }
): T[] => {
    const list = Array.isArray(factions) ? factions : [];
    if (list.length <= 1) return list;
    const fillMissingNeutral = options?.fillMissingNeutral ?? false;
    const nameIndex = 构建势力名称索引(list);
    const idByKey = new Map<string, string>();
    const metaById = new Map<string, { id: string; power: number; rawNet: Map<string, string> }>();
    const orderedIds: string[] = [];

    list.forEach((faction, index) => {
        const id = 取文本(faction?.ID || faction?.id) || `faction-${index + 1}`;
        const name = 取势力显示名(faction, `势力 ${index + 1}`);
        idByKey.set(id, id);
        if (name && !idByKey.has(name)) idByKey.set(name, id);
        orderedIds.push(id);
        metaById.set(id, {
            id,
            power: Number(faction?.实力等级) || 5,
            rawNet: new Map<string, string>()
        });
    });

    list.forEach((faction, index) => {
        const id = orderedIds[index];
        const meta = metaById.get(id);
        if (!meta) return;
        解析势力关系条目(faction?.关系网, nameIndex).forEach((entry) => {
            const targetId = idByKey.get(entry.targetId) || idByKey.get(entry.targetName);
            if (!targetId || targetId === id) return;
            meta.rawNet.set(targetId, entry.relation);
        });
    });

    const resolvedNets = new Map<string, Record<string, string>>();
    orderedIds.forEach((id) => resolvedNets.set(id, {}));

    for (let i = 0; i < orderedIds.length; i += 1) {
        for (let j = i + 1; j < orderedIds.length; j += 1) {
            const idA = orderedIds[i];
            const idB = orderedIds[j];
            const metaA = metaById.get(idA)!;
            const metaB = metaById.get(idB)!;
            const rawA = metaA.rawNet.get(idB);
            const rawB = metaB.rawNet.get(idA);
            if (!rawA && !rawB && !fillMissingNeutral) continue;

            const resolved = 仲裁双向势力关系({
                idA,
                idB,
                powerA: metaA.power,
                powerB: metaB.power,
                relAToB: rawA,
                relBToA: rawB
            });
            resolvedNets.get(idA)![idB] = resolved.relAToB;
            resolvedNets.get(idB)![idA] = resolved.relBToA;
        }
    }

    return list.map((faction, index) => ({
        ...faction,
        关系网: resolvedNets.get(orderedIds[index]) || {}
    }));
};

export const 构建势力名称索引 = (factions: unknown): Map<string, string> => {
    const index = new Map<string, string>();
    (Array.isArray(factions) ? factions : []).forEach((item, arrayIndex) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const record = item as Record<string, unknown>;
        const id = 取文本(record.ID) || `faction-${arrayIndex + 1}`;
        const name = 取势力显示名(record, `势力 ${arrayIndex + 1}`);
        index.set(id, name);
        index.set(name, name);
    });
    return index;
};

export const 解析势力关系条目 = (
    relationNet: unknown,
    nameIndex: Map<string, string>
): Array<{ targetId: string; targetName: string; relation: string }> => {
    const relations: Array<{ targetId: string; targetName: string; relation: string }> = [];
    const pushRelation = (targetRaw: unknown, relationRaw: unknown) => {
        const targetId = 取文本(targetRaw);
        if (!targetId) return;
        relations.push({
            targetId,
            targetName: nameIndex.get(targetId) || targetId,
            relation: 规范关系(relationRaw)
        });
    };

    if (Array.isArray(relationNet)) {
        relationNet.forEach((item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return;
            const record = item as Record<string, unknown>;
            const explicitTarget = record.势力 ?? record.名称 ?? record.ID ?? record.target ?? record.targetId;
            if (explicitTarget) {
                pushRelation(explicitTarget, record.关系 ?? record.relation ?? record.类型 ?? record.type);
                return;
            }
            const [key, value] = Object.entries(record)[0] || [];
            if (key) pushRelation(key, value);
        });
        return relations;
    }

    if (relationNet && typeof relationNet === 'object') {
        Object.entries(relationNet as Record<string, unknown>).forEach(([key, value]) => {
            pushRelation(key, value);
        });
    }

    return relations;
};

/**
 * 保证无向势力图任意两方之间至多一条、且绝不同时出现「友好+敌对」矛盾边，
 * 并基于全部有效势力节点按 C(N, 2) 补齐缺失的中立关系线。
 */
export const 校验势力关系完全图 = (
    nodeCount: number,
    edges: Array<{ sourceId: string; targetId: string }>
): { expectedEdgeCount: number; actualEdgeCount: number; valid: boolean } => {
    const n = Math.max(0, Math.floor(nodeCount));
    const expectedEdgeCount = (n * (n - 1)) / 2;
    const pairSet = new Set(
        edges.map((e) => [e.sourceId, e.targetId].sort().join('||'))
    );
    return {
        expectedEdgeCount,
        actualEdgeCount: edges.length,
        valid: edges.length === expectedEdgeCount && pairSet.size === expectedEdgeCount
    };
};

export const 构建势力关系边列表 = (
    factions: unknown,
    extraNodes?: Array<{ id: string; name: string }>
): 势力关系边[] => {
    const list = Array.isArray(factions) ? factions : [];
    const nameIndex = 构建势力名称索引(list);
    const orderedNodes: Array<{ id: string; name: string; power: number }> = [];
    const seenNodeIds = new Set<string>();
    const canonicalByKey = new Map<string, { id: string; name: string; power: number }>();

    const registerNode = (id: string, name: string, power = 5) => {
        if (!id || seenNodeIds.has(id)) return;
        seenNodeIds.add(id);
        const node = { id, name, power };
        orderedNodes.push(node);
        canonicalByKey.set(id, node);
        if (name && !canonicalByKey.has(name)) {
            canonicalByKey.set(name, node);
        }
    };

    list.forEach((item, arrayIndex) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const record = item as Record<string, unknown>;
        const id = 取文本(record.ID) || `faction-${arrayIndex + 1}`;
        const name = 取势力显示名(record, nameIndex.get(id) || `势力 ${arrayIndex + 1}`);
        const power = Number(record.实力等级) || 5;
        registerNode(id, name, power);
    });
    (extraNodes || []).forEach((node) => registerNode(node.id, node.name));

    const directedClaims = new Map<string, {
        first: { id: string; name: string; power: number };
        second: { id: string; name: string; power: number };
        relFirstToSecond?: string;
        relSecondToFirst?: string;
    }>();

    list.forEach((item, arrayIndex) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const record = item as Record<string, unknown>;
        const sourceId = 取文本(record.ID) || `faction-${arrayIndex + 1}`;
        const sourceNode = canonicalByKey.get(sourceId);
        if (!sourceNode) return;
        解析势力关系条目(record.关系网, nameIndex).forEach((relation) => {
            const targetNode = canonicalByKey.get(relation.targetId) || canonicalByKey.get(relation.targetName);
            if (!targetNode || targetNode.id === sourceNode.id) return;
            const [first, second] = sourceNode.id <= targetNode.id
                ? [sourceNode, targetNode]
                : [targetNode, sourceNode];
            const pairKey = `${first.id}||${second.id}`;
            const entry = directedClaims.get(pairKey) || { first, second };
            if (sourceNode.id === first.id) {
                entry.relFirstToSecond = relation.relation;
            } else {
                entry.relSecondToFirst = relation.relation;
            }
            directedClaims.set(pairKey, entry);
        });
    });

    const pairBest = new Map<string, 势力关系边>();
    directedClaims.forEach((claim, pairKey) => {
        const resolved = 仲裁双向势力关系({
            idA: claim.first.id,
            idB: claim.second.id,
            powerA: claim.first.power,
            powerB: claim.second.power,
            relAToB: claim.relFirstToSecond,
            relBToA: claim.relSecondToFirst
        });
        if (resolved.directed) {
            const vassal = resolved.vassalSide === 'A' ? claim.first : claim.second;
            const suzerain = resolved.vassalSide === 'A' ? claim.second : claim.first;
            pairBest.set(pairKey, {
                sourceId: vassal.id,
                sourceName: vassal.name,
                targetId: suzerain.id,
                targetName: suzerain.name,
                relation: resolved.edgeRelation,
                directed: true
            });
            return;
        }
        pairBest.set(pairKey, {
            sourceId: claim.first.id,
            sourceName: claim.first.name,
            targetId: claim.second.id,
            targetName: claim.second.name,
            relation: resolved.edgeRelation
        });
    });

    // 按 C(N, 2) 补全所有节点两两之间缺失的默认「中立」关系边
    const edges: 势力关系边[] = [];
    for (let i = 0; i < orderedNodes.length; i += 1) {
        for (let j = i + 1; j < orderedNodes.length; j += 1) {
            const a = orderedNodes[i];
            const b = orderedNodes[j];
            const [first, second] = a.id <= b.id ? [a, b] : [b, a];
            const pairKey = `${first.id}||${second.id}`;
            edges.push(pairBest.get(pairKey) || {
                sourceId: first.id,
                sourceName: first.name,
                targetId: second.id,
                targetName: second.name,
                relation: '中立'
            });
        }
    }

    return edges;
};

export const 归类势力关系色调 = (relation: string): 势力关系色调 => {
    const text = 取文本(relation);
    if (/敌|仇|冲突|战争|围剿|敌对|hostile/i.test(text)) return 'bad';
    if (/友|盟|联盟|同盟|亲善|合作|友好|附属|宗主|从属|附庸|ally|alliance|friendly|vassal|suzerain/i.test(text)) return 'good';
    return 'neutral';
};

/**
 * 计算单向有向边（如 `附属` → `宗主`）的视觉箭头位置与像素旋转角，
 * 让箭头落在连线中段偏宗主侧且不会被节点圆圈遮挡。
 */
export const 计算有向边箭头坐标 = (
    edge: Pick<势力关系图边, 'sourceX' | 'sourceY' | 'targetX' | 'targetY'>,
    aspectRatio = 16 / 9
): { x: number; y: number; angleDeg: number } => {
    const dx = edge.targetX - edge.sourceX;
    const dy = edge.targetY - edge.sourceY;
    const dxAspect = dx * aspectRatio;
    const distAspect = Math.hypot(dxAspect, dy);
    const t = distAspect > 36 ? 0.62 : 0.5;
    return {
        x: edge.sourceX + dx * t,
        y: edge.sourceY + dy * t,
        angleDeg: (Math.atan2(dy, dxAspect) * 180) / Math.PI
    };
};

export const 构建势力关系图数据 = (factions: unknown, playerFactionId?: string, playerSect?: { ID?: string; 名称?: string }): {
    nodes: 势力关系图节点[];
    edges: 势力关系图边[];
} => {
    const list = Array.isArray(factions) ? factions : [];
    const rawNodes: 势力关系图节点[] = list
        .map((item, index) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            const record = item as Record<string, unknown>;
            const id = 取文本(record.ID) || `faction-${index + 1}`;
            const name = 取势力显示名(record, `势力 ${index + 1}`);
            const scope = 取势力范围(record);
            return {
                id,
                name,
                scope,
                reputation: 读取主角声望(record.主角声望),
                x: 50,
                y: 50
            };
        })
        .filter(Boolean) as 势力关系图节点[];
    const membershipKeys = [playerFactionId, playerSect?.ID, playerSect?.名称].map(取文本).filter(key => !是否无门派标识(key));
    if (membershipKeys.length) {
        const affiliated = membershipKeys.map(key => rawNodes.find(node => node.id === key)).find(Boolean)
            || membershipKeys.map(key => rawNodes.filter(node => node.name === key)).find(matches => matches.length === 1)?.[0];
        if (affiliated) affiliated.isPlayerFaction = true;
        else {
            const name = [playerSect?.名称, ...membershipKeys].map(取文本).find(key => !是否无门派标识(key) && !是内部ID(key));
            rawNodes.push({ id: membershipKeys[0], name: name || '所属势力', scope: '未分域', isPlayerFaction: true, x: 50, y: 50 });
        }
    }
    const scopeNames = Array.from(new Set(rawNodes.map(node => node.scope)));
    const scopeCenters = new Map<string, { x: number; y: number }>();
    scopeNames.forEach((scope, index) => {
        const totalScopes = Math.max(scopeNames.length, 1);
        if (totalScopes === 1) {
            scopeCenters.set(scope, { x: 50, y: 50 });
            return;
        }
        const angle = (Math.PI * 2 * index / totalScopes) - Math.PI / 2;
        const radius = totalScopes <= 2 ? 24 : 30;
        scopeCenters.set(scope, {
            x: 50 + Math.cos(angle) * radius,
            y: 50 + Math.sin(angle) * radius
        });
    });
    const nodes = rawNodes.map((node) => {
        const sameScope = rawNodes.filter(item => item.scope === node.scope);
        const index = sameScope.findIndex(item => item.id === node.id);
        const center = scopeCenters.get(node.scope) || { x: 50, y: 50 };
        const total = Math.max(sameScope.length, 1);
        if (total === 1) return { ...node, x: center.x, y: center.y };
        const angle = (Math.PI * 2 * index / total) - Math.PI / 2;
        const radius = scopeNames.length === 1
            ? (total <= 2 ? 26 : total <= 8 ? 34 : 39)
            : (total <= 2 ? 9 : total <= 5 ? 13 : 16);
        return {
            ...node,
            x: Math.max(8, Math.min(92, center.x + Math.cos(angle) * radius)),
            y: Math.max(8, Math.min(92, center.y + Math.sin(angle) * radius))
        };
    });
    const nodeByKey = new Map<string, 势力关系图节点>();
    nodes.forEach((node) => {
        nodeByKey.set(node.id, node);
        nodeByKey.set(node.name, node);
    });

    const edges = 构建势力关系边列表(list, nodes.map((n) => ({ id: n.id, name: n.name })))
        .map((edge) => {
            const source = nodeByKey.get(edge.sourceId) || nodeByKey.get(edge.sourceName);
            const target = nodeByKey.get(edge.targetId) || nodeByKey.get(edge.targetName);
            if (!source || !target) return null;
            return {
                ...edge,
                sourceX: source.x,
                sourceY: source.y,
                targetX: target.x,
                targetY: target.y,
                tone: 归类势力关系色调(edge.relation)
            };
        })
        .filter(Boolean) as 势力关系图边[];

    return { nodes, edges };
};
