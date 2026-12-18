import {
    normalizeNpcNameKey,
    isMultilingualNpcName,
    isNpcNameFormatValid,
    hasNpcNamePollution,
    是否疑似组织名称,
    NPC代称身份词列表 as NPC占位身份词列表,
    NPC代称外观词列表 as NPC占位外观词列表
} from '../../utils/npcName';
import { 是否含姓名叙事污染 } from '../../utils/dialogueSpeakerGuard';
import { 清洗身份混合分隔 } from '../../utils/identityText';
import { 是否仅闻名NPC } from '../../models/social';
import { 角色数据结构, 环境信息结构, 装备槽位 } from '../../types';
import type { 背景开局货币 } from '../../types';
import { normalizeCanonicalGameTime, 环境时间转标准串, 结构化时间转标准串 } from './timeUtils';
import { 压缩图片资源字段, 图片资源记录含可恢复地址 } from '../../utils/imageAssets';
import { 同步装备字段, 自动装备最佳装备 } from '../../utils/equipmentActions';
import { 规范化消耗品使用效果 } from '../../utils/itemEffects';
import { 归一化六维到境界预算 } from '../../utils/attributeBudget';
import { 姓名含已知中文姓氏 } from '../../utils/chineseName';
import { 构建默认技艺 } from '../../utils/skillDefaults';
import { 获取题材模式配置, 题材是否仙侠 } from '../../utils/topicModeProfiles';
import { 计算功法数值明细, 规范化功法装配, 纠正功法标准类型, 规范化功法境界要求 } from '../../utils/cultivationSystem';
import { 是否储物扩容物品, 物品本体是储物容器, 清理误生成的储物扩容词条, 规范化储物扩容物品, 同步角色储物负重上限, 重算背包物品负重 } from '../../utils/storageCarry';
import { 状态效果是死亡判定 } from '../../utils/npcDeathGuard';
import { 合并子宫档案值, 标准化子宫档案值 } from '../../utils/reproduction';
import { 补齐自动丹药预设, 古风丹药预设名称集合, 生存补给预设名称集合 } from '../../utils/autoConsumables';
import type { ModeRuntimeProfile, 题材模式类型, ExpandedCurrencySystem } from '../../models/system';
import type { 功法类型 } from '../../models/kungfu';
import { 获取展开货币系统 } from '../../utils/apiConfig';
import { 获取境界配置, 合并存档境界母板配置, 规范化境界显示文本 as 规范化境界显示文本共享, 获取境界层级, 获取境界名称列表 } from '../../utils/realmConfig';
import { 确保角色金钱BaseAmount, 规范化角色金钱, 题材货币字段别名, 底层总值转角色金钱, 计算角色货币底层总值 } from '../../utils/currencyDisplay';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import type { 境界配置 } from '../../utils/realmConfig';
import { NPC调试日志已启用 } from '../../utils/debugFlags';
import { 整理NPC简介文本 } from '../../utils/npcBioText';
import { 夹紧百分比数值, 归一化ASD权重, 按原型校准亲密边界档案, 构建默认亲密边界档案 } from '../../utils/intimacyBoundary';

const 深拷贝 = <T,>(data: T): T => JSON.parse(JSON.stringify(data)) as T;

const 武侠装备模板 = {
    头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无',
    腿部: '无', 手部: '无', 足部: '无',
    主武器: '无', 副武器: '无', 暗器: '无',
    背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
};
const 仙侠装备模板 = {
    头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无',
    腿部: '无', 手部: '无', 足部: '无',
    主武器: '无', 副武器: '无', 暗器: '无',
    背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
};
const 现代装备模板 = {
    头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无',
    腿部: '无', 手部: '无', 足部: '无',
    主武器: '无', 副武器: '无', 暗器: '无',
    背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
};
const 末世装备模板 = {
    头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无',
    腿部: '无', 手部: '无', 足部: '无',
    主武器: '无', 副武器: '无', 暗器: '无',
    背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
};
const 奇幻装备模板 = {
    头部: '无', 胸部: '无', 盔甲: '无', 内衬: '无',
    腿部: '无', 手部: '无', 足部: '无',
    主武器: '无', 副武器: '无', 暗器: '无',
    背部: '无', 腰部: '无', 饰品: '无', 储物: '无', 坐骑: '无'
};
const 武侠金钱模板 = { 金元宝: 0, 银子: 0, 铜钱: 0 };
const 仙侠金钱模板 = { 灵石: 0, 灵玉: 0 };
const 现代金钱模板 = { 现金: 0, 存款: 0 };
const 末世金钱模板 = { 通用点数: 0, 稀缺物资: 0 };
const 奇幻金钱模板 = { 金币: 0, 银币: 0, 铜币: 0 };

const 题材组默认定制 = (mode: 题材模式类型): {
    equipment: Record<string, string>;
    currency: Record<string, number>;
    resourceTypes: string[];
    attributeBias: Record<string, RegExp>;
    kungfuTypes: string[];
} => {
    const group = 获取题材模式配置(mode).group;
    if (group === 'apocalypse') return {
        equipment: 末世装备模板,
        currency: 末世金钱模板,
        resourceTypes: ['体力', '精力', '气血', '弹药', '燃料'],
        kungfuTypes: ['射击', '格斗', '战术', '生存', '被动', '驾驶', '工程', '医疗', '侦查'],
        attributeBias: {
            力量: /枪|炮|锤|重|壮|魁|格斗|猛|护卫|领袖/,
            敏捷: /侦查|狙击|潜行|刺客|快|斥候|盗|偷|斥候|游走/,
            体质: /盾|甲|体|横练|防暴|卫|肉盾|坚韧/,
            根骨: /医|丹|药|生化|研究|耐力|药剂/,
            悟性: /书|谋|师|技术|智|指挥|分析/,
            福源: /领袖|指挥官|幸运|女巫|命运/,
        }
    };
    if (group === 'urban_xianxia' || group === 'modern') return {
        equipment: 现代装备模板,
        currency: 现代金钱模板,
        resourceTypes: ['体力', '精力', '理智'],
        kungfuTypes: ['格斗', '射击', '驾驶', '战术', '科技', '医疗', '社交', '潜入', '被动'],
        attributeBias: {
            力量: /枪|格斗|壮|魁|猛|护卫|保镖|打手/,
            敏捷: /侦查|跑|快|盗|偷|灵活|驾驶员|刺客/,
            体质: /盾|甲|体|防暴|卫|保安|医疗/,
            根骨: /医|药|研究|耐力|生化|保健/,
            悟性: /书|谋|师|技术|智|分析|学者|教授/,
            福源: /领导|富|贵|幸运|网红|明星/,
        }
    };
    if (group === 'western_fantasy') return {
        equipment: 奇幻装备模板,
        currency: 奇幻金钱模板,
        resourceTypes: ['魔力', '精力', '体力', '气血'],
        kungfuTypes: ['剑术', '格斗', '魔法', '神术', '射击', '被动', '潜行', '召唤', '炼金'],
        attributeBias: {
            力量: /剑|斧|锤|拳|壮|魁|猛|战士|护卫|骑士/,
            敏捷: /弓|刺|影|盗|斥候|游侠|快|灵活/,
            体质: /盾|甲|体|横练|卫|圣骑|守护|坚韧/,
            根骨: /医|药|僧|德鲁伊|耐力|自然/,
            悟性: /法|魔|咒|术|书|智|学者|奥术/,
            福源: /贵族|幸运|神选|命运|公主|王子/,
        }
    };
    if (group === 'infinite') return {
        equipment: 现代装备模板,
        currency: 现代金钱模板,
        resourceTypes: ['精神力', '体力', '积分'],
        kungfuTypes: ['格斗', '射击', '异能', '科技', '血统', '魔法', '被动', '侦查', '强化'],
        attributeBias: {
            力量: /枪|拳|壮|格斗|猛|战士|近战/,
            敏捷: /侦查|潜行|刺客|快|斥候|狙击|盗/,
            体质: /盾|甲|体|卫|肉盾|坚韧/,
            根骨: /医|药|研究|耐力|血族|恢复/,
            悟性: /书|谋|智|分析|学者|技术/,
            福源: /幸运|命运|轮回|主角|天赋/,
        }
    };
    if (group === 'xianxia') return {
        equipment: 仙侠装备模板,
        currency: 仙侠金钱模板,
        resourceTypes: ['灵力', '神识', '法力', '气血'],
        kungfuTypes: ['剑诀', '法诀', '术法', '神通', '遁法', '阵诀', '被动', '内功', '轻功'],
        attributeBias: {
            力量: /剑|刀|斧|锤|拳|力|壮|魁|猛|体修|护卫/,
            敏捷: /剑|刺|影|盗|飞剑|遁法|身法|步|快|灵活/,
            体质: /盾|甲|体|横练|金刚|护法|卫|灵甲/,
            根骨: /内功|根骨|道|僧|医|丹|长老|宗|灵根/,
            悟性: /书|谋|师|医|丹|阵|符|术|智|悟性/,
            福源: /贵|小姐|公子|少主|圣女|机缘|祥|幸运/,
        }
    };
    return {
        equipment: 武侠装备模板,
        currency: 武侠金钱模板,
        resourceTypes: ['内力', '精力', '气血'],
        kungfuTypes: ['内功', '外功', '轻功', '绝技', '被动'],
        attributeBias: {
            力量: /刀|斧|锤|拳|力|壮|魁|猛|护卫|镖/,
            敏捷: /剑|刺|影|盗|弓|暗器|轻功|斥候|快/,
            体质: /盾|甲|僧|体|横练|护法|壮|卫/,
            根骨: /内功|根骨|道|僧|医|丹|长老|宗/,
            悟性: /书|谋|师|医|丹|阵|符|术|智|谋士/,
            福源: /贵|小姐|公子|少主|圣女|机缘|祥|幸运/,
        }
    };
};

const 角色身体部位列表 = ['头部', '胸部', '腹部', '左手', '右手', '左腿', '右腿'] as const;
const 默认背景模板 = {
    名称: '',
    描述: '',
    效果: ''
};

let _当前题材模式: 题材模式类型 = '武侠';
let _当前运行时配置: ModeRuntimeProfile | null = null;
let _当前境界配置: 境界配置 | undefined = undefined;
let _当前题材默认值: ReturnType<typeof 题材组默认定制> = 题材组默认定制('武侠');

export const 获取当前境界配置 = (): 境界配置 | undefined => _当前境界配置;

const 合并运行时覆写 = (
    base: ReturnType<typeof 题材组默认定制>,
    profile: ModeRuntimeProfile | null
): ReturnType<typeof 题材组默认定制> => {
    const ab = profile?.ability;
    const it = profile?.items;
    const op = profile?.opening;
    return {
        equipment: op?.defaultEquipment ?? base.equipment,
        currency: op?.defaultCurrency ?? base.currency,
        resourceTypes: it?.resourceTypes ?? base.resourceTypes,
        kungfuTypes: ab?.kungfuTypes ?? base.kungfuTypes,
        attributeBias: base.attributeBias,
    };
};

export const 设置默认技艺运行时配置 = (mode: 题材模式类型, runtimeProfile?: ModeRuntimeProfile | null, realmPrompt?: string | null) => {
    _当前题材模式 = mode;
    _当前运行时配置 = runtimeProfile ?? null;
    // 存档母板自定义标签（可多于 26 个）合并进来，NPC 回退守卫与层级
    // 查询按自定义标签的锚点判断，不再只认题材默认名。
    _当前境界配置 = 合并存档境界母板配置(获取境界配置(mode, runtimeProfile), realmPrompt);
    _当前题材默认值 = 合并运行时覆写(题材组默认定制(mode), _当前运行时配置);
};

const 当前题材默认值 = (): ReturnType<typeof 题材组默认定制> => _当前题材默认值;
const 规范化货币数值 = (value: unknown): number => {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.floor(n));
};
type 货币层级键 = '上层货币' | '中层货币' | '底层货币';
type 货币类型信息 = {
    原始类型: string;
    分类名: string;
    货币键: 货币层级键 | null;
};
type 背景货币展开结果 = {
    名称: string;
    数量: number;
    描述: string;
    类型?: string;
    货币键?: 货币层级键;
};
const 获取当前货币层级名称 = (): Record<货币层级键, string> => {
    const tiers = _当前运行时配置?.economy?.currencyTiers;
    const currency = 当前题材默认值().currency || {};
    const keys = Object.keys(currency);
    return {
        上层货币: 规范化文本(tiers?.upperName) || (keys.length >= 3 ? keys[0] : '') || '上层货币',
        中层货币: 规范化文本(tiers?.middleName) || (keys.length >= 3 ? keys[1] : '') || '中层货币',
        底层货币: 规范化文本(tiers?.lowerName) || (keys.length >= 3 ? keys[2] : '') || '底层货币'
    };
};
const 解析货币类型信息 = (itemType: unknown): 货币类型信息 | null => {
    const type = 规范化文本(itemType);
    if (!type.startsWith('货币:')) return null;
    const rawKey = type.slice(3).trim();
    if (!rawKey) return null;
    let 货币键: 货币层级键 | null = null;
    if (rawKey === '上层货币' || rawKey === '中层货币' || rawKey === '底层货币') 货币键 = rawKey;
    else if (rawKey === '上层' || rawKey === '高级' || rawKey === '高阶') 货币键 = '上层货币';
    else if (rawKey === '中层' || rawKey === '中级' || rawKey === '中阶') 货币键 = '中层货币';
    else if (rawKey === '底层' || rawKey === '下层' || rawKey === '低级' || rawKey === '低阶') 货币键 = '底层货币';
    if (!货币键) {
        const 货币层级名 = 获取当前货币层级名称();
        if (rawKey === 规范化文本(货币层级名.上层货币)) 货币键 = '上层货币';
        else if (rawKey === 规范化文本(货币层级名.中层货币)) 货币键 = '中层货币';
        else if (rawKey === 规范化文本(货币层级名.底层货币)) 货币键 = '底层货币';
        else if (rawKey === '灵石' || rawKey === '灵晶' || rawKey === '仙石') 货币键 = '底层货币';
        else if (rawKey === '金币' || rawKey === '金元宝' || rawKey === '金币') 货币键 = '上层货币';
        else if (rawKey === '银币' || rawKey === '银子' || rawKey === '银两') 货币键 = '中层货币';
        else if (rawKey === '铜币' || rawKey === '铜钱' || rawKey === '文') 货币键 = '底层货币';
    }
    return {
        原始类型: type,
        分类名: rawKey,
        货币键,
    };
};
const 构建零值货币模板 = (currency: Record<string, number> = {}) => (
    Object.fromEntries(Object.keys(currency).map((key) => [key, 0])) as Record<string, number>
);
const 是否货币类型物品 = (itemType: unknown): boolean => 解析货币类型信息(itemType) != null;
const 展开背景货币代理物品 = (itemName: string, itemType?: unknown, mode?: unknown): 背景货币展开结果[] | null => {
    const name = 规范化文本(itemName);
    if (!name) return null;
    const group = 获取题材模式配置(mode).group;
    const 货币层级名 = 获取当前货币层级名称();
    const typedCurrency = 解析货币类型信息(itemType);
    if (typedCurrency?.货币键) {
        return [{
            名称: 货币层级名[typedCurrency.货币键],
            数量: 1,
            描述: '可直接流通的货币。',
            类型: 规范化文本(itemType) || undefined,
            货币键: typedCurrency.货币键
        }];
    }
    if (name === '盘缠') {
        const key = group === 'modern' || group === 'infinite' || group === 'apocalypse' ? '底层货币' : '中层货币';
        return [{ 名称: 货币层级名[key], 数量: 10, 描述: '可直接支配的出行用度。', 货币键: key }];
    }
    if (name === '零钱盒') {
        return [{ 名称: 货币层级名.底层货币, 数量: 50, 描述: '拆零找用的零散现款。', 货币键: '底层货币' }];
    }
    return null;
};
const 构建背景货币实体物品 = (entry: 背景货币展开结果) => ({
    ID: `bg_currency_${entry.名称}`,
    名称: entry.名称,
    数量: entry.数量,
    描述: entry.描述,
    类型: entry.类型 || '货币',
    品质: '凡品',
    重量: entry.货币键 === '底层货币' ? 0.005 : entry.货币键 === '中层货币' ? 0.02 : 0.01,
    堆叠数量: entry.数量,
    是否可堆叠: true,
    最大堆叠: 999999,
    当前耐久: 1,
    最大耐久: 1,
    价值: entry.货币键 === '上层货币' ? 10000 : entry.货币键 === '中层货币' ? 100 : 1,
    词条列表: [],
} as any);
const 货币层级旧别名: Record<货币层级键, string> = {
    上层货币: '金元宝',
    中层货币: '银子',
    底层货币: '铜钱'
};

/** 单个金钱字段 → 所属三层货币层级；非金钱记账字段返回 null。 */
const 金钱字段所属层级 = (field: string): 货币层级键 | null => {
    if (field === '上层货币' || field === '中层货币' || field === '底层货币') return field;
    if (field === '金元宝') return '上层货币';
    if (field === '银子') return '中层货币';
    if (field === '铜钱') return '底层货币';
    for (const [tier, aliases] of Object.entries(题材货币字段别名)) {
        if ((aliases as string[]).includes(field)) return tier as 货币层级键;
    }
    return null;
};

/**
 * 提取本回合 AI 命令触碰过的 `角色.金钱.*` 记账字段名。
 * 整对象 `set 角色.金钱 = {...}` 时收集 value 对象里出现过的字段。
 */
export const 提取金钱命令字段 = (commands: unknown): Set<string> => {
    const touched = new Set<string>();
    if (!Array.isArray(commands)) return touched;
    commands.forEach((cmd: any) => {
        const action = cmd?.action || 'set';
        if (action !== 'set' && action !== 'add' && action !== 'sub') return;
        if (typeof cmd?.key !== 'string') return;
        const normalizedKey = normalizeStateCommandKey(cmd.key);
        const 单字段匹配 = normalizedKey.match(/^gameState\.角色\.金钱\.([^.[\]]+)$/);
        if (单字段匹配) {
            const field = 单字段匹配[1].trim();
            if (field && field !== '货币桶') touched.add(field);
            return;
        }
        if (normalizedKey === 'gameState.角色.金钱'
            && cmd?.value && typeof cmd.value === 'object' && !Array.isArray(cmd.value)) {
            Object.keys(cmd.value).forEach((field) => {
                if (field !== '货币桶') touched.add(field);
            });
        }
    });
    return touched;
};

/**
 * 金钱命令写穿透同步：
 * 变量提示词要求 AI 用旧别名（金元宝/银子/铜钱/题材别名）和 baseAmount 记账，
 * 但归一化读取与左栏/变量面板显示都优先认三层货币字段。AI 只写别名时，陈旧的
 * 三层字段会在随后的金钱归一化里反向覆盖刚写入的值——玩家反馈的
 * 「只有 baseAmount 生效、银子被吞回旧值」就是这里来的。
 * 因此在命令应用后、归一化前，以 AI 本回合写过的字段为权威互相同步：
 * 写别名/层级 → 层级为权威并重算 baseAmount；只写 baseAmount → 分解为三层。
 */
export const 同步金钱命令写入 = (role: any, touchedFields: Set<string>): any => {
    if (!role || typeof role !== 'object') return role;
    const money = role.金钱;
    if (!money || typeof money !== 'object') return role;
    const touchedTiers = new Set<货币层级键>();
    let touchedBaseAmount = false;
    touchedFields.forEach((field) => {
        if (field === 'baseAmount') {
            touchedBaseAmount = true;
            return;
        }
        const tier = 金钱字段所属层级(field);
        if (tier) touchedTiers.add(tier);
    });
    if (touchedTiers.size === 0 && !touchedBaseAmount) return role;

    const profile = _当前运行时配置;
    const mode = (profile?.economy?.currencyDisplayMode as any) || undefined;
    const next: Record<string, unknown> = { ...money };

    // 把存档中已存在的题材货币别名字段（灵石/现金/存款/银两等）对齐到所属层级现值。
    // 只覆盖已存在的字段、不新增键；否则归一化虽优先读三层，但残留旧别名仍是矛盾数据，
    // 手动删层字段或后续按别名读数时会复活旧值。
    const 同步已存在题材别名 = () => {
        (['上层货币', '中层货币', '底层货币'] as 货币层级键[]).forEach((tier) => {
            const tierValue = Number(next[tier]);
            if (!Number.isFinite(tierValue)) return;
            (题材货币字段别名[tier] || []).forEach((alias) => {
                if (Object.prototype.hasOwnProperty.call(next, alias)) {
                    next[alias] = Math.max(0, Math.trunc(tierValue));
                }
            });
        });
    };

    if (touchedTiers.size > 0) {
        touchedTiers.forEach((tier) => {
            const legacyAlias = 货币层级旧别名[tier];
            let value: number | null = null;
            // AI 本回合写过的别名优先（旧别名在前、题材别名其次），避免陈旧层级字段抢先
            const aliasCandidates = [legacyAlias, ...(题材货币字段别名[tier] || [])];
            for (const alias of aliasCandidates) {
                if (!touchedFields.has(alias)) continue;
                const aliasValue = Number(next[alias]);
                if (Number.isFinite(aliasValue)) {
                    value = Math.max(0, Math.trunc(aliasValue));
                    break;
                }
            }
            if (value === null && touchedFields.has(tier)) {
                const directValue = Number(next[tier]);
                if (Number.isFinite(directValue)) value = Math.max(0, Math.trunc(directValue));
            }
            if (value === null) return;
            next[tier] = value;
            next[legacyAlias] = value;
        });
        next.baseAmount = 计算角色货币底层总值(next as any, profile, mode);
        同步已存在题材别名();
    } else if (touchedBaseAmount) {
        const baseValue = Number(next.baseAmount);
        if (!Number.isFinite(baseValue)) return role;
        const total = Math.max(0, Math.trunc(baseValue));
        const 分解 = 底层总值转角色金钱(total, profile, mode);
        next.上层货币 = 分解.上层货币;
        next.中层货币 = 分解.中层货币;
        next.底层货币 = 分解.底层货币;
        next.金元宝 = 分解.金元宝;
        next.银子 = 分解.银子;
        next.铜钱 = 分解.铜钱;
        next.baseAmount = total;
        同步已存在题材别名();
    }
    return { ...role, 金钱: next };
};

export const 从物品列表汇总角色货币 = (items: any[], fallbackMoney: Record<string, number>) => {
    const tierLabels = 获取当前货币层级名称();
    const totals = new Map<string, number>();
    const tiers = Object.keys(题材货币字段别名) as 货币层级键[];
    for (const item of items) {
        const name = 规范化文本(item?.名称);
        const type = 解析货币类型信息(item?.类型);
        const tier = type?.货币键 || tiers.find((key) => name === key || name === tierLabels[key] || 题材货币字段别名[key].includes(name));
        const key = tier || (type || item?.类型 === '货币' || Object.hasOwn(fallbackMoney || {}, name) ? name : '');
        if (!key || key === 'baseAmount' || key === '货币桶') continue;
        const count = Math.max(0, 规范化整数(item?.堆叠数量 ?? item?.数量, 1));
        totals.set(key, (totals.get(key) || 0) + count);
        // 同一题材可并列使用灵石、铜钱等名字；只回填物品真实使用的币名。
        if (tier && name !== tier && Object.hasOwn(fallbackMoney || {}, name)) {
            totals.set(name, (totals.get(name) || 0) + count);
        }
    }
    const next: Record<string, number> = { ...fallbackMoney, ...规范化角色金钱(fallbackMoney) };
    for (const [key, count] of totals) {
        next[key] = count;
        if (!tiers.includes(key as 货币层级键)) continue;
        const tier = key as 货币层级键;
        next[货币层级旧别名[tier]] = count;
        delete next.baseAmount;
    }
    return 确保角色金钱BaseAmount(next, _当前运行时配置, _当前运行时配置?.economy?.currencyDisplayMode as any);
};
const 规范化数值 = (value: unknown, fallback = 0): number => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
};
const 规范化整数 = (value: unknown, fallback = 0): number => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const 规范化文本 = (value: unknown, fallback = ''): string => (
    typeof value === 'string' ? value.trim() : fallback
);
const 角色疑似现代或末日题材 = (role: any): boolean => {
    const text = [role?.外貌, role?.性格, role?.称号, role?.出身背景?.描述, role?.出身背景?.效果]
        .map((value) => 规范化文本(value))
        .join(' ');
    return /现代|都市|末日|丧尸|公司|医院|枪|信用点|现金|营地/u.test(text);
};
const 题材现代化时应移除古风丹药 = (item: any): boolean => {
    const text = [item?.名称, item?.描述, item?.类型]
        .map((value) => 规范化文本(value))
        .join(' ');
    return /丹|灵药|辟谷|回气|凝元|破境|药瓶|瓷瓶/u.test(text);
};

type 玩家BUFF规范化选项 = {
    当前时间?: unknown;
    事件文本?: string;
    启用饱腹口渴系统?: boolean;
    题材模式?: unknown;
    /** 仅开局首轮初始化使用：装备槽位引用缺失物品时补建一条最小可用物品，而不是清成「无」。 */
    补建缺失装备引用?: boolean;
};

const 读取BUFF规范化当前时间 = (value: unknown): string => {
    if (typeof value === 'string') return normalizeCanonicalGameTime(value) || '';
    return 环境时间转标准串(value) || 结构化时间转标准串(value) || '';
};

const 比较标准游戏时间 = (left: string, right: string): number | null => {
    const l = normalizeCanonicalGameTime(left);
    const r = normalizeCanonicalGameTime(right);
    if (!l || !r) return null;
    const lp = l.split(':').map((part) => Number(part));
    const rp = r.split(':').map((part) => Number(part));
    for (let i = 0; i < Math.min(lp.length, rp.length); i += 1) {
        if (lp[i] !== rp[i]) return lp[i] - rp[i];
    }
    return 0;
};

const BUFF无实际效果正则 = /^(?:无|暂无|无效果|没有效果|未生效|待定|不详|未知|无明显效果|仅剧情描述|仅氛围描述|状态描述)$/;
const BUFF事件型结束时间正则 = /(?:本次|此次|当前|本场|本轮|本段|这次).{0,12}(?:结束|完毕|完成|收尾|散会|事毕|告一段落)|(?:议事|会议|会盟|商议|商讨|谈判|战斗|比试|切磋|审讯|问询|仪式|法会|试炼|巡查).{0,10}(?:结束|完毕|完成|收尾|散会|事毕|告一段落)/;
const BUFF事件已结束事实正则 = /(?:议事|会议|会盟|商议|商讨|谈判|战斗|比试|切磋|审讯|问询|仪式|法会|试炼|巡查).{0,24}(?:结束|完毕|完成|收尾|散会|事毕|告一段落|散去|离开|走出|退出)|(?:结束|完毕|完成|收尾|散会|事毕|告一段落|散去|离开|走出|退出).{0,24}(?:议事|会议|会盟|商议|商讨|谈判|战斗|比试|切磋|审讯|问询|仪式|法会|试炼|巡查)/;

const 标准化玩家BUFF列表 = (raw: any, options?: 玩家BUFF规范化选项): any[] => {
    const currentTime = 读取BUFF规范化当前时间(options?.当前时间);
    const eventText = typeof options?.事件文本 === 'string' ? options.事件文本 : '';
    const source = Array.isArray(raw) ? raw : [];
    return source
        .map((item: any, idx: number) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            const 名称 = typeof item?.名称 === 'string' ? item.名称.trim() : '';
            const 描述 = typeof item?.描述 === 'string' ? item.描述.trim() : '';
            const 效果 = typeof item?.效果 === 'string' ? item.效果.trim() : '';
            const rawEnd = typeof item?.结束时间 === 'string' ? item.结束时间.trim() : '';
            const canonicalEnd = normalizeCanonicalGameTime(rawEnd);
            const 结束时间 = rawEnd ? (canonicalEnd || rawEnd) : '';
            if (!名称 && !描述 && !效果 && !结束时间) return null;
            if (!效果 || BUFF无实际效果正则.test(效果)) return null;
            if (canonicalEnd && currentTime) {
                const compare = 比较标准游戏时间(canonicalEnd, currentTime);
                if (compare !== null && compare <= 0) return null;
            }
            if (!canonicalEnd && 结束时间 && BUFF事件型结束时间正则.test(结束时间) && BUFF事件已结束事实正则.test(eventText)) {
                return null;
            }
            return {
                索引: idx,
                名称,
                描述,
                效果,
                结束时间
            };
        })
        .filter(Boolean)
        .slice(-2)
        .map((item: any, idx: number) => ({ ...item, 索引: idx }));
};
const 未命名物品正则 = /^(未命名|未知物品|未知|无名|杂物|物品|\?+|n\/a)$/i;
const 秘籍残卷正则 = /残卷|残篇|残本|残页|残章/;
const 任务唯一道具正则 = /任务|主线|支线|剧情|信物|令牌|手令|调兵令|密令|密函|钥匙|契约|凭证|腰牌|玉佩|印信|地图|残图/;
const 无限流支线剧情资源正则 = /^[DCBAS]级支线剧情(?:凭证|卷轴|权限|结晶|碎片)?$/i;
const 规范化非负数 = (value: unknown, fallback = 0): number => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, n);
};
const 取首个有效文本片段 = (...values: unknown[]): string => {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return '';
};
const 默认角色技艺 = () => 构建默认技艺(_当前题材模式, _当前运行时配置);

const 规范化境界显示文本 = (value: unknown, fallback = ''): string =>
    规范化境界显示文本共享(value, fallback, _当前境界配置);

const 标准化角色技艺 = (raw: any): Array<{ 名称: string; 等级: string; 熟练度: number; 描述: string }> => {
    const source = Array.isArray(raw) ? raw : [];
    const byName = new Map<string, { 名称: string; 等级: string; 熟练度: number; 描述: string }>();
    source.forEach((item: any) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const 名称 = 规范化文本(item?.名称);
        if (!名称) return;
        byName.set(名称, {
            名称,
            等级: 规范化文本(item?.等级, '未入门') || '未入门',
            熟练度: Math.max(0, Math.min(100, 规范化数值(item?.熟练度, 0))),
            描述: 规范化文本(item?.描述, '尚未形成稳定技艺。') || '尚未形成稳定技艺。'
        });
    });
    默认角色技艺().forEach((item) => {
        if (!byName.has(item.名称)) byName.set(item.名称, { ...item });
    });
    return Array.from(byName.values());
};

const 标准化天赋列表 = (raw: any): Array<{ 名称: string; 描述: string; 效果: string; 叙事约束?: string; 隐藏?: boolean }> => {
    if (!Array.isArray(raw)) return [];
    const byKey = new Map<string, { 名称: string; 描述: string; 效果: string; 叙事约束?: string; 隐藏?: boolean }>();
    raw.forEach((item: any) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const 名称 = 规范化文本(item?.名称);
        const 描述 = 规范化文本(item?.描述);
        const 效果 = 规范化文本(item?.效果);
        const 叙事约束 = 规范化文本(item?.叙事约束);
        if (!名称 && !描述 && !效果) return;
        const key = 名称 || `${描述}|${效果}`;
        const existing = byKey.get(key);
        const 隐藏 = item?.隐藏 === true || existing?.隐藏 === true ? true : undefined;
        byKey.set(key, {
            名称: 名称 || existing?.名称 || '',
            描述: 取更优文本(描述, existing?.描述 || '') || '',
            效果: 取更优文本(效果, existing?.效果 || '') || '',
            叙事约束: 叙事约束 || existing?.叙事约束 || undefined,
            ...(隐藏 ? { 隐藏: true } : {})
        });
    });
    return Array.from(byKey.values());
};

const 标准化背景物品列表 = (rawItems: unknown): { 名称: string; 数量?: number; 描述?: string; 类型?: string; }[] | undefined => {
    if (!Array.isArray(rawItems)) return undefined;
    const items = rawItems
        .map((item: any) => {
            if (!item || typeof item !== 'object') {
                const name = 规范化文本(item);
                return name ? { 名称: name } : null;
            }
            const name = 规范化文本(item?.名称);
            if (!name) return null;
            return {
                名称: name,
                数量: typeof item?.数量 === 'number' && item.数量 > 0 ? item.数量 : undefined,
                描述: 规范化文本(item?.描述) || undefined,
                类型: 规范化文本(item?.类型) || undefined,
            };
        })
        .filter(Boolean) as { 名称: string; 数量?: number; 描述?: string; 类型?: string; }[];
    return items.length > 0 ? items : undefined;
};

const 标准化背景货币列表 = (rawItems: unknown): 背景开局货币[] | undefined => {
    if (!Array.isArray(rawItems)) return undefined;
    const items = rawItems
        .map((item: any) => {
            if (!item || typeof item !== 'object') {
                const name = 规范化文本(item);
                return name ? { 名称: name } : null;
            }
            const name = 规范化文本(item?.名称);
            if (!name) return null;
            const min = 规范化货币数值(item?.最小数量);
            const max = 规范化货币数值(item?.最大数量);
            return {
                名称: name,
                数量: typeof item?.数量 === 'number' && item.数量 > 0 ? item.数量 : undefined,
                最小数量: min > 0 ? min : undefined,
                最大数量: max > 0 ? max : undefined,
                描述: 规范化文本(item?.描述) || undefined,
                类型: 规范化文本(item?.类型) || undefined,
            };
        })
        .filter(Boolean) as 背景开局货币[];
    return items.length > 0 ? items : undefined;
};

const 标准化出身背景 = (raw: any, fallback = 默认背景模板): { 名称: string; 描述: string; 效果: string; 初始物品?: { 名称: string; 数量?: number; 描述?: string; 类型?: string; }[]; 可选初始物品?: { 名称: string; 数量?: number; 描述?: string; 类型?: string; }[]; 开局货币?: 背景开局货币[]; 自带天赋?: string[] } => {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const 初始物品 = 标准化背景物品列表(source?.初始物品);
    const 可选初始物品 = 标准化背景物品列表(source?.可选初始物品);
    const 开局货币 = 标准化背景货币列表(source?.开局货币);
    const 自带天赋 = Array.isArray(source?.自带天赋)
        ? source.自带天赋.map((name: unknown) => 规范化文本(name)).filter(Boolean)
        : undefined;
    return {
        名称: 规范化文本(source?.名称, fallback.名称),
        描述: 规范化文本(source?.描述, fallback.描述),
        效果: 规范化文本(source?.效果, fallback.效果),
        ...(初始物品 && 初始物品.length > 0 ? { 初始物品 } : {}),
        ...(可选初始物品 && 可选初始物品.length > 0 ? { 可选初始物品 } : {}),
        ...(开局货币 && 开局货币.length > 0 ? { 开局货币 } : {}),
        ...(自带天赋 && 自带天赋.length > 0 ? { 自带天赋 } : {})
    };
};

const 技艺等级由熟练度 = (value: number): string => {
    if (value <= 0) return '未入门';
    if (value < 25) return '入门';
    if (value < 45) return '初窥';
    if (value < 65) return '小成';
    if (value < 85) return '大成';
    return '登堂';
};

const 稳定哈希 = (text: string): number => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

const 稳定区间整数 = (seed: string, min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (hi <= lo) return lo;
    return lo + (稳定哈希(seed) % (hi - lo + 1));
};

const 计算背景开局货币数量 = (entry: 背景开局货币, seed: string): number => {
    if (typeof entry.数量 === 'number' && entry.数量 > 0) return Math.floor(entry.数量);
    const hasMin = typeof entry.最小数量 === 'number' && Number.isFinite(entry.最小数量) && entry.最小数量 >= 0;
    const hasMax = typeof entry.最大数量 === 'number' && Number.isFinite(entry.最大数量) && entry.最大数量 >= 0;
    const min = 规范化货币数值(entry.最小数量);
    const max = 规范化货币数值(entry.最大数量);
    if (hasMin || hasMax) {
        const lo = hasMin ? min : max;
        const hi = hasMax ? max : min;
        return 稳定区间整数(seed, lo, hi);
    }
    return 1;
};

