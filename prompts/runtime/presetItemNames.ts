/**
 * 预设图物品清单提示词。
 *
 * 玩家需求：AI 生成物品时，若有现成预设立绘（如各种剑），优先用这些名字，
 * 物品出厂就带图、玩家不用等生图。选哪一个由剧情家境决定（贫寒→木剑，皇子→精钢长剑）。
 *
 * 清单来自 `data/presetItemImages.ts`（502 件带图物品），这里按 类型 / 品质 分组压缩成提示词，
 * 每个品质最多列 15 个名字，避免把提示词撑爆；任务道具与杂物不进清单（剧情专用，不追求立绘）。
 *
 * 这里的示例名与「基础衣着」清单全部由注册表推导，保证提示词里出现的每个名字都真的带图——
 * 以前手写的示例「麻布短褂 / 麻鞋」并不在库里，AI 照着示例起名，物品出厂就没有立绘。
 */
import { 预置物品图片列表 } from '../../data/presetItemImages';
import type { OpeningConfig } from '../../models/system';
import { 获取题材风味档案, 过滤并排序题材预设物品 } from '../../utils/topicFlavorProfiles';

const 品质顺序 = ['凡品', '良品', '上品', '极品', '绝世', '传说'];
const 每档最多 = 15;
const 排除类型 = new Set(['任务道具', '杂物']);

const 读取预置物品 = (openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null) => {
    const raw = 预置物品图片列表
        .map((item) => ({
            名称: typeof item?.名称 === 'string' ? item.名称.trim() : '',
            类型: typeof item?.类型 === 'string' ? item.类型.trim() : '',
            品质: typeof item?.品质 === 'string' ? item.品质.trim() : ''
        }))
        .filter((item) => item.名称 && item.类型 && item.品质);
    return openingConfig ? 过滤并排序题材预设物品(raw, openingConfig) : raw;
};

export const 构建预设图物品清单文本 = (openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null): string => {
    const 分组 = new Map<string, Map<string, string[]>>();
    for (const item of 读取预置物品(openingConfig)) {
        if (排除类型.has(item.类型)) continue;
        if (!分组.has(item.类型)) 分组.set(item.类型, new Map());
        const 品质表 = 分组.get(item.类型)!;
        if (!品质表.has(item.品质)) 品质表.set(item.品质, []);
        const 列表 = 品质表.get(item.品质)!;
        if (列表.length < 每档最多) 列表.push(item.名称);
    }
    const 行: string[] = [];
    for (const [类型, 品质表] of 分组) {
        const 段: string[] = [];
        for (const 品质 of 品质顺序) {
            const 名称列表 = 品质表.get(品质);
            if (!名称列表?.length) continue;
            段.push(`${品质}：${名称列表.join('、')}`);
        }
        if (段.length) 行.push(`- ${类型}｜${段.join('；')}`);
    }
    return 行.join('\n');
};

/** 日常衣物的穿着部位；甲胄、护腕、护腿这类防具不算「一套衣服」。 */
const 基础衣着部位表: Array<{ 部位: '上装' | '下装' | '鞋履'; 标题: string; 落点: string; 匹配: RegExp }> = [
    { 部位: '上装', 标题: '上装', 落点: '主角 胸部 / NPC 服装', 匹配: /(?:衣|衫|服|袍|褂|夹克|外套|背心|披风)$/u },
    { 部位: '下装', 标题: '下装', 落点: '主角 腿部 / NPC 写进服装的说明', 匹配: /(?:裤|裙|护腿)$/u },
    { 部位: '鞋履', 标题: '鞋', 落点: '主角 足部 / NPC 鞋履', 匹配: /(?:鞋|靴|履)$/u }
];
const 基础衣着每部位最多 = 8;
const 非日常衣着 = /铁|钢|铠|盔|甲|护腕|护腿|头盔|口罩|手套|战术|防弹|防护|防毒|护目/u;

const 按正则优先级排序 = (names: string[], priorityPatterns: RegExp[]): string[] => {
    const score = (name: string): number => {
        const idx = priorityPatterns.findIndex((p) => p.test(name));
        return idx >= 0 ? idx : 999;
    };
    return [...names].sort((a, b) => score(a) - score(b));
};

/**
 * 从注册表里按穿着部位与当前题材挑出日常衣物，供「每个人物建档时穿一套」直接取用。
 */
