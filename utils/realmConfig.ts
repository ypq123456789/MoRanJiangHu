import type { ModeRuntimeProfile, 题材模式类型 } from '../models/system';
import { 获取题材模式配置 } from './topicModeProfiles';

export interface 境界配置 {
    levelNames: string[];
    // 与 levelNames 平行的累计境界值；缺省时按下标+1。仙侠母板是稀疏轴
    // （元婴圆满24/化神27/炼虚33/合体43），名字个数多于轴点时用此对齐，
    // 避免同一境界在提示词与解析两处口径不一致、误判境界回退。
    levelValues?: number[];
    parseRules: Array<{ pattern: string; level: number }>;
    // 存档母板自定义标签（标签与数值解耦时多于 26 个），名称列表优先用它。
    customLevelNames?: string[];
    stageNames?: string[];
    tierAliases?: Record<string, string>;
    format?: string;
}

const 默认武侠境界: 境界配置 = {
    levelNames: [
        '开脉境一重', '开脉境二重', '开脉境三重', '开脉境四重',
        '聚息境一重', '聚息境二重', '聚息境三重', '聚息境四重',
        '归元境一重', '归元境二重', '归元境三重', '归元境四重',
        '御劲境一重', '御劲境二重', '御劲境三重', '御劲境四重',
        '化罡境一重', '化罡境二重', '化罡境三重', '化罡境四重',
        '通玄初期', '通玄中期', '通玄圆满',
        '神照境', '返真境', '天人境'
    ],
    stageNames: ['开脉', '聚息', '归元', '御劲', '化罡'],
    tierAliases: { 初期: '一', 前期: '一', 中期: '二', 后期: '三', 圆满: '四', 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
    format: '{stage}境{tier}重',
    parseRules: [
        { pattern: '凡人|普通|未入道|无修为', level: 1 },
        { pattern: '炼体|锻体|开脉|通脉', level: 1 },
        { pattern: '聚息|聚气|凝气', level: 5 },
        { pattern: '筑基|归元', level: 9 },
        { pattern: '御劲|凝真|玄照', level: 13 },
        { pattern: '化罡|金丹|玄丹', level: 17 },
        { pattern: '通玄|元婴|紫府', level: 21 },
        { pattern: '神照|化神', level: 27 },
        { pattern: '返真|炼虚', level: 33 },
        { pattern: '合体', level: 38 },
        { pattern: '大乘|渡劫', level: 43 }
    ]
};

const 按模式获取默认境界配置 = (模式?: 题材模式类型 | null): 境界配置 => {
    const group = 获取题材模式配置(模式).group;
    if (group === 'apocalypse') {
        return {
            levelNames: [
                '幸存者一阶', '幸存者二阶', '幸存者三阶', '幸存者四阶',
                '适应者一阶', '适应者二阶', '适应者三阶', '适应者四阶',
                '营地骨干一阶', '营地骨干二阶', '营地骨干三阶', '营地骨干四阶',
                '战术专家一阶', '战术专家二阶', '战术专家三阶', '战术专家四阶',
                '营地统领一阶', '营地统领二阶', '营地统领三阶', '营地统领四阶',
                '灾区王牌初阶', '灾区王牌中阶', '灾区王牌圆满',
                '区域支柱', '末日领袖', '人类火种'
            ],
            stageNames: ['幸存者', '适应者', '营地骨干', '战术专家', '营地统领'],
            tierAliases: { 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
            format: '{stage}{tier}阶',
            parseRules: [
                { pattern: '凡人|普通|平民', level: 1 },
                { pattern: '幸存者|新手', level: 1 },
                { pattern: '适应者|熟练', level: 5 },
                { pattern: '营地骨干|精英', level: 9 },
                { pattern: '战术专家|专家', level: 13 },
                { pattern: '营地统领|大师', level: 17 },
                { pattern: '灾区王牌|传奇', level: 21 },
                { pattern: '区域支柱|英雄', level: 24 },
                { pattern: '末日领袖', level: 25 },
                { pattern: '人类火种', level: 26 }
            ],
        };
    }
    if (group === 'modern') {
        return {
            levelNames: [
                '普通人一阶', '普通人二阶', '普通人三阶', '普通人四阶',
                '熟练者一阶', '熟练者二阶', '熟练者三阶', '熟练者四阶',
                '专家一阶', '专家二阶', '专家三阶', '专家四阶',
                '骨干一阶', '骨干二阶', '骨干三阶', '骨干四阶',
                '精英一阶', '精英二阶', '精英三阶', '精英四阶',
                '王牌初阶', '王牌中阶', '王牌圆满',
                '传奇级', '城市级', '时代级'
            ],
            stageNames: ['普通人', '熟练者', '专家', '骨干', '精英'],
            tierAliases: { 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
            format: '{stage}{tier}阶',
            parseRules: [
                { pattern: '凡人|普通|平民', level: 1 },
                { pattern: '普通人|新手', level: 1 },
                { pattern: '熟练者|初级', level: 5 },
                { pattern: '专家|中级', level: 9 },
                { pattern: '骨干|高级', level: 13 },
                { pattern: '精英|资深', level: 17 },
                { pattern: '王牌|大师|紫府|元婴', level: 21 },
                { pattern: '传奇|超越', level: 24 }
            ],
        };
    }
    if (group === 'western_fantasy') {
        return {
            levelNames: [
                '见习一阶', '见习二阶', '见习三阶', '见习四阶',
                '初阶一阶', '初阶二阶', '初阶三阶', '初阶四阶',
                '中阶一阶', '中阶二阶', '中阶三阶', '中阶四阶',
                '高阶一阶', '高阶二阶', '高阶三阶', '高阶四阶',
                '大师一阶', '大师二阶', '大师三阶', '大师四阶',
                '英雄初阶', '英雄中阶', '英雄圆满',
                '传奇级', '史诗级', '神话级'
            ],
            stageNames: ['见习', '初阶', '中阶', '高阶', '大师'],
            tierAliases: { 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
            format: '{stage}{tier}阶',
            parseRules: [
                { pattern: '凡人|平民|普通', level: 1 },
                { pattern: '见习|学徒', level: 1 },
                { pattern: '初阶|初级', level: 5 },
                { pattern: '中阶|中级', level: 9 },
                { pattern: '高阶|高级', level: 13 },
                { pattern: '大师|专家', level: 17 },
                { pattern: '英雄|传奇', level: 21 },
                { pattern: '史诗|神话', level: 24 }
            ],
        };
    }
    if (group === 'infinite') {
        return {
            levelNames: [
                '新人一阶', '新人二阶', '新人三阶', '新人四阶',
                '资深一阶', '资深二阶', '资深三阶', '资深四阶',
                '精英一阶', '精英二阶', '精英三阶', '精英四阶',
                '轮回者一阶', '轮回者二阶', '轮回者三阶', '轮回者四阶',
                '基因锁一阶', '基因锁二阶', '基因锁三阶', '基因锁四阶',
                '超凡初阶', '超凡中阶', '超凡圆满',
                '半神级', '真神级', '主神级'
            ],
            stageNames: ['新人', '资深', '精英', '轮回者', '基因锁'],
            tierAliases: { 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
            format: '{stage}{tier}阶',
            parseRules: [
                { pattern: '新人|新手', level: 1 },
                { pattern: '资深|初级', level: 5 },
                { pattern: '精英|中级', level: 9 },
                { pattern: '轮回者|高级', level: 13 },
                { pattern: '基因锁|资深', level: 17 },
                { pattern: '超凡|大师', level: 21 },
                { pattern: '半神|神话', level: 24 }
            ]
        };
    }
    if (group === 'xianxia' || group === 'urban_xianxia') {
        return {
            levelNames: [
                '炼气一层', '炼气二层', '炼气三层', '炼气四层',
                '炼气五层', '炼气六层', '炼气七层', '炼气八层',
                '炼气九层', '炼气十层', '炼气十一层', '炼气圆满',
                '筑基初期', '筑基中期', '筑基后期', '筑基圆满',
                '金丹初期', '金丹中期', '金丹后期', '金丹圆满',
                '元婴初期', '元婴中期', '元婴后期', '元婴圆满',
                '化神初期', '化神中期', '化神后期', '化神圆满',
                '炼虚初期', '炼虚中期', '炼虚后期', '炼虚圆满',
                '合体初期', '合体中期', '合体后期', '合体圆满',
                '大乘初期', '大乘中期', '大乘后期', '大乘圆满',
                '渡劫初期', '渡劫中期', '渡劫后期', '渡劫圆满'
            ],
            // 对齐提示词境界映射母板的累计轴：炼气1~12、筑基13~16、金丹17~20、
            // 元婴21/22/23/24，化神统一27、炼虚统一33，合体及以上（大乘/渡劫）封顶43。
            // 名字列表保留全部写法供显示与老存档识别，只改解析数值口径。
            levelValues: [
                1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
                13, 14, 15, 16,
                17, 18, 19, 20,
                21, 22, 23, 24,
                27, 27, 27, 27,
                33, 33, 33, 33,
                43, 43, 43, 43,
                43, 43, 43, 43,
                43, 43, 43, 43
            ],
            stageNames: ['炼气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫'],
            tierAliases: { 初期: '初期', 前期: '初期', 中期: '中期', 后期: '后期', 圆满: '圆满', '一': '一层', '二': '二层', '三': '三层', '四': '四层' },
            format: '{stage}{tier}',
            parseRules: [
                { pattern: '凡人|普通|未入道|无修为', level: 1 },
                { pattern: '炼气|练气', level: 1 },
                { pattern: '炼气圆满|炼气十二层', level: 12 },
                { pattern: '筑基', level: 13 },
                { pattern: '金丹', level: 17 },
                { pattern: '元婴|紫府', level: 21 },
                { pattern: '化神', level: 27 },
                { pattern: '炼虚', level: 33 },
                { pattern: '合体|大乘|渡劫', level: 43 },
                // 老存档兼容：都市修仙/灵气复苏旧默认曾用武侠母板名与现代名，
                // 已存境界名仍按原累计值解析，不误判境界回退。
                { pattern: '开脉.*四重|普通人四阶', level: 4 },
                { pattern: '开脉.*三重|普通人三阶', level: 3 },
                { pattern: '开脉.*二重|普通人二阶', level: 2 },
                { pattern: '开脉|普通人', level: 1 },
                { pattern: '聚息.*四重|熟练者四阶', level: 8 },
                { pattern: '聚息.*三重|熟练者三阶', level: 7 },
                { pattern: '聚息.*二重|熟练者二阶', level: 6 },
                { pattern: '聚息|熟练者', level: 5 },
                { pattern: '归元.*四重|专家四阶', level: 12 },
                { pattern: '归元.*三重|专家三阶', level: 11 },
                { pattern: '归元.*二重|专家二阶', level: 10 },
                { pattern: '归元|专家', level: 9 },
                { pattern: '御劲.*四重|骨干四阶', level: 16 },
                { pattern: '御劲.*三重|骨干三阶', level: 15 },
                { pattern: '御劲.*二重|骨干二阶', level: 14 },
                { pattern: '御劲|骨干', level: 13 },
                { pattern: '化罡.*四重|精英四阶', level: 20 },
                { pattern: '化罡.*三重|精英三阶', level: 19 },
                { pattern: '化罡.*二重|精英二阶', level: 18 },
                { pattern: '化罡|精英', level: 17 },
                { pattern: '通玄.*圆满|王牌圆满', level: 23 },
                { pattern: '通玄.*中期|王牌中阶', level: 22 },
                { pattern: '通玄|王牌', level: 21 },
                { pattern: '神照', level: 27 },
                { pattern: '返真', level: 33 },
                { pattern: '天人', level: 43 },
                { pattern: '传奇级|城市级|时代级', level: 24 }
            ]
        };
    }
    return 默认武侠境界;
};

export const 获取境界配置 = (模式?: 题材模式类型 | null, runtimeProfile?: ModeRuntimeProfile | null): 境界配置 => {
    const workshop = runtimeProfile?.ability?.realmConfig;
    if (workshop && Array.isArray(workshop.levelNames) && workshop.levelNames.length > 0) {
        return {
            levelNames: workshop.levelNames,
            parseRules: Array.isArray(workshop.parseRules) ? workshop.parseRules : [],
            stageNames: workshop.levelNames.map(n => n.replace(/[境\s]/, '').replace(/[一二两三四1-4][重层阶]?$/, '')).filter((v, i, a) => a.indexOf(v) === i),
            tierAliases: { 一: '一', 二: '二', 两: '二', 三: '三', 四: '四', '1': '一', '2': '二', '3': '三', '4': '四' },
            format: '{stage}{tier}'
        };
    }
    return 按模式获取默认境界配置(模式);
};

const 中文数字映射: Record<string, string> = { '1': '一', '2': '二', '3': '三', '4': '四', 一: '一', 二: '二', 两: '二', 三: '三', 四: '四' };
const 阶段映射: Record<string, string> = { 初期: '一', 前期: '一', 中期: '二', 后期: '三', 圆满: '四' };

const 规范化境界输入词 = (text: string): string => text.replace(/\s+/g, '').replace(/练气/g, '炼气');

const 查找完整境界层级 = (text: string, cfg: 境界配置): number => {
    const compactText = 规范化境界输入词(text || '');
    if (!compactText || !Array.isArray(cfg.levelNames)) return 0;
    const matchedIndex = cfg.levelNames
        .map((name, index) => ({ name: 规范化境界输入词(String(name || '')), index }))
        .filter(item => item.name)
        .sort((a, b) => b.name.length - a.name.length)
        .find(item => compactText.includes(item.name))?.index;
    if (typeof matchedIndex !== 'number') return 0;
    const mapped = cfg.levelValues?.[matchedIndex];
    return Number.isFinite(mapped) ? Number(mapped) : matchedIndex + 1;
};

export const 规范化境界显示文本 = (value: unknown, fallback = '', cfg?: 境界配置): string => {
    const config = cfg || 默认武侠境界;
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return fallback;
    const compact = 规范化境界输入词(text);
    if (config.stageNames && config.format) {
        const stagePattern = config.stageNames.join('|');
        const tierKeys = Object.keys(config.tierAliases || {}).join('|');
        const stageMatch = compact.match(new RegExp(`^(${stagePattern})境?(${tierKeys})$`));
        if (stageMatch) {
            const tier = (config.tierAliases || {})[stageMatch[2]] || stageMatch[2];
            return config.format.replace('{stage}', stageMatch[1]).replace('{tier}', tier);
        }
        const numericMatch = compact.match(new RegExp(`^(${stagePattern})境?第?([一二两三四1-4])(?:重|层)$`));
        if (numericMatch) {
            const tier = 中文数字映射[numericMatch[2]] || numericMatch[2];
            return config.format.replace('{stage}', numericMatch[1]).replace('{tier}', tier);
        }
    }
    return compact;
};

export const 获取境界层级 = (textRaw: string, cfg?: 境界配置): number => {
    const config = cfg || 默认武侠境界;
    const text = 规范化境界输入词([textRaw].map(v => typeof v === 'string' ? v : '').join(' '));
    if (!text) return 1;
    const exactLevel = 查找完整境界层级(text, config);
    if (exactLevel > 0) return exactLevel;
    if (config.stageNames && config.tierAliases && config.levelNames.length > 0) {
        const stagePattern = config.stageNames.join('|');
        const tierKeys = Object.keys(config.tierAliases).join('|');
        const stageMatch = text.match(new RegExp(`(${stagePattern})境?(${tierKeys})`));
        if (stageMatch) {
            const tier = config.tierAliases[stageMatch[2]] || stageMatch[2];
            const formatted = config.format
                ? config.format.replace('{stage}', stageMatch[1]).replace('{tier}', tier)
                : `${stageMatch[1]}${tier}`;
            const formattedLevel = 查找完整境界层级(formatted, config);
            if (formattedLevel > 0) return formattedLevel;
        }
    }
    let rank = 1;
    (config.parseRules || []).forEach(({ pattern, level }) => {
        if (new RegExp(pattern).test(text)) rank = Math.max(rank, level);
    });
    if (/寨主|庄主|掌门|宗主|长老|供奉|统领|首领/.test(text)) rank += 2;
    if (/后期|圆满|巅峰/.test(text)) rank += 1;
    return Math.max(1, rank);
};

export const 获取境界名称列表 = (cfg?: 境界配置): string[] => {
    const config = cfg || 默认武侠境界;
    return config.customLevelNames && config.customLevelNames.length > 0
        ? config.customLevelNames
        : config.levelNames || [];
};

/**
 * 把存档境界提示词母板里的自定义标签合并进境界配置：自定义标签按母板
 * 锚点查层级（多标签共享锚点），题材默认名与解析规则保留作老存档兼容。
 * 母板缺失或锚点不全时原样返回基础配置。
 */
export const 合并存档境界母板配置 = (base: 境界配置, realmPrompt?: string | null): 境界配置 => {
    const text = typeof realmPrompt === 'string' ? realmPrompt : '';
    const block = text.match(/【境界映射母板】([\s\S]*?)(?=\n【|$)/)?.[1] || '';
    if (!block) return base;
    const axis = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 27, 33, 43];
    const axisSet = new Set(axis);
    const rawEntries: Array<{ level: number; label: string }> = [];
    for (const line of block.split('\n')) {
        const matched = line.trim().match(/^-?\s*(\d{1,3})\s*(?:=>|=|:|：)\s*(.+)$/);
        if (!matched) continue;
        const level = Number(matched[1]);
        const label = (matched[2] || '').trim();
        if (!Number.isFinite(level) || !label) continue;
        // 锚点必须是固定数值轴上的合法值，出现轴外数值视为母板不完整。
        if (!axisSet.has(level)) return base;
        rawEntries.push({ level, label });
    }
    // 折叠前先验 26 个锚点齐全；完整母板只有一两个不同标签也合法。
    const presentLevels = new Set(rawEntries.map((item) => item.level));
    if (axis.some((level) => !presentLevels.has(level))) return base;
    const entries: Array<{ level: number; label: string }> = [];
    for (const item of rawEntries) {
        const last = entries[entries.length - 1];
        if (last && last.label === item.label) continue;
        entries.push(item);
    }
    if (entries.length === 0) return base;
    const customLabels = entries.map((item) => item.label);
    const customSet = new Set(customLabels);
    const keptBase = base.levelNames
        .map((name, index) => ({ name, value: base.levelValues?.[index] ?? index + 1 }))
        .filter((item) => !customSet.has(item.name));
    return {
        ...base,
        levelNames: [...customLabels, ...keptBase.map((item) => item.name)],
        levelValues: [...entries.map((item) => item.level), ...keptBase.map((item) => item.value)],
        customLevelNames: customLabels
    };
};
