import type { 装备槽位, 角色数据结构 } from '../types';
import { 物品本体是储物容器 } from './storageCarry';

/** 已被规范化成「储物」类型的物品（名称未必含容器词，如 AI 自拟的「锦囊」「百纳袋」）。 */
const 类型是储物 = (item: any): boolean => String(item?.类型 ?? '').trim() === '储物';

export const 装备槽位列表: 装备槽位[] = [
    '头部',
    '胸部',
    '盔甲',
    '内衬',
    '腿部',
    '手部',
    '足部',
    '主武器',
    '副武器',
    '暗器',
    '背部',
    '腰部',
    '饰品',
    '储物',
    '坐骑'
];

const 默认装备模板: Record<装备槽位, string> = {
    头部: '无',
    胸部: '无',
    盔甲: '无',
    内衬: '无',
    腿部: '无',
    手部: '无',
    足部: '无',
    主武器: '无',
    副武器: '无',
    暗器: '无',
    背部: '无',
    腰部: '无',
    饰品: '无',
    储物: '无',
    坐骑: '无'
};

const 品质分: Record<string, number> = {
    凡品: 1,
    良品: 2,
    上品: 3,
    极品: 4,
    绝世: 5,
    传说: 6
};

const 装备槽位集合 = new Set<string>(装备槽位列表);
const 武器槽位集合 = new Set<装备槽位>(['主武器', '副武器', '暗器']);
const 防具槽位集合 = new Set<装备槽位>(['头部', '胸部', '盔甲', '内衬', '腿部', '手部', '足部', '背部', '腰部']);
const 衣物护甲槽位集合 = new Set<装备槽位>(['胸部', '盔甲', '内衬', '腿部', '足部']);

const 深拷贝 = <T,>(data: T): T => JSON.parse(JSON.stringify(data)) as T;
const 取文本 = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value.trim() : fallback);
const 取数值 = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};
const 去重槽位 = (slots: 装备槽位[]): 装备槽位[] => slots.filter((slot, index) => slots.indexOf(slot) === index);

const 取物品引用 = (item: any): string => {
    const id = 取文本(item?.ID);
    if (id) return id;
    return 取文本(item?.名称, '无');
};

const 查找物品 = (items: any[], idOrName: string): any | undefined => {
    const ref = 取文本(idOrName);
    if (!ref || ref === '无') return undefined;
    return items.find((item) => item?.ID === ref || item?.名称 === ref);
};

const 按文本匹配防具槽位 = (text: string): 装备槽位[] => {
    const slots: 装备槽位[] = [];
    if (/头|冠|帽|盔|簪/.test(text)) slots.push('头部');
    if (/内衬|里衣|内甲|亵衣|贴身/.test(text)) slots.push('内衬');
    if (/盔甲|铠|甲胄|护甲|软甲|法袍/.test(text)) slots.push('盔甲');
    if (/胸|衣|袍|衫|上装|护心|背心/.test(text)) slots.push('胸部');
    if (/腿|裤|裙|下装/.test(text)) slots.push('腿部');
    if (/手|腕|臂|护腕|手套|拳套/.test(text)) slots.push('手部');
    if (/足|靴|鞋|履/.test(text)) slots.push('足部');
    if (/背(?!心)|披风|斗篷|背负/.test(text)) slots.push('背部');
    if (/腰带|束腰|腰封|玉带|腰/.test(text)) slots.push('腰部');
    return slots;
};

const 推断防具槽位 = (item: any): 装备槽位[] => {
    const position = 取文本(item?.装备位置);
    const positionSlot: Partial<Record<string, 装备槽位>> = {
        头部: '头部',
        胸部: '胸部',
        上装: '胸部',
        盔甲: '盔甲',
        内衬: '内衬',
        腿部: '腿部',
        下装: '腿部',
        手部: '手部',
        护手: '手部',
        足部: '足部',
        鞋履: '足部',
        背部: '背部',
        背负: '背部',
        腰部: '腰部',
        腰间: '腰部'
    };
    if (positionSlot[position]) return [positionSlot[position]!];

    // 优先只看物品名称，避免描述里顺带提及「腰间」「胸前」把一件衣服错判成别的槽位
    const byName = 按文本匹配防具槽位(取文本(item?.名称));
    if (byName.length > 0) return 去重槽位(byName);

    const byDesc = 按文本匹配防具槽位(取文本(item?.描述));
    return 去重槽位(byDesc.length > 0 ? byDesc : ['胸部']);
};

