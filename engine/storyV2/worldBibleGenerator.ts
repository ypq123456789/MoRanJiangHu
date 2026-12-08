import {
    将势力暗账投影为世界势力,
    规范化导演圣经,
    type DirectorWorldBible
} from '../../models/directorBible';
import { 地图层级命名契约, 地图层级命名自检 } from '../../prompts/runtime/mapLayerNaming';
import { readRoomExits } from '../../utils/roomConnections';
import { 列出待补地图分支 } from '../../utils/mapBranchCoverage';
import { 获取世界锚点难度说明 } from '../../prompts/runtime/worldSetup';
import { 规范化文本补全消息链, 请求模型文本, 错误可重试, type 通用消息 } from '../../services/ai/chatCompletionClient';
import { 提取首个标签内容 } from '../../services/ai/storyResponseParser';
import { recordDiagnosticLog } from '../../services/diagnosticLog';
import type { OpeningConfig, 角色数据结构, 地图层级结构, 游戏设置结构 } from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { parseJsonWithRepair } from '../../utils/jsonRepair';
import { 规范化世界纪年, 格式化世界纪年, type 世界纪年结构 } from '../../utils/worldEra';
import { 读取伙伴列表 } from '../../utils/openingCompanion';
import { 题材是否仙侠 } from '../../utils/topicModeProfiles';
import type { StoryV2Config } from './types';

const 地图节点下限 = 24;
const 空间阶梯下限 = 3;
const 势力数量下限 = 6;
const 跨势力账目下限 = 2;
const 核心卡司下限 = 7;
const 伏笔数量下限 = 6;
const 宏观分幕下限 = 4;

const 地图层级深度: Record<string, number> = {
    寰宇: 0,
    大地点: 1,
    中地点: 2,
    小地点: 3,
    区地点: 4,
    子区域: 4,
    子地点: 5
};

/**
 * 地图修补整体替换后，把上一版已有、修补结果漏掉的房间通路补回来。
 * 只补「旧有新无」且对端在修补结果里仍存在的通路；不给原本没有通路的房间新增出口。
 */
const 恢复修补丢失的房间通路 = (previous: 地图层级结构[], repaired: 地图层级结构[]): 地图层级结构[] => {
    const newIds = new Set(repaired.map((n) => n.ID).filter(Boolean));
    const newNames = new Map<string, number>();
    for (const node of repaired) {
        const name = typeof node.名称 === 'string' ? node.名称.trim() : '';
        if (name) newNames.set(name, (newNames.get(name) || 0) + 1);
    }
    const 对端仍存在 = (ref: string): boolean => {
        const text = typeof ref === 'string' ? ref.trim() : '';
        return Boolean(text) && (newIds.has(text) || (newNames.get(text) || 0) > 0);
    };
    // 旧节点索引：ID 优先，名称唯一时兜底（修补模型偶尔会重排 ID）
    const oldById = new Map<string, 地图层级结构>();
    for (const node of previous) if (node.ID) oldById.set(node.ID, node);
    const oldByName = new Map<string, 地图层级结构 | null>();
    for (const node of previous) {
        const name = typeof node.名称 === 'string' ? node.名称.trim() : '';
        if (!name) continue;
        oldByName.set(name, oldByName.has(name) ? null : node);
    }
    return repaired.map((node) => {
        if (node.层级 !== '子地点') return node;
        const old = (node.ID && oldById.get(node.ID)) || oldByName.get(node.名称?.trim() || '') || null;
        const oldExits = readRoomExits(old?.连通房间);
        if (!oldExits.length) return node;
        const keptExits = readRoomExits(node.连通房间);
        const lost = oldExits.filter((ref) => !keptExits.includes(ref) && 对端仍存在(ref));
        if (!lost.length) return node;
        return { ...node, 连通房间: [...keptExits, ...lost] };
    });
};

type MapIssue = {
    message: string;
    nodeId?: string;
    branch?: { parentId: string; depth: number; missing: number };
    needsRebuild?: boolean;
};

const 校验地图树结构 = (mapLayers: 地图层级结构[]): MapIssue[] => {
    if (mapLayers.length < 地图节点下限) {
        return [{ needsRebuild: true, message: `<世界基底>地图层级仅 ${mapLayers.length} 个（需至少 ${地图节点下限} 个完整六层节点）` }];
    }
    const byId = new Map<string, 地图层级结构>();
    for (const node of mapLayers) {
        if (!node.ID || byId.has(node.ID)) {
            return [{ needsRebuild: true, message: `<世界基底>存在空 ID 或重复节点 ID：${node.ID || node.名称}` }];
        }
        byId.set(node.ID, node);
    }
    const roots = mapLayers.filter((n) => n.层级 === '寰宇');
    if (roots.length !== 1 || roots[0].父级ID) {
        return [{ needsRebuild: true, message: '<世界基底>必须有且只有一个没有父级的寰宇根节点' }];
    }
    const issues: MapIssue[] = [];
    for (const node of mapLayers) {
        const tier = 地图层级深度[node.层级];
        if (tier === undefined) {
            issues.push({ nodeId: node.ID, message: `<世界基底>节点「${node.名称}」层级「${node.层级}」非法` });
            continue;
        }
        if (node.层级 === '寰宇') continue;
        const pid = (node.父级ID || '').trim();
        if (!pid) {
            issues.push({ nodeId: node.ID, message: `<世界基底>非根节点「${node.名称}」缺少父级ID` });
            continue;
        }
        if (pid === node.ID) {
            issues.push({ nodeId: node.ID, message: `<世界基底>节点「${node.名称}」父级ID指向自身` });
            continue;
        }
        const parent = byId.get(pid);
        if (!parent) {
            issues.push({ nodeId: node.ID, message: `<世界基底>节点「${node.名称}」的父级ID「${pid}」不存在` });
            continue;
        }
        const parentTier = 地图层级深度[parent.层级];
        if (parentTier === undefined || tier !== parentTier + 1) {
            issues.push({ nodeId: node.ID, message: `<世界基底>节点「${node.名称}」(${node.层级}) 与父节点「${parent.名称}」(${parent.层级}) 层级不相邻` });
        }
    }
    // 每条父边都必须向上恰好一级，合法的边不可能组成环。
    const levels = new Set(mapLayers.map(node => 地图层级深度[node.层级]).filter(Number.isInteger));
    if (levels.size !== 6) issues.push({ message: '<世界基底>须有从寰宇到子地点的完整六层开局分支' });
    for (const gap of 列出待补地图分支(mapLayers)) {
        const parent = byId.get(gap.parentId);
        issues.push({
            branch: { parentId: parent.ID, depth: 地图层级深度[parent.层级], missing: 2 - gap.count },
            message: '大区域缺少可探索分支，请补足每处至少两个直接下级：' + gap.description
        });
    }
    return issues;
};

