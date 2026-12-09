import type { 环境信息结构 } from '../models/environment';
import type { 地图层级结构 } from '../models/world';

export interface 部位ASD阶梯项 {
    部位: string;
    阈值: number;
    通过: boolean;
    数值够但前置卡住: boolean;
    差值: number;
}

export interface ASD权重配置 {
    好感: number;
    私密度: number;
    欲望: number;
}

export interface 亲密边界原型定义 {
    名称: string;
    简介: string;
    默认权重: ASD权重配置;
    默认好感阈值: number;
    默认私密度阈值: number;
    默认欲望阈值: number;
    默认部位阈值: Record<string, number>;
}

export const 亲密边界原型预设表: Record<string, 亲密边界原型定义> = {
    标准渐进型: {
        名称: '标准渐进型',
        简介: '常规恋爱节奏：轻度亲密 → 边缘侍奉 → 实质插入，好感与氛围到位后循序渐进。',
        默认权重: { 好感: 40, 私密度: 25, 欲望: 35 },
        默认好感阈值: 50,
        默认私密度阈值: 80,
        默认欲望阈值: 50,
        默认部位阈值: { 拥抱: 18, 亲吻: 28, 抚摸: 38, 手交: 50, 足交: 54, 乳交: 58, 股交: 62, 口交: 68, 阴道交: 80, 肛交: 88 }
    },
    唯情纯爱型: {
        名称: '唯情纯爱型',
        简介: '最看重感情与承诺（好感权重最高），不太受一时情欲左右。',
        默认权重: { 好感: 55, 私密度: 25, 欲望: 20 },
        默认好感阈值: 65,
        默认私密度阈值: 85,
        默认欲望阈值: 45,
        默认部位阈值: { 拥抱: 22, 亲吻: 32, 抚摸: 45, 手交: 58, 足交: 62, 乳交: 66, 股交: 70, 口交: 74, 阴道交: 82, 肛交: 90 }
    },
    传统保守型: {
        名称: '传统保守型',
        简介: '未突破前视口/手/乳/足/股等边缘侍奉比正常房事更羞耻，突破后门槛会逐步回落。',
        默认权重: { 好感: 50, 私密度: 30, 欲望: 20 },
        默认好感阈值: 70,
        默认私密度阈值: 90,
        默认欲望阈值: 55,
        默认部位阈值: { 拥抱: 28, 亲吻: 40, 抚摸: 55, 阴道交: 75, 足交: 80, 手交: 82, 乳交: 84, 股交: 85, 口交: 88, 肛交: 92 }
    },
    名声礼法型: {
        名称: '名声礼法型',
        简介: '极度忌惮旁人与名声风险（私密度权重最高），私密绝对安全时才肯松动。',
        默认权重: { 好感: 35, 私密度: 45, 欲望: 20 },
        默认好感阈值: 60,
        默认私密度阈值: 92,
        默认欲望阈值: 50,
        默认部位阈值: { 拥抱: 22, 亲吻: 34, 抚摸: 44, 手交: 56, 足交: 60, 乳交: 64, 股交: 68, 口交: 72, 阴道交: 80, 肛交: 88 }
    },
    欲望驱动型: {
        名称: '欲望驱动型',
        简介: '体质敏感或容易被氛围点燃（欲望权重最高），情欲上来后防线迅速松动。',
        默认权重: { 好感: 25, 私密度: 20, 欲望: 55 },
        默认好感阈值: 40,
        默认私密度阈值: 70,
        默认欲望阈值: 40,
        默认部位阈值: { 拥抱: 12, 亲吻: 18, 抚摸: 28, 手交: 40, 足交: 44, 乳交: 48, 股交: 52, 口交: 56, 阴道交: 70, 肛交: 80 }
    },
    身心分离型: {
        名称: '身心分离型',
        简介: '风尘/放浪型：肉体接触与房事阈值很低，唯独把「亲吻」留给真心人（最高门槛）。',
        默认权重: { 好感: 15, 私密度: 15, 欲望: 70 },
        默认好感阈值: 20,
        默认私密度阈值: 50,
        默认欲望阈值: 30,
        默认部位阈值: { 拥抱: 15, 抚摸: 20, 手交: 25, 足交: 28, 乳交: 30, 股交: 32, 阴道交: 35, 口交: 45, 肛交: 65, 亲吻: 85 }
    },
    擦边守贞型: {
        名称: '擦边守贞型',
        简介: '极力守住初夜与后庭底线，愿意用边缘方式缓解，但实质插入门槛极高。',
        默认权重: { 好感: 40, 私密度: 25, 欲望: 35 },
        默认好感阈值: 45,
        默认私密度阈值: 80,
        默认欲望阈值: 45,
        默认部位阈值: { 拥抱: 18, 亲吻: 25, 抚摸: 32, 手交: 40, 足交: 46, 乳交: 50, 股交: 55, 口交: 62, 肛交: 88, 阴道交: 92 }
    }
};

