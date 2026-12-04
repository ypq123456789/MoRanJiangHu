type 储物扩容类型 = '储物袋' | '储物戒指';

export type 储物负重加成信息 = {
    储物袋: number;
    储物戒指: number;
    总计: number;
};

const 取文本 = (value: unknown, fallback = ''): string => (
    typeof value === 'string' ? value.trim() : fallback
);

const 取非负数 = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, parsed);
};

const 取整数 = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.trunc(parsed);
};

const 四舍五入一位 = (value: number): number => Math.round(value * 10) / 10;

export const 储物扩容名称正则 = /储物袋|乾坤袋|须弥袋|百宝囊|行囊|纳戒|纳物戒|储物戒|储物戒指|乾坤戒|储物指环|储物镯|储物手镯/;

const 储物袋名称正则 = /储物袋|乾坤袋|须弥袋|百宝囊|行囊/;
const 储物戒指名称正则 = /纳戒|纳物戒|储物戒|储物戒指|乾坤戒|储物指环|储物镯|储物手镯/;

const 解析文字容量 = (text: string): number => {
    const matched = text.match(/(?:可容纳|可盛放|容量|可装下|可收纳|负重上限|最大负重)\s*(?:\+|增加|提高)?\s*(\d+(?:\.\d+)?)\s*斤?/);
    return matched ? 取非负数(matched[1], 0) : 0;
};

const 从词条读取负重加成 = (item: any): number => {
    if (!Array.isArray(item?.词条列表)) return 0;
    return item.词条列表.reduce((max: number, entry: any) => {
        const attr = 取文本(entry?.属性);
        if (!/最大负重|负重上限|承重|收纳/.test(attr)) return max;
        return Math.max(max, 取非负数(entry?.数值, 0));
    }, 0);
};

export const 获取储物扩容类型 = (item: any): 储物扩容类型 | null => {
    const text = `${取文本(item?.名称)} ${取文本(item?.描述)} ${取文本(item?.视觉描述)} ${取文本(item?.容器属性?.容器类型)}`;
    if (储物戒指名称正则.test(text)) return '储物戒指';
    if (储物袋名称正则.test(text)) return '储物袋';
    if (储物扩容名称正则.test(text) || 估算储物负重加成(item) > 0) return '储物袋';
    return null;
};

export const 估算储物负重加成 = (item: any): number => {
    const explicitAffix = 从词条读取负重加成(item);
    if (explicitAffix > 0) return explicitAffix;
    const existingCapacity = 取非负数(item?.容器属性?.最大容量, 0);
    if (existingCapacity > 0) return existingCapacity;
    const text = `${取文本(item?.名称)} ${取文本(item?.描述)} ${取文本(item?.视觉描述)}`;
    const textCapacity = 解析文字容量(text);
    if (textCapacity > 0) return textCapacity;
    return 按关键词默认容量(text);
};

// 旧版给「描述命中容器关键词的物品」自动生成词条时，数值取自这张默认表（储物袋→50 等）。
// 旧固定文案词条的数值与描述关键词默认值不符时，说明它不是误生成的默认值，
// 而是来自真实容器自身的容量（如意囊 +80 ≠ 储物袋默认 50）——清理迁移要用这个区分。
const 按关键词默认容量 = (text: string): number => {
    if (/乾坤戒/.test(text)) return 150;
    if (/纳戒|纳物戒|储物戒|储物戒指|储物指环/.test(text)) return 80;
    if (/储物镯|储物手镯/.test(text)) return 80;
    if (/乾坤袋|须弥袋/.test(text)) return 120;
    if (/储物袋/.test(text)) return 50;
    if (/百宝囊|行囊/.test(text)) return 30;
    return 0;
};

export const 是否储物扩容物品 = (item: any): boolean => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const text = `${取文本(item?.名称)} ${取文本(item?.描述)} ${取文本(item?.视觉描述)}`;
    return 储物扩容名称正则.test(text) || 估算储物负重加成(item) > 0;
};

// 通用随身容器词：这些是「容器本体」，但不是修行界带扩容法阵的储物袋 / 纳戒。
// 只用于识别「这件东西本身是个包/袋」（归类、槽位），不参与负重加成——普通背包不该凭空获得负重上限加成。
const 通用容器名称正则 = /背包|包裹|腰袋|钱袋|布袋|皮袋|褡裢|包袱/;

/**
 * 这件物品「本体」是不是随身容器——只看名称与明确的容器字段，不看描述。
 *
 * 与 是否储物扩容物品 的区别：后者是「能提供多少负重加成」，描述里出现「可容纳 30 斤」也算；
 * 而强制改类、选择装备槽位、清理旧装备要回答的是「这东西本身是不是容器」。
 * 依据描述判定会误伤：`{名称:'粗布道袍', 类型:'防具', 描述:'内侧缝有放置储物袋的口袋'}` 只是提到储物袋，
 * 旧实现会把它改成「储物」并挂到腰部，还顺手清掉它原本的胸部装备引用。
 */
