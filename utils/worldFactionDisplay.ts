import type { 势力结构 } from '../models/world';
import { 归类势力关系色调, 解析势力关系条目 } from './worldFactionRelations';

export interface 势力展示词条 {
    key: 'leader' | 'stance' | 'summary' | 'rift' | 'status';
    label: string;
    text: string;
}

export interface 解析后势力描述 {
    领袖: string;
    公开立场: string;
    暗藏裂痕: string;
    简介: string;
    结构化分段: boolean;
}

export const 通用势力状态模板集合 = new Set([
    '表面平稳，暗流涌动',
    '蓄势待发',
    '表面平静，暗流涌动'
]);

const 清洗片段文本 = (value: string): string => (
    (value || '')
        .trim()
        .replace(/^[；;，,\s]+/, '')
        .replace(/[；;]+$/, '')
        .trim()
);

/**
 * 拆解势力描述中的「领袖」「公开立场」「暗藏裂痕」，兼容旧版 `；` 拼接（含 `。；`）与新版逐行格式。
 */
export const 解析势力描述段落 = (rawDescription: unknown): 解析后势力描述 => {
    const source = typeof rawDescription === 'string'
        ? rawDescription.replace(/\r\n/g, '\n').trim()
        : '';
    if (!source) {
        return { 领袖: '', 公开立场: '', 暗藏裂痕: '', 简介: '', 结构化分段: false };
    }

    let 领袖 = '';
    const 立场列表: string[] = [];
    const 裂痕列表: string[] = [];
    const 其余列表: string[] = [];
    let 结构化分段 = false;

    const rawSegments = source
        .split(/\n+/)
        .flatMap((line) => {
            const trimmed = line.trim();
            if (!trimmed) return [];
            const collected: string[] = [];
            let rest = trimmed;
            const leaderMatch = rest.match(/^领袖\s*[:：]\s*([^\n；;]+?)(?:[；;\n]+|$)/u);
            if (leaderMatch) {
                collected.push(`领袖：${leaderMatch[1].trim()}`);
                rest = rest.slice(leaderMatch[0].length).trim();
            }
            if (rest) {
                const subParts = rest
                    .split(/(?:[；;]\s*(?=(?:暗藏裂痕|内部裂痕|公开立场|对外公开立场|对外立场|领袖)\s*[:：])|(?<=[。！？!?])[；;]\s*)/u)
                    .map((item) => 清洗片段文本(item))
                    .filter(Boolean);
                collected.push(...subParts);
            }
            return collected;
        });

    for (const part of rawSegments) {
        const leaderMatch = part.match(/^领袖\s*[:：]\s*(.+)$/u);
        if (leaderMatch) {
            const value = 清洗片段文本(leaderMatch[1]);
            if (value && !领袖) 领袖 = value;
            结构化分段 = true;
            continue;
        }
        const stanceMatch = part.match(/^(?:公开立场|对外公开立场|对外立场)\s*[:：]\s*(.+)$/u);
        if (stanceMatch) {
            const value = 清洗片段文本(stanceMatch[1]);
            if (value) 立场列表.push(value);
            结构化分段 = true;
            continue;
        }
        const riftMatch = part.match(/^(?:暗藏裂痕|内部裂痕)\s*[:：]\s*(.+)$/u);
        if (riftMatch) {
            const value = 清洗片段文本(riftMatch[1]);
            if (value) 裂痕列表.push(value);
            结构化分段 = true;
            continue;
        }
        其余列表.push(part);
    }

    const 公开立场 = 立场列表.join(' ').trim() || (结构化分段 ? 其余列表.join(' ').trim() : '');
    const 简介 = !结构化分段 ? 其余列表.join(' ').trim() : '';

    return {
        领袖,
        公开立场,
        暗藏裂痕: 裂痕列表.join(' ').trim(),
        简介,
        结构化分段
    };
};

export interface 态势推导输入 {
    rawStatus?: string;
    relations?: Array<{ targetName: string; relation: string }>;
    territory?: string;
    leader?: string;
    powerLevel?: number;
}

/**
 * 为势力生成具象、互不雷同的公开态势文案，避免全势力一律展示「表面平稳，暗流涌动」。
 */
