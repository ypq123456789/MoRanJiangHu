import type { 功法结构, 功法品质, 功法类型 } from '../models/kungfu';
import type { 角色数据结构 } from '../models/character';
import type { 游戏物品 } from '../models/item';

export interface 功法装配槽位结构 {
    主修心法: string | null;
    辅修心法: string[];
    外功招式: string[];
    身法遁法: string | null;
}

export type 功法槽位键 = keyof 功法装配槽位结构;

export const 功法槽位上限: Record<功法槽位键, number> = {
    主修心法: 1,
    辅修心法: 2,
    外功招式: 3,
    身法遁法: 1
};

export const 功法槽位名称: Record<功法槽位键, string> = {
    主修心法: '主修心法',
    辅修心法: '辅修心法',
    外功招式: '外功招式',
    身法遁法: '身法遁法'
};

const 品质倍率表: Record<功法品质, number> = {
    凡品: 1.0,
    良品: 1.35,
    上品: 1.75,
    极品: 2.25,
    绝世: 2.9,
    传说: 3.7
};

export interface 功法数值加成明细 {
    攻击力: number;
    防御力: number;
    身法: number;
    气血上限: number;
    灵力上限: number;
    调息回复: number;
    暴击率: number;
    闪避率: number;
    六维百分比: Record<string, number>;
    六维固定: Record<string, number>;
    大成加成描述: string;
    圆满特效描述: string;
    已大成: boolean;
    已圆满: boolean;
}

export interface 角色战斗面板结果 {
    攻击力: number;
    防御力: number;
    身法: number;
    气血加成: number;
    灵力加成: number;
    暴击率: number;
    闪避率: number;
    有效六维: {
        力量: number;
        敏捷: number;
        体质: number;
        根骨: number;
        悟性: number;
        福源: number;
    };
    拆解: {
        基础攻击: number;
        境界攻击: number;
        功法攻击: number;
        装备攻击: number;
        基础防御: number;
        境界防御: number;
        功法防御: number;
        装备防御: number;
    };
}

const trim = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const toNum = (v: unknown, fallback = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
};

export const 取功法唯一键 = (art: Partial<功法结构>): string => trim(art.ID) || trim(art.名称);

export const 判定功法适用槽位 = (art: Partial<功法结构>): 功法槽位键[] => {
    const t = trim(art.类型) as 功法类型 | string;
    if (t === '轻功' || t === '遁法' || t === '身法') return ['身法遁法'];
    if (t === '内功' || t === '法诀' || t === '心法') return ['主修心法', '辅修心法'];
    if (t === '被动' || t === '阵诀') return ['辅修心法', '主修心法'];
    return ['外功招式'];
};

export const 创建空功法装配 = (): 功法装配槽位结构 => ({
    主修心法: null,
    辅修心法: [],
    外功招式: [],
    身法遁法: null
});

export const 查找功法条目 = (arts: 功法结构[], key?: string | null): 功法结构 | undefined => {
    const target = trim(key);
    if (!target) return undefined;
    return arts.find((art) => trim(art.ID) === target || trim(art.名称) === target);
};

export const 查询功法已装配槽位 = (slots: 功法装配槽位结构 | undefined, art: Partial<功法结构>): 功法槽位键 | null => {
    if (!slots) return null;
    const id = trim(art.ID);
    const name = trim(art.名称);
    const matches = (val?: string | null) => {
        const k = trim(val);
        return Boolean(k && (k === id || k === name));
    };
    if (matches(slots.主修心法)) return '主修心法';
    if (slots.辅修心法.some(matches)) return '辅修心法';
    if (slots.外功招式.some(matches)) return '外功招式';
    if (matches(slots.身法遁法)) return '身法遁法';
    return null;
};

