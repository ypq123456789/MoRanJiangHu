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

export type 功法体系定位 = 'inner' | 'movement' | 'defense_art' | 'attack_art';

const 身法名称词根 = /(步法|身法|轻功|遁法|遁术|游身|踏云|御风|流云步|迷踪|幻影步|缩地|腾挪)/u;
const 外功名称词根 = /(腿法|拳法|掌法|剑法|刀法|枪法|棍法|指法|爪功|戟法|鞭法|锤法|斧法|暗器|剑诀|刀诀|拳谱|剑谱|雷法|火法|冰魄|铁布衫|金钟罩|横练|护体|罡气|斩|破风)/u;
const 护体外功词根 = /(铁布衫|金钟|横练|护体|玄甲|罡气|不动|铁壁|金身|铜皮)/u;
const 心法名称词根 = /(心法|心经|吐纳|引气|养气|归元|周天|内功|凝神|坐忘|紫霞|长生|培元|炼神)/u;

export const 纠正功法标准类型 = (nameRaw?: string, typeRaw?: string, preferXianxia?: boolean): 功法类型 => {
    const name = trim(nameRaw);
    const t = trim(typeRaw);
    const isXianxia = preferXianxia ?? /(引气|灵|诀|仙|神|遁|真宫|剑宗)/u.test(`${name} ${t}`);

    // 若已明确指定非「被动/招式/功法」的标准细分类型，则保留（同题材心法/身法可按需归一）
    if (t === '身法') return isXianxia ? '遁法' : '轻功';
    if (t === '心法') return isXianxia ? '法诀' : '内功';
    if (t === '内功' || t === '外功' || t === '轻功' || t === '绝技' || t === '法诀' || t === '术法' || t === '神通' || t === '遁法' || t === '阵诀') {
        return t;
    }

    // 对空值、「被动（道基被动）」、「招式」、「功法」或未知类型，统一归入提前规定好的核心法门类别，彻底消灭无意义的「道基被动」
    if (身法名称词根.test(name)) {
        return isXianxia || /(遁|御风|缩地)/u.test(name) ? '遁法' : '轻功';
    }
    if (外功名称词根.test(name) && !心法名称词根.test(name)) {
        return /(剑诀|雷法|火法|术|咒)/u.test(name) ? '术法' : '外功';
    }
    if (心法名称词根.test(name) || t === '被动') {
        return isXianxia ? '法诀' : '内功';
    }

    return '外功';
};

export const 推断功法体系定位 = (art: Partial<功法结构>): 功法体系定位 => {
    const name = trim(art.名称);
    const corrected = 纠正功法标准类型(name, art.类型);
    if (corrected === '轻功' || corrected === '遁法') return 'movement';
    if (corrected === '内功' || corrected === '法诀' || corrected === '阵诀' || corrected === '被动') return 'inner';
    // 护体只认稳定信号：功法名称里的护体词根，或明确的护体功法类别。描述里出现的「护体/罡气」往往说的是对手
    //（例如「可斩破敌方护体罡气」的刀法），拿它判断会让攻伐功法在改一句描述后丢掉攻击加成。
    if (护体外功词根.test(name)) return 'defense_art';
    if (/^(护体|护体外功|横练|防御)$/u.test(trim(art.类型))) return 'defense_art';
    return 'attack_art';
};

export const 规范化功法传承来源 = (rawSource?: string, fallbackSectName?: string): string => {
    const src = trim(rawSource);
    const sectFallback = trim(fallbackSectName);
    if (!src) return sectFallback ? `${sectFallback}传承` : '散修传承';
    if (src === '剧情获得' || src === '剧情获取') {
        return sectFallback ? `${sectFallback}传承` : '江湖机缘传承';
    }
    const sectMatch = src.match(/^(.+?(?:真宫|剑宗|仙宗|魔宗|神宗|宗|派|门|宫|阁|谷|盟|楼|殿|院|府|山|教|帮|会))(?:藏经阁|入门传承|外门传承|内门传承|真传|秘传|基础传承|传承)?$/u);
    if (sectMatch?.[1]) {
        return `${sectMatch[1]}传承`;
    }
    return src;
};

export const 规范化功法境界要求 = (
    rawLimit?: string,
    quality?: string,
    isXianxia = true
): string => {
    const raw = trim(rawLimit);
    const q = (trim(quality) as 功法品质) || '凡品';
    const xianxiaMap: Record<功法品质, string> = {
        凡品: '炼气期',
        良品: '炼气四层',
        上品: '筑基期',
        极品: '金丹期',
        绝世: '元婴期',
        传说: '化神期'
    };
    const wuxiaMap: Record<功法品质, string> = {
        凡品: '三流境界',
        良品: '二流境界',
        上品: '一流境界',
        极品: '先天宗师',
        绝世: '大宗师',
        传说: '天人合一'
    };
    const table = isXianxia ? xianxiaMap : wuxiaMap;

    if (!raw || /^(无|暂无|不限|无限制|无明确境界限制|新人可解锁)$/u.test(raw)) {
        return table[q] || table.凡品;
    }
    if (/(杂役|记名)/u.test(raw)) return isXianxia ? '炼气期' : '三流境界';
    if (/外门/u.test(raw)) return isXianxia ? '炼气四层' : '二流境界';
    if (/内门/u.test(raw)) return isXianxia ? '筑基期' : '一流境界';
    if (/(真传|亲传|核心)/u.test(raw)) return isXianxia ? '金丹期' : '先天宗师';
    if (/(执事|堂主|长老|掌门|弟子)/u.test(raw)) return table[q] || table.凡品;
    return raw;
};

