import type { 世界数据结构 } from '../../types';
import { normalizeCanonicalGameTime, 结构化时间转标准串 } from '../../hooks/useGame/timeUtils';

/**
 * 世界池的确定性兜底维护（不依赖模型自觉写命令）。
 *
 * 玩家反馈：世界面板里只有「风云」（待执行/进行中事件）每回合会动，
 * 「群英」（活跃 NPC）和「史册」（已结算/江湖史册）长期不变。
 * 原因是导演后处理只做了 待执行 -> 进行中 的到期迁移，后面两段全靠模型；
 * 模型在「证据不足保持原值」的提示下通常不写这些命令。
 *
 * 这里只做有明确时间/显式标记证据的确定性推进，不凭空生成事件或 NPC：
 *   1) 进行中事件 `预计结束时间` 已到 -> 已结算（结果吸收当前进展，长期影响来自已产生影响）；
 *   2) 已结算事件 `是否进入史册=true` 且长期影响成立 -> 江湖史册；
 *   3) 活跃 NPC `行动结束时间` 已到 -> 状态标为「待结算」，等模型在下一轮给出真实结果。
 */

const 取时间排序值 = (raw: unknown): number | null => {
    // 环境对象常用 { 时间: '年:月:日:时:分' } 包装，直接丢给结构化解析器会返回 null，
    // 所以先尝试读「时间」字段，再回退到结构化对象本身。
    const canonical = typeof raw === 'string'
        ? normalizeCanonicalGameTime(raw.trim())
        : (raw && typeof raw === 'object' && !Array.isArray(raw)
            ? (normalizeCanonicalGameTime(typeof (raw as any).时间 === 'string' ? (raw as any).时间.trim() : '')
                || 结构化时间转标准串(raw))
            : null);
    if (!canonical) return null;
    const match = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
    if (!match) return null;
    const values = match.slice(1).map(Number);
    if (!values.every(Number.isFinite)) return null;
    // 用数值逐字段折算，不做字符串比较：年份不补零时字符串比较会跨位误判。
    return ((((values[0] * 12) + values[1]) * 31 + values[2]) * 24 + values[3]) * 60 + values[4];
};

const 取文本 = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const 取文本数组 = (value: unknown): string[] => Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : [];

export type 世界维护结果 = {
    world: 世界数据结构;
    迁移摘要: string[];
    变更数量: number;
};

export const 维护到期世界池 = (world: 世界数据结构, 当前时间: unknown): 世界维护结果 => {
    const nowSort = 取时间排序值(当前时间);
    if (nowSort === null) return { world, 迁移摘要: [], 变更数量: 0 };

    const 进行中 = Array.isArray(world?.进行中事件) ? [...world.进行中事件] : [];
    const 已结算 = Array.isArray(world?.已结算事件) ? [...world.已结算事件] : [];
    const 史册 = Array.isArray(world?.江湖史册) ? [...world.江湖史册] : [];
    const 活跃NPC = Array.isArray(world?.活跃NPC列表) ? [...world.活跃NPC列表] : [];
    const 迁移摘要: string[] = [];
    const 结算时间 = typeof 当前时间 === 'string'
        ? (normalizeCanonicalGameTime(当前时间) || 当前时间)
        : (结构化时间转标准串(当前时间) || '');

    // 1) 进行中事件到期 -> 已结算事件
    const 保留进行中: typeof 进行中 = [];
    for (const evt of 进行中) {
        const endSort = 取时间排序值((evt as any)?.预计结束时间);
        const 名称 = 取文本((evt as any)?.事件名) || '未命名事件';
        if (endSort === null || endSort > nowSort) {
            保留进行中.push(evt);
            continue;
        }
        const 当前进展 = 取文本((evt as any)?.当前进展);
        const 已产生影响 = 取文本数组((evt as any)?.已产生影响);
        const 事件说明 = 取文本((evt as any)?.事件说明);
        const 结果 = [当前进展 || 事件说明 || '事件窗口结束'].filter(Boolean);
        已结算.push({
            事件名: 名称,
            类型: 取文本((evt as any)?.类型) || '势力博弈外溢',
            事件说明: 事件说明 || 当前进展,
            结算时间: 结算时间 as any,
            事件结果: 结果,
            长期影响: 已产生影响,
            是否进入史册: 已产生影响.length > 0,
            关联人物: 取文本数组((evt as any)?.关联人物),
            关联势力: 取文本数组((evt as any)?.关联势力),
            关联地点: 取文本数组((evt as any)?.关联地点),
            关联分解组: Array.isArray((evt as any)?.关联分解组) ? (evt as any).关联分解组 : [],
            关联分歧线: 取文本数组((evt as any)?.关联分歧线),
            主角参与度: Number.isFinite(Number((evt as any)?.主角参与度)) ? Number((evt as any).主角参与度) : 0.3
        } as any);
        迁移摘要.push(`事件「${名称}」到期结算`);
    }

    // 2) 已结算事件显式标记入史册 -> 江湖史册（按标题去重，不重复归档）
    const 保留已结算: typeof 已结算 = [];
    for (const evt of 已结算) {
        const 标记入史册 = (evt as any)?.是否进入史册 === true;
        const 长期影响 = 取文本数组((evt as any)?.长期影响);
        const 标题 = 取文本((evt as any)?.事件名);
        const 已归档 = 史册.some((item: any) => 取文本(item?.标题) === 标题);
        if (标记入史册 && 长期影响.length > 0 && 标题 && !已归档) {
            史册.push({
                标题,
                归档时间: (取文本((evt as any)?.结算时间) || 结算时间) as any,
                归档内容: [
                    ...取文本数组((evt as any)?.事件结果),
                    ...取文本数组((evt as any)?.事件说明)
                ].slice(0, 4),
                长期影响,
                关联人物: 取文本数组((evt as any)?.关联人物),
                关联势力: 取文本数组((evt as any)?.关联势力),
                关联地点: 取文本数组((evt as any)?.关联地点),
                关联分歧线: 取文本数组((evt as any)?.关联分歧线)
            } as any);
            迁移摘要.push(`事件「${标题}」归档入史册`);
            // 归档后仍保留在已结算缓冲层，由原有条数清理规则决定何时移出。
        }
        保留已结算.push(evt);
    }

    // 3) 活跃 NPC 行动到期 -> 状态标为待结算（不生成境界/装备结果，等模型给真实证据）
    let npc到期数 = 0;
    const 维护后活跃NPC = 活跃NPC.map((npc: any) => {
        const endSort = 取时间排序值(npc?.行动结束时间);
        const 当前状态 = 取文本(npc?.当前状态);
        if (endSort === null || endSort > nowSort || 当前状态.includes('待结算')) return npc;
        npc到期数 += 1;
        const 姓名 = 取文本(npc?.姓名) || '后台人物';
        迁移摘要.push(`${姓名}后台行动到期，等待结算`);
        return { ...npc, 当前状态: '待结算' };
    });

    const 变更数量 = 迁移摘要.length;
    if (变更数量 === 0) return { world, 迁移摘要: [], 变更数量: 0 };

    return {
        world: {
            ...world,
            进行中事件: 保留进行中,
            已结算事件: 保留已结算,
            江湖史册: 史册,
            活跃NPC列表: 维护后活跃NPC
        },
        迁移摘要,
        变更数量
    };
};