/** 修补可以分轮完成：先恢复地图及合法父链，再逐个补齐地域分支。最终采用的地图仍要求零问题。 */
const 地图修补有进展 = (before: MapIssue[], after: MapIssue[]): boolean => {
    if (!after.length) return true;
    if (!before.length || after.some(i => i.needsRebuild)) return false;
    if (before.some(i => i.needsRebuild)) return true;
    const oldEdges = before.filter(i => i.nodeId).length;
    const newEdges = after.filter(i => i.nodeId).length;
    if (oldEdges !== newEdges) return newEdges < oldEdges;
    // 补齐一个大陆的地域，会产生下一层的城镇任务。先比较大陆，再比较地域，最后比较城镇。
    const 缺少下级数 = (issues: MapIssue[], depth: number) =>
        issues.reduce((sum, issue) => sum + (issue.branch?.depth === depth ? issue.branch.missing : 0), 0);
    for (const depth of [0, 1, 2]) {
        const oldCount = 缺少下级数(before, depth);
        const newCount = 缺少下级数(after, depth);
        if (oldCount !== newCount) return newCount < oldCount;
    }
    return after.length < before.length;
};

export interface WorldBibleGenerationResult {
    worldPrompt: string;
    mapLayers: 地图层级结构[];
    directorBible: DirectorWorldBible;
    /** 开局纪年锚点；模型未给出有效年份时为 null。 */
    世界纪年: 世界纪年结构 | null;
    rawText: string;
}

const 清理代码块 = (raw: string): string => (
    (raw || '')
        .replace(/^```(?:json|JSON|markdown|text)?\s*/g, '')
        .replace(/\s*```$/g, '')
        .trim()
);

const 解析世界基底块 = (text: string) => {
    if (!text) return null;
    const parsed = parseJsonWithRepair(text).value;
    if (Array.isArray(parsed?.地图层级) || Array.isArray(parsed?.mapLayers)) return parsed;
    // 维云实际会返回「纪年对象, 节点数组」。让 JSON 解析器识别边界，名称和描述中的标点照常保留。
    const pair = Array.isArray(parsed) ? parsed
        : text.startsWith('{') && text.endsWith(']') ? parseJsonWithRepair(`[${text}]`).value : null;
    if (Array.isArray(pair) && pair.length === 2 && pair[0] && Array.isArray(pair[1])) {
        const era = pair[0].世界纪年 ?? pair[0];
        if (typeof era === 'object' && ('开局年份' in era || '纪年名' in era || '年号' in era)) {
            return { 世界纪年: era, 地图层级: pair[1] };
        }
    }
    return parsed;
};

const 规范化地图节点数组 = (raw: unknown, changedParents?: Set<string>): 地图层级结构[] => {
    if (!Array.isArray(raw)) return [];
    const items = raw.flatMap(item => {
        const name = [item?.名称, item?.Name, item?.name].find(value => typeof value === 'string' && value.trim());
        return name ? [{ ...item, 名称: name.trim() }] : [];
    });
    const resolved = items.map((item: any, idx: number) => {
        const id = typeof item.ID === 'string' && item.ID.trim() ? item.ID.trim() : `DT-${String(idx + 1).padStart(3, '0')}`;
        return { ...item, _resolvedId: id };
    });
    const byId = new Map(resolved.map(item => [item._resolvedId, item]));

    const resolveBelonging = (node: any) => {
        const existing = node.归属 && typeof node.归属 === 'object' ? node.归属 : undefined;
        if (existing && !changedParents?.size) return existing;
        const chain: Array<{ 层级: string; 名称: string }> = [];
        let cur = node;
        const visited = new Set<string>();
        while (cur && !visited.has(cur._resolvedId)) {
            visited.add(cur._resolvedId);
            chain.push({ 层级: cur.层级 || '', 名称: String(cur.名称 || '').trim() });
            const pid = typeof cur.父级ID === 'string' ? cur.父级ID.trim() : '';
            cur = pid ? byId.get(pid) : undefined;
        }
        if (existing && !Array.from(visited).some(id => changedParents?.has(id))) return existing;
        const findLayer = (lv: string) => chain.find((c) => c.层级 === lv)?.名称 || '';
        return {
            大地点: findLayer('大地点') || '九州境',
            中地点: findLayer('中地点') || findLayer('大地点') || String(node.名称 || '').trim(),
            小地点: findLayer('小地点') || findLayer('区地点') || findLayer('子地点') || findLayer('中地点') || String(node.名称 || '').trim()
        };
    };

    const resultLayers = resolved.map((item: any) => {
        const x = Number.isFinite(Number(item.坐标X)) ? Number(item.坐标X) : 50;
        const y = Number.isFinite(Number(item.坐标Y)) ? Number(item.坐标Y) : 50;
        const r = Number.isFinite(Number(item.范围半径)) ? Number(item.范围半径) : 10;
        return {
            ID: item._resolvedId,
            名称: String(item.名称).trim(),
            层级: item.层级 || '中地点',
            父级ID: typeof item.父级ID === 'string' ? item.父级ID.trim() : '',
            描述: typeof item.描述 === 'string' ? item.描述.trim() : '',
            ...(typeof item.叙事核心 === 'string' && item.叙事核心.trim() ? { 叙事核心: item.叙事核心.trim() } : {}),
            ...(item.层级 === '子地点' && item.连通房间 ? { 连通房间: readRoomExits(item.连通房间) } : {}),
            归属: resolveBelonging(item),
            锚点坐标: item.锚点坐标 || { x, y },
            网格宽度: Number.isFinite(Number(item.网格宽度)) ? Number(item.网格宽度) : r * 2,
            网格高度: Number.isFinite(Number(item.网格高度)) ? Number(item.网格高度) : r * 2,
            边界四角坐标: Array.isArray(item.边界四角坐标) && item.边界四角坐标.length === 4
                ? item.边界四角坐标
                : [
                    { x: x - r, y: y - r },
                    { x: x + r, y: y - r },
                    { x: x + r, y: y + r },
                    { x: x - r, y: y + r }
                ],
            建筑物ID列表: Array.isArray(item.建筑物ID列表) ? item.建筑物ID列表 : [],
            道路ID列表: Array.isArray(item.道路ID列表) ? item.道路ID列表 : [],
            人物ID列表: Array.isArray(item.人物ID列表) ? item.人物ID列表 : []
        } as 地图层级结构;
    });

    // 注意：这里不要给「同场所的任意房间组」自动补通路。模型没写的门、走廊不能凭空编出来，
    // 否则会被当成事实画进地图、并进入后续回合的地图提示词。主角开局被困的兜底放在
    // 合并世界基底到开场状态 里，只对开局落点房间做一次。
    return resultLayers;
};

const 查找未登记地盘 = (bible: DirectorWorldBible, map: 地图层级结构[]) => {
    const locations = new Set(map.flatMap(node => [node.ID, node.名称]));
    return bible.势力暗账.flatMap(({ id, 名称, 地盘 }) => {
        const 未登记地盘 = 地盘.filter(place => !locations.has(place));
        return 未登记地盘.length ? [{ 势力ID: id, 名称, 未登记地盘 }] : [];
    });
};

