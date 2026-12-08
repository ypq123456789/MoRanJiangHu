import type { 战斗状态结构, 角色数据结构 } from '../types';
import type { 游戏物品, 物品品质, 物品类型, 物品词条 } from '../models/item';
import { 规范化消耗品使用效果 } from './itemEffects';
import { 计算角色战斗面板属性, 计算装备攻防贡献 } from './cultivationSystem';

export interface 规则说明 {
    名称: string;
    说明: string;
    公式: string;
}

export interface 属性明细条目 {
    标签: string;
    数值: string;
    依据: string;
}

export interface 物品明细分组 {
    标题: string;
    条目: 属性明细条目[];
}

export interface 战斗可视化数据 {
    玩家: {
        攻势: number;
        守势: number;
        身法: number;
        续航: number;
        装备攻势: number;
        装备守势: number;
    };
    敌方: Array<{
        名称: string;
        攻势: number;
        守势: number;
        气血比例: number;
        精力比例: number;
        威胁: '压制' | '均势' | '可破' | '失能';
        判定: string;
    }>;
    阶段: Array<{
        名称: string;
        描述: string;
        依据: string;
    }>;
}

export const 逻辑判断知识库: 规则说明[] = [
    {
        名称: '通用货币折算',
        说明: '拍卖行买卖不再要求手动换兑，所有金额先折算为铜钱，再自动拆回元宝、银子、铜钱。',
        公式: '总铜钱 = 铜钱 + 银子 * 1000 + 金元宝 * 100000',
    },
    {
        名称: '物品市场价',
        说明: '背包寄售按物品自身价值、堆叠数量、品质和当日行情生成，不再由玩家手填价格。',
        公式: '市场价 = max(1, floor(物品价值 * 品质系数 * 行情倍率))',
    },
    {
        名称: '装备攻势',
        说明: '装备的攻击、词条、耐久会进入战斗界面的可视化攻势，不额外生成第二套主属性。',
        公式: '装备攻势 = 武器均伤 + 攻击类词条 + 耐久修正',
    },
    {
        名称: '装备守势',
        说明: '防具、防御词条和角色体质根骨共同影响守势，用于解释战斗中的承伤能力。',
        公式: '守势 = 体质 * 1.4 + 根骨 * 1.2 + 装备守势 + 境界层级 * 4',
    },
    {
        名称: '战斗先机',
        说明: '先机从敏捷、当前精力比例和正文战况提示综合展示，只作为解释和 UI 提示。',
        公式: '身法 = 敏捷 * 1.5 + 当前精力 / 最大精力 * 20',
    },
];

const 读数 = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const 读文本 = (value: unknown, fallback = '') => (
    typeof value === 'string' && value.trim() ? value.trim() : fallback
);

const 格式数值 = (value: unknown, fallback = 0) => 读数(value, fallback).toLocaleString('zh-CN');

const 百分比 = (value: number) => `${Math.round(value * 100)}%`;

const 规范化部位列表 = (value: unknown): string[] => {
    if (Array.isArray(value)) {
        return value
            .map((item) => 读文本(item))
            .filter(Boolean);
    }
    const text = 读文本(value);
    return text
        ? text.split(/[、/，,\s]+/).map((item) => item.trim()).filter(Boolean)
        : [];
};

const 词条转条目 = (词条列表: unknown, context: string): 属性明细条目[] => {
    if (!Array.isArray(词条列表)) return [];
    return 词条列表
        .map((entry: 物品词条) => {
            const name = 读文本(entry?.名称, '词条');
            const attr = 读文本(entry?.属性, '属性');
            const value = 读数(entry?.数值);
            const type = entry?.类型 === '百分比' ? '%' : '';
            if (!attr || attr === '属性' || !Number.isFinite(value) || value === 0) return null;
            return {
                标签: `${name} · ${attr}`,
                数值: `${value > 0 ? '+' : ''}${value}${type}`,
                依据: `${context}：来自物品词条列表，按同名属性并入统一判定。`,
            };
        })
        .filter(Boolean) as 属性明细条目[];
};

const 商品合法品质: readonly string[] = ['凡品', '良品', '上品', '极品', '绝世', '传说'];
const 商品合法类型: readonly string[] = ['武器', '防具', '饰品', '任务道具', '消耗品', '材料', '秘籍', '法宝', '杂物', '杂项'];