const 构建背景开局货币物品 = (entry: 背景开局货币, params: { seed: string }): any[] => {
    const name = 规范化文本(entry?.名称);
    if (!name) return [];
    const type = 规范化文本(entry?.类型);
    const count = 计算背景开局货币数量(entry, `${params.seed}|${name}|${type}`);
    return [构建背景货币实体物品({
        名称: name,
        数量: count,
        描述: 规范化文本(entry?.描述) || '背景明确派发的开局货币。',
        类型: type || '货币'
    })];
};

const 技艺关键词表: Record<string, string[]> = {
    医术: ['医', '药', '治', '伤', '救', '郎中', '大夫', '药师', '药铺', '医馆', '疗伤'],
    炼器: ['铁', '锻', '匠', '器', '铸', '兵', '剑炉', '铁铺', '铸造', '打铁'],
    炼丹: ['丹', '炉', '药师', '炼丹', '丹房', '丹炉', '灵药', '药堂'],
    阵法: ['阵', '军阵', '布阵', '风水', '奇门', '术数', '玄门'],
    符箓: ['符', '箓', '道士', '道门', '镇邪', '符纸', '符师'],
    机关: ['机关', '工', '巧', '墨', '傀儡', '机括', '陷阱', '匠作'],
    采集: ['猎', '山', '林', '野', '采', '农', '樵', '渔', '草药', '山民', '猎户'],
    鉴定: ['鉴', '商', '当铺', '古玩', '宝', '掌柜', '账房', '行商', '拍卖', '珠宝']
};

const 计算技艺信号 = (text: string, skillName: string): number => {
    const keywords = 技艺关键词表[skillName] || [];
    return keywords.reduce((score, keyword) => score + (text.includes(keyword) ? 1 : 0), 0);
};

const 应用出身天赋技艺推断 = (
    技艺列表: Array<{ 名称: string; 等级: string; 熟练度: number; 描述: string }>,
    params: {
        seed: string;
        text: string;
        talents?: Array<{ 名称?: string; 描述?: string; 效果?: string }>;
        background?: { 名称?: string; 描述?: string; 效果?: string };
        major?: boolean;
        ordinaryRandom?: boolean;
        reasonLabel?: string;
    }
) => {
    const combinedText = [
        params.text,
        params.background?.名称,
        params.background?.描述,
        params.background?.效果,
        ...(Array.isArray(params.talents) ? params.talents.flatMap((item) => [item?.名称, item?.描述, item?.效果]) : [])
    ].map((value) => 规范化文本(value)).filter(Boolean).join(' ');
    const isMajor = params.major === true;
    const scored = 技艺列表
        .map((skill, index) => {
            const signal = 计算技艺信号(combinedText, skill.名称);
            const noise = 稳定区间整数(`${params.seed}:${skill.名称}:order`, 0, 99);
            return { skill, index, signal, noise };
        })
        .sort((a, b) => (b.signal - a.signal) || (b.noise - a.noise));
    const positiveSignals = scored.filter(item => item.signal > 0);
    const desiredCount = isMajor
        ? Math.min(4, Math.max(2, positiveSignals.length || 稳定区间整数(`${params.seed}:major-count`, 2, 3)))
        : Math.min(2, Math.max(1, positiveSignals.length || (params.ordinaryRandom === false ? 0 : 稳定区间整数(`${params.seed}:ordinary-count`, 1, 2))));
    const selected = (positiveSignals.length >= desiredCount ? positiveSignals : scored).slice(0, desiredCount);

    selected.forEach(({ skill, signal }) => {
        if (!skill || skill.熟练度 > 0) return;
        const lower = signal > 0 ? (isMajor ? 18 : 8) : (isMajor ? 10 : 4);
        const upper = signal > 0 ? (isMajor ? 55 : 32) : (isMajor ? 28 : 16);
        const bonus = Math.min(12, Math.max(0, signal - 1) * 4);
        const value = Math.max(1, Math.min(100, 稳定区间整数(`${params.seed}:${skill.名称}:value`, lower, upper) + bonus));
        skill.熟练度 = value;
        skill.等级 = 技艺等级由熟练度(value);
        skill.描述 = `${params.reasonLabel || '因天赋与出身经历'}形成的${skill.名称}基础。`;
    });
};
/**
 * 正文协议把物品引用写成《名称》或 <名称>。名称进入状态时去掉这层引用括号：
 * 界面用按钮 / 卡片突出显示物品，书名号不该再出现在背包、装备栏、提示气泡这些地方。
 * 只去「整条名字被一对括号包住」的情况，名字内部的括号保持原样。
 */
const 去除物品名引用括号 = (name: string): string => {
    const trimmed = name.trim();
    const wrapped = /^[《<＜]\s*(.+?)\s*[》>＞]$/u.exec(trimmed);
    return wrapped ? wrapped[1].trim() : trimmed;
};
/** 物品引用是否指向同一件：忽略正文协议加在名字外层的引用括号。 */
const 物品引用名相同 = (left: unknown, right: unknown): boolean => {
    const l = 去除物品名引用括号(规范化文本(left));
    const r = 去除物品名引用括号(规范化文本(right));
    return l !== '' && l === r;
};
const 生成物品名称 = (item: any): string => {
    const rawName = 去除物品名引用括号(规范化文本(item?.名称));
    if (rawName && !未命名物品正则.test(rawName)) return rawName;
    const desc = 规范化文本(item?.描述);
    if (!desc) return '';
    const wrappedMatch = desc.match(/[《「『【“"']([^》」』】”"']{1,24})[》」』】”"']/);
    const base = wrappedMatch?.[1]?.trim()
        || desc
            .split(/[，。；、,.!！?？\n\r]/)
            .map((part) => part.trim())
            .find(Boolean)
        || desc.slice(0, 24).trim();
    if (!base) return '';
    if (item?.类型 === '秘籍' && !/秘籍|残卷|残篇|残本|残页|残章/.test(base)) {
        return `${base}秘籍`;
    }
    return base;
};
const 是否为秘籍残卷 = (item: any): boolean => {
    const text = `${规范化文本(item?.名称)} ${规范化文本(item?.描述)}`;
    return 秘籍残卷正则.test(text);
};
const 是否唯一剧情道具 = (item: any): boolean => {
    if (是否货币类型物品(item?.类型)) return false;
    const type = 规范化文本(item?.类型);
    if (['武器', '防具', '饰品', '消耗品', '材料', '秘籍'].includes(type)) return false;
    const name = 规范化文本(item?.名称);
    if (无限流支线剧情资源正则.test(name)) return false;
    if (item?.类型 === '任务道具') return true;
    if (item?.视觉唯一性 === '唯一' || item?.视觉唯一性 === '主线') return true;
    if (['任务奖励', '支线奖励', '主线奖励', '主线事件'].includes(规范化文本(item?.物品来源类型))) return true;
    return false;
};
const 四舍五入两位 = (value: number): number => Math.round(value * 100) / 100;
const 获取物品检索文本 = (item: any): string => (
    `${规范化文本(item?.名称)} ${规范化文本(item?.描述)} ${规范化文本(item?.视觉描述)}`
);
const 是否小件药品 = (item: any): boolean => {
    if (规范化文本(item?.类型) !== '消耗品') return false;
    const text = 获取物品检索文本(item);
    if (/药箱|药箱子|箱|匣|坛|罐|篓|筐|水囊|葫芦|酒坛|药材包|工具包/.test(text)) return false;
    return /丹|丸|药|散|粉|膏|露|剂|香|避瘴|解毒|疗伤|止血|回气|凝元|破境|辟谷/.test(text);
};
const 是否小件弹药 = (item: any): boolean => {
    const type = 规范化文本(item?.类型);
    if (type && !['消耗品', '材料', '杂物', '杂项'].includes(type)) return false;
    const text = 获取物品检索文本(item);
    if (/弩机|弩身|弓弩|弓|长弓|强弩|床弩|箭筒|箭袋|箭箱|匣|箱/.test(text)) return false;
    return /弩箭|弩矢|箭矢|羽箭|箭簇|箭头|飞针|毒针|银针|袖箭|飞镖|毒镖|暗器/.test(text);
};
const 是否轻便纸符 = (item: any): boolean => {
    const type = 规范化文本(item?.类型);
    if (type && !['消耗品', '任务道具', '杂物', '杂项'].includes(type)) return false;
    const text = 获取物品检索文本(item);
    if (/书册|秘籍|账册|卷宗|整箱|箱|匣/.test(text)) return false;
    return /符纸|纸符|符箓|黄符|信笺|信纸|薄纸|纸条/.test(text);
};
const 是否小件轻物 = (item: any): boolean => (
    是否小件药品(item) || 是否小件弹药(item) || 是否轻便纸符(item)
);
const 估算小件弹药重量 = (item: any): number => {
    const text = 获取物品检索文本(item);
    if (/飞针|毒针|银针/.test(text)) return 0.01;
    if (/箭簇|箭头/.test(text)) return 0.02;
    if (/袖箭|飞镖|毒镖|暗器/.test(text)) return 0.06;
    if (/弩箭|弩矢/.test(text)) return 0.08;
    if (/箭矢|羽箭/.test(text)) return 0.06;
    return 0.06;
};
const 估算轻便纸符重量 = (item: any): number => {
    const text = 获取物品检索文本(item);
    if (/信笺|信纸|纸条|薄纸/.test(text)) return 0.01;
    return 0.03;
};
const 估算小件药品重量 = (item: any): number => {
    const text = 获取物品检索文本(item);
    if (/丹|丸|粒|颗/.test(text)) return 0.05;
    if (/散|粉|香|符/.test(text)) return 0.08;
    if (/膏|露|剂|药液|小瓶|瓷瓶/.test(text)) return 0.12;
    return 0.1;
};
const 估算小件轻物重量 = (item: any): number => {
    if (是否小件药品(item)) return 估算小件药品重量(item);
    if (是否小件弹药(item)) return 估算小件弹药重量(item);
    if (是否轻便纸符(item)) return 估算轻便纸符重量(item);
    return 0.1;
};
const 获取小件轻物重量上限 = (item: any): number => {
    if (是否小件弹药(item)) return 0.15;
    if (是否轻便纸符(item)) return 0.05;
    return 0.2;
};
const 规范化小件轻物堆叠 = (item: any): void => {
    if (!是否小件轻物(item)) return;
    const type = 规范化文本(item?.类型);
    if (!type || type === '杂项' || type === '杂物') item.类型 = '消耗品';
    item.是否可堆叠 = true;
    item.最大堆叠 = Math.max(规范化整数(item?.最大堆叠, 0), 规范化整数(item?.堆叠数量, 1), 20);
};
const 规范化物品重量 = (item: any): number => {
    const rawWeight = 规范化非负数(item?.重量, 0);
    if (!是否小件轻物(item)) return rawWeight;
    const estimated = 估算小件轻物重量(item);
    const maxWeight = 获取小件轻物重量上限(item);
    if (rawWeight <= 0) return estimated;
    return 四舍五入两位(Math.min(rawWeight, Math.max(estimated, maxWeight)));
};

/**
 * 由「装备槽位 + 引用名」派生稳定物品 ID。
 * 引用名相同则每次都得到同一个 ID，避免每次规范化都新建物品导致存档反复抖动。
 */
const 生成装备补建物品ID = (引用: string, slot: string): string => {
    const seed = `${slot}|${引用}`;
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
        hash = (Math.imul(hash, 31) + seed.charCodeAt(index)) | 0;
    }
    return `itm_equip_${(hash >>> 0).toString(36)}`;
};

const 装备引用是编号 = (ref: string): boolean => /^(?:itm_|bg_item_|Item\d+$)/i.test(ref);
const 旧装备补建说明 = /^由「([^」]+)」装备栏引用自动补建（(?:模型未在物品列表写入该装备|旧档)）。?$/u;

const 装备简述 = (名称: string, 类型: string): string => {
    const 布衣 = 名称.match(/^(.+布)(长裤|短裤|衬衣|长衫|短衫|长袍|短褂)$/u);
    if (布衣) return `用${布衣[1]}裁成的${布衣[2]}。`;
    if (类型 === '武器') return '一件随身使用的兵器。';
    if (类型 === '防具') return '一件随身穿戴的装备。';
    return '一件随身装备。';
};

/** 装备类耐久基准：旧档/背景物化留下的 1/1 是占位值，按品质补足可用的耐久上限。 */
const 装备耐久基准: Record<string, number> = {
    凡品: 100, 良品: 120, 精品: 150, 上品: 180, 稀有: 220,
    史诗: 320, 极品: 380, 传说: 500, 神话: 800
};
/** 非货币物品底价（下品灵石）：价值缺失时按品质给一个可寄售的估值，避免 0 灵石。 */
const 物品价值基准: Record<string, number> = {
    凡品: 5, 良品: 12, 精品: 20, 上品: 50, 稀有: 100,
    史诗: 500, 极品: 800, 传说: 2000, 神话: 5000
};

/** 货币碎块按真实残值计价（下品灵石等效）：碎灵石“三块不足半块”却按整块灵石计价是玩家明确反馈的不合理点。 */
const 货币碎块价值规则: Array<{ 正则: RegExp; 价值: number }> = [
    { 正则: /(碎灵石|灵石碎块|灵石碎片|灵石碎)/u, 价值: 0.2 },
    { 正则: /(碎银|碎金|碎铜|银角碎|铜钱碎)/u, 价值: 0.1 }
];

/** 明确损坏语义（残破/半截等；不含可独立成卷的“残卷/残页/残篇”）→ 品质底价折算系数。 */
const 损坏物品底价系数规则: Array<{ 正则: RegExp; 系数: number }> = [
    { 正则: /(碎末|残渣|药渣|碎屑)/u, 系数: 0.1 },
    { 正则: /(残破|残缺|破损|碎裂|断裂|半截|报废)/u, 系数: 0.3 }
];

/** 损坏比价收口用的损坏词与秘籍/任务道具豁免：残卷凑齐可研读，价值可能高于同型完好物，不参与折价。 */
const 损坏比价正则 = /(残破|残缺|破损|碎裂|断裂|半截|报废)/u;
const 损坏比价豁免类型 = new Set(['秘籍', '任务道具']);

/** 背景物化的占位条目：耐久 1/1、价值 0、原类型只是「杂物」，等 AI 具体化条目来承接真实数值。 */
const 是背景占位候选 = (item: any, rawType?: string): boolean => (
    typeof item?.ID === 'string'
    && item.ID.startsWith('bg_item_')
    && ['杂物', '杂项', ''].includes(规范化文本(rawType))
    && 规范化非负数(item?.最大耐久, 0) <= 1
    && 规范化非负数(item?.价值, 0) <= 0
);

/**
 * 占位数值收口：装备类按品质补足耐久，非装备类清掉耐久（残卷/丹药不该显示 1/1），
 * 非货币物品按品质给底价（避免「价值 0 下品灵石」）。
 */
const 补足物品占位数值 = (item: any): void => {
    if (!item || typeof item !== 'object') return;
    const 品质档 = 规范化文本(item.品质);
    const 当前耐久 = 规范化非负数(item.当前耐久, 0);
    const 最大耐久 = 规范化非负数(item.最大耐久, 0);
    // 储物容器挂在腰间、会磨损，和其它可穿戴物件一样补耐久；但它不是防具，不参与护甲槽推断。
    if (['武器', '防具', '饰品', '储物'].includes(规范化文本(item.类型))) {
        if (最大耐久 <= 1) {
            item.最大耐久 = 装备耐久基准[品质档] || 装备耐久基准.凡品;
            item.当前耐久 = item.最大耐久;
        } else {
            item.当前耐久 = 当前耐久 > 0 ? Math.min(当前耐久, 最大耐久) : 最大耐久;
        }
    } else if (最大耐久 <= 1) {
        item.当前耐久 = 0;
        item.最大耐久 = 0;
    }
    if (规范化非负数(item.价值, 0) <= 0 && !是否货币类型物品(item.类型)) {
        const 名称 = 规范化文本(item.名称);
        const 碎块规则 = 货币碎块价值规则.find((规则) => 规则.正则.test(名称));
        if (碎块规则) {
            item.价值 = 碎块规则.价值;
        } else {
            const 底价 = 物品价值基准[品质档] || 物品价值基准.凡品;
            const 损坏规则 = 损坏物品底价系数规则.find((规则) => 规则.正则.test(名称));
            item.价值 = 损坏规则 ? Math.max(0.1, Math.round(底价 * 损坏规则.系数 * 10) / 10) : 底价;
        }
    }
};

/** 损坏物品与同型完好品的比价收口：AI 给的残破品单价若不低于剥掉损坏词后的完好品，压到完好品的三成。
 *  玩家反馈案例：残破雷光符 18 灵石 > 完整雷光符 5 灵石。只兜底明显倒挂，不动正常的损坏品估值。 */
const 收口损坏物品比价 = (items: any[]): void => {
    if (!Array.isArray(items) || items.length < 2) return;
    const 完好单价 = new Map<string, number>();
    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const 名称 = 规范化文本(item.名称);
        if (!名称 || 损坏比价正则.test(名称) || 损坏比价豁免类型.has(规范化文本(item.类型)) || 是否货币类型物品(item.类型)) continue;
        const 价值 = 规范化非负数(item.价值, 0);
        if (价值 > 0) 完好单价.set(名称, Math.max(完好单价.get(名称) ?? 0, 价值));
    }
    if (完好单价.size === 0) return;
    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const 名称 = 规范化文本(item.名称);
        if (!名称 || !损坏比价正则.test(名称) || 损坏比价豁免类型.has(规范化文本(item.类型)) || 是否货币类型物品(item.类型)) continue;
        const 完好名 = 名称.replace(损坏比价正则, '').replace(/^的/, '');
        const 完好价值 = 完好单价.get(完好名);
        if (!完好价值 || 完好价值 <= 0) continue;
        const 损坏价值 = 规范化非负数(item.价值, 0);
        if (损坏价值 >= 完好价值) {
            item.价值 = Math.max(0.1, Math.round(完好价值 * 0.3 * 10) / 10);
        }
    }
};

/** 模型常写的物品类型同义词 → 标准类型。只收无歧义的别名，其余类型原样保留。 */
const 物品类型同义词表: Record<string, string> = {
    衣物: '防具', 衣服: '防具', 服饰: '防具', 服装: '防具', 布衣: '防具', 上衣: '防具',
    护甲: '防具', 盔甲: '防具', 防护装备: '防具',
    佩饰: '饰品', 配饰: '饰品', 首饰: '饰品',
    兵器: '武器', 刀剑: '武器', 兵刃: '武器'
};
// 「装备」是泛称：武器「铁剑」写 `类型: 装备` 时不能归成防具（会被自动穿上胸部槽），
// 按名称推断具体类型，推断不出就保持未归类。
const 泛称装备类型词 = '装备';

const 按名称推断装备子类 = (name: string): string => {
    if (!name) return '';
    if (/(秘籍|残卷|功法|剑谱|刀法|心法|要诀|图谱|诀)/u.test(name)) return '秘籍';
    if (/(丹|散|药|丸|膏|饮|酒|符)/u.test(name)) return '消耗品';
    if (/(剑|刀|枪|戟|弓|扇|棍|鞭|锤|斧|矛)/u.test(name)) return '武器';
    if (/(衫|衣|甲|袍|靴|鞋|冠|裙|裤|护腕|护臂)/u.test(name)) return '防具';
    if (/(储物袋|储物戒|储物镯|乾坤袋|须弥袋|纳戒|纳物|百宝囊|行囊|背包|包裹|腰袋)/u.test(name)) return '储物';
    if (/(佩|戒|镯|符|玉|坠|链|环)/u.test(name)) return '饰品';
    return '';
};

export const 归一化物品类型 = (rawType: unknown, name: unknown = ''): string => {
    const type = 规范化文本(rawType);
    if (!type) return type;
    if (type === 泛称装备类型词) return 按名称推断装备子类(规范化文本(name));
    return 物品类型同义词表[type] || type;
};

export const 推断物品默认类型与描述 = (
    name: string,
    rawType?: string,
    rawDesc?: string
): { 类型: string; 描述: string } => {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanType = typeof rawType === 'string' ? rawType.trim() : '';
    const cleanDesc = typeof rawDesc === 'string' ? rawDesc.trim() : '';

    let 类型 = cleanType;
    if (!类型 || 类型 === '剧情物品') {
        // 明确的类别词优先于单字药名词根：「炼丹秘籍」是秘籍不是丹药，「清心散」才是消耗品
        if (/(秘籍|残卷|功法|剑谱|刀法|心法|要诀|图谱|诀)/u.test(cleanName)) {
            类型 = '秘籍';
        } else if (/(丹|散|药|丸|膏|饮|酒|符)/u.test(cleanName)) {
            类型 = '消耗品';
        } else if (/(剑|刀|枪|戟|弓|扇)/u.test(cleanName)) {
            // 必须落到具体类别：装备详情与背包筛选都只认 武器 / 防具 / 饰品，泛化的「装备」两头都不显示数值。
            类型 = '武器';
        } else if (/(衫|衣|甲|袍|靴|鞋|冠)/u.test(cleanName)) {
            类型 = '防具';
        } else if (/(储物袋|储物戒|储物镯|乾坤袋|须弥袋|纳戒|纳物|百宝囊|行囊|背包|包裹|腰袋)/u.test(cleanName)) {
            // 随身容器是独立的「储物」类：不是杂物，也不是防具。
            // 归防具会被当成护甲自动装备、抢道袍的胸部槽，还会因「已装备」而被同名归并跳过（出现两个储物袋）。
            类型 = '储物';
        } else if (/(佩|戒|镯)/u.test(cleanName)) {
            类型 = '饰品';
        } else {
            类型 = '杂物';
        }
    }

    let 描述 = cleanDesc;
    if (!描述 || 描述 === '剧情获取') {
        if (/灵石/u.test(cleanName)) {
            描述 = '蕴含天地灵气的修行灵石，可用于吐纳修炼或坊市交易。';
        } else if (类型 === '秘籍') {
            // 描述与推断类型保持一致：写成药散描述会被 itemEffects 补出回血效果
            描述 = '记载一门修习法门的秘本，需静心研读方可领悟。';
        } else if (/(铜钱|银两|碎银|元宝)/u.test(cleanName)) {
            描述 = '坊市间通行的凡俗钱币，可用来购置日常所需。';
        } else if (/(清心|止血|伤药|金疮|活血|丹|散|药|丸)/u.test(cleanName)) {
            描述 = '随身备用的疗伤调息药散，关键时刻可解燃眉之急。';
        } else if (/(拓印|阵图|阵纹|舆图|图纸|藏宝图)/u.test(cleanName)) {
            描述 = '记载纹样或舆图的纸本，具体用途需待识货之人参详。';
        } else {
            描述 = '随身所得之物，尚待细察其用。';
        }
    }

    return { 类型, 描述 };
};

const 规范化单个物品 = (rawItem: any, idx: number): any | null => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
    const item = { ...rawItem } as any;
    const 名称 = 生成物品名称(item);
    const 描述 = 规范化文本(item?.描述);
    if (!名称 && !描述) return null;
    item.ID = typeof item?.ID === 'string' && item.ID.trim().length > 0
        ? item.ID.trim()
        : `itm_auto_${idx}`;
    item.名称 = 名称 || 描述.slice(0, 12);
    const 旧说明 = 描述.match(旧装备补建说明);
    if (旧说明) {
        if (item.ID.startsWith('itm_equip_')) item.待补装备引用 = item.名称;
        if (装备引用是编号(item.名称) || item.名称 === `${旧说明[1]}（补建）` || item.名称 === '装备（补建）') {
            item.名称 = 旧说明[1];
        }
        item.描述 = 规范化文本(item.视觉描述) || 装备简述(item.名称, item.类型);
    } else {
        item.描述 = 描述;
    }
    if (item.待补装备引用 && item.描述 !== 装备简述(item.名称, item.类型)) delete item.待补装备引用;
    // 类型缺失时先留空，交给 推断物品默认类型与描述 按名称推断（铁剑 → 武器）；直接填「杂物」会让名称推断永远不触发
    const rawItemType = 取首个有效文本片段(item?.类型, '');
    const inferredDefaults = 推断物品默认类型与描述(item.名称, rawItemType, item.描述);
    item.类型 = inferredDefaults.类型;
    // AI 写开局衣物时类型五花八门（衣物 / 衣服 / 服饰 / 服装 / 护甲…），只有恰好写「防具」才会被自动穿上，
    // 道袍于是留在背包里（玩家反馈「装备没有自动装备上」）。把语义明确的同义类型归一到标准类型，
    // 下游的槽位推断、装备详情、背包分类才认得。只收无歧义的同义词；法器/法宝属于另一套装备体系，不归并。
    // 「装备」是泛称（铁剑写 `类型:装备` 不能变防具），按名称推断子类，推断不出保持「装备」不归类。
    item.类型 = 归一化物品类型(item.类型, item.名称);
    if (!item.描述 || item.描述 === '剧情获取') {
        item.描述 = inferredDefaults.描述;
    }
    item.品质 = 取首个有效文本片段(item?.品质, '凡品');
    item.重量 = 规范化物品重量(item);
    item.堆叠数量 = Math.max(1, 规范化整数(item?.堆叠数量, 1));
    item.是否可堆叠 = Boolean(item?.是否可堆叠);
    if (无限流支线剧情资源正则.test(item.名称)) {
        item.类型 = 规范化文本(item?.类型, '消耗品') || '消耗品';
        item.是否可堆叠 = true;
        item.最大堆叠 = Math.max(规范化整数(item?.最大堆叠, 0), item.堆叠数量, 99);
    }
    规范化小件轻物堆叠(item);
    // 先迁移旧版误生成的「储物扩容」词条（旧版按描述匹配会给道袍塞最大负重词条），
    // 否则下面的本体判定会把残留词条当成容器证据，道袍又被改回储物。
    清理误生成的储物扩容词条(item);
    // 储物袋/乾坤袋/纳戒这类随身容器常被 AI 写成「杂物 / 法器 / 防具」，统一纠正为独立的「储物」类。
    // 不能归「防具」：防具会被自动装备并按名称推断护甲槽，储物袋于是抢走道袍的胸部槽；
    // 带上装备部位后还会被装备链保护，同名归并被跳过，背包出现两个储物袋。
    // 它能挂腰部靠的是 获取物品可装备槽位 里的储物判定，与类型无关。
    // 判定只看物品本体（名称 / 容器字段 / 扩容词条），不看描述：「粗布道袍，内侧缝有放置储物袋的口袋」
    // 只是在描述里提到储物袋，旧实现（是否储物扩容物品 连描述一起匹配）会把它改成「储物」并挂到腰部。
    if (物品本体是储物容器(item) && item.类型 !== '储物') {
        item.类型 = '储物';
    }
    item.价值 = 规范化非负数(item?.价值, 0);
    item.当前耐久 = 规范化非负数(item?.当前耐久, 0);
    item.最大耐久 = 规范化非负数(item?.最大耐久, 0);
    // 背景物化的占位条目（耐久 1/1、价值 0、原类型只是「杂物」）先保持原样：
    // 它们还要和 AI 具体化条目归并承接真实数值，提前补默认值会把 AI 给的 35/45 耐久顶掉。
    // 归并结束后由 补足物品占位数值 统一收口。
    if (!是背景占位候选(item, rawItemType)) 补足物品占位数值(item);
    item.词条列表 = Array.isArray(item?.词条列表)
        ? item.词条列表.filter((entry: any) => {
            const attr = 规范化文本(entry?.属性);
            const value = Number(entry?.数值);
            return attr && attr !== '属性' && Number.isFinite(value) && value !== 0;
        })
        : [];
    if (item.类型 === '任务' || item.类型 === '任务物品') {
        item.类型 = '任务道具';
    }
    if ((item.类型 === '杂物' || item.类型 === '杂项') && 是否唯一剧情道具(item)) {
        item.类型 = '任务道具';
    }
    if (item.类型 === '秘籍' && !是否为秘籍残卷(item)) {
        item.堆叠数量 = 1;
        item.是否可堆叠 = false;
    }
    if (是否唯一剧情道具(item)) {
        item.堆叠数量 = 1;
        item.是否可堆叠 = false;
        item.最大堆叠 = 1;
        if (!item.视觉唯一性 || item.视觉唯一性 === '普通') {
            item.视觉唯一性 = item.类型 === '任务道具' ? '主线' : '唯一';
        }
    }
    if (['武器', '防具', '饰品'].includes(item.类型)) {
        item.堆叠数量 = 1;
        item.是否可堆叠 = false;
    }
    if (是否货币类型物品(item.类型)) {
        item.是否可堆叠 = true;
        item.最大堆叠 = Math.max(1, 规范化整数(item?.最大堆叠, item.堆叠数量), item.堆叠数量, 999999);
    }
    if (item.类型 === '消耗品') {
        item.使用效果 = 规范化消耗品使用效果(item);
        item.毒性 = 规范化非负数(item?.毒性, 0);
        item.最大堆叠 = Math.max(1, 规范化整数(item?.最大堆叠, item.堆叠数量), item.堆叠数量);
    }
    if (是否储物扩容物品(item)) 规范化储物扩容物品(item);
    delete item.当前容器ID;
    delete item.占用空间;
    delete item.容器属性;
    return item;
};

const 合并同名可堆叠物品 = (items: any[], 装备链保护集合?: Set<any>, options?: { 背景重述不累加?: boolean }): any[] => {
    const merged: any[] = [];
    const stackableIndex = new Map<string, number>();
    const isSoftStackableSupply = (item: any): boolean => {
        const text = [
            item?.名称,
            item?.类型,
            item?.品质,
            item?.描述,
            item?.视觉描述
        ].map((value) => 规范化文本(value)).join(' ');
        return /净水片|净水|水片|饮水|水袋|水壶|瓶装水|绷带|纱布|敷料|止血|粗糙绷带|子弹|弹药|毫米|口径|弹匣|药片|药剂|抗生素|止痛|罐头|压缩饼干|电池|燃油|火柴|打火机|滤芯/.test(text);
    };
    // 背景初始物品（残卷/储物袋/干粮等）物化时类型多为「杂物/杂项」且不带是否可堆叠，
    // AI 开局又会照建档再写一份同名物品 → 背包出现两条同名词目（玩家反馈：2 残卷/2 储物袋/2 温热干粮）。
    // 这类生活杂物同名合并是安全兜底：武器/防具/饰品/秘籍仍不合并，唯一剧情道具仍被排除。
    const isMergeableMiscItem = (item: any): boolean => {
        const type = 规范化文本(item?.类型);
        return type === '杂物' || type === '杂项';
    };
    const buildKey = (item: any): string => [
        规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase(),
        规范化文本(item?.类型),
        规范化文本(item?.品质),
        规范化文本(item?.旧寄售原物ID)
    ].join('|');
    // 生成侧去重（根因修复）：出身背景的初始物品在物化链里已落成 bg_item_* 条目，
    // AI 开局照建档再写一份同名条目时类型/品质经常不同（如 bg=杂物 vs AI=秘籍/储物袋），
    // 走常规堆叠合并的 key 对不上 → 两条并存。这类「建档重复物化」在进入堆叠合并前先归并：
    // 同名 + 其中一条带 bg_item_ 前缀 → 视为同一件，保留 bg 条目（ID 稳定、装备引用不悬空），
    // 承接 AI 条目更丰富的类型/品质/描述，并累加堆叠数量。两条都带 bg 前缀或都不带时不受影响；
    // 唯一剧情道具不参与（背景也会发任务道具，交由既有唯一道具去重链处理）。
    const 取物品名键 = (item: any): string => 规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase();
    const 是背景物化条目 = (item: any): boolean => typeof item?.ID === 'string' && item.ID.startsWith('bg_item_');
    // 装备链条目（装备补建/承接/背景同件装备）由背景物化与装备引用修复链专门管理：
    // 它们可能是装备栏引用的**唯一实体**（ID 被装备.主武器等槽位指向），归并会让引用悬空，
    // 读档修复链随后会把堆叠数量塌回 1（openingEquipmentReferenceFallback 回归点）。
    const 是装备链保护对象 = (item: any): boolean => (
        (装备链保护集合?.has(item) === true)
        || Boolean(item?.待补装备引用)
        || Boolean(item?.当前装备部位)
        || typeof item?.ID === 'string' && item.ID.startsWith('itm_equip_')
    );
    // bg 条目按名键登记一次（首个同名 bg 为准），后续同名 AI 条目在主循环里并入。
    const bg同名索引 = new Map<string, number>();
    items.forEach((item, index) => {
        if (!item || !是背景物化条目(item)) return;
        if (是装备链保护对象(item)) return;
        const key = 取物品名键(item);
        if (!key || 是否唯一剧情道具(item)) return;
        if (!bg同名索引.has(key)) bg同名索引.set(key, index);
    });
    // 开局窗口：AI 会把背景物品按剧情具体化重述（如「旧储物袋」→「粗布旧储物袋」），
    // 精确同名键不命中导致两条并存（玩家反馈 2 个储物袋）。名称包含关系视为同一件：
    // 只认「bg 名是 AI 名子串」且候选唯一（多个候选时宁可并存，避免误吞不同物品）。
    // 背景物化的占位条目：类型只有「杂物」、耐久 1/1、价值 0。这类条目只是背景资产的名字占位，
    // AI 一旦按剧情给出具体化条目（残卷 → 散修吐纳残卷），任何回合都应视为同一件被吸收。
    const 是背景占位条目 = (entry: any): boolean => 是背景物化条目(entry)
        && ['杂物', '杂项', ''].includes(规范化文本(entry?.类型))
        && Number(entry?.最大耐久 || 0) <= 1
        && Number(entry?.价值 || 0) <= 0;
    const 找背景同件 = (item: any, nameKey: string): number | undefined => {
        const 精确 = bg同名索引.get(nameKey);
        if (typeof 精确 === 'number') return 精确;
        if (nameKey.length < 2) return undefined;
        if (!options?.背景重述不累加) {
            const 占位命中 = [...bg同名索引.entries()].filter(([key, index]) => (
                key.length >= 2 && nameKey.includes(key) && 是背景占位条目(items[index])
            ));
            return 占位命中.length === 1 ? 占位命中[0][1] : undefined;
        }
        const 命中 = [...bg同名索引.entries()].filter(([key]) => key.length >= 2 && nameKey.includes(key));
        if (命中.length !== 1) return undefined;
        // AI 名若同时包含多个背景名（如「残卷布包」同时含残卷/布包）不能判定同件。
        return 命中[0][1];
    };
    items.forEach((item) => {
        if (!item) return;
        const nameKey = 取物品名键(item);
        const isBgEntry = 是背景物化条目(item);
        const bgOwnerIndex = !isBgEntry && nameKey ? 找背景同件(item, nameKey) : undefined;
        if (typeof bgOwnerIndex === 'number' && !是装备链保护对象(item)) {
            const bgItem = items[bgOwnerIndex];
            const bgWasPlaceholder = 是背景占位条目(bgItem);
            if (是否唯一剧情道具(item)) {
                merged.push(item);
                return;
            }
            // 占位条目被具体化时改用 AI 的更具体名称（残卷 → 散修吐纳残卷），否则玩家只看到泛称
            const 具体化改名 = bgWasPlaceholder && 取物品名键(item).length > 取物品名键(bgItem).length;
            if (具体化改名) {
                bgItem.名称 = item.名称;
            }
            // AI 条目并入既有 bg 条目：类型/品质/描述取信息更全的一侧，数量累加。
            if (规范化文本(item?.类型) && (!规范化文本(bgItem.类型) || bgItem.类型 === '杂物' || bgItem.类型 === '杂项')) {
                bgItem.类型 = item.类型;
            }
            if (规范化文本(item?.品质) && (!规范化文本(bgItem.品质) || bgItem.品质 === '凡品')) {
                bgItem.品质 = item.品质;
            }
            if (规范化文本(item?.描述) && (!规范化文本(bgItem.描述) || 规范化文本(item.描述).length > 规范化文本(bgItem.描述).length)) {
                bgItem.描述 = item.描述;
            }
            // 装备战斗属性与使用效果同样择优承接：bg 归并不应把 AI 给出的武器数值/词条/使用效果吃掉。
            const 保留更完整战斗字段 = (keys: string[]) => {
                for (const key of keys) {
                    const incoming = item?.[key];
                    const current = bgItem?.[key];
                    const incomingValid = Array.isArray(incoming) ? incoming.length > 0 : Number(incoming) > 0 || (typeof incoming === 'string' && 规范化文本(incoming).length > 0);
                    const currentValid = Array.isArray(current) ? current.length > 0 : Number(current) > 0 || (typeof current === 'string' && 规范化文本(current).length > 0);
                    if (incomingValid && !currentValid) bgItem[key] = incoming;
                }
            };
            保留更完整战斗字段([
                '最小攻击', '最大攻击', '攻速修正', '格挡率',
                '物理防御', '内功防御', '当前耐久', '最大耐久',
                '武器子类', '装备位置', '使用效果', '词条列表'
            ]);
            // 耐久特判：bg 物化硬编码 当前/最大耐久 1/1 是占位值而非「已有更完整数据」，
            // 通用守卫会因此拒绝承接；AI 显式给出的更高耐久按最大值承接，
            // 否则归并后的新储物袋永远 1/1 耐久。
            if (Number(item?.当前耐久) > Number(bgItem?.当前耐久 || 0)) bgItem.当前耐久 = item.当前耐久;
            if (Number(item?.最大耐久) > Number(bgItem?.最大耐久 || 0)) bgItem.最大耐久 = item.最大耐久;
            // 开局窗口内 AI push 的是背景物品的具体化重述（同一份），份数取两者较大值，
            // 不再累加；普通回合的重复入袋仍沿用累加语义（既有测试固化）。
            const bg份数 = Math.max(1, 规范化整数(bgItem?.堆叠数量, 1));
            const ai份数 = Math.max(1, 规范化整数(item?.堆叠数量, 1));
            // 占位条目本来就是同一件背景资产的名字，AI 具体化重述不额外累加份数；
            // 同名同件的第二次入袋仍按累加语义（既有测试固化）。
            const 同件重述 = options?.背景重述不累加 === true || 具体化改名;
            bgItem.堆叠数量 = 同件重述 ? Math.max(bg份数, ai份数) : bg份数 + ai份数;
            bgItem.是否可堆叠 = true;
            bgItem.最大堆叠 = Math.max(规范化整数(bgItem?.最大堆叠, 0), 规范化整数(item?.最大堆叠, 0), bgItem.堆叠数量, 99);
            return;
        }
        const shouldTreatAsStackable = item.是否可堆叠 === true
            || isSoftStackableSupply(item)
            || 无限流支线剧情资源正则.test(规范化文本(item?.名称))
            || isMergeableMiscItem(item);
        if (shouldTreatAsStackable) {
            item.是否可堆叠 = true;
            item.最大堆叠 = Math.max(规范化整数(item?.最大堆叠, 0), 规范化整数(item?.堆叠数量, 1), 99);
        }
        const canStack = shouldTreatAsStackable
            && !是否唯一剧情道具(item)
            && !是装备链保护对象(item)
            && !['武器', '防具', '饰品', '秘籍'].includes(规范化文本(item?.类型));
        if (!canStack) {
            merged.push(item);
            return;
        }
        const key = buildKey(item);
        const existingIndex = stackableIndex.get(key);
        if (typeof existingIndex !== 'number') {
            stackableIndex.set(key, merged.length);
            merged.push(item);
            return;
        }
        const existing = merged[existingIndex];
        const nextCount = Math.max(1, 规范化整数(existing?.堆叠数量, 1))
            + Math.max(1, 规范化整数(item?.堆叠数量, 1));
        existing.堆叠数量 = nextCount;
        existing.最大堆叠 = Math.max(
            规范化整数(existing?.最大堆叠, 0),
            规范化整数(item?.最大堆叠, 0),
            nextCount
        );
        existing.价值 = Math.max(规范化非负数(existing?.价值, 0), 规范化非负数(item?.价值, 0));
        existing.描述 = 取更优文本(existing?.描述, item?.描述);
        if (Array.isArray(item?.词条列表) && item.词条列表.length > 0 && (!Array.isArray(existing?.词条列表) || existing.词条列表.length === 0)) {
            existing.词条列表 = item.词条列表;
        }
    });
    return merged;
};