export const 构建预设图基础衣着清单文本 = (openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null): string => {
    const flavor = 获取题材风味档案(openingConfig);
    const 日常防具 = 读取预置物品(openingConfig)
        .filter((item) => {
            if (item.类型 !== '防具') return false;
            const allowTopicGoodCloth = Boolean(openingConfig)
                && flavor.group !== 'wuxia'
                && item.品质 === '良品'
                && flavor.物品过滤.优先词正则.test(item.名称);
            if (item.品质 !== '凡品' && !allowTopicGoodCloth) return false;
            return !非日常衣着.test(item.名称) || allowTopicGoodCloth;
        });
    const rawPool = 日常防具.map((item) => item.名称);
    return 基础衣着部位表
        .map(({ 部位, 标题, 落点, 匹配 }) => {
            const matched = Array.from(new Set(rawPool.filter((name) => 匹配.test(name))));
            const sorted = 按正则优先级排序(matched, flavor.物品过滤.基础衣着优先级[部位]).slice(0, 基础衣着每部位最多);
            return sorted.length ? `- ${标题}（${落点}）：${sorted.join('、')}` : '';
        })
        .filter(Boolean)
        .join('\n');
};

/** 示例名必须真实存在于注册表，这里直接按当前题材从注册表取样，避免再出现手写的「库里没有」的名字。 */
const 取注册表示例 = (
    类型: string,
    品质列表: string[],
    匹配: RegExp,
    个数: number,
    openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null
): string[] => 读取预置物品(openingConfig)
    .filter((item) => item.类型 === 类型 && 品质列表.includes(item.品质) && 匹配.test(item.名称))
    .map((item) => item.名称)
    .slice(0, 个数);

/**
 * 插入到开局/物品生成提示词里的完整段落（含选择原则）。
 */
export const 构建预设图物品优先提示词 = (openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null): string => {
    const flavor = 获取题材风味档案(openingConfig);
    const 清单 = 构建预设图物品清单文本(openingConfig);
    if (!清单) return '';
    const 贫寒武器 = 取注册表示例('武器', ['凡品', '良品'], flavor.物品过滤.贫寒示例.武器, 2, openingConfig);
    const 贫寒防具 = flavor.物品过滤.贫寒示例.防具
        ? 取注册表示例('防具', ['凡品', '良品'], flavor.物品过滤.贫寒示例.防具, 2, openingConfig)
        : [];
    const 贫寒示例 = [...贫寒武器, ...贫寒防具];
    const 富贵武器 = flavor.物品过滤.进阶示例.武器
        ? 取注册表示例('武器', ['良品', '上品'], flavor.物品过滤.进阶示例.武器, 2, openingConfig)
        : [];
    const 核心法宝 = flavor.物品过滤.进阶示例.法宝或核心
        ? 读取预置物品(openingConfig)
            .filter((item) => flavor.物品过滤.进阶示例.法宝或核心!.test(item.名称))
            .map((item) => item.名称)
            .slice(0, 2)
        : [];
    const 进阶示例 = [...富贵武器, ...核心法宝];
    const 基础衣着 = 构建预设图基础衣着清单文本(openingConfig);
    return [
        `## 预设图物品优先（${flavor.label}专属分池）`,
        `- 生成武器 / 法宝 / 防具 / 饰品 / 消耗品 / 秘籍 / 材料时，**优先从下面这批已经按「${flavor.label}」过滤并排序、自带预设立绘的物品名里挑选**，物品一出场就带图，玩家不必等生图。`,
        `- 选哪一个必须由人物的家境与当前身份决定：贫寒 → 凡品（${贫寒示例.length ? 贫寒示例.join('、') : '凡品日常物品'}）；${flavor.group === 'wuxia' ? `富贵（如皇子、世家子弟） → 良品/上品（${进阶示例.length ? 进阶示例.join('、') : '良品制式物品'}）` : `略有身家或正式成员 → 良品/上品（${进阶示例.length ? 进阶示例.join('、') : '良品制式物品'}）`}；世家/核心弟子/骨干 → 上品/极品；高风险奇遇才用绝世/传说。`,
        '- 同一场景里不要堆同品质的好几把武器；主角用不起的东西不要硬塞，且**严禁使用与当前题材冲突的跨界物品名**（如仙侠不要穿运动鞋吃罐头，现代末日不要穿粗布青衫飞剑）。',
        `- ${flavor.日常衣着说明}`,
        '- 只有剧情确实需要清单外的特殊物品（独门法宝、剧情道具）时才自创名称，常规武器、衣物、丹药/补给优先用清单名。',
        ...(基础衣着 ? [
            '- 每个人物建档时只带**一套**日常衣着：上装一件、下装一件、鞋一双，从下面「基础衣着」里按出身与题材风味各挑一件，不要所有人同名，也不要给同一个人第二件上衣或第二双鞋。建档或出身背景已经发给该人物的衣物就是身上这一套，直接引用它，不要再造一套。',
            '',
            `基础衣着（${flavor.label}｜按穿着部位排序）：`,
            基础衣着
        ] : []),
        '',
        `可用清单（${flavor.label}｜类型｜品质：名称）：`,
        清单
    ].join('\n');
};