const 商品品质权重表: Record<string, number> = { 凡品: 1, 良品: 2, 上品: 3, 极品: 4, 绝世: 5, 传说: 6 };
// 类型基础权重：决定攻击/耐久等数值的档位基准（与品质权重相乘得出最终档位）。
const 商品类型权重表: Record<string, number> = { 武器: 22, 防具: 16, 饰品: 14, 消耗品: 30, 材料: 35, 秘籍: 24, 法宝: 18, 任务道具: 30, 杂物: 40, 杂项: 40 };
const 商品防御权重表: Record<string, number> = { 头部: 5, 胸部: 14, 腿部: 8, 手部: 5, 足部: 6 };

const 规范化商品品质 = (value: unknown, fallback: 物品品质): 物品品质 => (
    typeof value === 'string' && 商品合法品质.includes(value.trim()) ? (value.trim() as 物品品质) : fallback
);

const 规范化商品类型 = (value: unknown, fallback: 物品类型): 物品类型 => {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text && 商品合法类型.includes(text)) return text as 物品类型;
    if (!text) return fallback;
    // 聚宝阁商品常用「丹药/武学/医疗补给/工具」等题材化类型，按词根映射回标准物品类型。
    // 符箓是一次性消耗品：不映射就会落到「杂物」，明细区永远没有「使用增益」。
    if (/符箓|符篆|符纸|灵符|^符$/u.test(text)) return '消耗品';
    if (/丹|丸|散|膏|药剂|喷雾|稳定剂|药|急救|疗伤|绷带/.test(text)) return '消耗品';
    if (/武学|功法|心法|剑法|刀法|拳谱|手札|秘术|残卷/.test(text)) return '秘籍';
    if (/武器|剑|刀|枪|棍|弓|弩|暗器|匕首/.test(text)) return '武器';
    if (/防具|护甲|护腕|护腿|头盔|背心|软甲|护具/.test(text)) return '防具';
    if (/饰品|玉佩|戒指|手镯|项链|护符|挂坠/.test(text)) return '饰品';
    return fallback;
};