/** 只合并本轮点名的错误。已经登记的地盘、无关节点和圣经正文均沿用原稿。 */
const 应用地图引用修正 = (
    res: WorldBibleGenerationResult, mapIssues: MapIssue[], missing: ReturnType<typeof 查找未登记地盘>, raw: string
) => {
    const json = parseJsonWithRepair(清理代码块(提取首个标签内容(raw, '引用修正') || raw)).value;
    if (!json || typeof json !== 'object') return;
    const brokenIds = new Set(mapIssues.map(issue => issue.nodeId).filter(Boolean));
    const missingBranches = new Set(mapIssues.flatMap(issue => issue.branch ? [issue.branch.parentId] : []));
    const missingNames = new Set(missing.flatMap(f => f.未登记地盘));
    const nodes = new Map(res.mapLayers.map(node => [node.ID, node]));
    const existingIds = new Set(nodes.keys());
    const changedIds = new Set<string>();
    const edits = Array.isArray(json.节点修正) ? json.节点修正 : [];
    const proposed = new Map<string, any>();
    for (const edit of edits) {
        if (typeof edit?.ID === 'string' && edit.ID.trim()) proposed.set(edit.ID.trim(), edit);
    }
    // 可以补登记真实地盘及其缺失的上级，拒绝顺带增加无关地点。
    const required = new Set<string>();
    for (const [id, edit] of proposed) {
        if (brokenIds.has(id) || (!nodes.has(id) && (missingNames.has(edit.名称) || missingBranches.has(edit.父级ID)))) required.add(id);
    }
    for (const id of required) {
        const parentId = proposed.get(id)?.父级ID;
        if (!nodes.has(parentId) && proposed.has(parentId)) required.add(parentId);
        // 新增大陆/地域本身也必须提供至少两个直接下级。
        if (!nodes.has(id) && 地图层级深度[proposed.get(id)?.层级] <= 2) {
            for (const [childId, child] of proposed) {
                if (!nodes.has(childId) && child.父级ID === id) required.add(childId);
            }
        }
    }
    for (const id of required) {
        const edit = proposed.get(id);
        const old = nodes.get(id);
        const layer = edit.层级 ?? old?.层级;
        const parent = edit.父级ID ?? old?.父级ID;
        if (!Object.hasOwn(地图层级深度, layer) || layer === '寰宇' || typeof parent !== 'string' || !parent.trim()) continue;
        if (old && old.层级 === '子地点' && layer !== '子地点' && readRoomExits(old.连通房间).length) continue;
        if (!old && (typeof edit.名称 !== 'string' || !edit.名称.trim())) continue;
        nodes.set(id, { ...(old ?? edit), ID: id, 层级: layer, 父级ID: parent.trim() });
        changedIds.add(id);
    }
    if (changedIds.size) {
        // 父节点在同一轮改层级时，模型偶尔仍按旧层级给它补孩子。按修正后的父链验收新节点。
        const additions = Array.from(nodes.values()).filter(n => !existingIds.has(n.ID))
            .sort((a, b) => 地图层级深度[a.层级] - 地图层级深度[b.层级]);
        for (const node of additions) {
            const parent = nodes.get(node.父级ID);
            if (!parent || 地图层级深度[node.层级] !== 地图层级深度[parent.层级] + 1) nodes.delete(node.ID);
        }
        const candidate = 规范化地图节点数组(Array.from(nodes.values()), changedIds);
        const remaining = 校验地图树结构(candidate);
        const oldMessages = new Set(mapIssues.map(issue => issue.message));
        if (地图修补有进展(mapIssues, remaining) || remaining.every(issue => oldMessages.has(issue.message))) {
            res.mapLayers = candidate;
        }
    }

    const ids = new Set(res.mapLayers.map(n => n.ID));
    const locations = new Set([...ids, ...res.mapLayers.map(n => n.名称)]);
    const replacements = new Map<string, string>();
    for (const edit of Array.isArray(json.地盘修正) ? json.地盘修正 : []) {
        if (edit && ids.has(edit.地点ID)) replacements.set(JSON.stringify([edit.势力ID, edit.原地盘]), edit.地点ID);
    }
    for (const faction of res.directorBible.势力暗账) {
        // 少数模型仍按首稿格式返回整个势力账本。只读等长清单中的地盘纠正，不能用空数组抹去原引用。
        const legacy = Array.isArray(json.势力暗账) ? json.势力暗账.find((f: any) => f?.名称 === faction.名称) : undefined;
        faction.地盘 = faction.地盘.map((place, i) => {
            if (locations.has(place)) return place;
            const replacement = replacements.get(JSON.stringify([faction.id, place]))
                ?? (Array.isArray(legacy?.地盘) && legacy.地盘.length === faction.地盘.length ? legacy.地盘[i] : undefined);
            return locations.has(replacement) ? replacement : place;
        });
    }
};

const 评估圣经内容 = (bible: DirectorWorldBible, partnerNames: string[], factionCount?: number): string[] => {
    const issues: string[] = [];
    if (!bible.顶层隐秘秩序 || bible.顶层隐秘秩序.length < 15) issues.push('缺少具体的顶层隐秘秩序/垄断链条');
    if (!bible.核心历史原罪 || bible.核心历史原罪.length < 15) issues.push('缺少核心历史原罪/世界裂痕根源');
    if (bible.空间阶梯.length < 空间阶梯下限) issues.push(`空间阶梯不足（当前 ${bible.空间阶梯.length} 级，需至少 ${空间阶梯下限} 级）`);
    if (factionCount !== undefined && bible.势力暗账.length !== factionCount) {
        issues.push(`势力暗账必须恰好 ${factionCount} 个（当前 ${bible.势力暗账.length} 个）`);
    } else if (factionCount === undefined && bible.势力暗账.length < 势力数量下限) {
        issues.push(`势力暗账不足 ${势力数量下限} 个（当前 ${bible.势力暗账.length} 个）`);
    }
    const missingLeader = bible.势力暗账.filter((f) => !f.领袖 || f.领袖 === '无' || f.领袖 === '暂无');
    if (missingLeader.length > 0) {
        issues.push(`存在无具名领袖的空壳势力：${missingLeader.map((f) => f.名称).join('、')}`);
    }
    const missingCross = bible.势力暗账.filter((f) => !f.跨势力账目 || f.跨势力账目.length < 跨势力账目下限);
    if (missingCross.length > 0) {
        issues.push(`存在跨势力账目不足 ${跨势力账目下限} 条的势力：${missingCross.map((f) => f.名称).join('、')}`);
    }
    if (bible.核心卡司.length < 核心卡司下限) issues.push(`核心卡司不足 ${核心卡司下限} 人（当前 ${bible.核心卡司.length} 人）`);
    const tiers = new Set(bible.核心卡司.map((c) => c.所处层级));
    if (tiers.size < 2) issues.push('核心卡司只集中在单一层级，缺少跨层级角色联动');
    for (const pName of partnerNames) {
        if (pName && !bible.核心卡司.some((c) => c.姓名 === pName)) {
            issues.push(`开局同伴「${pName}」未被写入核心卡司档案与秘密线`);
        }
    }
    if (bible.前史导火索.length < 1) issues.push('缺少开局前数日内已引爆的前史导火索事件');
    if (!bible.主角核心困局.最大威胁源 || !bible.主角核心困局.手中唯一筹码或信息差) {
        issues.push('缺少主角开局根本困局或信息差筹码');
    }
    if (bible.宏观分幕大纲.length < 宏观分幕下限) issues.push(`宏观分幕大纲不足 ${宏观分幕下限} 幕（当前 ${bible.宏观分幕大纲.length} 幕）`);
    if (bible.伏笔台账.length < 伏笔数量下限) issues.push(`伏笔台账不足 ${伏笔数量下限} 枚（当前 ${bible.伏笔台账.length} 枚）`);
    return issues;
};

