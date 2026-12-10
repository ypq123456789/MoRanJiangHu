import type { 世界数据结构 } from '../../types';
import { normalizeCanonicalGameTime, 标准时间串转结构化, 结构化时间转标准串 } from '../../hooks/useGame/timeUtils';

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
 *   3) 活跃 NPC `行动结束时间` 已到（含旧存档里卡死的「待结算」）-> 确定性续段：
 *      上一段行动记入 `上一段行动`，按行动类型生成下一段 `当前行动` 并给出新的
 *      开始/结束时间，状态回到「行动中」。只续行动本身，不伪造境界/装备结算结果；
 *      世界演变模型仍可在此基础上改写出更具体的下一段。无结束时间的 NPC 补一个
 *      结束时间，避免永远判定不了到期、长期不动。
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

const 推进标准时间分钟 = (canonical: string, addMinutes: number): string => {
    const t = 标准时间串转结构化(canonical);
    if (!t || !Number.isFinite(addMinutes) || addMinutes <= 0) return canonical;
    let totalMin = t.分 + Math.round(addMinutes);
    let totalHour = t.时 + Math.floor(totalMin / 60);
    totalMin = ((totalMin % 60) + 60) % 60;
    let day = t.日 + Math.floor(totalHour / 24);
    totalHour = ((totalHour % 24) + 24) % 24;
    let month = t.月;
    let year = t.年;
    while (day > 30) { day -= 30; month += 1; }
    while (month > 12) { month -= 12; year += 1; }
    return 结构化时间转标准串({ 年: year, 月: month, 日: day, 时: totalHour, 分: totalMin }) || canonical;
};

/**
 * 按上一段行动的类型生成下一段行动（确定性模板，不依赖模型）。
 * 只承接已有目标/地点/势力，不引入新人物、新势力或重大结果；
 * 世界演变模型可以在同一回合把这段改写得更具体。
 */
const 生成下一段行动 = (npc: any): string => {
    const 上一段 = 取文本(npc?.当前行动);
    const 地点 = 取文本(npc?.当前位置);
    const 势力 = 取文本(npc?.所属势力);
    const 在地点 = 地点 ? `在${地点}` : '';
    if (/(赶路|赴|前往|启程|赶往|奔赴|回程|返回)/.test(上一段)) {
        return `${在地点 || '抵达后'}落脚，打探近来江湖风声并整理行装`.replace(/^抵达后/, '抵达目的地后');
    }
    if (/(修炼|闭关|参悟|打坐|练功|突破)/.test(上一段)) {
        return `${在地点}巩固修为，试演新近所得并调息恢复`;
    }
    if (/(催债|清点|盘点|查账|征收|收账)/.test(上一段)) {
        return `带着清点结果${势力 ? `回${势力}` : '回去'}复命，顺路留意沿途动静`;
    }
    if (/(打探|探查|调查|盯梢|跟踪|潜伏|探听)/.test(上一段)) {
        return `整理打探所得，${势力 ? `向${势力}递送消息` : '择机递送消息'}并继续留意后续变化`;
    }
    if (/(疗伤|养伤|休养|调养)/.test(上一段)) {
        return `${在地点}继续调养，伤势稍稳后活动筋骨、打听外界消息`;
    }
    if (/(拜访|赴约|会面|谈判|商议)/.test(上一段)) {
        return `会面之后${在地点}暂留，消化所得消息并安排下一步行程`;
    }
    if (上一段) {
        return `围绕「${上一段}」的后续继续推进，${在地点 ? `${在地点}留意` : '留意'}局势变化并择机行动`;
    }
    return `${在地点 || '在江湖中'}留意风声，寻找下一步行动的时机`;
};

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

    // 3) 活跃 NPC 行动到期 -> 确定性续段（不伪造境界/装备结算结果）。
    // 旧逻辑只标「待结算」等模型结算，模型不写就永久卡死、群英看起来不动；
    // 现在到期即生成下一段行动并刷新时间窗，模型可在同回合改写得更具体。
    // [打断]当前在场 / 已故等状态不自动续段；无结束时间的补一个结束时间。
    const nowCanon = 结算时间;
    const 维护后活跃NPC = 活跃NPC.map((npc: any) => {
        const 当前状态 = 取文本(npc?.当前状态);
        if (/(打断|当前在场|已故|身亡|死亡|退场)/.test(当前状态)) return npc;
        const 姓名 = 取文本(npc?.姓名) || '后台人物';
        const endSort = 取时间排序值(npc?.行动结束时间);
        if (endSort === null) {
            if (!取文本(npc?.当前行动) || !nowCanon) return npc;
            迁移摘要.push(`${姓名}后台行动补齐结束时间`);
            return {
                ...npc,
                行动开始时间: 取文本(npc?.行动开始时间) || nowCanon,
                行动结束时间: 推进标准时间分钟(nowCanon, 720)
            };
        }
        if (endSort > nowSort) return npc;
        const startSort = 取时间排序值(npc?.行动开始时间);
        const 上一段时长 = startSort !== null && endSort > startSort ? endSort - startSort : 720;
        const 下一段时长 = Math.min(4320, Math.max(120, 上一段时长));
        const 下一段行动 = 生成下一段行动(npc);
        迁移摘要.push(`${姓名}后台行动到期，已自动续段：${下一段行动}`);
        const { settlement: _旧结算, ...其余 } = npc || {};
        return {
            ...其余,
            上一段行动: 取文本(npc?.当前行动),
            当前行动: 下一段行动,
            当前状态: '行动中',
            行动开始时间: nowCanon,
            行动结束时间: 推进标准时间分钟(nowCanon, 下一段时长),
            行动段数: (Number.isFinite(Number(npc?.行动段数)) ? Number(npc.行动段数) : 1) + 1
        };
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