export const 规范化功法装配 = (arts: 功法结构[], raw?: Partial<功法装配槽位结构> | null): 功法装配槽位结构 => {
    const list = Array.isArray(arts) ? arts : [];
    const seen = new Set<string>();
    const pickValid = (ref?: string | null): string | null => {
        const found = 查找功法条目(list, ref);
        if (!found) return null;
        const key = 取功法唯一键(found);
        if (!key || seen.has(key)) return null;
        seen.add(key);
        return key;
    };

    const next: 功法装配槽位结构 = {
        主修心法: pickValid(raw?.主修心法),
        辅修心法: (Array.isArray(raw?.辅修心法) ? raw.辅修心法 : [])
            .map(pickValid)
            .filter((v): v is string => Boolean(v))
            .slice(0, 功法槽位上限.辅修心法),
        外功招式: (Array.isArray(raw?.外功招式) ? raw.外功招式 : [])
            .map(pickValid)
            .filter((v): v is string => Boolean(v))
            .slice(0, 功法槽位上限.外功招式),
        身法遁法: pickValid(raw?.身法遁法)
    };

    // 仅对缺少槽位配置的旧存档/新开局执行首次自动装配；玩家显式卸空时保留全空状态
    const hasExplicitSlotObject = Boolean(
        raw && typeof raw === 'object'
        && ('主修心法' in raw || '辅修心法' in raw || '外功招式' in raw || '身法遁法' in raw)
    );
    const hasAnyEquipped = Boolean(next.主修心法 || next.身法遁法 || next.辅修心法.length || next.外功招式.length);
    if (!hasExplicitSlotObject && !hasAnyEquipped && list.length > 0) {
        for (const art of list) {
            const key = 取功法唯一键(art);
            if (!key || seen.has(key)) continue;
            const candidates = 判定功法适用槽位(art);
            for (const slot of candidates) {
                if (slot === '主修心法' && !next.主修心法) {
                    next.主修心法 = key;
                    seen.add(key);
                    break;
                }
                if (slot === '身法遁法' && !next.身法遁法) {
                    next.身法遁法 = key;
                    seen.add(key);
                    break;
                }
                if (slot === '辅修心法' && next.辅修心法.length < 功法槽位上限.辅修心法) {
                    next.辅修心法.push(key);
                    seen.add(key);
                    break;
                }
                if (slot === '外功招式' && next.外功招式.length < 功法槽位上限.外功招式) {
                    next.外功招式.push(key);
                    seen.add(key);
                    break;
                }
            }
        }
    }

    return next;
};

export const 卸下功法槽位 = (slots: 功法装配槽位结构, art: Partial<功法结构>): 功法装配槽位结构 => {
    const id = trim(art.ID);
    const name = trim(art.名称);
    const keep = (val?: string | null) => {
        const k = trim(val);
        return Boolean(k && k !== id && k !== name);
    };
    return {
        主修心法: keep(slots.主修心法) ? slots.主修心法 : null,
        辅修心法: slots.辅修心法.filter(keep),
        外功招式: slots.外功招式.filter(keep),
        身法遁法: keep(slots.身法遁法) ? slots.身法遁法 : null
    };
};

export const 装配功法到槽位 = (
    arts: 功法结构[],
    rawSlots: 功法装配槽位结构 | undefined,
    art: 功法结构,
    preferredSlot?: 功法槽位键
): { ok: boolean; slots: 功法装配槽位结构; message: string } => {
    const key = 取功法唯一键(art);
    const normalized = 规范化功法装配(arts, rawSlots);
    const allowed = 判定功法适用槽位(art);
    const targetSlot = preferredSlot && allowed.includes(preferredSlot) ? preferredSlot : allowed[0];
    const cleared = 卸下功法槽位(normalized, art);

    if (targetSlot === '主修心法') {
        return {
            ok: true,
            slots: { ...cleared, 主修心法: key },
            message: `已将「${art.名称}」运转为主修心法。`
        };
    }
    if (targetSlot === '身法遁法') {
        return {
            ok: true,
            slots: { ...cleared, 身法遁法: key },
            message: `已将「${art.名称}」装配至身法遁法槽位。`
        };
    }
    if (targetSlot === '辅修心法') {
        if (cleared.辅修心法.length >= 功法槽位上限.辅修心法) {
            // 替换最旧一个或提示
            const nextList = [...cleared.辅修心法.slice(1), key];
            return {
                ok: true,
                slots: { ...cleared, 辅修心法: nextList },
                message: `辅修心法槽位已满，已将「${art.名称}」替换装配至辅修槽位。`
            };
        }
        return {
            ok: true,
            slots: { ...cleared, 辅修心法: [...cleared.辅修心法, key] },
            message: `已将「${art.名称}」装配至辅修心法槽位。`
        };
    }
    if (cleared.外功招式.length >= 功法槽位上限.外功招式) {
        const nextList = [...cleared.外功招式.slice(1), key];
        return {
            ok: true,
            slots: { ...cleared, 外功招式: nextList },
            message: `外功招式槽位已满，已将「${art.名称}」替换装配至外功槽位。`
        };
    }
    return {
        ok: true,
        slots: { ...cleared, 外功招式: [...cleared.外功招式, key] },
        message: `已将「${art.名称}」装配至外功招式槽位。`
    };
};

