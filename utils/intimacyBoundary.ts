import type { 环境信息结构 } from '../models/environment';
import type { 地图层级结构 } from '../models/world';

export interface 部位ASD阶梯项 {
    部位: string;
    阈值: number;
    通过: boolean;
    数值够但前置卡住: boolean;
    差值: number;
}

export type 亲密判定状态 =
    | 'non_consensual'
    | 'low_favor'
    | 'low_privacy'
    | 'low_desire'
    | 'asd_locked'
    | 'ready';

export interface 亲密边界评估结果 {
    是否自愿: boolean;
    好感度: number;
    好感阈值: number;
    好感达标: boolean;
    场所私密度: number;
    私密度阈值: number;
    私密达标: boolean;
    当前欲望值: number;
    欲望阈值: number;
    欲望达标: boolean;
    前置全部通过: boolean;
    ASD当前值: number | null;
    部位阶梯: 部位ASD阶梯项[];
    已解锁部位: 部位ASD阶梯项[];
    下一部位?: 部位ASD阶梯项;
    状态: 亲密判定状态;
    标题: string;
    描述: string;
}

const 默认部位阈值表: Record<string, number> = {
    亲吻: 30,
    抚摸: 40,
    手交: 55,
    口交: 65,
    阴道交: 80,
    肛交: 85
};

export const 夹紧百分比数值 = (value: unknown, fallback?: number): number | undefined => {
    if (value === null || value === undefined || value === '') return fallback;
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
};

/**
 * 依据当前环境与地图房间节点推断场所私密度（0-100）：
 * 1. 若 env.场所私密度 已有显式数值，优先返回；
 * 2. 否则尝试匹配地图子地点/区地点节点中的 `私密度`；
 * 3. 再根据房间/具体地点名称关键词做稳定兜底；
 * 4. 若在场还有多余无关人员（presentOtherCount > 1），适当下调实时私密度。
 */
export const 推断场所私密度 = (
    env?: Partial<环境信息结构> | null,
    worldMapNodes?: Array<Partial<地图层级结构>> | null,
    presentOtherCount?: number
): number => {
    const 显式 = 夹紧百分比数值(env?.场所私密度);
    if (显式 !== undefined) return 显式;

    const 具体地点 = typeof env?.具体地点 === 'string' ? env.具体地点.trim() : '';
    const 小地点 = typeof env?.小地点 === 'string' ? env.小地点.trim() : '';

    let 基础私密度: number | undefined;
    if (Array.isArray(worldMapNodes) && worldMapNodes.length > 0) {
        const 匹配节点 = worldMapNodes.find((node) => {
            const name = typeof node?.名称 === 'string' ? node.名称.trim() : '';
            if (!name) return false;
            return (具体地点 && name === 具体地点) || (小地点 && name === 小地点);
        });
        const 节点私密度 = 夹紧百分比数值(匹配节点?.私密度);
        if (节点私密度 !== undefined) {
            基础私密度 = 节点私密度;
        }
    }

    if (基础私密度 === undefined) {
        const text = `${小地点} ${具体地点}`;
        if (/闺房|卧房|卧室|内室|密室|洞府|厢房|寝殿|浴池|汤泉|帐内|帐篷|静室|私宅/u.test(text)) {
            基础私密度 = 90;
        } else if (/偏殿|偏院|雅间|包厢|书房|竹林|树林|后山|山洞|庭院|客栈客房|客房/u.test(text)) {
            基础私密度 = 70;
        } else if (/走廊|亭|桥|码头|营地|营帐外|大厅|前堂|药堂|议事/u.test(text)) {
            基础私密度 = 40;
        } else if (/广场|大街|集市|闹市|校场|演武|官道|大堂|酒楼一楼|城门|战场/u.test(text)) {
            基础私密度 = 20;
        } else {
            基础私密度 = 55;
        }
    }

    // 除主角与当前对象外若还有其他在场角色（>1 名 NPC 在场），每多 1 人扣减 15 点实时私密度
    const extraOthers = Number.isFinite(Number(presentOtherCount))
        ? Math.max(0, Math.trunc(Number(presentOtherCount)) - 1)
        : 0;
    return Math.max(0, Math.min(100, 基础私密度 - extraOthers * 15));
};