export const 获取物品可装备槽位 = (item: any): 装备槽位[] => {
    const type = 取文本(item?.类型);
    const name = 取文本(item?.名称);
    const text = `${name} ${取文本(item?.描述)} ${取文本(item?.武器子类)}`;

    // 1. 储物容器（储物袋/乾坤袋/纳戒/背包/包裹/腰袋等）一律只进独立「储物」槽位，
    // 彻底与衣物护甲及腰带/玉佩隔离；旧存档遗留的 当前装备部位（如腰部/胸部）不再沿用。
    if (物品本体是储物容器(item) || 类型是储物(item)) return ['储物'];

    // 2. 饰品（玉佩/项链/吊坠/戒指/护符等）一律进入独立「饰品（佩饰）」槽位，
    // 严禁因为描述中出现「胸前/腰间/手腕」而被误判进胸部/上装等衣物护甲槽。
    if (type === '饰品') {
        const position = 取文本(item?.装备位置);
        if (position === '头部' && /簪|冠|钗|额饰|头饰/.test(name)) return ['饰品', '头部'];
        return ['饰品'];
    }

    // 3. 法宝：若已被明确装备到非衣物槽位则保留；未装备时，飞剑/法剑等攻伐法宝允许手动装备至「主武器」，
    // 其余已辨识法宝允许装备至「饰品」槽位（不参与自动最佳装备抢位，保留未认主法宝先留背包的语义）。
    if (type === '法宝') {
        const currentSlot = 取文本(item?.当前装备部位);
        if (装备槽位集合.has(currentSlot) && !衣物护甲槽位集合.has(currentSlot as 装备槽位)) {
            return [currentSlot as 装备槽位];
        }
        if (/不明|未知/.test(name)) return [];
        if (/飞剑|灵剑|仙剑|神剑|法剑|飞刀|法刀|法杖|灵枪|折扇/.test(name)) {
            return ['主武器', '饰品'];
        }
        return ['饰品'];
    }

    const currentSlot = 取文本(item?.当前装备部位);
    if (type === '武器') {
        if (/暗器|飞镖|袖箭|飞针|飞刀/.test(text)) return ['暗器'];
        if (/盾|副手|短刃|匕首|护手/.test(text)) return ['副武器'];
        return ['主武器'];
    }
    if (type === '防具' || type === '上衣' || type === '防护装备' || type === '装备') {
        if (防具槽位集合.has(currentSlot as 装备槽位)) return [currentSlot as 装备槽位];
        return 推断防具槽位(item);
    }
    if (装备槽位集合.has(currentSlot) && !衣物护甲槽位集合.has(currentSlot as 装备槽位)) {
        return [currentSlot as 装备槽位];
    }
    if (/坐骑|马|驴|骡|车|舟|船/.test(text)) return ['坐骑'];
    return [];
};

export const 是否可装备物品 = (item: any): boolean => 获取物品可装备槽位(item).length > 0;

export const 计算装备评分 = (item: any): number => {
    if (!item) return -Infinity;
    const quality = 品质分[取文本(item?.品质)] || 0;
    const affixScore = Array.isArray(item?.词条列表)
        ? item.词条列表.reduce((sum: number, affix: any) => {
            const value = Math.abs(取数值(affix?.数值, 0));
            return sum + (取文本(affix?.类型) === '百分比' ? value * 30 : value * 10);
        }, 0)
        : 0;
    const attackScore = ((取数值(item?.最小攻击, 0) + 取数值(item?.最大攻击, 0)) / 2) * 60
        + 取数值(item?.攻速修正, 1) * 25
        + 取数值(item?.格挡率, 0) * 4;
    const defenseScore = (取数值(item?.物理防御, 0) + 取数值(item?.内功防御, 0)) * 55;
    const durabilityScore = Math.min(100, 取数值(item?.当前耐久, 0)) * 0.5
        + Math.min(100, 取数值(item?.最大耐久, 0)) * 0.25;
    const valueScore = Math.log10(Math.max(0, 取数值(item?.价值, 0)) + 1) * 12;
    return quality * 100000 + attackScore + defenseScore + affixScore + durabilityScore + valueScore;
};

export const 同步装备字段 = (character: 角色数据结构): 角色数据结构 => {
    const next = 深拷贝(character) as any;
    next.装备 = { ...默认装备模板, ...(next.装备 || {}) };
    next.物品列表 = Array.isArray(next.物品列表) ? next.物品列表 : [];

    const equippedItemIds = new Set<string>();
    let migratedStorageItem: any | null = null;
    let migratedAccessoryItem: any | null = null;
    next.物品列表.forEach((item: any) => {
        delete item.当前装备部位;
    });

    装备槽位列表.forEach((slot) => {
        const equippedItem = 查找物品(next.物品列表, next.装备[slot]);
        if (!equippedItem) {
            next.装备[slot] = '无';
            return;
        }
        // 储物容器只允许挂在独立「储物」槽位；旧存档里挂在腰部/胸部等处的自动迁回储物位
        if ((物品本体是储物容器(equippedItem) || 类型是储物(equippedItem)) && slot !== '储物') {
            next.装备[slot] = '无';
            if (!migratedStorageItem) migratedStorageItem = equippedItem;
            return;
        }
        // 饰品/非衣物法宝严禁占用衣物护甲槽（如胸部/上装、内衬、盔甲、腿部、足部）
        const itemType = 取文本(equippedItem?.类型);
        if ((itemType === '饰品' || itemType === '法宝') && slot !== '饰品') {
            const allowed = 获取物品可装备槽位({ ...equippedItem, 当前装备部位: undefined });
            if (!allowed.includes(slot)) {
                next.装备[slot] = '无';
                if (!migratedAccessoryItem) migratedAccessoryItem = equippedItem;
                return;
            }
        }
        const itemRef = 取物品引用(equippedItem);
        if (!itemRef || equippedItemIds.has(itemRef)) {
            next.装备[slot] = '无';
            return;
        }
        next.装备[slot] = itemRef;
        equippedItem.当前装备部位 = slot;
        equippedItemIds.add(itemRef);
    });

    if ((!next.装备.储物 || next.装备.储物 === '无') && migratedStorageItem) {
        const itemRef = 取物品引用(migratedStorageItem);
        if (itemRef && !equippedItemIds.has(itemRef)) {
            next.装备.储物 = itemRef;
            migratedStorageItem.当前装备部位 = '储物';
            equippedItemIds.add(itemRef);
        }
    }
    if ((!next.装备.饰品 || next.装备.饰品 === '无') && migratedAccessoryItem) {
        const itemRef = 取物品引用(migratedAccessoryItem);
        if (itemRef && !equippedItemIds.has(itemRef)) {
            next.装备.饰品 = itemRef;
            migratedAccessoryItem.当前装备部位 = '饰品';
            equippedItemIds.add(itemRef);
        }
    }

    return next;
};

