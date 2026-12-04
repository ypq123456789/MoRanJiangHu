/* eslint-disable no-var */
import type { OpeningConfig } from '../models/system';
import type { 角色数据结构 } from '../models/character';
import { 是否无门派标识 } from '../models/sect';
import { 获取题材模式配置 } from './topicModeProfiles';

/**
 * 开局门派/组织取名（纯函数，无 React 依赖）。
 *
 * 单独成模块的原因：世界生成提示词（`prompts/runtime/worldGeneration.ts`）在生成世界母本时
 * 就要知道本局门派叫什么，才能让门派在世界观里以正确的名字出现；而 `storyState.ts` 体积
 * 很大且依赖大量运行时模块，提示词层不能反向 import 它（会形成循环依赖）。
 */

type 角色数据 = Pick<角色数据结构, '姓名' | '所属门派ID'> & Record<string, any>;

const 取文本 = (value: any, fallback = ''): string => (
    typeof value === 'string' ? value.trim() : fallback
);

const 生成稳定哈希 = (text: string): number => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

const 按种子取项 = <T,>(items: T[], seed: number, offset = 0): T => (
    items[Math.abs(seed + offset) % items.length]
);

const 开局题材属于 = (openingConfig: OpeningConfig | undefined, groups: string[]): boolean => (
    groups.includes(获取题材模式配置(openingConfig?.题材模式).group)
);
const 是末日题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['apocalypse']);
const 是无限流题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['infinite']);
const 是现代组织题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['modern', 'urban_xianxia']);
const 是西幻题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['western_fantasy']);
const 是仙侠宗门题材 = (openingConfig?: OpeningConfig) => 开局题材属于(openingConfig, ['xianxia']);

/**
 * 建档自由文本里出现组织名时的后缀词表。
 * 长后缀在前，保证「松风山庄」不会被拆成「松风山」+ 未知后缀。
 */
const 建档组织后缀词 = [
    '骑士团', '佣兵团', '魔法学院', '社区中心', '合作团队', '项目组', '事务所', '避难所',
    '山庄', '剑派', '剑宗', '仙宗', '道院', '宗门', '门派', '帮会', '商会', '公会',
    '营地', '车队', '小队', '公司', '门店',
    '派', '门', '宗', '帮', '教', '盟', '会', '阁', '楼', '殿', '宫', '观', '寺',
    '寨', '谷', '岛', '城', '堡', '坞', '堂', '府', '社', '团', '队', '营'
];

/**
 * 看起来像组织名、但语义上是泛称/关系/动词的片段，一律不当作组织名。
 * 这些是自由文本里最容易误命中的词（`拜入门派`、`同门弟子`、`加入帮会`）。
 */
const 建档组织名排除词 = new Set([
    '门派', '宗门', '帮派', '教派', '组织', '家族', '势力', '世家', '江湖', '武林',
    '师门', '同门', '本门', '各门', '入门', '旁门', '正门', '邪门', '名门', '掌门',
    '加入', '拜入', '投入', '进入', '初入', '误入', '出身', '来自'
]);

/**
 * 前导词：把主角和组织连起来的代词 / 系动词 / 归属动词 / 身份名词。
 * 判定词干边界时用它：候选词干**之前**的那段文字，末尾必须是这些词之一，
 * 或者候选就在句子的开头（前面是标点 / 段落起点）。
 *   `你本是青云剑派`：词干「青云」之前是「你本是」，以「是」结尾 ✔；词干「是青云」之前是「你本」，也以「本」结尾 ✔
 *   ——所以要从短到长试探，取**最短**的合法词干，才能把「是」留给前导。
 *   `你是太和剑派`：词干「和剑」不合法（后缀是「剑派」时词干只能是「太和」）……见下方后缀切分。
 * 并列连词（与/和/及/或/同/跟）**不在**前导词表里：`你是太和青云剑派` 的「和」是名字的一部分，
 * 按「青云」切断会把名字拆碎；「你是太和」不被任何前导词收尾，继续试探到「太和青云」（之前是「你是」）才合法。
 * 时序助词（了/过/后）在表里：`你加入了青云剑派`、`你离开后加入了青云剑派` 的词干都能贴着「青云」切。
 */