export type 亲密判定状态 =
    | 'non_consensual'
    | 'low_favor'
    | 'low_privacy'
    | 'low_desire'
    | 'asd_locked'
    | 'ready';

export interface 亲密边界评估结果 {
    边界原型: string;
    原型简介: string;
    权重: ASD权重配置;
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

export const 默认亲密行为显示顺序 = ['拥抱', '亲吻', '抚摸', '手交', '足交', '乳交', '股交', '口交', '阴道交', '肛交'] as const;

/**
 * 返回与下方「ASD部位阶梯」完全一致的经历档案展示顺序：
 * 有亲密边界档案时严格跟随其阈值升序；缺失的默认项按标准循序渐进顺序补齐。
 */
export const 获取经历档案对齐顺序 = (params?: {
    archive?: Record<string, any> | null;
    是否已失贞?: boolean;
    已发生行为?: string[];
}): string[] => {
    const 默认集合 = new Set<string>(默认亲密行为显示顺序);
    if (!params?.archive || typeof params.archive !== 'object') {
        return [...默认亲密行为显示顺序];
    }
    const { 部位阶梯 } = 评估亲密边界判定({
        archive: params.archive,
        是否已失贞: params.是否已失贞,
        已发生行为: params.已发生行为
    });
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const item of 部位阶梯) {
        if (默认集合.has(item.部位) && !seen.has(item.部位)) {
            seen.add(item.部位);
            ordered.push(item.部位);
        }
    }
    for (const fallback of 默认亲密行为显示顺序) {
        if (!seen.has(fallback)) ordered.push(fallback);
    }
    return ordered;
};

export const 夹紧百分比数值 = (value: unknown, fallback?: number): number | undefined => {
    if (value === null || value === undefined || value === '') return fallback;
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
};

export const 归一化ASD权重 = (
    rawWeight?: { 好感?: unknown; 私密度?: unknown; 欲望?: unknown } | null,
    fallbackWeight: ASD权重配置 = { 好感: 40, 私密度: 25, 欲望: 35 }
): ASD权重配置 => {
    if (!rawWeight || typeof rawWeight !== 'object') return fallbackWeight;
    const f = Number(rawWeight.好感);
    const p = Number(rawWeight.私密度);
    const d = Number(rawWeight.欲望);
    const validF = Number.isFinite(f) && f >= 0 ? f : 0;
    const validP = Number.isFinite(p) && p >= 0 ? p : 0;
    const validD = Number.isFinite(d) && d >= 0 ? d : 0;
    const sum = validF + validP + validD;
    if (sum <= 0) return fallbackWeight;
    const 好感 = Math.round((validF / sum) * 100);
    const 私密度 = Math.round((validP / sum) * 100);
    const 欲望 = Math.max(0, 100 - 好感 - 私密度);
    return { 好感, 私密度, 欲望 };
};