const 重算物品负重 = (items: any[]): number => 重算背包物品负重(items);

const 功法品质预算: Record<string, {
    最高重数: number;
    升级经验: number;
    基础伤害: number;
    加成系数: number;
    内力系数: number;
    消耗数值: number;
    最大目标数: number;
    被动修正: number;
    效果概率: number;
}> = {
    凡品: { 最高重数: 3, 升级经验: 100, 基础伤害: 8, 加成系数: 0.6, 内力系数: 0.2, 消耗数值: 8, 最大目标数: 1, 被动修正: 2, 效果概率: 8 },
    良品: { 最高重数: 4, 升级经验: 160, 基础伤害: 14, 加成系数: 0.8, 内力系数: 0.35, 消耗数值: 12, 最大目标数: 1, 被动修正: 4, 效果概率: 12 },
    上品: { 最高重数: 6, 升级经验: 260, 基础伤害: 24, 加成系数: 1.05, 内力系数: 0.55, 消耗数值: 18, 最大目标数: 2, 被动修正: 6, 效果概率: 16 },
    极品: { 最高重数: 8, 升级经验: 420, 基础伤害: 40, 加成系数: 1.35, 内力系数: 0.85, 消耗数值: 26, 最大目标数: 3, 被动修正: 9, 效果概率: 22 },
    绝世: { 最高重数: 10, 升级经验: 650, 基础伤害: 65, 加成系数: 1.75, 内力系数: 1.2, 消耗数值: 36, 最大目标数: 4, 被动修正: 14, 效果概率: 30 },
    传说: { 最高重数: 12, 升级经验: 900, 基础伤害: 90, 加成系数: 2.15, 内力系数: 1.6, 消耗数值: 48, 最大目标数: 5, 被动修正: 20, 效果概率: 38 }
};

const 功法品质列表 = Object.keys(功法品质预算);
const 功法类型列表 = (): string[] => 当前题材默认值().kungfuTypes;

/**
 * 题材专属能力类型（西幻「魔法」、现代「医疗」等）在当前题材列表里时原样返回，否则返回 undefined 交给武学纠正。
 * 「被动」在所有题材列表里都有，但旧档也把它当所有功法的泛称（道基被动），不按专属类型放行，交给名称推断。
 */
export const 取题材专属功法类型 = (
    rawType: unknown,
    options?: { 题材?: 题材模式类型; runtimeProfile?: ModeRuntimeProfile | null }
): 功法类型 | undefined => {
    const rawTypeText = 规范化文本(rawType);
    if (!rawTypeText || rawTypeText === '被动') return undefined;
    const allowedTypes = options?.题材
        ? 合并运行时覆写(题材组默认定制(options.题材), options.runtimeProfile ?? null).kungfuTypes
        : 功法类型列表();
    // 题材能力列表（西幻「魔法」等）本身就是运行时认可的功法类型，这里只是 TS 声明还停在武学十类
    return allowedTypes.includes(rawTypeText) ? (rawTypeText as 功法类型) : undefined;
};

/**
 * 功法类型的统一收口（存档规范化与两个功法面板必须同一口径，否则面板会把「魔法」显示成「外功」）：
 * 题材专属类型原样保留；其余按武学规则纠正。面板有可见的题材 prop 时必须传入：它不一定等于全局题材。
 */
export const 收口功法类型 = (
    name: string,
    rawType: unknown,
    options?: { 题材?: 题材模式类型; runtimeProfile?: ModeRuntimeProfile | null; 按仙侠纠正?: boolean }
): string => {
    const rawTypeText = 规范化文本(rawType);
    return 取题材专属功法类型(rawTypeText, options)
        ?? 纠正功法标准类型(规范化文本(name, '未命名功法'), rawTypeText || '被动', options?.按仙侠纠正);
};
const 功法消耗类型列表 = (): string[] => 当前题材默认值().resourceTypes;
const 功法伤害类型列表 = ['物理', '内功', '真实', '混合'];
const 功法目标类型列表 = ['单体', '全体', '扇形', '自身', '随机'];

const 规范化功法枚举 = (value: unknown, allowed: string[], fallback: string): string => {
    const text = 规范化文本(value);
    return allowed.includes(text) ? text : fallback;
};

const 功法偏被动 = (类型: string): boolean => {
    const 被动类 = ['内功', '轻功', '被动', '法诀', '阵诀', '遁法', '战术', '驾驶', '工程', '医疗', '侦查', '生存', '社交', '潜入', '强化', '召唤', '炼金', '血统'];
    return 被动类.includes(类型);
};

const 计算功法重数倍率 = (当前重数: number, 最高重数: number): number => {
    const level = Math.max(1, Math.floor(当前重数));
    const maxLevel = Math.max(level, Math.floor(最高重数));
    const linear = 1 + (level - 1) * 0.12;
    const milestone = level >= Math.ceil(maxLevel / 2) ? 0.12 : 0;
    const capstone = level >= maxLevel ? 0.18 : 0;
    return Number((linear + milestone + capstone).toFixed(2));
};

const 计算功法重数数值下限 = (base: number, 当前重数: number, 最高重数: number): number => (
    Math.max(0, Number((base * 计算功法重数倍率(当前重数, 最高重数)).toFixed(2)))
);

const 提升数值文本参数 = (value: string, multiplier: number): string => {
    const source = 规范化文本(value);
    const match = source.match(/^(-?\d+(?:\.\d+)?)(.*)$/);
    if (!match) return source;
    const next = Number((Number(match[1]) * multiplier).toFixed(2));
    return `${Number.isInteger(next) ? Math.round(next) : next}${match[2] || ''}`;
};

const 构建功法重数描述 = (名称: string, 品质: string, 类型: string, 最高重数: number): Array<{ 重数: number; 描述: string }> => {
    const pivots = Array.from(new Set([1, Math.max(1, Math.ceil(最高重数 / 2)), 最高重数]))
        .filter((value) => value >= 1 && value <= 最高重数)
        .sort((a, b) => a - b);
    return pivots.map((重数) => ({
        重数,
        描述: 重数 === 最高重数
            ? `${名称}修至第${重数}重时，${品质}底蕴完全展开，${类型}威力、运转稳定性与实战压制感达到当前上限。`
            : `${名称}第${重数}重会逐步显出${品质}${类型}的核心特征，招式衔接与内息反馈更稳定。`
    }));
};

const 功法去重键 = (item: any): string => 规范化文本(item?.名称).replace(/\s+/g, '');

const 合并唯一文本 = (...values: unknown[]): string => {
    const parts = values
        .map(value => 规范化文本(value))
        .filter(Boolean);
    return Array.from(new Set(parts)).join('、');
};

const 合并功法重数描述 = (left: any[] | undefined, right: any[] | undefined): any[] => {
    const byLevel = new Map<number, any>();
    [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])].forEach((entry) => {
        const level = 规范化整数(entry?.重数, 0);
        const desc = 规范化文本(entry?.描述);
        if (level <= 0 || !desc) return;
        const existing = byLevel.get(level);
        if (!existing || desc.length >= 规范化文本(existing?.描述).length) {
            byLevel.set(level, { ...entry, 重数: level, 描述: desc });
        }
    });
    return Array.from(byLevel.values()).sort((a, b) => a.重数 - b.重数);
};

const 合并功法被动修正 = (left: any[] | undefined, right: any[] | undefined): any[] => {
    const byKey = new Map<string, any>();
    [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])].forEach((entry) => {
        const attr = 规范化文本(entry?.属性名);
        if (!attr) return;
        const type = entry?.类型 === '百分比' ? '百分比' : '固定值';
        const key = `${attr}::${type}`;
        const value = 规范化数值(entry?.数值, 0);
        const existing = byKey.get(key);
        if (!existing || value >= 规范化数值(existing?.数值, 0)) {
            byKey.set(key, { ...entry, 属性名: attr, 类型: type, 数值: value });
        }
    });
    return Array.from(byKey.values());
};

const 合并按名称唯一数组 = (left: any[] | undefined, right: any[] | undefined): any[] => {
    const byName = new Map<string, any>();
    [...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])].forEach((entry) => {
        const name = 规范化文本(entry?.名称);
        if (!name) return;
        const existing = byName.get(name);
        byName.set(name, existing ? { ...existing, ...entry, 名称: name } : { ...entry, 名称: name });
    });
    return Array.from(byName.values());
};

const 合并唯一数组 = (left: any[] | undefined, right: any[] | undefined): any[] => (
    Array.from(new Set([...(Array.isArray(left) ? left : []), ...(Array.isArray(right) ? right : [])]
        .map(value => 规范化文本(value))
        .filter(Boolean)))
);

const 选择功法主记录 = (left: any, right: any): any => {
    const leftScore = 规范化整数(left?.当前重数, 1) * 100000
        + 规范化整数(left?.当前熟练度, 0) * 10
        + Math.max(0, 功法品质列表.indexOf(规范化文本(left?.品质)));
    const rightScore = 规范化整数(right?.当前重数, 1) * 100000
        + 规范化整数(right?.当前熟练度, 0) * 10
        + Math.max(0, 功法品质列表.indexOf(规范化文本(right?.品质)));
    return rightScore >= leftScore ? right : left;
};

const 合并同名功法 = (left: any, right: any): any => {
    const primary = 选择功法主记录(left, right);
    const secondary = primary === left ? right : left;
    return {
        ...secondary,
        ...primary,
        ID: 规范化文本(primary?.ID) || 规范化文本(secondary?.ID),
        来源: 合并唯一文本(left?.来源, right?.来源) || primary?.来源,
        最高重数: Math.max(规范化整数(left?.最高重数, 1), 规范化整数(right?.最高重数, 1)),
        当前重数: Math.max(规范化整数(left?.当前重数, 1), 规范化整数(right?.当前重数, 1)),
        当前熟练度: Math.max(规范化整数(left?.当前熟练度, 0), 规范化整数(right?.当前熟练度, 0)),
        升级经验: Math.max(规范化整数(left?.升级经验, 0), 规范化整数(right?.升级经验, 0)),
        基础伤害: Math.max(规范化数值(left?.基础伤害, 0), 规范化数值(right?.基础伤害, 0)),
        加成系数: Math.max(规范化数值(left?.加成系数, 0), 规范化数值(right?.加成系数, 0)),
        内力系数: Math.max(规范化数值(left?.内力系数, 0), 规范化数值(right?.内力系数, 0)),
        消耗数值: Math.min(
            Math.max(0, 规范化整数(left?.消耗数值, 0)),
            Math.max(0, 规范化整数(right?.消耗数值, 0))
        ),
        最大目标数: Math.max(规范化整数(left?.最大目标数, 1), 规范化整数(right?.最大目标数, 1)),
        武器限制: 合并唯一数组(left?.武器限制, right?.武器限制),
        重数描述映射: 合并功法重数描述(left?.重数描述映射, right?.重数描述映射),
        附带效果: 合并按名称唯一数组(left?.附带效果, right?.附带效果),
        被动修正: 合并功法被动修正(left?.被动修正, right?.被动修正),
        境界特效: 合并功法重数描述(left?.境界特效?.map((entry: any) => ({ 重数: entry?.解锁重数, 描述: entry?.描述 })), right?.境界特效?.map((entry: any) => ({ 重数: entry?.解锁重数, 描述: entry?.描述 })))
            .map((entry: any) => ({ 解锁重数: entry.重数, 描述: entry.描述 }))
    };
};

const 合并同名功法列表 = (items: any[]): any[] => {
    const merged: any[] = [];
    const indexByKey = new Map<string, number>();
    items.forEach((item) => {
        const key = 功法去重键(item);
        if (!key) {
            merged.push(item);
            return;
        }
        const existingIndex = indexByKey.get(key);
        if (existingIndex === undefined) {
            indexByKey.set(key, merged.length);
            merged.push(item);
            return;
        }
        merged[existingIndex] = 合并同名功法(merged[existingIndex], item);
    });
    return merged;
};

const 标准化功法列表 = (raw: any): any[] => {
    if (!Array.isArray(raw)) return [];
    const normalized = raw
        .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
        .map((source, index) => {
            const item = { ...source } as any;
            const 名称 = 规范化文本(item?.名称, `未命名功法${index + 1}`) || `未命名功法${index + 1}`;
            const 品质 = 规范化功法枚举(item?.品质, 功法品质列表, '凡品');
            const rawTypeText = 规范化文本(item?.类型);
            // 与功法面板同一口径（收口功法类型）：题材专属类型原样保留，「被动」等泛称按名称推断
            const 类型: string = 收口功法类型(名称, rawTypeText);
            const budget = 功法品质预算[品质] || 功法品质预算.凡品;
            const passiveLike = 功法偏被动(类型);
            const 最高重数 = Math.max(1, 规范化整数(item?.最高重数, budget.最高重数), budget.最高重数);
            const 当前重数 = Math.min(最高重数, Math.max(1, 规范化整数(item?.当前重数, 1)));
            const 基础伤害下限 = passiveLike ? Math.max(0, Math.floor(budget.基础伤害 * 0.45)) : budget.基础伤害;
            const 加成系数下限 = passiveLike ? Math.max(0.1, Number((budget.加成系数 * 0.75).toFixed(2))) : budget.加成系数;
            const 内力系数下限 = passiveLike ? Math.max(0.1, Number((budget.内力系数 * 0.85).toFixed(2))) : budget.内力系数;
            const 重数倍率 = 计算功法重数倍率(当前重数, 最高重数);
            const 重数基础伤害下限 = 计算功法重数数值下限(基础伤害下限, 当前重数, 最高重数);
            const 重数加成系数下限 = 计算功法重数数值下限(加成系数下限, 当前重数, 最高重数);
            const 重数内力系数下限 = 计算功法重数数值下限(内力系数下限, 当前重数, 最高重数);
            const 被动属性 = 类型 === '轻功' || 类型 === '遁法' ? '敏捷' : (类型 === '内功' || 类型 === '被动' ? '根骨' : '攻击力');
            const rawPassive = Array.isArray(item?.被动修正) ? item.被动修正 : [];
            const 被动修正 = rawPassive
                .filter((entry: any) => entry && typeof entry === 'object' && 规范化文本(entry?.属性名))
                .map((entry: any) => ({
                    属性名: 规范化文本(entry?.属性名),
                    数值: Math.max(规范化数值(entry?.数值, 0), 计算功法重数数值下限(budget.被动修正, 当前重数, 最高重数)),
                    类型: entry?.类型 === '百分比' ? '百分比' : '固定值'
                }));
            if ((passiveLike || 品质 === '绝世' || 品质 === '传说') && 被动修正.length === 0) {
                被动修正.push({ 属性名: 被动属性, 数值: 计算功法重数数值下限(budget.被动修正, 当前重数, 最高重数), 类型: passiveLike ? '百分比' : '固定值' });
            }
            const rawEffects = Array.isArray(item?.附带效果) ? item.附带效果 : [];
            const 附带效果 = rawEffects
                .filter((entry: any) => entry && typeof entry === 'object' && 规范化文本(entry?.名称))
                .map((entry: any) => ({
                    名称: 规范化文本(entry?.名称),
                    触发概率: 规范化文本(entry?.触发概率, `${budget.效果概率}%`),
                    持续时间: 规范化文本(entry?.持续时间, '1回合'),
                    数值参数: 规范化文本(entry?.数值参数) || 提升数值文本参数(`${Math.max(1, budget.被动修正)}`, 重数倍率),
                    生效间隔: 规范化文本(entry?.生效间隔, '每次施展')
                }));
            if ((品质 === '极品' || 品质 === '绝世' || 品质 === '传说') && 附带效果.length === 0) {
                附带效果.push({
                    名称: `${名称}真意`,
                    触发概率: `${budget.效果概率}%`,
                    持续时间: '2回合',
                    数值参数: `${Math.max(1, budget.被动修正)}`,
                    生效间隔: '每次施展'
                });
            }
            const 重数描述映射 = Array.isArray(item?.重数描述映射) && item.重数描述映射.length > 0
                ? item.重数描述映射
                    .map((entry: any) => ({
                        重数: Math.min(最高重数, Math.max(1, 规范化整数(entry?.重数, 1))),
                        描述: 规范化文本(entry?.描述)
                    }))
                    .filter((entry: any) => entry.描述)
                : 构建功法重数描述(名称, 品质, 类型, 最高重数);
            const 数值参考 = 计算功法数值明细({
                名称,
                // 传给数值计算的结构体只认武学类型；题材专属类型（魔法 / 医疗等）按「非武学」走通用数值口径
                类型: 类型 as any,
                品质,
                当前重数: 最高重数,
                最高重数,
                基础伤害: 重数基础伤害下限,
                被动修正
            }, passiveLike ? '主修心法' : '外功招式');
            const 境界特效 = Array.isArray(item?.境界特效) && item.境界特效.length > 0
                ? item.境界特效
                    .map((entry: any) => ({
                        解锁重数: Math.min(最高重数, Math.max(1, 规范化整数(entry?.解锁重数, 最高重数))),
                        描述: 规范化文本(entry?.描述)
                    }))
                    .filter((entry: any) => entry.描述)
                : [{
                    解锁重数: 最高重数,
                    描述: 数值参考.圆满特效描述
                }];
            return {
                ...item,
                ID: 规范化文本(item?.ID, `kungfu_auto_${index}`) || `kungfu_auto_${index}`,
                名称,
                描述: 规范化文本(item?.描述, `${名称}乃${品质}${类型}，法脉凝练，兼顾真气运转与临敌攻防之效。`),
                类型,
                品质,
                来源: 规范化文本(item?.来源, '剧情获得'),
                当前重数,
                最高重数,
                当前熟练度: Math.max(0, 规范化整数(item?.当前熟练度, 0)),
                升级经验: Math.max(budget.升级经验, 规范化整数(item?.升级经验, budget.升级经验)),
                突破条件: 规范化文本(item?.突破条件, `需将${名称}修至当前重数圆融（熟练度满 ${budget.升级经验}），方可突破至下一重。`),
                境界限制: 规范化功法境界要求(
                    规范化文本(item?.境界限制),
                    品质,
                    // 来源 / 境界 / 消耗类型都没给线索时按当前题材取默认表，否则仙侠开局会写出武侠的「三流境界」
                    类型 === '法诀' || 类型 === '术法' || 类型 === '神通' || 类型 === '遁法'
                        || 题材是否仙侠(_当前题材模式)
                        || /灵|仙|真宫|剑宗|引气|炼气|筑基|金丹/u.test(`${名称} ${item?.来源 || ''} ${item?.境界限制 || ''} ${item?.消耗类型 || ''}`)
                ),
                大成方向: 规范化文本(item?.大成方向, 数值参考.大成加成描述),
                圆满效果: 规范化文本(item?.圆满效果, 数值参考.圆满特效描述),
                武器限制: Array.isArray(item?.武器限制) ? item.武器限制.map((value: any) => 规范化文本(value)).filter(Boolean) : [],
                消耗类型: 规范化功法枚举(
                    item?.消耗类型,
                    功法消耗类型列表(),
                    功法消耗类型列表()[0] || (类型 === '术法' || 类型 === '神通' || 类型 === '法诀' || 题材是否仙侠(_当前题材模式) ? '灵力' : '内力')
                ),
                消耗数值: Math.max(0, 规范化整数(item?.消耗数值, budget.消耗数值)),
                施展耗时: 规范化文本(item?.施展耗时, '一息'),
                冷却时间: 规范化文本(item?.冷却时间, '无'),
                加成属性: 规范化文本(item?.加成属性, passiveLike ? 被动属性 : '攻击力'),
                基础伤害: Math.max(重数基础伤害下限, 规范化数值(item?.基础伤害, 重数基础伤害下限)),
                加成系数: Math.max(重数加成系数下限, 规范化数值(item?.加成系数, 重数加成系数下限)),
                内力系数: Math.max(重数内力系数下限, 规范化数值(item?.内力系数, 重数内力系数下限)),
                伤害类型: 规范化功法枚举(item?.伤害类型, 功法伤害类型列表, 类型 === '外功' ? '物理' : '内功'),
                目标类型: 规范化功法枚举(item?.目标类型, 功法目标类型列表, passiveLike ? '自身' : '单体'),
                最大目标数: Math.max(1, Math.max(规范化整数(item?.最大目标数, 1), budget.最大目标数)),
                重数描述映射,
                附带效果,
                被动修正,
                境界特效
            };
        });
    return 合并同名功法列表(normalized);
};
const 清理旧储物字段并重算负重 = (items: any[]): number => {
    items.forEach((item) => {
        delete item.当前容器ID;
        delete item.占用空间;
        delete item.容器属性;
    });
    return 重算物品负重(items);
};
const 规范化角色身体部位字段 = (role: any) => {
    角色身体部位列表.forEach((part) => {
        const rawPart = role?.[part];
        const partObj = rawPart && typeof rawPart === 'object' && !Array.isArray(rawPart) ? rawPart : {};
        const 当前血量Key = `${part}当前血量`;
        const 最大血量Key = `${part}最大血量`;
        const 状态Key = `${part}状态`;
        const 当前血量 = Number.isFinite(Number(partObj?.当前血量))
            ? Number(partObj.当前血量)
            : 规范化数值(role?.[当前血量Key], 0);
        const 最大血量 = Number.isFinite(Number(partObj?.最大血量))
            ? Number(partObj.最大血量)
            : 规范化数值(role?.[最大血量Key], 0);
        const 状态 = typeof partObj?.状态 === 'string'
            ? partObj.状态.trim()
            : 规范化文本(role?.[状态Key]);
        role[当前血量Key] = 当前血量;
        role[最大血量Key] = 最大血量;
        role[状态Key] = 状态;
        if (partObj && Object.keys(partObj).length > 0) {
            delete role[part];
        }
    });
};
const 取地点片段 = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');
const 取区间整数 = (value: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    const int = Math.trunc(n);
    if (int < min || int > max) return fallback;
    return int;
};
const 去除具体地点冗余 = (specificRaw: string, smallRaw: string): string => {
    const specific = 取地点片段(specificRaw);
    const small = 取地点片段(smallRaw);
    if (!specific || !small) return specific;
    if (!specific.startsWith(small)) return specific;
    const stripped = specific.slice(small.length).replace(/^[\s\-—>·/|，,、。:：]+/, '').trim();
    return stripped || specific;
};
const 规范化环境时间文本 = (rawEnv?: any): string => {
    const source = rawEnv && typeof rawEnv === 'object' ? rawEnv : {};
    if (typeof source?.时间 === 'string') {
        const canonical = normalizeCanonicalGameTime(source.时间);
        if (canonical) return canonical;
    }
    const structured = 结构化时间转标准串(source);
    if (structured) {
        const canonical = normalizeCanonicalGameTime(structured);
        if (canonical) return canonical;
    }
    return '1:01:01:00:00';
};
const 规范化环境信息 = (rawEnv?: any): 环境信息结构 => {
    const source = rawEnv && typeof rawEnv === 'object' ? rawEnv : {};
    const 时间 = 规范化环境时间文本(source);
    const 大地点 = 取地点片段(source?.大地点);
    const 中地点 = 取地点片段(source?.中地点);
    const 小地点 = 取地点片段(source?.小地点);
    const 原始具体地点 = 取地点片段(source?.具体地点);
    const 场所房间 = [...new Set([source?.区地点, source?.子地点].map(取地点片段).filter(Boolean))];
    const 可补全地点 = !原始具体地点 || [大地点, 中地点, 小地点, ...场所房间].includes(原始具体地点);
    const 具体地点 = 去除具体地点冗余(场所房间.length && 可补全地点 ? 场所房间.join(' > ') : 原始具体地点, 小地点);
    const rawFestival = source?.节日 && typeof source.节日 === 'object' ? source.节日 : null;
    const rawFestivalName = typeof source?.节日 === 'string' ? source.节日.trim() : '';
    const festivalSource = rawFestival;
    const 节日 = festivalSource
        ? {
            名称: typeof festivalSource?.名称 === 'string'
                ? festivalSource.名称.trim()
                : rawFestivalName,
            简介: typeof festivalSource?.简介 === 'string'
                ? festivalSource.简介.trim()
                : '',
            效果: typeof festivalSource?.效果 === 'string' ? festivalSource.效果.trim() : ''
        }
        : (rawFestivalName ? { 名称: rawFestivalName, 简介: '', 效果: '' } : null);
    const rawWeather = source?.天气 && typeof source.天气 === 'object' ? source.天气 : {};
    const 天气结束日期 = (() => {
        if (typeof rawWeather?.结束日期 === 'string') {
            const canonical = normalizeCanonicalGameTime(rawWeather.结束日期);
            if (canonical) return canonical;
        }
        const structured = 结构化时间转标准串(rawWeather?.结束日期);
        if (structured) {
            const canonical = normalizeCanonicalGameTime(structured);
            return canonical || structured;
        }
        return 时间;
    })();
    const 天气 = {
        天气: typeof rawWeather?.天气 === 'string' ? rawWeather.天气.trim() : '',
        结束日期: 天气结束日期
    };
    const 标准化环境变量条目 = (raw: any) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const 名称 = typeof raw?.名称 === 'string' ? raw.名称.trim() : '';
        const 描述 = typeof raw?.描述 === 'string' ? raw.描述.trim() : '';
        const 效果 = typeof raw?.效果 === 'string' ? raw.效果.trim() : '';
        if (!名称 && !描述 && !效果) return null;
        return { 名称, 描述, 效果 };
    };
    const rawEnvVar = source?.环境变量;
    const 环境变量源 = Array.isArray(rawEnvVar)
        ? rawEnvVar
        : (rawEnvVar && typeof rawEnvVar === 'object' ? [rawEnvVar] : []);
    const 环境变量 = 环境变量源
        .map((item: any) => 标准化环境变量条目(item))
        .filter((item): item is { 名称: string; 描述: string; 效果: string } => Boolean(item))
        .slice(-2);
    const 场所私密度 = 夹紧百分比数值(source?.场所私密度);
    return {
        时间,
        大地点,
        中地点,
        小地点,
        具体地点,
        ...(场所私密度 !== undefined ? { 场所私密度 } : {}),
        节日,
        天气,
        环境变量
    };
};
const 构建完整地点文本 = (env: any): string => {
    const normalized = 规范化环境信息(env);
    const parts = [normalized.大地点, normalized.中地点, normalized.小地点, normalized.具体地点]
        .map((part) => part.trim())
        .filter(Boolean);
    const unique = parts.filter((part, idx) => parts.indexOf(part) === idx);
    return unique.length > 0 ? unique.join(' > ') : '未知地点';
};

const 标准化角色图片记录 = (raw: any): any | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const normalizedAsset = 压缩图片资源字段(raw);
    const 图片URL = typeof normalizedAsset?.图片URL === 'string' ? normalizedAsset.图片URL.trim() : undefined;
    const 本地路径 = typeof normalizedAsset?.本地路径 === 'string' ? normalizedAsset.本地路径.trim() : undefined;
    const 生图词组 = typeof raw?.生图词组 === 'string' ? raw.生图词组.trim() : '';
    const 最终正向提示词 = typeof raw?.最终正向提示词 === 'string' ? raw.最终正向提示词.trim() : undefined;
    const 最终负向提示词 = typeof raw?.最终负向提示词 === 'string' ? raw.最终负向提示词.trim() : undefined;
    const 原始描述 = typeof raw?.原始描述 === 'string' ? raw.原始描述.trim() : '';
    const 使用模型 = typeof raw?.使用模型 === 'string' ? raw.使用模型.trim() : '';
    const 画师串 = typeof raw?.画师串 === 'string' ? raw.画师串.trim() : undefined;
    const 错误信息 = typeof raw?.错误信息 === 'string' ? raw.错误信息.trim() : undefined;
    const 状态 = raw?.状态 === 'success' || raw?.状态 === 'failed' || raw?.状态 === 'pending'
        ? raw.状态
        : undefined;
    const 生成时间 = Number.isFinite(Number(raw?.生成时间)) ? Number(raw.生成时间) : 0;
    const id = typeof raw?.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : '';
    if (!图片URL && !本地路径 && !生图词组 && !原始描述 && !错误信息) return undefined;
    return {
        ...normalizedAsset,
        id: id || undefined,
        图片URL,
        本地路径,
        生图词组,
        最终正向提示词,
        最终负向提示词,
        原始描述,
        使用模型,
        生成时间,
        构图: typeof raw?.构图 === 'string' ? raw.构图 : undefined,
        画风: raw?.画风,
        画师串,
        尺寸: typeof raw?.尺寸 === 'string' ? raw.尺寸.trim() : undefined,
        状态,
        错误信息
    };
};

const 合并角色图片档案对象 = (leftRaw: any, rightRaw: any): any | undefined => {
    const leftSource = leftRaw && typeof leftRaw === 'object' && !Array.isArray(leftRaw) ? leftRaw : {};
    const rightSource = rightRaw && typeof rightRaw === 'object' && !Array.isArray(rightRaw) ? rightRaw : {};
    const 取首个非空文本值 = (...values: unknown[]): string | undefined => {
        for (const value of values) {
            if (typeof value === 'string' && value.trim().length > 0) {
                return value.trim();
            }
        }
        return undefined;
    };
    const leftRecent = 标准化角色图片记录(leftSource?.最近生图结果);
    const rightRecent = 标准化角色图片记录(rightSource?.最近生图结果);
    const mergedMap = new Map<string, any>();
    const rightHistorySource = [
        ...(Array.isArray(rightSource?.生图历史) ? rightSource.生图历史 : []),
        ...(rightRecent ? [rightRecent] : [])
    ];
    const leftHistorySource = [
        ...(Array.isArray(leftSource?.生图历史) ? leftSource.生图历史 : []),
        ...(leftRecent ? [leftRecent] : [])
    ];
    [...rightHistorySource, ...leftHistorySource]
        .forEach((item) => {
            const normalized = 标准化角色图片记录(item);
            if (!normalized) return;
            const key = typeof normalized.id === 'string' && normalized.id.trim()
                ? normalized.id.trim()
                : `${normalized.生成时间 || 0}|${normalized.构图 || ''}|${normalized.图片URL || normalized.本地路径 || normalized.原始描述 || ''}`;
            if (mergedMap.has(key)) return;
            mergedMap.set(key, normalized);
        });
    const mergedHistory = Array.from(mergedMap.values()).sort((a, b) => (Number(b?.生成时间) || 0) - (Number(a?.生成时间) || 0));
    const recent = rightRecent || leftRecent || mergedHistory[0];
    const 原始已选头像图片ID = 取首个非空文本值(rightSource?.已选头像图片ID, leftSource?.已选头像图片ID);
    const 原始已选立绘图片ID = 取首个非空文本值(rightSource?.已选立绘图片ID, leftSource?.已选立绘图片ID);
    const 已选背景图片ID = 取首个非空文本值(rightSource?.已选背景图片ID, leftSource?.已选背景图片ID);
    const 角色图片记录可作头像 = (record: any): boolean => (
        record?.构图 === '头像'
        && record?.状态 === 'success'
        && Boolean(record?.id)
    );
    const 角色图片记录可作立绘 = (record: any): boolean => (
        (record?.构图 === '半身' || record?.构图 === '立绘')
        && record?.状态 === 'success'
        && Boolean(record?.id)
    );
    const 已选头像图片ID = mergedHistory.some((item) => item?.id === 原始已选头像图片ID && 角色图片记录可作头像(item))
        ? 原始已选头像图片ID
        : (mergedHistory.find(角色图片记录可作头像)?.id || undefined);
    const 已选立绘图片ID = mergedHistory.some((item) => item?.id === 原始已选立绘图片ID && 角色图片记录可作立绘(item))
        ? 原始已选立绘图片ID
        : (mergedHistory.find(角色图片记录可作立绘)?.id || undefined);
    const rawSecretArchive = 标准化香闺秘档部位档案({
        ...(leftSource?.香闺秘档部位档案 && typeof leftSource.香闺秘档部位档案 === 'object' ? leftSource.香闺秘档部位档案 : {}),
        ...(rightSource?.香闺秘档部位档案 && typeof rightSource.香闺秘档部位档案 === 'object' ? rightSource.香闺秘档部位档案 : {})
    });
    const 香闺秘档部位档案 = 从历史回填NPC香闺秘档部位档案(rawSecretArchive, mergedHistory);
    if (!recent && mergedHistory.length <= 0 && !香闺秘档部位档案 && !已选头像图片ID && !已选立绘图片ID && !已选背景图片ID) {
        return undefined;
    }
    return {
        ...(recent ? { 最近生图结果: recent } : {}),
        ...(mergedHistory.length > 0 ? { 生图历史: mergedHistory } : {}),
        ...(已选头像图片ID ? { 已选头像图片ID } : {}),
        ...(已选立绘图片ID ? { 已选立绘图片ID } : {}),
        ...(已选背景图片ID ? { 已选背景图片ID } : {}),
        ...(香闺秘档部位档案 ? { 香闺秘档部位档案 } : {})
    };
};