const 前导词尾 = /(?:并非|不是|脱离|离开|背叛|逐出|灭门|加入|拜入|投入|投奔|隶属|出身|来自|进入|师从|拜师|出自|供职|效力于|投身|曾经|原本|乃是|曾是|就是|还是|弟子|传人|门下|一员|成员|众多|你|我|您|他|她|是|为|乃|系|在|于|属|自|从|投|曾|本|原|才|也|都|就|便|即|正|已|了|过|后|的|地|得|个|这|那|某|该|此|一|向|对|把|被|让|给|比|而|但|却|并)$/;
/** 剥完前导词后词干若还残留这些，说明它不是干净的专名（「没落的」「各门各」「显然是」之类的泛指/判断词）。 */
const 词干杂质 = /[的了着过个之乃甚各每你我他她您是]|^[与和及或同跟向对把被让给比而但却并是为其后了过才再又入]/;
/** 词干以这些虚词收尾（「显然是天剑派」的词干「显然是天」里塞进了整个「显然是」）说明切多了，不是专名。 */
const 词干尾虚词 = /(?:是|了|着|在|也|就|都|还|后)$/;
/** 词干以归属/脱离动词开头（「离开旧门派」「转投玄墨帮」）是动作描述，不是组织专名。 */
const 词干开头动词 = [
    '离开', '脱离', '背叛', '逐出', '被逐', '除名', '灭门', '失去',
    '加入', '拜入', '投奔', '投入', '投靠', '改投', '转投', '进入', '出身', '来自',
    '效力', '供职', '师从', '拜师', '隶属', '投身'
];
/** 他人主语：候选之前这一小段里出现这些词，说明「属于组织的是别人」。 */
const 他人主语 = /(?:父亲|母亲|爹|娘|爸|妈|祖父|祖母|外公|外婆|兄长|姐姐|弟弟|妹妹|叔叔|伯父|舅舅|姑姑|姨妈|家人|族人|亲属|亲人|妻子|丈夫|未婚妻|未婚夫|师父|师傅|师尊|师伯|师叔|师兄|师姐|师弟|师妹|仇人|仇家|对头|敌人|友人|朋友|挚友|同伴|同乡|邻居|旧识|雇主|债主|老者|少年|少女|女子|男子|他|她)/;
/** 年龄/身份状语：紧跟在「你/我/您」后面时描述主角自己（「你少年时拜入…」），不算他人主语。 */
const 年龄状语词 = ['少年', '少女', '老者', '男子', '女子'];
/** 归属动作：候选前最近一次动作决定取舍（「离开后加入X」最近的是加入 → 归属成立）。 */
const 归属动作否定词 = [
    '不属于', '不属', '不是', '并非', '没有', '未曾', '不曾', '未入', '不入', '无缘',
    '脱离', '离开', '背叛', '逐出', '除名', '失去', '灭门', '被逐', '除了', '路过', '经过', '途经', '非'
];
const 归属动作肯定词 = [
    '效力于', '效力', '加入', '拜入', '投奔', '投入', '投靠', '改投', '转投', '进入',
    '出身', '来自', '师从', '拜师', '供职', '隶属', '投身', '是', '为', '乃', '系', '在'
];
// 否定词排在前面：同一位置的「不是」要整体命中，不能被后半截「是」抢走。
const 归属动作源 = `(?:${[...归属动作否定词, ...归属动作肯定词].join('|')})`;
const 归属动作否定词集 = new Set(归属动作否定词);
/** 肯定动词前紧跟这些否定词时，整个动作仍是否定的（「未曾拜入」「不再是弟子」「没有加入」）。 */
const 动词前否定尾 = /(?:不再是|没有|未曾|不曾|并未|从未|不再|未|不|没|无|非|别)$/;
/** 主语代词（候选前最近的代词/亲属词决定归属主体）。 */
const 你我主语源 = '(?:你|我|您)';

