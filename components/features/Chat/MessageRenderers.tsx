import { 去除展示引用括号 } from '../../../utils/displayText';
import React, { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import { 创建可重建懒组件 } from '../../../utils/rebuildableLazyComponent';
import { createPortal } from 'react-dom';
import { JudgmentThoughtBlock, NPC结构, OpeningConfig, 视觉设置结构 } from '../../../types';
import type { 地图层级结构, 势力结构 } from '../../../models/world';
import type { 酒馆沙箱动作 } from '../../../models/system';
import { use图片资源回源预取 } from '../../../hooks/useImageAssetPrefetch';
import { 构建区域文字样式 } from '../../../utils/visualSettings';
import { 获取图片展示地址, 获取图片资源文本地址 } from '../../../utils/imageAssets';
import { 根据差额校正判定结果 } from '../../../utils/judgmentFormat';
import { 获取题材资源文案 } from '../../../utils/resourceLabels';
import { 获取物品已选图标地址, 获取物品候选图标地址列表 } from '../../../utils/itemImage';
import { ItemIconImage } from '../../ui/ItemIconImage';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import { IconHeart, IconEye, IconBattery, IconShield, IconCompass, IconExplosion, IconDice, IconCoins } from '../../ui/Icons';
import SpoilerMaskText from '../Social/SpoilerMaskText';

// 懒加载沙箱 iframe 组件（非酒馆模式零开销）。必须走可重建工厂：
// 裸 React.lazy 在 chunk 加载失败后会永久缓存 rejected payload，
// 主界面边界「重新加载」也救不回来（与 v2.0.59 设置内层页签同类）。
const SandboxedCard = 创建可重建懒组件('sandboxed-card', () => import('./SandboxedCard'));

type JudgmentModifier = {
    key: string;
    label: string;
    value: number | null;
    raw: string;
    description?: string;
};

type JudgmentBreakdownItem = {
    label: string;
    value: number | null;
    valueText: string;
    raw: string;
    description?: string;
};

type JudgmentBreakdownKind = 'score' | 'difficulty';

type JudgmentBreakdownSections = Record<JudgmentBreakdownKind, JudgmentBreakdownItem[]>;

type ParsedJudgment = {
    category: string;
    eventName: string;
    result: string;
    target: string;
    score: number;
    difficulty: number;
    winner?: string;
    loser?: string;
    delta?: number;
    damage?: number;
    cost?: string;
    remaining?: string;
    consequence?: string;
    discovery?: string;
    modifiers: JudgmentModifier[];
    /** 判定块内未被识别为结构化字段的自由叙事正文（如战斗描写、过程描述），需单独渲染，避免被吞掉 */
    narrative?: string[];
};

const createEmptyJudgment = (): ParsedJudgment => ({
    category: '判定',
    eventName: '判定事件',
    result: '未知',
    target: '自身',
    score: 0,
    difficulty: 0,
    modifiers: [],
    narrative: []
});

const MODIFIER_LABELS: Record<string, string> = {
    基础: '基础',
    境界: '境界',
    环境: '环境',
    状态: '状态',
    幸运: '幸运',
    装备: '装备'
};

const parseModifier = (part: string): JudgmentModifier | null => {
    const modifierMatch = part.match(/^(基础|境界|环境|状态|幸运|装备)\s*(.*)$/);
    if (!modifierMatch) return null;
    const [, key, restRaw] = modifierMatch;
    const rest = (restRaw || '').trim();
    if (!rest) return null;
    const valueMatch = rest.match(/[+\-]?\d+(?:\.\d+)?/);
    const bracketMatch = rest.match(/[(（]\s*(.*?)[)）]/);
    const bracketContent = bracketMatch?.[1]?.trim() || '';
    const desc = bracketContent
        ? bracketContent.replace(/^[+\-]?\d+(?:\.\d+)?\s*[,，、]?\s*/, '').trim()
        : undefined;
    return {
        key,
        label: MODIFIER_LABELS[key] || key,
        value: valueMatch ? Number(valueMatch[0]) : null,
        raw: valueMatch ? part : rest,
        description: desc || undefined
    };
};

const parseNumericValue = (value: string): number | null => {
    const match = value.match(/[+\-]?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
};

const parseBreakdownItem = (line: string): JudgmentBreakdownItem | null => {
    const normalized = line.trim().replace(/^[\-•·]\s*/, '').trim();
    const match = normalized.match(/^([^：:]+)[：:]\s*([+\-]?\d+(?:\.\d+)?)(?:\s*[(（](.*?)[)）])?/);
    if (!match) return null;
    const [, rawLabel, rawValue, rawDescription] = match;
    return {
        label: rawLabel.trim(),
        value: Number(rawValue),
        valueText: rawValue.trim(),
        raw: normalized,
        description: rawDescription?.trim() || undefined
    };
};

const parseJudgmentBreakdownSections = (lines: string[]): JudgmentBreakdownSections => {
    const sections: JudgmentBreakdownSections = { score: [], difficulty: [] };
    let activeSection: JudgmentBreakdownKind | null = null;

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/判定值拆解/.test(line)) {
            activeSection = 'score';
            continue;
        }
        if (/难度拆解/.test(line)) {
            activeSection = 'difficulty';
            continue;
        }
        if (/^(合计判定值|合计难度|结果|代价)[：:]/.test(line)) {
            activeSection = null;
            continue;
        }
        if (!activeSection) continue;

        const item = parseBreakdownItem(line);
        if (item) sections[activeSection].push(item);
    }

    return sections;
};

const modifierToBreakdownItem = (modifier: JudgmentModifier): JudgmentBreakdownItem => ({
    label: modifier.label,
    value: modifier.value,
    valueText: typeof modifier.value === 'number' ? `${modifier.value >= 0 ? '+' : ''}${modifier.value}` : modifier.raw,
    raw: modifier.raw,
    description: modifier.description
});

const formatBreakdownValue = (item: JudgmentBreakdownItem, kind: JudgmentBreakdownKind): string => {
    if (typeof item.value !== 'number' || !Number.isFinite(item.value)) return item.valueText || item.raw;
    if (/^[+\-]/.test(item.valueText)) return item.valueText;
    if (kind === 'score' && item.label !== '基础' && item.value > 0) return `+${item.value}`;
    return `${item.value}`;
};

const JUDGMENT_RESULT_PATTERN = /^(?:结果=)?(成功|失败|大成功|大失败|极成功|极失败|胜利|落败|锁定|偏离|致残|重创|肢残|骨折|破防|截脉|格挡|僵持)$/;
const JUDGMENT_FIELD_NAMES = new Set(['触发对象', '对象', '判定值', '难度', '胜方', '败方', '差值', '伤害值', '消耗', '剩余', '后果', '发现度']);

const 剥离串入正文 = (text: string): string => {
    const source = String(text || '');
    const senderMarkerRegex = /(^|[\n｜\s])(?:【\s*)?([^\s【】｜\n:：]{1,16})(?:\s*】)?[:：]/g;
    let match: RegExpExecArray | null = null;
    while ((match = senderMarkerRegex.exec(source)) !== null) {
        const sender = (match[2] || '').trim();
        if (!sender || JUDGMENT_FIELD_NAMES.has(sender)) continue;
        const before = source.slice(0, match.index).trim();
        if (/(?:触发对象|判定角色|对象)\s*$/.test(before)) continue;
        if (!before || !/(成功|失败|大成功|大失败|极成功|极失败|胜利|落败|锁定|偏离|致残|重创|肢残|骨折|破防|截脉|格挡|僵持)/.test(before)) continue;
        return before;
    }
    return source;
};

export const parseJudgmentText = (text: string): ParsedJudgment => {
    const parts = 剥离串入正文(text).split('｜').map(s => s.trim()).filter(Boolean);
    if (parts.length === 0) return createEmptyJudgment();

    const rawEventName = parts[0] || '判定事件';
    const prefixMatch = rawEventName.match(/^【([^】]+)】\s*(.*)$/);
    const bracketTypeMatch = (prefixMatch?.[2] || rawEventName).match(/^\[([^\]]+)\]\s*(.*)$/);
    const category = bracketTypeMatch?.[1]?.trim() || prefixMatch?.[1]?.trim() || '判定';
    const cleanEventName = (bracketTypeMatch?.[2] || prefixMatch?.[2] || rawEventName).trim();

    const parsed: ParsedJudgment = {
        ...createEmptyJudgment(),
        category,
        modifiers: [],
        eventName: cleanEventName || '判定事件'
    };

    const isResultToken = (token: string) => JUDGMENT_RESULT_PATTERN.test(token);
    
    for (const part of parts) {
        if (part.startsWith('结果=')) {
            parsed.result = part.replace(/^结果=/, '').trim();
        } else if (isResultToken(part)) {
            parsed.result = part;
        }
    }

    if (parsed.result === '未知' && parts.length > 1) {
        const fallbackResult = parts[1];
        const isFieldToken = /^(?:触发对象|对象|判定值|难度|胜方|败方|差值|伤害值|消耗|剩余|后果|发现度)[:：\s]/.test(fallbackResult)
            || /^(基础|境界|环境|状态|幸运|装备)\s*[+\-]?\d/.test(fallbackResult) || fallbackResult.startsWith('结果=');
        if (!isFieldToken) {
            parsed.result = fallbackResult;
        }
    }

    const narrative: string[] = [];

    for (let i = 1; i < parts.length; i++) {
        const part = parts[i];
        let matched = false;
        if (part.startsWith('结果=')) {
            // 已在首轮解析中消费的「结果=」字段，主循环须显式标记为 matched，
            // 否则会被误判为自由叙事而写进 narrative 渲染出来（如「比试｜结果=成功｜基础+3」）。
            parsed.result = part.replace(/^结果=/, '').trim();
            matched = true;
        } else if (isResultToken(part)) {
            parsed.result = part;
            matched = true;
        }

        const targetMatch = part.match(/^(?:触发对象\s+|触发对象[:：]\s*|判定角色\s+|判定角色[:：]\s*|对象[:：]\s*)(.+)$/);
        if (targetMatch) {
            parsed.target = targetMatch[1].trim() || parsed.target;
            matched = true;
            continue;
        }
        const scoreDiffMatch = part.match(/^判定值\s*([+\-]?\d+(?:\.\d+)?)\s*\/\s*难度\s*([+\-]?\d+(?:\.\d+)?)$/);
        if (scoreDiffMatch) {
            parsed.score = Number(scoreDiffMatch[1]);
            parsed.difficulty = Number(scoreDiffMatch[2]);
            matched = true;
            continue;
        }
        const winnerMatch = part.match(/^胜方(?:\s*[:：]\s*|\s+)(.+)$/);
        if (winnerMatch) {
            parsed.winner = winnerMatch[1].trim();
            matched = true;
            continue;
        }
        const loserMatch = part.match(/^败方(?:\s*[:：]\s*|\s+)(.+)$/);
        if (loserMatch) {
            parsed.loser = loserMatch[1].trim();
            matched = true;
            continue;
        }
        const deltaMatch = part.match(/^差值(?:\s*[:：]\s*|\s+)([+\-]?\d+(?:\.\d+)?)$/);
        if (deltaMatch) {
            parsed.delta = Number(deltaMatch[1]);
            matched = true;
            continue;
        }
        const damageMatch = part.match(/^伤害值(?:\s*[:：]\s*|\s+)([+\-]?\d+(?:\.\d+)?)$/);
        if (damageMatch) {
            parsed.damage = Number(damageMatch[1]);
            matched = true;
            continue;
        }
        const costMatch = part.match(/^消耗(?:\s*[:：]\s*|\s+)(.+)$/);
        if (costMatch) {
            parsed.cost = costMatch[1].trim();
            matched = true;
            continue;
        }
        const remainingMatch = part.match(/^剩余(?:\s*[:：]\s*|\s+)(.+)$/);
        if (remainingMatch) {
            parsed.remaining = remainingMatch[1].trim();
            matched = true;
            continue;
        }
        const consequenceMatch = part.match(/^后果(?:\s*[:：]\s*|\s+)(.+)$/);
        if (consequenceMatch) {
            parsed.consequence = consequenceMatch[1].trim();
            matched = true;
            continue;
        }
        const discoveryMatch = part.match(/^发现度(?:\s*[:：]\s*|\s+)(.+)$/);
        if (discoveryMatch) {
            parsed.discovery = discoveryMatch[1].trim();
            matched = true;
            continue;
        }
        const modifier = parseModifier(part);
        if (modifier) {
            parsed.modifiers.push(modifier);
            matched = true;
            continue;
        }
        if (part.startsWith('基础') || part.startsWith('境界') || part.startsWith('环境') || part.startsWith('状态') || part.startsWith('幸运') || part.startsWith('装备')) {
            const key = part.slice(0, 2);
            const valueMatch = part.match(/[+\-]?\d+(?:\.\d+)?/);
            const descMatch = part.match(/[(（](.*?)[)）]/);
            parsed.modifiers.push({
                key,
                label: MODIFIER_LABELS[key] || key,
                value: valueMatch ? Number(valueMatch[0]) : null,
                raw: part,
                description: descMatch ? descMatch[1].trim() : undefined
            });
            matched = true;
        }

        // 未被识别为任何结构化字段的行，视为自由叙事正文，单独保留渲染，避免被吞掉
        if (!matched) narrative.push(part);
    }

    parsed.narrative = narrative.filter(Boolean);

    return parsed;
};