export const 推导势力公开态势 = ({
    rawStatus,
    relations = [],
    territory = '',
    leader = '',
    powerLevel = 0
}: 态势推导输入): string => {
    const trimmedStatus = (rawStatus || '').trim();
    if (trimmedStatus && !通用势力状态模板集合.has(trimmedStatus)) {
        return trimmedStatus;
    }

    const hostiles = relations.filter((item) => 归类势力关系色调(item.relation) === 'bad').map((item) => item.targetName);
    const allies = relations.filter((item) => item.relation === '联盟' || item.relation === '友好').map((item) => item.targetName);
    const suzerains = relations.filter((item) => item.relation === '宗主' || item.relation === '从属').map((item) => item.targetName);
    const vassals = relations.filter((item) => item.relation === '附属').map((item) => item.targetName);
    const area = (territory || '').trim();
    const leaderText = (leader || '').trim();

    if (hostiles.length > 0) {
        const base = `正与${hostiles.slice(0, 2).join('、')}敌对交锋`;
        if (suzerains.length > 0) return `${base}（宗主：${suzerains[0]}）`;
        if (vassals.length > 0) return `${base}（下辖附属${vassals[0]}）`;
        if (allies.length > 0) return `${base}，与${allies[0]}互为声援`;
        return area ? `坐镇${area}，${base}` : base;
    }

    if (suzerains.length > 0) {
        return area ? `驻守${area}，现为${suzerains[0]}附属` : `现为${suzerains[0]}附属势力`;
    }

    if (vassals.length > 0) {
        return area ? `坐镇${area}，统御附属${vassals.slice(0, 2).join('、')}` : `统御附属${vassals.slice(0, 2).join('、')}`;
    }

    if (allies.length > 0) {
        return area ? `立足${area}，与${allies.slice(0, 2).join('、')}联手照应` : `与${allies.slice(0, 2).join('、')}联手共进`;
    }

    if (leaderText && area) {
        return `由${leaderText}坐镇${area}维持门户`;
    }
    if (area) {
        return Number(powerLevel) > 0 ? `盘踞${area}（实力 ${Number(powerLevel)}）` : `驻守${area}一带`;
    }
    return '';
};

/**
 * 将势力信息拆分为带词条说明的独立条目，供桌面端与移动端世界弹窗统一渲染。
 */
export const 构建势力展示词条列表 = (
    faction: Partial<势力结构>,
    factionNameIndex?: Map<string, string>
): 势力展示词条[] => {
    const parsed = 解析势力描述段落(faction?.描述);
    const items: 势力展示词条[] = [];

    if (parsed.领袖) {
        items.push({ key: 'leader', label: '领袖', text: parsed.领袖 });
    }

    if (parsed.公开立场) {
        items.push({ key: 'stance', label: '公开立场', text: parsed.公开立场 });
    } else if (parsed.简介) {
        items.push({ key: 'summary', label: '势力传闻', text: parsed.简介 });
    } else if (!parsed.领袖 && !parsed.暗藏裂痕) {
        items.push({ key: 'summary', label: '势力传闻', text: '暂无势力传闻。' });
    }

    const relations = faction?.关系网 && typeof faction.关系网 === 'object'
        ? 解析势力关系条目(faction.关系网, factionNameIndex || new Map())
            .map((entry) => ({
                targetName: (entry.targetName || entry.targetId || '').trim(),
                relation: entry.relation
            }))
            .filter((entry) => Boolean(entry.targetName))
        : [];

    const visibleStatus = 推导势力公开态势({
        rawStatus: typeof faction?.当前状态 === 'string' ? faction.当前状态 : '',
        relations,
        territory: typeof faction?.地盘归属 === 'string' ? faction.地盘归属 : '',
        leader: parsed.领袖,
        powerLevel: Number(faction?.实力等级) || 0
    });

    if (visibleStatus) {
        items.push({ key: 'status', label: '当前态势', text: visibleStatus });
    }

    if (parsed.暗藏裂痕) {
        items.push({ key: 'rift', label: '暗藏裂痕', text: parsed.暗藏裂痕 });
    }

    return items;
};