const 取正则最后命中位置 = (text: string, source: string): number => {
    const regex = new RegExp(source, 'g');
    let last = -1;
    let match: RegExpExecArray | null = null;
    while ((match = regex.exec(text)) !== null) last = match.index;
    return last;
};

const 取正则最后命中文本 = (text: string, source: string): string => {
    const regex = new RegExp(source, 'g');
    let last = '';
    let match: RegExpExecArray | null = null;
    while ((match = regex.exec(text)) !== null) last = match[0];
    return last;
};

const 取正则最后命中结束 = (text: string, source: string): number => {
    const regex = new RegExp(source, 'g');
    let last = -1;
    let match: RegExpExecArray | null = null;
    while ((match = regex.exec(text)) !== null) last = match.index + match[0].length;
    return last;
};

/**
 * 本句前文里最近一次归属动作是否定 → 候选组织不属于主角。
 * 「早已脱离听潮阁」的最近动词是脱离；「未曾拜入听潮阁」的最近动词是拜入，
 * 但它前面紧贴着「未曾」——两类都要拦。
 */
const 归属被否定 = (本句前文: string): boolean => {
    const 动词位置 = 取正则最后命中位置(本句前文, 归属动作源);
    if (动词位置 < 0) return false;
    const 动词 = 取正则最后命中文本(本句前文, 归属动作源);
    if (归属动作否定词集.has(动词)) return true;
    return 动词前否定尾.test(本句前文.slice(0, 动词位置));
};

/**
 * 归属主体是不是他人：找候选前最近的归属动词，看紧挨着它的主语是「你/我」还是亲属/他人。
 * 只看「句子里是否出现过他人主语」会被「你本」骗过——
 * `你本是孤儿而你的父亲是青云剑派的长老` 里「你本」在前、「父亲」紧挨动词「是」，
 * 这句话的归属是父亲；「你少年时拜入…」里「少年」紧跟「你」，描述的是主角自己，不算他人。
 */
const 归属他人 = (本句前文: string): boolean => {
    const 动词位置 = 取正则最后命中位置(本句前文, 归属动作源);
    const 主语区 = 动词位置 >= 0 ? 本句前文.slice(0, 动词位置) : 本句前文;
    const 他人regex = new RegExp(他人主语.source, 'g');
    let 他人结束 = -1;
    let match: RegExpExecArray | null = null;
    while ((match = 他人regex.exec(主语区)) !== null) {
        // 「你少年时」「我年少时」里的年龄状语描述主角自己，不是独立主语：
        // 状语前一字是代词时跳过（「那少年」「老者」前面不是代词，仍是他人）。
        const 命中词 = match[0];
        if (年龄状语词.includes(命中词) && match.index > 0) {
            const 前一字 = 主语区[match.index - 1];
            if (前一字 && /(?:你|我|您)/.test(前一字)) continue;
        }
        他人结束 = match.index + match[0].length;
    }
    const 你结束 = 取正则最后命中结束(主语区, 你我主语源);
    return 他人结束 >= 0 && (你结束 < 0 || 他人结束 > 你结束);
};