export const 推断亲密边界原型 = (params?: {
    边界原型?: string;
    性格?: string;
    身份?: string;
    简介?: string;
    关系状态?: string;
}): 亲密边界原型定义 => {
    const explicit = typeof params?.边界原型 === 'string' ? params.边界原型.trim() : '';
    if (explicit && 亲密边界原型预设表[explicit]) {
        return 亲密边界原型预设表[explicit];
    }
    const text = [params?.性格, params?.身份, params?.简介, params?.关系状态]
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean)
        .join(' ');
    if (/(?:青楼|风尘|放浪|合欢|妖女|魅魔|浪荡|风流|勾栏)/u.test(text)) {
        return 亲密边界原型预设表.身心分离型;
    }
    if (/(?:保守|传统|端庄|矜持|贞洁|贞烈|闺秀|洁身|守礼)/u.test(text)) {
        return 亲密边界原型预设表.传统保守型;
    }
    if (/(?:礼法|名声|清誉|门风|宗规|执法|长老|世家)/u.test(text)) {
        return 亲密边界原型预设表.名声礼法型;
    }
    if (/(?:纯爱|痴情|专一|青梅|竹马|挚爱|倾心)/u.test(text)) {
        return 亲密边界原型预设表.唯情纯爱型;
    }
    if (/(?:欲望|敏感|春情|媚骨|易动情|情欲)/u.test(text)) {
        return 亲密边界原型预设表.欲望驱动型;
    }
    if (/(?:守贞|擦边|底线|最后防线)/u.test(text)) {
        return 亲密边界原型预设表.擦边守贞型;
    }
    return 亲密边界原型预设表.标准渐进型;
};

export const 构建默认亲密边界档案 = (params?: {
    边界原型?: string;
    性格?: string;
    身份?: string;
    简介?: string;
    关系状态?: string;
    是否已失贞?: boolean;
    已发生行为?: Set<string> | string[];
}): Record<string, any> => {
    const preset = 推断亲密边界原型(params);
    const occurred = params?.已发生行为 instanceof Set
        ? params.已发生行为
        : new Set(Array.isArray(params?.已发生行为) ? params.已发生行为 : []);
    return 按原型校准亲密边界档案(
        {
            边界原型: preset.名称,
            ASD权重: { ...preset.默认权重 },
            好感阈值: preset.默认好感阈值,
            私密度阈值: preset.默认私密度阈值,
            欲望阈值: preset.默认欲望阈值,
            当前欲望值: Math.max(20, Math.min(45, preset.默认欲望阈值 - 10)),
            ASD部位阈值: { ...preset.默认部位阈值 }
        },
        {
            是否已失贞: params?.是否已失贞,
            已发生行为: occurred
        }
    );
};