/**
 * 计算 ASD（反荡妇机制）当前值（0-100）。
 * 非自愿（迷晕、下药、胁迫等）不触发 ASD 机制，返回 null。
 */
export const 计算ASD当前值 = (params: {
    好感度: number;
    场所私密度: number;
    当前欲望值: number;
    是否自愿?: boolean;
}): number | null => {
    if (params.是否自愿 === false) return null;
    const favor = 夹紧百分比数值(params.好感度, 0) ?? 0;
    const privacy = 夹紧百分比数值(params.场所私密度, 50) ?? 50;
    const desire = 夹紧百分比数值(params.当前欲望值, 0) ?? 0;
    return Math.max(0, Math.min(100, Math.round(favor * 0.4 + privacy * 0.25 + desire * 0.35)));
};

export const 评估亲密边界判定 = (params: {
    archive?: Record<string, any> | null;
    好感度?: number;
    场所私密度?: number;
    是否自愿?: boolean;
}): 亲密边界评估结果 => {
    const archive = params.archive && typeof params.archive === 'object' ? params.archive : {};
    const 是否自愿 = params.是否自愿 !== false;
    const 好感度 = 夹紧百分比数值(params.好感度, 0) ?? 0;
    const 场所私密度 = 夹紧百分比数值(params.场所私密度, 55) ?? 55;

    const 基准矜持度 = 夹紧百分比数值(archive.基准矜持度);

    // 兼容旧版 关系门槛 最小值或 基准矜持度 兜底推导 好感阈值
    const 旧门槛列表 = archive.关系门槛 && typeof archive.关系门槛 === 'object'
        ? Object.values(archive.关系门槛).map((v) => Number(v)).filter((n) => Number.isFinite(n))
        : [];
    const 推导旧好感阈值 = 旧门槛列表.length > 0
        ? Math.min(...旧门槛列表)
        : (基准矜持度 !== undefined ? Math.max(20, Math.min(90, Math.round(基准矜持度 * 0.8))) : undefined);
    const 好感阈值 = 夹紧百分比数值(archive.好感阈值, 推导旧好感阈值 ?? 50) ?? 50;

    // 兼容旧版 场合敏感度 或 基准矜持度 兜底推导 私密度阈值
    const 推导私密度阈值 = 夹紧百分比数值(archive.场合敏感度) ?? (基准矜持度 !== undefined ? Math.max(40, Math.min(95, Math.round(基准矜持度 * 0.95))) : undefined);
    const 私密度阈值 = 夹紧百分比数值(
        archive.私密度阈值,
        推导私密度阈值 !== undefined ? Math.max(40, Math.min(95, 推导私密度阈值)) : 80
    ) ?? 80;

    // 兼容旧版 欲望基准 与 基准矜持度 兜底当前欲望与欲望阈值
    const 推导欲望阈值 = 基准矜持度 !== undefined ? Math.max(25, Math.min(80, Math.round(基准矜持度 * 0.75))) : 50;
    const 欲望阈值 = 夹紧百分比数值(archive.欲望阈值, 推导欲望阈值) ?? 50;
    const 当前欲望值 = 夹紧百分比数值(archive.当前欲望值 ?? archive.欲望基准, 40) ?? 40;

    const 好感达标 = 好感度 >= 好感阈值;
    const 私密达标 = 场所私密度 >= 私密度阈值;
    const 欲望达标 = 当前欲望值 >= 欲望阈值;
    const 前置全部通过 = 是否自愿 && 好感达标 && 私密达标 && 欲望达标;

    const ASD当前值 = 计算ASD当前值({ 好感度, 场所私密度, 当前欲望值, 是否自愿 });

    const 原始阈值表 = archive.ASD部位阈值 && typeof archive.ASD部位阈值 === 'object' && !Array.isArray(archive.ASD部位阈值)
        ? archive.ASD部位阈值 as Record<string, unknown>
        : null;
    const 部位条目 = 原始阈值表 && Object.keys(原始阈值表).length > 0
        ? Object.entries(原始阈值表)
            .map(([部位, 值]) => ({ 部位: 部位.trim(), 阈值: 夹紧百分比数值(值) }))
            .filter((item): item is { 部位: string; 阈值: number } => Boolean(item.部位) && item.阈值 !== undefined)
        : Object.entries(默认部位阈值表).map(([部位, 阈值]) => ({ 部位, 阈值 }));

    部位条目.sort((a, b) => a.阈值 - b.阈值);

    const 部位阶梯: 部位ASD阶梯项[] = 部位条目.map(({ 部位, 阈值 }) => {
        const score = ASD当前值 ?? 0;
        const 数值足够 = 是否自愿 && score >= 阈值;
        return {
            部位,
            阈值,
            通过: 是否自愿 ? (前置全部通过 && 数值足够) : true,
            数值够但前置卡住: 是否自愿 ? (!前置全部通过 && 数值足够) : false,
            差值: 是否自愿 ? Math.max(0, 阈值 - score) : 0
        };
    });

    const 已解锁部位 = 部位阶梯.filter((item) => item.通过);
    const 下一部位 = 部位阶梯.find((item) => !item.通过 && (ASD当前值 === null || ASD当前值 < item.阈值));

    let 状态: 亲密判定状态;
    let 标题: string;
    let 描述: string;

    if (!是否自愿) {
        状态 = 'non_consensual';
        标题 = '非自愿状态（迷晕 / 下药 / 胁迫得逞）：不触发 ASD 机制，可直接发生任意关系';
        描述 = '已绕过好感、私密度、欲望与 ASD 全部门槛；不计入恋爱推进，事后必须按伤害 / 敌对 / 仇恨 / 追责后果结算。';
    } else if (!好感达标) {
        状态 = 'low_favor';
        标题 = `最大前提未通过：好感度不足（当前 ${好感度} < 阈值 ${好感阈值}）`;
        描述 = '任何亲密行为都无法发生；此时强求会被视为轻浮冒犯，并直接降低好感度。';
    } else if (!私密达标) {
        状态 = 'low_privacy';
        标题 = `场所私密度不足（当前 ${场所私密度} < 阈值 ${私密度阈值}）`;
        描述 = '角色会因担心旁人或名声而克制推拒，提示先转移到更私密安全的房间或场所。';
    } else if (!欲望达标) {
        状态 = 'low_desire';
        标题 = `好感已达标，但当前欲望未满（当前 ${当前欲望值} < 阈值 ${欲望阈值}）`;
        描述 = '角色不会反感或降好感，仅表现为「没到时候、欲拒还迎」，可继续调情互动提升欲望值。';
    } else if (已解锁部位.length === 0) {
        状态 = 'asd_locked';
        标题 = `三大前提已过，但 ASD 当前值（${ASD当前值 ?? 0}）尚未越过最低部位阈值`;
        描述 = '可继续提升好感度、场所私密度或当前欲望值，推高 ASD 当前值后逐步解锁。';
    } else {
        状态 = 'ready';
        标题 = `当前已通过：最高可发生「${已解锁部位[已解锁部位.length - 1].部位}」`;
        描述 = 下一部位
            ? `ASD 当前值 ${ASD当前值}，距离下一阶段「${下一部位.部位}（阈值 ${下一部位.阈值}）」还差 ${下一部位.差值}。`
            : '已越过当前档案中全部部位的 ASD 阈值，可顺畅推进亲密互动。';
    }

    return {
        是否自愿,
        好感度,
        好感阈值,
        好感达标,
        场所私密度,
        私密度阈值,
        私密达标,
        当前欲望值,
        欲望阈值,
        欲望达标,
        前置全部通过,
        ASD当前值,
        部位阶梯,
        已解锁部位,
        下一部位,
        状态,
        标题,
        描述
    };
};