/**
 * 从建档自由文本中提取主角已写明的组织名称。
 *
 * 新手向导没有门派名称输入框（`所属门派ID` 恒为 'none'），玩家只能在出身背景 /
 * 天赋 / 称号 / 开局额外要求等自由文本里写明门派。若不提取，`生成开局门派名称`
 * 会走固定词池随机取名，并把随机组织回写进 `角色.所属门派ID`；建档摘要随后把这个
 * 随机组织当作「当前所属门派ID」回喂模型 —— 玩家自写的门派就这样被顶掉了。
 *
 * 算法：在原文里按已知后缀定位候选，词干 = 后缀之前最多 4 个连续汉字，再从**开头**逐字
 * 剥掉虚词直到长度落在 2~4 之间。这样名字内部含「和 / 于 / 本」等字也不会被拆碎
 * （`太和剑派` → 词干「太和」；`你本是青云剑派` → 词干「青云」）。
 * 收集阶段只让结构有效的候选占用原文区间（`那显然是天剑派` 被拒后短后缀还能切出「天剑派」）。
 * 定位到候选后再查它前面的语境（取候选前本句最近 16 字）：
 *   ① 最近一次归属动作是否定 / 已脱离（`你不是…`、`早已脱离…`）→ 排除；
 *      「离开旧门派后加入了青云剑派」最近的动作是加入 → 保留。
 *   ② 最近归属动词前的主语是他人（`你的父亲是…`）→ 排除；
 *      `你本是孤儿而你的父亲是…` 不再被前文的「你本」骗过。
 *   ③ 其余视为主角本人的归属，取第一个命中的。
 * 任一条不满足就返回空串，回退到原有随机生成，失败时行为与修复前一致。
 */