const 提取判定前缀名称 = (prefix?: string): string => {
    const normalized = (prefix || '').trim();
    const match = normalized.match(/^(?:【([^】]+)】|\[([^\]]+)\])$/);
    if (match?.[1] || match?.[2]) return (match[1] || match[2]).trim();
    return match?.[1]?.trim() || normalized;
};

// [修复] 旁白展示不再按句号/问号强行拆成一句一行：
// 换行结构完全交给 AI 自己输出的正文行决定（每个【旁白】/【角色名】行即一个展示段落），
// 代码只做空白规整，不再对正文做句子级重排，避免整段对白/旁白被拆成零散短句行。
const 规整旁白换行 = (value: string): string => (
    String(value || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(line => line.trimEnd())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
);

const 规范化物品引用文本 = (value: unknown): string => (
    typeof value === 'string'
        ? value.trim().replace(/[《》【】\[\]「」『』“”"'<>]/g, '').replace(/\s+/g, '')
        : ''
);

const 查找正文引用物品带匹配方式 = (name: string, inventoryItems?: any[]): { item: any; exact: boolean } | null => {
    const target = 规范化物品引用文本(name);
    if (!target) return null;
    const items = Array.isArray(inventoryItems) ? inventoryItems : [];
    // 1) 精确匹配：名称或 ID 与正文叫法完全一致
    const exact = items.find((item) => {
        const itemName = 规范化物品引用文本(item?.名称);
        const itemId = 规范化物品引用文本(item?.ID);
        return itemName === target || itemId === target;
    });
    if (exact) return { item: exact, exact: true };
    // 2) 模糊匹配：正文用简称，物品列表里是全称（真实 AI 局：正文「残卷」↔物品「散修吐纳残卷」）。
    //    只认「一方完整包含另一方」且短的一方至少 2 个字，避免单字乱链；多候选时取名称最短的那个（最接近简称）。
    const fuzzy = items
        .filter((item) => {
            const itemName = 规范化物品引用文本(item?.名称);
            if (!itemName || itemName.length < 2 || target.length < 2) return false;
            return itemName.includes(target) || target.includes(itemName);
        })
        .sort((a, b) => 规范化物品引用文本(a?.名称).length - 规范化物品引用文本(b?.名称).length);
    return fuzzy[0] ? { item: fuzzy[0], exact: false } : null;
};

export const 查找正文引用物品 = (name: string, inventoryItems?: any[]): any | null => (
    查找正文引用物品带匹配方式(name, inventoryItems)?.item ?? null
);


type 档案引用目标 =
    | { kind: 'item'; item: any }
    | { kind: 'character_trait'; npc: NPC结构; entry: any; entryKind: 'talent' | 'background' };

const 取NPC稳定ID = (npc: any): string => (
    String(npc?.id || npc?.ID || npc?.姓名 || '').trim()
);

const 查找正文引用角色特质 = (
    name: string,
    socialList?: NPC结构[],
    playerProfile?: 玩家资料
): Extract<档案引用目标, { kind: 'character_trait' }> | null => {
    const target = 规范化物品引用文本(name);
    if (!target) return null;
    // 先搜索玩家自己的天赋/出身
    if (playerProfile) {
        const playerTalents = Array.isArray(playerProfile.天赋列表) ? playerProfile.天赋列表 : [];
        const playerTalent = playerTalents.find((item: any) => 规范化物品引用文本(item?.名称) === target);
        if (playerTalent) return { kind: 'character_trait', npc: playerProfile as any, entry: playerTalent, entryKind: 'talent' };
        const playerBg = playerProfile.出身背景 && typeof playerProfile.出身背景 === 'object' ? playerProfile.出身背景 : null;
        if (playerBg && 规范化物品引用文本(playerBg?.名称) === target) {
            return { kind: 'character_trait', npc: playerProfile as any, entry: playerBg, entryKind: 'background' };
        }
    }
    // 再搜索社交NPC列表
    const list = Array.isArray(socialList) ? socialList : [];
    for (const npc of list) {
        const talents = Array.isArray((npc as any)?.天赋列表) ? (npc as any).天赋列表 : [];
        const talent = talents.find((item: any) => 规范化物品引用文本(item?.名称) === target);
        if (talent) return { kind: 'character_trait', npc, entry: talent, entryKind: 'talent' };
        const background = (npc as any)?.出身背景 && typeof (npc as any).出身背景 === 'object' ? (npc as any).出身背景 : null;
        if (background && 规范化物品引用文本(background?.名称) === target) {
            return { kind: 'character_trait', npc, entry: background, entryKind: 'background' };
        }
    }
    return null;
};


type EntityTooltipPlacement = 'top' | 'bottom';

type EntityTooltipRect = { left: number; top: number; placement: EntityTooltipPlacement };

const ENTITY_TOOLTIP_GAP = 8;
const ENTITY_TOOLTIP_WIDTH = 256;
const ENTITY_TOOLTIP_MARGIN = 8;

/**
 * 正文里的名词悬浮框不能再用「absolute 挂在按钮下方」的做法：
 * 旁白/气泡容器带 overflow-hidden（配合圆角与毛玻璃），正文第一行的名词向上弹出时整块被裁掉，
 * 只剩贴着名词的一小条。这里改为 portal 到 body + position: fixed，
 * 按触发按钮的 getBoundingClientRect() 定位，不受任何祖先 overflow / transform / backdrop-filter 影响；
 * 上方空间不足时自动翻到下方，左右按视口夹紧。
 */
const 计算悬浮框位置 = (
    anchor: DOMRect,
    tooltipSize: { width: number; height: number },
    viewport: { width: number; height: number }
): EntityTooltipRect => {
    const anchorCenterX = anchor.left + anchor.width / 2;
    const maxLeft = Math.max(ENTITY_TOOLTIP_MARGIN, viewport.width - tooltipSize.width - ENTITY_TOOLTIP_MARGIN);
    const left = Math.min(Math.max(ENTITY_TOOLTIP_MARGIN, anchorCenterX - tooltipSize.width / 2), maxLeft);
    const spaceAbove = anchor.top - ENTITY_TOOLTIP_MARGIN;
    const spaceBelow = viewport.height - anchor.bottom - ENTITY_TOOLTIP_MARGIN;
    const placement: EntityTooltipPlacement = spaceAbove >= tooltipSize.height || spaceAbove >= spaceBelow ? 'top' : 'bottom';
    const top = placement === 'top'
        ? Math.max(ENTITY_TOOLTIP_MARGIN, anchor.top - tooltipSize.height - ENTITY_TOOLTIP_GAP)
        : Math.min(viewport.height - tooltipSize.height - ENTITY_TOOLTIP_MARGIN, anchor.bottom + ENTITY_TOOLTIP_GAP);
    return { left, top, placement };
};

const EntityTooltip: React.FC<{
    anchorRef: React.RefObject<HTMLElement | null>;
    open: boolean;
    tone: 'item' | 'trait' | 'location' | 'faction' | 'person';
    tooltipId: string;
    children: React.ReactNode;
}> = ({ anchorRef, open, tone, tooltipId, children }) => {
    const [rect, setRect] = useState<EntityTooltipRect | null>(null);
    const tooltipRef = React.useRef<HTMLSpanElement | null>(null);
    // 悬浮框可读性上限：特质效果等长文本超过视口一半时截断为受限预览，避免定位函数算出负 top / 底部出界后不可读
    const [maxHeight, setMaxHeight] = useState<number | null>(null);
    // 内容是否真的被高度上限截断。底部渐隐遮罩只在这种情况下画：
    // 旧版无条件渲染，短内容的悬浮框底部也压着一条黑色渐变，白天主题下就是一条白/灰色的遮罩盖住最后一行（玩家反馈）。
    const [clipped, setClipped] = useState(false);

    const update = useCallback(() => {
        const anchor = anchorRef.current;
        const tooltip = tooltipRef.current;
        if (!anchor || !tooltip || !anchor.isConnected) return;
        const anchorRect = anchor.getBoundingClientRect();
        const tooltipSize = { width: tooltip.offsetWidth, height: tooltip.offsetHeight };
        setRect(计算悬浮框位置(anchorRect, tooltipSize, { width: window.innerWidth, height: window.innerHeight }));
        setClipped(tooltip.scrollHeight - tooltip.clientHeight > 2);
    }, [anchorRef]);

    useEffect(() => {
        if (!open) {
            setRect(null);
            setMaxHeight(null);
            setClipped(false);
            return;
        }
        // 视口可用高度的一半作为高度上限（上下两种弹出方向都留出锚点空间）
        const 视口高度上限 = Math.max(160, Math.floor(window.innerHeight / 2));
        setMaxHeight(视口高度上限);
        update();
        const onReposition = () => {
            setMaxHeight(Math.max(160, Math.floor(window.innerHeight / 2)));
            update();
        };
        window.addEventListener('resize', onReposition);
        window.addEventListener('scroll', onReposition, true);
        return () => {
            window.removeEventListener('resize', onReposition);
            window.removeEventListener('scroll', onReposition, true);
        };
    }, [open, update]);

    useEffect(() => {
        if (!open) return;
        const frame = requestAnimationFrame(update);
        return () => cancelAnimationFrame(frame);
    }, [open, update]);
    // maxHeight（视口高度上限）变化提交后重新测量：视口变小后 maxHeight 收紧，
    // 旧测量时内容还没被截断，clipped 停留在 false，底部渐隐遮罩就不会出现。
    useEffect(() => {
        if (!open || maxHeight === null) return;
        const frame = requestAnimationFrame(update);
        return () => cancelAnimationFrame(frame);
    }, [open, maxHeight, update]);

    if (!open || typeof document === 'undefined') return null;

    const toneClass = {
        item: 'border-wuxia-gold/35 bg-[#11100d]/95 text-amber-50',
        trait: 'border-violet-400/35 bg-[#111020]/95 text-violet-50',
        location: 'border-emerald-400/35 bg-[#0e1714]/95 text-emerald-50',
        faction: 'border-orange-400/35 bg-[#1a110b]/95 text-orange-50',
        person: 'border-sky-400/35 bg-[#0b1520]/95 text-sky-50'
    }[tone];
    // 底部渐隐遮罩的起始色 = 该 tone 悬浮框的底色，遮罩才像「内容淡出」而不是一条异色的带子
    const toneFade = {
        item: 'from-[#11100d]',
        trait: 'from-[#111020]',
        location: 'from-[#0e1714]',
        faction: 'from-[#1a110b]',
        person: 'from-[#0b1520]'
    }[tone];

    return createPortal(
        <span
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            data-entity-tooltip={tone}
            className={`pointer-events-none fixed z-[9999] block overflow-hidden rounded-lg border p-3 text-left text-xs leading-5 shadow-2xl backdrop-blur ${toneClass}`}
            style={{
                left: rect ? rect.left : anchorRef.current ? anchorRef.current.getBoundingClientRect().left : 0,
                top: rect ? rect.top : 0,
                width: ENTITY_TOOLTIP_WIDTH,
                maxWidth: `min(${ENTITY_TOOLTIP_WIDTH}px, calc(100vw - ${ENTITY_TOOLTIP_MARGIN * 2}px))`,
                maxHeight: maxHeight ?? undefined,
                visibility: rect ? 'visible' : 'hidden'
            }}
        >
            {children}
            {/* 超长内容渐隐遮罩：只在内容真的被高度上限截断时画，颜色取悬浮框自身底色而不是写死黑色 */}
            {clipped && (
                <span className={`pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t ${toneFade} to-transparent`} aria-hidden="true" />
            )}
        </span>,
        document.body
    );
};

/** 引用按钮共用：hover / focus 打开，离开 / blur 关闭；触摸设备点击时切换。
 * CodeRabbit 修复：分别记录 hover 与 focus，只有两者都结束时才关闭——
 * 键盘聚焦后再用鼠标划过并离开按钮时，悬浮框不再凭空消失。
 * tooltipId 供按钮 aria-describedby 与浮层 id 建立可访问关联（WAI tooltip 模式）。 */
const useEntityTooltipOpen = () => {
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const tooltipId = React.useId();
    const open = hovered || focused;
    const openHover = useCallback(() => setHovered(true), []);
    const closeHover = useCallback(() => setHovered(false), []);
    const openFocus = useCallback(() => setFocused(true), []);
    const closeFocus = useCallback(() => setFocused(false), []);
    return { open, tooltipId, openHover, closeHover, openFocus, closeFocus };
};

const ItemReferenceButton: React.FC<{
    name: string;
    item: any;
    onOpenInventoryItem?: (itemRef: string) => void;
}> = ({ name, item, onOpenInventoryItem }) => {
    const itemName = typeof item?.名称 === 'string' && item.名称.trim() ? item.名称.trim() : name;
    const itemRef = (typeof item?.ID === 'string' && item.ID.trim()) || itemName;
    const iconCandidates = 获取物品候选图标地址列表(item, { preferThumb: true });
    const iconUrl = iconCandidates[0] || 获取物品已选图标地址(item);
    const quality = typeof item?.品质 === 'string' ? item.品质.trim() : '';
    const type = typeof item?.类型 === 'string' ? item.类型.trim() : '';
    const count = Number(item?.堆叠数量);
    const styles = getRarityStyles(quality);
    const handleClick = () => {
        onOpenInventoryItem?.(itemRef);
    };
    const anchorRef = React.useRef<HTMLButtonElement | null>(null);
    const { open, tooltipId, openHover, closeHover, openFocus, closeFocus } = useEntityTooltipOpen();

    return (
        <span className="group/item-ref relative inline-flex align-baseline">
            <button
                ref={anchorRef}
                type="button"
                onClick={handleClick}
                aria-describedby={open ? tooltipId : undefined}
                onMouseEnter={openHover}
                onMouseLeave={closeHover}
                onFocus={openFocus}
                onBlur={closeFocus}
                className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 align-baseline text-[0.95em] font-bold leading-none shadow-sm transition ${styles.border} ${styles.bg} ${getRarityNameClass(quality)} hover:-translate-y-px hover:shadow-[0_0_12px_rgba(212,175,55,0.24)]`}
            >
                {/* 玩家反馈：正文里的书名号《》只作 AI 引用标记，渲染时隐藏，只突出物品名 */}
                <span className="truncate">{itemName}</span>
            </button>
            <EntityTooltip anchorRef={anchorRef} open={open} tone="item" tooltipId={tooltipId}>
                <span className="mb-2 flex items-center gap-3">
                    <span className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border ${styles.border} ${styles.bg}`}>
                        {iconUrl ? (
                            <ItemIconImage
                                candidates={iconCandidates}
                                alt={itemName}
                                className="h-full w-full object-cover"
                                fallback={<span className={`text-lg font-black ${styles.text}`}>{itemName.slice(0, 1) || '物'}</span>}
                            />
                        ) : (
                            <span className={`text-lg font-black ${styles.text}`}>{itemName.slice(0, 1) || '物'}</span>
                        )}
                    </span>
                    <span className="min-w-0">
                        <span className={`block truncate text-sm font-black ${getRarityNameClass(quality)}`}>{itemName}</span>
                        <span className="mt-1 block text-[11px] text-gray-300">
                            {[type || '未知类型', quality || '未知品质', Number.isFinite(count) && count > 1 ? `x${count}` : ''].filter(Boolean).join(' · ')}
                        </span>
                    </span>
                </span>
                <span className="line-clamp-3 text-gray-200">{typeof item?.描述 === 'string' && item.描述.trim() ? item.描述.trim() : '暂无描述。'}</span>
            </EntityTooltip>
        </span>
    );
};

const CharacterTraitReferenceButton: React.FC<{
    name: string;
    npc: NPC结构 | 玩家资料;
    entry: any;
    entryKind: 'talent' | 'background';
    onOpenNpcDetail?: (npcId: string) => void;
    isPlayer?: boolean;
}> = ({ name, npc, entry, entryKind, onOpenNpcDetail, isPlayer }) => {
    const entryName = typeof entry?.名称 === 'string' && entry.名称.trim() ? entry.名称.trim() : name;
    const npcName = typeof npc?.姓名 === 'string' && npc.姓名.trim() ? npc.姓名.trim() : '未知角色';
    const npcRef = isPlayer ? '__player__' : (取NPC稳定ID(npc) || npcName);
    const label = entryKind === 'talent' ? '天赋' : '出身';
    const displayLabel = isPlayer ? '主角' : npcName;
    const handleClick = () => {
        onOpenNpcDetail?.(npcRef);
    };
    const anchorRef = React.useRef<HTMLButtonElement | null>(null);
    const { open, tooltipId, openHover, closeHover, openFocus, closeFocus } = useEntityTooltipOpen();

    return (
        <span className="group/trait-ref relative inline-flex align-baseline">
            <button
                ref={anchorRef}
                type="button"
                onClick={handleClick}
                aria-describedby={open ? tooltipId : undefined}
                onMouseEnter={openHover}
                onMouseLeave={closeHover}
                onFocus={openFocus}
                onBlur={closeFocus}
                className="inline-flex max-w-full items-center gap-1 rounded border border-violet-400/35 bg-violet-500/10 px-1.5 py-0.5 align-baseline text-[0.95em] font-bold leading-none text-violet-100 shadow-sm transition hover:-translate-y-px hover:border-violet-300/70 hover:bg-violet-500/18 hover:shadow-[0_0_12px_rgba(167,139,250,0.24)]"
            >
                <span className="opacity-75">《</span>
                <span className="truncate">{entryName}</span>
                <span className="opacity-75">》</span>
            </button>
            <EntityTooltip anchorRef={anchorRef} open={open} tone="trait" tooltipId={tooltipId}>
                <span className="mb-2 block">
                    <span className="block truncate text-sm font-black text-violet-100">{entryName}</span>
                    <span className="mt-1 block text-[11px] text-gray-300">{npcName} · {label}</span>
                </span>
                <span className="block text-gray-200">{typeof entry?.效果 === 'string' && entry.效果.trim() ? entry.效果.trim() : (typeof entry?.描述 === 'string' && entry.描述.trim() ? entry.描述.trim() : '暂无效果描述。')}</span>
            </EntityTooltip>
        </span>
    );
};

const 地图层级中文标签: Record<string, string> = {
    寰宇: '界域',
    大地点: '大陆',
    中地点: '地域',
    小地点: '城镇',
    区地点: '场所',
    子地点: '房间',
};
const 转义正则文本 = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const 查找正文引用地点 = (rawName: string, mapNodes?: 地图层级结构[]): 地图层级结构 | null => {
    if (!Array.isArray(mapNodes) || mapNodes.length === 0) return null;
    const normalized = 规范化物品引用文本(rawName);
    if (!normalized) return null;
    const nodeID = (node: 地图层级结构) => (typeof node?.ID === 'string' ? node.ID.trim() : '');
    const nodeName = (node: 地图层级结构) => (typeof node?.名称 === 'string' ? node.名称.trim() : '');
    // 引用写的是节点 ID（DT-xxx）时精确命中
    const byId = mapNodes.filter((node) => nodeID(node) === normalized);
    if (byId.length > 0) return byId[0];
    // 按名称查找只在唯一时成立：不同支系可能有同名房间，取第一个会跳到错误的支系
    const byName = mapNodes.filter((node) => nodeName(node) === normalized);
    return byName.length === 1 ? byName[0] : null;
};

const 查找正文引用势力 = (rawName: string, factions?: 势力结构[]): 势力结构 | null => {
    if (!Array.isArray(factions) || factions.length === 0) return null;
    const normalized = 规范化物品引用文本(rawName);
    if (!normalized) return null;
    const factionID = (faction: 势力结构) => (typeof faction?.ID === 'string' ? faction.ID.trim() : '');
    const factionName = (faction: 势力结构) => (typeof faction?.名称 === 'string' ? faction.名称.trim() : '');
    const byId = factions.filter((faction) => factionID(faction) === normalized);
    if (byId.length > 0) return byId[0];
    // 势力记录没有名称去重：同名势力多于一条时不建链接，避免跳到错误势力
    const byName = factions.filter((faction) => factionName(faction) === normalized);
    return byName.length === 1 ? byName[0] : null;
};

const LocationReferenceButton: React.FC<{
    name: string;
    location: 地图层级结构;
    onOpenMapLocation?: (locationRef: string) => void;
    showBrackets?: boolean;
}> = ({ name, location, onOpenMapLocation, showBrackets = true }) => {
    const locationName = typeof location?.名称 === 'string' && location.名称.trim() ? location.名称.trim() : name;
    const locationRef = (typeof location?.ID === 'string' && location.ID.trim()) || locationName;
    const layerLabel = 地图层级中文标签[location?.层级] || location?.层级 || '地点';
    const ownerFaction = typeof location?.控制势力 === 'string' ? location.控制势力.trim() : '';
    const regionParts = [location?.归属?.大地点, location?.归属?.中地点, location?.归属?.小地点]
        .map((part) => (typeof part === 'string' ? part.trim() : ''))
        .filter((part) => part && part !== locationName);
    const description = (typeof location?.描述 === 'string' && location.描述.trim())
        || (typeof location?.叙事核心 === 'string' && location.叙事核心.trim())
        || '暂无地点简介。';
    const anchorRef = React.useRef<HTMLButtonElement | null>(null);
    const { open, tooltipId, openHover, closeHover, openFocus, closeFocus } = useEntityTooltipOpen();

    return (
        <span className="group/loc-ref relative inline-flex align-baseline">
            <button
                ref={anchorRef}
                type="button"
                onClick={() => onOpenMapLocation?.(locationRef)}
                aria-describedby={open ? tooltipId : undefined}
                onMouseEnter={openHover}
                onMouseLeave={closeHover}
                onFocus={openFocus}
                onBlur={closeFocus}
                className={showBrackets
                    ? 'inline-flex max-w-full items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-1.5 py-0.5 align-baseline text-[0.95em] font-bold leading-none text-emerald-100 shadow-sm transition hover:-translate-y-px hover:border-emerald-300/70 hover:bg-emerald-500/18 hover:shadow-[0_0_12px_rgba(52,211,153,0.22)]'
                    : 'inline max-w-full rounded px-0.5 align-baseline font-semibold text-emerald-700 underline decoration-emerald-500/45 decoration-dashed underline-offset-4 transition hover:bg-emerald-500/12 hover:text-emerald-600'}
            >
                {showBrackets ? (
                    <>
                        <span className="opacity-75">《</span>
                        <span className="truncate">{locationName}</span>
                        <span className="opacity-75">》</span>
                    </>
                ) : (
                    <span>{name}</span>
                )}
            </button>
            <EntityTooltip anchorRef={anchorRef} open={open} tone="location" tooltipId={tooltipId}>
                <span className="mb-1.5 block">
                    <span className="block truncate text-sm font-black text-emerald-100">{locationName}</span>
                    <span className="mt-1 block text-[11px] text-emerald-200/75">
                        {[layerLabel, ownerFaction ? `势力：${ownerFaction}` : '', regionParts.join(' · ')].filter(Boolean).join(' · ')}
                    </span>
                </span>
                <span className="line-clamp-3 block text-gray-200">{description}</span>
            </EntityTooltip>
        </span>
    );
};

const FactionReferenceButton: React.FC<{
    name: string;
    faction: 势力结构;
    onOpenFaction?: (factionRef: string) => void;
    showBrackets?: boolean;
}> = ({ name, faction, onOpenFaction, showBrackets = true }) => {
    const factionName = typeof faction?.名称 === 'string' && faction.名称.trim() ? faction.名称.trim() : name;
    const factionRef = (typeof faction?.ID === 'string' && faction.ID.trim()) || factionName;
    const factionType = typeof faction?.类型 === 'string' && faction.类型.trim() ? faction.类型.trim() : '势力';
    const territory = typeof faction?.地盘归属 === 'string' ? faction.地盘归属.trim() : '';
    const powerLevel = Number(faction?.实力等级);
    const description = (typeof faction?.描述 === 'string' && faction.描述.trim())
        || (typeof faction?.当前状态 === 'string' && faction.当前状态.trim())
        || '暂无势力简介。';
    const anchorRef = React.useRef<HTMLButtonElement | null>(null);
    const { open, tooltipId, openHover, closeHover, openFocus, closeFocus } = useEntityTooltipOpen();

    return (
        <span className="group/faction-ref relative inline-flex align-baseline">
            <button
                ref={anchorRef}
                type="button"
                onClick={() => onOpenFaction?.(factionRef)}
                aria-describedby={open ? tooltipId : undefined}
                onMouseEnter={openHover}
                onMouseLeave={closeHover}
                onFocus={openFocus}
                onBlur={closeFocus}
                className={showBrackets
                    ? 'inline-flex max-w-full items-center gap-1 rounded border border-orange-400/35 bg-orange-500/10 px-1.5 py-0.5 align-baseline text-[0.95em] font-bold leading-none text-orange-100 shadow-sm transition hover:-translate-y-px hover:border-orange-300/70 hover:bg-orange-500/18 hover:shadow-[0_0_12px_rgba(251,146,60,0.22)]'
                    : 'inline max-w-full rounded px-0.5 align-baseline font-semibold text-amber-700 underline decoration-amber-500/45 decoration-dashed underline-offset-4 transition hover:bg-orange-500/12 hover:text-amber-600'}
            >
                {showBrackets ? (
                    <>
                        <span className="opacity-75">《</span>
                        <span className="truncate">{factionName}</span>
                        <span className="opacity-75">》</span>
                    </>
                ) : (
                    <span>{name}</span>
                )}
            </button>
            <EntityTooltip anchorRef={anchorRef} open={open} tone="faction" tooltipId={tooltipId}>
                <span className="mb-1.5 block">
                    <span className="block truncate text-sm font-black text-orange-100">{factionName}</span>
                    <span className="mt-1 block text-[11px] text-orange-200/75">
                        {[factionType, territory, Number.isFinite(powerLevel) && powerLevel > 0 ? `实力 ${powerLevel}` : ''].filter(Boolean).join(' · ')}
                    </span>
                </span>
                <span className="line-clamp-3 block text-gray-200">{description}</span>
            </EntityTooltip>
        </span>
    );
};

type 正文人物实体 = { person: NPC结构 | 玩家资料; isPlayer: boolean };

const 取正文人物显示名 = (person: any, fallback = ''): string => {
    const candidates = [person?.叙事名称, person?.姓名, person?.name, fallback];
    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    }
    return '未知人物';
};

/** 正文里既有真实姓名也有叙事称呼（如「青衣女子」），两者都要能匹配到同一人物。 */
const 取人物候选名 = (person: any): string[] => {
    const names: string[] = [];
    for (const key of ['叙事名称', '姓名', 'name']) {
        const value = person?.[key];
        if (typeof value === 'string') {
            const name = value.trim();
            if (name.length >= 2 && name !== '未知人物' && !names.includes(name)) names.push(name);
        }
    }
    return names;
};

const 取正文人物简介 = (person: any): string => {
    for (const key of ['简介', '描述', '当前状态', '介绍']) {
        const value = person?.[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    const background = person?.出身背景;
    if (background && typeof background === 'object') {
        for (const key of ['描述', '详情', '名称']) {
            const value = background[key];
            if (typeof value === 'string' && value.trim()) return value.trim();
        }
    }
    return '暂无人物简介。';
};

const 查找正文引用人物 = (
    rawName: string,
    socialList?: NPC结构[],
    playerProfile?: 玩家资料
): 正文人物实体 | null => {
    const target = 规范化物品引用文本(rawName);
    if (!target) return null;
    const matchesName = (person: any): boolean => (
        规范化物品引用文本(person?.姓名) === target
        || 规范化物品引用文本(person?.叙事名称) === target
    );
    if (playerProfile && matchesName(playerProfile)) return { person: playerProfile, isPlayer: true };
    const hits = (Array.isArray(socialList) ? socialList : []).filter((npc) => matchesName(npc));
    return hits.length === 1 ? { person: hits[0], isPlayer: false } : null;
};

/** 正文中的主角 / 女主 / NPC 裸名：与地点、势力一样悬浮显示档案简介，点击打开人物详情。 */
const PersonReferenceButton: React.FC<{
    name: string;
    person: NPC结构 | 玩家资料;
    isPlayer?: boolean;
    showBrackets?: boolean;
    onOpenNpcDetail?: (npcId: string) => void;
}> = ({ name, person, isPlayer = false, showBrackets = false, onOpenNpcDetail }) => {
    const personName = 取正文人物显示名(person, name);
    const npcRef = isPlayer ? '__player__' : (取NPC稳定ID(person) || personName);
    const raw = person as any;
    const 身份 = typeof raw?.身份 === 'string' ? raw.身份.trim() : '';
    const 境界 = typeof raw?.境界 === 'string' ? raw.境界.trim() : '';
    const 阵营 = isPlayer ? '主角' : (raw?.是否队友 ? '队友' : (raw?.是否主要角色 ? '主要角色' : '人物'));
    const description = 取正文人物简介(raw);
    const anchorRef = React.useRef<HTMLButtonElement | null>(null);
    const { open, tooltipId, openHover, closeHover, openFocus, closeFocus } = useEntityTooltipOpen();

    return (
        <span className="group/person-ref relative inline-flex align-baseline">
            <button
                ref={anchorRef}
                type="button"
                onClick={() => onOpenNpcDetail?.(npcRef)}
                aria-describedby={open ? tooltipId : undefined}
                onMouseEnter={openHover}
                onMouseLeave={closeHover}
                onFocus={openFocus}
                onBlur={closeFocus}
                className={showBrackets
                    ? 'inline-flex max-w-full items-center gap-1 rounded border border-sky-400/35 bg-sky-500/10 px-1.5 py-0.5 align-baseline text-[0.95em] font-bold leading-none text-sky-100 shadow-sm transition hover:-translate-y-px hover:border-sky-300/70 hover:bg-sky-500/18 hover:shadow-[0_0_12px_rgba(56,189,248,0.22)]'
                    : 'inline max-w-full rounded px-0.5 align-baseline font-semibold text-sky-700 underline decoration-sky-500/45 decoration-dashed underline-offset-4 transition hover:bg-sky-500/12 hover:text-sky-600'}
            >
                {showBrackets ? (
                    <>
                        <span className="opacity-75">《</span>
                        <span className="truncate">{personName}</span>
                        <span className="opacity-75">》</span>
                    </>
                ) : (
                    <span>{name}</span>
                )}
            </button>
            <EntityTooltip anchorRef={anchorRef} open={open} tone="person" tooltipId={tooltipId}>
                <span className="mb-1.5 block">
                    <span className="block truncate text-sm font-black text-sky-100">{personName}</span>
                    <span className="mt-1 block text-[11px] text-sky-200/75">
                        {[阵营, 境界].filter(Boolean).join(' · ')}
                        {([阵营, 境界].some(Boolean) && 身份) ? ' · ' : ''}
                        {身份 ? <SpoilerMaskText text={身份} interactive={false} /> : null}
                    </span>
                </span>
                <span className="line-clamp-3 block text-gray-200"><SpoilerMaskText text={description} interactive={false} /></span>
            </EntityTooltip>
        </span>
    );
};

export const 渲染含档案引用文本 = (
    text: string,
    inventoryItems?: any[],
    onOpenInventoryItem?: (itemRef: string) => void,
    socialList?: NPC结构[],
    onOpenNpcDetail?: (npcId: string) => void,
    playerProfile?: 玩家资料,
    mapNodes?: 地图层级结构[],
    onOpenMapLocation?: (locationRef: string) => void,
    factions?: 势力结构[],
    onOpenFaction?: (factionRef: string) => void
): React.ReactNode[] => {
    const source = String(text || '');
    const entityEntries: Array<
        | { kind: 'location'; name: string; entity: 地图层级结构 }
        | { kind: 'faction'; name: string; entity: 势力结构 }
        | { kind: 'person'; name: string; entity: NPC结构 | 玩家资料; isPlayer: boolean }
    > = [];
    // 同名地点 / 势力（例如两座建筑里各有一间「正堂」）无法从正文判断指哪一处：整体不做链接。
    // 但歧义名仍要参与最长匹配，否则「你到了青溪镇」会被更短的「青溪」吞掉并跳到另一处地点。
    const ambiguousNames = new Set<string>();
    const seenNames = new Set<string>();
    if (Array.isArray(mapNodes)) {
        const locationNameCount = new Map<string, number>();
        for (const node of mapNodes) {
            const name = typeof node?.名称 === 'string' ? node.名称.trim() : '';
            if (name) locationNameCount.set(name, (locationNameCount.get(name) || 0) + 1);
        }
        for (const node of mapNodes) {
            const name = typeof node?.名称 === 'string' ? node.名称.trim() : '';
            if (name.length < 2 || seenNames.has(`loc:${name}`)) continue;
            seenNames.add(`loc:${name}`);
            if (locationNameCount.get(name) === 1) entityEntries.push({ kind: 'location', name, entity: node });
            else ambiguousNames.add(name);
        }
    }
    if (Array.isArray(factions)) {
        const factionNameCount = new Map<string, number>();
        for (const faction of factions) {
            const name = typeof faction?.名称 === 'string' ? faction.名称.trim() : '';
            if (name) factionNameCount.set(name, (factionNameCount.get(name) || 0) + 1);
        }
        for (const faction of factions) {
            const name = typeof faction?.名称 === 'string' ? faction.名称.trim() : '';
            if (name.length < 2 || seenNames.has(`fac:${name}`)) continue;
            seenNames.add(`fac:${name}`);
            if (factionNameCount.get(name) === 1) entityEntries.push({ kind: 'faction', name, entity: faction });
            else ambiguousNames.add(name);
        }
    }
    // 主角、女主、NPC 的裸名也要能悬浮看简介并点开档案。
    // 女主/队友同属 socialList，无需特殊字段；叙事名称与真实姓名都可以出现在正文里。
    const personEntries: Array<{ name: string; entity: NPC结构 | 玩家资料; isPlayer: boolean }> = [];
    const playerRawNames = new Set<string>();
    if (playerProfile) {
        for (const playerName of 取人物候选名(playerProfile)) {
            playerRawNames.add(playerName);
            personEntries.push({ name: playerName, entity: playerProfile, isPlayer: true });
        }
    }
    const npcList = Array.isArray(socialList) ? socialList : [];
    const npcNameCount = new Map<string, number>();
    for (const npc of npcList) {
        for (const name of 取人物候选名(npc)) {
            npcNameCount.set(name, (npcNameCount.get(name) || 0) + 1);
        }
    }
    for (const npc of npcList) {
        for (const name of 取人物候选名(npc)) {
            // 主角与 NPC 同名时无法判断指谁：整体不做链接（与地点/势力同名处理一致）
            if (playerRawNames.has(name)) {
                ambiguousNames.add(name);
                continue;
            }
            if (name.length < 2 || seenNames.has(`per:${name}`)) continue;
            seenNames.add(`per:${name}`);
            if (npcNameCount.get(name) === 1) personEntries.push({ name, entity: npc, isPlayer: false });
            else ambiguousNames.add(name);
        }
    }
    for (const entry of personEntries) {
        if (ambiguousNames.has(entry.name)) continue;
        entityEntries.push({ kind: 'person', name: entry.name, entity: entry.entity, isPlayer: entry.isPlayer });
    }
    entityEntries.sort((a, b) => b.name.length - a.name.length);
    // 纯文本匹配表：歧义名占位为 null —— 命中后按原文输出，不生成链接
    const plainEntityMap = new Map<string, { kind: 'location' | 'faction' | 'person'; entity: any; isPlayer?: boolean } | null>();
    for (const name of ambiguousNames) {
        plainEntityMap.set(name, null);
    }
    // 地点 / 势力 / 人物跨类型同名（宗门名同时是驻地节点名，或人名与场所同名）时：
    // 正文不写《》就没有区分手段，统一按歧义处理，避免点开错误档案。
    const nameKinds = new Map<string, Set<string>>();
    for (const entry of entityEntries) {
        if (!nameKinds.has(entry.name)) nameKinds.set(entry.name, new Set());
        nameKinds.get(entry.name)!.add(entry.kind);
    }
    for (const [name, kinds] of nameKinds) {
        if (kinds.size > 1) plainEntityMap.set(name, null);
    }
    for (const entry of entityEntries) {
        if (plainEntityMap.has(entry.name)) continue;
        plainEntityMap.set(entry.name, {
            kind: entry.kind,
            entity: entry.entity,
            ...(entry.kind === 'person' ? { isPlayer: entry.isPlayer } : {})
        });
    }
    // 正则交替按书写顺序首匹配而非最长匹配，候选名必须按长度降序排列，长名才能优先于它包含的短名
    const plainPattern = plainEntityMap.size > 0
        ? new RegExp(`(${Array.from(plainEntityMap.keys()).sort((a, b) => b.length - a.length).map(转义正则文本).join('|')})`, 'g')
        : null;

    let keySeq = 0;
    const appendPlainSegment = (segment: string, out: React.ReactNode[]) => {
        if (!segment) return;
        if (!plainPattern) {
            out.push(segment);
            return;
        }
        plainPattern.lastIndex = 0;
        let plainLast = 0;
        let plainMatch: RegExpExecArray | null = null;
        while ((plainMatch = plainPattern.exec(segment)) !== null) {
            const matchedName = plainMatch[1];
            const found = plainEntityMap.get(matchedName);
            // 歧义名：只吞掉位置、不生成链接，避免回退到更短的唯一名（「青溪镇」→ 错链到「青溪」）
            if (!found) {
                if (plainMatch.index > plainLast) out.push(segment.slice(plainLast, plainMatch.index));
                out.push(matchedName);
            } else {
                if (plainMatch.index > plainLast) out.push(segment.slice(plainLast, plainMatch.index));
                if (found.kind === 'location') {
                    out.push(
                        <LocationReferenceButton
                            key={`loc-plain-${keySeq++}-${plainMatch.index}`}
                            name={matchedName}
                            location={found.entity}
                            onOpenMapLocation={onOpenMapLocation}
                            showBrackets={false}
                        />
                    );
                } else if (found.kind === 'faction') {
                    out.push(
                        <FactionReferenceButton
                            key={`fac-plain-${keySeq++}-${plainMatch.index}`}
                            name={matchedName}
                            faction={found.entity}
                            onOpenFaction={onOpenFaction}
                            showBrackets={false}
                        />
                    );
                } else {
                    out.push(
                        <PersonReferenceButton
                            key={`person-plain-${keySeq++}-${plainMatch.index}`}
                            name={matchedName}
                            person={found.entity}
                            isPlayer={found.isPlayer}
                            onOpenNpcDetail={onOpenNpcDetail}
                            showBrackets={false}
                        />
                    );
                }
            }
            plainLast = plainMatch.index + matchedName.length;
        }
        if (plainLast < segment.length) {
            out.push(segment.slice(plainLast));
        }
    };

    const parts: React.ReactNode[] = [];
    const regex = /([《【<])([^《》【】<>\n]{1,32})([》】>])/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null = null;
    while ((match = regex.exec(source)) !== null) {
        const [full, open, rawName, close] = match;
        const isPaired = (open === '《' && close === '》')
            || (open === '【' && close === '】')
            || (open === '<' && close === '>');
        // 物品分「精确」与「模糊」两档：精确同名（名称或 ID 完全一致）仍然最优先；
        // 模糊命中（只是包含关系，如 【回春堂】↔ 物品「回春堂药方」）不能抢先于精确同名的
        // 地点 / 人物 / 势力——否则地图里有「回春堂」这个地点时，正文【回春堂】会被链到一件物品。
        const itemMatch = isPaired ? 查找正文引用物品带匹配方式(rawName, inventoryItems) : null;
        const exactItem = itemMatch?.exact ? itemMatch.item : null;
        const trait = exactItem ? null : (isPaired ? 查找正文引用角色特质(rawName, socialList, playerProfile) : null);
        const person = (exactItem || trait) ? null : (isPaired ? 查找正文引用人物(rawName, socialList, playerProfile) : null);
        // 地点与势力跨类型同名时无法判断指哪个：都不链接（正文写法没有区分手段，宁可不出按钮）
        const location = (exactItem || trait || person) ? null : (isPaired ? 查找正文引用地点(rawName, mapNodes) : null);
        const crossKindConflict = Boolean(location) && Boolean(isPaired && !exactItem && !trait && 查找正文引用势力(rawName, factions));
        const resolvedLocation = crossKindConflict ? null : location;
        const faction = (exactItem || trait || person || resolvedLocation || crossKindConflict) ? null : (isPaired ? 查找正文引用势力(rawName, factions) : null);
        // 模糊物品排最后：上面任何一档精确命中都不再退回模糊物品。
        // 引用名本身是歧义名（两张地图各有「正堂」）时也不退回：
        // 正文指哪个「正堂」都说不清，再去模糊匹配「正堂钥匙」只会把歧义放大成错链。
        const 歧义名 = isPaired && ambiguousNames.has(规范化物品引用文本(rawName));
        const item = exactItem || ((!trait && !person && !resolvedLocation && !crossKindConflict && !faction && !歧义名) ? (itemMatch?.item ?? null) : null);
        const unresolved = !item && !trait && !person && !resolvedLocation && !faction;
        // 《X》/【X】是明确的实体引用写法。没解析到时整段按原文输出并吞掉：
        // 否则 X 的子串会在后续纯文本匹配里被链到别的实体（地图只有「青溪」时，《青溪镇》不能变成指向「青溪」的按钮）。
        // 尖括号未命中仍原样跳过：那多半是泄漏的协议标签或 HTML，不是实体引用，交给上层的清洗处理。
        // 尖括号里的纯中文名（<焦尾铁牌>）同样按「书样式引用」处理：未解析时只输出名字、不保留尖括号。
        // 英文协议标签（<thinking>）不算，继续走原来的原样跳过。
        const 尖括号中文物名 = isPaired && open === '<' && /^[\u4e00-\u9fa5·]{2,12}$/u.test(rawName);
        const bookStyleReference = isPaired && (open === '《' || open === '【' || 尖括号中文物名);
        if (unresolved && !(bookStyleReference || crossKindConflict)) continue;
        if (match.index > lastIndex) appendPlainSegment(source.slice(lastIndex, match.index), parts);
        if (unresolved) {
            // 玩家反馈：正文里未收录的物品引用也不该露出书名号/尖括号（如「一块<焦尾铁牌>」），
            // 只保留名字本身。`【】` 是旁白/判定协议标签，保留原样；尖括号只对纯中文物名去括号，
            // 避免把泄漏的英文协议标签（<thinking>）也当成物品名处理。
            // 只有「尖括号 + 纯中文物名」去括号（AI 违规写法，玩家反馈要求隐藏）；
            // 《X》 是正文实体引用的既有契约（地点/势力/未收录物品都靠它标识），保留原样。
            parts.push(尖括号中文物名 ? rawName : full);
        } else if (item) {
            parts.push(
                <ItemReferenceButton
                    key={`item-ref-${match.index}-${rawName}`}
                    name={rawName}
                    item={item}
                    onOpenInventoryItem={onOpenInventoryItem}
                />
            );
        } else if (trait) {
            const isPlayerTrait = playerProfile && trait.npc === playerProfile;
            parts.push(
                <CharacterTraitReferenceButton
                    key={`trait-ref-${match.index}-${rawName}`}
                    name={rawName}
                    npc={trait.npc}
                    entry={trait.entry}
                    entryKind={trait.entryKind}
                    onOpenNpcDetail={onOpenNpcDetail}
                    isPlayer={isPlayerTrait}
                />
            );
        } else if (person) {
            parts.push(
                <PersonReferenceButton
                    key={`person-ref-${match.index}-${rawName}`}
                    name={rawName}
                    person={person.person}
                    isPlayer={person.isPlayer}
                    onOpenNpcDetail={onOpenNpcDetail}
                    showBrackets
                />
            );
        } else if (resolvedLocation) {
            parts.push(
                <LocationReferenceButton
                    key={`loc-ref-${match.index}-${rawName}`}
                    name={rawName}
                    location={resolvedLocation}
                    onOpenMapLocation={onOpenMapLocation}
                    showBrackets
                />
            );
        } else if (faction) {
            parts.push(
                <FactionReferenceButton
                    key={`fac-ref-${match.index}-${rawName}`}
                    name={rawName}
                    faction={faction}
                    onOpenFaction={onOpenFaction}
                    showBrackets
                />
            );
        }
        lastIndex = match.index + full.length;
    }
    if (lastIndex < source.length) appendPlainSegment(source.slice(lastIndex), parts);
    return parts.length > 0 ? parts : [source];
};

const RawResponseDebugButton: React.FC<{
    onOpen?: () => void;
    className?: string;
}> = ({ onOpen, className = '' }) => {
    if (!onOpen) return null;
    return (
        <button
            type="button"
            onClick={(event) => {
                event.stopPropagation();
                onOpen();
            }}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#b58a55] bg-[#fff7e8] text-[#6f3b13] shadow-[0_5px_14px_rgba(111,59,19,0.18)] transition hover:scale-105 hover:border-[#8a5726] hover:bg-[#fff0d2] focus:outline-none focus:ring-2 focus:ring-wuxia-gold/55 ${className}`}
            title="查看本段 AI 原始回复"
            aria-label="查看本段 AI 原始回复"
            data-raw-response-button="true"
        >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" className="h-3.5 w-3.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
            </svg>
        </button>
    );
};

export const NarratorRenderer: React.FC<{
    text: string;
    visualConfig?: 视觉设置结构;
    inventoryItems?: any[];
    onOpenInventoryItem?: (itemRef: string) => void;
    socialList?: NPC结构[];
    playerProfile?: 玩家资料;
    onOpenNpcDetail?: (npcId: string) => void;
    mapNodes?: 地图层级结构[];
    onOpenMapLocation?: (locationRef: string) => void;
    factions?: 势力结构[];
    onOpenFaction?: (factionRef: string) => void;
    onOpenRawResponse?: () => void;
}> = ({ text, visualConfig, inventoryItems, onOpenInventoryItem, socialList, playerProfile, onOpenNpcDetail, mapNodes, onOpenMapLocation, factions, onOpenFaction, onOpenRawResponse }) => {
    const style = 构建区域文字样式(visualConfig, '旁白');
    const displayText = useMemo(() => 规整旁白换行(text), [text]);
    const paragraphs = useMemo(
        () => displayText.split(/\n+/).map(line => line.trim()).filter(Boolean),
        [displayText]
    );
    const renderedParagraphs = paragraphs.length > 0 ? paragraphs : (displayText ? [displayText] : []);
    return (
        <div className="narrator-renderer w-full my-1 px-8 py-2.5 pr-12 bg-white/5 backdrop-blur-sm border-x-4 border-wuxia-gold/55 leading-relaxed relative overflow-hidden rounded-md shadow-lg transition-all duration-300" style={style}>
            <RawResponseDebugButton onOpen={onOpenRawResponse} className="absolute right-2 top-2 z-20" />
            <div className="relative z-10 space-y-2.5" style={{ fontSize: 'inherit', lineHeight: 'inherit' }}>
                {renderedParagraphs.map((paragraph, index) => (
                    <p
                        key={index}
                        data-narrator-paragraph="true"
                        className="whitespace-pre-wrap break-normal [word-break:normal] [overflow-wrap:break-word] [line-break:strict] tracking-wide"
                        style={{ fontSize: 'inherit', lineHeight: 'inherit' }}
                    >
                        {渲染含档案引用文本(paragraph, inventoryItems, onOpenInventoryItem, socialList, onOpenNpcDetail, playerProfile, mapNodes, onOpenMapLocation, factions, onOpenFaction)}
                    </p>
                ))}
            </div>
        </div>
    );
};

const 解析奖励正文 = (text: string): {
    taskTitle: string;
    issuer: string;
    completionLine: string;
    rewardLine: string;
    rewards: string[];
} => {
    const lines = String(text || '')
        .split(/\n+/)
        .map(line => line.trim())
        .filter(Boolean);
    const completionLine = lines.find(line => line.includes('【任务完成】')) || '';
    const rewardLine = lines.find(line => line.includes('【奖励到账】')) || '';
    const taskTitle = (
        rewardLine.match(/「([^」]+)」/)?.[1]
        || completionLine.match(/「([^」]+)」/)?.[1]
        || '任务'
    ).trim();
    const issuer = (
        rewardLine.match(/由(.+?)发放/)?.[1]
        || completionLine.match(/已由(.+?)确认完成/)?.[1]
        || '任务发布人'
    ).trim();
    const rewardBody = (
        rewardLine.match(/发放[：:]\s*([\s\S]*?)(?:。|$)/)?.[1]
        || ''
    ).trim();
    const rewards = rewardBody
        .split(/[、，,；;]/)
        .map(item => item.trim())
        .filter(Boolean)
        .filter(item => !/背包|贡献|技艺和属性点已同步/.test(item));
    return { taskTitle, issuer, completionLine, rewardLine, rewards };
};

const 奖励标签样式 = (reward: string): string => {
    if (/铜钱|银子|银两|元宝|金元宝|灵石|灵玉|灵晶|金币|银币|铜币|信用点|通用点数|奖励点|支线剧情|物资券|物资票/.test(reward)) return 'border-yellow-600/35 bg-yellow-400/16 text-yellow-950';
    if (/物品|x\d+|×\d+|\*\d+/i.test(reward)) return 'border-emerald-500/35 bg-emerald-500/12 text-emerald-950';
    if (/贡献|信用|额度/.test(reward)) return 'border-amber-500/45 bg-amber-400/18 text-amber-950';
    if (/技艺|技能|熟练度/.test(reward)) return 'border-sky-500/35 bg-sky-500/12 text-sky-950';
    if (/属性点|境界/.test(reward)) return 'border-violet-500/35 bg-violet-500/12 text-violet-950';
    return 'border-stone-400/45 bg-stone-200/65 text-stone-950';
};

export const RewardRenderer: React.FC<{ text: string; visualConfig?: 视觉设置结构; onOpenRawResponse?: () => void }> = ({ text, visualConfig, onOpenRawResponse }) => {
    const style = 构建区域文字样式(visualConfig, '旁白');
    const parsed = 解析奖励正文(text);
    return (
        <div className="reward-renderer w-full my-4 sm:my-5 px-1.5 sm:px-4 flex justify-center" data-reward-card="true" style={style}>
            <div className="relative w-full sm:w-11/12 md:w-5/6 lg:w-3/4 overflow-hidden rounded-xl border-2 border-amber-500/45 bg-[#fff8e6] text-[#24170a] shadow-[0_18px_45px_rgba(0,0,0,0.22)]">
                <RawResponseDebugButton onOpen={onOpenRawResponse} className="absolute right-2 top-2 z-20" />
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-500 via-emerald-500 to-sky-500" />
                <div className="flex flex-col gap-3 px-4 py-4 pr-12 sm:px-5 sm:py-5 sm:pr-14">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-600/35 bg-amber-500/18 text-amber-800 shadow-sm">
                                <IconCoins size={22} />
                            </span>
                            <div className="min-w-0">
                                <div className="text-[11px] font-black tracking-[0.18em] text-amber-800/80">任务完成</div>
                                <div className="truncate text-base font-black text-stone-950 sm:text-lg">{去除展示引用括号(parsed.taskTitle)}</div>
                            </div>
                        </div>
                        <div className="max-w-full rounded-lg border border-stone-300 bg-white/70 px-3 py-1.5 text-[12px] font-bold text-stone-800 shadow-sm">
                            {parsed.issuer} 确认并发放
                        </div>
                    </div>

                    {parsed.rewards.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {parsed.rewards.map((reward, index) => (
                                <span
                                    key={`${reward}-${index}`}
                                    className={`max-w-full rounded-lg border px-2.5 py-1.5 text-[12px] font-black leading-relaxed shadow-sm ${奖励标签样式(reward)}`}
                                    title={去除展示引用括号(reward)}
                                >
                                    {去除展示引用括号(reward)}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-lg border border-stone-300 bg-white/70 px-3 py-2 text-[13px] font-semibold text-stone-700">
                            奖励说明已确认，相关变量已同步。
                        </div>
                    )}

                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[12px] font-semibold leading-relaxed text-emerald-950">
                        背包、贡献、技艺、属性点等成长项已同步写入当前存档。
                    </div>
                </div>
            </div>
        </div>
    );
};

const 规范化称呼 = (value: string): string => value.trim().replace(/^[【\[\(（「『]+/, '').replace(/[】\]\)）」』]+$/, '').trim();

const 获取NPC头像地址 = (sender: string, socialList?: NPC结构[]): string => {
    const normalizedSender = 规范化称呼(sender || '');
    if (!normalizedSender) return '';
    const candidates = (Array.isArray(socialList) ? socialList : []).filter((npc) => {
        const name = typeof npc?.姓名 === 'string' ? 规范化称呼(npc.姓名) : '';
        return name === normalizedSender;
    });
    for (const npc of candidates) {
        const history = Array.isArray(npc?.图片档案?.生图历史) ? npc.图片档案.生图历史 : [];
        const selectedAvatarImageId = typeof npc?.图片档案?.已选头像图片ID === 'string'
            ? npc.图片档案.已选头像图片ID.trim()
            : '';
        const selectedAvatarRecord = selectedAvatarImageId
            ? history.find((item) => item?.id === selectedAvatarImageId && item?.状态 === 'success' && 获取图片展示地址(item))
            : undefined;
        if (获取图片展示地址(selectedAvatarRecord)) {
            return 获取图片展示地址(selectedAvatarRecord);
        }
        const avatarRecord = history.find((item) => item?.状态 === 'success' && item?.构图 === '头像' && 获取图片展示地址(item));
        if (获取图片展示地址(avatarRecord)) {
            return 获取图片展示地址(avatarRecord);
        }
        const selectedPortraitImageId = typeof npc?.图片档案?.已选立绘图片ID === 'string'
            ? npc.图片档案.已选立绘图片ID.trim()
            : '';
        const selectedPortraitRecord = selectedPortraitImageId
            ? history.find((item) => item?.id === selectedPortraitImageId && item?.状态 === 'success' && 获取图片展示地址(item))
            : undefined;
        if (获取图片展示地址(selectedPortraitRecord)) {
            return 获取图片展示地址(selectedPortraitRecord);
        }
        const portraitRecord = history.find((item) => item?.状态 === 'success' && (item?.构图 === '半身' || item?.构图 === '立绘') && item?.图片用途 !== '背景' && 获取图片展示地址(item));
        if (获取图片展示地址(portraitRecord)) {
            return 获取图片展示地址(portraitRecord);
        }
        const profileUrl = 获取图片资源文本地址((npc as any)?.头像图片URL || (npc as any)?.立绘图片URL);
        if (profileUrl) {
            return profileUrl;
        }
    }
    return '';
};

const 是否主角称呼 = (sender: string, playerName?: string): boolean => {
    const normalized = 规范化称呼(sender);
    if (!normalized) return false;
    if (normalized === '你' || normalized === '我' || normalized === '主角') return true;
    if (playerName && normalized === playerName.trim()) return true;
    return false;
};

const 获取对白显示名称 = (sender: string, playerName?: string): string => {
    const fallback = (sender || '').trim() || '旁白';
    if (是否主角称呼(sender, playerName)) {
        return (playerName || '').trim() || fallback;
    }
    return fallback;
};

type 玩家资料 = {
    姓名?: string;
    头像图片URL?: string;
    天赋列表?: any[];
    出身背景?: any;
};

const 获取匹配NPC = (sender: string, socialList?: NPC结构[]): NPC结构 | null => {
    const normalizedSender = 规范化称呼(sender || '');
    if (!normalizedSender) return null;
    const list = Array.isArray(socialList) ? socialList : [];
    return list.find((npc) => {
        const name = typeof npc?.姓名 === 'string' ? 规范化称呼(npc.姓名) : '';
        return name === normalizedSender;
    }) || null;
};

export const CharacterRenderer: React.FC<{
    sender: string;
    text: string;
    visualConfig?: 视觉设置结构;
    socialList?: NPC结构[];
    playerProfile?: 玩家资料;
    onOpenNpcDetail?: (npcId: string) => void;
    inventoryItems?: any[];
    onOpenInventoryItem?: (itemRef: string) => void;
    mapNodes?: 地图层级结构[];
    onOpenMapLocation?: (locationRef: string) => void;
    factions?: 势力结构[];
    onOpenFaction?: (factionRef: string) => void;
    onOpenRawResponse?: () => void;
}> = ({ sender, text, visualConfig, socialList, playerProfile, onOpenNpcDetail, inventoryItems, onOpenInventoryItem, mapNodes, onOpenMapLocation, factions, onOpenFaction, onOpenRawResponse }) => {
    use图片资源回源预取(playerProfile?.头像图片URL, socialList);
    const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false);
    const displayText = (text || '')
        .replace(/\s*\n+\s*/g, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/([，,、；;。！？!?…~—])\s*”\s+“/g, '$1')
        .replace(/([，,、；;。！？!?…~—])\s*」\s+「/g, '$1')
        .replace(/([，,、；;。！？!?…~—])\s*』\s+『/g, '$1')
        .trim();
    const displaySender = 获取对白显示名称(sender, playerProfile?.姓名);
    const colors = ['bg-red-900', 'bg-blue-900', 'bg-emerald-900', 'bg-violet-900', 'bg-amber-900'];
    const colorIdx = displaySender.charCodeAt(0) % colors.length;
    const bgClass = colors[colorIdx];
    const style = 构建区域文字样式(visualConfig, '角色对话');
    const usePlayerAvatar = 是否主角称呼(sender, playerProfile?.姓名);
    const matchedNpc = usePlayerAvatar ? null : 获取匹配NPC(sender, socialList);
    const avatarUrl = usePlayerAvatar ? 获取图片资源文本地址(playerProfile?.头像图片URL) : 获取NPC头像地址(sender, socialList);
    const handleAvatarClick = () => {
        if (matchedNpc?.id && onOpenNpcDetail) {
            onOpenNpcDetail(matchedNpc.id);
            return;
        }
        if (avatarUrl) {
            setAvatarPreviewOpen(true);
        }
    };
    const roleNameStyle: React.CSSProperties = {
        ...style,
        color: '#f3f4f6',
        fontSize: `clamp(10px, calc(${style.fontSize || '16px'} * 0.75), 14px)`,
        lineHeight: 1.2,
        fontWeight: 'bold'
    };

    return (
        <div className="flex w-full my-3 items-start group pl-1 min-w-0">
            <div className="flex flex-col items-center mr-2.5 sm:mr-5 relative z-20 shrink-0">
                <div className={`chat-character-avatar-tile w-11 h-11 sm:w-16 sm:h-16 ${avatarUrl ? 'bg-black/25' : bgClass} rounded-xl sm:rounded-2xl flex items-center justify-center text-white/90 font-black text-lg sm:text-2xl shadow-[0_6px_14px_rgba(0,0,0,0.24)] border border-white/10 sm:border-2 ring-1 ring-wuxia-gold/20 relative overflow-hidden transition-all group-hover:scale-105 group-hover:ring-wuxia-gold/40 duration-500`}>
                    <div className="chat-character-avatar-noise absolute inset-0 bg-noise opacity-20 mix-blend-overlay"></div>
                    {avatarUrl ? (
                        <button
                            type="button"
                            onClick={handleAvatarClick}
                            className="relative z-10 h-full w-full"
                            aria-label={matchedNpc?.id ? `打开 ${displaySender} 人物详情` : `放大查看 ${displaySender} 头像`}
                        >
                            <img src={avatarUrl} alt={`${displaySender} 头像`} className="w-full h-full object-cover" />
                        </button>
                    ) : (
                        <span className="relative z-10 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{displaySender[0]}</span>
                    )}
                    <div className="absolute inset-0 border border-inset border-white/5 pointer-events-none"></div>
                </div>
                <div className="chat-character-nameplate mt-1.5 sm:mt-2 bg-black/70 border border-wuxia-gold/30 px-2 sm:px-3 py-0.5 rounded shadow-[0_3px_8px_rgba(0,0,0,0.22)] z-20 max-w-[64px] sm:max-w-[90px] text-center backdrop-blur-sm relative">
                    <div className="chat-character-nameplate-dot absolute -top-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-wuxia-gold/40 rounded-full"></div>
                    <span className="chat-character-name tracking-wider truncate block" style={roleNameStyle}>{displaySender}</span>
                </div>
            </div>
            <div className="relative flex-1 mt-0.5 sm:mt-1 min-w-0">
                <div className="mobile-chat-dialogue-bubble relative bg-[#fcfaf7] px-3.5 sm:px-6 py-3 pr-12 sm:py-4 sm:pr-14 rounded-xl sm:rounded-2xl shadow-[0_10px_25px_rgba(0,0,0,0.15)] border border-black/10 z-10 min-h-[52px] sm:min-h-[64px] flex items-center group-hover:border-wuxia-gold/40 transition-colors duration-500" data-mobile-chat-bubble="true">
                    <RawResponseDebugButton onOpen={onOpenRawResponse} className="absolute right-2 top-2 z-20" />
                    <div className="absolute top-3.5 sm:top-4 -left-1.5 w-3 h-3 sm:w-4 sm:h-4 bg-[#fcfaf7] rotate-45 border-l border-b border-black/10 -z-10"></div>
                    <p className="font-medium relative z-10 tracking-wide whitespace-normal break-words leading-relaxed text-[#1a1a1a]" style={style}>
                        {渲染含档案引用文本(displayText, inventoryItems, onOpenInventoryItem, socialList, onOpenNpcDetail, playerProfile, mapNodes, onOpenMapLocation, factions, onOpenFaction)}
                    </p>
                </div>
            </div>
            {avatarUrl && avatarPreviewOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[1002] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
                    onClick={() => setAvatarPreviewOpen(false)}
                >
                    <div
                        className="relative max-h-[88vh] max-w-[88vw]"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={() => setAvatarPreviewOpen(false)}
                            className="absolute top-2 right-2 z-10 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-xs text-white/90 transition hover:bg-black/75"
                        >
                            关闭
                        </button>
                        <img
                            src={avatarUrl}
                            alt={`${sender} 头像`}
                            className="max-h-[88vh] max-w-[88vw] rounded-2xl border border-white/10 object-contain shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
                        />
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

const 规范化判定资源字段文本 = (value: string | undefined, energyLabel: string): string | undefined => {
    if (!value || energyLabel === '内力') return value;
    return value.replace(/内力/g, energyLabel);
};

const 规范化判定内力措辞 = (value: string, energyLabel: string): string => {
    if (!value || energyLabel === '内力') return value;
    return value.replace(/内力(?=$|[\s+\-\d：:./%点值消耗亏空见底不足恢复上限，,。；;、)）])/g, energyLabel);
};

export const JudgmentRenderer: React.FC<{
    text: string;
    thoughtBlock?: JudgmentThoughtBlock;
    isNsfw?: boolean;
    visualConfig?: 视觉设置结构;
    openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null;
    prefix?: string;
    onOpenRawResponse?: () => void;
}> = ({ text, thoughtBlock, isNsfw, visualConfig, openingConfig, prefix, onOpenRawResponse }) => {
    const parsed = parseJudgmentText(text);
    const energyLabel = useMemo(
        () => (openingConfig ? 获取题材资源文案(openingConfig.题材模式, openingConfig.modeRuntimeProfile).能量 : '内力'),
        [openingConfig]
    );
    const [isExpanded, setIsExpanded] = useState(true);
    const [showThought, setShowThought] = useState(false);
    const thoughtLines = useMemo(() => (thoughtBlock?.text || thoughtBlock?.raw || '')
        .replace(/^【\s*(?:NSFW)?判定\s*】.*$/gmi, '')
        .split('\n')
        .map(line => 规范化判定内力措辞(line.trim(), energyLabel))
        .filter(Boolean), [thoughtBlock?.raw, thoughtBlock?.text, energyLabel]);
    const thoughtBreakdowns = useMemo(() => parseJudgmentBreakdownSections(thoughtLines), [thoughtLines]);
    
    const scoreValue = parsed.score;
    const difficultyValue = parsed.difficulty;
    const hasScorePair = Number.isFinite(scoreValue) && Number.isFinite(difficultyValue) && (scoreValue !== 0 || difficultyValue !== 0);
    const scoreDelta = hasScorePair ? scoreValue - difficultyValue : null;
    const result = 根据差额校正判定结果(parsed.result, scoreDelta);
    const style = 构建区域文字样式(visualConfig, '判定');
    const displayCategory = parsed.category !== '判定'
        ? parsed.category
        : (提取判定前缀名称(prefix) || parsed.category);
    const displayCost = 规范化判定资源字段文本(parsed.cost, energyLabel);
    const displayRemaining = 规范化判定资源字段文本(parsed.remaining, energyLabel);
    const displayModifiers = useMemo(() => parsed.modifiers.map((item) => ({
        ...item,
        raw: 规范化判定内力措辞(item.raw, energyLabel),
        description: item.description ? 规范化判定内力措辞(item.description, energyLabel) : item.description
    })), [parsed.modifiers, energyLabel]);
    const scoreBreakdownItems = thoughtBreakdowns.score.length > 0
        ? thoughtBreakdowns.score
        : displayModifiers.map(modifierToBreakdownItem);
    const difficultyBreakdownItems = thoughtBreakdowns.difficulty;
    const summaryItems = [
        parsed.winner ? `胜方：${parsed.winner}` : '',
        parsed.loser ? `败方：${parsed.loser}` : '',
        parsed.discovery ? `发现度：${parsed.discovery}` : '',
        parsed.consequence ? `后果：${规范化判定内力措辞(parsed.consequence, energyLabel)}` : ''
    ].filter(Boolean);

    const isSuccess = /(成功|大成功|极成功|胜方|锁定)/.test(result) && !/(失败|大失败|极失败|败方|偏离)/.test(result);
    const isCrit = /(大成功|极成功|大失败|极失败|致残|重创)/.test(result);

    const getTheme = () => {
        if (isNsfw) return {
            border: 'border-pink-500/50',
            bg: 'bg-gradient-to-br from-pink-950/90 to-purple-900/90',
            accent: 'text-pink-400',
            successColor: isSuccess ? 'text-pink-300' : 'text-pink-500/70',
            bar: 'bg-pink-500',
            icon: <IconHeart size={16} />,
            glow: 'shadow-[0_0_15px_rgba(236,72,153,0.3)]'
        };

        const categoryKey = `${prefix || ''} ${displayCategory}`.trim();
        if (categoryKey.includes('洞察') || categoryKey.includes('瞄准') || categoryKey.includes('识破')) return {
            border: 'border-amber-500/50',
            bg: 'bg-gradient-to-br from-[#1a1500]/95 to-black/95',
            accent: 'text-amber-400',
            successColor: isSuccess ? 'text-amber-200' : 'text-amber-600',
            bar: 'bg-amber-500',
            icon: <IconEye size={16} />,
            glow: 'shadow-[0_0_15px_rgba(245,158,11,0.3)]'
        };
        if (categoryKey.includes('反馈') || categoryKey.includes('消耗') || categoryKey.includes('衰退')) return {
            border: 'border-emerald-500/50',
            bg: 'bg-gradient-to-br from-[#001a0a]/95 to-black/95',
            accent: 'text-emerald-400',
            successColor: isSuccess ? 'text-emerald-200' : 'text-emerald-600',
            bar: 'bg-emerald-500',
            icon: <IconBattery size={16} />,
            glow: 'shadow-[0_0_15px_rgba(16,185,129,0.3)]'
        };
        if (categoryKey.includes('先机') || categoryKey.includes('防御') || categoryKey.includes('化解') || categoryKey.includes('闪避') || categoryKey.includes('对策')) return {
            border: 'border-cyan-500/50',
            bg: 'bg-gradient-to-br from-[#001a1a]/95 to-black/95',
            accent: 'text-cyan-400',
            successColor: isSuccess ? 'text-cyan-200' : 'text-cyan-600',
            bar: 'bg-cyan-500',
            icon: <IconShield size={16} />,
            glow: 'shadow-[0_0_15px_rgba(6,182,212,0.3)]'
        };
        if (categoryKey.includes('态势')) return {
            border: 'border-violet-500/50',
            bg: 'bg-gradient-to-br from-[#12001a]/95 to-black/95',
            accent: 'text-violet-300',
            successColor: isSuccess ? 'text-violet-200' : 'text-violet-500',
            bar: 'bg-violet-500',
            icon: <IconCompass size={16} />,
            glow: 'shadow-[0_0_15px_rgba(139,92,246,0.28)]'
        };
        if (categoryKey.includes('接战') || categoryKey.includes('对撞') || categoryKey.includes('对抗') || categoryKey.includes('伤害') || categoryKey.includes('反击')) return {
            border: 'border-orange-500/50',
            bg: 'bg-gradient-to-br from-[#1a0f00]/95 to-black/95',
            accent: 'text-orange-400',
            successColor: isSuccess ? 'text-orange-200' : 'text-orange-600',
            bar: 'bg-orange-500',
            icon: <IconExplosion size={16} />,
            glow: 'shadow-[0_0_15px_rgba(249,115,22,0.3)]'
        };

        return {
            border: isSuccess ? 'border-wuxia-gold/50' : 'border-gray-600/50',
            bg: isSuccess ? 'bg-gradient-to-br from-[#1a1500]/90 to-black/90' : 'bg-gradient-to-br from-gray-900/90 to-black/90',
            accent: isSuccess ? 'text-wuxia-gold' : 'text-gray-400',
            successColor: isSuccess ? 'text-yellow-200' : 'text-gray-300',
            bar: isSuccess ? 'bg-wuxia-gold' : 'bg-gray-500',
            icon: <IconDice size={16} />,
            glow: isSuccess ? 'shadow-[0_0_15px_rgba(212,175,55,0.2)]' : ''
        };
    };

    const theme = getTheme();
    const renderBreakdownSection = (
        title: string,
        items: JudgmentBreakdownItem[],
        kind: JudgmentBreakdownKind,
        value: number,
        fallback: string
    ) => (
        <div className="rounded-lg border border-white/10 bg-black/45 px-2.5 py-1.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-black tracking-[0.14em] text-wuxia-gold/95">{title}</span>
                <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-xs sm:text-sm font-black text-gray-100">{value}</span>
            </div>
            {items.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                    {items.map((item, index) => {
                        const isPositive = typeof item.value === 'number' && item.value > 0;
                        const isNegative = typeof item.value === 'number' && item.value < 0;
                        const titleText = `${item.label}：${formatBreakdownValue(item, kind)}${item.description ? `（${item.description}）` : ''}`;
                        return (
                            <div
                                key={`${kind}-${item.label}-${index}`}
                                title={titleText}
                                className={`min-w-0 max-w-full rounded border px-2 py-0.5 text-[11px] sm:text-xs leading-snug transition-colors ${
                                    isPositive ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100' :
                                    isNegative ? 'border-rose-500/40 bg-rose-500/10 text-rose-100' :
                                    'border-white/10 bg-white/5 text-gray-100'
                                }`}
                            >
                                <span className="mr-1 font-bold text-gray-200">{item.label}</span>
                                <span className="mr-1 font-mono font-black">{formatBreakdownValue(item, kind)}</span>
                                {item.description && (
                                    <span className="text-gray-300">{item.description}</span>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] font-semibold text-gray-300">
                    {fallback}
                </div>
            )}
        </div>
    );

    return (
        <div className="judgment-renderer mx-auto w-full max-w-2xl my-2 sm:my-2.5 px-1 sm:px-2 relative group transition-all duration-300 flex justify-center" data-judgment-card="true" style={style}>
            {/* 动态背景发光 */}
            <div className={`absolute inset-0 w-full mx-auto rounded-lg ${theme.glow} opacity-25 blur-lg -z-10 transition-opacity group-hover:opacity-45`}></div>
            
            <div className={`relative z-10 w-full border ${theme.border} rounded-lg shadow-xl overflow-hidden ${theme.bg} backdrop-blur-md`} style={{ isolation: 'isolate', backgroundColor: 'rgba(5,5,5,0.96)' }}>
                <RawResponseDebugButton onOpen={onOpenRawResponse} className="absolute right-1.5 top-1.5 z-30" />
                {/* 顶部标题栏 */}
                <button
                    type="button"
                    className="relative w-full flex items-center justify-between gap-1 sm:gap-2 px-2.5 pr-11 sm:px-3 sm:pr-12 py-1.5 sm:py-2 border-b border-white/10 bg-black/40 text-left transition-colors duration-300 hover:bg-black/50"
                    onClick={() => setIsExpanded(prev => !prev)}
                >
                    <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 pr-1 flex-1">
                        <span className="shrink-0 filter drop-shadow-[0_0_6px_rgba(255,255,255,0.45)]">{theme.icon}</span>
                        <span className="text-[10px] sm:text-[11px] px-1.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-gray-200 shrink-0">{displayCategory}</span>
                        <span className={`font-black text-xs sm:text-sm tracking-[0.06em] sm:tracking-[0.12em] ${theme.accent} truncate`} style={{ fontFamily: style.fontFamily, fontStyle: style.fontStyle }}>{parsed.eventName}</span>
                    </div>

                    {!isExpanded && (
                        <div className={`text-sm sm:text-base font-black italic tracking-wider sm:tracking-[0.14em] ${theme.successColor} drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] shrink-0 px-1`} style={{ fontFamily: style.fontFamily }}>
                            {result}
                        </div>
                    )}
                    
                    <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-auto">
                        {isExpanded && (
                            <div className="hidden sm:flex text-[10px] bg-white/5 px-2 py-0.5 rounded-full text-gray-400 border border-white/10 backdrop-blur-sm">
                                <span className="opacity-45 mr-1 font-sans tracking-tighter">判定角色</span>
                                <span className="text-gray-200 font-bold max-w-[80px] truncate">{parsed.target}</span>
                            </div>
                        )}
                        <span className="text-[9px] font-mono opacity-55 text-gray-300 border border-white/10 px-1 py-0.5 rounded">{isExpanded ? '收起' : '展开'}</span>
                    </div>
                </button>

                {isExpanded && (
                <div className="p-2.5 sm:p-3.5 flex flex-col items-center relative">
                    {/* 暴击/大成功时的背景扫光 */}
                    {isCrit && (
                        <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20">
                            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[200%] h-10 bg-gradient-to-r from-transparent via-white to-transparent rotate-[35deg] animate-sweep"></div>
                        </div>
                    )}

                    {hasScorePair && (
                        <div className="w-full mb-2 sm:mb-2.5 relative font-sans">
                            <div className="rounded-xl border border-white/12 bg-black/35 p-2 sm:p-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.3)]">
                                {renderBreakdownSection('判定值拆解细节', scoreBreakdownItems, 'score', scoreValue, '暂无判定值拆解，使用最终判定值。')}

                                <div className="my-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                    <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-right">
                                        <div className="text-[10px] font-black tracking-[0.14em] text-gray-400">判定值</div>
                                        <div className={`font-mono text-base sm:text-lg font-black leading-tight ${theme.successColor}`}>{scoreValue}</div>
                                    </div>
                                    <div className={`rounded-xl border px-3 sm:px-4 py-1 text-center shadow-[0_6px_16px_rgba(0,0,0,0.35)] ${isSuccess ? 'border-wuxia-gold/60 bg-wuxia-gold/12 text-wuxia-gold' : 'border-gray-500/50 bg-black/65 text-gray-100'}`}>
                                        <div className="text-[9px] sm:text-[10px] font-black tracking-[0.18em] opacity-80">差额</div>
                                        <div className="font-mono text-lg sm:text-2xl font-black leading-tight">
                                            {scoreDelta !== null && scoreDelta > 0 ? '+' : ''}{scoreDelta}
                                        </div>
                                    </div>
                                    <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-left">
                                        <div className="text-[10px] font-black tracking-[0.14em] text-gray-400">难度值</div>
                                        <div className="font-mono text-base sm:text-lg font-black leading-tight text-gray-100">{difficultyValue}</div>
                                    </div>
                                </div>

                                {renderBreakdownSection('难度拆解细节', difficultyBreakdownItems, 'difficulty', difficultyValue, '暂无难度拆解，使用最终难度值。')}
                            </div>
                        </div>
                    )}

                    <div className="w-full flex flex-col items-center text-center">
                        <div className={`text-base sm:text-xl font-black italic tracking-[0.14em] sm:tracking-[0.2em] mb-1.5 sm:mb-2 ${theme.successColor} drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] filter`} style={{ fontFamily: style.fontFamily }}>{result}</div>

                        {parsed.narrative && parsed.narrative.length > 0 && (
                            <div className="w-full mb-2 px-3 py-2 rounded-lg border border-white/10 bg-black/40 text-left text-xs sm:text-sm leading-6 text-gray-200 whitespace-pre-wrap break-words font-sans">
                                {parsed.narrative.map(line => 规范化判定内力措辞(line, energyLabel)).join('\n')}
                            </div>
                        )}

                        {/* 战斗核心数值区域 */}
                        <div className="flex flex-wrap gap-1.5 justify-center max-w-full px-1 mb-1.5 sm:mb-2">
                            {parsed.target !== '自身' && (
                                <div className="flex items-center text-[10px] sm:text-[11px] bg-black/50 border border-white/10 rounded-md overflow-hidden shrink-0">
                                    <span className="px-1.5 py-0.5 text-gray-500 bg-white/5">判定角色</span>
                                    <span className="px-1.5 py-0.5 text-gray-200 font-bold max-w-[100px] truncate">{parsed.target}</span>
                                </div>
                            )}

                            {typeof parsed.damage === 'number' && (
                                <div className="flex items-center text-[11px] sm:text-xs bg-rose-950/40 border border-rose-500/50 rounded-md overflow-hidden shrink-0 shadow-[0_0_8px_rgba(244,63,94,0.25)]">
                                    <span className="px-1.5 py-0.5 bg-rose-500/20 text-rose-300 font-bold tracking-wider">伤害</span>
                                    <span className="px-2 py-0.5 text-rose-100 font-black font-mono">-{parsed.damage}</span>
                                </div>
                            )}

                            {displayCost && (
                                <div className="flex items-center text-[10px] sm:text-[11px] bg-cyan-950/40 border border-cyan-500/30 rounded-md overflow-hidden shrink-0">
                                    <span className="px-1.5 py-0.5 bg-cyan-500/10 text-cyan-400">消耗</span>
                                    <span className="px-1.5 py-0.5 text-cyan-200 font-bold">{displayCost}</span>
                                </div>
                            )}
                            
                            {displayRemaining && (
                                <div className="flex items-center text-[10px] sm:text-[11px] bg-emerald-950/40 border border-emerald-500/30 rounded-md overflow-hidden shrink-0">
                                    <span className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-400">剩余</span>
                                    <span className="px-1.5 py-0.5 text-emerald-200 font-bold">{displayRemaining}</span>
                                </div>
                            )}
                            
                            {!hasScorePair && (typeof parsed.delta === 'number' || typeof scoreDelta === 'number') && (
                                <div className="flex items-center text-[10px] sm:text-[11px] bg-amber-950/40 border border-amber-500/30 rounded-md overflow-hidden shrink-0 hover:bg-amber-900/40 transition-colors">
                                    <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-500">差额</span>
                                    <span className={`px-1.5 py-0.5 font-bold font-mono ${(typeof parsed.delta === 'number' ? parsed.delta : scoreDelta!) >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>
                                        {(typeof parsed.delta === 'number' ? parsed.delta : scoreDelta!) > 0 ? '+' : ''}{(typeof parsed.delta === 'number' ? parsed.delta : scoreDelta!)}
                                    </span>
                                </div>
                            )}
                        </div>

                        {summaryItems.length > 0 && (
                            <div className="flex flex-wrap gap-1 justify-center max-w-[95%] mb-1.5">
                                {summaryItems.map((item, i) => (
                                    <div key={`${item}-${i}`} className="text-[10px] px-2 py-0.5 rounded border border-white/5 bg-black/40 text-gray-300 whitespace-nowrap">
                                        {item}
                                    </div>
                                ))}
                            </div>
                        )}

                        {!hasScorePair && (
                        <div className="flex flex-wrap gap-1.5 justify-center max-w-full px-1">
                            {displayModifiers.map((detail, i) => {
                                const isPositive = typeof detail.value === 'number' && detail.value > 0;
                                const isNegative = typeof detail.value === 'number' && detail.value < 0;
                                
                                return (
                                    <div 
                                        key={`${detail.key}-${i}`} 
                                        className={`text-[10px] sm:text-[11px] px-2 py-0.5 rounded border backdrop-blur-md transition-all flex items-center gap-1 ${
                                            isPositive ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 
                                            isNegative ? 'border-rose-500/40 bg-rose-500/10 text-rose-300' : 
                                            'border-white/10 bg-white/5 text-gray-400'
                                        } whitespace-nowrap`}
                                    >
                                        <span className="opacity-65 font-sans tracking-tight uppercase">{detail.label}</span>
                                        <span className="font-black font-mono text-[11px]">
                                            {detail.value === null ? detail.raw : `${detail.value >= 0 ? `+${detail.value}` : detail.value}`}
                                        </span>
                                        {detail.description && (
                                            <span className="ml-0.5 opacity-90 text-[10px] bg-white/5 px-1 py-0.5 rounded-sm border border-white/10 italic text-white">{detail.description}</span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        )}
                        
                        {/* 判定思考展开 */}
                        {thoughtLines.length > 0 && (
                            <div className="w-full mt-2 pt-2 border-t border-white/5 text-left">
                                <button
                                    type="button"
                                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border transition-all duration-200 ${showThought ? 'bg-white/10 border-white/20 text-white' : 'bg-black/40 border-white/5 text-gray-400 hover:text-white hover:border-white/10'}`}
                                    onClick={() => setShowThought(prev => !prev)}
                                >
                                    <div className="flex items-center gap-1.5">
                                        <div className={`w-1.5 h-1.5 rounded-full ${theme.bar} ${showThought ? 'animate-pulse' : ''}`}></div>
                                        <span className="text-[11px] font-bold tracking-[0.14em] opacity-90">判定思考</span>
                                    </div>
                                    <span className="text-[9px] font-mono opacity-55">{showThought ? '收起' : '展开'}</span>
                                </button>
                                {showThought && (
                                    <div className="mt-2 rounded-lg border border-white/10 bg-black/70 p-2.5 sm:p-3 text-xs sm:text-sm leading-6 text-gray-200 whitespace-pre-wrap break-words font-sans animate-in fade-in slide-in-from-top-2">
                                        {thoughtLines.join('\n')}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
                )}
            </div>
            {isCrit && <div className={`absolute inset-0 w-full sm:w-11/12 md:w-5/6 lg:w-3/4 mx-auto rounded-lg bg-gradient-to-r ${isNsfw ? 'from-pink-500/20' : 'from-wuxia-gold/20'} to-transparent blur-md -z-10`}></div>}
        </div>
    );
};

// ─── 酒馆预设 HTML 渲染器 ───

/** 沙箱 iframe 加载中的占位 UI */
const SandboxedCardSkeleton: React.FC = () => (
    <div className="w-full my-1 px-4 py-3 bg-white/5 backdrop-blur-sm border border-white/10 rounded-lg animate-pulse">
        <div className="h-4 bg-white/10 rounded w-3/4 mb-2" />
        <div className="h-4 bg-white/10 rounded w-1/2" />
    </div>
);

/**
 * 酒馆预设 HTML 内容渲染器
 *
 * 根据 htmlRenderMode 选择渲染方式：
 * - 'sandbox': 含 <script> 的 JS 交互产出 → 沙箱 iframe
 * - 'purify': 仅 HTML 美化产出 → DOMPurify 清洗后 dangerouslySetInnerHTML
 */
export const TavernHtmlRenderer: React.FC<{
    /** DOMPurify 清洗后的安全 HTML */
    htmlContent: string;
    /** 渲染模式 */
    htmlRenderMode: 'sandbox' | 'purify';
    /** 沙箱桥接动作回调 */
    onTavernAction?: (action: 酒馆沙箱动作) => void;
    /** 额外 CSS 类名 */
    className?: string;
}> = ({ htmlContent, htmlRenderMode, onTavernAction, className = '' }) => {
    // 沙箱 iframe 模式（含 JS 交互）
    if (htmlRenderMode === 'sandbox' && onTavernAction) {
        return (
            <Suspense fallback={<SandboxedCardSkeleton />}>
                <SandboxedCard
                    htmlContent={htmlContent}
                    onAction={onTavernAction}
                    className={className}
                />
            </Suspense>
        );
    }

    // DOMPurify 清洗后的安全 HTML 渲染
    if (htmlRenderMode === 'purify') {
        return (
            <div
                className={`tavern-html-content w-full my-1 px-4 py-2 bg-white/5 backdrop-blur-sm border border-white/10 rounded-lg prose prose-invert prose-sm max-w-none ${className}`}
                dangerouslySetInnerHTML={{ __html: htmlContent }}
            />
        );
    }

    // fallback: 沙箱模式但没有 onTavernAction，降级为文本显示
    if (htmlRenderMode === 'sandbox') {
        return (
            <div className="tavern-html-fallback w-full my-1 px-4 py-2 bg-white/5 backdrop-blur-sm border border-amber-500/30 rounded-lg">
                <p className="text-[11px] text-amber-400/80 mb-1">🔗 酒馆 JS 交互卡片（桥接未连接）</p>
                <pre className="text-xs text-gray-300/60 whitespace-pre-wrap max-h-32 overflow-auto">{htmlContent}</pre>
            </div>
        );
    }

    return null;
};