type 开局基础衣着槽位 = {
    槽位: '胸部' | '腿部' | '足部';
    部位: '上装' | '下装' | '鞋';
    类别: RegExp;
    古风: { 名称: string; 描述: string };
    现代: { 名称: string; 描述: string };
};

// 名称全部取自预置物品图片库的凡品防具（data/presetItemImages.ts），补出来的衣物自带立绘。
const 开局基础衣着槽位表: 开局基础衣着槽位[] = [
    {
        槽位: '胸部',
        部位: '上装',
        类别: /衣|袍|衫|褂|袄|襖|甲|褙|夹克|外套|卫衣|衬衫|上衣/,
        古风: { 名称: '布衣', 描述: '粗布缝成的日常上衣，浆洗得发白，遮体御寒而已。' },
        现代: { 名称: '轻便夹克', 描述: '一件寻常的日常外套，耐磨耐脏，出门穿着。' }
    },
    {
        槽位: '腿部',
        部位: '下装',
        类别: /裤|袴|裙|裳/,
        古风: { 名称: '粗布长裤', 描述: '粗布长裤，裤脚磨得起毛，不碍行动。' },
        现代: { 名称: '布长裤', 描述: '一条普通的长裤，穿着舒适，适合日常奔波。' }
    },
    {
        槽位: '足部',
        部位: '鞋',
        类别: /鞋|靴|履/,
        古风: { 名称: '布鞋', 描述: '千层底布鞋，走了不少路，鞋底已磨薄。' },
        现代: { 名称: '运动鞋', 描述: '一双旧运动鞋，穿着随便走动不磨脚。' }
    }
];

const 开局兜底衣着已清理标记 = '开局兜底衣着已清理';

/**
 * 开局衣着的第一来源是 AI：提示词要求建档时直接给每个角色生成上装 / 下装 / 鞋。
 * 这里只是全部开局 AI 阶段落盘**之后**的最后一道保险，不是主路径。
 *
 * 只能在开局收尾处调用（见 `openingStoryWorkflow` 的两个终点）。
 * v2.0.14–v2.0.16 把它挂在「应用开场基态 / 2.0 开局角色规范化」这两个 AI 数据落地之前的时点：
 * 那时背包是空的，它先塞进一套硬编码衣物并占住槽位，AI 随后生成的衣物反而成了重复、鞋也穿不上去——
 * 玩家看到的「粗布长裤 ×2」全部来自这里，不是 AI 重复生成。
 *
 * 逐槽位判断：槽位已有可解析的衣物 → 不动；背包里有同类衣物 → 直接穿上；确实没有才补一件。
 */
export const 补齐开局基础衣着 = (role: any, options?: { 题材模式?: unknown }): any => {
    if (!role || typeof role !== 'object') return role;
    const 装备 = role?.装备 && typeof role.装备 === 'object' && !Array.isArray(role.装备) ? role.装备 : null;
    if (!装备) return role;
    const 物品列表: any[] = Array.isArray(role?.物品列表) ? role.物品列表 : (role.物品列表 = []);
    const group = 获取题材模式配置(options?.题材模式).group;
    const 现代题材 = group === 'modern' || group === 'apocalypse';
    for (const { 槽位, 部位, 类别, 古风, 现代 } of 开局基础衣着槽位表) {
        if (!(槽位 in 装备)) continue;
        const 现引用 = 规范化文本(装备[槽位]);
        if (现引用 && 现引用 !== '无' && 物品列表.some((item) => [规范化文本(item?.ID), 规范化文本(item?.名称)].includes(现引用))) {
            continue;
        }
        const 已有 = 物品列表.find((item) => 类别.test(规范化文本(item?.名称)));
        if (已有) {
            装备[槽位] = 规范化文本(已有.ID) || 规范化文本(已有.名称);
            已有.当前装备部位 = 槽位;
            continue;
        }
        const ID = `itm_base_${部位}`;
        const { 名称, 描述 } = 现代题材 ? 现代 : 古风;
        if (!物品列表.some((item) => 规范化文本(item?.ID) === ID)) {
            物品列表.push({ ID, 名称, 类型: '防具', 品质: '凡品', 描述, 堆叠数量: 1, 当前装备部位: 槽位 });
        }
        装备[槽位] = ID;
    }
    return role;
};

/**
 * v2.0.14–v2.0.16 开局存档修复（每个角色只执行一次）。
 *
 * 那几版的兜底衣着在 AI 数据落地前就被写进背包，AI 的衣物随后占了槽位，
 * 兜底那几件（`itm_base_上装/下装/鞋`）成了没人穿的孤儿——这就是玩家截图里的「粗布长裤 ×2」。
 * 判定条件收得很窄：只清「兜底前缀 + 同一槽位已经被别的衣物穿住」的条目。
 * 玩家自己把这件衣服脱下来收进背包（槽位为空）不会被清。
 */
const 去重同名储物容器并同步装备 = (role: any): void => {
    if (!role || !Array.isArray(role.物品列表)) return;
    const isContainer = (item: any) => Boolean(item && (物品本体是储物容器(item) || 规范化文本(item?.类型) === '储物'));
    const equippedStorageRef = 规范化文本(role?.装备?.储物) || 规范化文本(role?.装备?.腰部);
    const groups = new Map<string, any[]>();
    for (const item of role.物品列表) {
        if (!isContainer(item)) continue;
        const nameKey = 规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase();
        if (!nameKey) continue;
        const bucket = groups.get(nameKey) || [];
        bucket.push(item);
        groups.set(nameKey, bucket);
    }

    const removed = new Set<any>();
    for (const bucket of groups.values()) {
        if (bucket.length <= 1) continue;
        const score = (item: any): number => {
            let s = 0;
            if (equippedStorageRef && (规范化文本(item?.ID) === equippedStorageRef || 规范化文本(item?.名称) === equippedStorageRef)) s += 1000;
            if (typeof item?.ID === 'string' && !item.ID.startsWith('bg_item_')) s += 100;
            if (规范化文本(item?.描述)) s += Math.min(80, 规范化文本(item?.描述).length);
            if (Array.isArray(item?.词条列表) && item.词条列表.length > 0) s += 40;
            if (规范化文本(item?.预置图片URL) || 规范化文本(item?.图标)) s += 20;
            return s;
        };
        const sorted = [...bucket].sort((a, b) => score(b) - score(a));
        const keeper = sorted[0];
        for (const dup of sorted.slice(1)) {
            keeper.描述 = 取更优文本(keeper?.描述, dup?.描述);
            if ((!Array.isArray(keeper?.词条列表) || keeper.词条列表.length === 0) && Array.isArray(dup?.词条列表) && dup.词条列表.length > 0) {
                keeper.词条列表 = dup.词条列表;
            }
            if (!规范化文本(keeper?.预置图片URL) && 规范化文本(dup?.预置图片URL)) keeper.预置图片URL = dup.预置图片URL;
            if (!规范化文本(keeper?.图标) && 规范化文本(dup?.图标)) keeper.图标 = dup.图标;
            if (Number(dup?.最大耐久) > Number(keeper?.最大耐久 || 0)) keeper.最大耐久 = dup.最大耐久;
            if (Number(dup?.当前耐久) > Number(keeper?.当前耐久 || 0)) keeper.当前耐久 = dup.当前耐久;
            if (role.装备 && typeof role.装备 === 'object') {
                for (const slot of Object.keys(role.装备)) {
                    const ref = 规范化文本(role.装备[slot]);
                    if (ref && (ref === 规范化文本(dup?.ID) || ref === 规范化文本(dup?.名称))) {
                        role.装备[slot] = keeper.ID;
                    }
                }
            }
            removed.add(dup);
        }
    }
    if (removed.size > 0) {
        role.物品列表 = role.物品列表.filter((item: any) => !removed.has(item));
    }
    const synced = 同步装备字段(role as 角色数据结构);
    role.装备 = synced.装备;
    role.物品列表 = synced.物品列表;
};

const 清理开局兜底衣着孤儿 = (role: any): void => {
    if (!role || (role as any)[开局兜底衣着已清理标记] === true) return;
    (role as any)[开局兜底衣着已清理标记] = true;
    const 装备 = role?.装备 && typeof role.装备 === 'object' && !Array.isArray(role.装备) ? role.装备 : null;
    if (!装备 || !Array.isArray(role?.物品列表) || role.物品列表.length === 0) return;
    const 槽位按部位: Record<string, '胸部' | '腿部' | '足部'> = { 上装: '胸部', 下装: '腿部', 鞋: '足部' };
    const 已被别的衣物穿住 = (item: any): boolean => {
        const 部位 = /^itm_base_(上装|下装|鞋)$/.exec(规范化文本(item?.ID))?.[1];
        if (!部位) return false;
        const 槽位 = 槽位按部位[部位];
        if (!(槽位 in 装备)) return false;
        const 引用 = 规范化文本(装备[槽位]);
        return Boolean(引用) && 引用 !== '无' && 引用 !== 规范化文本(item.ID) && 引用 !== 规范化文本(item.名称);
    };
    if (!role.物品列表.some(已被别的衣物穿住)) return;
    role.物品列表 = role.物品列表.filter((item: any) => !已被别的衣物穿住(item));
};

const 规范化角色物品容器映射 = (rawRole?: any, options?: 玩家BUFF规范化选项): 角色数据结构 => {
    const 装备槽位列表: 装备槽位[] = ['头部', '胸部', '盔甲', '内衬', '腿部', '手部', '足部', '主武器', '副武器', '暗器', '背部', '腰部', '饰品', '储物', '坐骑'];
    const 装备槽位集合 = new Set<string>(装备槽位列表);
    const 槽位ID片段映射: Record<装备槽位, string> = {
        头部: 'head',
        胸部: 'chest',
        盔甲: 'armor',
        内衬: 'inner',
        腿部: 'legs',
        手部: 'hands',
        足部: 'feet',
        主武器: 'main_weapon',
        副武器: 'off_weapon',
        暗器: 'hidden_weapon',
        背部: 'back',
        腰部: 'waist',
        饰品: 'accessory',
        储物: 'storage',
        坐骑: 'mount'
    };
    const 槽位类型映射: Record<装备槽位, '武器' | '防具' | '饰品' | '储物' | '杂物'> = {
        头部: '防具',
        胸部: '防具',
        盔甲: '防具',
        内衬: '防具',
        腿部: '防具',
        手部: '防具',
        足部: '防具',
        主武器: '武器',
        副武器: '武器',
        暗器: '武器',
        背部: '防具',
        腰部: '防具',
        饰品: '饰品',
        储物: '储物',
        坐骑: '杂物'
    };

    const role = 深拷贝(rawRole && typeof rawRole === 'object' ? rawRole : {}) as any;
    (role as any).姓名 = 规范化文本((role as any).姓名);
    (role as any).性别 = 规范化文本((role as any).性别, '男');
    (role as any).年龄 = 取区间整数((role as any).年龄, 16, 0, 9999);
    (role as any).出生日期 = 规范化文本((role as any).出生日期);
    (role as any).称号 = 规范化文本((role as any).称号);
    (role as any).境界 = 规范化境界显示文本((role as any).境界);
    (role as any).境界层级 = Math.max(0, 规范化整数((role as any).境界层级, 1));
    if (
        (role as any).灵根 !== undefined
        || (role as any).灵根资质 !== undefined
        || (role as any).当前灵力 !== undefined
        || (role as any).最大灵力 !== undefined
        || (role as any).当前神识 !== undefined
        || (role as any).最大神识 !== undefined
        || (role as any).丹田状态 !== undefined
        || (role as any).道基状态 !== undefined
        || (role as any).心魔值 !== undefined
        || (role as any).功德 !== undefined
        || (role as any).业力 !== undefined
    ) {
        (role as any).灵根 = 规范化文本((role as any).灵根, '未鉴定灵根');
        (role as any).灵根资质 = 规范化文本((role as any).灵根资质, '未鉴定');
        (role as any).最大灵力 = Math.max(0, 规范化数值((role as any).最大灵力, 0));
        (role as any).当前灵力 = Math.max(0, 规范化数值((role as any).当前灵力, 0));
        (role as any).最大神识 = Math.max(0, 规范化数值((role as any).最大神识, 0));
        (role as any).当前神识 = Math.max(0, 规范化数值((role as any).当前神识, 0));
        (role as any).丹田状态 = 规范化文本((role as any).丹田状态, '稳定');
        (role as any).道基状态 = 规范化文本((role as any).道基状态, '未筑道基');
        (role as any).心魔值 = Math.max(0, 规范化数值((role as any).心魔值, 0));
        (role as any).功德 = 规范化数值((role as any).功德, 0);
        (role as any).业力 = 规范化数值((role as any).业力, 0);
    }
    (role as any).所属门派ID = 规范化文本((role as any).所属门派ID, 'none');
    (role as any).门派职位 = 规范化文本((role as any).门派职位, '无');
    (role as any).门派贡献 = Math.max(0, 规范化整数((role as any).门派贡献, 0));
    (role as any).当前精力 = Math.max(0, 规范化数值((role as any).当前精力, 0));
    (role as any).最大精力 = Math.max(0, 规范化数值((role as any).最大精力, 0));
    const 当前资源类型 = 当前题材默认值().resourceTypes;
    if (当前资源类型.includes('内力')) {
        (role as any).当前内力 = Math.max(0, 规范化数值((role as any).当前内力, 0));
        (role as any).最大内力 = Math.max(0, 规范化数值((role as any).最大内力, 0));
    }
    if (当前资源类型.includes('体力')) {
        (role as any).当前体力 = Math.max(0, 规范化数值((role as any).当前体力, 0));
        (role as any).最大体力 = Math.max(0, 规范化数值((role as any).最大体力, 0));
    }
    if (当前资源类型.includes('理智')) {
        (role as any).当前理智 = Math.max(0, 规范化数值((role as any).当前理智, 0));
        (role as any).最大理智 = Math.max(0, 规范化数值((role as any).最大理智, 0));
    }
    if (当前资源类型.includes('弹药')) {
        (role as any).当前弹药 = Math.max(0, 规范化数值((role as any).当前弹药, 0));
        (role as any).最大弹药 = Math.max(0, 规范化数值((role as any).最大弹药, 0));
    }
    (role as any).当前饱腹 = Math.max(0, 规范化数值((role as any).当前饱腹, 0));
    (role as any).最大饱腹 = Math.max(0, 规范化数值((role as any).最大饱腹, 0));
    (role as any).当前口渴 = Math.max(0, 规范化数值((role as any).当前口渴, 0));
    (role as any).最大口渴 = Math.max(0, 规范化数值((role as any).最大口渴, 0));
    (role as any).当前负重 = Math.max(0, 规范化数值((role as any).当前负重, 0));
    (role as any).最大负重 = Math.max(0, 规范化数值((role as any).最大负重, 0));
    (role as any).力量 = 规范化数值((role as any).力量, 0);
    (role as any).敏捷 = 规范化数值((role as any).敏捷, 0);
    (role as any).体质 = 规范化数值((role as any).体质, 0);
    (role as any).根骨 = 规范化数值((role as any).根骨, 0);
    (role as any).悟性 = 规范化数值((role as any).悟性, 0);
    (role as any).福源 = 规范化数值((role as any).福源, 0);
    (role as any).当前经验 = Math.max(0, 规范化数值((role as any).当前经验, 0));
    (role as any).升级经验 = Math.max(0, 规范化数值((role as any).升级经验, 0));
    (role as any).当前坐标X = 规范化数值((role as any).当前坐标X, 0);
    (role as any).当前坐标Y = 规范化数值((role as any).当前坐标Y, 0);
    (role as any).天赋列表 = 标准化天赋列表((role as any).天赋列表);
    (role as any).出身背景 = 标准化出身背景((role as any).出身背景);
    规范化角色身体部位字段(role);
    if (typeof (role as any).外貌 !== 'string' || !(role as any).外貌.trim()) {
        (role as any).外貌 = '相貌平常，衣着朴素。';
    }
    if (typeof (role as any).性格 !== 'string' || !(role as any).性格.trim()) {
        (role as any).性格 = '谨慎沉稳。';
    }
    const rawMoney = (role as any).金钱 && typeof (role as any).金钱 === 'object' ? (role as any).金钱 : {};
    const 默认货币 = 当前题材默认值().currency;
    (role as any).金钱 = { ...默认货币 };
    Object.entries(rawMoney).forEach(([key, value]) => {
        if ((typeof value === 'number' || (typeof value === 'string' && value.trim())) && Number.isFinite(Number(value))) {
            (role as any).金钱[key] = 规范化货币数值(value);
        }
    });
    // 先读取存档自身的题材别名，避免补入的默认「铜钱: 0」遮住「下品灵石」等旧档字段。
    const savedTiers = 规范化角色金钱(rawMoney);
    for (const [tier, aliases] of Object.entries(题材货币字段别名)) {
        if ([tier, ...aliases].some((key) => Object.hasOwn(rawMoney, key))) (role as any).金钱[tier] = savedTiers[tier];
    }
    (role as any).玩家BUFF = 标准化玩家BUFF列表((role as any).玩家BUFF, options);
    const rawBreakthroughs = Array.isArray((role as any).突破条件) ? (role as any).突破条件 : [];
    (role as any).突破条件 = rawBreakthroughs
        .map((item: any, idx: number) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            const 名称 = 规范化文本(item?.名称);
            const 描述 = 规范化文本(item?.描述);
            const 要求 = 规范化文本(item?.要求);
            const 当前进度 = 规范化文本(item?.当前进度);
            if (!名称 && !描述 && !要求 && !当前进度) return null;
            return {
                索引: idx,
                名称,
                描述,
                要求,
                当前进度
            };
        })
        .filter(Boolean)
        .map((item: any, idx: number) => ({ ...item, 索引: idx }));
    (role as any).功法列表 = 标准化功法列表((role as any).功法列表);
    (role as any).功法装配 = 规范化功法装配((role as any).功法列表, (role as any).功法装配, {
        禁止自动补装: (role as any).功法装配手动管理 === true
    });
    (role as any).技艺 = 标准化角色技艺((role as any).技艺);

    // 兜底：如果技艺全为"未入门/熟练度0"，根据角色信息自动给基础值
    const 技艺列表 = (role as any).技艺 as Array<{ 名称: string; 等级: string; 熟练度: number; 描述: string }>;
    const 全部为零 = 技艺列表.every((s) => s.熟练度 === 0 && (s.等级 === '未入门' || !s.等级));
    if (全部为零) {
        应用出身天赋技艺推断(技艺列表, {
            seed: [
                role?.姓名,
                role?.性别,
                role?.出身背景?.名称,
                role?.所属门派ID,
                role?.称号
            ].map((value) => 规范化文本(value)).join('|'),
            text: [
                role?.出身背景?.名称,
                role?.出身背景?.描述,
                role?.出身背景?.效果,
                role?.所属门派ID,
                role?.性格,
                role?.外貌,
                role?.称号
            ].map((value) => 规范化文本(value)).join(' '),
            talents: role?.天赋列表,
            background: role?.出身背景,
            major: true,
            reasonLabel: '因天赋与出身经历'
        });
    }

    const rawEquip = role?.装备 && typeof role.装备 === 'object' ? role.装备 : ({} as any);
    const 合并装备: Record<string, any> = {
        ...武侠装备模板,
        ...当前题材默认值().equipment,
        ...(rawEquip as any)
    };
    const 是空装备引用 = (val: unknown): boolean => {
        const s = 规范化文本(val as any);
        return !s || s === '无';
    };
    const 已迁移旧别名槽位 = new Set<string>([
        '背包', '副法宝', '项链', '戒指', '主法宝', '飞剑', '法袍', '上装', '下装', '灵兽'
    ]);
    const 桥接别名槽位 = (target: 装备槽位, aliases: string[]) => {
        if (!是空装备引用(合并装备[target])) return;
        for (const alias of aliases) {
            if (!是空装备引用(合并装备[alias])) {
                合并装备[target] = 合并装备[alias];
                break;
            }
        }
    };
    桥接别名槽位('储物', ['背包']);
    桥接别名槽位('饰品', ['副法宝', '项链', '戒指']);
    桥接别名槽位('主武器', ['主法宝', '飞剑']);
    桥接别名槽位('盔甲', ['法袍']);
    桥接别名槽位('胸部', ['上装']);
    桥接别名槽位('腿部', ['下装']);
    桥接别名槽位('坐骑', ['灵兽']);
    const 规范装备对象: Record<string, any> = Object.fromEntries(装备槽位列表.map((slot) => [slot, 合并装备[slot] ?? '无']));
    for (const [extraKey, extraVal] of Object.entries(rawEquip as Record<string, any>)) {
        if (!装备槽位集合.has(extraKey as 装备槽位) && !已迁移旧别名槽位.has(extraKey) && extraVal !== undefined) {
            规范装备对象[extraKey] = extraVal;
        }
    }
    role.装备 = 规范装备对象;

    const sourceList = Array.isArray(role?.物品列表) ? role.物品列表 : [];

    let deduped: any[] = [];
    const seenIds = new Set<string>();
    // 记录旧名和已被正式档案替代的临时 ID，让装备栏继续指向原来那件物品。
    const 旧名称到物品ID = new Map<string, string>();
    const normalizedItems = new Map<any, any>();
    sourceList.forEach((item: any, idx: number) => {
        if (item && typeof item === 'object' && Object.prototype.hasOwnProperty.call(item, '堆叠数量') && 规范化整数(item?.堆叠数量, 1) <= 0) return;
        const normalizedItem = 规范化单个物品(item, idx);
        if (!normalizedItem) return;
        const 原名 = typeof item?.名称 === 'string' ? item.名称.trim() : '';
        if (原名 && 原名 !== normalizedItem.名称) 旧名称到物品ID.set(原名, normalizedItem.ID);
        normalizedItems.set(normalizedItem, item);
    });
    const 正式物品 = [...normalizedItems.keys()].filter(item => !item.待补装备引用);
    for (const item of normalizedItems.keys()) {
        if (item.待补装备引用) {
            const 引用 = item.待补装备引用;
            const 按ID = 正式物品.find(entry => entry.ID === 引用 || entry.ID === item.ID);
            const 同名候选 = !按ID && options?.补建缺失装备引用
                ? 正式物品.filter(entry => 物品引用名相同(entry.名称, 引用) && (!entry.当前装备部位 || entry.当前装备部位 === item.当前装备部位))
                : [];
            const 正式 = 按ID || (同名候选.length === 1 ? 同名候选[0] : undefined);
            if (正式) {
                // 正式档案优先，期间已写入临时条目的图片、耐久等已有数据也随原件承接。
                Object.assign(正式, 规范化单个物品({ ...item, ...normalizedItems.get(正式), ID: 正式.ID, 待补装备引用: undefined }, 0));
                delete 正式.待补装备引用;
                旧名称到物品ID.set(item.ID, 正式.ID);
                旧名称到物品ID.set(引用, 正式.ID);
                continue;
            }
        }
        const id = item.ID;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        deduped.push(item);
    }
    // 首次合并同样要保护装备栏引用：此时装备引用尚未解析、也没有保护集合传入，
    // 若 装备.坐骑 引用 horse2 而同名 horse1/horse2 都未带 当前装备部位，
    // 堆叠合并会把 horse2 并进 horse1，随后装备解析找不到 horse2、独立属性丢失。
    // 按装备栏当前引用（ID 与名称）预先建保护集合传入。
    const 首次合并装备引用集合 = new Set<any>();
    for (const refValue of Object.values((role as any).装备 || {})) {
        const ref = 规范化文本(refValue as any);
        if (!ref || ref === '无') continue;
        // 临时 ID 可能已通过 待补装备引用 迁移到正式物品（映射见上），先解析再匹配，
        // 否则正式物品不在保护集合内，同名堆叠会把它并走导致迁移后引用悬空。
        const 解析ID = 旧名称到物品ID.get(ref);
        const 引用键 = new Set([ref, ...(解析ID ? [解析ID] : [])]);
        for (const item of deduped) {
            if (引用键.has(规范化文本(item?.ID)) || 物品引用名相同(item?.名称, ref)) {
                首次合并装备引用集合.add(item);
            }
        }
    }
    // 开局窗口：AI 把背景物品具体化重述后又被自动装备（诊断单里「粗布旧储物袋」=Item001
    // 穿在腰部），它会进入装备引用保护集合，导致 bg 归并把它当成独立装备实体，背包
    // 于是出现 bg+AI 两条。这里先把装备槽位重定向到 bg 条目 ID、解除保护，再交给下面的归并吸收。
    if (options?.补建缺失装备引用 === true) {
        const 名键 = (item: any): string => 规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase();
        const bg候选 = deduped.filter((item: any) => (
            typeof item?.ID === 'string' && item.ID.startsWith('bg_item_')
            && !首次合并装备引用集合.has(item) && !item?.待补装备引用 && !item?.当前装备部位
        ));
        for (const item of [...deduped]) {
            if (!item || typeof item?.ID !== 'string' || item.ID.startsWith('bg_item_') || item.ID.startsWith('itm_equip_')) continue;
            if (item.待补装备引用) continue;
            // 注意：不能因为「已在装备引用保护集合」就跳过——诊断单里正是被自动装备的
            // 粗布旧储物袋（腰部=Item001）需要与背景旧储物袋合并；这类条目本段会重定向后解保护。
            const key = 名键(item);
            if (key.length < 2) continue;
            const 命中 = bg候选.filter((bg: any) => {
                const bgKey = 名键(bg);
                return bgKey.length >= 2 && key.includes(bgKey);
            });
            if (命中.length !== 1) continue;
            const bg = 命中[0];
            let 被引用 = false;
            for (const slot of 装备槽位列表) {
                const ref = 规范化文本((role as any).装备?.[slot]);
                if (ref === 规范化文本(item.ID) || ref === 规范化文本(item.名称)) {
                    (role as any).装备[slot] = bg.ID;
                    被引用 = true;
                }
            }
            if (!被引用 && !item.当前装备部位) continue;
            delete item.当前装备部位;
            首次合并装备引用集合.delete(item);
            // 从 bg 候选移除，避免后续条目再命中同一 bg。
            const idx = bg候选.indexOf(bg);
            if (idx >= 0) bg候选.splice(idx, 1);
        }
    }
    // 开局窗口（建档/首轮 AI 回话）里 AI push 的背景物品是「具体化重述」而非第二份实物，
    // bg 归并时不能再累加数量，否则剧情只发一份残卷、背包却显示堆叠 2。
    deduped = 合并同名可堆叠物品(deduped, 首次合并装备引用集合, {
        背景重述不累加: options?.补建缺失装备引用 === true
    });

    const uniqueByName = new Map<string, any>();
    deduped = deduped.filter((item) => {
        if (!是否唯一剧情道具(item)) return true;
        const key = 规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase();
        if (!key) return true;
        if (uniqueByName.has(key)) return false;
        uniqueByName.set(key, item);
        return true;
    });

    const itemById = new Map<string, any>(deduped.map((item) => [item.ID, item]));

    const findItemByRef = (idOrName: string, slot: string): any | undefined => {
        const byId = itemById.get(idOrName);
        if (byId) return byId;
        const byName = deduped.find((item) => item?.名称 === idOrName);
        if (byName) return byName;
        // AI 仍可能按正文协议把装备引用写成《粗布青衫》；档案里的名称已去掉引用括号，按去括号后的名字再找一次。
        const byStrippedName = deduped.find((item) => 物品引用名相同(item?.名称, idOrName));
        if (byStrippedName) return byStrippedName;
        // 名称迁移兜底：历史补建物品的旧 ID 名仍可能被装备栏引用。
        const 迁移ID = 旧名称到物品ID.get(idOrName);
        if (迁移ID) return itemById.get(迁移ID);
        // 独立变量可能整体替换背包，留下先前按引用生成的装备 ID。由同一槽位和真实名称/ID 验算。
        if (!idOrName.startsWith('itm_equip_')) return undefined;
        const candidates = deduped.filter(item => [item.ID, item.名称].some(ref => 生成装备补建物品ID(ref, slot) === idOrName));
        return candidates.length === 1 ? candidates[0] : undefined;
    };
    const equippedByItemId = new Map<string, 装备槽位>();
    // 同一个缺失引用（例如两个槽位都写 Item001）只补建一次，后续槽位复用同一物品。
    const 补建引用映射 = new Map<string, string>();
    装备槽位列表.forEach((slot) => {
        const rawRef = (role.装备 as any)[slot];
        const normalizedRef = typeof rawRef === 'string' ? rawRef.trim() : '';
        if (!normalizedRef || normalizedRef === '无') {
            (role.装备 as any)[slot] = '无';
            return;
        }
        (role.装备 as any)[slot] = normalizedRef;
        const matched = findItemByRef(normalizedRef, slot);
        if (!matched?.ID) {
            const 已补建ID = 补建引用映射.get(normalizedRef);
            if (已补建ID) {
                // 复用本轮已补建的物品，让它进入已有的「同物品不能占两个槽位」保护。
                (role.装备 as any)[slot] = 已补建ID;
                const occupiedSlot = equippedByItemId.get(已补建ID);
                if (occupiedSlot && occupiedSlot !== slot) {
                    (role.装备 as any)[slot] = '无';
                    return;
                }
                equippedByItemId.set(已补建ID, slot);
                return;
            }
            // 默认契约：缺失物品对象的装备引用不补建占位装备（见 __tests__/equipmentFallback.test.ts）。
            // 仅当调用方显式要求（开局首轮初始化）才补建一条最小可用物品，避免玩家看到
            // 「变量面板里生成了装备、身上和背包却都空」。
            if (!options?.补建缺失装备引用) {
                (role.装备 as any)[slot] = '无';
                return;
            }
            // 引用值是 ID 形态时（模型写了 Item001 / itm_equip_xxx）不能把它当物品名展示，
            // 否则面板上就是「主武器 Item001」。用槽位兜底成可读名字。
            const 名称 = 装备引用是编号(normalizedRef) ? slot : normalizedRef;
            const 类型 = 槽位类型映射[slot];
            const 补建物品 = 规范化单个物品({
                ID: 生成装备补建物品ID(normalizedRef, slot),
                名称,
                类型,
                待补装备引用: normalizedRef,
                品质: '凡品',
                描述: 装备简述(名称, 类型),
                堆叠数量: 1,
                是否可堆叠: false
            }, deduped.length);
            if (!补建物品?.ID) {
                (role.装备 as any)[slot] = '无';
                return;
            }
            deduped.push(补建物品);
            itemById.set(补建物品.ID, 补建物品);
            补建引用映射.set(normalizedRef, 补建物品.ID);
            (role.装备 as any)[slot] = 补建物品.ID;
            equippedByItemId.set(补建物品.ID, slot);
            return;
        }
        const existedSlot = equippedByItemId.get(matched.ID);
        if (existedSlot && existedSlot !== slot) {
            (role.装备 as any)[slot] = '无';
            return;
        }
        (role.装备 as any)[slot] = matched.ID;
        equippedByItemId.set(matched.ID, slot);
    });

    // 确保物品列表中的装备部位字段与装备栏一致
    deduped.forEach((item) => {
        const equipSlot = equippedByItemId.get(item.ID);
        if (equipSlot) {
            item.当前装备部位 = equipSlot;
        } else {
            delete item.当前装备部位;
        }
    });

    const autoEquippedRole = 自动装备最佳装备({ ...(role as any), 物品列表: deduped } as 角色数据结构) as any;
    role.装备 = autoEquippedRole.装备;
    deduped = Array.isArray(autoEquippedRole.物品列表) ? autoEquippedRole.物品列表 : deduped;
    equippedByItemId.clear();
    deduped.forEach((item) => {
        const equipSlot = 装备槽位集合.has(item?.当前装备部位) ? item.当前装备部位 as 装备槽位 : undefined;
        if (equipSlot && item?.ID) equippedByItemId.set(item.ID, equipSlot);
    });

    const 图片档案 = (() => {
        const source = role?.图片档案 && typeof role.图片档案 === 'object' && !Array.isArray(role.图片档案)
            ? role.图片档案
            : null;
        return 合并角色图片档案对象(
            role?.最近生图结果 && typeof role.最近生图结果 === 'object'
                ? { 最近生图结果: role.最近生图结果 }
                : undefined,
            source
        );
    })();

    if (图片档案) {
        (role as any).图片档案 = 图片档案;
        (role as any).最近生图结果 = 图片档案.最近生图结果;
    } else {
        const hadArchive = Boolean(role?.图片档案);
        const hadRecent = Boolean(role?.最近生图结果);
        if (hadArchive || hadRecent) {
            console.warn('[状态规范化] 图片档案合并后为空，保留原始档案避免丢失', {
                角色名: (role as any)?.姓名 || 'unknown',
                hadArchive,
                hadRecent,
                archiveKeys: hadArchive ? Object.keys(role.图片档案 || {}) : [],
                recentStatus: (role as any)?.最近生图结果?.状态 || 'none',
                recentHasUrl: Boolean((role as any)?.最近生图结果?.图片URL),
                recentHasPath: Boolean((role as any)?.最近生图结果?.本地路径)
            });
        } else {
            delete (role as any).图片档案;
            delete (role as any).最近生图结果;
        }
    }

    const topicProfile = 获取题材模式配置(options?.题材模式);
    const shouldStripCultivationPills = topicProfile.group === 'modern'
        || topicProfile.group === 'apocalypse'
        || 角色疑似现代或末日题材(role);
    role.物品列表 = deduped.filter((item: any) => {
        const id = 规范化文本(item?.ID);
        const name = 规范化文本(item?.名称);
        if (options?.启用饱腹口渴系统 === false && (生存补给预设名称集合.has(name) || id === 'auto_pill_bigu' || id === 'auto_survival_water' || id === 'auto_survival_biscuit')) {
            return false;
        }
        if (shouldStripCultivationPills && id.startsWith('auto_') && (古风丹药预设名称集合.has(name) || 题材现代化时应移除古风丹药(item))) {
            return false;
        }
        return true;
    });
    // 若出身背景定义了必投资产，使用背景资产并跳过系统自动预设（仅首次生效）
    const 背景初始物品 = (role as any)?.出身背景?.初始物品;
    const 背景开局货币 = (role as any)?.出身背景?.开局货币;
    const 背景接管开局资产 = Array.isArray(背景初始物品) || Array.isArray(背景开局货币);
    const 是否已补过背景物 = (role as any).已补齐系统丹药预设 === true;
    let 本轮背景资产已落地 = false;
    if (背景接管开局资产 && !是否已补过背景物) {
        const 背景物品 = (Array.isArray(背景初始物品) ? 背景初始物品 : [])
            .map((entry: any) => {
                const name = 规范化文本(entry?.名称);
                const type = 规范化文本(entry?.类型);
                if (!name) return null;
                const 货币展开 = 展开背景货币代理物品(name, type, options?.题材模式);
                if (货币展开?.length) {
                    const typedCount = typeof entry?.数量 === 'number' && entry.数量 > 0 ? entry.数量 : 1;
                    const expanded = 货币展开.map((currencyEntry) => ({
                        ...currencyEntry,
                        数量: currencyEntry.数量 * typedCount,
                        描述: 规范化文本(entry?.描述) || currencyEntry.描述,
                        类型: type || currencyEntry.类型,
                    }));
                    return expanded.map((currencyEntry) => 构建背景货币实体物品(currencyEntry));
                }
                return {
                    ID: `bg_item_${name}`,
                    名称: name,
                    数量: typeof entry?.数量 === 'number' && entry.数量 > 0 ? entry.数量 : 1,
                    描述: 规范化文本(entry?.描述) || '',
                    类型: type || '杂物',
                    品质: '凡品',
                    重量: 0.1,
                    堆叠数量: typeof entry?.数量 === 'number' && entry.数量 > 0 ? entry.数量 : 1,
                    是否可堆叠: true,
                    最大堆叠: 99,
                    当前耐久: 1,
                    最大耐久: 1,
                    词条列表: [],
                } as any;
            })
            .flat()
            .filter(Boolean);
        const 背景货币物品 = (Array.isArray(背景开局货币) ? 背景开局货币 : [])
            .map((entry: 背景开局货币) => 构建背景开局货币物品(entry, {
                seed: [role?.姓名, role?.出身背景?.名称, role?.出身背景?.描述].map((value) => 规范化文本(value)).join('|')
            }))
            .flat()
            .filter(Boolean);
        // 用背景必投资产替换当前物品列表（不含自动预设丹药和默认货币）。
        // 但装备栏正在引用的物品必须保留：模型同一批命令里既 set 了装备、又 push 了对应物品，
        // 整体替换会把它们冲掉，下一轮就只能按引用名补建出「主武器 Item001 / 耐久 0」这类空壳。
        const 装备引用值集合 = new Set(
            Object.values((role as any).装备 || {})
                .map((value) => 规范化文本(value))
                .filter((value) => value && value !== '无')
        );
        const 被装备引用物品 = (Array.isArray(role.物品列表) ? role.物品列表 : []).filter((item: any) => (
            装备引用值集合.has(规范化文本(item?.ID))
            || 装备引用值集合.has(规范化文本(item?.名称))
        ));
        const 待发背景物品 = 背景物品.flatMap((entry: any) => {
            const 同件装备 = 被装备引用物品.filter((item: any) => item.待补装备引用
                && (item.待补装备引用 === entry.ID || item.待补装备引用 === entry.名称));
            if (同件装备.length !== 1) return [entry];
            const equipped = 同件装备[0];
            equipped.名称 = entry.名称;
            if (entry.描述) equipped.描述 = entry.描述;
            delete equipped.待补装备引用;
            // 已穿戴的这一件就是背景发放的物品，多件时剩余份数仍进背包。
            const 剩余 = entry.堆叠数量 - 1;
            return 剩余 > 0 ? [{ ...entry, 数量: 剩余, 堆叠数量: 剩余 }] : [];
        });
        const 装备链保护集合 = new Set(被装备引用物品);
        // 自动装备最佳装备（上方 2108 附近）会把 AI 同名条目自动穿到腰部/坐骑等槽位，
        // 使其进入被装备引用物品并被装备链保护集合挡住 bg 归并 → 背包出现 bg+AI 两条同名词目。
        // 处理：AI 自带 ID 的同名词目（排除 itm_equip_ 前缀的装备补建/承接实体）若与即将发放的
        // bg 条目同名，先把装备槽位重定向到 bg 条目 ID、解除其保护标记，再由下方归并吸收——
        // 引用不悬空，背包只剩一条。
        const 即将发放背景物品 = 待发背景物品 as any[];
        if (Array.isArray(即将发放背景物品) && 即将发放背景物品.length > 0) {
            const bgNameSet = new Set(
                即将发放背景物品.map((entry: any) => 规范化文本(entry?.名称)).filter(Boolean)
            );
            // 「唯一对应」守卫：同名已装备候选只有与 bg 条目一一对应时才允许吸收。
            // 若两件同名已装备物品（如主/副武器都叫青锋剑）同时命中一个 bg 条目，
            // 吸收会把两个槽位重定向到同一 ID 并把两件属性并进一条——绕过
            // 「同一物品不能占两个槽位」保护且丢失第二件的独立数值。
            // 此时保持现状（两件独立、槽位各自指向），归并函数的保护集合会挡住它们。
            // 判定键必须与归并函数一致（去空白 + 小写）：否则「青锋剑」与「青 锋 剑」
            // 这种仅空白差异的同名对不会被计为冲突，两件都会被吸收进同一 bg 条目。
            const 装备同名判定键 = (item: any): string => 规范化文本(item?.名称).replace(/\s+/g, '').toLowerCase();
            const 同名装备候选计数 = new Map<string, number>();
            for (const item of 被装备引用物品) {
                const nameKey = 规范化文本(item?.名称);
                if (!nameKey || !bgNameSet.has(nameKey)) continue;
                if (typeof item?.ID === 'string' && item.ID.startsWith('itm_equip_')) continue;
                if (item?.待补装备引用) continue;
                const 判定键 = 装备同名判定键(item);
                同名装备候选计数.set(判定键, (同名装备候选计数.get(判定键) || 0) + 1);
            }
            const bg同名计数 = new Map<string, number>();
            for (const entry of 即将发放背景物品) {
                const 判定键 = 装备同名判定键(entry);
                if (!判定键) continue;
                bg同名计数.set(判定键, (bg同名计数.get(判定键) || 0) + 1);
            }
            const 吸收候选 = 被装备引用物品.filter((item: any) => {
                const nameKey = 规范化文本(item?.名称);
                if (!nameKey || !bgNameSet.has(nameKey)) return false;
                if (typeof item?.ID === 'string' && item.ID.startsWith('itm_equip_')) return false;
                if (item?.待补装备引用) return false;
                // 唯一对应：同名候选恰好 1 件、同名 bg 条目恰好 1 条。
                const 判定键 = 装备同名判定键(item);
                return 同名装备候选计数.get(判定键) === 1 && bg同名计数.get(判定键) === 1;
            });
            for (const absorbItem of 吸收候选) {
                for (const slot of 装备槽位列表) {
                    if (规范化文本((role as any).装备?.[slot]) === 规范化文本(absorbItem.ID)
                        || 规范化文本((role as any).装备?.[slot]) === 规范化文本(absorbItem.名称)) {
                        const bgEntry = 即将发放背景物品.find((entry: any) => 规范化文本(entry?.名称) === 规范化文本(absorbItem.名称));
                        if (bgEntry?.ID) (role as any).装备[slot] = bgEntry.ID;
                    }
                }
                delete absorbItem.当前装备部位;
                const refIndex = 被装备引用物品.indexOf(absorbItem);
                if (refIndex >= 0) 被装备引用物品.splice(refIndex, 1);
                装备链保护集合.delete(absorbItem);
                // 吸收后清单里仍会带上它（deduped 引用），靠归并函数的 bg 索引吸收；
                // 但 2238 的输入只含 待发背景物品/背景货币物品/被装备引用物品，
                // 被 splice 掉的 AI 条目不会进入输入——改为直接并入待发背景物品，让归并承接其字段。
                即将发放背景物品.push(absorbItem);
            }
        }
        role.物品列表 = 合并同名可堆叠物品([...待发背景物品, ...背景货币物品, ...被装备引用物品], 装备链保护集合);
        (role as any).已补齐系统丹药预设 = true;
        本轮背景资产已落地 = true;
    } else {
        // 只有角色身上从未被系统补过（已补齐系统丹药预设 !== true）才补一次。
        // 用户反馈：丹药用完后下回合又出来了——根因就是这里每回合都补一次。
        const 是否已补过 = (role as any).已补齐系统丹药预设 === true;
        if (!是否已补过) {
            const 自动补齐题材模式 = shouldStripCultivationPills
                && topicProfile.group !== 'apocalypse'
                && options?.启用饱腹口渴系统 !== false
                ? '末日丧尸'
                : options?.题材模式;
            role.物品列表 = 补齐自动丹药预设(role.物品列表, {
                启用饱腹口渴系统: options?.启用饱腹口渴系统,
                题材模式: 自动补齐题材模式
            });
            (role as any).已补齐系统丹药预设 = true;
        }
    }
    (role as any).金钱 = 从物品列表汇总角色货币(
        role.物品列表,
        本轮背景资产已落地 ? 构建零值货币模板(默认货币) : ((role as any).金钱 || {})
    );
    // 多体系钱袋是独立的单位余额，旧版三层货币汇总仅处理数值字段。
    if (rawMoney.货币桶 && typeof rawMoney.货币桶 === 'object' && !Array.isArray(rawMoney.货币桶)) {
        (role as any).金钱.货币桶 = rawMoney.货币桶;
    }
    // 占位数值收口：归并完成后统一补耐久/价值，避免把 AI 给出的真实数值顶成默认值
    if (Array.isArray(role.物品列表)) {
        role.物品列表.forEach((item: any) => 补足物品占位数值(item));
        // 残破/半截类单价若倒挂高于同型完好品（AI 直接给值时会绕过底价折算），统一压回完好品三成。
        收口损坏物品比价(role.物品列表);
    }
    // 衣物不再在这里补：AI 建档时直接生成，兜底只在开局全部阶段落盘后由 `补齐开局基础衣着` 收尾。
    // 这里只修复 v2.0.14–v2.0.16 留下的兜底孤儿衣物（每个角色一次）。
    清理开局兜底衣着孤儿(role);
    去重同名储物容器并同步装备(role);
    role.当前负重 = 清理旧储物字段并重算负重(role.物品列表);
    同步角色储物负重上限(role);
    // 多货币汇率系统：迁移旧单位名到新 ID
    迁移货币桶旧单位名((role as any).金钱?.货币桶, 获取展开货币系统(_当前运行时配置));
    return role;
};