export const 装备物品到角色 = (
    character: 角色数据结构,
    itemIdOrName: string,
    preferredSlot?: 装备槽位
): 角色数据结构 => {
    const next = 同步装备字段(character) as any;
    const item = 查找物品(next.物品列表, itemIdOrName);
    if (!item) return next;

    const availableSlots = 获取物品可装备槽位(item);
    const targetSlot = preferredSlot && availableSlots.includes(preferredSlot)
        ? preferredSlot
        : availableSlots[0];
    if (!targetSlot) return next;

    const itemRef = 取物品引用(item);
    装备槽位列表.forEach((slot) => {
        if (next.装备[slot] === itemRef || item?.当前装备部位 === slot) {
            next.装备[slot] = '无';
        }
    });
    next.物品列表.forEach((candidate: any) => {
        if (candidate?.当前装备部位 === targetSlot || 取物品引用(candidate) === itemRef) {
            delete candidate.当前装备部位;
        }
    });
    next.装备[targetSlot] = itemRef;
    item.当前装备部位 = targetSlot;
    return 同步装备字段(next);
};

export const 卸下角色装备 = (
    character: 角色数据结构,
    itemIdOrName: string
): 角色数据结构 => {
    const next = 同步装备字段(character) as any;
    const item = 查找物品(next.物品列表, itemIdOrName);
    if (!item) return next;
    const itemRef = 取物品引用(item);
    装备槽位列表.forEach((slot) => {
        if (next.装备[slot] === itemRef || item?.当前装备部位 === slot) {
            next.装备[slot] = '无';
        }
    });
    delete item.当前装备部位;
    return 同步装备字段(next);
};

export const 自动装备最佳装备 = (
    character: 角色数据结构,
    options?: { 仅填空槽?: boolean }
): 角色数据结构 => {
    const next = 同步装备字段(character) as any;
    const candidatesBySlot = new Map<装备槽位, any[]>();
    next.物品列表.forEach((item: any) => {
        if (取文本(item?.类型) === '法宝' && !物品本体是储物容器(item) && !类型是储物(item) && !取文本(item?.当前装备部位)) return;
        获取物品可装备槽位(item).forEach((slot) => {
            if (!candidatesBySlot.has(slot)) candidatesBySlot.set(slot, []);
            candidatesBySlot.get(slot)!.push(item);
        });
    });

    const usedIds = new Set<string>();
    if (options?.仅填空槽) {
        装备槽位列表.forEach((slot) => {
            const equipped = 查找物品(next.物品列表, next.装备[slot]);
            const ref = equipped ? 取物品引用(equipped) : '';
            if (ref) usedIds.add(ref);
        });
    }

    装备槽位列表.forEach((slot) => {
        if (options?.仅填空槽 && 取文本(next.装备[slot]) && next.装备[slot] !== '无') return;
        const candidates = (candidatesBySlot.get(slot) || [])
            .filter((item) => !usedIds.has(取物品引用(item)))
            .sort((a, b) => 计算装备评分(b) - 计算装备评分(a));
        const best = candidates[0];
        next.装备[slot] = best ? 取物品引用(best) : '无';
        if (best) usedIds.add(取物品引用(best));
    });

    return 同步装备字段(next);
};

const 槽位展示名称映射: Record<string, string> = {
    胸部: '上装',
    腿部: '下装',
    足部: '鞋履',
    手部: '护手',
    背部: '背负',
    腰部: '腰间',
    饰品: '佩饰',
    储物: '随身储物'
};
export const 获取装备槽位标签 = (slot?: string): string => (slot && 槽位展示名称映射[slot]) || slot || '装备栏';
export const 是武器槽位 = (slot?: 装备槽位): boolean => Boolean(slot && 武器槽位集合.has(slot));
export const 是防具槽位 = (slot?: 装备槽位): boolean => Boolean(slot && 防具槽位集合.has(slot));