export const 获取已装配功法列表 = (arts: 功法结构[], slots?: 功法装配槽位结构): 功法结构[] => {
    const normalized = 规范化功法装配(arts, slots);
    const refs = [
        normalized.主修心法,
        ...normalized.辅修心法,
        ...normalized.外功招式,
        normalized.身法遁法
    ].filter((v): v is string => Boolean(v));
    const result: 功法结构[] = [];
    const added = new Set<string>();
    for (const ref of refs) {
        const found = 查找功法条目(arts, ref);
        if (found) {
            const k = 取功法唯一键(found);
            if (!added.has(k)) {
                added.add(k);
                result.push(found);
            }
        }
    }
    return result;
};

export const 计算功法数值明细 = (art: Partial<功法结构>, slot?: 功法槽位键 | null): 功法数值加成明细 => {
    const quality = (trim(art.品质) as 功法品质) || '凡品';
    const qMult = 品质倍率表[quality] || 1.0;
    const maxLevel = Math.max(1, Math.round(toNum(art.最高重数, 10)));
    const curLevel = Math.max(1, Math.min(maxLevel, Math.round(toNum(art.当前重数, 1))));
    const masteryHalf = Math.max(2, Math.ceil(maxLevel / 2));
    const 已大成 = curLevel >= masteryHalf;
    const 已圆满 = curLevel >= maxLevel;
    const levelScale = 1 + (curLevel - 1) * 0.32;
    const slotMult = slot === '主修心法' ? 1.25 : slot === '辅修心法' ? 0.75 : 1.0;

    const type = trim(art.类型);
    const isInner = type === '内功' || type === '法诀' || type === '被动' || type === '阵诀';
    const isMove = type === '轻功' || type === '遁法' || type === '身法';

    let 攻击力 = 0;
    let 防御力 = 0;
    let 身法 = 0;
    let 气血上限 = 0;
    let 灵力上限 = 0;
    let 调息回复 = 0;
    let 暴击率 = 0;
    let 闪避率 = 0;

    if (isInner) {
        防御力 = Math.max(1, Math.round(2 * qMult * levelScale * slotMult));
        气血上限 = Math.max(5, Math.round(8 * qMult * levelScale * slotMult));
        灵力上限 = Math.max(6, Math.round(10 * qMult * levelScale * slotMult));
        调息回复 = Math.max(1, Math.round((1 + (curLevel >= masteryHalf ? 1 : 0)) * qMult * slotMult));
        攻击力 = Math.round(1 * qMult * (curLevel - 1) * 0.4 * slotMult);
    } else if (isMove) {
        身法 = Math.max(2, Math.round(3 * qMult * levelScale));
        防御力 = Math.max(1, Math.round(1.5 * qMult * levelScale));
        闪避率 = Number((1.5 * qMult + (curLevel - 1) * 0.5).toFixed(1));
    } else {
        攻击力 = Math.max(2, Math.round((3 + toNum(art.基础伤害, 3) * 0.25) * qMult * levelScale));
        暴击率 = Number((1.5 * qMult + (curLevel - 1) * 0.6).toFixed(1));
    }

    if (已大成) {
        if (isInner) {
            防御力 += Math.round(2 * qMult);
            灵力上限 += Math.round(12 * qMult);
        } else if (isMove) {
            身法 += Math.round(3 * qMult);
            闪避率 = Number((闪避率 + 2 * qMult).toFixed(1));
        } else {
            攻击力 += Math.round(3 * qMult);
            暴击率 = Number((暴击率 + 2.5 * qMult).toFixed(1));
        }
    }

    if (已圆满) {
        if (isInner) {
            灵力上限 += Math.round(20 * qMult);
            防御力 += Math.round(3 * qMult);
            调息回复 += Math.max(1, Math.round(1.5 * qMult));
        } else if (isMove) {
            身法 += Math.round(5 * qMult);
            闪避率 = Number((闪避率 + 3 * qMult).toFixed(1));
        } else {
            攻击力 += Math.round(5 * qMult);
            暴击率 = Number((暴击率 + 3.5 * qMult).toFixed(1));
        }
    }

    const 六维百分比: Record<string, number> = {};
    const 六维固定: Record<string, number> = {};
    for (const mod of Array.isArray(art.被动修正) ? art.被动修正 : []) {
        const attr = trim(mod?.属性名);
        const val = toNum(mod?.数值, 0);
        if (!attr || !val) continue;
        if (mod.类型 === '百分比') {
            六维百分比[attr] = (六维百分比[attr] || 0) + val;
        } else {
            六维固定[attr] = (六维固定[attr] || 0) + val;
        }
    }

    const 大成加成描述 = isInner
        ? `第 ${masteryHalf} 层大成：防御 +${Math.round(2 * qMult)}、灵力上限 +${Math.round(12 * qMult)}`
        : isMove
            ? `第 ${masteryHalf} 层大成：身法 +${Math.round(3 * qMult)}、闪避率 +${(2 * qMult).toFixed(1)}%`
            : `第 ${masteryHalf} 层大成：攻击 +${Math.round(3 * qMult)}、暴击率 +${(2.5 * qMult).toFixed(1)}%`;

    const 圆满特效描述 = isInner
        ? `气海归元（${quality}·${maxLevel}层圆满）：灵力上限 +${Math.round(20 * qMult)}、防御 +${Math.round(3 * qMult)}、调息回复 +${Math.max(1, Math.round(1.5 * qMult))}/息`
        : isMove
            ? `踏云无痕（${quality}·${maxLevel}层圆满）：身法 +${Math.round(5 * qMult)}、闪避率 +${(3 * qMult).toFixed(1)}%`
            : `招意圆融（${quality}·${maxLevel}层圆满）：攻击 +${Math.round(5 * qMult)}、暴击率 +${(3.5 * qMult).toFixed(1)}%`;

    return {
        攻击力,
        防御力,
        身法,
        气血上限,
        灵力上限,
        调息回复,
        暴击率,
        闪避率,
        六维百分比,
        六维固定,
        大成加成描述,
        圆满特效描述,
        已大成,
        已圆满
    };
};