export const 判定功法适用槽位 = (art: Partial<功法结构>): 功法槽位键[] => {
    const archetype = 推断功法体系定位(art);
    if (archetype === 'movement') return ['身法遁法'];
    if (archetype === 'inner') return ['主修心法', '辅修心法'];
    return ['外功招式'];
};

/** 自动装配排序：品质高者先占槽；同品质按重数/熟练度进展。 */
const 功法品质排序权重: Record<string, number> = {
    传说: 6,
    绝世: 5,
    极品: 4,
    上品: 3,
    良品: 2,
    凡品: 1
};
/**
 * 两段式比较：先比品质权重，同品质再比重数/熟练度进展。
 * 不再合成单一数值（quality*100+progress 会在 progress ≥1 时越过品质档）。
 */
export const 比较功法装配优先级 = (a: Partial<功法结构>, b: Partial<功法结构>): number => {
    const qa = 功法品质排序权重[trim(a.品质)] || 0;
    const qb = 功法品质排序权重[trim(b.品质)] || 0;
    if (qa !== qb) return qb - qa;
    const pa = (Number(a?.当前重数) || 0) * 0.1 + (Number(a?.当前熟练度) || 0) / 10000;
    const pb = (Number(b?.当前重数) || 0) * 0.1 + (Number(b?.当前熟练度) || 0) / 10000;
    return pb - pa;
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

export const 规范化功法装配 = (
    arts: 功法结构[],
    raw?: Partial<功法装配槽位结构> | null,
    options?: { 禁止自动补装?: boolean }
): 功法装配槽位结构 => {
    const list = Array.isArray(arts) ? arts : [];
    const seen = new Set<string>();
    const misplacedArts: 功法结构[] = [];
    const pickValid = (ref: string | null | undefined, slotKey: 功法槽位键): string | null => {
        const found = 查找功法条目(list, ref);
        if (!found) return null;
        const key = 取功法唯一键(found);
        if (!key || seen.has(key)) return null;
        if (!判定功法适用槽位(found).includes(slotKey)) {
            misplacedArts.push(found);
            return null;
        }
        seen.add(key);
        return key;
    };

    const next: 功法装配槽位结构 = {
        主修心法: pickValid(raw?.主修心法, '主修心法'),
        辅修心法: (Array.isArray(raw?.辅修心法) ? raw.辅修心法 : [])
            .map((r) => pickValid(r, '辅修心法'))
            .filter((v): v is string => Boolean(v))
            .slice(0, 功法槽位上限.辅修心法),
        外功招式: (Array.isArray(raw?.外功招式) ? raw.外功招式 : [])
            .map((r) => pickValid(r, '外功招式'))
            .filter((v): v is string => Boolean(v))
            .slice(0, 功法槽位上限.外功招式),
        身法遁法: pickValid(raw?.身法遁法, '身法遁法')
    };

    const autoPlaceArt = (art: 功法结构) => {
        const key = 取功法唯一键(art);
        if (!key || seen.has(key)) return;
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
    };

    // 旧存档中因类别误判装错槽位的功法（如腿法被装入辅修心法），自动迁移至正确槽位
    for (const art of misplacedArts) {
        autoPlaceArt(art);
    }

    // 自动补装（缺口填充）：槽位有空且角色未开启手动管理时，把未装配功法按
    // 品质优先填进空槽。覆盖三类开局：旧档无装配对象、AI 写入全空装配对象、
    // AI 只装配了部分槽位。玩家在功法界面手动装配/卸下后会设置 功法装配手动管理
    // 标志（随存档持久化），此后一切自动补装停止，全空意愿也被保留。
    const hasEmptySlot = !next.主修心法 || !next.身法遁法
        || next.辅修心法.length < 功法槽位上限.辅修心法
        || next.外功招式.length < 功法槽位上限.外功招式;
    if (options?.禁止自动补装 !== true && list.length > 0 && hasEmptySlot) {
        const pending = list
            .filter((art) => {
                const key = 取功法唯一键(art);
                return key && !seen.has(key);
            })
            .sort(比较功法装配优先级);
        for (const art of pending) {
            autoPlaceArt(art);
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
    preferredSlot?: 功法槽位键,
    options?: { 禁止自动补装?: boolean }
): { ok: boolean; slots: 功法装配槽位结构; message: string } => {
    const key = 取功法唯一键(art);
    // 玩家手动装配属于明确的手动管理动作：内部规范化必须继承禁止补装闸门，
    // 否则装一门会被顺带把其他空槽全填满（覆盖玩家的部分装配意愿）。
    const normalized = 规范化功法装配(arts, rawSlots, options);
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

export const 获取已装配功法列表 = (
    arts: 功法结构[],
    slots?: 功法装配槽位结构,
    options?: { 禁止自动补装?: boolean }
): 功法结构[] => {
    // 直接复用调用方已规范化的槽位（refs），不再二次规范化。
    // 之前这里重复跑一遍 规范化功法装配，与第一次规范化在「辅修超限截断」场景下结果不一致：
    // 被截断的功法第一次已登记 seen（跳过自动补装），第二次却能补进主修，
    // 导致 查询功法已装配槽位(slots, art) 查不到槽位、战斗面板按 1.0 倍率计入。
    // 槽位本来就是 规范化功法装配 的产物，直接使用即可保证两次结果一致。
    const normalized = slots ?? 规范化功法装配(arts, undefined, options);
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

/**
 * 一键最优装配：卸空全部槽位后按「品质 > 修习进展」从高到低装满。
 * 槽位约束：主修心法只收 inner 定位功法；身法遁法只收 movement；
 * 辅修心法 ≤2、外功招式 ≤3。返回装配后的槽位结构与提示文案。
 */
export const 一键最优装配功法 = (arts: 功法结构[], rawSlots?: 功法装配槽位结构 | null): { slots: 功法装配槽位结构; message: string } => {
    const list = Array.isArray(arts) ? arts : [];
    if (list.length === 0) {
        return { slots: 创建空功法装配(), message: '尚无可装配的功法。' };
    }
    // 主修心法优先给品质最高的 inner 功法；身法遁法优先 movement；其余按品质序填辅修/外功。
    const sorted = [...list].sort(比较功法装配优先级);
    const next = 创建空功法装配();
    const seen = new Set<string>();
    const place = (art: 功法结构): boolean => {
        const key = 取功法唯一键(art);
        if (!key || seen.has(key)) return false;
        const candidates = 判定功法适用槽位(art);
        for (const slot of candidates) {
            if (slot === '主修心法' && !next.主修心法) {
                next.主修心法 = key;
                seen.add(key);
                return true;
            }
            if (slot === '身法遁法' && !next.身法遁法) {
                next.身法遁法 = key;
                seen.add(key);
                return true;
            }
            if (slot === '辅修心法' && next.辅修心法.length < 功法槽位上限.辅修心法) {
                next.辅修心法.push(key);
                seen.add(key);
                return true;
            }
            if (slot === '外功招式' && next.外功招式.length < 功法槽位上限.外功招式) {
                next.外功招式.push(key);
                seen.add(key);
                return true;
            }
        }
        return false;
    };
    // 第一轮：主修/身法只收最优的 inner/movement，避免高品质外功抢占单槽。
    for (const art of sorted) {
        const archetype = 推断功法体系定位(art);
        if (archetype === 'inner' && !next.主修心法) place(art);
        else if (archetype === 'movement' && !next.身法遁法) place(art);
    }
    // 第二轮：其余功法按品质序填满辅修/外功（inner 仍可进辅修，movement 无辅修位则跳过）。
    for (const art of sorted) {
        if (next.辅修心法.length >= 功法槽位上限.辅修心法 && next.外功招式.length >= 功法槽位上限.外功招式) break;
        place(art);
    }
    const count = next.辅修心法.length + next.外功招式.length + (next.主修心法 ? 1 : 0) + (next.身法遁法 ? 1 : 0);
    return { slots: next, message: count > 0 ? `已按品质自动装配 ${count} 门功法。` : '没有适合装配的功法。' };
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

    const archetype = 推断功法体系定位(art);
    const isInner = archetype === 'inner';
    const isMove = archetype === 'movement';
    const isDefenseArt = archetype === 'defense_art';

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
    } else if (isDefenseArt) {
        防御力 = Math.max(3, Math.round((3.5 + toNum(art.基础伤害, 4) * 0.2) * qMult * levelScale));
        气血上限 = Math.max(8, Math.round(10 * qMult * levelScale));
        攻击力 = Math.max(1, Math.round(1.2 * qMult * levelScale));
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
        } else if (isDefenseArt) {
            防御力 += Math.round(3 * qMult);
            气血上限 += Math.round(14 * qMult);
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
        } else if (isDefenseArt) {
            防御力 += Math.round(5 * qMult);
            气血上限 += Math.round(24 * qMult);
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
            : isDefenseArt
                ? `第 ${masteryHalf} 层大成：防御 +${Math.round(3 * qMult)}、气血上限 +${Math.round(14 * qMult)}`
                : `第 ${masteryHalf} 层大成：攻击 +${Math.round(3 * qMult)}、暴击率 +${(2.5 * qMult).toFixed(1)}%`;

    const 圆满特效描述 = isInner
        ? `气海归元（${quality}·${maxLevel}层圆满）：灵力上限 +${Math.round(20 * qMult)}、防御 +${Math.round(3 * qMult)}、调息回复 +${Math.max(1, Math.round(1.5 * qMult))}/息`
        : isMove
            ? `踏云无痕（${quality}·${maxLevel}层圆满）：身法 +${Math.round(5 * qMult)}、闪避率 +${(3 * qMult).toFixed(1)}%`
            : isDefenseArt
                ? `金刚不坏（${quality}·${maxLevel}层圆满）：防御 +${Math.round(5 * qMult)}、气血上限 +${Math.round(24 * qMult)}`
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

const 推断角色主力能量口径 = (
    character?: Partial<角色数据结构> | null,
    preferredEnergyLabel?: string
): string | undefined => {
    const preferred = trim(preferredEnergyLabel);
    if (preferred) return preferred;
    if (!character) return undefined;
    const anyChar = character as any;
    if (anyChar.最大灵力 !== undefined || anyChar.当前灵力 !== undefined) {
        return '灵力';
    }
    const realmText = trim(character.境界);
    if (/引气|炼气|筑基|结丹|金丹|紫府|元婴|化神|炼虚|合体|大乘|渡劫/u.test(realmText)) {
        return '灵力';
    }
    return undefined;
};

export const 解析功法消耗口径 = (
    art: Partial<功法结构>,
    character?: Partial<角色数据结构> | null,
    archetype?: 功法体系定位,
    preferredEnergyLabel?: string
): string => {
    const rawConsume = trim(art.消耗类型);
    const resolvedTopicEnergy = 推断角色主力能量口径(character, preferredEnergyLabel);
    if (rawConsume && rawConsume !== '内力' && rawConsume !== '灵力') {
        return rawConsume;
    }
    if (resolvedTopicEnergy) {
        if (!rawConsume || rawConsume === '内力' || (resolvedTopicEnergy === '内力' && rawConsume === '灵力')) {
            return resolvedTopicEnergy;
        }
        return rawConsume;
    }
    return rawConsume || (archetype === 'inner' ? '灵力' : '内力');
};

export const 获取功法数值悬浮说明 = (
    field: '基础伤害' | '属性加成' | '灵力系数' | '施展耗时' | '冷却时间' | '消耗数值' | '被动修正',
    art: Partial<功法结构>,
    character?: Partial<角色数据结构> | null,
    extraMod?: { 属性名: string; 数值: number; 类型: '固定值' | '百分比' },
    preferredEnergyLabel?: string
): string => {
    const archetype = 推断功法体系定位(art);
    const consumeType = 解析功法消耗口径(art, character, archetype, preferredEnergyLabel);
    const topicEnergyLabel = 推断角色主力能量口径(character, preferredEnergyLabel) || consumeType;
    const scaleAttr = trim(art.加成属性) || '力量';
    const rawAttrVal = character ? toNum((character as any)[scaleAttr], 5) : 5;
    const baseDmg = toNum(art.基础伤害, 0);
    const attrCoef = toNum(art.加成系数, 0);
    const energyCoef = toNum(art.内力系数, 0);
    const consumeVal = toNum(art.消耗数值, 0);

    switch (field) {
        case '基础伤害':
            return `招式自带的固定威力基数（${baseDmg} 点 ${trim(art.伤害类型) || '物理'}伤害），不随属性浮动。最终技能伤害 ≈ 基础伤害 + 对应属性 × 属性加成 + 消耗${consumeType} × ${consumeType}系数。`;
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
                根骨: `提升防御力、气血上限及闭关打坐时的${topicEnergyLabel}恢复效率`,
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
    // 手动管理（玩家卸空槽位）时禁止自动补装，否则战斗面板会按自动补满口径重算。
    const 禁止自动补装 = (unit as any)?.功法装配手动管理 === true;
    const slots = 规范化功法装配(arts, unit?.功法装配, { 禁止自动补装 });
    const activeArts = 获取已装配功法列表(arts, slots, { 禁止自动补装 });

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
    let buff攻击 = 0;
    let buff防御 = 0;
    let buff身法 = 0;
    if (Array.isArray(unit?.玩家BUFF)) {
        for (const buff of unit.玩家BUFF) {
            const effectText = typeof buff?.效果 === 'string' ? buff.效果 : '';
            if (!effectText) continue;
            const matches = effectText.matchAll(/(攻击力?|防御力?|身法)\s*([+-]\s*\d+)/g);
            for (const m of matches) {
                const attr = m[1];
                const val = Number(m[2].replace(/\s+/g, ''));
                if (!Number.isFinite(val)) continue;
                if (attr.startsWith('攻击')) buff攻击 += val;
                else if (attr.startsWith('防御')) buff防御 += val;
                else if (attr === '身法') buff身法 += val;
            }
        }
    }

    const 基础攻击 = Math.round(有效六维.力量 * 2 + 有效六维.敏捷 * 0.8);
    const 境界攻击 = realmLevel * 6;
    const 基础防御 = Math.round(有效六维.体质 * 1.4 + 有效六维.根骨 * 1.2);
    const 境界防御 = realmLevel * 4;

    return {
        攻击力: Math.max(1, 基础攻击 + 境界攻击 + 功法攻击 + eq.攻击 + buff攻击),
        防御力: Math.max(1, 基础防御 + 境界防御 + 功法防御 + eq.防御 + buff防御),
        身法: Math.max(1, Math.round(有效六维.敏捷 * 1.5 + realmLevel * 3 + 功法身法 + eq.身法 + buff身法)),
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
    const energyLabel = 推断角色主力能量口径(character) || '灵力';
    return {
        ok: true,
        nextCharacter: {
            ...character,
            功法列表: arts
        },
        message: `突破成功！「${art.名称}」晋入第 ${nextLevel} 层（当前提供：攻击 +${nextDetail.攻击力}、防御 +${nextDetail.防御力}、${energyLabel}上限 +${nextDetail.灵力上限}）。`
    };
};

export interface 法门参数卡片项 {
    label: string;
    value: string;
    sub: string;
    tooltip: string;
}

export interface 法门节奏标签项 {
    label: string;
    value: string;
    tooltip: string;
    tone?: 'default' | 'cost' | 'emerald';
}

export interface 功法法门参数视图 {
    archetype: 功法体系定位;
    archetypeBadge: string;
    cards: [法门参数卡片项, 法门参数卡片项, 法门参数卡片项];
    cadenceItems: 法门节奏标签项[];
    finalResultLabel: string;
    finalResultBadges: string[];
    finalFormulaNote: string;
}

export const 构建功法法门参数视图 = (
    art: Partial<功法结构>,
    character?: Partial<角色数据结构> | null,
    equippedSlot?: 功法槽位键 | null,
    preferredEnergyLabel?: string
): 功法法门参数视图 => {
    const archetype = 推断功法体系定位(art);
    const previewSlot: 功法槽位键 = equippedSlot
        || (archetype === 'inner' ? '主修心法' : archetype === 'movement' ? '身法遁法' : '外功招式');
    const detail = 计算功法数值明细(art, previewSlot);
    const curLevel = Math.max(1, toNum(art.当前重数, 1));
    const consumeType = 解析功法消耗口径(art, character, archetype, preferredEnergyLabel);
    const energyLabel = consumeType === '神识' ? '灵力' : consumeType;

    if (archetype === 'inner') {
        const boneVal = Math.max(1, toNum(character?.根骨, 5));
        const conVal = Math.max(1, toNum(character?.体质, 5));
        const slotMultText = previewSlot === '主修心法'
            ? (equippedSlot ? '主修 125% 运转' : '未装配·按主修 125% 预览')
            : '辅修 75% 运转';
        const finalBadges = [
            `${energyLabel}上限 +${detail.灵力上限}`,
            `气血上限 +${detail.气血上限}`,
            `面板防御 +${detail.防御力}`,
            `调息回复 +${detail.调息回复}/息`,
            ...(detail.攻击力 > 0 ? [`内劲攻击 +${detail.攻击力}`] : [])
        ];
        return {
            archetype,
            archetypeBadge: energyLabel === '灵力' ? '吐纳心法 · 周天温养气海与经脉' : '内功心法 · 周天温养气海与经脉',
            cards: [
                {
                    label: '气海扩容',
                    value: `+${detail.灵力上限}`,
                    sub: `${energyLabel}上限`,
                    tooltip: `心法开辟气海丹田，第 ${curLevel} 层（${slotMultText}）直接提升 ${detail.灵力上限} 点${energyLabel}上限。`
                },
                {
                    label: '根骨养脉',
                    value: `+${detail.气血上限}`,
                    sub: `命元上限 (根骨${boneVal}/体质${conVal})`,
                    tooltip: `心法周天滋养肉身经脉，常驻提升 ${detail.气血上限} 点气血/命元上限与 +${detail.防御力} 点护体防御。`
                },
                {
                    label: '周天吐纳',
                    value: `+${detail.调息回复}/息`,
                    sub: `回${energyLabel === '灵力' ? '灵' : energyLabel}与打坐效率`,
                    tooltip: `提升日常吐纳与战后调息恢复速度（每息 +${detail.调息回复}），主修槽运转效率为 125%，辅修槽为 75%。`
                }
            ],
            cadenceItems: [
                {
                    label: '运转方式',
                    value: '周天常驻',
                    tooltip: '心法装配后自动沿经脉周天运转，常驻提供属性上限与恢复，无需在战斗中耗费出招回合。',
                    tone: 'emerald'
                },
                {
                    label: '槽位效能',
                    value: slotMultText,
                    tooltip: '同一门心法装在【主修心法】槽享 125% 完整效能，装在【辅修心法】槽享 75% 效能。'
                }
            ],
            finalResultLabel: equippedSlot ? `当前装配（${equippedSlot}）最终生效结果` : '装配至主修心法槽预计最终结果',
            finalResultBadges: finalBadges,
            finalFormulaNote: `第 ${curLevel} 层心法按「${slotMultText}」折算，直接计入人物面板${energyLabel}上限、命元上限与防御力。`
        };
    }

    if (archetype === 'movement') {
        const agiVal = Math.max(1, toNum(character?.敏捷, 5));
        const agiCoef = Number(Math.max(0.25, toNum(art.加成系数, 0.35)).toFixed(2));
        const agiStepBonus = Math.max(1, Math.round(agiVal * agiCoef));
        const costVal = Math.max(0, toNum(art.消耗数值, 4));
        const finalBadges = [
            `面板身法 +${detail.身法}`,
            `闪避率 +${detail.闪避率}%`,
            `面板防御 +${detail.防御力}`,
            `交锋脱身/虚晃加成`
        ];
        return {
            archetype,
            archetypeBadge: '身法遁法 · 主掌先手速度与趋避脱身',
            cards: [
                {
                    label: '步法提速',
                    value: `+${detail.身法}`,
                    sub: '常驻身法',
                    tooltip: `第 ${curLevel} 层步法常驻提升 ${detail.身法} 点身法速度，直接加快出手顺序与赶路效率。`
                },
                {
                    label: '敏捷借势',
                    value: `x${agiCoef}`,
                    sub: `敏捷(${agiVal}) → +${agiStepBonus}`,
                    tooltip: `结合角色当前敏捷（${agiVal}）按 ×${agiCoef} 放大腾挪余地，折算约 +${agiStepBonus} 点临敌机动优势。`
                },
                {
                    label: '轻身趋避',
                    value: `+${detail.闪避率}%`,
                    sub: `闪避 · 守御+${detail.防御力}`,
                    tooltip: `常驻提升 ${detail.闪避率}% 闪避率与 +${detail.防御力} 点卸力防御，降低被强攻命中的风险。`
                }
            ],
            cadenceItems: [
                {
                    label: '催动节奏',
                    value: trim(art.施展耗时) || '瞬发随行',
                    tooltip: '身法装配后常驻强化速度与闪避，临敌腾挪或脱离战局时瞬发响应。',
                    tone: 'emerald'
                },
                {
                    label: '催动消耗',
                    value: costVal > 0 ? `${costVal} ${consumeType}` : `零耗常驻`,
                    tooltip: costVal > 0 ? `全力催动遁术腾挪时消耗 ${costVal} 点${consumeType}。` : '基础步法随身运转，无额外消耗。',
                    tone: costVal > 0 ? 'cost' : 'default'
                }
            ],
            finalResultLabel: equippedSlot ? `当前装配（${equippedSlot}）最终生效结果` : '装配至身法遁法槽预计最终结果',
            finalResultBadges: finalBadges,
            finalFormulaNote: `装配后直接提升面板身法 +${detail.身法}、闪避率 +${detail.闪避率}%、防御 +${detail.防御力}，并强化战术交锋【虚晃寻隙】与【借势脱身】。`
        };
    }

    if (archetype === 'defense_art') {
        const conVal = Math.max(1, toNum(character?.体质, 5));
        const boneVal = Math.max(1, toNum(character?.根骨, 5));
        const guardCoef = Number(Math.max(0.3, toNum(art.加成系数, 0.45)).toFixed(2));
        const guardBonus = Math.max(1, Math.round(((conVal + boneVal) / 2) * guardCoef));
        const costVal = Math.max(0, toNum(art.消耗数值, 5));
        const finalBadges = [
            `面板防御 +${detail.防御力}`,
            `气血上限 +${detail.气血上限}`,
            `反震攻击 +${detail.攻击力}`
        ];
        return {
            archetype,
            archetypeBadge: '护体外功 · 主掌硬功减伤与气血根基',
            cards: [
                {
                    label: '基础护体',
                    value: `+${detail.防御力}`,
                    sub: '常驻防御',
                    tooltip: `锤炼筋骨皮膜，第 ${curLevel} 层常驻提供 +${detail.防御力} 点面板防御力。`
                },
                {
                    label: '体魄转化',
                    value: `x${guardCoef}`,
                    sub: `体/根 → +${guardBonus} 护劲`,
                    tooltip: `按体质(${conVal})与根骨(${boneVal})均值 ×${guardCoef} 强化抗击打能力，受击时额外抵消约 ${guardBonus} 点冲击。`
                },
                {
                    label: '气血壮盛',
                    value: `+${detail.气血上限}`,
                    sub: '命元上限',
                    tooltip: `外练筋骨充盈气血，常驻增加 +${detail.气血上限} 点气血/命元上限。`
                }
            ],
            cadenceItems: [
                {
                    label: '架势响应',
                    value: trim(art.施展耗时) || '1息架招',
                    tooltip: '装配至外功槽后常驻增防，正面对敌架招时可进一步催动护体劲力。'
                },
                {
                    label: '催动消耗',
                    value: costVal > 0 ? `${costVal} ${consumeType}` : '常驻护体',
                    tooltip: costVal > 0 ? `全力撑开护体罡劲需耗 ${costVal} 点${consumeType}。` : '硬功常驻护身。',
                    tone: costVal > 0 ? 'cost' : 'emerald'
                }
            ],
            finalResultLabel: equippedSlot ? `当前装配（${equippedSlot}）最终生效结果` : '装配至外功招式槽预计最终结果',
            finalResultBadges: finalBadges,
            finalFormulaNote: `装配后常驻提供面板防御 +${detail.防御力}、气血上限 +${detail.气血上限}、反震攻击 +${detail.攻击力}。`
        };
    }

    // 攻伐外功 / 术法
    const rawScaleAttr = trim(art.加成属性);
    const scaleAttr = (!rawScaleAttr || rawScaleAttr === '攻击力')
        ? (art.类型 === '术法' || art.类型 === '神通' ? '悟性' : '力量')
        : rawScaleAttr;
    const attrVal = Math.max(1, toNum(character ? (character as any)[scaleAttr] : 5, 5));
    const baseDmg = Number(Math.max(4, toNum(art.基础伤害, 8)).toFixed(1));
    const attrCoef = Number(Math.max(0.25, toNum(art.加成系数, 0.5)).toFixed(2));
    const energyCoef = Number(Math.max(0.15, toNum(art.内力系数, 0.25)).toFixed(2));
    const costVal = Math.max(0, toNum(art.消耗数值, 6));
    const effectiveEnergyInput = costVal > 0 ? costVal : 6;
    const attrContribution = Number((attrVal * attrCoef).toFixed(1));
    const energyContribution = Number((effectiveEnergyInput * energyCoef).toFixed(1));
    const totalStrikePower = Math.round(baseDmg + attrContribution + energyContribution);
    const dmgType = trim(art.伤害类型) || (art.类型 === '术法' || art.类型 === '神通' ? '内功' : '物理');

    return {
        archetype,
        archetypeBadge: '攻伐外功 · 招式威力与面板攻击折算',
        cards: [
            {
                label: '招式基础威力',
                value: `${baseDmg}`,
                sub: `${dmgType}基数`,
                tooltip: `第 ${curLevel} 层招式自带的固定威力基数（${baseDmg} 点${dmgType}威力），随重数突破递增。`
            },
            {
                label: `${scaleAttr}加成`,
                value: `x${attrCoef}`,
                sub: `${scaleAttr}(${attrVal}) → +${attrContribution}`,
                tooltip: `将角色当前「${scaleAttr}」（${attrVal}）按 ×${attrCoef} 转化为招式威力，当前实加 +${attrContribution} 点。`
            },
            {
                label: `${consumeType}催动`,
                value: `x${energyCoef}`,
                sub: `${effectiveEnergyInput}${consumeType} → +${energyContribution}`,
                tooltip: `催动招式注入 ${effectiveEnergyInput} 点${consumeType}，按 ×${energyCoef} 放大威势，当前实加 +${energyContribution} 点。`
            }
        ],
        cadenceItems: [
            {
                label: '施展耗时',
                value: trim(art.施展耗时) || '1息',
                tooltip: 获取功法数值悬浮说明('施展耗时', art, character, undefined, preferredEnergyLabel)
            },
            {
                label: '调息间隔',
                value: trim(art.冷却时间) || '0息',
                tooltip: 获取功法数值悬浮说明('冷却时间', art, character, undefined, preferredEnergyLabel)
            },
            {
                label: '施展消耗',
                value: `${costVal} ${consumeType}`,
                tooltip: 获取功法数值悬浮说明('消耗数值', { ...art, 消耗数值: costVal }, character, undefined, preferredEnergyLabel),
                tone: 'cost'
            },
            {
                label: '杀伤范围',
                value: `${trim(art.目标类型) === '自身' ? '单体' : (trim(art.目标类型) || '单体')} · ${Math.max(1, toNum(art.最大目标数, 1))}目标`,
                tooltip: '单次出招可覆盖的目标范围与人数上限。'
            }
        ],
        finalResultLabel: equippedSlot ? `当前装配（${equippedSlot}）最终生效结果` : '装配至外功招式槽预计最终结果',
        finalResultBadges: [
            `单招总威力 ${totalStrikePower}`,
            `面板攻击 +${detail.攻击力}`,
            `暴击率 +${detail.暴击率}%`
        ],
        finalFormulaNote: `单招总威力 ${totalStrikePower} = 基础 ${baseDmg} + ${scaleAttr}(${attrVal})×${attrCoef}(+${attrContribution}) + ${consumeType}催动(+${energyContribution})；装配后常驻提供面板攻击 +${detail.攻击力}、暴击率 +${detail.暴击率}%。`
    };
};

export interface 功法层级分段节点 {
    level: number;
    expRequired: number;
    widthPercent: number;
    fillPercent: number;
    status: 'completed' | 'current' | 'locked';
    isMilestone: boolean;
    isMaxStage: boolean;
    gainsBadges: string[];
    gainsSummary: string;
    stageDesc: string;
    purpleSpecialTitle?: string;
    purpleSpecialBonus?: string;
}

const 格式化某层增益列表 = (detail: 功法数值加成明细, archetype: 功法体系定位, energyLabel = '灵力'): string[] => {
    if (archetype === 'inner') {
        const list = [
            `${energyLabel}上限 +${detail.灵力上限}`,
            `气血上限 +${detail.气血上限}`,
            `防御 +${detail.防御力}`,
            `调息 +${detail.调息回复}/息`
        ];
        if (detail.攻击力 > 0) list.push(`攻击 +${detail.攻击力}`);
        return list;
    }
    if (archetype === 'movement') {
        return [`身法 +${detail.身法}`, `闪避 +${detail.闪避率}%`, `防御 +${detail.防御力}`];
    }
    if (archetype === 'defense_art') {
        return [`防御 +${detail.防御力}`, `气血上限 +${detail.气血上限}`, `攻击 +${detail.攻击力}`];
    }
    return [`攻击 +${detail.攻击力}`, `暴击 +${detail.暴击率}%`];
};

const 默认层级火候短句 = (level: number, maxLevel: number, archetype: 功法体系定位): string => {
    if (level === 1) return archetype === 'inner' ? '引气入脉，初立周天根基' : archetype === 'movement' ? '熟习步位，起步轻灵' : '初窥门径，招路成形';
    if (level >= maxLevel) return archetype === 'inner' ? '周天圆满，气海生莲，神通自显' : archetype === 'movement' ? '身化惊鸿，踏雪无痕，圆满通神' : '返璞归真，招意合一，圆满神通';
    const ratio = level / maxLevel;
    if (ratio < 0.4) return archetype === 'inner' ? '行气顺畅，经脉渐宽' : archetype === 'movement' ? '换气自如，腾挪渐快' : '发力纯熟，招式连贯';
    if (ratio < 0.7) return archetype === 'inner' ? '小成凝元，吐纳生息绵长' : archetype === 'movement' ? '借风卸力，虚实难测' : '劲力贯通，破防威势大增';
    return archetype === 'inner' ? '大成归真，丹田气机浑厚如渊' : archetype === 'movement' ? '瞬息数丈，残影留形' : '刚柔并济，出手皆蕴杀机';
};

export const 构建功法全层级路线图 = (
    art: Partial<功法结构>,
    equippedSlot?: 功法槽位键 | null,
    preferredEnergyLabel?: string
): 功法层级分段节点[] => {
    const archetype = 推断功法体系定位(art);
    const stageEnergyLabel = trim(preferredEnergyLabel)
        || (trim(art.消耗类型) === '内力' ? '内力' : '灵力');
    const quality = (trim(art.品质) as 功法品质) || '凡品';
    const qMult = 品质倍率表[quality] || 1.0;
    const maxLevel = Math.max(1, Math.min(12, Math.round(toNum(art.最高重数, 10))));
    const curLevel = Math.max(1, Math.min(maxLevel, Math.round(toNum(art.当前重数, 1))));
    const curExp = Math.max(0, toNum(art.当前熟练度, 0));
    const curUpgradeExp = Math.max(50, toNum(art.升级经验, 100));
    const masteryHalf = Math.max(2, Math.ceil(maxLevel / 2));
    const slotForCalc: 功法槽位键 = equippedSlot
        || (archetype === 'inner' ? '主修心法' : archetype === 'movement' ? '身法遁法' : '外功招式');

    // 以当前层的升级经验反推基准首层经验，保证分段经验与当前 35/120 等数值严格对齐
    const baseFirstExp = curUpgradeExp / Math.pow(1.25, Math.max(0, curLevel - 1));
    const rawExps: number[] = [];
    for (let lv = 1; lv <= maxLevel; lv++) {
        const exp = lv === curLevel
            ? Math.round(curUpgradeExp)
            : Math.max(50, Math.round(baseFirstExp * Math.pow(1.25, lv - 1)));
        rawExps.push(exp);
    }

    // 用温和幂次分配视觉宽度：低层经验少较短、高层经验多较长，且第1层也足够清晰可悬停点击
    const weights = rawExps.map((e) => Math.pow(e, 0.55));
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

    const stageMap = new Map<number, string>();
    for (const s of Array.isArray(art.重数描述映射) ? art.重数描述映射 : []) {
        const lv = Math.round(toNum(s?.重数, 0));
        const d = trim(s?.描述);
        if (lv >= 1 && d && !/青云模板|不再沿用/u.test(d)) {
            stageMap.set(lv, d);
        }
    }

    // 满级专属紫阶神通增益
    const purpleSpecial = (() => {
        if (archetype === 'inner') {
            return {
                title: `满级紫阶神通 · 气海归元`,
                bonus: `圆满额外增益：${stageEnergyLabel}上限 +${Math.round(20 * qMult)} · 防御 +${Math.round(3 * qMult)} · 调息 +${Math.max(1, Math.round(1.5 * qMult))}/息`
            };
        }
        if (archetype === 'movement') {
            return {
                title: `满级紫阶神通 · 踏云无痕`,
                bonus: `圆满额外增益：身法 +${Math.round(5 * qMult)} · 闪避率 +${(3 * qMult).toFixed(1)}%`
            };
        }
        if (archetype === 'defense_art') {
            return {
                title: `满级紫阶神通 · 金刚护体`,
                bonus: `圆满额外增益：防御 +${Math.round(5 * qMult)} · 气血上限 +${Math.round(24 * qMult)}`
            };
        }
        return {
            title: `满级紫阶神通 · 招意圆融`,
            bonus: `圆满额外增益：攻击 +${Math.round(5 * qMult)} · 暴击率 +${(3.5 * qMult).toFixed(1)}%`
        };
    })();

    const baseDmgAt1 = Math.max(3, toNum(art.基础伤害, 6) / Math.pow(1.18, Math.max(0, curLevel - 1)));

    return rawExps.map((expReq, idx) => {
        const lv = idx + 1;
        const scaledBaseDmg = Math.round(baseDmgAt1 * Math.pow(1.18, lv - 1));
        const lvDetail = 计算功法数值明细(
            { ...art, 当前重数: lv, 最高重数: maxLevel, 基础伤害: scaledBaseDmg },
            slotForCalc
        );
        const gainsBadges = 格式化某层增益列表(lvDetail, archetype, stageEnergyLabel);
        const isMaxStage = lv === maxLevel;
        const isMilestone = lv === masteryHalf && !isMaxStage;

        let status: 'completed' | 'current' | 'locked' = 'locked';
        let fillPercent = 0;
        if (lv < curLevel) {
            status = 'completed';
            fillPercent = 100;
        } else if (lv === curLevel) {
            if (isMaxStage && curExp >= expReq) {
                status = 'completed';
                fillPercent = 100;
            } else {
                status = 'current';
                fillPercent = Math.min(100, Math.max(0, Number(((curExp / Math.max(1, expReq)) * 100).toFixed(1))));
            }
        }

        return {
            level: lv,
            expRequired: expReq,
            widthPercent: Number(((weights[idx] / weightSum) * 100).toFixed(2)),
            fillPercent,
            status,
            isMilestone,
            isMaxStage,
            gainsBadges,
            gainsSummary: gainsBadges.join(' · '),
            stageDesc: stageMap.get(lv) || 默认层级火候短句(lv, maxLevel, archetype),
            ...(isMaxStage
                ? {
                    purpleSpecialTitle: purpleSpecial.title,
                    purpleSpecialBonus: purpleSpecial.bonus
                }
                : {})
        };
    });
};