/**
 * 校验前的兜底：势力已有 1 条跨势力账目、只是没凑够下限时，用已有势力各补一条「暗中制衡」。
 * 这类「只差 1 条」的小缺口不值得整份打回重写（每次重写都要重新掷骰子，可能把已通过的内容也改坏）；
 * 一条都没有的势力仍然留给模型补写，避免凭空编出整张关系网。
 */
const 补足跨势力账目缺口 = (bible: DirectorWorldBible): DirectorWorldBible => {
    const ledgers = bible.势力暗账 || [];
    if (ledgers.length < 2) return bible;
    let changed = false;
    const next = ledgers.map((f, idx) => {
        const ledger = Array.isArray(f.跨势力账目) ? f.跨势力账目 : [];
        if (ledger.length === 0 || ledger.length >= 跨势力账目下限) return f;
        const peers = ledgers.filter((p, i) => i !== idx).map((p) => p.名称).filter((n) => n && n !== f.名称);
        // 模型协议允许 对方势力 填势力 ID（如 FCT-002）：先把 ID 映射为势力名再建 known 集合，
        // 否则「只有一条以 ID 指向 B 的账目」会把 B 误判为未登记，补出第二条仍指向 B 的重复账目
        const idToName = new Map(ledgers.map((p): [string, string] => [p.id, p.名称]));
        const known = new Set(ledger.map((r) => idToName.get(r.对方势力) || r.对方势力));
        const peer = peers.find((n) => !known.has(n)) || peers.find((n) => n) || '';
        if (!peer) return f;
        changed = true;
        return { ...f, 跨势力账目: [...ledger, { 对方势力: peer, 关系: '暗中制衡', 具体渊源: f.真实诉求与暗中图谋 || '争夺核心资源与门路' }] };
    });
    return changed ? { ...bible, 势力暗账: next } : bible;
};

const 确保核心结构兜底 = (
    bible: DirectorWorldBible,
    params: { charData: 角色数据结构; openingConfig: OpeningConfig }
): DirectorWorldBible => {
    const playerName = (params.charData?.姓名 || '').trim();
    const filteredCast = (bible.核心卡司 || [])
        .filter((c) => c && c.姓名 && c.姓名.trim() !== playerName)
        .map((c) => ({
            ...c,
            幕后当前日程: {
                ...c.幕后当前日程,
                行动倒计时回合: Math.min(4, Math.max(1, Number(c.幕后当前日程?.行动倒计时回合) || 2))
            }
        }));
    const next: DirectorWorldBible = {
        ...bible,
        核心卡司: filteredCast
    };

    const enabledPartners = 读取伙伴列表(params.openingConfig);
    for (let idx = enabledPartners.length - 1; idx >= 0; idx -= 1) {
        const { partner, name } = enabledPartners[idx];
        if (!name || name === playerName || next.核心卡司.some((c) => c.姓名 === name)) continue;
        next.核心卡司.unshift({
            id: `CAST-${String(next.核心卡司.length + 1).padStart(3, '0')}`,
            姓名: name,
            性别: (partner.性别 as any) || '女',
            身份与势力: partner.背景名称 || '江湖旁支同路人',
            所处层级: 1,
            生平与过往执念: `${partner.背景描述 || '出身旁支'}，${partner.性格 || '重诺隐忍，深知底层身不由己'}`,
            表层伪装: '稳重可靠的同行伙伴，时刻提醒风险',
            真实诉求与利益底线: '保住自身与至亲生路，不被家族或宗门当作弃子献祭',
            隐藏秘密: `${name}所属支脉近期卷入了一桩涉及高层密令的旧案，正借同行掩护暗中脱身或寻觅生机。`,
            初始认知边界: {
                已知事实: ['主角的过往底色与性情', '自身支脉近期遭遇异常追索的端倪'],
                盲区: ['前史导火索背后的顶层博弈全貌']
            },
            人际渊源: [{ 对象: params.charData.姓名, 真实关系与心思: '自幼相识或患难与共、互为依托，却也各自藏有底牌' }],
            幕后当前日程: {
                当前目标: '在追查收紧前确认一件旧信物的安全去处',
                正在推进的步骤: '借日常同行遮掩行踪，暗中试探主角是否可托付重担',
                行动倒计时回合: 2,
                已触发影响: []
            },
            是否已登场: true
        });
    }

    if (next.宏观分幕大纲.length > 0 && !next.宏观分幕大纲.some((a) => a.当前状态 === '推进中')) {
        next.宏观分幕大纲[0].当前状态 = '推进中';
    }
    const activeAct = next.宏观分幕大纲.find((a) => a.当前状态 === '推进中') || next.宏观分幕大纲[0];
    if (activeAct) next.当前幕次 = activeAct.幕次;

    return next;
};