export const 获取功法数值悬浮说明 = (
    field: '基础伤害' | '属性加成' | '灵力系数' | '施展耗时' | '冷却时间' | '消耗数值' | '被动修正',
    art: Partial<功法结构>,
    character?: Partial<角色数据结构> | null,
    extraMod?: { 属性名: string; 数值: number; 类型: '固定值' | '百分比' }
): string => {
    const consumeType = trim(art.消耗类型) || '内力';
    const scaleAttr = trim(art.加成属性) || '力量';
    const rawAttrVal = character ? toNum((character as any)[scaleAttr], 5) : 5;
    const baseDmg = toNum(art.基础伤害, 0);
    const attrCoef = toNum(art.加成系数, 0);
    const energyCoef = toNum(art.内力系数, 0);
    const consumeVal = toNum(art.消耗数值, 0);

    switch (field) {
        case '基础伤害':
            return `招式自带的固定威力基数（${baseDmg} 点 ${trim(art.伤害类型) || '物理'}伤害），不随属性浮动。最终技能伤害 ≈ 基础伤害 + 对应属性 × 属性加成 + 消耗${consumeType} × 灵力系数。`;
        case '属性加成':
            return `将「${scaleAttr}」（当前 ${rawAttrVal}）按 ×${attrCoef} 转化为额外伤害，当前可提供约 +${Math.round(rawAttrVal * attrCoef)} 点伤害加成。`;
        case '灵力系数':
            return `每次催动消耗 1 点${consumeType}，可额外附加 ×${energyCoef} 倍伤害；当前满额消耗 ${consumeVal} 点时约附加 +${Math.round(consumeVal * energyCoef)} 点伤害。`;
        case '施展耗时':
            return `催动此法门需耗费的时间（${trim(art.施展耗时) || '1息'}）。施展耗时越短，交锋时越容易抢占先手。`;
        case '冷却时间':
            return `施展完毕后的调息间隔（${trim(art.冷却时间) || '0息'}）。0 息表示可连续施展，无需等待回气。`;
        case '消耗数值':
            return `每次施展需消耗 ${consumeVal} 点${consumeType}。当${consumeType}不足时，法门无法发挥全效或无法催动。`;
        case '被动修正': {
            const attrName = extraMod?.属性名 || '根骨';
            const val = extraMod?.数值 ?? 0;
            const unitSuffix = extraMod?.类型 === '百分比' ? '%' : '点';
            const impactMap: Record<string, string> = {
                根骨: '提升防御力、气血上限及闭关打坐时的灵力恢复效率',
                力量: '提升物理攻击力与近战招式破防威力',
                敏捷: '提升身法先手、闪避率与外功命中表现',
                体质: '提升基础防御力、各部位气血上限与抗打击能力',
                悟性: '提升研习功法时的熟练度获取与突破成功率',
                福源: '影响奇遇触发、秘宝品质与暴击幸运判定'
            };
            const baseStat = character ? toNum((character as any)[attrName], 5) : 5;
            const deltaText = extraMod?.类型 === '百分比'
                ? `（按当前 ${attrName} ${baseStat} 折算约 +${(baseStat * val / 100).toFixed(2)}）`
                : '';
            return `装配该功法即常驻生效：${attrName} +${val}${unitSuffix}${deltaText}。${impactMap[attrName] || '直接强化对应基础属性与实战表现'}。`;
        }
    }
};