export const 按原型校准亲密边界档案 = (
    档案: any,
    context?: { 是否已失贞?: boolean; 已发生行为?: Set<string> }
): any => {
    if (!档案 || typeof 档案 !== 'object') return 档案;
    const rawProto = typeof 档案.边界原型 === 'string' ? 档案.边界原型.trim() : '';
    const preset = 亲密边界原型预设表[rawProto];
    if (!preset) return 档案;

    const next = { ...档案 };
    const 通用权重 = { 好感: 40, 私密度: 25, 欲望: 35 };
    const curW = next.ASD权重 && typeof next.ASD权重 === 'object'
        ? 归一化ASD权重(next.ASD权重, preset.默认权重)
        : null;
    // 若角色是特定非默认原型，但未写权重或沿用了 40/25/35 通用模板，则校准为该原型的专属权重
    if (
        !curW
        || (rawProto !== '标准渐进型'
            && rawProto !== '擦边守贞型'
            && curW.好感 === 通用权重.好感
            && curW.私密度 === 通用权重.私密度
            && curW.欲望 === 通用权重.欲望)
    ) {
        next.ASD权重 = { ...preset.默认权重 };
    }

    const 阈值表 = next.ASD部位阈值 && typeof next.ASD部位阈值 === 'object' && !Array.isArray(next.ASD部位阈值)
        ? { ...(next.ASD部位阈值 as Record<string, number>) }
        : null;
    if (!阈值表 || Object.keys(阈值表).length === 0) {
        next.ASD部位阈值 = { ...preset.默认部位阈值 };
        return next;
    }

    for (const part of ['拥抱', '亲吻', '抚摸', '足交', '乳交', '股交'] as const) {
        if (!Number.isFinite(Number(阈值表[part])) && preset.默认部位阈值[part] !== undefined) {
            阈值表[part] = preset.默认部位阈值[part];
        }
    }
    next.ASD部位阈值 = 阈值表;

    const 已发生 = context?.已发生行为 || new Set<string>();
    const 尚未突破 = !context?.是否已失贞 && !已发生.has('阴道交') && !已发生.has('口交') && !已发生.has('手交') && !已发生.has('乳交') && !已发生.has('足交') && !已发生.has('股交');

    if (rawProto === '传统保守型' && 尚未突破) {
        const 阴道 = Number(阈值表.阴道交);
        const 手 = Number(阈值表.手交);
        const 口 = Number(阈值表.口交);
        // 如果旧档/AI 仍写成 手交 < 口交 < 阴道交，校准为 阴道交 < 足交 < 手交 < 乳交 < 股交 < 口交 < 肛交
        if (!Number.isFinite(阴道) || (Number.isFinite(手) && 手 <= 阴道) || (Number.isFinite(口) && 口 <= 阴道)) {
            const baseVaginal = Number.isFinite(阴道) ? Math.min(78, Math.max(68, 阴道)) : preset.默认部位阈值.阴道交;
            阈值表.阴道交 = baseVaginal;
            阈值表.足交 = Math.max(baseVaginal + 4, 80);
            阈值表.手交 = Math.max(baseVaginal + 6, 82);
            阈值表.乳交 = Math.max(baseVaginal + 8, 84);
            阈值表.股交 = Math.max(baseVaginal + 9, 85);
            阈值表.口交 = Math.max(baseVaginal + 11, 88);
            if (!Number.isFinite(Number(阈值表.肛交)) || Number(阈值表.肛交) <= 阈值表.口交) {
                阈值表.肛交 = Math.max(阈值表.口交 + 4, 92);
            }
            next.ASD部位阈值 = 阈值表;
        }
    } else if (rawProto === '身心分离型' && !已发生.has('亲吻')) {
        const 吻 = Number(阈值表.亲吻);
        const 阴道 = Number(阈值表.阴道交);
        if (Number.isFinite(吻) && Number.isFinite(阴道) && 吻 <= 阴道) {
            阈值表.亲吻 = Math.max(85, 阴道 + 25);
            next.ASD部位阈值 = 阈值表;
        }
    } else {
        next.ASD部位阈值 = 阈值表;
    }

    return next;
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
    权重?: ASD权重配置;
}): number | null => {
    if (params.是否自愿 === false) return null;
    const favor = 夹紧百分比数值(params.好感度, 0) ?? 0;
    const privacy = 夹紧百分比数值(params.场所私密度, 50) ?? 50;
    const desire = 夹紧百分比数值(params.当前欲望值, 0) ?? 0;
    const w = params.权重 || { 好感: 40, 私密度: 25, 欲望: 35 };
    const total = w.好感 + w.私密度 + w.欲望 || 100;
    return Math.max(
        0,
        Math.min(100, Math.round((favor * w.好感 + privacy * w.私密度 + desire * w.欲望) / total))
    );
};