export const 生成世界与导演圣经V2 = async (params: {
    worldConfig: StoryV2Config['worldConfig'];
    charData: 角色数据结构;
    openingConfig: OpeningConfig;
    apiConfig: 当前可用接口结构;
    extraPrompt?: string;
    signal?: AbortSignal;
    stream?: boolean;
    autoRetry?: boolean;
    onDelta?: (delta: string, accumulated: string) => void;
    onRepair?: (attempt: number, sections: string[]) => void;
    /** 定向修补仍不达标、准备整份重新生成时回调（attempt 从 1 开始）。 */
    onRegenerate?: (attempt: number, issues: string[]) => void;
}): Promise<WorldBibleGenerationResult> => {
    const { worldConfig, charData, openingConfig, apiConfig, extraPrompt, signal, stream = true, onDelta } = params;
    const startedAt = Date.now();
    const difficulty = 获取世界锚点难度说明(worldConfig.difficulty);
    const requestedCount = worldConfig.factionCount;
    const factionCount = typeof requestedCount === 'number' && Number.isInteger(requestedCount) && requestedCount >= 3 && requestedCount <= 15 ? requestedCount : undefined;
    const factionRequirement = factionCount === undefined ? `${势力数量下限} 个及以上` : `恰好 ${factionCount} 个`;
    let requestCount = 0;
    // 默认保留原有的一次结构性重生成。启用自动重试与主剧情一致，总计最多三份草稿。
    const maxDrafts = params.autoRetry ? 3 : 2;
    let repairCount = 0;
    const enabledPartners = 读取伙伴列表(openingConfig);
    const partnerHint = enabledPartners.length > 0
        ? `初始同伴（共 ${enabledPartners.length} 人）：${enabledPartners.map(({ partner, name }) => `${name}（${partner.性别 || '女'}，${partner.背景名称 || ''}，性格：${partner.性格 || ''}，关系：${partner.关系 || '自幼相识'}）`).join('；')}`
        : '无预设初始同伴';

    const systemPrompt = [
        '你是《墨色江湖 2.0》专精《道君》《庆余年》《蛊真人》级长篇因果网文架构的【总编剧兼世界架构师】。',
        '你的任务是构建一台【开局前就已经上了发条的高压因果机器】：',
        '所有势力利益链、跨层级重要角色、前史导火索与伏笔台账都像精密齿轮一样相互咬合，开局即卷入危局与博弈。',
        '你必须严格写出完整规模的结构化设定，绝不允许只用 1~2 条示例敷衍交差。'
    ].join('\n');

    const userPrompt = [
        `请为题材【${openingConfig?.题材模式 || '仙侠'}】世界「${worldConfig.worldName || '太古界'}」一次性生成表层世界观、树状地图基底与【2.0 导演圣经】。`,
        '',
        '【玩家输入与开局锚点】',
        `- 游戏难度：${difficulty.label}（${worldConfig.difficulty || 'normal'}）；${difficulty.资源压力}；${difficulty.失败代价}。`,
        `- 世界规模：${worldConfig.worldSize || '九州宏大'} | 局势：${worldConfig.dynastySetting || '群雄逐鹿，王朝末年'} | 宗门密度：${worldConfig.sectDensity || '林立'} | 天骄氛围：${worldConfig.tianjiaoSetting || '大争之世'}`,
        `- 主角建档：${charData.姓名}（${charData.性别}，${charData.年龄}岁），背景：${charData.出身背景?.名称 || '散修遗孤'}（${charData.出身背景?.描述 || ''}），性格：${charData.性格 || ''}，天赋：${(charData.天赋列表 || []).map((t) => `${t.名称}(${t.描述})`).join('、') || '无'}`,
        `- 建档门派：${charData.所属门派ID || '未填'}；建档职位：${charData.门派职位 || '未填'}。角色设定或开局要求已明确归属时，将该组织列入既定数量的势力暗账，沿用原名；将具名同门写入对应势力的领袖或核心人物，已登场的同门在核心卡司的身份与势力中写明所属组织和职务。散修不强配门派。`,
        `- ${partnerHint}`,
        worldConfig.worldExtraRequirement ? `- 额外要求：${worldConfig.worldExtraRequirement}` : '',
        extraPrompt ? `\n【题材模式/边界系统补充规范】\n${extraPrompt}` : '',
        '',
        '【输出以下三个顶层标签块】直接从 <世界观> 开始。将前史、各方动机、利益关系与伏笔写入对应的导演圣经字段，省略单独的推演草稿。',
        '',
        '<世界观>',
        '写一份 800~1400 字的【表层世界共识】（纯中文散文分段，不使用 Markdown 标题/符号）。涵盖：世界格局、社会阶层、修行/力量境界与代价、当前山雨欲来的社会潜流。只写“世人常识层面的认知”，不剧透底层幕后真相。',
        '</世界观>',
        '',
        '<世界基底>',
        '输出一个 JSON 对象，外层固定为 {"世界纪年":{...},"地图层级":[...]}。所有地点依次写入这个扁平数组，每个节点独占一个对象，通过父级ID连接。',
        '- 世界纪年：`{ "纪年名": "...", "年号": "...", "开局年份": 0, "开局月份": 0, "开局日": 0, "纪年说明": "..." }`。必须依据世界历史沿革给出真实的累计年份（仙侠/武侠通常为数百至数千年，现代题材为公历年份），禁止写成 1 年或留空；月份与日期按开局剧情所处的季节定（1-12 / 1-31）；纪年说明用一句话交代当前年号、在位者与最近一次影响局势的大事。',
        `- 地图层级：至少 ${地图节点下限} 个节点；从唯一寰宇依次下设大地点、中地点、小地点、区地点和子地点，开局所在分支必须包括全部六层。逐个铺满大陆与地域的直接下级，然后深入开局场所；按实际分支数量增加节点。`,
        '先分配至少 15 个地理节点：1 个寰宇→2 个大陆→至少 4 个地域→至少 8 个城镇，每个上级各有两个具名下级。完成后再分配场所和房间的 ID；房间数不能抵消缺少的地域或城镇。',
        '  其中每个节点字段为 `{ "ID": "DT-001", "名称": "...", "层级": "寰宇|大地点|中地点|小地点|区地点|子地点", "父级ID": "...", "描述": "...", "叙事核心": "仅关键地点填写该处的历史隐患或暗流", "坐标X": 50, "坐标Y": 50, "范围半径": 10 }`。',
        地图层级命名契约,
        '先定地图节点 ID，再写势力。村镇下的矿洞、营地、驿站本身属于区地点；洞内矿室、营房才是子地点。逐个核对父级ID的层级。',
        '- 子地点只登记开局已知的房间；只有剧情或设定明确有门、楼梯或直通走廊时，在一端的「连通房间」数组写对端同场所房名，未知空间留待探索。主角开局所在的初始子地点房间必须至少与同场所内一处相邻出入口房间（如正堂连天井/庭院/暗窖/走廊）在「连通房间」中建立通路，严禁让开局所在房间成为无路可走的零通路孤岛。',
        地图层级命名自检,
        '</世界基底>',
        '',
        '<导演圣经>',
        '输出紧凑合法 JSON（仅导演后端可见，放开手脚写透因果、秘密、人物驱动力与长线结构），必须严格匹配以下键名：',
        '{',
        '  "世界观表层摘要": "300字内概括",',
        '  "顶层隐秘秩序": "最高层靠什么规则/稀缺物/执法者垄断天下，世人误以为的规则与真实规则有何偏差",',
        '  "核心历史原罪": "造成如今崩坏/大争局面的源头事件与关键遗物",',
        '  "终局方向与逆推因果": "长线终局可能指向什么破局方向，需要集齐或撬动什么因果",',
        '  "世界设定集": {',
        '    "力量法则与禁忌": [',
        '      { "名称": "力量/体系规则名", "核心法则": "能量如何获得与运转", "层级或阶段": "低阶到顶阶分布", "禁忌与代价": "越境/破戒/枯竭的反噬代价" }',
        '    ],',
        '    "地理风物与特产": [',
        '      { "地域名称": "须对应地图树主要地域", "所属大区": "所属大地点", "风貌与生态": "气候环境与社会风气", "特产与资源": "稀缺产出或垄断物资", "禁区与风险": "死地规则或准入风险" }',
        '    ],',
        '    "文明社会法则": ["货币与黑市规则、阶层制度或组织铁律（2~4条）"],',
        '    "关键奇物台账": [',
        '      { "名称": "重要法宝/遗物/信物名称", "品级与类别": "...", "当前归属": "具体势力或人物名", "已知传闻": "世人只知其一的表面传闻", "底层秘密": "幕后真实作用或隐藏代价" }',
        '    ]',
        '  },',
        '  "空间阶梯": [',
        '    { "层级序号": 1, "层级名称": "底层求生圈", "典型区域": ["..."], "准入壁垒": "...", "核心资源与垄断者": "...", "主要压迫冲突": "..." },',
        '    { "层级序号": 2, "层级名称": "宗门与地方权谋", "典型区域": ["..."], "准入壁垒": "...", "核心资源与垄断者": "...", "主要压迫冲突": "..." },',
        '    { "层级序号": 3, "层级名称": "列国/大洲争锋", "典型区域": ["..."], "准入壁垒": "...", "核心资源与垄断者": "...", "主要压迫冲突": "..." },',
        '    { "层级序号": 4, "层级名称": "顶层秩序破局", "典型区域": ["..."], "准入壁垒": "...", "核心资源与垄断者": "...", "主要压迫冲突": "..." }',
        '  ],',
        '  "前史导火索": [',
        '    { "事件名": "...", "发生时间": "开局前3天", "真实经过": "...", "表层流言版本": "...", "卷入各方": ["..."], "留下的烫手筹码或危机": "必须在第0回合就影响主角处境的具体事物/压力" }',
        '  ],',
        '  "主角核心困局": {',
        '    "开局处境": "绝非普通杂役混日子，而是带着紧迫压力的入局处境",',
        '    "最大威胁源": "谁/哪股势力盯上或压迫主角",',
        '    "手中唯一筹码或信息差": "结合主角天赋/遗孤背景的独特优势或烫手筹码",',
        '    "短中期推进动力": "为什么第0回合就不得不采取行动、结盟或破局"',
        '  },',
        '  "宏观分幕大纲": [',
        '    { "幕次": 1, "标题": "玩家视角可读的当前局势标题（严禁剧透未揭晓伏笔真相）", "核心矛盾": "写当前局势可见危机与矛盾，不要直接剧透暗线真相", "主角目标与破局路径": "...", "关键势力与人物": ["..."], "跃迁至下一幕条件": "...", "当前状态": "推进中" },',
        '    { "幕次": 2, "标题": "...", "核心矛盾": "...", "主角目标与破局路径": "...", "关键势力与人物": ["..."], "跃迁至下一幕条件": "...", "当前状态": "未开始" },',
        '    { "幕次": 3, "标题": "...", "核心矛盾": "...", "主角目标与破局路径": "...", "关键势力与人物": ["..."], "跃迁至下一幕条件": "...", "当前状态": "未开始" },',
        '    { "幕次": 4, "标题": "...", "核心矛盾": "...", "主角目标与破局路径": "...", "关键势力与人物": ["..."], "跃迁至下一幕条件": "...", "当前状态": "未开始" }',
        '  ],',
        '  "势力暗账": [',
        '    { "id": "FCT-001", "名称": "...", "类型": "皇朝|宗门|世家|隐宗|情报|商会", "实力等级": 8, "层级": 3, "领袖": "必须有具体人名，绝不允许填无", "核心人物": ["人名1","人名2"], "内部裂痕": "...", "对外公开立场": "...", "当前态势": "一句话写明该势力当下正在公开进行的动作或局势，禁止千篇一律写表面平稳暗流涌动或蓄势待发", "真实诉求与暗中图谋": "...", "致命弱点或忌讳": "...", "跨势力账目": [{ "对方势力": "FCT-002或势力名", "关系": "敌对|利益互锁|暗中渗透|傀儡控制|表面盟友实则猜忌|宿仇", "具体渊源": "..." }], "地盘": ["从世界基底逐项复制的地点ID"] }',
        '  ],',
        '  "核心卡司": [',
        '    { "id": "CAST-001", "姓名": "...", "性别": "女|男", "身份与势力": "...", "所处层级": 1, "生平与过往执念": "...", "表层伪装": "...", "性格反差": "外冷内热或表面恭顺实则记仇等具体反差", "欲望与软肋": "最渴望得到的筹码与一旦触及就慌乱的软肋", "不可越底线": "绝对不肯让步的底线", "说话与反应脚本": "口吻特征与受试探时的第一反应动作", "真实诉求与利益底线": "...", "隐藏秘密": "...", "初始认知边界": { "已知事实": ["..."], "盲区": ["..."] }, "人际渊源": [{ "对象": "...", "真实关系与心思": "..." }], "幕后当前日程": { "当前目标": "...", "正在推进的步骤": "...", "行动倒计时回合": 2, "已触发影响": [] }, "是否已登场": false }',
        '  ],',
        '  "伏笔台账": [',
        '    { "id": "FS-001", "类型": "物件|流言|人物怪癖|前史旧案|地理异象|身份暗桩", "强度": 8, "表面载体": "看似寻常的载体细节", "底层真相": "真实因果联系", "知情人": ["..."], "盲区人物": ["..."], "建议埋设阶段": "开局第0~2回合", "建议回收阶段": "第1幕高潮或第2幕", "触发或回收条件": "...", "状态": "未埋设" }',
        '  ]',
        '}',
        '</导演圣经>',
        '',
        '【铁律提醒（数组数量硬下限，少于此数将被判不合格打回重写）】',
        '- 世界基底至少 24 个节点，寰宇、大地点、中地点各有至少两个不同的直接下级；不得只用开局路径或房间凑数。',
        '- `宏观分幕大纲` 必须写满 **4 幕**；',
        `- 势力暗账必须生成 **${factionRequirement}**且覆盖地图中不同层级；每个势力须有具名领袖和至少 ${跨势力账目下限} 条跨势力账目。地盘数组逐项复制上方地图的 ID。营地、官道或山脉外围若确为独立地盘，先在地图登记；同一地点始终复用同一 ID。`,
        `- \`核心卡司\` 必须写满 **7 名及以上重要 NPC**（绝不要把主角「${charData.姓名}」自己写进核心卡司列表！），跨越高低 1~4 层级，若有初始同伴必须写入并赋予真实的族内隐患/秘密诉求；NPC 的 \`行动倒计时回合\` 控制在 1~4 回合之间，保证第 2~4 回合就能自然产生外溢连锁波及！`,
        '- `伏笔台账` 必须写满 **6 枚及以上**具体可演的线索伏笔，聚焦物证、流言、胎记怪癖、错期旧案或暗桩，不要写成泛泛黑市买卖！',
        '- 保证输出完全合法的标准 JSON，数组末尾不加多余逗号。'
    ].filter(Boolean).join('\n');

    const buildMessages = (attemptUserPrompt: string, system = systemPrompt): 通用消息[] => 规范化文本补全消息链([
        { role: 'system', content: system },
        { role: 'user', content: attemptUserPrompt }
    ], { 保留System: true, 合并同角色: false });

    const callGen = (reqMsgs: 通用消息[], temperature: number): Promise<string> => {
        signal?.throwIfAborted();
        requestCount++;
        return 请求模型文本(apiConfig, reqMsgs, {
            temperature,
            signal,
            streamOptions: stream
                ? {
                    stream: true,
                    onDelta: (delta, acc) => onDelta?.(delta, acc)
                }
                : undefined
        });
    };

    const parseBundle = (rawText: string) => {
        const worldPrompt = 清理代码块(提取首个标签内容(rawText, '世界观', { 兼容错误闭合: true }) || '');
        const baseBlock = 清理代码块(提取首个标签内容(rawText, '世界基底', { 兼容错误闭合: true }) || '');
        const bibleBlock = 清理代码块(提取首个标签内容(rawText, '导演圣经', { 兼容错误闭合: true }) || '');
        const baseParsed = 解析世界基底块(baseBlock);
        const bibleParsed = bibleBlock ? parseJsonWithRepair<any>(bibleBlock).value : null;
        const mapLayers = 规范化地图节点数组(baseParsed?.地图层级 || baseParsed?.mapLayers || []);
        const 世界纪年 = 规范化世界纪年(baseParsed?.世界纪年);
        const rawBible = 规范化导演圣经(bibleParsed);
        const directorBible = 补足跨势力账目缺口(确保核心结构兜底(rawBible, { charData, openingConfig }));
        return { worldPrompt, mapLayers, directorBible, 世界纪年, rawText };
    };

    const enabledPartnerNames = enabledPartners.map((item) => item.name);
    type Bundle = ReturnType<typeof parseBundle>;
    const evaluate = (candidate: Bundle) => {
        const mapIssues = 校验地图树结构(candidate.mapLayers);
        const bibleIssues = 评估圣经内容(candidate.directorBible, enabledPartnerNames, factionCount);
        const missing = 查找未登记地盘(candidate.directorBible, candidate.mapLayers);
        const needWorld = candidate.worldPrompt.length < 220;
        const issues = [
            ...(needWorld ? ['<世界观>内容过短或缺失'] : []),
            ...mapIssues.map(issue => issue.message), ...bibleIssues,
            ...missing.map(f => `「${f.名称}」的地盘在地图中不存在：${f.未登记地盘.join('、')}`)
        ];
        // 纪年缺失触发修补，但不能单独阻断开局。
        const eraIssues = candidate.世界纪年 ? [] : ['<世界基底>缺少有效的「世界纪年」（需给出累计年份，禁止写成 1 年或留空）'];
        return { mapIssues, bibleIssues, missing, needWorld, issues, eraIssues };
    };

    // 一次完整尝试：首稿 + 最多 2 轮定向修补。返回最终候选与剩余问题。
    const runAttempt = async (attemptUserPrompt: string) => {
        const res = parseBundle(await callGen(buildMessages(attemptUserPrompt), 0.75));
        let assessment = evaluate(res);
        let lastRepairError: unknown = null;

        for (let repairAttempt = 1; repairAttempt <= 2; repairAttempt += 1) {
            const { issues, eraIssues, mapIssues, bibleIssues, missing, needWorld: needWorldPromptRepair } = assessment;
            if (!issues.length && !eraIssues.length) break;
            try {
                signal?.throwIfAborted();
                repairCount++;
                if (!needWorldPromptRepair && !bibleIssues.length && !eraIssues.length && mapIssues.every(issue => issue.nodeId || issue.branch)) {
                    params.onRepair?.(repairAttempt, ['地图与势力引用']);
                    const prompt = [
                        '校对现有地图与势力引用。只返回一个 JSON 对象，格式如下，空的修正数组可省略。',
                        '{"节点修正":[{"ID":"错误节点ID","层级":"正确层级","父级ID":"紧邻上一级的ID"}],"地盘修正":[{"势力ID":"原势力ID","原地盘":"逐字复制未登记地盘","地点ID":"地图中的ID"}]}',
                        '地图层级顺序为 寰宇→大地点→中地点→小地点（村镇）→区地点（营地、矿场等场所）→子地点（场所内的房间）。',
                        '保留地点本身的含义。山脉归大陆，城镇须有真实聚落名。先确认调整后的父级和层级，再补它实际需要的下级。',
                        '分支不足时在节点修正中追加缺少的直接下级，写新 ID、名称、层级、父级ID、描述。新增的大陆和地域也要各有两个不同的直接下级。',
                        '别名只有在确为同一地点时才改指对应 ID。独立地盘缺失时在节点修正里补登记，写新 ID、原地盘名称、层级、父级ID、描述。需要的中间场所也可补登记。保留原势力的控制范围和已知房间通路。',
                        ...mapIssues.map(issue => issue.message),
                        '地图登记表：' + JSON.stringify(res.mapLayers.map(({ ID, 名称, 层级, 父级ID, 描述, 连通房间 }) => ({ ID, 名称, 层级, 父级ID, 描述, 连通房间 }))),
                        '待校对的势力地盘：' + JSON.stringify(missing)
                    ].join('\n');
                    const raw = await callGen(buildMessages(prompt, '你负责校对既有世界地图，只输出本次要求的 JSON 修正。'), 0.25);
                    // 有的模型仍沿用首稿的完整世界基底协议。
                    if (mapIssues.length && 提取首个标签内容(raw, '世界基底')) {
                        const full = parseBundle(raw);
                        if (地图修补有进展(mapIssues, 校验地图树结构(full.mapLayers))) {
                            res.mapLayers = 恢复修补丢失的房间通路(res.mapLayers, full.mapLayers);
                        }
                    }
                    应用地图引用修正(res, mapIssues, missing, raw);
                    res.rawText += `\n\n<!-- REPAIRED_BIBLE_${repairAttempt} -->\n${raw}`;
                    assessment = evaluate(res);
                    continue;
                }
                const needMapRepair = mapIssues.length > 0;
                const needEraRepair = eraIssues.length > 0;
                // 地盘依赖最终地图；先修地图，已合格的圣经留给短引用校对。
                const sections = [
                    needWorldPromptRepair && '世界观',
                    (needMapRepair || needEraRepair) && '世界基底',
                    bibleIssues.length > 0 && '导演圣经'
                ].filter((tag): tag is string => typeof tag === 'string');
                params.onRepair?.(repairAttempt, sections);
                const repairPrompt = [
                    `本次只输出：${sections.map((tag) => `<${tag}>`).join('、')}。使用原协议完整闭合各块，保留已有设定，只修复下列问题。`,
                    ...issues.map((issue) => `- ${issue}`),
                    ...eraIssues.map((issue) => `- ${issue}`),
                    `上一版表层设定：${res.worldPrompt || res.directorBible.世界观表层摘要}`,
                    needMapRepair
                        ? `待修地图：${JSON.stringify(res.mapLayers.map(({ ID, 名称, 层级, 父级ID, 描述, 连通房间 }) => ({ ID, 名称, 层级, 父级ID, 描述, 连通房间 })))}`
                        : needEraRepair
                            ? `已定地点（保持不变，只需补全「世界纪年」）：${res.mapLayers.map(n => n.ID + '=' + n.名称).join('、')}`
                            : `已定地点：${res.mapLayers.map(n => n.ID + '=' + n.名称).join('、')}`,
                    bibleIssues.length ? `待修导演圣经：${JSON.stringify(res.directorBible)}` : `保留已定势力及其地图引用：${JSON.stringify(res.directorBible.势力暗账.map(({ 名称, 地盘 }) => ({ 名称, 地盘 })))}`
                ].join('\n');
                const repairedRaw = await callGen(buildMessages(`${userPrompt}\n\n【按以下修补任务缩小输出范围】\n${repairPrompt}`), 0.55);
                // 兼容仅修圣经时直接返回 JSON 的渠道。逐块验收，避免用错误块覆盖第一次已通过的内容。
                const onlyBible = sections.length === 1 && sections[0] === '导演圣经';
                const repaired = parseBundle(onlyBible && 清理代码块(repairedRaw).startsWith('{') ? `<导演圣经>${repairedRaw}</导演圣经>` : repairedRaw);
                if (needWorldPromptRepair && repaired.worldPrompt.length > res.worldPrompt.length) res.worldPrompt = repaired.worldPrompt;
                const repairedMapIssues = 校验地图树结构(repaired.mapLayers);
                // 从空表、重复 ID 等恢复出可继续校对的地图，也先留作下一轮候选；最终仍要通过全部校验。
                if (needMapRepair && 地图修补有进展(mapIssues, repairedMapIssues)) {
                    // 修补模型常把非待修节点的「连通房间」整个漏掉。整体替换会把已知通路洗掉（生成侧已不再自动连通），
                    // 所以只把「旧节点有、新节点没有、且对端仍存在」的通路补回去；不给原本无通路的房间凭空加门。
                    res.mapLayers = 恢复修补丢失的房间通路(res.mapLayers, repaired.mapLayers);
                }
                // 修补轮只重写了圣经/世界观时，世界基底块为空，不要用它把首轮已生成的纪年覆盖成 null。
                if (repaired.世界纪年) res.世界纪年 = repaired.世界纪年;
                if (bibleIssues.length && 评估圣经内容(repaired.directorBible, enabledPartnerNames, factionCount).length < bibleIssues.length) {
                    res.directorBible = repaired.directorBible;
                }
                res.rawText += `\n\n<!-- REPAIRED_BIBLE_${repairAttempt} -->\n${repairedRaw}`;
                assessment = evaluate(res);
            } catch (err: any) {
                if (err?.name === 'AbortError' || signal?.aborted || !错误可重试(err)) {
                    throw err;
                }
                lastRepairError = err;
            }
        }
        return { res, issues: assessment.issues, repairError: lastRepairError };
    };

    let best: Awaited<ReturnType<typeof runAttempt>> | undefined;
    let lastError: unknown;
    let draftCount = 0;
    const discardedAttempts: string[][] = [];
    for (let attempt = 0; attempt < maxDrafts; attempt++) {
        signal?.throwIfAborted();
        if (attempt) params.onRegenerate?.(attempt, best?.issues ?? [lastError instanceof Error ? lastError.message : '模型请求暂时失败']);
        const prompt = best ? [
            userPrompt, '【上一版被驳回的原因（本次必须全部规避）】',
            ...best.issues.map(issue => `- ${issue}`),
            '请重新完整输出 <世界观>、<世界基底>、<导演圣经> 三个块。'
        ].join('\n') : userPrompt;
        draftCount++;
        try {
            const next = await runAttempt(prompt);
            if (!best || next.issues.length < best.issues.length) best = next;
            lastError = next.repairError;
            if (!next.issues.length) break;
            discardedAttempts.push(next.issues);
        } catch (err: any) {
            if (signal?.aborted || err?.name === 'AbortError' || !错误可重试(err) || !params.autoRetry) throw err;
            lastError = err;
        }
    }
    if (!best) throw lastError;
    const { res, issues } = best;
    if (issues.length) {
        const detail = lastError instanceof Error ? `；最近请求异常：${lastError.message}` : '';
        const error = new Error(`2.0 世界观与导演圣经未通过完整性校验：${issues.join('；')}${detail}（已尝试 ${draftCount} 份草稿、${repairCount} 次定向修补）`);
        error.name = 'WorldBibleValidationError';
        throw error;
    }
    if (discardedAttempts.length) {
        res.rawText += discardedAttempts.map((reasons, i) => `\n\n<!-- DISCARDED_ATTEMPT_${i + 1} -->\n${reasons.join('；')}`).join('');
    }
    if (!res.directorBible.世界观表层摘要) res.directorBible.世界观表层摘要 = res.worldPrompt.slice(0, 500);
    // 把纪年锚点钉进导演圣经，后续所有回合的时间推进都从这里延续年份，不会再退回 1 年。
    if (res.世界纪年) {
        const eraLine = `【世界纪年】${格式化世界纪年(res.世界纪年)}${res.世界纪年.纪年说明 ? `。${res.世界纪年.纪年说明}` : ''}`;
        if (!res.directorBible.世界观表层摘要.includes('【世界纪年】')) {
            res.directorBible.世界观表层摘要 = `${res.directorBible.世界观表层摘要}\n${eraLine}`.trim();
        }
        res.worldPrompt = res.worldPrompt.includes('【世界纪年】')
            ? res.worldPrompt
            : `${res.worldPrompt.trim()}\n\n${eraLine}`;
    }

    // 领袖空缺的兜底（校验已拦住「无具名领袖」，这里只是保险）；跨势力账目的补足已前移到 parseBundle 的校验前兜底。
    res.directorBible.势力暗账.forEach((f) => {
        if (!f.领袖) {
            f.领袖 = f.核心人物[0] || `${f.名称}执掌者`;
        }
    });

    recordDiagnosticLog('info', ['2.0 开局世界观生成完成', {
        model: apiConfig.model,
        elapsedMs: Date.now() - startedAt,
        requestCount,
        draftCount,
        repairCount,
        worldPromptLength: res.worldPrompt.length,
        mapLayerCount: res.mapLayers.length,
        factionCount: res.directorBible.势力暗账.length,
        castCount: res.directorBible.核心卡司.length,
        actCount: res.directorBible.宏观分幕大纲.length
    }]);
    return res;
};