export const 计算装备攻防贡献 = (unit: any): { 攻击: number; 防御: number; 身法: number } => {
    const items: 游戏物品[] = Array.isArray(unit?.物品列表) ? unit.物品列表 : [];
    if (items.length === 0) return { 攻击: 0, 防御: 0, 身法: 0 };
    const equip = unit?.装备;
    const equippedIds = new Set<string>(
        equip && typeof equip === 'object'
            ? Object.values(equip).map((v) => trim(v)).filter((v) => v && v !== '无')
            : []
    );
    let 攻击 = 0;
    let 防御 = 0;
    let 身法 = 0;
    for (const item of items as any[]) {
        if (!item) continue;
        const isEquipped = Boolean(item?.当前装备部位)
            || equippedIds.has(trim(item.ID))
            || equippedIds.has(trim(item.名称));
        if (!isEquipped) continue;

        const durabilityMax = Math.max(1, toNum(item?.最大耐久, 100));
        const durabilityRatio = item?.最大耐久 === 0
            ? 1
            : Math.max(0.15, Math.min(1, toNum(item?.当前耐久, durabilityMax) / durabilityMax));
        const type = trim(item?.类型);
        if (type === '武器') {
            const avg = (toNum(item?.最小攻击, 0) + toNum(item?.最大攻击, 0)) / 2;
            const rawAtk = avg > 0 ? avg : toNum(item?.攻击力, 0);
            攻击 += rawAtk * durabilityRatio;
            身法 += Math.max(0, (toNum(item?.攻速修正, 1) - 1) * 20) + toNum(item?.身法加成, 0);
        } else if (type === '防具') {
            const rawDef = toNum(item?.物理防御, 0) + toNum(item?.内功防御, 0) * 0.8;
            防御 += (rawDef > 0 ? rawDef : toNum(item?.防御力, 0)) * durabilityRatio;
            身法 += toNum(item?.身法加成, 0);
        } else {
            攻击 += toNum(item?.攻击力, 0) * durabilityRatio;
            防御 += toNum(item?.防御力, 0) * durabilityRatio;
            身法 += toNum(item?.身法加成, 0);
        }

        if (Array.isArray(item?.词条列表)) {
            for (const entry of item.词条列表) {
                const attr = trim(entry?.属性);
                const value = toNum(entry?.数值, 0);
                if (/攻击|伤害|力道|破甲/.test(attr)) 攻击 += value;
                if (/防御|护体|减伤|格挡/.test(attr)) 防御 += value;
                if (/速度|身法|闪避|敏捷/.test(attr)) 身法 += value;
            }
        }
    }
    return { 攻击: Math.round(攻击), 防御: Math.round(防御), 身法: Math.round(身法) };
};