/** 多货币汇率系统：将货币桶中已废弃的单位名迁移到新 ID（通过 aliases 匹配） */
const 迁移货币桶旧单位名 = (货币桶: any, expandedSystem: ExpandedCurrencySystem | undefined): void => {
    if (!expandedSystem || !货币桶 || typeof 货币桶 !== 'object') return;
    for (const [systemId, units] of Object.entries(货币桶)) {
        if (!expandedSystem.systems[systemId] || !units || typeof units !== 'object' || Array.isArray(units)) continue;
        for (const unitId of Object.keys(units as any)) {
            if (expandedSystem.systems[systemId].units[unitId]) continue;
            const matched = Object.entries(expandedSystem.systems[systemId].units)
                .find(([_, u]) => u.displayName === unitId || u.aliases?.includes(unitId));
            if (matched) {
                console.warn(`[货币桶] 迁移: ${systemId}.${unitId} → ${matched[0]}`);
                // 规范 ID 是交易使用的账本键；只有旧档中不存在规范键时才从别名迁入。
                if (!Object.hasOwn(units, matched[0])) (units as any)[matched[0]] = (units as any)[unitId];
                delete (units as any)[unitId];
            }
        }
    }
};

const 取首个非空文本 = (...values: unknown[]): string | undefined => {
    for (const value of values) {
        if (typeof value === 'string' && value.trim().length > 0) {
            return value.trim();
        }
    }
    return undefined;
};

const 取字段文本 = (obj: any, key: string): string | undefined => {
    return typeof obj?.[key] === 'string' ? obj[key].trim() : undefined;
};

const 解析任意时间字段 = (raw: unknown): string | undefined => {
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return undefined;
        return normalizeCanonicalGameTime(trimmed) || trimmed;
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const structured = 结构化时间转标准串(raw);
        if (!structured) return undefined;
        return normalizeCanonicalGameTime(structured) || structured;
    }
    return undefined;
};

const 读取胸部描述 = (obj: any): string | undefined => {
    return 取字段文本(obj, '胸部描述');
};

const 读取小穴描述 = (obj: any): string | undefined => {
    return 取字段文本(obj, '小穴描述');
};

const 读取屁穴描述 = (obj: any): string | undefined => {
    return 取字段文本(obj, '屁穴描述');
};

const 读取肉棒描述 = (obj: any): string | undefined => {
    return 取字段文本(obj, '肉棒描述');
};

const 读取男娘设定 = (obj: any): string | undefined => {
    return 取字段文本(obj, '男娘设定');
};

const 读取扶她设定 = (obj: any): string | undefined => {
    return 取字段文本(obj, '扶她设定');
};

const 读取性癖 = (obj: any): string | undefined => {
    const text = 取字段文本(obj, '性癖');
    if (!text || /^(未知|不详|待定|待开发|暂无记录|无)$/u.test(text)) return undefined;
    return text;
};

const 读取敏感点 = (obj: any): string | undefined => {
    const text = 取字段文本(obj, '敏感点');
    if (!text || /^(未知|不详|待定|待开发|暂无记录|无)$/u.test(text)) return undefined;
    return text;
};

/** 姿色等级枚举：女性 名器录查表用；男性为对应参照档。 */
const 女性姿色等级列表 = ['凡姿', '秀美', '佳人', '绝色', '天仙'] as const;
const 男性姿色等级列表 = ['凡貌', '清朗', '俊美', '绝世', '谪仙'] as const;

/** 姿色等级兜底：AI 未写或写错枚举时，按角色定位稳定分配（主要角色偏高档、路人偏中低档），同名同角色结果恒定。 */
const 推断姿色等级 = (npc: any, 性别文本: string): string => {
    const 是女性系 = 性别文本 === '女' || 性别文本 === '扶她';
    const 档位列表 = 是女性系 ? 女性姿色等级列表 : 男性姿色等级列表;
    const 现值 = 取字段文本(npc, '姿色等级');
    if (现值 && (档位列表 as readonly string[]).includes(现值)) return 现值;
    const seed = [npc?.id, npc?.姓名, npc?.身份, 'beauty-tier'].map((value) => 规范化文本(value)).join('|');
    const roll = 稳定区间整数(seed, 0, 99);
    const 主要 = npc?.是否主要角色 === true;
    if (roll < (主要 ? 5 : 28)) return 档位列表[0];
    if (roll < (主要 ? 30 : 70)) return 档位列表[1];
    if (roll < (主要 ? 60 : 90)) return 档位列表[2];
    if (roll < (主要 ? 88 : 98)) return 档位列表[3];
    return 档位列表[4];
};

const 亲密行为类型列表 = ['拥抱', '亲吻', '抚摸', '口交', '肛交', '阴道交', '乳交', '手交', '足交', '股交'] as const;
type 亲密行为类型 = typeof 亲密行为类型列表[number];

const 标准化亲密行为类型 = (value: unknown): 亲密行为类型 | '' => {
    const text = 规范化文本(value).replace(/\s+/g, '');
    if (!text) return '';
    // 口交：明确词直接判定；仅含口部动作词（含弄/吮吸/舔弄…）时必须同现性器对象，含住指尖这类动作不算
    if (/口交|口淫|口活|深喉/.test(text)) return '口交';
    if (/(?:含弄|吮弄|吮吸|舔弄|舔舐|含住|口含)/.test(text) && /肉棒|阴茎|龟头|阳具|性器|下体|蜜穴|小穴|阴蒂|阴道|分身/.test(text)) return '口交';
    if (/肛交|后庭|屁穴|肛门/.test(text)) return '肛交';
    if (/阴道交|阴道|小穴|蜜穴|破处|初夜|失贞|性交|交合|同房/.test(text)) return '阴道交';
    if (/乳交|胸交|乳房/.test(text)) return '乳交';
    if (/手交|(?:手淫|手弄|掌心)(?:肉棒|阴茎|龟头|下体|性器)/.test(text)) return '手交';
    if (/足交|脚交|足弄|脚掌|足心/.test(text)) return '足交';
    if (/股交|腿交(?!叠)|(?:腿间|大腿)(?:肉棒|阴茎|下体|性器|夹住|夹着|磨蹭|摩擦|抽送)/.test(text)) return '股交';
    if (/亲吻|接吻|深吻|吻住|轻吻|亲嘴/.test(text)) return '亲吻';
    if (/抚摸|爱抚|轻抚|摩挲|揉捏/.test(text)) return '抚摸';
    if (/拥抱|相拥|抱住|紧拥|拥入怀/.test(text)) return '拥抱';
    return '';
};

const NPC允许亲密行为类型 = (npc: any, type: 亲密行为类型): boolean => {
    const gender = 规范化文本(npc?.性别);
    const text = [gender, npc?.男娘设定, npc?.扶她设定, npc?.简介, npc?.身份]
        .map((value) => 规范化文本(value))
        .join(' ');
    const isFuta = /扶她/.test(text);
    const isFemale = gender === '女' || (/女/.test(text) && !/男娘/.test(text));
    if (type === '阴道交') return isFemale || isFuta;
    if (type === '乳交') return isFemale || isFuta || /男娘/.test(text);
    return true;
};

const 标准化失贞档案 = (raw: any): any | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const 是否失贞 = typeof raw?.是否失贞 === 'boolean'
        ? raw.是否失贞
        : typeof raw?.失贞 === 'boolean'
            ? raw.失贞
            : undefined;
    const 第一次对象 = 取首个非空文本(raw?.第一次对象, raw?.对象, raw?.夺取者, raw?.交给谁);
    const 第一次时间 = 解析任意时间字段(raw?.第一次时间 ?? raw?.时间);
    const 第一次描述 = 取首个非空文本(raw?.第一次描述, raw?.描述);
    if (是否失贞 === undefined && !第一次对象 && !第一次时间 && !第一次描述) return undefined;
    return {
        是否失贞: 是否失贞 ?? Boolean(第一次对象 || 第一次时间 || 第一次描述),
        ...(第一次对象 ? { 第一次对象 } : {}),
        ...(第一次时间 ? { 第一次时间 } : {}),
        ...(第一次描述 ? { 第一次描述 } : {})
    };
};

const 合并失贞档案 = (a: any, b: any): any | undefined => {
    const left = 标准化失贞档案(a);
    const right = 标准化失贞档案(b);
    if (!left && !right) return undefined;
    return {
        是否失贞: Boolean(left?.是否失贞 || right?.是否失贞),
        ...(取更优文本(left?.第一次对象, right?.第一次对象) ? { 第一次对象: 取更优文本(left?.第一次对象, right?.第一次对象) } : {}),
        ...(取更优文本(left?.第一次时间, right?.第一次时间) ? { 第一次时间: 取更优文本(left?.第一次时间, right?.第一次时间) } : {}),
        ...(取更优文本(left?.第一次描述, right?.第一次描述) ? { 第一次描述: 取更优文本(left?.第一次描述, right?.第一次描述) } : {})
    };
};

const 标准化首次亲密记录列表 = (raw: any, npc: any): any[] | undefined => {
    const source = Array.isArray(raw)
        ? raw
        : (raw && typeof raw === 'object' && !Array.isArray(raw)
            ? Object.entries(raw).map(([类型, value]) => ({ ...(value && typeof value === 'object' ? value as any : {}), 类型 }))
            : []);
    const merged = new Map<亲密行为类型, any>();
    source.forEach((item: any) => {
        const 类型 = 标准化亲密行为类型(item?.类型 ?? item?.行为 ?? item?.名称);
        if (!类型 || !NPC允许亲密行为类型(npc, 类型)) return;
        const 第一次对象 = 取首个非空文本(item?.第一次对象, item?.对象, item?.交给谁, item?.对方);
        const 第一次时间 = 解析任意时间字段(item?.第一次时间 ?? item?.时间);
        const 第一次描述 = 取首个非空文本(item?.第一次描述, item?.描述);
        const 是否已发生 = typeof item?.是否已发生 === 'boolean'
            ? item.是否已发生
            : typeof item?.已发生 === 'boolean'
                ? item.已发生
                : Boolean(第一次对象 || 第一次时间 || 第一次描述);
        const existing = merged.get(类型);
        merged.set(类型, {
            类型,
            是否已发生: Boolean(existing?.是否已发生 || 是否已发生),
            ...(取更优文本(existing?.第一次对象, 第一次对象) ? { 第一次对象: 取更优文本(existing?.第一次对象, 第一次对象) } : {}),
            ...(取更优文本(existing?.第一次时间, 第一次时间) ? { 第一次时间: 取更优文本(existing?.第一次时间, 第一次时间) } : {}),
            ...(取更优文本(existing?.第一次描述, 第一次描述) ? { 第一次描述: 取更优文本(existing?.第一次描述, 第一次描述) } : {})
        });
    });
    const out = Array.from(merged.values());
    return out.length > 0 ? out : undefined;
};

const 合并首次亲密记录列表 = (a: any, b: any, npc: any): any[] | undefined => {
    return 标准化首次亲密记录列表([
        ...(标准化首次亲密记录列表(a, npc) || []),
        ...(标准化首次亲密记录列表(b, npc) || [])
    ], npc);
};

const 生成主要角色默认性癖 = (npc: any): string => {
    const personality = 规范化文本(npc?.核心性格特征 || npc?.性格 || npc?.关系状态, '谨慎');
    return `更重视信任、情绪安全与关系递进，受${personality}影响，需要稳定互动后才会放松。`;
};

const 生成主要角色默认敏感点 = (npc: any): string => {
    const gender = 推断NPC性别(npc);
    return gender === '女'
        ? '耳侧、颈侧、腰背与掌心接触更容易触动情绪反应。'
        : '肩颈、耳侧、腰背与掌心接触更容易触动情绪反应。';
};

const 名器档案部位列表 = ['胸部', '小穴', '屁穴'] as const;
const 名器品质列表 = ['无', '普通', '稀有', '极品', '传说'];

const 名器名称占位文本 = new Set([
    '无',
    '无名器',
    '无对应名器',
    '未命名',
    '未命名名器',
    '普通',
    '正常',
    '暂无',
    '未知',
    '待补充',
    '名器',
    '特殊名器',
    '普通档案'
]);

const 清理名器名称候选 = (raw: unknown, 部位?: string): string => {
    const text = 规范化文本(raw).replace(/^[\s"'“”‘’【】《》（）()]+|[\s"'“”‘’【】《》（）()。；;，,、]+$/g, '');
    if (!text) return '';
    if (text.length > 18) return '';
    if (名器名称占位文本.has(text)) return '';
    if (部位 && [部位, `${部位}名器`, `${部位}档案`, `${部位}描述`].includes(text)) return '';
    if (/^(无|暂无|未知|未命名|待补充|普通|正常|n\/a|null|undefined)$/i.test(text)) return '';
    return text;
};

const 拆分名器标签候选 = (raw: unknown): string[] => {
    if (Array.isArray(raw)) {
        return raw.map((item) => 规范化文本(item)).filter(Boolean);
    }
    const text = 规范化文本(raw);
    return text ? text.split(/[、,，;；\s]+/).map((item) => item.trim()).filter(Boolean) : [];
};

const 从描述推断名器名称 = (raw: unknown, 部位: typeof 名器档案部位列表[number]): string => {
    const text = 规范化文本(raw);
    if (!text) return '';
    if (/^(?:无|无名器|无对应名器|无特殊名器|暂无特殊名器|暂无名器|普通|正常)(?:[:：\s，,。；;]|$)/u.test(text)) {
        return '';
    }
    const patterns = [
        /拥有[“"']([^”"']{2,18})[”"']名器标签/,
        /[“"']([^”"']{2,18})[”"'](?:名器|标签)/,
        /(?:名为|称为|名称为)[“"']?([^”"',，。；;、\s]{2,18})/,
        /(?:^|[\s，,；;。：:"'“'【\[])(?:名器标签|名器名称|名器名字|名器)[:：\s“"']{1,4}([^”"',，。；;、\s]{2,18})/,
        /^([^：:，。；;、\s]{2,18})[:：]/
    ];
    for (const pattern of patterns) {
        const matched = text.match(pattern);
        const candidate = 清理名器名称候选(matched?.[1], 部位);
        if (candidate) return candidate;
    }
    return '';
};

const 读取名器部位描述 = (npc: any, 部位: typeof 名器档案部位列表[number]): string => {
    if (部位 === '胸部') return 规范化文本(npc?.胸部描述);
    if (部位 === '小穴') return 规范化文本(npc?.小穴描述);
    return 规范化文本(npc?.屁穴描述);
};

const 名器显式声明无名器 = (raw: any): boolean => {
    const candidates = [raw?.名称, raw?.名器名, raw?.名器名称]
        .map((item) => 规范化文本(item))
        .filter(Boolean);
    return candidates.some((item) => /^(?:无|无名器|无对应名器|无特殊名器)$/.test(item));
};

const 描述是否显式无名器且误切了正文 = (raw: any, 部位: typeof 名器档案部位列表[number], npc?: any): boolean => {
    const partDesc = 读取名器部位描述(npc, 部位);
    if (!partDesc) return false;
    const prefixMatched = partDesc.match(/^(?:无名器|无对应名器|无特殊名器)[：:]\s*(.+)$/u);
    if (!prefixMatched?.[1]) return false;
    const bodyText = prefixMatched[1].trim();
    const rawName = 规范化文本(raw?.名称);
    if (!rawName) return true;
    return bodyText.startsWith(rawName);
};

const 推断名器档案名称 = (raw: any, 部位: typeof 名器档案部位列表[number], npc?: any): string => {
    // 若对应部位描述明确声明“无对应名器：正文...”，且存档名称误截取了正文首句，立即自愈还原
    if (描述是否显式无名器且误切了正文(raw, 部位, npc)) {
        return '';
    }

    const directCandidates = [raw?.名称, raw?.标签, raw?.名器名, raw?.名器名称];
    for (const candidate of directCandidates) {
        const name = 清理名器名称候选(candidate, 部位);
        if (name) return name;
    }

    const tagCandidates = [
        ...拆分名器标签候选(raw?.标签),
        ...拆分名器标签候选(raw?.效果?.标签)
    ];
    for (const candidate of tagCandidates) {
        const name = 清理名器名称候选(candidate, 部位);
        if (name) return name;
    }

    // 显式标注“无对应名器/无名器”时，不从正文描述中反推名字，避免把正常外貌描述误切为名器名称
    if (名器显式声明无名器(raw)) {
        return '';
    }

    const descriptionCandidates = [
        raw?.稳定描述,
        raw?.描述,
        raw?.效果?.说明,
        读取名器部位描述(npc, 部位)
    ];
    for (const candidate of descriptionCandidates) {
        const name = 从描述推断名器名称(candidate, 部位);
        if (name) return name;
    }

    return '';
};

const 标准化名器档案条目 = (raw: any, npc?: any): any | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const 部位 = 规范化文本(raw?.部位);
    if (!名器档案部位列表.includes(部位 as any)) return null;
    const rawName = 规范化文本(raw?.名称);
    const corruptedFromNoPrefix = 描述是否显式无名器且误切了正文(raw, 部位 as typeof 名器档案部位列表[number], npc);
    const 名称 = 推断名器档案名称(raw, 部位 as typeof 名器档案部位列表[number], npc);
    const explicitNoneName = rawName === '无对应名器' || /^无对应名器[：:]/u.test(读取名器部位描述(npc, 部位 as typeof 名器档案部位列表[number]))
        ? '无对应名器'
        : '无名器';
    const 品质 = 名器品质列表.includes(规范化文本(raw?.品质))
        ? (名称 ? 规范化文本(raw?.品质) : ((名器显式声明无名器(raw) || corruptedFromNoPrefix) ? '无' : 规范化文本(raw?.品质)))
        : (名称 && !/^无/.test(名称) ? '普通' : '无');
    const 标签 = 拆分名器标签候选(raw?.效果?.标签).slice(0, 6);
    return {
        部位,
        名称: 名称 || (品质 === '无' ? explicitNoneName : '未命名名器'),
        品质,
        ...(规范化文本(raw?.来源世界书) ? { 来源世界书: 规范化文本(raw?.来源世界书) } : {}),
        稳定描述: 规范化文本(raw?.稳定描述 || raw?.描述, 品质 === '无' ? '暂无特殊名器标签。' : '已形成稳定名器标签，后续判定按档案读取。'),
        效果: {
            ...(Number.isFinite(Number(raw?.效果?.判定修正)) ? { 判定修正: Number(raw.效果.判定修正) } : {}),
            ...(Number.isFinite(Number(raw?.效果?.魅力修正)) ? { 魅力修正: Number(raw.效果.魅力修正) } : {}),
            ...(Number.isFinite(Number(raw?.效果?.亲密推进修正)) ? { 亲密推进修正: Number(raw.效果.亲密推进修正) } : {}),
            ...(Number.isFinite(Number(raw?.效果?.双修收益修正)) ? { 双修收益修正: Number(raw.效果.双修收益修正) } : {}),
            ...(Number.isFinite(Number(raw?.效果?.风险修正)) ? { 风险修正: Number(raw.效果.风险修正) } : {}),
            标签,
            说明: 规范化文本(raw?.效果?.说明, 品质 === '无' ? '无额外机制修正，仅作为完整档案占位。' : '提供小幅关系、魅力或双修叙事判定参考，不产生强制成功。')
        }
    };
};

const 生成默认名器档案条目 = (npc: any, 部位: typeof 名器档案部位列表[number], featured: boolean): any => {
    if (!featured) {
        return {
            部位,
            名称: '无名器',
            品质: '无',
            稳定描述: `${部位}暂无特殊名器标签。`,
            效果: {
                标签: ['无名器', '普通档案'],
                说明: '无额外机制修正，仅用于避免主要角色私密档案缺项。'
            }
        };
    }
    const seed = [npc?.id, npc?.姓名, npc?.身份, 部位].map((value) => 规范化文本(value)).join('|');
    const names = 部位 === '胸部'
        ? ['玉骨凝香', '玲珑柔韵', '雪肌蕴灵']
        : 部位 === '小穴'
            ? ['蕴灵幽泉', '凝香秘印', '柔玉天成']
            : ['玉润含香', '幽韵天成', '玲珑秘纹'];
    const name = names[稳定区间整数(`${seed}:name`, 0, names.length - 1)] || names[0];
    return {
        部位,
        名称: name,
        品质: '普通',
        稳定描述: `${部位}拥有“${name}”名器标签，作为长期档案与后续判定依据。`,
        效果: {
            判定修正: 1,
            魅力修正: 1,
            亲密推进修正: 1,
            风险修正: 0,
            标签: [name, 部位, '名器'],
            说明: '仅提供小幅叙事与关系判定参考，不产生强制控制或越级碾压效果。'
        }
    };
};

const 标准化名器档案 = (raw: any, npc: any, options?: { forceFemaleMajor?: boolean }): any[] | undefined => {
    const source = Array.isArray(raw) ? raw : [];
    const byPart = new Map<string, any>();
    source.forEach((item) => {
        const normalized = 标准化名器档案条目(item, npc);
        if (normalized) byPart.set(normalized.部位, normalized);
    });
    // 女主（女性主要角色）三个部位都必须有真实名器：AI 漏报或写了“无名器”的部位一律补上稳定生成的名器条目。
    // 非女主保持随机：整档缺失时不生成；已有档案但没有任何名器时只随机挑一个部位。
    const 名器条目有效 = (item: any): boolean => Boolean(item?.品质 && item.品质 !== '无' && !/^无/.test(String(item?.名称 || '')));
    const shouldComplete = options?.forceFemaleMajor === true;
    if (!shouldComplete && byPart.size === 0) return undefined;
    if (shouldComplete) {
        名器档案部位列表.forEach((part) => {
            if (!名器条目有效(byPart.get(part))) {
                byPart.set(part, 生成默认名器档案条目(npc, part, true));
            }
        });
        return 名器档案部位列表.map((part) => byPart.get(part));
    }
    const hasFeatured = Array.from(byPart.values()).some((item) => 名器条目有效(item));
    const featuredPart = hasFeatured
        ? ''
        : 名器档案部位列表[稳定区间整数(`${npc?.id || npc?.姓名 || 'npc'}:featured-secret-tag`, 0, 名器档案部位列表.length - 1)];
    名器档案部位列表.forEach((part) => {
        if (!byPart.has(part)) {
            byPart.set(part, 生成默认名器档案条目(npc, part, part === featuredPart));
        }
    });
    return 名器档案部位列表.map((part) => byPart.get(part));
};

const 文本质量分 = (raw?: string): number => {
    if (!raw || raw.trim().length === 0) return 0;
    const text = raw.trim();
    if (/^(未知|暂无|无|未记录|未命名|\?+|n\/a)$/i.test(text)) return 1;
    return 2 + Math.min(text.length, 200) / 1000;
};

const 取更优文本 = (left?: string, right?: string): string | undefined => {
    const l = left?.trim();
    const r = right?.trim();
    const lScore = 文本质量分(l);
    const rScore = 文本质量分(r);
    if (rScore > lScore) return r;
    if (lScore > rScore) return l;
    if ((r?.length || 0) > (l?.length || 0)) return r;
    return l || r;
};

const 取更新文本 = (left?: string, right?: string): string | undefined => {
    const r = right?.trim();
    if (文本质量分(r) > 1) return r;
    return 取更优文本(left, right);
};

const 合并补充文本 = (left?: string, right?: string): string | undefined => {
    const l = left?.trim();
    const r = right?.trim();
    if (!l) return r;
    if (!r) return l;
    const lKey = 归一化键(l);
    const rKey = 归一化键(r);
    if (!lKey) return r;
    if (!rKey) return l;
    if (lKey.includes(rKey)) return l;
    if (rKey.includes(lKey)) return r;
    return `${l} ${r}`;
};

const 归一化键 = normalizeNpcNameKey;

// 身份词 / 外观词表已收敛到 utils/npcName.ts（NPC代称身份词列表 / NPC代称外观词列表），
// 与改名守卫共用同一份事实源，避免两处白名单漂移。
const NPC占位身份词集合 = new Set(NPC占位身份词列表);
const NPC泛性别身份词集合 = new Set(['女人', '女子', '姑娘', '少女', '男子', '男人', '少年', '老者', '老人', '孩童']);
const NPC弱占位身份词集合 = new Set(['弟子', '门人', '同门', '师兄', '师姐', '师弟', '师妹', '随行者', '队友', '路人']);

const 提取NPC角色身份词 = (...values: unknown[]): string[] => {
    const text = values
        .map((value) => 规范化文本(value))
        .join(' ')
        .replace(/\s+/g, '');
    if (!text) return [];
    const tokens = NPC占位身份词列表.filter((token) => text.includes(token));
    return tokens.filter((token) => !tokens.some((other) => other !== token && other.includes(token)));
};

const 提取NPC外观线索词 = (...values: unknown[]): string[] => {
    const text = values
        .map((value) => 规范化文本(value))
        .join(' ')
        .replace(/\s+/g, '');
    if (!text) return [];
    return NPC占位外观词列表.filter((token) => text.includes(token));
};

const 判断NPC性别线索 = (npc: any): '男' | '女' | '' => {
    const gender = 规范化文本(npc?.性别);
    if (gender === '男' || gender === '女') return gender;
    const text = [npc?.姓名, npc?.身份, npc?.简介].map((value) => 规范化文本(value)).join(' ');
    if (/女人|女子|姑娘|少女|宫女|丫鬟|仆妇|姑姑|嬷嬷|道姑|师姐|师妹/.test(text)) return '女';
    if (/男子|男人|少年|老者|老人|太监|内侍|侍卫|守卫|护卫|小厮|车夫|僧人|和尚|道士|师兄|师弟/.test(text)) return '男';
    return '';
};

const 判断NPC姓名疑似占位 = (raw: unknown): boolean => {
    const name = 规范化文本(raw).replace(/\s+/g, '');
    if (!name) return false;
    // 新NPC<n> 是后台「NPC 管理」手动新增时的默认占位名（NpcManager.handleCreateNpc）。
    // 它必须被识别为占位名，否则「含数字即格式非法」的判定会把它连同整条手动新增记录一起丢弃。
    if (/^(?:npc|NPC|新NPC|角色|人物|路人|队友|随行者|护卫|弟子|同门)\d*$/u.test(name)) return true;
    if (/^(?:护院|侍卫)\d+$/u.test(name)) return true;
    if (/^[甲乙丙丁戊己庚辛壬癸]号?(?:护卫|侍卫|弟子|随行者|队友)$/u.test(name)) return true;
    if (NPC占位外观词列表.some((token) => name.startsWith(token)) && 提取NPC角色身份词(name).length > 0) return true;
    if (提取NPC角色身份词(name).some((token) => NPC占位身份词集合.has(token))) {
        if (name.length <= 12) return true;
        if (/(?:掌事|教引|管事|值守|带队|随行|贴身|门房|巡夜|永安宫|宫中|府中|门内|堂中).{0,8}(?:太监|内侍|宫女|侍卫|护卫|弟子|姑姑|嬷嬷|管事)$/u.test(name)) return true;
    }
    if (/(?:姑姑|嬷嬷|管事|掌柜|捕快|侍卫|护卫|宫女|丫鬟|小厮)[\u4e00-\u9fa5]?氏$/u.test(name)) return true;
    return false;
};

const 提取NPC地点线索词 = (npc: any, nameRoles: string[] = []): string[] => {
    const rawValues: unknown[] = [
        npc?.当前位置,
        npc?.当前地点,
        npc?.所在地点,
        npc?.所在位置,
        npc?.具体地点,
        npc?.地点,
        npc?.位置,
        npc?.位置路径,
        npc?.所属势力,
        npc?.归属?.具体地点,
        npc?.归属?.小地点,
        npc?.归属?.中地点,
        npc?.归属?.大地点
    ];
    const profileValues: unknown[] = [
        npc?.姓名,
        npc?.身份,
        npc?.简介,
        npc?.所属势力,
        npc?.当前位置,
        npc?.当前地点,
        npc?.具体地点,
        npc?.位置路径
    ];
    const fromPath = rawValues
        .flatMap((value) => 规范化文本(value).split(/[>＞/｜|、，,。\s]+/u))
        .map((part) => part.trim())
        .filter((part) => part.length >= 2 && part.length <= 12 && !/^(未知|不详|暂无|无|当前位置|当前地点)$/u.test(part));
    const fromProfile = profileValues
        .flatMap((value) => {
            const text = 规范化文本(value).replace(/\s+/g, '');
            if (!text) return [];
            const placeMatches = Array.from(text.matchAll(/[\u4e00-\u9fa5]{1,8}(?:宫|殿|府|楼|阁|堂|院|寺|观|门|城|村|镇|寨|庄|司|营|坊|巷|街)/gu))
                .map((match) => match[0]);
            const rolePrefixes = nameRoles.map((role) => {
                const index = text.indexOf(role);
                if (index <= 0) return '';
                return text.slice(Math.max(0, index - 8), index).replace(/^(?:一名|一个|一位|那名|那位|这名|这位)/u, '');
            });
            return [...placeMatches, ...rolePrefixes];
        })
        .filter((part) => part.length >= 2 && part.length <= 8 && /(?:宫|殿|府|楼|阁|堂|院|寺|观|门|城|村|镇|寨|庄|司|营|坊|巷|街)$/u.test(part));
    return Array.from(new Set([...fromPath, ...fromProfile]));
};

const 构建NPC占位身份线索 = (npc: any) => {
    const name = 规范化文本(npc?.姓名);
    const nameKey = 归一化键(name);
    const roleTokens = 提取NPC角色身份词(npc?.姓名, npc?.身份, npc?.简介);
    const descriptorTokens = 提取NPC外观线索词(npc?.姓名, npc?.外貌描写, npc?.衣着风格, npc?.简介, npc?.身份);
    const locationTokens = 提取NPC地点线索词(npc, roleTokens);
    const memoryText = [
        ...(Array.isArray(npc?.记忆) ? npc.记忆.map((item: any) => item?.内容 || item?.摘要 || item?.描述) : []),
        ...(Array.isArray(npc?.总结记忆) ? npc.总结记忆.map((item: any) => item?.内容 || item?.摘要 || item?.描述) : [])
    ];
    const profileKey = [
        npc?.姓名,
        npc?.身份,
        npc?.简介,
        npc?.关系状态,
        npc?.当前位置,
        npc?.当前地点,
        npc?.所在地点,
        npc?.所在位置,
        npc?.具体地点,
        npc?.位置,
        npc?.位置路径,
        npc?.所属势力,
        npc?.外貌描写,
        npc?.衣着风格,
        ...memoryText
    ].map(归一化键).join('|');
    return {
        name,
        nameKey,
        placeholder: 判断NPC姓名疑似占位(name),
        roleTokens,
        descriptorTokens,
        locationTokens,
        gender: 判断NPC性别线索(npc),
        profileKey
    };
};

const 集合存在交集 = (left: string[], right: string[]): boolean => {
    const rightSet = new Set(right.filter(Boolean));
    return left.some((item) => rightSet.has(item));
};

const NPC占位身份角色匹配 = (
    placeholder: ReturnType<typeof 构建NPC占位身份线索>,
    other: ReturnType<typeof 构建NPC占位身份线索>
): boolean => {
    if (集合存在交集(placeholder.roleTokens, other.roleTokens)) return true;
    const placeholderHasFemaleRole = placeholder.roleTokens.some((token) => ['女人', '女子', '姑娘', '少女'].includes(token));
    const placeholderHasMaleRole = placeholder.roleTokens.some((token) => ['男子', '男人', '少年', '老者', '老人', '太监', '内侍'].includes(token));
    return (placeholderHasFemaleRole && other.gender === '女') || (placeholderHasMaleRole && other.gender === '男');
};

const NPC占位身份疑似同一人 = (leftRaw: any, rightRaw: any): boolean => {
    const left = 构建NPC占位身份线索(leftRaw);
    const right = 构建NPC占位身份线索(rightRaw);
    if (!left.placeholder && !right.placeholder) return false;
    if (left.nameKey && right.nameKey && left.nameKey === right.nameKey) return true;
    // 局外档案中的引文会同时点名叙述者与当事人，不能用同句出现作为身份相同的依据。
    if (leftRaw?.来源 === '正文提及' || rightRaw?.来源 === '正文提及') {
        const aliases = (npc: any) => [npc?.叙事名称, ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])].map(归一化键);
        return Boolean(leftRaw?.id && leftRaw.id === rightRaw?.id)
            || aliases(leftRaw).includes(right.nameKey) || aliases(rightRaw).includes(left.nameKey);
    }

    const placeholder = left.placeholder ? left : right;
    const other = left.placeholder ? right : left;
    if (!placeholder.nameKey || !other.nameKey) return false;

    if (other.profileKey.includes(placeholder.nameKey)) return true;
    if (!other.placeholder && placeholder.profileKey.includes(other.nameKey)) return true;

    const roleMatched = NPC占位身份角色匹配(placeholder, other);
    if (!roleMatched) return false;
    const descriptorMatched = 集合存在交集(placeholder.descriptorTokens, other.descriptorTokens);
    if (descriptorMatched) return true;

    const locationMatched = 集合存在交集(placeholder.locationTokens, other.locationTokens);
    const hasSpecificRole = placeholder.roleTokens.some((token) => !NPC泛性别身份词集合.has(token) && !NPC弱占位身份词集合.has(token));
    return locationMatched && hasSpecificRole;
};