export const 从建档文本提取组织名称 = (charData: 角色数据, openingConfig?: OpeningConfig): string => {
    const 片段: string[] = [];
    const 压入 = (value: unknown) => {
        if (typeof value === 'string' && value.trim()) 片段.push(value.trim());
    };
    const 背景 = (charData as any)?.出身背景;
    压入(背景?.名称);
    压入(背景?.描述);
    压入(背景?.效果);
    压入((charData as any)?.称号);
    const 天赋列表 = (charData as any)?.天赋列表;
    if (Array.isArray(天赋列表)) {
        for (const item of 天赋列表) {
            压入((item as any)?.名称);
            压入((item as any)?.描述);
            压入((item as any)?.效果);
        }
    }
    // 开局额外要求有两个落点：旧档的顶层字段，以及规范化后的 runtimeSnapshot 快照（当前正式字段）。
    // 只读顶层会漏掉玩家在向导里填的内容，门派名就被随机词池覆盖。
    压入((openingConfig as any)?.开局额外要求);
    压入(openingConfig?.runtimeSnapshot?.openingExtraRequirement);
    const 文本 = 片段.join('\n');
    if (!文本) return '';

    const 词干泛称 = /武林|江湖|天下|世间|江山|所有|任何|其他|各种|什么/;
    /**
     * 单个候选的结构校验：词干 2~4 字、非泛称、无虚词杂质、不是动作描述、不在排除词表。
     * 收集阶段只有通过校验的候选才占用原文区间——
     * 旧版无条件占用，`那显然是天剑派` 的无效候选「显然是天剑派」会把同一段文字挡住，
     * 短后缀切出的正确候选「天剑派」反而没机会匹配。
     */
    const 候选有效 = (名称: string, 后缀: string): boolean => {
        const 词干 = 名称.slice(0, 名称.length - 后缀.length);
        if (词干.length < 2 || 词干.length > 4) return false;
        if (词干泛称.test(词干)) return false;
        // 词干内部不应再有虚词/修饰字：「没落的门派」「一个门派」这类泛指的词干是「没落的」「个没落」，
        // 真正的专名不会把「的」「了」「个」写进名字里。
        if (词干杂质.test(词干)) return false;
        // 「显然是天」这类切多了的词干以虚词收尾，说明边界切过头，不是专名。
        if (词干尾虚词.test(词干)) return false;
        // 「离开旧门派」这类词干以归属/脱离动词开头，是动作描述而不是组织名。
        if (词干开头动词.some(动词 => 词干.startsWith(动词))) return false;
        if (建档组织名排除词.has(词干) || 建档组织名排除词.has(名称)) return false;
        return true;
    };
    // 候选：后缀 + 之前最多 4 个连续汉字。按后缀在原文中的出现位置收集，长后缀优先占位；
    // 结构无效的候选不占用区间，同一段文字里更短后缀的候选才有机会被切出来。
    const 候选: Array<{ 名称: string; 后缀: string; 起点: number }> = [];
    const 已占用: Array<[number, number]> = [];
    const 长后缀优先 = [...建档组织后缀词].sort((x, y) => y.length - x.length);
    for (const 后缀 of 长后缀优先) {
        let 位置 = 文本.indexOf(后缀);
        while (位置 >= 0) {
            const 结束 = 位置 + 后缀.length;
            if (!已占用.some(([a, b]) => 位置 >= a && 结束 <= b)) {
                // 词干边界：后缀之前最多取 4 个连续汉字。从短（2 字）到长（4 字）试探，
                // 取第一个「词干之前紧挨着前导词、或词干就在段落开头」的切法——
                // 这样 `你本是青云剑派` 的词干是「青云」（之前是「是」），不会把「本是」吃进名字；
                // `你是太和青云剑派` 的「和」不在前导词表里，词干一直试到「太和青云」（之前是「你是」），
                // 名字不会被并列连词拆碎。
                let 取 = 0;
                const 连续汉字数 = (() => {
                    let 段首 = 位置;
                    while (段首 > 0 && /[\u4e00-\u9fa5]/.test(文本[段首 - 1])) 段首 -= 1;
                    return 位置 - 段首;
                })();
                for (let 试 = 2; 试 <= Math.min(4, 连续汉字数); 试 += 1) {
                    const 候选词干 = 文本.slice(位置 - 试, 位置);
                    // 「拜入门派」「加入帮会」这类动词直接贴着泛称后缀，一定是泛指：按最短切法切出动词本身，
                    // 交给下面的排除词规则拒绝，避免把「年时拜入」整段当成名字。
                    const 是排除词 = 建档组织名排除词.has(候选词干);
                    const 之前 = 文本.slice(0, 位置 - 试);
                    const 在段首 = 之前.length === 0 || !/[\u4e00-\u9fa5]/.test(之前[之前.length - 1]);
                    if (是排除词 || 在段首 || 前导词尾.test(之前)) {
                        取 = 试;
                        break;
                    }
                }
                // 没有任何切法的前面是前导词（例如名字内部含并列连词「太和青云」），退回取最长 4 字。
                if (取 === 0) 取 = Math.min(4, 连续汉字数);
                if (取 >= 2) {
                    const 名称 = 文本.slice(位置 - 取, 结束);
                    if (候选有效(名称, 后缀)) {
                        候选.push({ 名称, 后缀, 起点: 位置 - 取 });
                        已占用.push([位置 - 取, 结束]);
                    }
                    // 无效时不占用：`那显然是天剑派` 的「显然是天剑派」被拒后，
                    // 短后缀「派」还能切出有效的「天剑派」。
                }
            }
            位置 = 文本.indexOf(后缀, 结束);
        }
    }
    候选.sort((x, y) => x.起点 - y.起点);

    for (const 项 of 候选) {
        const 本句前文 = (文本.slice(0, 项.起点).split(/[，。！？!?；;\n\r]/).pop() || '').slice(-16);
        // ① 最近一次归属动作是否定 / 已脱离：「你早已脱离听潮阁」「你未曾拜入听潮阁」排除；
        //    「你离开旧门派后加入了青云剑派」最近的动作是加入 → 保留（旧版只盯候选前 3 个字会误拒）。
        if (归属被否定(本句前文)) continue;
        // ② 归属主体是他人：看最近归属动词前的主语是「你/我」还是亲属/他人，
        //    「你本是孤儿而你的父亲是青云剑派的长老」不再被前文的「你本」骗过。
        if (归属他人(本句前文)) continue;
        return 项.名称;
    }
    return '';
};

/**
 * 世界生成阶段应该沿用的门派名；不需要/没有门派时返回空串。
 *
 * 与建档口径一致：`创建开局门派状态` 只在「开局配置允许生成门派」时才建档；
 * 关闭时它返回空门派、角色也保持无门无派。若此时世界母本仍被告知「主角属于某门派」，
 * 世界观与角色状态就会互相矛盾，所以关闭时一律返回空串（预填门派除外——那本就写在角色档上）。
 */