export const 从圣经初始化世界势力与社交 = (
    bible: DirectorWorldBible,
    mapLayers: 地图层级结构[],
    openingConfig: OpeningConfig,
    charData: 角色数据结构,
    gameConfig?: Pick<游戏设置结构, '启用修炼体系'>
) => {
    const factions = 将势力暗账投影为世界势力(bible.势力暗账, mapLayers);
    const enabledPartners = 读取伙伴列表(openingConfig);
    const partnerNameSet = new Set(enabledPartners.map((item) => item.name));
    const cultivationEnabled = gameConfig?.启用修炼体系 !== false;
    const isXianxia = 题材是否仙侠(openingConfig?.题材模式);
    const resolveRealmByTier = (tier: number): string => {
        if (!cultivationEnabled) return '';
        if (isXianxia) return tier >= 3 ? '金丹期' : (tier === 2 ? '筑基期' : '炼气期');
        return tier >= 3 ? '宗师境' : (tier === 2 ? '一流高手' : '初入江湖');
    };
    const castAsSocial = bible.核心卡司
        // 建立世界时玩家还没看过开局正文；其他卡司待正文提供公开依据后再建档。
        .filter((c) => partnerNameSet.has(c.姓名))
        .map((c) => ({
            id: c.id,
            姓名: c.姓名,
            性别: c.性别,
            身份: c.身份与势力,
            境界: resolveRealmByTier(Number(c.所处层级) || 1),
            简介: `${c.生平与过往执念}。日常表现：${c.表层伪装}。`,
            核心性格特征: c.表层伪装,
            关系: c.人际渊源.find((t) => t.对象 === charData.姓名)?.真实关系与心思 || '同行/交集之人',
            好感度: partnerNameSet.has(c.姓名) ? 60 : 35,
            是否在场: partnerNameSet.has(c.姓名),
            是否队友: partnerNameSet.has(c.姓名),
            ...(partnerNameSet.has(c.姓名) ? { 来源: '开局伙伴', 是否主要角色: true, 保留开局伙伴设定属性: true } : {}),
            记忆: []
        }));

    return { factions, initialSocial: castAsSocial };
};