const 社交规范化调试已启用 = (): boolean => {
    try {
        return NPC调试日志已启用();
    } catch {
        return false;
    }
};

const 输出社交规范化调试 = (message: string, payload?: any) => {
    if (!社交规范化调试已启用()) return;
    try {
        console.info(`[SOCIAL_NORMALIZE] ${message}`, payload ?? '');
    } catch {
        /* 调试日志绝不应干扰主流程 */
    }
};

const 选择合并后NPC姓名 = (leftRaw: any, rightRaw: any): string => {
    const leftName = 规范化文本(leftRaw?.姓名);
    const rightName = 规范化文本(rightRaw?.姓名);
    const leftPlaceholder = 判断NPC姓名疑似占位(leftName);
    const rightPlaceholder = 判断NPC姓名疑似占位(rightName);
    if (leftPlaceholder && !rightPlaceholder && rightName) return rightName;
    if (rightPlaceholder && !leftPlaceholder && leftName) return leftName;
    if (leftPlaceholder && rightPlaceholder) return 取更优文本(leftName, rightName) || leftName || rightName;
    return 取首个非空文本(rightName, leftName) || leftName || rightName;
};

const 解析记忆时间排序值 = (raw?: string): number => {
    if (!raw) return Number.MAX_SAFE_INTEGER;
    const canonical = normalizeCanonicalGameTime(raw);
    if (!canonical) return Number.MAX_SAFE_INTEGER;
    const m = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
    if (!m) return Number.MAX_SAFE_INTEGER;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    return (((year * 12 + month) * 31 + day) * 24 + hour) * 60 + minute;
};

const 标准化NPC记忆 = (memoryRaw: any): Array<{ 内容: string; 时间: string }> => {
    if (!Array.isArray(memoryRaw)) return [];

    const normalized = memoryRaw
        .map((m: any) => {
            const 内容 = typeof m?.内容 === 'string' ? m.内容.trim() : '';
            const 原始时间 = typeof m?.时间 === 'string'
                ? m.时间.trim()
                : (结构化时间转标准串(m?.时间) || '');
            const 时间 = 原始时间 ? (normalizeCanonicalGameTime(原始时间) || 原始时间) : '';
            return { 内容, 时间 };
        })
        .filter((m) => m.内容.length > 0 || m.时间.length > 0);

    const timeByContent = new Map<string, string>();
    const contentByTime = new Map<string, string>();
    normalized.forEach((m) => {
        if (m.内容 && m.时间 && !timeByContent.has(m.内容)) {
            timeByContent.set(m.内容, m.时间);
        }
        if (m.时间 && m.内容 && !contentByTime.has(m.时间)) {
            contentByTime.set(m.时间, m.内容);
        }
    });

    normalized.forEach((m) => {
        if (!m.时间 && m.内容 && timeByContent.has(m.内容)) {
            m.时间 = timeByContent.get(m.内容)!;
        }
        if (!m.内容 && m.时间 && contentByTime.has(m.时间)) {
            m.内容 = contentByTime.get(m.时间)!;
        }
    });

    const unique = new Map<string, { 内容: string; 时间: string }>();
    normalized
        .filter((m) => m.内容.length > 0)
        .forEach((m) => {
            const key = `${m.时间}__${m.内容}`;
            if (!unique.has(key)) {
                unique.set(key, { 内容: m.内容, 时间: m.时间 || '未知时间' });
            }
        });

    return Array.from(unique.values())
        .sort((a, b) => 解析记忆时间排序值(a.时间) - 解析记忆时间排序值(b.时间));
};

const 标准化NPC总结记忆 = (summaryRaw: any): Array<{
    内容: string;
    时间: string;
    开始时间: string;
    结束时间: string;
    开始索引: number;
    结束索引: number;
    条数: number;
}> => {
    if (!Array.isArray(summaryRaw)) return [];
    const normalized = summaryRaw
        .map((item: any) => {
            const 内容 = typeof item?.内容 === 'string' ? item.内容.trim() : '';
            const 开始时间原始 = typeof item?.开始时间 === 'string'
                ? item.开始时间.trim()
                : (结构化时间转标准串(item?.开始时间) || '');
            const 结束时间原始 = typeof item?.结束时间 === 'string'
                ? item.结束时间.trim()
                : (结构化时间转标准串(item?.结束时间) || '');
            const 开始时间 = 开始时间原始 ? (normalizeCanonicalGameTime(开始时间原始) || 开始时间原始) : '';
            const 结束时间 = 结束时间原始 ? (normalizeCanonicalGameTime(结束时间原始) || 结束时间原始) : '';
            const 开始索引 = Math.max(0, Math.trunc(Number(item?.开始索引) || 0));
            const 结束索引 = Math.max(开始索引, Math.trunc(Number(item?.结束索引) || 开始索引));
            const 条数 = Math.max(1, Math.trunc(Number(item?.条数) || (结束索引 - 开始索引 + 1)));
            const 时间 = typeof item?.时间 === 'string' && item.时间.trim().length > 0
                ? item.时间.trim()
                : (开始时间 && 结束时间
                    ? (开始时间 === 结束时间 ? `[${开始时间}]` : `[${开始时间}-${结束时间}]`)
                    : '');
            if (!内容) return null;
            return {
                内容,
                时间,
                开始时间: 开始时间 || '未知时间',
                结束时间: 结束时间 || 开始时间 || '未知时间',
                开始索引,
                结束索引,
                条数
            };
        })
        .filter(Boolean) as Array<{
            内容: string;
            时间: string;
            开始时间: string;
            结束时间: string;
            开始索引: number;
            结束索引: number;
            条数: number;
        }>;
    const unique = new Map<string, typeof normalized[number]>();
    normalized.forEach((item) => {
        const key = `${item.开始索引}_${item.结束索引}_${item.内容}`;
        if (!unique.has(key)) unique.set(key, item);
    });
    return Array.from(unique.values()).sort((a, b) => a.开始索引 - b.开始索引);
};

const 合并字符串数组 = (a: any, b: any): string[] | undefined => {
    const merged: string[] = [];
    const seen = new Set<string>();
    const push = (value: unknown) => {
        if (typeof value !== 'string') return;
        const text = value.trim();
        if (!text) return;
        if (seen.has(text)) return;
        seen.add(text);
        merged.push(text);
    };
    if (Array.isArray(a)) a.forEach(push);
    if (Array.isArray(b)) b.forEach(push);
    return merged.length > 0 ? merged : undefined;
};

const 默认NPC装备 = {
    主武器: '无',
    副武器: '无',
    服装: '无',
    饰品: '无',
    内衣: '无',
    内裤: '无',
    袜饰: '无',
    鞋履: '无'
};

const NPC装备槽位 = Object.keys(默认NPC装备);
const 空NPC装备正则 = /^(无|暂无|未装备|空|没有|none|n\/a)$/i;

const 默认NPC技艺 = () => 构建默认技艺(_当前题材模式, _当前运行时配置);

const 推断NPC出身背景 = (npc: any): { 名称: string; 描述: string; 效果: string } => {
    const text = [
        npc?.姓名,
        npc?.身份,
        npc?.简介,
        npc?.所属势力,
        npc?.境界
    ].map((value) => 规范化文本(value)).filter(Boolean).join(' ');
    const group = 获取题材模式配置(_当前题材模式).group;
    if (group === 'apocalypse' || group === 'urban_xianxia' || group === 'modern') {
        if (/医|药|医生|护士|医院|诊所/.test(text)) return { 名称: '医疗背景', 描述: '受过基础医疗训练。', 效果: '急救、药品辨识更容易形成基础。' };
        if (/商|贸易|销售|经理|账目|财务/.test(text)) return { 名称: '商业背景', 描述: '有账目、谈判与资源调配经验。', 效果: '交易、估价与人脉运作更容易形成基础。' };
        if (/工|工程|技|修|机械|IT|技术/.test(text)) return { 名称: '技术背景', 描述: '掌握实用技术或工程经验。', 效果: '器械修理、技术类工作更容易形成基础。' };
        if (/军|警|兵|将|保安|防暴|战术/.test(text)) return { 名称: '军事背景', 描述: '受过正规武力训练或战术教育。', 效果: '战斗、警戒与战术判断更容易形成基础。' };
        if (/猎|山|林|农|渔|采|野外/.test(text)) return { 名称: '野外生存背景', 描述: '熟悉野外环境与求生技能。', 效果: '采集、追踪与野外生存更容易形成基础。' };
        if (/学|校|研究|学者|教授|学生/.test(text)) return { 名称: '学术背景', 描述: '受过系统学术训练。', 效果: '分析、研究类技能更容易形成基础。' };
        return { 名称: group === 'apocalypse' ? '幸存者背景' : '普通背景', 描述: '在平凡生活中积累了基本的社会经验。', 效果: '基础社会技能有少量自然积累。' };
    }
    if (group === 'western_fantasy') {
        if (/医|药|祭司|牧师|神殿|庙/.test(text)) return { 名称: '神职医疗背景', 描述: '接触过神术、草药与伤患处置。', 效果: '医疗、炼金与鉴别药性更容易形成基础。' };
        if (/商|贸易|商队|拍卖|行商|账房/.test(text)) return { 名称: '商旅背景', 描述: '在商路、账目与人情往来中长大。', 效果: '估价、交涉与物价知识更容易形成基础。' };
        if (/铁|锻|匠|铸|工|机关|巧|手艺/.test(text)) return { 名称: '工匠背景', 描述: '长期接触器物、工坊与手艺活。', 效果: '锻造、机关与器物辨识更容易形成基础。' };
        if (/猎|山|林|采|农|樵|渔/.test(text)) return { 名称: '荒野出身', 描述: '熟悉野外行走与资源采集。', 效果: '采集、追踪与求生经验更容易形成基础。' };
        if (/魔|法|咒|术|元素|奥术|秘/.test(text)) return { 名称: '魔法学徒出身', 描述: '耳濡目染魔法与神秘学。', 效果: '魔法理解、符文与附魔更容易形成基础。' };
        if (/官|府|贵族|骑士|领主|军/.test(text)) return { 名称: '贵族/军旅出身', 描述: '熟悉规则、礼仪与战斗训练。', 效果: '交涉、领导力与军事知识更容易形成基础。' };
        if (/公会|协会|冒险|佣兵|组织|工会/.test(text)) return { 名称: '组织出身', 描述: '受公会规章与同业氛围熏陶。', 效果: '行业知识与人脉更容易形成基础。' };
        return { 名称: '市井出身', 描述: '在寻常城镇生活中积累社会经验。', 效果: '基础交涉与生存技能有少量自然积累。' };
    }
    if (group === 'xianxia') {
        if (/医|药|郎中|大夫|医馆|药铺|药堂/.test(text)) return { 名称: '医药出身', 描述: '自幼接触药材、病症与伤患处置。', 效果: '医术、炼丹与鉴别药性更容易形成基础。' };
        if (/商|掌柜|账房|当铺|古玩|拍卖|行商/.test(text)) return { 名称: '商旅出身', 描述: '在账目、货物流转与人情往来中长大。', 效果: '鉴定、采买与察看物价更容易形成基础。' };
        if (/铁|锻|匠|铸|工|机关|墨|巧/.test(text)) return { 名称: '匠作出身', 描述: '长期接触器物、工坊与手艺活。', 效果: '炼器、机关与器物辨识更容易形成基础。' };
        if (/猎|山|林|采|农|樵|渔|草药/.test(text)) return { 名称: '山野出身', 描述: '熟悉山林物候、野外行走与采猎门道。', 效果: '采集、辨物与求生经验更容易形成基础。' };
        if (/阵|符|道|观|术|玄/.test(text)) return { 名称: '术法旁支出身', 描述: '耳濡目染符阵术数与玄门杂学。', 效果: '阵法、符箓与机关理解更容易形成基础。' };
        if (/官|府|衙|捕|军|将|吏/.test(text)) return { 名称: '公门出身', 描述: '熟悉规矩、案牍、兵械与城镇秩序。', 效果: '鉴定、医术与基础器械经验更容易形成基础。' };
        if (/门|派|宗|山庄|弟子|长老|供奉|掌门|师/.test(text)) return { 名称: '宗门出身', 描述: '受过门规、杂役、演武与师门日课熏陶。', 效果: '采集、鉴定与门中杂学更容易形成基础。' };
        return { 名称: '散修出身', 描述: '在寻常人情与修真见闻中积累生活经验。', 效果: '采集、鉴定等基础技艺有少量自然积累。' };
    }
    if (/医|药|郎中|大夫|医馆|药铺|药堂/.test(text)) {
        return { 名称: '医药出身', 描述: '自幼接触药材、病症与伤患处置。', 效果: '医术、炼丹与鉴别药性更容易形成基础。' };
    }
    if (/商|掌柜|账房|当铺|古玩|拍卖|行商/.test(text)) {
        return { 名称: '商旅出身', 描述: '在账目、货物流转与人情往来中长大。', 效果: '鉴定、采买与察看物价更容易形成基础。' };
    }
    if (/铁|锻|匠|铸|工|机关|墨|巧/.test(text)) {
        return { 名称: '匠作出身', 描述: '长期接触器物、工坊与手艺活。', 效果: '炼器、机关与器物辨识更容易形成基础。' };
    }
    if (/猎|山|林|采|农|樵|渔|草药/.test(text)) {
        return { 名称: '山野出身', 描述: '熟悉山林物候、野外行走与采猎门道。', 效果: '采集、辨物与求生经验更容易形成基础。' };
    }
    if (/阵|符|道|观|术|玄/.test(text)) {
        return { 名称: '术法旁支出身', 描述: '耳濡目染符阵术数与玄门杂学。', 效果: '阵法、符箓与机关理解更容易形成基础。' };
    }
    if (/官|府|衙|捕|军|将|吏/.test(text)) {
        return { 名称: '公门出身', 描述: '熟悉规矩、案牍、兵械与城镇秩序。', 效果: '鉴定、医术与基础器械经验更容易形成基础。' };
    }
    if (/门|派|宗|山庄|弟子|长老|供奉|掌门|师/.test(text)) {
        return { 名称: '江湖门派出身', 描述: '受过门规、杂役、演武与师门日课熏陶。', 效果: '采集、鉴定与门中杂学更容易形成基础。' };
    }
    return { 名称: '市井江湖出身', 描述: '在寻常人情与江湖见闻中积累生活经验。', 效果: '采集、鉴定等基础技艺有少量自然积累。' };
};

const 推断NPC天赋列表 = (npc: any, background: { 名称: string; 描述: string; 效果: string }): Array<{ 名称: string; 描述: string; 效果: string }> => {
    const text = [
        npc?.姓名,
        npc?.身份,
        npc?.简介,
        npc?.境界,
        background.名称,
        background.描述,
        background.效果
    ].map((value) => 规范化文本(value)).filter(Boolean).join(' ');
    const seed = [npc?.id, npc?.姓名, npc?.身份, background.名称].map((value) => 规范化文本(value)).join('|');
    const candidates: Array<{ 名称: string; 描述: string; 效果: string; hit: boolean }> = [
        { 名称: '手稳心细', 描述: '做细活时不易慌乱，能耐住重复打磨。', 效果: '机关、炼器、医术相关技艺初始值略高。', hit: /匠|工|医|药|机关|细/.test(text) },
        { 名称: '草木亲和', 描述: '对山林草木、药性与物候有天然敏感。', 效果: '采集、医术、炼丹相关技艺初始值略高。', hit: /山|林|药|采|猎|农|樵/.test(text) },
        { 名称: '识货眼力', 描述: '看人看物都能较快抓住关键差别。', 效果: '鉴定、商贸与器物辨识相关技艺初始值略高。', hit: /商|鉴|掌柜|账|当铺|宝|古玩/.test(text) },
        { 名称: '符阵悟性', 描述: '对纹路、方位和术数变化更容易入门。', 效果: '阵法、符箓、机关相关技艺初始值略高。', hit: /阵|符|道|玄|术|观/.test(text) },
        { 名称: '江湖耐性', 描述: '行走江湖时更能吃苦，也更善于从杂事里学门道。', 效果: '采集、鉴定等基础技艺初始值略高。', hit: true }
    ];
    const hit = candidates.filter(item => item.hit);
    const first = hit[稳定区间整数(`${seed}:talent-a`, 0, Math.max(0, hit.length - 1))] || candidates[candidates.length - 1];
    const secondPool = candidates.filter(item => item.名称 !== first.名称 && (item.hit || 稳定哈希(`${seed}:${item.名称}`) % 3 === 0));
    const second = secondPool.length > 0 ? secondPool[稳定区间整数(`${seed}:talent-b`, 0, secondPool.length - 1)] : undefined;
    return [first, second]
        .filter(Boolean)
        .map(({ hit: _hit, ...item }: any) => item);
};

const NPC技艺需要本地推断 = (skills: Array<{ 名称: string; 等级: string; 熟练度: number; 描述: string }>): boolean => {
    const positives = skills.filter(item => Number(item?.熟练度 || 0) > 0);
    if (positives.length === 0) return true;
    if (positives.length === 1) {
        const only = positives[0];
        return only.名称 === '采集'
            && only.熟练度 <= 10
            && /江湖历练|日常生活|基础能力|身份经历而具备/.test(only.描述 || '');
    }
    return false;
};

const 是空NPC装备 = (value: unknown): boolean => {
    const text = 规范化文本(value);
    return !text || 空NPC装备正则.test(text);
};

const 疑似NPC装备说明文本 = (value: unknown): boolean => {
    const text = 规范化文本(value);
    if (!text) return false;
    if (text.length > 24) return true;
    if (/[\n\r{}[\]<>]/.test(text)) return true;
    if (/^[\-*•\d.、\s]*(?:主武器|副武器|服装|饰品|内衣|内裤|袜饰|鞋履)\s*[：:]/.test(text)) return true;
    if (/[。！？；;]/.test(text)) return true;
    if (/(?:根据|由于|作为|建议|应该|可以|生成|创建|补齐|默认|装备为|穿着|身穿|手持|佩戴|携带|这名|该角色|此人|她|他).{4,}/.test(text)) return true;
    return false;
};

const 清理NPC装备名称 = (value: unknown): string => {
    const text = 规范化文本(value, '无') || '无';
    if (是空NPC装备(text)) return '无';
    if (疑似NPC装备说明文本(text)) return '无';
    return text;
};

const 标准化NPC装备 = (raw: any): Record<string, string> => {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out: Record<string, string> = { ...默认NPC装备 };
    NPC装备槽位.forEach((key) => {
        out[key] = 清理NPC装备名称(source?.[key]);
    });
    return out;
};

const 读取NPC境界阶位 = (npc: any): number => {
    const text = [
        npc?.境界,
        npc?.修为,
        npc?.身份,
        npc?.简介
    ].map((value) => 规范化文本(value)).filter(Boolean).join(' ');
    return 获取境界层级(text, _当前境界配置);
};

const 标准化NPC基础属性 = (npc: any): {
    力量: number;
    敏捷: number;
    体质: number;
    根骨: number;
    悟性: number;
    福源: number;
    境界层级: number;
} => {
    const rank = 读取NPC境界阶位(npc);
    if (npc?.保留开局伙伴设定属性 === true || npc?.来源 === '开局伙伴' || /^npc_opening_partner_/u.test(规范化文本(npc?.id))) {
        return {
            力量: Math.max(1, Math.ceil(规范化数值(npc?.力量, 5))),
            敏捷: Math.max(1, Math.ceil(规范化数值(npc?.敏捷, 5))),
            体质: Math.max(1, Math.ceil(规范化数值(npc?.体质, 5))),
            根骨: Math.max(1, Math.ceil(规范化数值(npc?.根骨, 5))),
            悟性: Math.max(1, Math.ceil(规范化数值(npc?.悟性, 5))),
            福源: Math.max(1, Math.ceil(规范化数值(npc?.福源, 5))),
            境界层级: Math.max(1, Math.ceil(规范化数值(npc?.境界层级, rank || 1)))
        };
    }
    const text = [npc?.姓名, npc?.性别, npc?.身份, npc?.境界, npc?.简介].map((value) => 规范化文本(value)).join(' ');
    const biasPatterns = 当前题材默认值().attributeBias;
    const style = {
        力量: biasPatterns.力量.test(text) ? 3 : 0,
        敏捷: biasPatterns.敏捷.test(text) ? 3 : 0,
        体质: biasPatterns.体质.test(text) ? 3 : 0,
        根骨: biasPatterns.根骨.test(text) ? 3 : 0,
        悟性: biasPatterns.悟性.test(text) ? 3 : 0,
        福源: biasPatterns.福源.test(text) ? 2 : 0
    };
    const realmLevel = Math.max(1, Math.ceil(规范化数值(npc?.境界层级, rank)), rank);
    const attrs = 归一化六维到境界预算(npc, {
        境界层级: realmLevel,
        偏向权重: style
    });
    return {
        ...attrs,
        境界层级: realmLevel
    };
};

const 补齐NPC装备 = (raw: any, _npc?: any): Record<string, string> => 标准化NPC装备(raw);

const 标准化NPC背包 = (raw: any): Array<{ 名称: string; 类型?: string; 数量?: number; 描述?: string }> => (
    Array.isArray(raw)
        ? raw
            .map((item: any) => {
                if (typeof item === 'string') {
                    const 名称 = 规范化文本(item);
                    return 名称 ? { 名称, 类型: '杂物', 数量: 1 } : null;
                }
                if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
                const 名称 = 规范化文本(item?.名称);
                if (!名称) return null;
                const 数量 = Math.max(0, 规范化整数(item.数量 ?? item.堆叠数量, 1));
                if (数量 === 0) return null;
                return {
                    ...item,
                    名称,
                    类型: 规范化文本(item?.类型, '杂物'),
                    数量,
                    ...(item.堆叠数量 !== undefined ? { 堆叠数量: 数量 } : {}),
                    描述: 规范化文本(item?.描述)
                };
            })
            .filter(Boolean) as Array<{ 名称: string; 类型?: string; 数量?: number; 描述?: string }>
        : []
);

const 补齐NPC背包 = (raw: any, _npc?: any): Array<{ 名称: string; 类型?: string; 数量?: number; 描述?: string }> => 标准化NPC背包(raw);

const 标准化NPC资源值 = (curRaw: unknown, maxRaw: unknown, fallbackMax: number): { 当前: number; 最大: number } => {
    const rawCur = Number(curRaw);
    const rawMax = Number(maxRaw);
    const hasCur = Number.isFinite(rawCur);
    const hasMax = Number.isFinite(rawMax);
    const badMax = !hasMax || rawMax <= 1 || (hasCur && rawCur > rawMax);
    const saneMax = Math.max(
        1,
        Math.ceil(fallbackMax),
        hasMax && rawMax > 1 ? Math.ceil(rawMax) : 0,
        hasCur && rawCur > 1 ? Math.ceil(rawCur) : 0
    );
    const 最大 = badMax ? saneMax : Math.max(1, Math.ceil(rawMax));
    const 当前 = (() => {
        if (!hasCur) return 最大;
        if (badMax && rawCur <= 1) return 最大;
        return Math.max(0, Math.min(最大, Math.ceil(rawCur)));
    })();
    return { 当前, 最大 };
};

const 标准化NPC战斗数值 = (npc: any): {
    攻击力: number;
    防御力: number;
    当前血量: number;
    最大血量: number;
    当前精力: number;
    最大精力: number;
    当前内力: number;
    最大内力: number;
} => {
    const rank = 读取NPC境界阶位(npc);
    const attrs = 标准化NPC基础属性(npc);
    const eliteBonus = 0;
    const hp = 标准化NPC资源值(npc?.当前血量, npc?.最大血量, 72 + attrs.体质 * 4.2 + attrs.根骨 * 2.4 + attrs.力量 * 1.2 + rank * 12 + eliteBonus * 2);
    const sp = 标准化NPC资源值(npc?.当前精力, npc?.最大精力, 36 + attrs.体质 * 3.2 + attrs.根骨 * 2.2 + rank * 9 + eliteBonus);
    const qi = 标准化NPC资源值(npc?.当前内力, npc?.最大内力, 18 + attrs.根骨 * 3.6 + attrs.悟性 * 3.2 + rank * 10 + eliteBonus);
    const rawAtk = Number(npc?.攻击力);
    const rawDef = Number(npc?.防御力);
    return {
        攻击力: Number.isFinite(rawAtk) && rawAtk > 0 ? Math.ceil(rawAtk) : Math.ceil(attrs.力量 * 1.5 + attrs.敏捷 * 0.8 + rank * 4 + eliteBonus),
        防御力: Number.isFinite(rawDef) && rawDef > 0 ? Math.ceil(rawDef) : Math.ceil(attrs.体质 * 1.3 + attrs.根骨 * 0.9 + rank * 3 + Math.floor(eliteBonus / 2)),
        当前血量: hp.当前,
        最大血量: hp.最大,
        当前精力: sp.当前,
        最大精力: sp.最大,
        当前内力: qi.当前,
        最大内力: qi.最大
    };
};

const NPC部位配置 = [
    { key: '头部', weight: 0.15 },
    { key: '胸部', weight: 0.22 },
    { key: '腹部', weight: 0.18 },
    { key: '左手', weight: 0.11 },
    { key: '右手', weight: 0.11 },
    { key: '左腿', weight: 0.115 },
    { key: '右腿', weight: 0.115 }
] as const;

const 标准化NPC部位状态 = (
    npc: any,
    战斗数值: { 当前血量: number; 最大血量: number }
): Record<string, number | string> => {
    const totalMax = Math.max(7, Math.ceil(战斗数值.最大血量 || 0));
    const hpRatio = totalMax > 0
        ? Math.max(0, Math.min(1, Number(战斗数值.当前血量 || 0) / totalMax))
        : 1;
    const out: Record<string, number | string> = {};
    NPC部位配置.forEach((part) => {
        const maxKey = `${part.key}最大血量`;
        const curKey = `${part.key}当前血量`;
        const statusKey = `${part.key}状态`;
        const rawMax = Number(npc?.[maxKey]);
        const fallbackMax = Math.max(1, Math.round(totalMax * part.weight));
        const 最大 = Number.isFinite(rawMax) && rawMax > 0 ? Math.ceil(rawMax) : fallbackMax;
        const rawCur = Number(npc?.[curKey]);
        const 当前 = Number.isFinite(rawCur)
            ? Math.max(0, Math.min(最大, Math.ceil(rawCur)))
            : Math.max(0, Math.min(最大, Math.round(最大 * hpRatio)));
        out[maxKey] = 最大;
        out[curKey] = 当前;
        out[statusKey] = 规范化文本(npc?.[statusKey], 当前 <= 0 ? '失能' : '正常') || (当前 <= 0 ? '失能' : '正常');
    });
    return out;
};

const 标准化NPC状态效果 = (raw: any): Array<{ 名称: string; 描述: string; 效果: string; 结束时间?: string }> => (
    Array.isArray(raw)
        ? raw
            .map((item: any) => {
                if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
                const 名称 = 规范化文本(item?.名称);
                const 描述 = 规范化文本(item?.描述);
                const 效果 = 规范化文本(item?.效果);
                const 结束时间 = 解析任意时间字段(item?.结束时间);
                if (!名称 && !描述 && !效果) return null;
                return { 名称: 名称 || '未命名状态', 描述, 效果, ...(结束时间 ? { 结束时间 } : {}) };
            })
            .filter(Boolean) as Array<{ 名称: string; 描述: string; 效果: string; 结束时间?: string }>
        : []
);

const 标准化NPC技艺 = (raw: any): Array<{ 名称: string; 等级: string; 熟练度: number; 描述: string }> => {
    const source = Array.isArray(raw) ? raw : [];
    const byName = new Map<string, any>();
    source.forEach((item: any) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        const 名称 = 规范化文本(item?.名称);
        if (!名称) return;
        byName.set(名称, {
            名称,
            等级: 规范化文本(item?.等级, '未入门'),
            熟练度: Math.max(0, Math.min(100, 规范化数值(item?.熟练度, 0))),
            描述: 规范化文本(item?.描述, '尚未形成稳定技艺。')
        });
    });
    默认NPC技艺().forEach((item) => {
        if (!byName.has(item.名称)) byName.set(item.名称, { ...item });
    });
    return Array.from(byName.values());
};

const 标准化关系网变量 = (raw: any): Array<{ 对象姓名: string; 关系: string; 备注?: string }> | undefined => {
    if (!Array.isArray(raw)) return undefined;
    const merged = new Map<string, { 对象姓名: string; 关系: string; 备注?: string }>();
    raw.forEach((item: any) => {
        if (!item || typeof item !== 'object') return;
        const 对象姓名 = 取首个非空文本(item?.对象姓名, item?.对象, item?.姓名) || '';
        const 关系 = 取首个非空文本(item?.关系, item?.关系类型) || '';
        const 备注 = typeof item?.备注 === 'string' ? item.备注.trim() : '';
        if (!对象姓名 || !关系) return;
        const key = `${对象姓名}__${关系}`;
        merged.set(key, {
            对象姓名,
            关系,
            ...(备注 ? { 备注 } : {})
        });
    });
    const out = Array.from(merged.values());
    return out.length > 0 ? out : undefined;
};

const 合并关系网变量 = (a: any, b: any): Array<{ 对象姓名: string; 关系: string; 备注?: string }> | undefined => {
    const merged = new Map<string, { 对象姓名: string; 关系: string; 备注?: string }>();
    const pushList = (raw: any) => {
        const normalized = 标准化关系网变量(raw);
        if (!normalized) return;
        normalized.forEach((item) => {
            const key = `${item.对象姓名}__${item.关系}`;
            merged.set(key, item);
        });
    };
    pushList(a);
    pushList(b);
    const out = Array.from(merged.values());
    return out.length > 0 ? out : undefined;
};

const 标准化子宫档案 = (raw: any): any | undefined => {
    return 标准化子宫档案值(raw);
};

const 提取对象已发生亲密行为 = (records: unknown, targetName?: string): { 已发生行为: Set<string>; 是否已失贞: boolean } => {
    const acts = new Set<string>();
    if (!Array.isArray(records)) return { 已发生行为: acts, 是否已失贞: false };
    const normalizedTarget = typeof targetName === 'string' ? targetName.trim() : '';
    for (const r of records) {
        if (!r?.是否已发生 || typeof r?.类型 !== 'string') continue;
        if (normalizedTarget) {
            const objName = typeof r?.第一次对象 === 'string' ? r.第一次对象.trim() : '';
            if (!objName || objName !== normalizedTarget) continue;
        }
        const act = r.类型.trim();
        if (act) acts.add(act);
    }
    return { 已发生行为: acts, 是否已失贞: acts.has('阴道交') };
};