const 商品哈希 = (text: string): number => {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

const 推断防具装备位置 = (name: string, fallback: 物品品质): string => {
    void fallback;
    if (/盔|冠|帽|巾|簪|发/.test(name)) return '头部';
    if (/腕|手|手套|护臂|爪|指虎/.test(name)) return '手部';
    if (/腿|裤|护膝|胫/.test(name)) return '腿部';
    if (/靴|鞋|足|履/.test(name)) return '足部';
    return '胸部';
};

const 构建商品词条 = (itemType: 物品类型, seed: number, qualityWeight: number): 物品词条[] => {
    // 词条概率：凡品/良品不出词条，上品起按品质递增加大出现率，最多 2 条。
    if (qualityWeight < 3) return [];
    const roll = seed % 100;
    const chance = qualityWeight >= 5 ? 90 : qualityWeight === 4 ? 65 : 35;
    if (roll >= chance) return [];
    const pools: Record<string, Array<{ 名称: string; 属性: string; 基准: number }>> = {
        武器: [
            { 名称: '锋锐', 属性: '物理攻击', 基准: 6 },
            { 名称: '破甲', 属性: '破甲', 基准: 5 },
            { 名称: '迅捷', 属性: '身法', 基准: 4 },
        ],
        防具: [
            { 名称: '坚固', 属性: '防御', 基准: 5 },
            { 名称: '御气', 属性: '内功防御', 基准: 4 },
            { 名称: '轻身', 属性: '身法', 基准: 3 },
        ],
        饰品: [
            { 名称: '聚灵', 属性: '内力上限', 基准: 15 },
            { 名称: '醒神', 属性: '悟性', 基准: 3 },
            { 名称: '护心', 属性: '防御', 基准: 3 },
        ],
    };
    const pool = pools[itemType] || [];
    if (pool.length === 0) return [];
    const first = pool[seed % pool.length];
    const entries: 物品词条[] = [{
        名称: first.名称,
        属性: first.属性,
        数值: Math.max(1, Math.round(first.基准 * (1 + qualityWeight * 0.25))),
        类型: '固定值',
    }];
    if (qualityWeight >= 4 && seed % 100 < 30) {
        const second = pool[(seed >> 3) % pool.length];
        if (second && second.属性 !== first.属性) {
            entries.push({
                名称: second.名称,
                属性: second.属性,
                数值: Math.max(1, Math.round(second.基准 * (1 + qualityWeight * 0.2))),
                类型: '固定值',
            });
        }
    }
    return entries;
};

/**
 * 把聚宝阁商品条目补全成接近完整物品实体的形态，供属性明细区渲染与兑换落袋透传。
 * 确定性：同名商品 + 同品质 + 同价格每次得到同一组数值（哈希驱动），读档不抖动。
 * 只补缺失字段；AI 或默认列表已给出的字段原样保留。
 */
export const 补全门派商品实体字段 = (good: any): Record<string, any> => {
    if (!good || typeof good !== 'object') return good;
    const 名称 = typeof good.物品名称 === 'string' ? good.物品名称.trim() : '';
    if (!名称) return good;
    const seed = 商品哈希(`${名称}|${读文本(good.品质)}|${读数(good.兑换价格)}`);
    const 原类型 = 规范化商品类型(good.类型, '杂物');
    const 品质 = 规范化商品品质(good.品质, 商品合法品质[seed % 商品合法品质.length] as 物品品质);
    const qualityWeight = 商品品质权重表[品质] || 1;
    const typeWeight = 商品类型权重表[原类型] || 20;
    const price = Math.max(1, 读数(good.兑换价格, 30));
    const next: Record<string, any> = { ...good };
    // 饰品/法宝的固有增益：在随机词条生成之后再并入 词条列表（见函数末尾），
    // 否则 词条列表 非空会让上品以上的随机词条不再生成。
    let 基础增益候选: { 名称: string; 属性: string; 基准: number; 依据: string } | null = null;

    // 基础字段：类型/品质/描述/重量/价值/耐久/堆叠
    next.类型 = 原类型;
    next.品质 = 品质;
    if (!读文本(next.描述)) {
        next.描述 = `${名称}，${品质}成色的${原类型 === '消耗品' ? '消耗品，可在关键时刻派上用场' : 原类型 === '武器' ? '武器，出手时颇有分量' : 原类型 === '防具' ? '防具，护身有所依仗' : '实用物件'}。`;
    }
    const defaultWeight: Record<string, number> = { 武器: 2.5, 防具: 4, 饰品: 0.3, 秘籍: 0.8, 消耗品: 0.1, 材料: 1.5, 法宝: 3, 任务道具: 0.5, 杂物: 1, 杂项: 1 };
    if (!(读数(next.重量) > 0)) next.重量 = defaultWeight[原类型] ?? 1;
    if (!(读数(next.价值) > 0)) next.价值 = Math.max(10, Math.round(price * 3.5));
    if (!(读数(next.最大耐久) > 0)) {
        const durability = Math.round(60 + qualityWeight * 15 + (seed % 20));
        next.最大耐久 = 原类型 === '消耗品' || 原类型 === '材料' ? 0 : durability;
        next.当前耐久 = next.最大耐久;
    }
    if (!(读数(next.当前耐久) > 0) && 读数(next.最大耐久) > 0) next.当前耐久 = next.最大耐久;
    if (typeof next.是否可堆叠 !== 'boolean') next.是否可堆叠 = 原类型 === '消耗品' || 原类型 === '材料';

    // 类型专属数值
    if (原类型 === '武器') {
        // 攻击区间按最小/最大分别检查：AI 给了最小攻击但漏最大攻击时仍需补齐上限。
        if (!(读数(next.最小攻击) > 0) || !(读数(next.最大攻击) > 0)) {
            const 攻击权重 = typeWeight * Math.max(1, qualityWeight);
            const hasMin = 读数(next.最小攻击) > 0;
            const hasMax = 读数(next.最大攻击) > 0;
            const minAttack = hasMin ? 读数(next.最小攻击) : Math.max(2, Math.round(攻击权重 * 0.7 + (seed % 5)));
            const maxAttack = hasMax ? 读数(next.最大攻击) : minAttack + Math.max(2, Math.round(攻击权重 * 0.6));
            next.武器子类 = 读文本(next.武器子类) || (/剑/.test(名称) ? '剑' : /刀/.test(名称) ? '刀' : /枪|矛/.test(名称) ? '枪' : /棍|杖/.test(名称) ? '棍' : /暗器|飞刀|袖箭|匕首|镖/.test(名称) ? '暗器' : '剑');
            next.最小攻击 = Math.min(minAttack, maxAttack);
            next.最大攻击 = Math.max(minAttack, maxAttack);
            if (!(读数(next.攻速修正) > 0)) next.攻速修正 = Number((0.9 + ((seed >> 5) % 5) * 0.05).toFixed(2));
            if (!(读数(next.格挡率) > 0)) next.格挡率 = 5 + ((seed >> 7) % 16);
        }
    }
    if (原类型 === '防具') {
        if (!读文本(next.装备位置)) next.装备位置 = 推断防具装备位置(名称, 品质);
        const 防御权重 = 商品防御权重表[next.装备位置] || 8;
        if (!(读数(next.物理防御) > 0)) next.物理防御 = Math.max(1, Math.round(防御权重 * (0.6 + qualityWeight * 0.22) + (seed % 4)));
        if (!(读数(next.内功防御) > 0)) next.内功防御 = Math.max(0, Math.round(next.物理防御 * (0.3 + ((seed >> 4) % 4) * 0.1)));
    }
    if (原类型 === '饰品' || 原类型 === '法宝') {
        // 饰品/法宝没有「攻击区间」「物理防御」这类专属数值，全靠词条体现属性；
        // 而词条上品起才有概率出现——凡品/良品的饰品/法宝在聚宝阁就只剩一句描述，
        // 与旁边「使用增益」齐全的消耗品形成落差（玩家反馈：装备类商品完全没有属性）。
        // 这里按名称词根给一条「必定存在」的基础增益（确定性，按品质缩放），与随机词条分开。
        const 名称文本 = 名称;
        // ⚠️ 只生成「装备后真的会生效」的属性：计算装备攻防贡献 只读 词条列表 里
        // 攻击 / 防御 / 身法 三类词条。「内力上限」「悟性」不在其中——给它们生成词条
        // 只会变成「明细区显示有、装备后属性不变」的假属性。这两类词条要等
        // 「内力上限 / 悟性 加成接入角色属性派生」做完之后才能开放（见 PR 说明的遗留项）。
        const 基础增益池: Array<{ 正则: RegExp; 名称: string; 属性: string; 基准: number; 依据: string }> = [
            { 正则: /剑|刀|锋|刃|锋芒/, 名称: '锋锐', 属性: '物理攻击', 基准: 4, 依据: '饰品/法宝.基础增益 来自器物本身的锋锐之气。' },
            { 正则: /护|盾|璧|镜|甲|罩/, 名称: '护体', 属性: '防御', 基准: 4, 依据: '饰品/法宝.基础增益 来自器物本身的护体之效。' },
        ];
        基础增益候选 = 基础增益池.find(entry => entry.正则.test(名称文本))
            || 基础增益池[(seed >>> 3) % 基础增益池.length];
    }
    if (原类型 === '消耗品') {
        // 使用效果交给 规范化消耗品使用效果 的名称/描述推断（它已按词根补全 气血/内力/饱腹 等）。
        // 注意：该函数按 名称 字段做词根推断，聚宝阁商品只有 物品名称，需同步传入。
        const existing = 规范化消耗品使用效果({ ...next, 名称, 类型: '消耗品' });
        // 推断结果必须真的写回：旧实现只在结果为空时兜底，推断出效果却不赋值，
        // 明细区就会出现「消耗品完全没有使用增益」（如基础引气符）。
        if (existing.length > 0) {
            next.使用效果 = existing;
        } else {
            next.使用效果 = [{ 目标属性: '当前精力', 数值: Math.max(10, Math.round(20 + qualityWeight * 10)), 依据: '商品缺少效果描述，按体力补给兜底。' }];
        }
        if (!(读数(next.毒性) > 0)) next.毒性 = 0;
    }

    // 词条（上品起概率出现）
    if (!Array.isArray(next.词条列表)) next.词条列表 = [];
    if (next.词条列表.length === 0) {
        next.词条列表 = 构建商品词条(原类型, seed, qualityWeight);
    }
    // 饰品/法宝必定带一条固有增益：并入 词条列表 而不是另起字段——装备攻防计算
    // （cultivationSystem.计算装备攻防贡献）只读 词条列表，另起字段会变成「明细区显示有、装备后不生效」的假属性。
    if (基础增益候选 && !next.词条列表.some((entry: any) => 读文本(entry?.名称) === 基础增益候选!.名称)) {
        // 不直接 push：商品对象来自组件 props / 购买流程，原地修改会在渲染期绕过状态更新污染源数据。
        next.词条列表 = [...next.词条列表, {
            名称: 基础增益候选.名称,
            属性: 基础增益候选.属性,
            数值: Math.max(1, Math.round(基础增益候选.基准 * (0.6 + qualityWeight * 0.35) + (seed % 3))),
            类型: '固定值',
            依据: 基础增益候选.依据,
        }];
    }
    return next;
};



const 是否对敌效果 = (effect: any): boolean => {
    const target = 读文本(effect?.目标属性);
    return /^敌方/.test(target) || 读数(effect?.数值) < 0;
};

const 是否攻杀消耗品 = (item: any, effects: any[]): boolean => {
    const text = `${读文本(item?.名称)} ${读文本(item?.描述)} ${读文本(item?.视觉描述)} ${effects.map((effect) => 读文本(effect?.目标属性)).join(' ')}`;
    return /杀伤|敌方|中毒|毒箭|毒羽箭|箭簇|羽箭|毒镖|毒针|毒刃|毒粉|迷烟|断肠|见血封喉|淬毒|涂毒|麻痹|致盲|控场/.test(text);
};

export const 获取物品明细分组 = (item: 游戏物品 | any, options?: { 价值单位?: string }): 物品明细分组[] => {
    if (!item) return [];
    const type = 读文本(item?.类型, '未知');
    const stackCount = Math.max(1, 读数(item?.堆叠数量, 1));
    const stackMax = Math.max(stackCount, 读数(item?.最大堆叠, stackCount));
    const groups: 物品明细分组[] = [
        {
            标题: '基础',
            条目: [
                { 标签: '单件价值', 数值: `${格式数值(item?.价值)} ${options?.价值单位 || '铜'}`, 依据: '物品.价值 是市场寄售与拍卖标价的基础折算值，会按当前题材显示为对应货币单位。' },
                { 标签: '重量', 数值: `${格式数值(item?.重量)} 斤`, 依据: '物品.重量 * 堆叠数量 计入当前负重。' },
                { 标签: '堆叠', 数值: `${格式数值(stackCount, 1)} / ${格式数值(stackMax, 1)}`, 依据: '堆叠数量决定出售、使用和总价值的数量基数。' },
                // 只有装备类有耐久；残卷/丹药这类非装备不再显示「耐久 1 / 1」的占位值
                ...(读数(item?.最大耐久, 0) > 0
                    ? [{ 标签: '耐久', 数值: `${格式数值(item?.当前耐久)} / ${格式数值(item?.最大耐久)}`, 依据: '战斗、格挡和恶劣环境会消耗耐久；耐久过低会削弱装备贡献。' }]
                    : []),
            ],
        },
    ];

    const equipEntries: 属性明细条目[] = [];
    if (type === '武器') {
        equipEntries.push(
            { 标签: '攻击区间', 数值: `${格式数值(item?.最小攻击)} - ${格式数值(item?.最大攻击)}`, 依据: '武器.最小攻击/最大攻击 取均值后进入装备攻势。' },
            { 标签: '攻速修正', 数值: `x${读数(item?.攻速修正, 1).toFixed(2)}`, 依据: '武器.攻速修正 影响先手和连续出招解释。' },
            { 标签: '格挡率', 数值: `${格式数值(item?.格挡率)}%`, 依据: '武器.格挡率 作为接战防御的辅助来源。' },
        );
    }
    if (type === '防具') {
        const equipPosition = 读文本(item?.装备位置, 读文本(item?.当前装备部位, '未知'));
        const coveredParts = 规范化部位列表(item?.覆盖部位);
        const hasUsefulCoveredParts = coveredParts.length > 0
            && !coveredParts.some((part) => /未标注|未知|无/.test(part))
            && coveredParts.join(' / ') !== equipPosition;
        equipEntries.push(
            { 标签: '装备位置', 数值: equipPosition, 依据: '防具.装备位置 决定装备槽位与基础承伤区域。' },
            ...(hasUsefulCoveredParts
                ? [{ 标签: '覆盖部位', 数值: coveredParts.join(' / '), 依据: '覆盖部位仅在区别于装备位置时补充说明受击抵消范围。' }]
                : []),
            { 标签: '物理防御', 数值: 格式数值(item?.物理防御), 依据: '防具.物理防御 进入装备守势。' },
            { 标签: '内功防御', 数值: 格式数值(item?.内功防御), 依据: '防具.内功防御 进入内力/真气类伤害减免解释。' },
        );
    }
    if (type === '饰品' || type === '法宝') {
        const defaultTreasureSlot = type === '法宝'
            ? (/飞剑|灵剑|仙剑|神剑|法剑|飞刀|法刀|法杖|灵枪|折扇/.test(读文本(item?.名称 || item?.物品名称)) ? '主武器位' : '饰品/法宝位')
            : '饰品位';
        equipEntries.push({
            标签: type === '法宝' ? '法宝定位' : '饰品定位',
            数值: 读文本(item?.当前装备部位) || defaultTreasureSlot,
            依据: type === '法宝' ? '飞剑类进攻法宝可装备于主武器槽位，其余辅助/护身法宝可挂在饰品槽位，属性通过基础增益与词条体现。' : '饰品挂在独立佩饰槽位，主要通过基础增益、词条和特殊效果影响判定，不占用衣物护甲槽。',
        });
    }
    if (equipEntries.length > 0) groups.push({ 标题: '装备属性', 条目: equipEntries });

    if (type === '消耗品') {
        const effects = 规范化消耗品使用效果(item);
        const isAttackConsumable = 是否攻杀消耗品(item, effects);
        const benefitEffects = effects.filter((effect) => !是否对敌效果(effect));
        const debuffEffects = effects.filter(是否对敌效果);
        if (benefitEffects.length > 0) {
            groups.push({
                标题: '使用增益',
                条目: benefitEffects.map((effect: any) => ({
                    标签: 读文本(effect?.目标属性, '效果'),
                    数值: `${读数(effect?.数值) > 0 ? '+' : ''}${格式数值(effect?.数值)}`,
                    依据: effect?.依据 || (isAttackConsumable ? '消耗品.使用效果 标注攻杀效能，用于对敌行动解释。' : '消耗品.使用效果 会直接写回对应角色属性，并按最大值裁切。'),
                })),
            });
        }
        const toxicity = 读数(item?.毒性);
        if (debuffEffects.length > 0 || toxicity > 0) {
            groups.push({
                标题: '使用减益',
                条目: debuffEffects.length > 0
                    ? debuffEffects.map((effect: any) => ({
                    标签: 读文本(effect?.目标属性, '敌方减益'),
                    数值: 格式数值(effect?.数值),
                    依据: effect?.依据 || '该效果用于对敌方施加负面状态或削弱判定。',
                }))
                    : [{ 标签: '毒性/负担', 数值: 格式数值(toxicity), 依据: '消耗品.毒性 用于丹毒、负担或后续事件判断。' }],
            });
        }
    }

    const affixes = 词条转条目(item?.词条列表, '物品词条');
    if (affixes.length > 0) groups.push({ 标题: '词条增益', 条目: affixes });

    return groups;
};

const 计算装备贡献 = (character: any) => {
    const eq = 计算装备攻防贡献(character);
    return { 攻势: eq.攻击, 守势: eq.防御, 身法: eq.身法 };
};

export const 生成战斗可视化数据 = (
    character: 角色数据结构 | any,
    battle: 战斗状态结构 | any,
    contextText = ''
): 战斗可视化数据 => {
    const equip = 计算装备贡献(character);
    const hpParts = ['头部', '胸部', '腹部', '左手', '右手', '左腿', '右腿'];
    const currentHp = hpParts.reduce((sum, part) => sum + Math.max(0, 读数(character?.[`${part}当前血量`])), 0);
    const maxHp = hpParts.reduce((sum, part) => sum + Math.max(0, 读数(character?.[`${part}最大血量`])), 0);
    const staminaRatio = Math.max(0, Math.min(1, 读数(character?.当前精力) / Math.max(1, 读数(character?.最大精力, 1))));
    const realm = Math.max(1, 读数(character?.境界层级, 1));
    const 战斗面板 = 计算角色战斗面板属性(character);
    const player = {
        攻势: Math.round(战斗面板.拆解.基础攻击 + 战斗面板.拆解.境界攻击 + 战斗面板.拆解.功法攻击 + equip.攻势),
        守势: Math.round(战斗面板.拆解.基础防御 + 战斗面板.拆解.境界防御 + 战斗面板.拆解.功法防御 + equip.守势),
        身法: Math.round(战斗面板.身法 + staminaRatio * 20 + equip.身法),
        续航: Math.round((Math.max(0, currentHp) / Math.max(1, maxHp)) * 50 + staminaRatio * 50),
        装备攻势: Math.round(equip.攻势),
        装备守势: Math.round(equip.守势),
    };

    const enemies = (Array.isArray(battle?.敌方) ? battle.敌方 : []).map((enemy: any) => {
        const hpRatio = Math.max(0, Math.min(1, 读数(enemy?.当前血量) / Math.max(1, 读数(enemy?.最大血量, 1))));
        const spRatio = Math.max(0, Math.min(1, 读数(enemy?.当前精力) / Math.max(1, 读数(enemy?.最大精力, 1))));
        const attack = Math.round(读数(enemy?.战斗力) + 读数(enemy?.当前内力) * 0.08 + spRatio * 12);
        const defense = Math.round(读数(enemy?.防御力) + hpRatio * 10);
        const gap = player.攻势 - defense;
        const threatGap = attack - player.守势;
        const disabled = hpRatio <= 0;
        const threat: '压制' | '均势' | '可破' | '失能' = disabled
            ? '失能'
            : threatGap > 12 ? '压制' : gap > 12 ? '可破' : '均势';
        return {
            名称: 读文本(enemy?.名字, '敌方'),
            攻势: attack,
            守势: defense,
            气血比例: hpRatio,
            精力比例: spRatio,
            威胁: threat,
            判定: disabled
                ? '气血归零，按失能处理。'
                : `我方攻势 ${player.攻势} 对其守势 ${defense}，敌方攻势 ${attack} 对我方守势 ${player.守势}。`,
        };
    });

    const hasAmbush = /伏击|偷袭|暗器|围攻|夹击/.test(contextText);
    const hasTerrain = /狭窄|高处|水边|林|坡|谷|雨|雪|夜/.test(contextText);

    return {
        玩家: player,
        敌方: enemies,
        阶段: [
            {
                名称: '先机',
                描述: hasAmbush ? '正文出现伏击/偷袭语义，先机需偏向突发风险。' : `我方身法 ${player.身法}，由敏捷、精力和装备修正合成。`,
                依据: '身法 = 敏捷 * 1.5 + 当前精力比例 * 20 + 装备身法修正。',
            },
            {
                名称: '接战',
                描述: enemies.length > 0 ? `当前可视化 ${enemies.length} 名敌方，优先关注“压制”和“可破”目标。` : '当前没有敌方单位，战斗界面保持休战态。',
                依据: '敌方攻势读取 战斗.敌方[].战斗力/当前内力/当前精力。',
            },
            {
                名称: '攻防',
                描述: `我方攻势 ${player.攻势}，守势 ${player.守势}；装备贡献攻 ${player.装备攻势} / 守 ${player.装备守势}。`,
                依据: '角色六维、境界层级、装备属性、词条与耐久共同进入解释。',
            },
            {
                名称: '环境',
                描述: hasTerrain ? '正文含地形或天气语义，后续正文判定应显式解释地利影响。' : '正文未出现强地形语义，按普通接战环境显示。',
                依据: '从最近正文提取地形词，仅用于前端提示和模型规则对齐。',
            },
        ],
    };
};