export const 评估亲密边界判定 = (params: {
    archive?: Record<string, any> | null;
    好感度?: number;
    场所私密度?: number;
    是否自愿?: boolean;
    是否已失贞?: boolean;
    已发生行为?: string[];
}): 亲密边界评估结果 => {
    const rawArchive = params.archive && typeof params.archive === 'object' ? params.archive : {};
    const archive = 按原型校准亲密边界档案(rawArchive, {
        是否已失贞: params.是否已失贞,
        已发生行为: Array.isArray(params.已发生行为) ? new Set(params.已发生行为) : undefined
    });
    const 是否自愿 = params.是否自愿 !== false;
    const 好感度 = 夹紧百分比数值(params.好感度, 0) ?? 0;
    const 场所私密度 = 夹紧百分比数值(params.场所私密度, 55) ?? 55;

    const rawProto = typeof archive.边界原型 === 'string' ? archive.边界原型.trim() : '';
    const 匹配预设 = 亲密边界原型预设表[rawProto] || 亲密边界原型预设表.标准渐进型;
    const 边界原型 = rawProto || 匹配预设.名称;
    const 原型简介 = 亲密边界原型预设表[rawProto]?.简介
        || (rawProto === '自定义' ? '根据角色专属经历与癖好定制的特殊边界顺序与权重。' : 匹配预设.简介);
    const rawW = archive.ASD权重 && typeof archive.ASD权重 === 'object'
        ? 归一化ASD权重(archive.ASD权重, 匹配预设.默认权重)
        : null;
    const 权重 = (!rawW || (rawProto && rawProto !== '标准渐进型' && rawProto !== '擦边守贞型' && rawProto !== '自定义' && rawW.好感 === 40 && rawW.私密度 === 25 && rawW.欲望 === 35))
        ? 匹配预设.默认权重
        : rawW;

    const 基准矜持度 = 夹紧百分比数值(archive.基准矜持度);

    // 兼容旧版 关系门槛 最小值或 基准矜持度 兜底推导 好感阈值
    const 旧门槛列表 = archive.关系门槛 && typeof archive.关系门槛 === 'object'
        ? Object.values(archive.关系门槛).map((v) => Number(v)).filter((n) => Number.isFinite(n))
        : [];
    const 推导旧好感阈值 = 旧门槛列表.length > 0
        ? Math.min(...旧门槛列表)
        : (基准矜持度 !== undefined ? Math.max(20, Math.min(90, Math.round(基准矜持度 * 0.8))) : undefined);
    const 好感阈值 = 夹紧百分比数值(archive.好感阈值, 推导旧好感阈值 ?? 匹配预设.默认好感阈值) ?? 匹配预设.默认好感阈值;

    // 兼容旧版 场合敏感度 或 基准矜持度 兜底推导 私密度阈值
    const 推导私密度阈值 = 夹紧百分比数值(archive.场合敏感度) ?? (基准矜持度 !== undefined ? Math.max(40, Math.min(95, Math.round(基准矜持度 * 0.95))) : undefined);
    const 私密度阈值 = 夹紧百分比数值(
        archive.私密度阈值,
        推导私密度阈值 !== undefined ? Math.max(40, Math.min(95, 推导私密度阈值)) : 匹配预设.默认私密度阈值
    ) ?? 匹配预设.默认私密度阈值;

    // 兼容旧版 欲望基准 与 基准矜持度 兜底当前欲望与欲望阈值
    const 推导欲望阈值 = 基准矜持度 !== undefined ? Math.max(25, Math.min(80, Math.round(基准矜持度 * 0.75))) : 匹配预设.默认欲望阈值;
    const 欲望阈值 = 夹紧百分比数值(archive.欲望阈值, 推导欲望阈值) ?? 匹配预设.默认欲望阈值;
    const 当前欲望值 = 夹紧百分比数值(archive.当前欲望值 ?? archive.欲望基准, 40) ?? 40;

    const 好感达标 = 好感度 >= 好感阈值;
    const 私密达标 = 场所私密度 >= 私密度阈值;
    const 欲望达标 = 当前欲望值 >= 欲望阈值;
    const 前置全部通过 = 是否自愿 && 好感达标 && 私密达标 && 欲望达标;

    const ASD当前值 = 计算ASD当前值({ 好感度, 场所私密度, 当前欲望值, 是否自愿, 权重 });

    const 原始阈值表 = archive.ASD部位阈值 && typeof archive.ASD部位阈值 === 'object' && !Array.isArray(archive.ASD部位阈值)
        ? archive.ASD部位阈值 as Record<string, unknown>
        : null;
    const 部位条目 = 原始阈值表 && Object.keys(原始阈值表).length > 0
        ? Object.entries(原始阈值表)
            .map(([部位, 值]) => ({ 部位: 部位.trim(), 阈值: 夹紧百分比数值(值) }))
            .filter((item): item is { 部位: string; 阈值: number } => Boolean(item.部位) && item.阈值 !== undefined)
        : Object.entries(匹配预设.默认部位阈值).map(([部位, 阈值]) => ({ 部位, 阈值 }));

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
        边界原型,
        原型简介,
        权重,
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