const 合并亲密边界档案对象 = (leftRaw: any, rightRaw: any): any => {
    const left = leftRaw && typeof leftRaw === 'object' && !Array.isArray(leftRaw) ? leftRaw : null;
    const right = rightRaw && typeof rightRaw === 'object' && !Array.isArray(rightRaw) ? rightRaw : null;
    if (!left && !right) return leftRaw ?? rightRaw;
    if (!left) return { ...right };
    if (!right) return { ...left };

    const mergedThresholds = (left.ASD部位阈值 || right.ASD部位阈值)
        ? {
            ...(left.ASD部位阈值 && typeof left.ASD部位阈值 === 'object' ? left.ASD部位阈值 : {}),
            ...(right.ASD部位阈值 && typeof right.ASD部位阈值 === 'object' ? right.ASD部位阈值 : {})
        }
        : undefined;
    const mergedOthers = (left.对他人边界 || right.对他人边界)
        ? (() => {
            const out: Record<string, any> = {};
            const leftMap = left.对他人边界 && typeof left.对他人边界 === 'object' && !Array.isArray(left.对他人边界) ? left.对他人边界 : {};
            const rightMap = right.对他人边界 && typeof right.对他人边界 === 'object' && !Array.isArray(right.对他人边界) ? right.对他人边界 : {};
            for (const key of new Set([...Object.keys(leftMap), ...Object.keys(rightMap)])) {
                const l = leftMap[key];
                const r = rightMap[key];
                out[key] = (l && typeof l === 'object' && r && typeof r === 'object')
                    ? 合并亲密边界档案对象(l, r)
                    : (r ?? l);
            }
            return out;
        })()
        : undefined;

    return {
        ...left,
        ...right,
        ...(right.ASD权重 || left.ASD权重 ? { ASD权重: right.ASD权重 || left.ASD权重 } : {}),
        ...(mergedThresholds ? { ASD部位阈值: mergedThresholds } : {}),
        ...(mergedOthers ? { 对他人边界: mergedOthers } : {})
    };
};

/** 亲密边界档案一致性收口：部位边界[].ASD值 必须等于 ASD部位阈值 中同名行为的阈值。
 *  AI 常把两份结构各写一套数值（玩家实测：阈值 亲吻30/抚摸40/手交55/口交65/阴道交80/肛交90，
 *  边界却只有 5 条且 ASD值 40/30/50/80/90），以阈值表为准同步边界条目；数组/对象两种形态都支持。
 *  仅覆盖同名行为，阈值表没有的行为条目原样保留。 */
export const 同步亲密边界ASD阈值 = (
    档案: any,
    options?: { 首次亲密记录?: any[]; 跳过对他人校准?: boolean }
): any | undefined => {
    if (!档案 || typeof 档案 !== 'object') return 档案;
    const 阈值表 = 档案.ASD部位阈值;
    const 边界原始 = 档案.部位边界;
    const nextArchive: Record<string, any> = { ...档案 };
    (['好感阈值', '私密度阈值', '欲望阈值', '当前欲望值'] as const).forEach((field) => {
        const clamped = 夹紧百分比数值(nextArchive[field]);
        if (clamped !== undefined) nextArchive[field] = clamped;
    });
    if (nextArchive.ASD权重 && typeof nextArchive.ASD权重 === 'object') {
        nextArchive.ASD权重 = 归一化ASD权重(nextArchive.ASD权重);
    }
    if (nextArchive.对他人边界 && typeof nextArchive.对他人边界 === 'object' && !Array.isArray(nextArchive.对他人边界)) {
        const cleanedOthers: Record<string, any> = {};
        for (const [targetName, subRaw] of Object.entries(nextArchive.对他人边界 as Record<string, any>)) {
            const name = targetName.trim();
            if (!name || !subRaw || typeof subRaw !== 'object' || Array.isArray(subRaw)) continue;
            const sub = { ...subRaw };
            (['好感度', '好感阈值', '私密度阈值', '欲望阈值', '当前欲望值'] as const).forEach((field) => {
                const clamped = 夹紧百分比数值(sub[field]);
                if (clamped !== undefined) sub[field] = clamped;
            });
            if (sub.ASD权重 && typeof sub.ASD权重 === 'object') {
                sub.ASD权重 = 归一化ASD权重(sub.ASD权重);
            }
            if (options?.跳过对他人校准) {
                cleanedOthers[name] = sub;
            } else {
                const targetActs = 提取对象已发生亲密行为(options?.首次亲密记录, name);
                cleanedOthers[name] = 按原型校准亲密边界档案(sub, {
                    是否已失贞: Boolean(sub.已失贞) || targetActs.是否已失贞,
                    已发生行为: targetActs.已发生行为
                });
            }
        }
        nextArchive.对他人边界 = cleanedOthers;
    }
    if (!阈值表 || typeof 阈值表 !== 'object' || Array.isArray(阈值表) || !边界原始) return nextArchive;
    const 取阈值 = (名称: string): number | null => {
        const 候选 = Object.keys(阈值表 as Record<string, unknown>).find((k) => k.trim() === 名称.trim());
        if (候选 === undefined) return null;
        const 值 = Number((阈值表 as Record<string, unknown>)[候选]);
        return Number.isFinite(值) ? 值 : null;
    };
    const 归一条目 = (item: any, fallbackName: string): any => {
        if (!item || typeof item !== 'object') return item;
        const 名称 = [item.部位, item.部位名, item.名称, item.行为, item.类型]
            .map((v) => (typeof v === 'string' ? v.trim() : ''))
            .find(Boolean) || fallbackName;
        const 阈值 = 名称 ? 取阈值(名称) : null;
        return 阈值 !== null ? { ...item, ASD值: 阈值 } : item;
    };
    let 归一部位边界: unknown = 边界原始;
    if (Array.isArray(边界原始)) {
        归一部位边界 = 边界原始.map((item: any, idx: number) => 归一条目(item, `条目${idx + 1}`));
    } else if (边界原始 && typeof 边界原始 === 'object') {
        归一部位边界 = Object.fromEntries(
            Object.entries(边界原始 as Record<string, any>).map(([名称, 边界]) => {
                const 阈值 = 取阈值(名称);
                return [名称, 阈值 !== null && 边界 && typeof 边界 === 'object' ? { ...边界, ASD值: 阈值 } : 边界];
            })
        );
    } else {
        return 档案;
    }
    return { ...nextArchive, 部位边界: 归一部位边界 };
};

const 标准化子宫档案对象 = (raw: any): any | undefined => {
    return 标准化子宫档案(raw);
};

const 合并子宫档案 = (a: any, b: any): any | undefined => {
    return 合并子宫档案值(a, b);
};

const 标准化香闺秘档部位结果 = (raw: any, part: '胸部' | '小穴' | '屁穴' | '肉棒'): any | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    // 保留原始图片URL：压缩图片资源字段在有本地路径时会丢弃图片URL，
    // 但香闺秘档部位档案的图片URL是恢复本地资源的必要兜底信息，
    // 不应被压缩掉。先从原始数据读取图片URL，再应用压缩。
    const rawImageUrl = typeof raw?.图片URL === 'string' ? raw.图片URL.trim() : undefined;
    const normalizedAsset = 压缩图片资源字段(raw);
    // 如果压缩后的图片URL为空但原始数据有图片URL，恢复它
    const 图片URL = (typeof normalizedAsset?.图片URL === 'string' ? normalizedAsset.图片URL.trim() : undefined) || rawImageUrl || undefined;
    const 本地路径 = typeof normalizedAsset?.本地路径 === 'string' ? normalizedAsset.本地路径.trim() : undefined;
    const 生图词组 = typeof raw?.生图词组 === 'string' ? raw.生图词组.trim() : '';
    const 最终正向提示词 = typeof raw?.最终正向提示词 === 'string' ? raw.最终正向提示词.trim() : undefined;
    const 最终负向提示词 = typeof raw?.最终负向提示词 === 'string' ? raw.最终负向提示词.trim() : undefined;
    const 原始描述 = typeof raw?.原始描述 === 'string' ? raw.原始描述.trim() : '';
    const 使用模型 = typeof raw?.使用模型 === 'string' ? raw.使用模型.trim() : '';
    const 画师串 = typeof raw?.画师串 === 'string' ? raw.画师串.trim() : undefined;
    const 描述文本 = typeof raw?.描述文本 === 'string' ? raw.描述文本.trim() : undefined;
    const 错误信息 = typeof raw?.错误信息 === 'string' ? raw.错误信息.trim() : undefined;
    const 生成时间 = Number.isFinite(Number(raw?.生成时间)) ? Number(raw.生成时间) : Date.now();
    const 状态 = raw?.状态 === 'success' || raw?.状态 === 'failed' || raw?.状态 === 'pending'
        ? raw.状态
        : undefined;
    const id = typeof raw?.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : `npc_secret_${part}_${生成时间}`;
    // [修复] pending 占位记录不应持久化到部位档案：生图任务进度由任务队列维护，
    // 部位档案只应保留最终结果。无 URL/本地路径的 pending 占位被中断后会永久残留，
    // 导致 UI 端"部位档案存在但获取图片展示地址返回空"，并覆盖之前已有的 success 记录。
    if (状态 === 'pending' && !图片URL && !本地路径) return undefined;
    if (!图片URL && !本地路径 && !生图词组 && !原始描述 && !错误信息) return undefined;
    return {
        id,
        部位: part,
        图片URL,
        本地路径,
        生图词组,
        最终正向提示词,
        最终负向提示词,
        原始描述,
        使用模型,
        生成时间,
        构图: '部位特写' as const,
        画风: raw?.画风,
        画师串,
        状态,
        错误信息,
        描述文本
    };
};

const 标准化香闺秘档部位档案 = (raw: any): any | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const 胸部 = 标准化香闺秘档部位结果(raw?.胸部, '胸部');
    const 小穴 = 标准化香闺秘档部位结果(raw?.小穴, '小穴');
    const 屁穴 = 标准化香闺秘档部位结果(raw?.屁穴, '屁穴');
    const 肉棒 = 标准化香闺秘档部位结果(raw?.肉棒, '肉棒');
    if (!胸部 && !小穴 && !屁穴 && !肉棒) return undefined;
    return {
        ...(胸部 ? { 胸部 } : {}),
        ...(小穴 ? { 小穴 } : {}),
        ...(屁穴 ? { 屁穴 } : {}),
        ...(肉棒 ? { 肉棒 } : {})
    };
};

const 香闺秘档部位列表 = ['胸部', '小穴', '屁穴', '肉棒'] as const;
type 香闺秘档部位键 = typeof 香闺秘档部位列表[number];

const NPC图片记录可作香闺秘档部位图 = (record: any, part: 香闺秘档部位键): boolean => {
    if (!record || typeof record !== 'object') return false;
    if (record?.部位 !== part) return false;
    if (record?.状态 !== 'success') return false;
    if (!图片资源记录含可恢复地址(record)) return false;
    const composition = 规范化文本(record?.构图);
    const id = 规范化文本(record?.id);
    return composition === '部位特写'
        || NPC私密图片构图集合.has(composition)
        || /^npc_secret_/i.test(id);
};

const 从历史回填NPC香闺秘档部位档案 = (rawArchive: any, history: any[]): any | undefined => {
    const current = 标准化香闺秘档部位档案(rawArchive) || {};
    const next: any = { ...current };
    let changed = false;
    香闺秘档部位列表.forEach((part) => {
        if (图片资源记录含可恢复地址(next?.[part])) return;
        const fallback = history.find((record) => NPC图片记录可作香闺秘档部位图(record, part));
        if (!fallback) {
            // [调试] 回填失败：历史中没有匹配记录
            const partRecords = history.filter(r => r?.部位 === part);
            if (partRecords.length > 0) {
                console.log(`[香闺秘档调试] 回填失败: ${part} 历史中有${partRecords.length}条记录但都不满足条件`, {
                    records: partRecords.map(r => ({
                        id: r?.id,
                        状态: r?.状态,
                        构图: r?.构图,
                        hasImageUrl: Boolean(r?.图片URL),
                        hasLocalPath: Boolean(r?.本地路径),
                        可作部位图: NPC图片记录可作香闺秘档部位图(r, part)
                    }))
                });
            }
            return;
        }
        next[part] = fallback;
        changed = true;
        console.log(`[香闺秘档调试] 回填成功: ${part}`, {
            id: fallback?.id,
            状态: fallback?.状态,
            hasImageUrl: Boolean(fallback?.图片URL),
            hasLocalPath: Boolean(fallback?.本地路径)
        });
    });
    return changed ? 标准化香闺秘档部位档案(next) : 标准化香闺秘档部位档案(current);
};

const 标准化NPC图片记录 = (raw: any): any | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const normalizedAsset = 压缩图片资源字段(raw);
    const 图片URL = typeof normalizedAsset?.图片URL === 'string' ? normalizedAsset.图片URL.trim() : undefined;
    const 本地路径 = typeof normalizedAsset?.本地路径 === 'string' ? normalizedAsset.本地路径.trim() : undefined;
    const 生图词组 = typeof raw?.生图词组 === 'string' ? raw.生图词组.trim() : '';
    const 最终正向提示词 = typeof raw?.最终正向提示词 === 'string' ? raw.最终正向提示词.trim() : undefined;
    const 最终负向提示词 = typeof raw?.最终负向提示词 === 'string' ? raw.最终负向提示词.trim() : undefined;
    const 原始描述 = typeof raw?.原始描述 === 'string' ? raw.原始描述.trim() : '';
    const 使用模型 = typeof raw?.使用模型 === 'string' ? raw.使用模型.trim() : '';
    const 画师串 = typeof raw?.画师串 === 'string' ? raw.画师串.trim() : undefined;
    const 错误信息 = typeof raw?.错误信息 === 'string' ? raw.错误信息.trim() : undefined;
    const 状态 = raw?.状态 === 'success' || raw?.状态 === 'failed' || raw?.状态 === 'pending'
        ? raw.状态
        : undefined;
    const 生成时间 = Number.isFinite(Number(raw?.生成时间)) ? Number(raw.生成时间) : 0;
    const id = typeof raw?.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : '';
    if (!图片URL && !本地路径 && !生图词组 && !原始描述 && !错误信息) return undefined;
    return {
        ...normalizedAsset,
        id: id || undefined,
        图片URL,
        本地路径,
        生图词组,
        最终正向提示词,
        最终负向提示词,
        原始描述,
        使用模型,
        生成时间,
        构图: typeof raw?.构图 === 'string' ? raw.构图 : undefined,
        部位: typeof raw?.部位 === 'string' ? raw.部位 : undefined,
        画风: raw?.画风,
        画师串,
        尺寸: typeof raw?.尺寸 === 'string' ? raw.尺寸.trim() : undefined,
        状态,
        错误信息
    };
};

const NPC私密图片构图集合 = new Set(['部位特写', '胸部', '小穴', '屁穴', '肉棒']);
const NPC图片记录是否私密 = (record: any): boolean => {
    const composition = 规范化文本(record?.构图);
    const part = 规范化文本(record?.部位);
    if (NPC私密图片构图集合.has(composition) || NPC私密图片构图集合.has(part)) return true;
    const id = 规范化文本(record?.id);
    return /^npc_secret_/i.test(id);
};

const NPC图片记录可作头像 = (record: any): boolean => (
    record?.状态 === 'success'
    && record?.构图 === '头像'
    && !NPC图片记录是否私密(record)
    && Boolean(规范化文本(record?.id))
);

const NPC死亡状态正则 = /(死亡|已死|身亡|阵亡|战死|气绝|断气|毙命|殒命|已故)/u;

const NPC有死亡事实依据 = (npc: any, 战斗数值: { 当前血量: number; 最大血量: number }): boolean => {
    void 战斗数值;
    return typeof npc?.死亡时间 === 'string' && npc.死亡时间.trim().length > 0;
};

const 移除无依据死亡字段 = (
    npc其他字段: Record<string, any>,
    有死亡事实依据: boolean,
    战斗数值: { 当前血量: number; 最大血量: number }
): Record<string, any> => {
    if (有死亡事实依据) return npc其他字段;
    const next = { ...npc其他字段 };
    if (NPC死亡状态正则.test(String(next.状态 || ''))) {
        next.状态 = 战斗数值.当前血量 <= 0 && 战斗数值.最大血量 > 0 ? '重伤' : undefined;
        if (next.状态 === undefined) delete next.状态;
    }
    if (NPC死亡状态正则.test(String(next.生死状态 || ''))) delete next.生死状态;
    if (NPC死亡状态正则.test(String(next.生命状态 || ''))) delete next.生命状态;
    if (NPC死亡状态正则.test(String(next.死亡描述 || ''))) delete next.死亡描述;
    return next;
};

const 过滤无依据死亡DEBUFF = (
    list: Array<{ 名称: string; 描述: string; 效果: string; 结束时间?: string }>,
    有死亡事实依据: boolean
): Array<{ 名称: string; 描述: string; 效果: string; 结束时间?: string }> => (
    有死亡事实依据 ? list : list.filter((item) => !状态效果是死亡判定(item))
);

const NPC图片记录可作立绘 = (record: any): boolean => (
    record?.状态 === 'success'
    && (record?.构图 === '半身' || record?.构图 === '立绘')
    && !NPC图片记录是否私密(record)
    && Boolean(规范化文本(record?.id))
);

const 合并NPC图片历史记录 = (leftRaw: any[] | undefined, rightRaw: any[] | undefined): any[] => {
    const merged = new Map<string, any>();
    const fallback: any[] = [];
    [...(Array.isArray(rightRaw) ? rightRaw : []), ...(Array.isArray(leftRaw) ? leftRaw : [])].forEach((item) => {
        const normalized = 标准化NPC图片记录(item);
        if (!normalized) return;
        const key = typeof normalized.id === 'string' && normalized.id.trim()
            ? normalized.id.trim()
            : `${normalized.生成时间 || 0}|${normalized.构图 || ''}|${normalized.图片URL || normalized.本地路径 || normalized.原始描述 || ''}`;
        if (merged.has(key)) return;
        merged.set(key, normalized);
        fallback.push(normalized);
    });
    return fallback.sort((a, b) => (Number(b?.生成时间) || 0) - (Number(a?.生成时间) || 0));
};

const 合并NPC图片档案对象 = (leftRaw: any, rightRaw: any): any | undefined => {
    const leftSource = leftRaw && typeof leftRaw === 'object' && !Array.isArray(leftRaw) ? leftRaw : {};
    const rightSource = rightRaw && typeof rightRaw === 'object' && !Array.isArray(rightRaw) ? rightRaw : {};
    const leftRecent = 标准化NPC图片记录(leftSource?.最近生图结果);
    const rightRecent = 标准化NPC图片记录(rightSource?.最近生图结果);
    const mergedHistory = 合并NPC图片历史记录(
        Array.isArray(leftSource?.生图历史)
            ? leftSource.生图历史
            : (leftRecent ? [leftRecent] : []),
        Array.isArray(rightSource?.生图历史)
            ? rightSource.生图历史
            : (rightRecent ? [rightRecent] : [])
    );
    const recent = rightRecent
        || leftRecent
        || mergedHistory[0];
    const 原始已选头像图片ID = 取首个非空文本(rightSource?.已选头像图片ID, leftSource?.已选头像图片ID);
    const 原始已选立绘图片ID = 取首个非空文本(rightSource?.已选立绘图片ID, leftSource?.已选立绘图片ID);
    const 已选背景图片ID = 取首个非空文本(rightSource?.已选背景图片ID, leftSource?.已选背景图片ID);
    const 已选头像图片ID = mergedHistory.some((item) => item?.id === 原始已选头像图片ID && NPC图片记录可作头像(item))
        ? 原始已选头像图片ID
        : '';
    const 已选立绘图片ID = mergedHistory.some((item) => item?.id === 原始已选立绘图片ID && NPC图片记录可作立绘(item))
        ? 原始已选立绘图片ID
        : '';
    const leftSecretArchive = leftSource?.香闺秘档部位档案 && typeof leftSource.香闺秘档部位档案 === 'object' ? leftSource.香闺秘档部位档案 : {};
    const rightSecretArchive = rightSource?.香闺秘档部位档案 && typeof rightSource.香闺秘档部位档案 === 'object' ? rightSource.香闺秘档部位档案 : {};
    // [修复] 先用 合并香闺秘档部位档案 语义合并（incoming 优先，current 兜底），
    // 再交给 从历史回填NPC香闺秘档部位档案 补充缺失部位。
    // 旧代码用展开运算符浅合并，如果任一侧的部位被标准化成 undefined 会覆盖另一侧已有值。
    const mergedSecretArchive = 香闺秘档部位列表.reduce((acc: any, part: string) => {
        const incoming = rightSecretArchive?.[part];
        const current = leftSecretArchive?.[part];
        const candidate = incoming || current;
        if (candidate) acc[part] = candidate;
        return acc;
    }, {});
    const rawSecretArchive = 标准化香闺秘档部位档案(mergedSecretArchive);
    const 香闺秘档部位档案 = 从历史回填NPC香闺秘档部位档案(rawSecretArchive, mergedHistory);
    // [调试] 记录合并过程
    const leftParts = Object.keys(leftSecretArchive || {});
    const rightParts = Object.keys(rightSecretArchive || {});
    const mergedParts = Object.keys(mergedSecretArchive || {});
    const rawParts = Object.keys(rawSecretArchive || {});
    const finalParts = Object.keys(香闺秘档部位档案 || {});
    if (leftParts.length > 0 || rightParts.length > 0 || mergedParts.length > 0) {
        console.log('[香闺秘档调试] 合并NPC图片档案对象', {
            leftParts,
            rightParts,
            mergedParts,
            rawParts,
            finalParts,
            historyCount: mergedHistory.length
        });
        // 如果合并后部位减少，详细记录丢失的部位
        const lostParts = mergedParts.filter(p => !finalParts.includes(p));
        if (lostParts.length > 0) {
            console.warn('[香闺秘档调试] 合并后丢失部位!', {
                lostParts,
                mergedDetail: lostParts.map(p => ({
                    part: p,
                    raw: mergedSecretArchive[p],
                    normalized: rawSecretArchive?.[p]
                }))
            });
        }
    }
    if (!recent && mergedHistory.length <= 0 && !香闺秘档部位档案 && !已选头像图片ID && !已选立绘图片ID && !已选背景图片ID) {
        return undefined;
    }
    return {
        ...(recent ? { 最近生图结果: recent } : {}),
        ...(mergedHistory.length > 0 ? { 生图历史: mergedHistory } : {}),
        ...(已选头像图片ID ? { 已选头像图片ID } : {}),
        ...(已选立绘图片ID ? { 已选立绘图片ID } : {}),
        ...(已选背景图片ID ? { 已选背景图片ID } : {}),
        ...(香闺秘档部位档案 ? { 香闺秘档部位档案 } : {})
    };
};

const NPC真实姓名最大长度 = 6;
const NPC真实姓名最小长度 = 2;
// 注意：以下两个姓名池已被 utils/templateNameBlacklist.ts 的「男性/中性模板姓名黑名单」取代。
// 它们不再用于给 NPC 改名（选择男性或中性NPC姓名 当前无调用方），
// 其中的名字（林砚舟/许明澈/顾长风 等）现在属于"被反复使用的模板名"，会被变量生成校验拦截。
// 保留仅为兼容历史引用；如需新增默认名，请改用 templateNameBlacklist 之外的原创姓名。
const 男性NPC真实姓名列表 = [
    '顾长风', '沈砚', '陆怀安', '谢行舟', '裴景明', '温玄', '晏清河', '秦照夜',
    '傅云峥', '宁远山', '赵平安', '林砚舟', '许明澈', '周临渊', '韩不疑', '唐问川',
    '宋青崖', '叶归尘', '江听澜', '方知白', '洛怀瑾', '萧承影', '陈照微', '岑越'
];
const 中性NPC真实姓名列表 = [
    '云照', '青棠', '闻溪', '桑宁', '辛夷', '乔霜', '尹舟', '郁离',
    '楚衡', '姜行', '阮清', '奚白', '叶澄', '洛微', '祝宁', '温竹'
];
const 噪声NPC姓名片段正则 = /(?:轻声|低声|细语|小声|柔声|温声|沉声|冷声|厉声|压低|喃喃|喃语|嘀咕|说道|说着|问道|答道|开口|补充|解释|提醒|笑着|苦笑|皱眉|抬眼|抬头|看向|望向|回头|点头|摇头|叹息|擦净|将|把|并|却|已经|刚刚|没有|只能|只好|不得不|勉强|继续|仍旧|还是)/;
const 噪声NPC姓名收尾正则 = /(?:地|着|了|道|问|说)$/;
const 噪声NPC姓名完整短语正则 = /^(?:(?:他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人))?(?:只能|只好|只得|不得不|勉强|连忙|赶紧|急忙|仍旧|还是|却|并|但|又|便|就|再)?(?:强辩|辩解|解释|补充|提醒|回答|答话|应声|开口|说道|说着|问道|答道|低声|轻声|沉声|苦笑|皱眉|点头|摇头|叹息|看向|望向|回头|抬眼|抬头|擦净)$/;

const 是否噪声NPC姓名 = (value: unknown): boolean => {
    const name = 规范化文本(value);
    if (!name || hasNpcNamePollution(typeof value === 'string' ? value : '')) return true;
    if (/^(?:未命名NPC|未命名|未知|无名|角色|NPC|npc)\d*$/u.test(name)) return true;
    if (/^(旁白|判定|NSFW判定|免责声明|disclaimer|主神|系统|提示|公告)$/.test(name)) return true;
    if (是否含姓名叙事污染(name) || !isNpcNameFormatValid(name)) return true;
    if (isMultilingualNpcName(name)) return false;
    if (name.length > 12 || name.length > NPC真实姓名最大长度) return true;
    if (/[，。！？；：、,.!?;:\s\n\r]/.test(name)) return true;
    if (/^[\u4e00-\u9fa5]{2,3}$/u.test(name)) {
        if (/^(此时|此刻|同时|另一边|不远处|远方|身后|前方|这时|那时|突然|忽然|瞬间|刹那|所有人|全场)$/u.test(name)) return true;
        return false;
    }
    if (/^(?:自己|自身|本人|主角|玩家|他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人)(?:已经|没有|只能|只好|仍旧|还是|刚刚|继续|再|又|便|就|不再|无法|不能)?.*$/u.test(name)) return true;
    if (噪声NPC姓名完整短语正则.test(name)) return true;
    if (/^(?:自己|自身|本人|主角|玩家|他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人).{1,10}$/.test(name) && 噪声NPC姓名片段正则.test(name)) return true;
    if (name.length >= 4 && 噪声NPC姓名收尾正则.test(name) && 噪声NPC姓名片段正则.test(name)) return true;
    return false;
};

const 是否真实NPC姓名 = (value: unknown): boolean => {
    const name = 规范化文本(value).replace(/\s+/g, '');
    if (name.length < NPC真实姓名最小长度 || name.length > NPC真实姓名最大长度) return false;
    if (!/^[\u4e00-\u9fa5]{2,4}$/u.test(name)) return false;
    if (是否噪声NPC姓名(name)) return false;
    if (/^(?:未知|无名|未命名|某人|路人|角色|人物|NPC|同门|随行者|队友|弟子|主神|系统|提示|公告)\d*$/u.test(name)) return false;
    if (/(?:女子|女人|少女|姑娘|男子|男人|少年|老者|老人|太监|内侍|侍卫|护卫|弟子|同门|掌柜|管事|宫女|丫鬟|小厮|车夫)$/u.test(name)) return false;
    return true;
};

const 选择男性或中性NPC姓名 = (npc: any, index: number, usedNames: Set<string>): string => {
    const text = [npc?.id, npc?.姓名, npc?.性别, npc?.身份, npc?.简介, npc?.境界, index]
        .map((value) => 规范化文本(value))
        .join('|');
    const pool = /女|女子|少女|姑娘|侍女|丫鬟|妇人|夫人/.test(text)
        ? 中性NPC真实姓名列表
        : (/男|男子|少年|老者|太监|内侍|侍卫|护卫|公子|汉子/.test(text) ? 男性NPC真实姓名列表 : 中性NPC真实姓名列表);
    const start = 稳定区间整数(`${text}:real-name`, 0, Math.max(0, pool.length - 1));
    for (let offset = 0; offset < pool.length; offset += 1) {
        const candidate = pool[(start + offset) % pool.length];
        if (candidate && !usedNames.has(candidate)) return candidate;
    }
    return `${pool[start] || '云照'}${usedNames.size + 1}`;
};

const 修复NPC真实姓名列表 = (list: any[], options?: { 保留非姓名库主要女性名?: boolean }): any[] => {
    void options;
    return Array.isArray(list) ? list : [];
};

const 是否应丢弃NPC条目 = (rawNpc: any): boolean => {
    if (!rawNpc || typeof rawNpc !== 'object' || Array.isArray(rawNpc)) return false;
    const name = 取首个非空文本(rawNpc?.姓名, rawNpc?.名称, rawNpc?.name);
    const rawName = rawNpc?.姓名 || rawNpc?.名称 || rawNpc?.name;
    // 明确非法格式或叙事污染不能凭稳定 ID/完整档案获得豁免；历史占位档案仍沿用原修复通道。
    if (typeof rawName === 'string' && hasNpcNamePollution(rawName)) return true;
    if (是否含姓名叙事污染(name) || (!判断NPC姓名疑似占位(name) && !isNpcNameFormatValid(name))) return true;
    // 势力 / 门派 / 商号 / 家族是组织不是人物（玩家反馈：四海金行被解析成人物进了道友录）。
    // 只有带明确人物证据的条目豁免——对白登场、主要角色、队友；旧档已被污染的组织占位条目
    // 会在这里被清掉，下次同步自动从社交列表消失。
    if (
        是否疑似组织名称(name)
        && rawNpc?.对白登场 !== true
        && rawNpc?.是否主要角色 !== true
        && rawNpc?.是否队友 !== true
    ) return true;
    // "角色9" 这类占位名含数字，不被 是否噪声NPC姓名 命中，需额外用占位判断兜住，否则空壳会被当正常姓名保留。
    if (!是否噪声NPC姓名(name) && !判断NPC姓名疑似占位(name)) return false;
    if (rawNpc?.对白登场 === true || rawNpc?.自动补全头像 === true) return true;
    const id = 取首个非空文本(rawNpc?.id, rawNpc?.ID);
    const hasStableId = Boolean(id && !/^npc_\d+$/.test(id));
    const hasSubstantialProfile = Boolean(
        取首个非空文本(rawNpc?.外貌描写, rawNpc?.身份, rawNpc?.简介, rawNpc?.境界)
        || rawNpc?.是否主要角色 === true
        || rawNpc?.是否队友 === true
    );
    return !hasStableId || !hasSubstantialProfile;
};

const 推断NPC性别 = (npc: any): string => {
    const raw = 规范化文本(npc?.性别);
    const normalizedRaw = 规范化性别枚举(raw);
    if (normalizedRaw !== '未知') return normalizedRaw;
    const 扶她设定 = 规范化文本(npc?.扶她设定);
    if (扶她设定 && !/^(无扶她设定|否|无)$/u.test(扶她设定) && /扶她/.test(扶她设定)) return '扶她';
    const 男娘设定 = 规范化文本(npc?.男娘设定);
    if (男娘设定 && !/^(无男娘设定|否|无)$/u.test(男娘设定) && /男娘/.test(男娘设定)) return '男娘';
    return '未知';
};

const 规范化性别枚举 = (value: unknown): '男' | '女' | '男娘' | '扶她' | '未知' => {
    const text = 规范化文本(value);
    if (!text || /^(未知|不详|未定|待定|无)$/u.test(text)) return '未知';
    if (/扶她/.test(text)) return '扶她';
    if (/男娘/.test(text)) return '男娘';
    if (/^(男|男性|男子|男修|男身|男性修士)$/u.test(text)) return '男';
    if (/^(女|女性|女子|女修|女身|女性修士)$/u.test(text)) return '女';
    return '未知';
};

const 性别是否明确 = (value: unknown): value is '男' | '女' | '男娘' | '扶她' => {
    const text = 规范化性别枚举(value);
    return text === '男' || text === '女' || text === '男娘' || text === '扶她';
};

const 重算合并后NPC性别 = (leftRaw: any, rightRaw: any): string => {
    const rightExplicit = 规范化性别枚举(rightRaw?.性别);
    if (性别是否明确(rightExplicit)) return rightExplicit;
    const leftExplicit = 规范化性别枚举(leftRaw?.性别);
    if (性别是否明确(leftExplicit)) return leftExplicit;

    const rightDerived = 推断NPC性别(rightRaw);
    if (性别是否明确(rightDerived)) return rightDerived;
    const leftDerived = 推断NPC性别(leftRaw);
    if (性别是否明确(leftDerived)) return leftDerived;
    console.info('[npc.gender.resolved]', {
        leftName: 规范化文本(leftRaw?.姓名),
        rightName: 规范化文本(rightRaw?.姓名),
        leftGender: 规范化文本(leftRaw?.性别) || 'unknown',
        rightGender: 规范化文本(rightRaw?.性别) || 'unknown',
        resolvedGender: '未知',
        resolver: 'merge-fallback',
        confidence: 'low'
    });
    return '未知';
};

const 推断NPC年龄 = (npc: any, fallbackIndex: number): number => {
    const parsed = Number(npc?.年龄);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed);
    const text = [npc?.姓名, npc?.身份, npc?.简介, npc?.境界, npc?.外貌描写, npc?.身材描写]
        .map((value) => 规范化文本(value))
        .join(' ');
    if (/老者|老人|长老|掌门|宗主|族老|老妪/.test(text)) return 稳定区间整数(`${text}:age`, 45, 68);
    if (/中年|执事|管事|掌柜|夫人|妇人|叔|伯|婶/.test(text)) return 稳定区间整数(`${text}:age`, 28, 42);
    if (/少女|少年|弟子|同门|师妹|师弟|侍女|丫鬟/.test(text)) return 稳定区间整数(`${text}:age`, 18, 24);
    return 稳定区间整数(`${text || npc?.id || fallbackIndex}:age`, 18, 32);
};

const 规范化NPC身份 = (npc: any): string => {
    const raw = 清洗身份混合分隔(npc?.身份);
    if (raw && !/^(未知|未知身份|不详|待补充|剧情对话人物|对话人物|路人)$/u.test(raw)) return raw;
    const text = [npc?.姓名, npc?.简介, npc?.所属势力, npc?.关系状态].map((value) => 规范化文本(value)).join(' ');
    if (/同门|师兄|师姐|师弟|师妹|青云山庄/.test(text)) return '同门';
    if (/侍卫|护卫|守卫/.test(text)) return '护卫';
    if (/侍女|丫鬟/.test(text)) return '侍女';
    if (/掌柜|商会|商贾|牙行|拍卖/.test(text)) return '商会人士';
    if (/敌|水贼|山贼|匪|刺客/.test(text)) return '敌对人物';
    return npc?.是否队友 === true ? '随行同伴' : '江湖人物';
};

const 规范化NPC关系状态 = (npc: any): string => {
    const raw = 规范化文本(npc?.关系状态);
    if (raw && !/^(未知|不详|待补充)$/u.test(raw)) return raw;
    if (npc?.是否队友 === true) return '队友';
    if (npc?.是否在场 === true) return '同场';
    return '初识';
};

const 规范化NPC简介 = (npc: any, identity: string): string => {
    const raw = 规范化文本(npc?.简介);
    // 模型偶发把同一句经历连写两遍；落库时先剔除完全重复的段落/句子，
    // 展示端再兜一层，避免老存档里的重复文本一直留在界面上。
    if (raw && !/^(暂无简介|未知|不详|待补充)$/u.test(raw)) return 整理NPC简介文本(raw) || raw;
    const name = 规范化文本(npc?.姓名);
    const realm = 规范化文本(npc?.境界);
    return [name, identity, realm && !/^未知/.test(realm) ? realm : ''].filter(Boolean).join('，') || '新近露面之江湖人物，来历尚待探明。';
};

