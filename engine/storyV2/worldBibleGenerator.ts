import {
    将势力暗账投影为世界势力,
    规范化导演圣经,
    type DirectorWorldBible
} from '../../models/directorBible';
import { 地图层级命名契约, 地图层级命名自检 } from '../../prompts/runtime/mapLayerNaming';
import { readRoomExits } from '../../utils/roomConnections';
import { 查找地图分支缺口 } from '../../utils/mapBranchCoverage';
import { 获取世界锚点难度说明 } from '../../prompts/runtime/worldSetup';
import { 规范化文本补全消息链, 请求模型文本, type 通用消息 } from '../../services/ai/chatCompletionClient';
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

const 校验地图树结构 = (mapLayers: 地图层级结构[]): string[] => {
    const issues: string[] = [];
    if (mapLayers.length < 地图节点下限) {
        issues.push(`<世界基底>地图层级仅 ${mapLayers.length} 个（需至少 ${地图节点下限} 个完整六层节点）`);
        return issues;
    }
    const byId = new Map<string, 地图层级结构>();
    for (const node of mapLayers) {
        if (!node.ID || byId.has(node.ID)) {
            issues.push(`<世界基底>存在空 ID 或重复节点 ID：${node.ID || node.名称}`);
            return issues;
        }
        byId.set(node.ID, node);
    }
    const roots = mapLayers.filter((n) => n.层级 === '寰宇');
    if (roots.length !== 1 || roots[0].父级ID) {
        issues.push('<世界基底>必须有且只有一个没有父级的寰宇根节点');
        return issues;
    }
    for (const node of mapLayers) {
        const tier = 地图层级深度[node.层级];
        if (tier === undefined) {
            issues.push(`<世界基底>节点「${node.名称}」层级「${node.层级}」非法`);
            return issues;
        }
        if (node.层级 === '寰宇') continue;
        const pid = (node.父级ID || '').trim();
        if (!pid) {
            issues.push(`<世界基底>非根节点「${node.名称}」缺少父级ID`);
            return issues;
        }
        if (pid === node.ID) {
            issues.push(`<世界基底>节点「${node.名称}」父级ID指向自身`);
            return issues;
        }
        const parent = byId.get(pid);
        if (!parent) {
            issues.push(`<世界基底>节点「${node.名称}」的父级ID「${pid}」不存在`);
            return issues;
        }
        const parentTier = 地图层级深度[parent.层级];
        if (parentTier === undefined || tier !== parentTier + 1) {
            issues.push(`<世界基底>节点「${node.名称}」(${node.层级}) 与父节点「${parent.名称}」(${parent.层级}) 层级不相邻`);
            return issues;
        }
        // Check cycle
        const visited = new Set<string>([node.ID]);
        let cursor: 地图层级结构 | undefined = parent;
        while (cursor && cursor.层级 !== '寰宇') {
            if (visited.has(cursor.ID)) {
                issues.push(`<世界基底>节点「${node.名称}」存在父子循环引用`);
                return issues;
            }
            visited.add(cursor.ID);
            cursor = cursor.父级ID ? byId.get(cursor.父级ID) : undefined;
        }
    }
    const levels = new Set(mapLayers.map(node => 地图层级深度[node.层级]));
    if (levels.size !== 6) issues.push('<世界基底>须有从寰宇到子地点的完整六层开局分支');
    const gaps = 查找地图分支缺口(mapLayers);
    if (gaps.length) issues.push('大区域缺少可探索分支，请补足每处至少两个直接下级：' + gaps.join('、'));
    return issues;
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

const 规范化地图节点数组 = (raw: unknown): 地图层级结构[] => {
    if (!Array.isArray(raw)) return [];
    const items = raw.filter((item: any) => item && typeof item === 'object' && typeof item.名称 === 'string' && item.名称.trim());
    const byId = new Map<string, any>();
    items.forEach((item: any, idx: number) => {
        const id = typeof item.ID === 'string' && item.ID.trim() ? item.ID.trim() : `DT-${String(idx + 1).padStart(3, '0')}`;
        byId.set(id, { ...item, _resolvedId: id });
    });

    const resolveBelonging = (node: any) => {
        const chain: Array<{ 层级: string; 名称: string }> = [];
        let cur = node;
        const visited = new Set<string>();
        while (cur && !visited.has(cur._resolvedId)) {
            visited.add(cur._resolvedId);
            chain.push({ 层级: cur.层级 || '', 名称: String(cur.名称 || '').trim() });
            const pid = typeof cur.父级ID === 'string' ? cur.父级ID.trim() : '';
            cur = pid ? byId.get(pid) : undefined;
        }
        const findLayer = (lv: string) => chain.find((c) => c.层级 === lv)?.名称 || '';
        return {
            大地点: findLayer('大地点') || '九州境',
            中地点: findLayer('中地点') || findLayer('大地点') || String(node.名称 || '').trim(),
            小地点: findLayer('小地点') || findLayer('区地点') || findLayer('子地点') || findLayer('中地点') || String(node.名称 || '').trim()
        };
    };

    const resultLayers = Array.from(byId.values()).map((item: any) => {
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
            归属: item.归属 && typeof item.归属 === 'object' ? item.归属 : resolveBelonging(item),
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

const 评估圣经完整度 = (bible: DirectorWorldBible, map: 地图层级结构[], partnerNames: string[], factionCount?: number): string[] => {
    const issues: string[] = [];
    if (!bible.顶层隐秘秩序 || bible.顶层隐秘秩序.length < 15) issues.push('缺少具体的顶层隐秘秩序/垄断链条');
    if (!bible.核心历史原罪 || bible.核心历史原罪.length < 15) issues.push('缺少核心历史原罪/世界裂痕根源');
    if (bible.空间阶梯.length < 空间阶梯下限) issues.push(`空间阶梯不足（当前 ${bible.空间阶梯.length} 级，需至少 ${空间阶梯下限} 级）`);
    if (factionCount !== undefined && bible.势力暗账.length !== factionCount) {
        issues.push(`势力暗账必须恰好 ${factionCount} 个（当前 ${bible.势力暗账.length} 个）`);
    } else if (factionCount === undefined && bible.势力暗账.length < 势力数量下限) {
        issues.push(`势力暗账不足 ${势力数量下限} 个（当前 ${bible.势力暗账.length} 个）`);
    }
    const locations = new Set(map.flatMap(node => [node.ID, node.名称]));
    for (const faction of bible.势力暗账) {
        const unknown = faction.地盘.filter(place => !locations.has(place));
        if (unknown.length) issues.push(`「${faction.名称}」的地盘在地图中不存在：${unknown.join('、')}`);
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
    // 硬性失败（地图节点数不足等「规模不够」的问题）时，整份重新生成的最多次数。
    // 定向修补会把残缺骨架喂回模型让它「在错误基础上修」，对规模不足几乎无效，这种情况必须整份重来。
    const 整体重生成上限 = 1;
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
        '写一份 800~1400 字的【表层世界共识】（纯中文散文分段，不使用 Markdown 标题/符号）。涵盖：世界格局、四级空间与阶层生态、修行/力量境界与代价、当前山雨欲来的社会潜流。只写“世人常识层面的认知”，不剧透底层幕后真相。',
        '</世界观>',
        '',
        '<世界基底>',
        '输出紧凑合法 JSON，包含：',
        '- 世界纪年：`{ "纪年名": "...", "年号": "...", "开局年份": 0, "开局月份": 0, "开局日": 0, "纪年说明": "..." }`。必须依据世界历史沿革给出真实的累计年份（仙侠/武侠通常为数百至数千年，现代题材为公历年份），禁止写成 1 年或留空；月份与日期按开局剧情所处的季节定（1-12 / 1-31）；纪年说明用一句话交代当前年号、在位者与最近一次影响局势的大事。',
        `- 地图层级：至少 ${地图节点下限} 个节点；从唯一寰宇依次下设大地点、中地点、小地点、区地点和子地点，开局所在分支必须包括全部六层。逐个铺满大陆与地域的直接下级，然后深入开局场所；按实际分支数量增加节点。`,
        '  其中每个节点字段为 `{ "ID": "DT-001", "名称": "...", "层级": "寰宇|大地点|中地点|小地点|区地点|子地点", "父级ID": "...", "描述": "...", "叙事核心": "仅关键地点填写该处的历史隐患或暗流", "坐标X": 50, "坐标Y": 50, "范围半径": 10 }`。',
        地图层级命名契约,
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
        '    { "id": "FCT-001", "名称": "...", "类型": "皇朝|宗门|世家|隐宗|情报|商会", "实力等级": 8, "层级": 3, "领袖": "必须有具体人名，绝不允许填无", "核心人物": ["人名1","人名2"], "内部裂痕": "...", "对外公开立场": "...", "当前态势": "一句话写明该势力当下正在公开进行的动作或局势，禁止千篇一律写表面平稳暗流涌动或蓄势待发", "真实诉求与暗中图谋": "...", "致命弱点或忌讳": "...", "跨势力账目": [{ "对方势力": "FCT-002或势力名", "关系": "敌对|利益互锁|暗中渗透|傀儡控制|表面盟友实则猜忌|宿仇", "具体渊源": "..." }], "地盘": ["对应地图节点名"] }',
        '  ],',
        '  "核心卡司": [',
        '    { "id": "CAST-001", "姓名": "...", "性别": "女|男", "身份与势力": "...", "所处层级": 1, "生平与过往执念": "...", "表层伪装": "...", "性格反差": "外冷内热或表面恭顺实则记仇等具体反差", "欲望与软肋": "最渴望得到的筹码与一旦触及就慌乱的软肋", "不可越底线": "绝对不肯让步的底线", "说话与反应脚本": "口吻特征与受试探时的第一反应动作", "真实诉求与利益底线": "...", "隐藏秘密": "...", "初始认知边界": { "已知事实": ["..."], "盲区": ["..."] }, "人际渊源": [{ "对象": "...", "真实关系与心思": "..." }], "幕后当前日程": { "当前目标": "...", "正在推进的步骤": "...", "行动倒计时回合": 2, "已触发影响": [] }, "是否已登场": false }',
        '  ],',
        '  "伏笔台账": [',
        '    { "id": "FS-001", "类型": "物件|流言|人物怪癖|前史旧案|地理异象|身份暗桩", "强度": 8, "表面载体": "看似寻常的载体细节", "底层真相": "真实因果联系", "知情人": ["..."], "盲区人物": ["..."], "建议埋设阶段": "开局第0~2回合", "建议回收阶段": "第1幕高潮或第2幕", "触发或回收条件": "...", "状态": "未埋设" }',
        '  ]',
        '}',
        '',
        '【铁律提醒（数组数量硬下限，少于此数将被判不合格打回重写）】',
        '- 世界基底至少 24 个节点，寰宇、大地点、中地点各有至少两个不同的直接下级；不得只用开局路径或房间凑数。',
        '- `宏观分幕大纲` 必须写满 **4 幕**；',
        `- 势力暗账必须生成 **${factionRequirement}**且覆盖地图中不同层级；每个势力须有具名领袖和至少 ${跨势力账目下限} 条跨势力账目。地盘必须逐项写已生成的地图节点名或 ID。`,
        `- \`核心卡司\` 必须写满 **7 名及以上重要 NPC**（绝不要把主角「${charData.姓名}」自己写进核心卡司列表！），跨越高低 1~4 层级，若有初始同伴必须写入并赋予真实的族内隐患/秘密诉求；NPC 的 \`行动倒计时回合\` 控制在 1~4 回合之间，保证第 2~4 回合就能自然产生外溢连锁波及！`,
        '- `伏笔台账` 必须写满 **6 枚及以上**具体可演的线索伏笔，聚焦物证、流言、胎记怪癖、错期旧案或暗桩，不要写成泛泛黑市买卖！',
        '- 保证输出完全合法的标准 JSON，数组末尾不加多余逗号。'
    ].filter(Boolean).join('\n');

    const buildMessages = (attemptUserPrompt: string): 通用消息[] => 规范化文本补全消息链([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: attemptUserPrompt }
    ], { 保留System: true, 合并同角色: false });

    const callGen = (reqMsgs: 通用消息[], temperature: number): Promise<string> => {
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
        const baseParsed = baseBlock ? parseJsonWithRepair<any>(baseBlock).value : null;
        const bibleParsed = bibleBlock ? parseJsonWithRepair<any>(bibleBlock).value : null;
        const mapLayers = 规范化地图节点数组(baseParsed?.地图层级 || baseParsed?.mapLayers || []);
        const 世界纪年 = 规范化世界纪年(baseParsed?.世界纪年);
        const rawBible = 规范化导演圣经(bibleParsed);
        const directorBible = 补足跨势力账目缺口(确保核心结构兜底(rawBible, { charData, openingConfig }));
        return { worldPrompt, mapLayers, directorBible, 世界纪年, rawText };
    };

    const enabledPartnerNames = enabledPartners.map((item) => item.name);
    const countIssues = (candidate: WorldBibleGenerationResult) => [
        ...(!candidate.worldPrompt || candidate.worldPrompt.length < 220 ? ['<世界观>内容过短或缺失'] : []),
        ...校验地图树结构(candidate.mapLayers),
        ...评估圣经完整度(candidate.directorBible, candidate.mapLayers, enabledPartnerNames, factionCount)
    ];
    // 纪年缺失 / 无效不算致命结构问题（不能因此中断开局），但必须触发修补轮，否则开局时间会静默退回第 1 年。
    const 纪年问题 = (candidate: WorldBibleGenerationResult): string[] =>
        candidate.世界纪年 ? [] : ['<世界基底>缺少有效的「世界纪年」（需给出累计年份 >= 1，禁止写成 1 年或留空）'];

    type Bundle = ReturnType<typeof parseBundle>;
    const evaluate = (candidate: Bundle) => ({
        issues: countIssues(candidate),
        eraIssues: 纪年问题(candidate)
    });

    // 一次完整尝试：首稿 + 最多 2 轮定向修补。返回最终候选与剩余问题。
    const runAttempt = async (attemptUserPrompt: string): Promise<{ res: Bundle; issues: string[]; eraIssues: string[]; repairError: unknown }> => {
        const res = parseBundle(await callGen(buildMessages(attemptUserPrompt), 0.75));
        let { issues, eraIssues } = evaluate(res);
        let lastRepairError: unknown = null;

        // Up to 2 targeted repair/regenerate passes if structural count gates failed
        for (let repairAttempt = 1; repairAttempt <= 2 && (issues.length > 0 || eraIssues.length > 0); repairAttempt += 1) {
            try {
                const needMapRepair = 校验地图树结构(res.mapLayers).length > 0;
                const needWorldPromptRepair = !res.worldPrompt || res.worldPrompt.length < 220;
                const needEraRepair = eraIssues.length > 0;
                const bibleIssues = 评估圣经完整度(res.directorBible, res.mapLayers, enabledPartnerNames, factionCount);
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
                if (needMapRepair && repaired.mapLayers.length && 校验地图树结构(repaired.mapLayers).length === 0) {
                    // 修补模型常把非待修节点的「连通房间」整个漏掉。整体替换会把已知通路洗掉（生成侧已不再自动连通），
                    // 所以只把「旧节点有、新节点没有、且对端仍存在」的通路补回去；不给原本无通路的房间凭空加门。
                    res.mapLayers = 恢复修补丢失的房间通路(res.mapLayers, repaired.mapLayers);
                }
                // 修补轮只重写了圣经/世界观时，世界基底块为空，不要用它把首轮已生成的纪年覆盖成 null。
                if (repaired.世界纪年) res.世界纪年 = repaired.世界纪年;
                else if (needEraRepair && repaired.mapLayers.length && 校验地图树结构(repaired.mapLayers).length === 0 && !res.mapLayers.length) res.mapLayers = repaired.mapLayers;
                const remainingBibleIssues = 评估圣经完整度(res.directorBible, res.mapLayers, enabledPartnerNames, factionCount);
                if (remainingBibleIssues.length && 评估圣经完整度(repaired.directorBible, res.mapLayers, enabledPartnerNames, factionCount).length < remainingBibleIssues.length) {
                    res.directorBible = repaired.directorBible;
                }
                res.rawText += `\n\n<!-- REPAIRED_BIBLE_${repairAttempt} -->\n${repairedRaw}`;
                ({ issues, eraIssues } = evaluate(res));
            } catch (err: any) {
                if (err?.name === 'AbortError' || signal?.aborted) {
                    throw err;
                }
                lastRepairError = err;
            }
        }
        return { res, issues, eraIssues, repairError: lastRepairError };
    };

    let { res, issues, eraIssues, repairError: lastRepairError } = await runAttempt(userPrompt);
    const discardedAttempts: Array<{ issues: string[]; eraIssues: string[] }> = [];

    // 定向修补两轮后仍有硬伤：不要把问题甩给玩家手动重试，自动整份重新生成。
    // 不带上一版残缺内容（只附上被驳回的原因），避免模型沿着错误骨架继续小修小补。
    for (let regenerateAttempt = 1; regenerateAttempt <= 整体重生成上限 && issues.length > 0; regenerateAttempt += 1) {
        try {
            params.onRegenerate?.(regenerateAttempt, issues);
            discardedAttempts.push({ issues: [...issues], eraIssues: [...eraIssues] });
            const rejectedNotes = [
                `【上一版被驳回的原因（本次必须全部规避，不要重复同样的规模缺口）】`,
                ...issues.map((issue) => `- ${issue}`),
                '请重新完整输出 <世界观>、<世界基底>、<导演圣经> 三个块。'
            ].join('\n');
            const next = await runAttempt(`${userPrompt}\n\n${rejectedNotes}`);
            // 新稿至少要比被驳回的稿更接近合格才采用；否则保留原稿，避免换来一个更差的。
            if (next.issues.length < issues.length || (next.issues.length === 0 && issues.length > 0)) {
                ({ res, issues, eraIssues } = next);
            }
            lastRepairError = next.repairError ?? lastRepairError;
        } catch (err: any) {
            if (err?.name === 'AbortError' || signal?.aborted) {
                throw err;
            }
            lastRepairError = err;
        }
    }

    if (issues.length > 0) {
        const repairDetail = lastRepairError instanceof Error ? `；修补请求异常：${lastRepairError.message}` : '';
        throw new Error(`2.0 世界观与导演圣经未通过完整性校验：${issues.join('；')}${repairDetail}`);
    }
    if (discardedAttempts.length) {
        res.rawText += discardedAttempts.map((d, i) => `\n\n<!-- DISCARDED_ATTEMPT_${i + 1} -->\n${d.issues.join('；')}`).join('');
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