export const 物品本体是储物容器 = (item: any): boolean => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const 名称 = 取文本(item?.名称);
    if (储物扩容名称正则.test(名称) || 通用容器名称正则.test(名称)) return true;
    // 结构化证据：AI 明确写了容器类型或容量
    if (取文本(item?.容器属性?.容器类型)) return true;
    if (取非负数(item?.容器属性?.最大容量, 0) > 0) return true;
    return 从词条读取负重加成(item) > 0;
};

/**
 * 清理旧版缺陷误生成的「储物扩容」词条。
 *
 * 旧版的 是否储物扩容物品 连描述一起匹配：`{名称:'粗布道袍', 描述:'内侧缝有放置储物袋的口袋'}`
 * 曾被自动塞进一条「储物扩容 / 最大负重 50」词条（名称固定「储物扩容」、依据固定文案）。
 * 升级后若不迁移，这条残留词条会让 物品本体是储物容器 把道袍当成容器，重新占腰部槽、虚增负重。
 *
 * 只清「依据 = 旧版固定文案」的词条，且物品当前没有比描述更强的容器证据（名称 / 容器字段）。
 * 容器本体的扩容词条在 规范化储物扩容物品 里会被重钉成 容器本体依据文本，因此不会进到这里；
 * AI 手写的扩容词条（名称/依据不同）也一律保留。
 */
export const 清理误生成的储物扩容词条 = (item: any): void => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const 名称 = 取文本(item?.名称);
    if (储物扩容名称正则.test(名称) || 通用容器名称正则.test(名称)) return;
    if (取文本(item?.容器属性?.容器类型) || 取非负数(item?.容器属性?.最大容量, 0) > 0) return;
    const 描述文本 = `${取文本(item?.描述)} ${取文本(item?.视觉描述)}`;
    if (!储物扩容名称正则.test(描述文本)) return;
    // 描述里带明确容量数字（「可容纳 80 斤」「最大负重 120」）的是真实容器在陈述自身容量——
    // 它身上的旧固定文案词条是容器自己的加成，不能按「误生成」清理（升级旧档时容器字段可能已被
    // 上一轮同步删掉、名称又不在容器词表，清掉就永久丢容量，CodeRabbit round5）。
    // 这里放行后由 规范化储物扩容物品 重钉成容器本体依据；道袍类误生成（关键词无数字）仍会清掉。
    if (解析文字容量(描述文本) > 0) return;
    // 描述没有数字时看数值来源：旧版误生成词条的数值 = 描述关键词的默认容量（储物袋→50）。
    // 数值与默认表不符（如意囊 +80 ≠ 储物袋默认 50）说明它来自容器自身容量，同样保留；
    // 数值恰好等于默认值的道袍类残留（+50）仍按误生成清理。
    const 默认容量 = 按关键词默认容量(描述文本);
    if (默认容量 > 0) {
        const 旧词条数值 = (Array.isArray(item?.词条列表) ? item.词条列表 : [])
            .filter((entry: any) => (
                取文本(entry?.名称) === '储物扩容'
                && /最大负重|负重上限/.test(取文本(entry?.属性))
                && 取文本(entry?.依据) === '储物袋/储物戒指直接提高负重上限。'
            ))
            .reduce((max: number, entry: any) => Math.max(max, Number(entry?.数值) || 0), 0);
        if (旧词条数值 > 0 && 旧词条数值 !== 默认容量) return;
    }
    item.词条列表 = (Array.isArray(item?.词条列表) ? item.词条列表 : []).filter((entry: any) => !(
        取文本(entry?.名称) === '储物扩容'
        && /最大负重|负重上限/.test(取文本(entry?.属性))
        && 取文本(entry?.依据) === '储物袋/储物戒指直接提高负重上限。'
    ));
};