const 提取装备攻防 = (unit: any): { 攻击: number; 防御: number; 身法: number } => 计算装备攻防贡献(unit);

export const 计算角色战斗面板属性 = (unit: any): 角色战斗面板结果 => {
    const baseStr = Math.max(1, toNum(unit?.力量, 5));
    const baseAgi = Math.max(1, toNum(unit?.敏捷, 5));
    const baseCon = Math.max(1, toNum(unit?.体质, 5));
    const baseBone = Math.max(1, toNum(unit?.根骨, 5));
    const baseInt = Math.max(1, toNum(unit?.悟性, 5));
    const baseLuck = Math.max(1, toNum(unit?.福源, 5));
    const realmLevel = Math.max(1, toNum(unit?.境界层级, 1));

    const arts: 功法结构[] = Array.isArray(unit?.功法列表) ? unit.功法列表 : [];
    const slots = 规范化功法装配(arts, unit?.功法装配);
    const activeArts = 获取已装配功法列表(arts, slots);

    let 功法攻击 = 0;
    let 功法防御 = 0;
    let 功法身法 = 0;
    let 气血加成 = 0;
    let 灵力加成 = 0;
    let 暴击率 = 0;
    let 闪避率 = 0;
    const pctMap: Record<string, number> = {};
    const flatMap: Record<string, number> = {};

    for (const art of activeArts) {
        const slot = 查询功法已装配槽位(slots, art);
        const detail = 计算功法数值明细(art, slot);
        功法攻击 += detail.攻击力;
        功法防御 += detail.防御力;
        功法身法 += detail.身法;
        气血加成 += detail.气血上限;
        灵力加成 += detail.灵力上限;
        暴击率 += detail.暴击率;
        闪避率 += detail.闪避率;
        for (const [k, v] of Object.entries(detail.六维百分比)) pctMap[k] = (pctMap[k] || 0) + v;
        for (const [k, v] of Object.entries(detail.六维固定)) flatMap[k] = (flatMap[k] || 0) + v;
    }

    const applyStat = (name: string, base: number) =>
        Number((base * (1 + (pctMap[name] || 0) / 100) + (flatMap[name] || 0)).toFixed(2));

    const 有效六维 = {
        力量: applyStat('力量', baseStr),
        敏捷: applyStat('敏捷', baseAgi),
        体质: applyStat('体质', baseCon),
        根骨: applyStat('根骨', baseBone),
        悟性: applyStat('悟性', baseInt),
        福源: applyStat('福源', baseLuck)
    };

    const eq = 提取装备攻防(unit);
    const 基础攻击 = Math.round(有效六维.力量 * 2 + 有效六维.敏捷 * 0.8);
    const 境界攻击 = realmLevel * 6;
    const 基础防御 = Math.round(有效六维.体质 * 1.4 + 有效六维.根骨 * 1.2);
    const 境界防御 = realmLevel * 4;

    return {
        攻击力: Math.max(1, 基础攻击 + 境界攻击 + 功法攻击 + eq.攻击),
        防御力: Math.max(1, 基础防御 + 境界防御 + 功法防御 + eq.防御),
        身法: Math.max(1, Math.round(有效六维.敏捷 * 1.5 + realmLevel * 3 + 功法身法 + eq.身法)),
        气血加成,
        灵力加成,
        暴击率: Number(暴击率.toFixed(1)),
        闪避率: Number(闪避率.toFixed(1)),
        有效六维,
        拆解: {
            基础攻击,
            境界攻击,
            功法攻击,
            装备攻击: eq.攻击,
            基础防御,
            境界防御,
            功法防御,
            装备防御: eq.防御
        }
    };
};