/** 叙事名称只在与真实姓名不同时才有意义；相同/空值一律不落库，老存档自然回退到姓名。 */
const 规范化NPC叙事名称 = (npc: any, realName: string): string | undefined => {
    const raw = 规范化文本(npc?.叙事名称 ?? npc?.叙事称呼);
    const real = 规范化文本(realName);
    if (!raw || !real || raw === real) return undefined;
    if (/^(未知|不详|无|暂无|待补充)$/u.test(raw)) return undefined;
    return raw;
};

const 校准NPC亲密边界 = (npc: any): any => {
    if (!npc || typeof npc !== 'object' || !npc.亲密边界档案 || typeof npc.亲密边界档案 !== 'object') {
        return npc;
    }
    const { 已发生行为 } = 提取对象已发生亲密行为(npc.首次亲密记录);
    const 是否已失贞 = Boolean(npc?.失贞档案?.是否失贞 || npc?.是否处女 === false);
    return {
        ...npc,
        亲密边界档案: 按原型校准亲密边界档案(
            同步亲密边界ASD阈值(npc.亲密边界档案, { 首次亲密记录: npc.首次亲密记录 }),
            { 是否已失贞, 已发生行为 }
        )
    };
};

const 标准化单个NPC = (
    rawNpc: any,
    fallbackIndex: number,
    options?: { skipBoundaryPrototypeCalibration?: boolean }
): any => {
    let npc = rawNpc && typeof rawNpc === 'object' ? rawNpc : {};
    if (是否仅闻名NPC(npc)) return { ...npc, 记忆: 标准化NPC记忆(npc.记忆) };
    if (npc.来源 === '正文提及' && npc.关系状态 === '已闻其名' && npc.是否在场) {
        npc = { ...npc, 关系状态: '初识' };
    }
    let npc其他字段 = { ...npc };
    const 外貌描写 = 取首个非空文本(
        npc?.外貌描写,
        npc?.外貌,
        npc?.档案?.外貌要点,
        npc?.档案?.外貌描写
    );
    const 身材描写 = 取首个非空文本(
        npc?.身材描写,
        npc?.身材,
        npc?.档案?.身材要点,
        npc?.档案?.身材描写
    );
    const 衣着风格 = 取首个非空文本(
        npc?.衣着风格,
        npc?.衣着,
        npc?.档案?.衣着风格,
        npc?.档案?.衣着要点
    );
    const 记忆 = 标准化NPC记忆(npc?.记忆);
    const 总结记忆 = 标准化NPC总结记忆(npc?.总结记忆);
    const 当前装备 = 补齐NPC装备(npc?.当前装备, npc);
    const 背包 = 补齐NPC背包(npc?.背包 ?? npc?.物品列表, npc);
    const BUFF = 标准化NPC状态效果(npc?.BUFF ?? npc?.buff ?? npc?.增益);
    const rawDEBUFF = 标准化NPC状态效果(npc?.DEBUFF ?? npc?.debuff ?? npc?.负面状态);
    const 出身背景 = (() => {
        const normalized = 标准化出身背景(npc?.出身背景);
        if (normalized.名称 || normalized.描述 || normalized.效果) return normalized;
        return 推断NPC出身背景(npc);
    })();
    const 天赋列表 = (() => {
        const normalized = 标准化天赋列表(npc?.天赋列表);
        if (normalized.length > 0) return normalized;
        return 推断NPC天赋列表(npc, 出身背景);
    })();
    const 技艺 = 标准化NPC技艺(npc?.技艺);
    if (NPC技艺需要本地推断(技艺)) {
        应用出身天赋技艺推断(技艺, {
            seed: [
                npc?.id,
                npc?.姓名,
                npc?.性别,
                npc?.身份,
                npc?.境界,
                出身背景.名称
            ].map((value) => 规范化文本(value)).join('|'),
            text: [
                npc?.姓名,
                npc?.身份,
                npc?.简介,
                npc?.境界,
                npc?.所属势力,
                出身背景.名称,
                出身背景.描述,
                出身背景.效果
            ].map((value) => 规范化文本(value)).join(' '),
            talents: 天赋列表,
            background: 出身背景,
            major: Boolean(npc?.是否主要角色 || npc?.是否队友 || npc?.好感度 > 30),
            ordinaryRandom: true,
            reasonLabel: '因天赋、出身与经历'
        });
    }
    const 基础属性 = 标准化NPC基础属性(npc);
    const 战斗数值 = 标准化NPC战斗数值(npc);
    const 有死亡事实依据 = NPC有死亡事实依据(npc, 战斗数值);
    npc其他字段 = 移除无依据死亡字段(npc其他字段, 有死亡事实依据, 战斗数值);
    const DEBUFF = 过滤无依据死亡DEBUFF(rawDEBUFF, 有死亡事实依据);
    const 部位状态 = 标准化NPC部位状态(npc, 战斗数值);
    const 核心性格特征 = 取首个非空文本(npc?.核心性格特征);
    const 好感度突破条件 = 取首个非空文本(npc?.好感度突破条件);
    const 关系突破条件 = 取首个非空文本(npc?.关系突破条件);
    const 关系网变量 = 标准化关系网变量(npc?.关系网变量);
    const 生日 = 取首个非空文本(npc?.生日);
    const 对主角称呼 = 取首个非空文本(npc?.对主角称呼);
    const 胸部描述 = 读取胸部描述(npc);
    const 小穴描述 = 读取小穴描述(npc);
    const 屁穴描述 = 读取屁穴描述(npc);
    const 肉棒描述 = 读取肉棒描述(npc);
    const 男娘设定 = 读取男娘设定(npc);
    const 扶她设定 = 读取扶她设定(npc);
    const 性癖 = 读取性癖(npc) || (npc?.是否主要角色 === true ? 生成主要角色默认性癖(npc) : undefined);
    const 敏感点 = 读取敏感点(npc) || (npc?.是否主要角色 === true ? 生成主要角色默认敏感点(npc) : undefined);
    const 子宫 = 标准化子宫档案对象(npc?.子宫 ?? npc?.子宫档案);
    const 上次更新时间 = 解析任意时间字段(npc?.上次更新时间 ?? npc?.最后更新时间 ?? npc?.更新时间);
    const 图片档案 = (() => {
        const source = npc?.图片档案 && typeof npc.图片档案 === 'object' && !Array.isArray(npc.图片档案)
            ? npc.图片档案
            : null;
        return 合并NPC图片档案对象(
            npc?.最近生图结果 && typeof npc.最近生图结果 === 'object'
                ? { 最近生图结果: npc.最近生图结果 }
                : undefined,
            source
        );
    })();
    const 推断性别 = 推断NPC性别(npc);
    const 姿色等级 = 推断姿色等级(npc, 推断性别);
    const 推断年龄 = 推断NPC年龄(npc, fallbackIndex);
    const 推断身份 = 规范化NPC身份(npc);
    const 推断关系状态 = 规范化NPC关系状态(npc);
    const 推断简介 = 规范化NPC简介(npc, 推断身份);
    const 叙事名称 = 规范化NPC叙事名称(npc, 取首个非空文本(npc?.姓名));
    const 名器档案 = 标准化名器档案(npc?.名器档案, npc, {
        forceFemaleMajor: 推断性别 === '女' && npc?.是否主要角色 === true
    });
    const 旧初夜失贞档案 = (推断性别 === '女' || 推断性别 === '扶她') && (
        npc?.是否处女 === false
        || 取字段文本(npc, '初夜夺取者')
        || 取字段文本(npc, '初夜时间')
        || 取字段文本(npc, '初夜描述')
    ) ? {
        是否失贞: npc?.是否处女 === false,
        第一次对象: 取字段文本(npc, '初夜夺取者'),
        第一次时间: 解析任意时间字段(npc?.初夜时间),
        第一次描述: 取字段文本(npc, '初夜描述')
    } : undefined;
    const 原始失贞档案 = (推断性别 === '女' || 推断性别 === '扶她' || 推断性别 === '男娘')
        ? 合并失贞档案(npc?.失贞档案, 旧初夜失贞档案)
        : undefined;
    const 旧阴道首次记录 = (推断性别 === '女' || 推断性别 === '扶她') && 原始失贞档案?.是否失贞 ? [{
        类型: '阴道交',
        是否已发生: true,
        第一次对象: 原始失贞档案.第一次对象,
        第一次时间: 原始失贞档案.第一次时间,
        第一次描述: 原始失贞档案.第一次描述
    }] : undefined;
    const 首次亲密记录 = 合并首次亲密记录列表(npc?.首次亲密记录 ?? npc?.性经历档案, 旧阴道首次记录, { ...npc, 性别: 推断性别 });
    const 男娘肛交失贞档案 = 推断性别 === '男娘'
        ? (() => {
            const analRecord = (首次亲密记录 || []).find((record: any) => record?.类型 === '肛交' && record?.是否已发生);
            if (!analRecord) return undefined;
            return {
                是否失贞: true,
                第一次对象: analRecord.第一次对象,
                第一次时间: analRecord.第一次时间,
                第一次描述: analRecord.第一次描述
            };
        })()
        : undefined;
    const 失贞档案 = 推断性别 === '女' || 推断性别 === '扶她'
        ? 原始失贞档案
        : 推断性别 === '男娘'
            ? 合并失贞档案(原始失贞档案, 男娘肛交失贞档案)
            : undefined;
    const { 已发生行为: 已发生行为集合 } = 提取对象已发生亲密行为(首次亲密记录);
    const 原始亲密边界 = (npc?.亲密边界档案 && typeof npc.亲密边界档案 === 'object' && !Array.isArray(npc.亲密边界档案) && Object.keys(npc.亲密边界档案).length > 0)
        ? npc.亲密边界档案
        : ((推断性别 === '女' || 推断性别 === '扶她' || 推断性别 === '男娘') && npc?.是否主要角色 === true
            ? 构建默认亲密边界档案({
                性格: 核心性格特征,
                身份: 推断身份,
                简介: 推断简介,
                关系状态: 推断关系状态,
                是否已失贞: Boolean(失贞档案?.是否失贞),
                已发生行为: 已发生行为集合
            })
            : npc?.亲密边界档案);
    const syncedBoundary = 同步亲密边界ASD阈值(原始亲密边界, {
        首次亲密记录,
        跳过对他人校准: options?.skipBoundaryPrototypeCalibration === true
    });
    const 亲密边界档案 = options?.skipBoundaryPrototypeCalibration
        ? syncedBoundary
        : 按原型校准亲密边界档案(syncedBoundary, {
            是否已失贞: Boolean(失贞档案?.是否失贞),
            已发生行为: 已发生行为集合
        });

    return {
        ...npc其他字段,
        id: 取首个非空文本(npc?.id, `npc_${fallbackIndex}`) || `npc_${fallbackIndex}`,
        姓名: 取首个非空文本(npc?.姓名, `角色${fallbackIndex}`) || `角色${fallbackIndex}`,
        叙事名称: 叙事名称 || undefined,
        性别: 推断性别,
        年龄: 推断年龄,
        ...(生日 ? { 生日 } : {}),
        境界: 规范化境界显示文本(npc?.境界, '未知境界'),
        ...(
            npc?.灵根 !== undefined
            || npc?.灵根资质 !== undefined
            || npc?.当前灵力 !== undefined
            || npc?.最大灵力 !== undefined
            || npc?.当前神识 !== undefined
            || npc?.最大神识 !== undefined
            || npc?.丹田状态 !== undefined
            || npc?.道基状态 !== undefined
            || npc?.心魔值 !== undefined
            || npc?.功德 !== undefined
            || npc?.业力 !== undefined
                ? {
                    灵根: 规范化文本(npc?.灵根, '未鉴定灵根'),
                    灵根资质: 规范化文本(npc?.灵根资质, '未鉴定'),
                    当前灵力: Math.max(0, 规范化数值(npc?.当前灵力, 0)),
                    最大灵力: Math.max(0, 规范化数值(npc?.最大灵力, 0)),
                    当前神识: Math.max(0, 规范化数值(npc?.当前神识, 0)),
                    最大神识: Math.max(0, 规范化数值(npc?.最大神识, 0)),
                    丹田状态: 规范化文本(npc?.丹田状态, '稳定'),
                    道基状态: 规范化文本(npc?.道基状态, '未筑道基'),
                    心魔值: Math.max(0, 规范化数值(npc?.心魔值, 0)),
                    功德: 规范化数值(npc?.功德, 0),
                    业力: 规范化数值(npc?.业力, 0)
                }
                : {}
        ),
        身份: 推断身份,
        是否在场: typeof npc?.是否在场 === 'boolean' ? npc.是否在场 : true,
        是否队友: typeof npc?.是否队友 === 'boolean' ? npc.是否队友 : false,
        是否主要角色: typeof npc?.是否主要角色 === 'boolean' ? npc.是否主要角色 : false,
        好感度: Number.isFinite(Number(npc?.好感度)) ? Number(npc.好感度) : 0,
        关系状态: 推断关系状态,
        ...(对主角称呼 ? { 对主角称呼 } : {}),
        简介: 推断简介,
        力量: 基础属性.力量,
        敏捷: 基础属性.敏捷,
        体质: 基础属性.体质,
        根骨: 基础属性.根骨,
        悟性: 基础属性.悟性,
        福源: 基础属性.福源,
        境界层级: 基础属性.境界层级,
        攻击力: 战斗数值.攻击力,
        防御力: 战斗数值.防御力,
        当前血量: 战斗数值.当前血量,
        最大血量: 战斗数值.最大血量,
        当前精力: 战斗数值.当前精力,
        最大精力: 战斗数值.最大精力,
        当前内力: 战斗数值.当前内力,
        最大内力: 战斗数值.最大内力,
        ...部位状态,
        当前装备,
        背包,
        BUFF,
        DEBUFF,
        天赋列表,
        出身背景,
        技艺,
        记忆,
        ...(总结记忆.length > 0 ? { 总结记忆 } : {}),
        ...(核心性格特征 ? { 核心性格特征 } : {}),
        ...(好感度突破条件 ? { 好感度突破条件 } : {}),
        ...(关系突破条件 ? { 关系突破条件 } : {}),
        ...(Array.isArray(关系网变量) && 关系网变量.length > 0 ? { 关系网变量 } : {}),
        ...(外貌描写 ? { 外貌描写 } : {}),
        ...(身材描写 ? { 身材描写 } : {}),
        ...(衣着风格 ? { 衣着风格 } : {}),
        ...(胸部描述 ? { 胸部描述 } : {}),
        ...(小穴描述 ? { 小穴描述 } : {}),
        ...(屁穴描述 ? { 屁穴描述 } : {}),
        ...(肉棒描述 ? { 肉棒描述 } : {}),
        ...(男娘设定 ? { 男娘设定 } : {}),
        ...(扶她设定 ? { 扶她设定 } : {}),
        ...(性癖 ? { 性癖 } : {}),
        ...(敏感点 ? { 敏感点 } : {}),
        ...(姿色等级 ? { 姿色等级 } : {}),
        ...(名器档案 ? { 名器档案 } : {}),
        ...(亲密边界档案 !== undefined ? { 亲密边界档案 } : {}),
        ...(子宫 ? { 子宫 } : {}),
        失贞档案,
        ...(首次亲密记录 ? { 首次亲密记录 } : {}),
        ...(上次更新时间 ? { 上次更新时间 } : {}),
        ...(图片档案 ? { 图片档案, 最近生图结果: 图片档案.最近生图结果 } : (npc?.图片档案 ? { 图片档案: npc.图片档案, 最近生图结果: npc.最近生图结果 } : {}))
    };
};

const 合并NPC对象 = (
    leftRaw: any,
    rightRaw: any,
    fallbackIndex: number,
    options?: { skipBoundaryPrototypeCalibration?: boolean }
): any => {
    const left = 标准化单个NPC(leftRaw, fallbackIndex, { skipBoundaryPrototypeCalibration: true });
    const right = 标准化单个NPC(rightRaw, fallbackIndex, { skipBoundaryPrototypeCalibration: true });
    const leftNameKey = 归一化键(left?.姓名);
    const rightNameKey = 归一化键(right?.姓名);
    const shouldPreserveLeftId = NPC占位身份疑似同一人(left, right) || (!!leftNameKey && leftNameKey === rightNameKey);
    const mergedMemory = 标准化NPC记忆([...(left.记忆 || []), ...(right.记忆 || [])]);
    const mergedSummaryMemory = 标准化NPC总结记忆([...(left.总结记忆 || []), ...(right.总结记忆 || [])]);

    const mergedWomb = 合并子宫档案(left?.子宫, right?.子宫);

    const mergedEquip = (() => {
        const leftEquip = 标准化NPC装备(leftRaw?.当前装备);
        const rightEquip = 标准化NPC装备(rightRaw?.当前装备);
        const keys = ['主武器', '副武器', '服装', '饰品', '内衣', '内裤', '袜饰', '鞋履'];
        const out: Record<string, string> = {};
        keys.forEach((k) => {
            const text = 取更优文本(取字段文本(leftEquip, k), 取字段文本(rightEquip, k));
            out[k] = text || '无';
        });
        return 补齐NPC装备(out, { ...left, ...right });
    })();
    const mergedRawBag = [...标准化NPC背包(leftRaw?.背包 ?? leftRaw?.物品列表), ...标准化NPC背包(rightRaw?.背包 ?? rightRaw?.物品列表)]
        .filter((item, index, list) => list.findIndex((candidate) => candidate.名称 === item.名称 && candidate.类型 === item.类型) === index);
    const mergedBuff = [...标准化NPC状态效果(left?.BUFF), ...标准化NPC状态效果(right?.BUFF)]
        .filter((item, index, list) => list.findIndex((candidate) => candidate.名称 === item.名称) === index);
    const mergedSkills = 标准化NPC技艺([...标准化NPC技艺(left?.技艺), ...标准化NPC技艺(right?.技艺)]);
    const mergedBackground = (() => {
        const rightBackground = 标准化出身背景(right?.出身背景);
        const leftBackground = 标准化出身背景(left?.出身背景);
        const merged = {
            名称: 取更优文本(leftBackground.名称, rightBackground.名称) || '',
            描述: 取更优文本(leftBackground.描述, rightBackground.描述) || '',
            效果: 取更优文本(leftBackground.效果, rightBackground.效果) || ''
        };
        if (merged.名称 || merged.描述 || merged.效果) return merged;
        return 推断NPC出身背景({ ...left, ...right });
    })();
    const mergedTalents = (() => {
        const list = [...标准化天赋列表(left?.天赋列表), ...标准化天赋列表(right?.天赋列表)];
        const seen = new Set<string>();
        const deduped = list.filter((item) => {
            const key = item.名称 || `${item.描述}|${item.效果}`;
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        return deduped.length > 0 ? deduped : 推断NPC天赋列表({ ...left, ...right }, mergedBackground);
    })();
    const mergedRelationNet = 合并关系网变量(left?.关系网变量, right?.关系网变量);
    const mergedImageArchive = 合并NPC图片档案对象(left?.图片档案, right?.图片档案);
    const mergedSexLossArchive = 合并失贞档案(left?.失贞档案, right?.失贞档案);
    const mergedFirstIntimacyRecords = 合并首次亲密记录列表(left?.首次亲密记录, right?.首次亲密记录, { ...left, ...right });
    const mergedBaseAttrs = 标准化NPC基础属性({ ...left, ...right });
    const mergedBaseForCombat = {
        ...left,
        ...right,
        ...mergedBaseAttrs,
        攻击力: Number.isFinite(Number(right?.攻击力)) && Number(right?.攻击力) > 0
            ? Number(right.攻击力)
            : (Number.isFinite(Number(left?.攻击力)) && Number(left?.攻击力) > 0 ? Number(left.攻击力) : undefined),
        防御力: Number.isFinite(Number(right?.防御力)) && Number(right?.防御力) > 0
            ? Number(right.防御力)
            : (Number.isFinite(Number(left?.防御力)) && Number(left?.防御力) > 0 ? Number(left.防御力) : undefined),
        当前血量: Number.isFinite(Number(right?.当前血量))
            ? Number(right.当前血量)
            : (Number.isFinite(Number(left?.当前血量)) ? Number(left.当前血量) : undefined),
        最大血量: Number.isFinite(Number(right?.最大血量))
            ? Number(right.最大血量)
            : (Number.isFinite(Number(left?.最大血量)) ? Number(left.最大血量) : undefined),
        当前精力: Number.isFinite(Number(right?.当前精力))
            ? Number(right.当前精力)
            : (Number.isFinite(Number(left?.当前精力)) ? Number(left.当前精力) : undefined),
        最大精力: Number.isFinite(Number(right?.最大精力))
            ? Number(right.最大精力)
            : (Number.isFinite(Number(left?.最大精力)) ? Number(left.最大精力) : undefined),
        当前内力: Number.isFinite(Number(right?.当前内力))
            ? Number(right.当前内力)
            : (Number.isFinite(Number(left?.当前内力)) ? Number(left.当前内力) : undefined),
        最大内力: Number.isFinite(Number(right?.最大内力))
            ? Number(right.最大内力)
            : (Number.isFinite(Number(left?.最大内力)) ? Number(left.最大内力) : undefined)
    };
    const mergedCombat = 标准化NPC战斗数值(mergedBaseForCombat);
    const mergedDebuff = 过滤无依据死亡DEBUFF(
        [...标准化NPC状态效果(left?.DEBUFF), ...标准化NPC状态效果(right?.DEBUFF)]
            .filter((item, index, list) => list.findIndex((candidate) => candidate.名称 === item.名称) === index),
        NPC有死亡事实依据({ ...left, ...right }, mergedCombat)
    );
    const mergedBag = mergedRawBag;
    const mergedName = 选择合并后NPC姓名(left, right) || `角色${fallbackIndex}`;
    const legacyPlaceholderName = (() => {
        const leftName = 规范化文本(left?.姓名);
        const rightName = 规范化文本(right?.姓名);
        if (leftName && leftName !== mergedName && 判断NPC姓名疑似占位(leftName)) return leftName;
        if (rightName && rightName !== mergedName && 判断NPC姓名疑似占位(rightName)) return rightName;
        return '';
    })();
    const mergedIdentity = 取更优文本(取字段文本(left, '身份'), 取字段文本(right, '身份')) || '未知身份';
    // 两份档案合并时简介可能被直接拼接；去重后再落库，避免「人物生平」显示两遍同一句。
    const mergedIntroBase = 整理NPC简介文本(
        合并补充文本(取字段文本(left, '简介'), 取字段文本(right, '简介'))
    ) || '暂无简介';
    const mergedIntro = 整理NPC简介文本(legacyPlaceholderName
        && ![mergedIdentity, mergedIntroBase].some((text) => 归一化键(text).includes(归一化键(legacyPlaceholderName)))
        ? `${mergedIntroBase}（曾以“${legacyPlaceholderName}”指称。）`
        : mergedIntroBase) || mergedIntroBase;
    const mergedGender = 重算合并后NPC性别(leftRaw, rightRaw);
    const mergedIsMajor = Boolean(left?.是否主要角色) || Boolean(right?.是否主要角色);
    const mergedArtifactArchive = 标准化名器档案(
        [...(Array.isArray(left?.名器档案) ? left.名器档案 : []), ...(Array.isArray(right?.名器档案) ? right.名器档案 : [])],
        { ...left, ...right, 性别: mergedGender, 是否主要角色: mergedIsMajor },
        { forceFemaleMajor: mergedGender === '女' && mergedIsMajor }
    );

    const rawMergedBoundary = 合并亲密边界档案对象(leftRaw?.亲密边界档案, rightRaw?.亲密边界档案);
    const syncedMergedBoundary = 同步亲密边界ASD阈值(rawMergedBoundary, {
        首次亲密记录: mergedFirstIntimacyRecords,
        跳过对他人校准: options?.skipBoundaryPrototypeCalibration === true
    });
    const { 已发生行为: mergedOccurredActs } = 提取对象已发生亲密行为(mergedFirstIntimacyRecords);
    const mergedIntimacyBoundary = options?.skipBoundaryPrototypeCalibration
        ? syncedMergedBoundary
        : 按原型校准亲密边界档案(syncedMergedBoundary, {
            是否已失贞: Boolean(mergedSexLossArchive?.是否失贞),
            已发生行为: mergedOccurredActs
        });

    return {
        ...left,
        ...right,
        ...(mergedIntimacyBoundary !== undefined ? { 亲密边界档案: mergedIntimacyBoundary } : {}),
        id: shouldPreserveLeftId
            ? (取首个非空文本(left.id, right.id, `npc_${fallbackIndex}`) || `npc_${fallbackIndex}`)
            : (取首个非空文本(right.id, left.id, `npc_${fallbackIndex}`) || `npc_${fallbackIndex}`),
        姓名: mergedName,
        性别: mergedGender,
        年龄: Number.isFinite(Number(right?.年龄))
            ? Number(right.年龄)
            : (Number.isFinite(Number(left?.年龄)) ? Number(left.年龄) : undefined),
        生日: 取更优文本(取字段文本(left, '生日'), 取字段文本(right, '生日')),
        境界: 规范化境界显示文本(取更优文本(取字段文本(left, '境界'), 取字段文本(right, '境界')), '未知境界'),
        身份: mergedIdentity,
        当前位置: 取更优文本(取字段文本(left, '当前位置'), 取字段文本(right, '当前位置')),
        当前地点: 取更优文本(取字段文本(left, '当前地点'), 取字段文本(right, '当前地点')),
        位置路径: 取更优文本(取字段文本(left, '位置路径'), 取字段文本(right, '位置路径')),
        当前任务: 取更优文本(取字段文本(left, '当前任务'), 取字段文本(right, '当前任务')),
        行动意图: 取更优文本(取字段文本(left, '行动意图'), 取字段文本(right, '行动意图')),
        待执行指令: 取更优文本(取字段文本(left, '待执行指令'), 取字段文本(right, '待执行指令')),
        指令来源: 取更优文本(取字段文本(left, '指令来源'), 取字段文本(right, '指令来源')),
        指令时间: 取更优文本(取字段文本(left, '指令时间'), 取字段文本(right, '指令时间')),
        预期汇合地点: 取更优文本(取字段文本(left, '预期汇合地点'), 取字段文本(right, '预期汇合地点')),
        是否在场: typeof right?.是否在场 === 'boolean'
            ? right.是否在场
            : (typeof left?.是否在场 === 'boolean' ? left.是否在场 : true),
        是否队友: typeof right?.是否队友 === 'boolean'
            ? right.是否队友
            : (typeof left?.是否队友 === 'boolean' ? left.是否队友 : false),
        是否主要角色: mergedIsMajor,
        好感度: Number.isFinite(Number(right?.好感度))
            ? Number(right.好感度)
            : (Number.isFinite(Number(left?.好感度)) ? Number(left.好感度) : 0),
        关系状态: 取更优文本(取字段文本(left, '关系状态'), 取字段文本(right, '关系状态')) || '未知',
        对主角称呼: 取更优文本(取字段文本(left, '对主角称呼'), 取字段文本(right, '对主角称呼')),
        简介: mergedIntro,
        力量: mergedBaseAttrs.力量,
        敏捷: mergedBaseAttrs.敏捷,
        体质: mergedBaseAttrs.体质,
        根骨: mergedBaseAttrs.根骨,
        悟性: mergedBaseAttrs.悟性,
        福源: mergedBaseAttrs.福源,
        境界层级: mergedBaseAttrs.境界层级,
        核心性格特征: 取更优文本(取字段文本(left, '核心性格特征'), 取字段文本(right, '核心性格特征')),
        好感度突破条件: 取更优文本(取字段文本(left, '好感度突破条件'), 取字段文本(right, '好感度突破条件')),
        关系突破条件: 取更优文本(取字段文本(left, '关系突破条件'), 取字段文本(right, '关系突破条件')),
        关系网变量: mergedRelationNet,
        外貌描写: 取更优文本(取字段文本(left, '外貌描写'), 取字段文本(right, '外貌描写')),
        身材描写: 取更优文本(取字段文本(left, '身材描写'), 取字段文本(right, '身材描写')),
        衣着风格: 取更优文本(取字段文本(left, '衣着风格'), 取字段文本(right, '衣着风格')),
        胸部描述: 取更新文本(读取胸部描述(left), 读取胸部描述(right)),
        小穴描述: 取更新文本(读取小穴描述(left), 读取小穴描述(right)),
        屁穴描述: 取更新文本(读取屁穴描述(left), 读取屁穴描述(right)),
        肉棒描述: 取更新文本(读取肉棒描述(left), 读取肉棒描述(right)),
        男娘设定: 取更新文本(读取男娘设定(left), 读取男娘设定(right)),
        扶她设定: 取更新文本(读取扶她设定(left), 读取扶她设定(right)),
        性癖: 取更新文本(读取性癖(left), 读取性癖(right)),
        敏感点: 取更新文本(读取敏感点(left), 读取敏感点(right)),
        ...(mergedArtifactArchive ? { 名器档案: mergedArtifactArchive } : {}),
        子宫: mergedWomb,
        ...(mergedSexLossArchive ? { 失贞档案: mergedSexLossArchive } : {}),
        ...(mergedFirstIntimacyRecords ? { 首次亲密记录: mergedFirstIntimacyRecords } : {}),
        是否处女: typeof right?.是否处女 === 'boolean'
            ? right.是否处女
            : (typeof left?.是否处女 === 'boolean' ? left.是否处女 : undefined),
        初夜夺取者: 取更优文本(取字段文本(left, '初夜夺取者'), 取字段文本(right, '初夜夺取者')),
        初夜时间: (() => {
            const leftTime = 取字段文本(left, '初夜时间');
            const rightTime = 取字段文本(right, '初夜时间');
            const l = leftTime ? (normalizeCanonicalGameTime(leftTime) || leftTime) : undefined;
            const r = rightTime ? (normalizeCanonicalGameTime(rightTime) || rightTime) : undefined;
            return 取更优文本(l, r);
        })(),
        初夜描述: 取更优文本(取字段文本(left, '初夜描述'), 取字段文本(right, '初夜描述')),
        攻击力: mergedCombat.攻击力,
        防御力: mergedCombat.防御力,
        上次更新时间: (() => {
            const l = 解析任意时间字段(left?.上次更新时间 ?? left?.最后更新时间 ?? left?.更新时间);
            const r = 解析任意时间字段(right?.上次更新时间 ?? right?.最后更新时间 ?? right?.更新时间);
            return 取更优文本(l, r);
        })(),
        当前血量: mergedCombat.当前血量,
        最大血量: mergedCombat.最大血量,
        当前精力: mergedCombat.当前精力,
        最大精力: mergedCombat.最大精力,
        当前内力: mergedCombat.当前内力,
        最大内力: mergedCombat.最大内力,
        当前装备: mergedEquip,
        背包: mergedBag,
        BUFF: mergedBuff,
        DEBUFF: mergedDebuff,
        天赋列表: mergedTalents,
        出身背景: mergedBackground,
        技艺: mergedSkills,
        记忆: mergedMemory,
        ...(mergedSummaryMemory.length > 0 ? { 总结记忆: mergedSummaryMemory } : {}),
        ...(mergedImageArchive ? { 图片档案: mergedImageArchive, 最近生图结果: mergedImageArchive.最近生图结果 } : {})
    };
};

const 合并同名NPC列表 = (
    list: any[],
    options?: { skipBoundaryPrototypeCalibration?: boolean }
): any[] => {
    if (!Array.isArray(list)) return [];
    const merged: any[] = [];
    const nameIndexMap = new Map<string, number>();

    list.filter((rawNpc) => !是否应丢弃NPC条目(rawNpc)).forEach((rawNpc, index) => {
        const normalized = 标准化单个NPC(rawNpc, index, { skipBoundaryPrototypeCalibration: true });
        const nameKey = 归一化键(normalized?.姓名);
        const nameMatchedIndex = nameKey ? nameIndexMap.get(nameKey) : undefined;
        const targetIndex = typeof nameMatchedIndex === 'number' ? nameMatchedIndex : -1;

        if (targetIndex < 0) {
            const pushIndex = merged.length;
            merged.push(normalized);
            const newNameKey = 归一化键(normalized?.姓名);
            if (newNameKey) nameIndexMap.set(newNameKey, pushIndex);
            return;
        }

        merged[targetIndex] = 合并NPC对象(merged[targetIndex], normalized, targetIndex, options);
        const mergedNameKey = 归一化键(merged[targetIndex]?.姓名);
        if (mergedNameKey) nameIndexMap.set(mergedNameKey, targetIndex);
    });

    return merged;
};

const 合并占位NPC列表 = (
    list: any[],
    options?: { 合并精确同名?: boolean; skipBoundaryPrototypeCalibration?: boolean }
): any[] => {
    if (!Array.isArray(list)) return [];
    const merged: any[] = [];
    const nameIndexMap = new Map<string, number>();

    list.filter((rawNpc) => !是否应丢弃NPC条目(rawNpc)).forEach((rawNpc, index) => {
        const normalized = 标准化单个NPC(rawNpc, index, { skipBoundaryPrototypeCalibration: true });
        const nameKey = 归一化键(normalized?.姓名);
        const exactMatchedIndex = nameKey && options?.合并精确同名 !== false ? nameIndexMap.get(nameKey) : undefined;
        const placeholderMatchedIndex = typeof exactMatchedIndex === 'number'
            ? exactMatchedIndex
            : merged.findIndex((candidate) => NPC占位身份疑似同一人(candidate, normalized));
        const targetIndex = typeof placeholderMatchedIndex === 'number' ? placeholderMatchedIndex : -1;

        if (targetIndex < 0) {
            const pushIndex = merged.length;
            merged.push(normalized);
            const newNameKey = 归一化键(normalized?.姓名);
            if (newNameKey) nameIndexMap.set(newNameKey, pushIndex);
            return;
        }

        const previousNameKey = 归一化键(merged[targetIndex]?.姓名);
        输出社交规范化调试('合并占位 NPC', {
            targetIndex,
            left: {
                id: merged[targetIndex]?.id,
                姓名: merged[targetIndex]?.姓名,
                身份: merged[targetIndex]?.身份,
                关系: merged[targetIndex]?.关系
            },
            right: {
                id: normalized?.id,
                姓名: normalized?.姓名,
                身份: normalized?.身份,
                关系: normalized?.关系
            }
        });
        merged[targetIndex] = 合并NPC对象(merged[targetIndex], normalized, targetIndex, options);
        if (previousNameKey && nameIndexMap.get(previousNameKey) === targetIndex) {
            nameIndexMap.delete(previousNameKey);
        }
        const mergedNameKey = 归一化键(merged[targetIndex]?.姓名);
        if (mergedNameKey) nameIndexMap.set(mergedNameKey, targetIndex);
    });

    return merged;
};

const 规范化社交列表 = (raw?: any[], options?: { 合并同名?: boolean; 保留非姓名库主要女性名?: boolean }): any[] => {
    if (!Array.isArray(raw)) return [];
    const list = raw;
    const filtered = list.filter((npc) => !是否应丢弃NPC条目(npc));
    const normalized = filtered.map((npc, index) => 标准化单个NPC(npc, index, { skipBoundaryPrototypeCalibration: true }));
    const merged = (options?.合并同名 === false
        ? 合并占位NPC列表(normalized, { 合并精确同名: true, skipBoundaryPrototypeCalibration: true })
        : 合并占位NPC列表(合并同名NPC列表(normalized, { skipBoundaryPrototypeCalibration: true }), { skipBoundaryPrototypeCalibration: true })
    ).map((npc) => 校准NPC亲密边界(npc));
    输出社交规范化调试('规范化社交列表', {
        inputCount: list.length,
        filteredCount: filtered.length,
        normalizedCount: normalized.length,
        mergedCount: merged.length,
        names: merged.map((npc: any) => npc?.姓名)
    });
    return 修复NPC真实姓名列表(merged, {
        保留非姓名库主要女性名: options?.保留非姓名库主要女性名 === true
    });
};

export {
    规范化环境信息,
    构建完整地点文本,
    规范化角色物品容器映射,
    规范化社交列表,
    标准化功法列表
};