export const 取世界生成门派名 = (
    charData: 角色数据,
    openingConfig?: OpeningConfig
): string => {
    if (!openingConfig) return '';
    const 允许生成组织 = openingConfig.配置约束启用 !== false && openingConfig.开局生成门派 === true;
    // 预填门派（角色档里直接选了门派）总是有效：角色.所属门派ID 就是它，状态自洽。
    if (!是否无门派标识(charData?.所属门派ID)) return 取文本(charData.所属门派ID);
    if (!允许生成组织) return '';
    // 开局生成门派开启时，建档里自写的门派优先于词池随机名（与 创建开局门派状态 同一口径）。
    return 生成开局门派名称(charData, openingConfig);
};

export const 生成开局门派名称 = (charData: 角色数据, openingConfig?: OpeningConfig): string => {
    if (!是否无门派标识(charData?.所属门派ID)) return 取文本(charData.所属门派ID);
    // 玩家在建档里写明门派时，用玩家写的名字，别让词池随机名把它顶掉。
    const 建档组织名 = 从建档文本提取组织名称(charData, openingConfig);
    if (建档组织名) return 建档组织名;
    // 只按角色档算种子时，同一角色档每次开局都会落到词池同一项（玩家反馈「不论开多少局都叫青崖真宫」）。
    // 每次新开局把 openingConfig.开局随机种子 混进来，名字才会逐局变化；同一局内种子不变，重 roll 正文不会换门派。
    const 开局随机种子 = typeof openingConfig?.开局随机种子 === 'number' && Number.isFinite(openingConfig.开局随机种子)
        ? Math.trunc(openingConfig.开局随机种子)
        : '';
    const seed = 生成稳定哈希([
        取文本(charData?.姓名),
        取文本((charData as any)?.出身背景?.名称),
        取文本(openingConfig?.初始关系模板),
        取文本(openingConfig?.开局切入偏好),
        (openingConfig?.关系侧重 || []).join('|'),
        取文本(openingConfig?.题材模式),
        String(开局随机种子)
    ].join('|'));
    const isApocalypse = 是末日题材(openingConfig);
    const isInfinite = 是无限流题材(openingConfig);
    const isModern = 是现代组织题材(openingConfig);
    const isFantasy = 是西幻题材(openingConfig);
    const isXianxia = 是仙侠宗门题材(openingConfig);
    const prefix = isApocalypse
        ? ['曙光', '北桥', '南仓', '临江', '铁栅', '白塔', '灰港', '星火']
        : isInfinite
            ? ['中洲', '北冰', '南炎', '灰烬', '天启', '白塔', '赤环', '零号']
        : isModern
            ? ['青橙', '远行', '明德', '星河', '安桥', '启明', '合众', '南城']
            : isFantasy
                ? ['银冠', '白鹿', '烛塔', '铁蔷', '星坠', '灰鹰', '金榭', '晨钟']
                : isXianxia
                    ? ['青崖', '玄衡', '云岫', '烬霞', '澄霄', '归藏', '天炉', '寒照']
                    : ['折柳', '玄墨', '听潮', '照影', '归雁', '松风', '问剑', '长鲸'];
    const suffix = isApocalypse
        ? ['营地', '避难所', '车队', '安全点', '哨站', '救援站']
        : isInfinite
            ? ['轮回小队', '主神小队', '队伍房间', '团战小队', '临时同盟']
        : isModern
            ? ['公司', '项目组', '事务所', '社区中心', '门店', '合作团队']
            : isFantasy
                ? ['公会', '骑士团', '佣兵团', '魔法学院', '教会', '商会']
                : isXianxia
                    ? ['仙宗', '剑宗', '道院', '灵门', '玄府', '真宫']
                    : ['山庄', '门', '帮', '武馆', '剑派', '堂'];
    return `${按种子取项(prefix, seed)}${按种子取项(suffix, seed, 11)}`;
};