export const 研习功法一步 = (
    character: 角色数据结构,
    artKey: string
): { ok: boolean; nextCharacter?: 角色数据结构; message: string } => {
    const arts = Array.isArray(character.功法列表) ? [...character.功法列表] : [];
    const idx = arts.findIndex((a) => trim(a.ID) === artKey || trim(a.名称) === artKey);
    if (idx < 0) return { ok: false, message: '未找到对应功法。' };
    const art = arts[idx];
    const maxLevel = Math.max(1, toNum(art.最高重数, 10));
    const curLevel = Math.max(1, toNum(art.当前重数, 1));
    const upgradeExp = Math.max(50, toNum(art.升级经验, 100));
    const curExp = Math.max(0, toNum(art.当前熟练度, 0));

    if (curLevel >= maxLevel && curExp >= upgradeExp) {
        return { ok: false, message: `「${art.名称}」已修至第 ${maxLevel} 层圆满，无需继续研习。` };
    }
    const costEnergy = 10;
    const curEnergy = toNum(character.当前精力, 0);
    if (curEnergy < costEnergy) {
        return { ok: false, message: `当前精力不足（需 ${costEnergy} 点精力方可专心研习）。` };
    }
    const gain = Math.max(18, 22 + Math.round(toNum(character.悟性, 5) * 2));
    const nextExp = Math.min(upgradeExp, curExp + gain);
    arts[idx] = { ...art, 当前熟练度: nextExp };
    const readyToBreak = nextExp >= upgradeExp && curLevel < maxLevel;
    return {
        ok: true,
        nextCharacter: {
            ...character,
            当前精力: Math.max(0, curEnergy - costEnergy),
            功法列表: arts
        },
        message: readyToBreak
            ? `研习「${art.名称}」大有进境（熟练度 ${nextExp}/${upgradeExp}），已可突破至第 ${curLevel + 1} 层！`
            : `消耗 ${costEnergy} 点精力研习「${art.名称}」，熟练度 +${gain}（${nextExp}/${upgradeExp}）。`
    };
};

export const 突破功法重数 = (
    character: 角色数据结构,
    artKey: string
): { ok: boolean; nextCharacter?: 角色数据结构; message: string } => {
    const arts = Array.isArray(character.功法列表) ? [...character.功法列表] : [];
    const idx = arts.findIndex((a) => trim(a.ID) === artKey || trim(a.名称) === artKey);
    if (idx < 0) return { ok: false, message: '未找到对应功法。' };
    const art = arts[idx];
    const maxLevel = Math.max(1, toNum(art.最高重数, 10));
    const curLevel = Math.max(1, toNum(art.当前重数, 1));
    const upgradeExp = Math.max(50, toNum(art.升级经验, 100));
    const curExp = Math.max(0, toNum(art.当前熟练度, 0));

    if (curLevel >= maxLevel) {
        return { ok: false, message: `「${art.名称}」已达第 ${maxLevel} 层圆满境。` };
    }
    if (curExp < upgradeExp) {
        return { ok: false, message: `熟练度尚未圆融（${curExp}/${upgradeExp}），请先研习积累火候。` };
    }
    const nextLevel = curLevel + 1;
    const nextUpgradeExp = Math.round(upgradeExp * 1.25);
    const nextPassive = (Array.isArray(art.被动修正) ? art.被动修正 : []).map((mod) => ({
        ...mod,
        数值: Number((toNum(mod.数值, 0) + (mod.类型 === '百分比' ? 0.5 : 1)).toFixed(1))
    }));
    arts[idx] = {
        ...art,
        当前重数: nextLevel,
        当前熟练度: 0,
        升级经验: nextUpgradeExp,
        基础伤害: Math.round(toNum(art.基础伤害, 0) * 1.18 + 2),
        被动修正: nextPassive
    };
    const nextDetail = 计算功法数值明细(arts[idx], 查询功法已装配槽位(character.功法装配, arts[idx]));
    return {
        ok: true,
        nextCharacter: {
            ...character,
            功法列表: arts
        },
        message: `突破成功！「${art.名称}」晋入第 ${nextLevel} 层（当前提供：攻击 +${nextDetail.攻击力}、防御 +${nextDetail.防御力}、灵力上限 +${nextDetail.灵力上限}）。`
    };
};