export const 规范化储物扩容物品 = (item: any): void => {
    // 入口只认「物品本体是容器」：旧写法用 是否储物扩容物品（连描述一起匹配），
    // 「粗布道袍，内侧缝有放置储物袋的口袋」会被当成储物袋，凭空得到一条「最大负重 +50」，
    // 并被下面的容器归一化挂到腰部。描述里写了容量数字的容器（可容纳 30 斤）仍能通过 估算储物负重加成 拿到加成。
    if (!物品本体是储物容器(item)) return;
    const bonus = 估算储物负重加成(item);
    // 容器本体依据文本：真实容器身上的扩容词条用这个标记，与旧版误生成的固定文案区分——
    // 同步链会在这里生成词条之后删掉 容器属性，下次同步时容器字段没了，
    // 清理误生成的储物扩容词条 靠依据文本区分「容器本体的词条」和「道袍上残留的误生成词条」。
    const 容器本体依据 = `容器本体（${取文本(item?.名称) || '储物容器'}）扩容，直接提高负重上限。`;
    item.词条列表 = Array.isArray(item?.词条列表)
        ? item.词条列表
            .map((entry: any) => {
                const attr = 取文本(entry?.属性);
                const value = Number(entry?.数值);
                if (!attr || !Number.isFinite(value) || value === 0) return null;
                if (/精力|体力|耐力/.test(attr)) {
                    return { ...entry, 属性: '最大负重', 数值: Math.max(value, bonus || 0), 依据: 容器本体依据 };
                }
                // 旧版固定文案的词条落在真实容器身上（上一轮同步生成后容器字段被删）：
                // 重钉成容器本体依据，避免下轮被迁移清理误删。
                if (取文本(entry?.依据) === '储物袋/储物戒指直接提高负重上限。') {
                    return { ...entry, 依据: 容器本体依据 };
                }
                return entry;
            })
            .filter(Boolean)
        : [];

    const hasCarryEntry = item.词条列表.some((entry: any) => /最大负重|负重上限/.test(取文本(entry?.属性)));
    if (!hasCarryEntry && bonus > 0) {
        item.词条列表.push({
            名称: '储物扩容',
            属性: '最大负重',
            数值: bonus,
            类型: '固定值',
            依据: 容器本体依据
        });
    }

    if (Array.isArray(item?.使用效果)) {
        item.使用效果 = item.使用效果.map((effect: any) => {
            const target = 取文本(effect?.目标属性);
            if (/精力|体力|耐力/.test(target)) {
                return { ...effect, 目标属性: '最大负重', 数值: Math.max(取非负数(effect?.数值, 0), bonus || 0), 依据: '储物扩容物品应增加负重上限，不恢复精力。' };
            }
            return effect;
        });
    }
};

export const 计算储物负重加成 = (items: any[]): 储物负重加成信息 => {
    const result: 储物负重加成信息 = { 储物袋: 0, 储物戒指: 0, 总计: 0 };
    (Array.isArray(items) ? items : []).forEach((item) => {
        // 用本体判定而不是 是否储物扩容物品：描述里提到「储物袋」的衣物不应虚增负重上限。
        if (!物品本体是储物容器(item)) return;
        const type = 获取储物扩容类型(item) || '储物袋';
        const bonus = 估算储物负重加成(item);
        result[type] = Math.max(result[type], bonus);
    });
    result.总计 = result.储物袋 + result.储物戒指;
    return result;
};

export const 重算背包物品负重 = (items: any[]): number => (
    四舍五入一位((Array.isArray(items) ? items : []).reduce((sum, item) => {
        const weight = 取非负数(item?.重量, 0);
        const count = Math.max(1, 取整数(item?.堆叠数量, 1));
        return sum + weight * count;
    }, 0))
);

export const 同步角色储物负重上限 = <T extends any>(character: T): T => {
    if (!character || typeof character !== 'object' || Array.isArray(character)) return character;
    const role = character as any;
    const items = Array.isArray(role?.物品列表) ? role.物品列表 : [];
    items.forEach((item: any) => {
        // 先迁移旧版误生成的扩容词条（见 清理误生成的储物扩容词条），再做容器判定与加成同步。
        清理误生成的储物扩容词条(item);
        if (是否储物扩容物品(item)) 规范化储物扩容物品(item);
        delete item.当前容器ID;
        delete item.占用空间;
        delete item.容器属性;
    });
    const currentBonus = 计算储物负重加成(items);
    const rawMax = 取非负数(role?.最大负重, 0);
    const previousBase = 取非负数(role?.基础最大负重, Number.NaN);
    const previousBonus = 取非负数(role?.储物负重加成?.总计, 0);
    const hasPreviousBase = Number.isFinite(previousBase) && previousBase > 0;
    const expectedPreviousMax = hasPreviousBase ? previousBase + previousBonus : rawMax;

    let baseMax = rawMax;
    if (hasPreviousBase) {
        if (Math.abs(rawMax - expectedPreviousMax) <= 0.05) {
            baseMax = previousBase;
        } else if (previousBonus > 0 && rawMax > previousBonus) {
            baseMax = rawMax - previousBonus;
        }
    }
    baseMax = Math.max(0, 四舍五入一位(baseMax));

    role.基础最大负重 = baseMax;
    role.储物负重加成 = currentBonus;
    role.最大负重 = 四舍五入一位(baseMax + currentBonus.总计);
    role.当前负重 = 重算背包物品负重(items);
    return role;
};
