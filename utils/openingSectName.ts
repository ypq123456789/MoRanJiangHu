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
 * 从建档自由文本中提取主角已写明的组织名称。
 *
 * 新手向导没有门派名称输入框（`所属门派ID` 恒为 'none'），玩家只能在出身背景 /
 * 天赋 / 称号 / 开局额外要求等自由文本里写明门派。若不提取，`生成开局门派名称`
 * 会走固定词池随机取名，并把随机组织回写进 `角色.所属门派ID`；建档摘要随后把这个
 * 随机组织当作「当前所属门派ID」回喂模型 —— 玩家自写的门派就这样被顶掉了
 * （玩家反馈「第0回合生成宗门比自己写的优先级更高」）。仅靠提示词约束不够，
 * 必须在创建开局基态时就把归属认出来。
 *
 * 判定刻意保守：先按虚词把文本切成词段，只接受「2~4 字词干 + 组织后缀」正好构成
 * 一个完整词段的情况，并排除泛称/关系/动词词干。任一条不满足就返回空串，
 * 回退到原有随机生成，因此失败时行为与修复前完全一致，不会引入新的错误组织名。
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
    压入((openingConfig as any)?.开局额外要求);
    const 文本 = 片段.join('\n');
    if (!文本) return '';

    // 用虚词把文本切成「词段」，再只看词段末尾是否正好是「2~4 字词干 + 组织后缀」。
    // 直接上正则 `([\u4e00-\u9fa5]{2,4})(后缀)` 会因为贪婪从句子中间起匹配
    // （`你本是青云剑派的弟子` → 命中 `本是青云剑派`），把真正的名字吞掉，
    // 所以必须先切段、再在段末定位。
    //
    // ⚠️ 分隔符只放「纯虚词」：早期版本把 `一/每/各/全` 之类量词也当分隔符，
    // 结果把合法名字拆碎（`太一剑派` → `太` + `剑派`），反而漏掉玩家写的门派。
    // `一个没落的门派` 靠 `个`、`的` 已经足够切断，不需要 `一`。
    // 归属动词也要作为分隔符：`后来才拜入玄墨帮` 里组织名直接黏在动词之后，
    // 没有虚词可切，不切就会连同动词一起超出词干长度上限而被漏掉。
    const 虚词分割 = /(?:的|个|这|那|某|该|此|本|是|在|于|与|和|及|或|家|加入|拜入|投入|投奔|隶属|出身|来自|进入)/;
    const 词段列表 = 文本
        .split(/[^\u4e00-\u9fa5]+/)
        .flatMap((连字段) => 连字段.split(虚词分割))
        .map((段) => 段.trim())
        .filter((段) => 段.length >= 3);
    const 词干泛称 = /武林|江湖|天下|世间|江山|所有|任何|其他|各种|什么/;
    // 前置否定/已脱离关系：`你不是青云剑派的人`、`早已脱离玄墨帮` 里的组织名
    // 不能当作主角归属，否则等于凭空塞一个错误门派。
    const 前置否定 = /(?:不是|并非|没有|未曾|不曾|未入|不入|非|不属于|不属|无缘|脱离|离开|背叛|逐出|除名|失去)$/;
    const 存在肯定出现 = (词段: string): boolean => {
        let 起点 = 文本.indexOf(词段);
        while (起点 >= 0) {
            const 前文 = 文本.slice(Math.max(0, 起点 - 4), 起点);
            if (!前置否定.test(前文)) return true;
            起点 = 文本.indexOf(词段, 起点 + 1);
        }
        return false;
    };
    for (const 词段 of 词段列表) {
        for (const 后缀 of 建档组织后缀词) {
            if (!词段.endsWith(后缀)) continue;
            const 词干 = 词段.slice(0, 词段.length - 后缀.length);
            if (词干.length < 2 || 词干.length > 4) continue;
            if (词干泛称.test(词干)) continue;
            if (建档组织名排除词.has(词干) || 建档组织名排除词.has(词段)) continue;
            if (!存在肯定出现(词段)) continue;
            return 词段;
        }
    }
    return '';
};

/**
 * 世界生成阶段应该沿用的门派名；不需要/没有门派时返回空串。
 *
 * 与建档口径一致：只有「开局配置允许生成门派」或「玩家在建档里自己写明了门派」时才有名字。
 * 无门无派的角色返回空串，避免世界母本被强加一个不存在的门派。
 */
export const 取世界生成门派名 = (
    charData: 角色数据,
    openingConfig?: OpeningConfig
): string => {
    if (!openingConfig) return '';
    const 允许生成组织 = openingConfig.配置约束启用 !== false && openingConfig.开局生成门派 === true;
    if (!是否无门派标识(charData?.所属门派ID)) return 取文本(charData.所属门派ID);
    const 建档组织名 = 从建档文本提取组织名称(charData, openingConfig);
    if (建档组织名) return 建档组织名;
    if (!允许生成组织) return '';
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
