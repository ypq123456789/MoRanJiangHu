
import { 去除展示引用括号 } from '../../../utils/displayText';
import React, { useEffect, useMemo, useState } from 'react';
import { 详细门派结构, 职位等级排序 } from '../../../models/sect';
import { 门派位置文案, type 门派所在状态 } from '../../../utils/sectLibrary';
import type { 环境信息结构 } from '../../../models/environment';
import { 读取同门名录, 是主角成员, type 同门资料来源 } from '../../../utils/sectRoster';
import { 提取人物头像地址 } from '../../../utils/personAvatar';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import { 补全门派商品实体字段, 获取物品明细分组 } from '../../../utils/rulebook';
import { 计算功法数值明细 } from '../../../utils/cultivationSystem';
import { 从藏经阁条目创建功法 } from '../../../hooks/useGame/storyState';
import type { OpeningConfig } from '../../../models/system';
import { PromotionPyramid } from './PromotionPyramid';

interface Props extends 同门资料来源 {
    sectData: 详细门派结构;
    onClose: () => void;
    onOpenNpc?: (npc: any) => void;
    onOpenPlayer?: () => void;
    onLearnBook?: (book: any) => void;
    onClaimMonthlyStipend?: () => void;
    onExchange?: (goodId: string, price: number) => void;
    onGoToSect?: () => void;
    sectLocation?: 门派所在状态;
    learnedBookIds?: string[];
    env?: 环境信息结构;
    openingConfig?: OpeningConfig;
}

type Tab = 'hall' | 'exchange' | 'library' | 'members';
type RankStep = { rank: string; lvl: number; required: number; discount: number; perks: string[] };
const 无组织标识集合 = new Set(['', 'none', '无', '无门无派', '未加入', '散人']);

const 是否未加入组织 = (sectData?: 详细门派结构): boolean => {
    if (!sectData) return true;
    const id = String(sectData.ID || '').trim();
    const name = String(sectData.名称 || '').trim();
    const rank = String(sectData.玩家职位 || '').trim();
    const idProvided = id.length > 0;
    if (idProvided && 无组织标识集合.has(id)) return true;
    const hasActiveIdentity = !无组织标识集合.has(id) || (!无组织标识集合.has(name) && name !== '无门无派');
    if (hasActiveIdentity) return false;
    return 无组织标识集合.has(rank);
};

const 古风晋升梯队: RankStep[] = [
    { rank: '杂役弟子', lvl: 1, required: 0, discount: 0, perks: ['基础任务', '入门补给'] },
    { rank: '外门弟子', lvl: 2, required: 100, discount: 0.05, perks: ['藏经阁入门典籍', '聚宝阁九五折'] },
    { rank: '内门弟子', lvl: 3, required: 350, discount: 0.1, perks: ['进阶典籍', '聚宝阁九折'] },
    { rank: '真传弟子', lvl: 4, required: 900, discount: 0.15, perks: ['真传典籍优先', '聚宝阁八五折'] },
    { rank: '执事', lvl: 5, required: 1600, discount: 0.18, perks: ['执事任务', '聚宝阁八二折'] },
    { rank: '长老', lvl: 6, required: 3200, discount: 0.22, perks: ['高阶典籍调阅', '聚宝阁七八折'] },
    { rank: '副掌门', lvl: 7, required: 6500, discount: 0.26, perks: ['门派要务', '聚宝阁七四折'] },
    { rank: '掌门', lvl: 8, required: 12000, discount: 0.3, perks: ['全阁调阅', '聚宝阁七折'] }
];

const 末日晋升梯队: RankStep[] = [
    { rank: '营地成员', lvl: 1, required: 0, discount: 0, perks: ['基础配给', '公共训练'] },
    { rank: '营地骨干', lvl: 2, required: 150, discount: 0.06, perks: ['分工权限', '物资库九四折'] },
    { rank: '营地管理人员', lvl: 3, required: 600, discount: 0.12, perks: ['行动排班', '训练资料优先'] },
    { rank: '营地核心管理', lvl: 4, required: 1600, discount: 0.18, perks: ['库存调阅', '路线权限'] },
    { rank: '营地统治者', lvl: 5, required: 4200, discount: 0.25, perks: ['据点决策', '全库调配'] }
];

const 末日旧职位映射: Record<string, string> = {
    外勤成员: '营地骨干',
    搜救队员: '营地骨干',
    安全骨干: '营地管理人员',
    指挥骨干: '营地管理人员',
    副负责人: '营地核心管理',
    负责人: '营地统治者'
};

const 现代晋升梯队: RankStep[] = [
    { rank: '成员', lvl: 1, required: 0, discount: 0, perks: ['基础事务', '公共资料'] },
    { rank: '外勤成员', lvl: 2, required: 100, discount: 0.05, perks: ['外勤事项', '资源库九五折'] },
    { rank: '专业骨干', lvl: 3, required: 350, discount: 0.1, perks: ['专项资料', '资源库九折'] },
    { rank: '项目骨干', lvl: 4, required: 900, discount: 0.15, perks: ['项目权限', '培训优先'] },
    { rank: '协调负责人', lvl: 5, required: 1600, discount: 0.18, perks: ['资源协调', '预算建议'] },
    { rank: '负责人', lvl: 6, required: 3200, discount: 0.22, perks: ['关键决策', '资源调配'] }
];

const 无限流晋升梯队: RankStep[] = [
    { rank: '新人', lvl: 1, required: 0, discount: 0, perks: ['基础任务', '新人补给'] },
    { rank: '正式队员', lvl: 2, required: 120, discount: 0.05, perks: ['团队任务权限', '团队商城九五折'] },
    { rank: '资深者', lvl: 3, required: 500, discount: 0.1, perks: ['高危任务优先', '团队商城九折'] },
    { rank: '副队长', lvl: 4, required: 1200, discount: 0.15, perks: ['小队管理权限', '团队商城八五折'] },
    { rank: '队长', lvl: 5, required: 3000, discount: 0.2, perks: ['小队决策权', '团队商城八折'] }
];

const 获取组织显示文案 = (sectData: 详细门派结构) => {
    const text = JSON.stringify(sectData || {});
    const semantic = String((sectData as any)?.组织语义 || (sectData as any)?.组织类型 || (sectData as any)?.题材组织类型 || '').trim();
    const isInfinite = semantic === '轮回小队' || /主神|轮回|奖励点|支线剧情|基因锁|主神空间|副本|恐怖片|轮回者/u.test(text);
    const isApocalypse = !isInfinite && /末日|丧尸|感染|尸群|避难|安全点|营地|据点|车队|哨站|救援站|搜救|医疗维修|后勤巡逻|燃油|口粮|弹药/u.test(text);
    const isModern = !isApocalypse && !isInfinite && /现代|都市|公司|项目组|事务所|社区中心|门店|合作团队|合同|客户|技术成员|行政联系人|培训|手机|电脑/u.test(text);
    if (isInfinite) {
        return {
            hall: '小队总览',
            exchange: '团队商城',
            library: '能力库',
            members: '轮回者名录',
            rankPath: '轮回进阶',
            contribution: '奖励点',
            organizationPower: '小队战力',
            memberCount: '轮回者',
            capabilitySuffix: '',
            rules: '准则',
            principle: '小队信条',
            exchangeHint: '奖励点足够即可兑换强化、装备或能力。兑换消耗当前奖励点，不影响进阶所需的累计奖励点。',
            spendHint: '进阶只看累计获得的奖励点，团队商城兑换只消耗当前可用奖励点。',
            stipend: '结算补给',
            claimStipend: '领取补给',
            claimedStipend: '本期已领取',
            nextStipend: '下次补给时间',
            expectedStipend: '本期预计可领',
            learnAction: '解锁',
            learnedAction: '已解锁',
            canLearn: '可解锁',
            rankLadder: 无限流晋升梯队,
            rankMap: {
                正式成员: '正式队员',
                骨干成员: '资深者',
                核心轮回者: '队长',
                新人队长: '新人'
            } as Record<string, string>,
            isInfinite: true
        };
    }
    if (isModern) {
        return {
            hall: '组织总览',
            exchange: '资源库',
            library: '资料库',
            members: '成员名录',
            rankPath: '岗位晋升',
            contribution: '组织信用',
            organizationPower: '组织能力',
            memberCount: '成员',
            capabilitySuffix: '',
            rules: '守则',
            principle: '组织准则',
            exchangeHint: '信用额度足够即可申领。申领消耗当前信用，不影响晋升所需的累计信用。',
            spendHint: '晋升只看累计生成过的信用，资源库申领只消耗当前可用信用。',
            stipend: '津贴',
            claimStipend: '领取津贴',
            claimedStipend: '本期已领取',
            nextStipend: '下次津贴领取时间',
            expectedStipend: '本期预计可领',
            learnAction: '学习',
            learnedAction: '已学习',
            canLearn: '可学',
            rankLadder: 现代晋升梯队,
            rankMap: {} as Record<string, string>,
            isInfinite: false
        };
    }
    if (!isApocalypse) {
        return {
            hall: '宗门大殿',
            exchange: '聚宝阁',
            library: '藏经阁',
            members: '同门名录',
            rankPath: '晋升之路',
            contribution: '贡献点',
            organizationPower: '门派实力',
            memberCount: '弟子',
            capabilitySuffix: '',
            rules: '戒律',
            principle: '宗门宗旨',
            exchangeHint: '贡献点足够即可兑换。兑换消耗当前贡献，不影响晋升所需的累计贡献。',
            spendHint: '晋升只看累计生成过的贡献点，聚宝阁兑换只消耗当前可用贡献。',
            stipend: '月俸',
            claimStipend: '领取月俸',
            claimedStipend: '本月已领取',
            nextStipend: '下次月俸领取时间',
            expectedStipend: '本月预计可领',
            learnAction: '学习',
            learnedAction: '已学习',
            canLearn: '可学',
            rankLadder: 古风晋升梯队,
            rankMap: {} as Record<string, string>,
            isInfinite: false
        };
    }
    return {
        hall: '据点总览',
        exchange: '物资库',
        library: '资料库',
        members: '成员名录',
        rankPath: '分工晋升',
        contribution: '贡献点',
        organizationPower: '据点能力',
        memberCount: '成员',
        capabilitySuffix: '能力值',
        rules: '守则',
        principle: '据点准则',
        exchangeHint: '营地贡献足够即可领取物资。领取消耗当前贡献，不影响分工晋升所需的累计贡献。',
        spendHint: '晋升只看累计贡献，物资库领取只消耗当前可用贡献。',
        stipend: '补给配给',
        claimStipend: '领取配给',
        claimedStipend: '本期已领取',
        nextStipend: '下次配给时间',
        expectedStipend: '本期预计可领',
        learnAction: '学习',
        learnedAction: '已学习',
        canLearn: '可学',
        rankLadder: 末日晋升梯队,
        rankMap: 末日旧职位映射,
        isInfinite: false
    };
};

// #6 聚宝阁复用物品栏展示：品质着色标签 + 描述 + 与物品栏同一口径的属性明细（价值/重量/装备属性/词条）
// 兑换条目通常没有 价值/堆叠/耐久 字段（价格是贡献点），无数据支撑的基础条目不渲染，避免「0 铜 / 1\/1 / 0\/0」噪声
const 兑换物品属性区: React.FC<{ good: any }> = ({ good }) => {
    const fullGood = useMemo(() => 补全门派商品实体字段(good), [good]);
    const 品质文本 = String(fullGood?.品质 || '').trim();
    const 描述文本 = String(fullGood?.描述 || '').trim();
    const 重量数值 = Number(fullGood?.重量);
    const 明细分组 = useMemo(() => {
        const groups = 获取物品明细分组({ ...fullGood, 名称: fullGood?.物品名称 || good?.物品名称, 品质: 品质文本 || '良品' });
        // 基础字段噪声过滤按「原始条目」判定：补全函数会给所有条目补 价值/堆叠/耐久，
        // 用补全值判定会让无数据支撑的老条目渲染出「158 铜 / 1/1 / 0/0」假数据噪声。
        const 有价值 = Number(good?.价值) > 0;
        const 有堆叠 = Number(good?.最大堆叠) > 0 || Number(good?.堆叠数量) > 0;
        const 有耐久 = Number(good?.最大耐久) > 0;
        return groups
            .map((group) => ({
                ...group,
                条目: group.条目.filter((entry) => {
                    if (group.标题 !== '基础') return true;
                    if (entry.标签 === '单件价值' && !有价值) return false;
                    if (entry.标签 === '堆叠' && !有堆叠) return false;
                    if (entry.标签 === '耐久' && !有耐久) return false;
                    if (entry.标签 === '重量') return false; // 重量走徽章展示，避免重复
                    return true;
                })
            }))
            .filter((group) => group.条目.length > 0);
    }, [fullGood, good, 品质文本]);
    if (!描述文本 && 明细分组.length === 0 && !品质文本) return null;
    return (
        <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
                {品质文本 ? (
                    <span className={`text-xs px-2 py-0.5 rounded border bg-black/60 ${getRarityStyles(品质文本).text} ${getRarityStyles(品质文本).border}`}>{品质文本}</span>
                ) : null}
                {Number.isFinite(重量数值) && 重量数值 > 0 ? (
                    <span className="text-xs px-2 py-0.5 rounded border border-white/15 bg-black/35 text-gray-300">重量 {重量数值} 斤</span>
                ) : null}
            </div>
            {描述文本 ? <p className="text-sm leading-6 text-gray-300">{描述文本}</p> : null}
            {明细分组.length > 0 ? (
                <div className="space-y-1.5">
                    {明细分组.map((group) => (
                        <div key={group.标题} className="rounded border border-white/10 bg-black/25 px-2.5 py-2">
                            <div className="text-[11px] font-bold tracking-widest text-wuxia-gold/80">{group.标题}</div>
                            <div className="mt-1 grid grid-cols-2 gap-1.5">
                                {group.条目.map((entry) => (
                                    <div key={entry.标签} className="min-w-0 break-words text-[11px] leading-4 text-gray-300" title={entry.依据}>
                                        <span className="text-gray-400">{entry.标签}</span>
                                        <span className="ml-1.5 font-mono text-amber-100">{entry.数值}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
};

// #6 藏经阁复用功法属性展示：用「学成后登记功法」的同一推导（从藏经阁条目创建功法）预览数值加成
const 藏经功法预览区: React.FC<{ book: any; sectName: string; openingConfig?: OpeningConfig }> = ({ book, sectName, openingConfig }) => {
    const 明细 = useMemo(() => 计算功法数值明细(从藏经阁条目创建功法(book, sectName, openingConfig)), [book, sectName, openingConfig]);
    const 数值条目 = [
        明细.攻击力 > 0 && { 标签: '攻击', 数值: `+${明细.攻击力}` },
        明细.防御力 > 0 && { 标签: '防御', 数值: `+${明细.防御力}` },
        明细.身法 > 0 && { 标签: '身法', 数值: `+${明细.身法}` },
        明细.气血上限 > 0 && { 标签: '气血上限', 数值: `+${明细.气血上限}` },
        明细.灵力上限 > 0 && { 标签: '灵力上限', 数值: `+${明细.灵力上限}` },
        明细.调息回复 > 0 && { 标签: '调息回复', 数值: `+${明细.调息回复}/息` },
        明细.暴击率 > 0 && { 标签: '暴击率', 数值: `+${明细.暴击率}%` },
        明细.闪避率 > 0 && { 标签: '闪避率', 数值: `+${明细.闪避率}%` },
        ...(Object.keys(明细.六维百分比).map((attr) => ({ 标签: attr, 数值: `+${明细.六维百分比[attr]}%` }))),
        ...(Object.keys(明细.六维固定).map((attr) => ({ 标签: attr, 数值: `+${明细.六维固定[attr]}` })))
    ].filter(Boolean) as Array<{ 标签: string; 数值: string }>;
    if (数值条目.length === 0) return null;
    return (
        <div className="mt-3 rounded border border-emerald-400/20 bg-emerald-950/15 px-3 py-2">
            <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-widest text-emerald-200/90">初习增益预览（第 1 重）</span>
                <span className="text-[10px] text-gray-400">学成登记后可在能力面板查看完整层级路线</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
                {数值条目.map((entry) => (
                    <span key={entry.标签} className="rounded border border-emerald-600/35 bg-emerald-950/35 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                        {entry.标签} {entry.数值}
                    </span>
                ))}
            </div>
        </div>
    );
};

const MemberAvatar: React.FC<{ member: any; socialList?: any[] }> = ({ member, socialList }) => {    const src = (() => {
        const directSrc = 提取人物头像地址(member);
        if (directSrc) return directSrc;
        if (!Array.isArray(socialList)) return '';
        const name = String(member?.姓名 || '').trim();
        if (!name) return '';
        const matchedNpc = socialList.find((npc: any) => String(npc?.姓名 || '').trim() === name);
        return matchedNpc ? 提取人物头像地址(matchedNpc) : '';
    })();
    const first = String(member?.姓名 || '人').slice(0, 1) || '人';
    return (
        <div className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg border shrink-0 overflow-hidden ${member?.性别 === '女' ? 'border-pink-900 bg-pink-900/10 text-pink-500' : 'border-blue-900 bg-blue-900/10 text-blue-500'}`}>
            {src ? <img src={src} alt={`${member?.姓名 || '成员'}头像`} className="h-full w-full object-cover object-top" /> : first}
        </div>
    );
};

const 计算下次月俸领取时间 = (sectData: 详细门派结构, env?: 环境信息结构): string => {
    const currentMatch = String(env?.时间 || '').match(/^(\d{1,6})[:/-](\d{1,2})/);
    const currentYear = currentMatch ? Number(currentMatch[1]) : 1;
    const currentMonth = currentMatch ? Number(currentMatch[2]) : 1;
    const last = String((sectData as any)?.上次俸禄月份 || '').trim();
    if (!last) return `本月可领取（当前 ${currentYear}年${currentMonth}月）`;
    const lastMatch = last.match(/^(\d{1,6})[:/-](\d{1,2})/);
    if (!lastMatch) return '待系统重新校准';
    let year = Number(lastMatch[1]);
    let month = Number(lastMatch[2]) + 1;
    if (month > 12) {
        year += 1;
        month = 1;
    }
    if (currentYear > year || (currentYear === year && currentMonth >= month)) return `本月可领取（上次领取 ${last.replace(':', '年')}月）`;
    return `${year}年${month}月初`;
};

const 读取当前年月键 = (env?: 环境信息结构): string => {
    const currentMatch = String(env?.时间 || '').match(/^(\d{1,6})[:/-](\d{1,2})/);
    const year = currentMatch ? Number(currentMatch[1]) : 1;
    const month = currentMatch ? Number(currentMatch[2]) : 1;
    return `${year}:${String(month).padStart(2, '0')}`;
};

const 本月月俸可领取 = (sectData: 详细门派结构, env?: 环境信息结构): boolean => {
    const current = 读取当前年月键(env);
    const last = String((sectData as any)?.上次俸禄月份 || '').trim();
    return !last || last !== current;
};

const 估算月俸数量 = (sectData: 详细门派结构): number => {
    const rule = sectData.月俸规则;
    if (!rule) return 0;
    const base = Number(rule.基础俸禄 || 0);
    const contributionBonus = Math.floor(Number(sectData.累计贡献 || sectData.玩家贡献 || 0) * Number(rule.贡献系数 || 0));
    const scaleBonus = Math.floor(Number(sectData.弟子总数 || 0) * Number(rule.规模系数 || 0));
    return Math.max(0, base + contributionBonus + scaleBonus);
};

const SectModal: React.FC<Props> = ({ sectData, onClose, onOpenNpc, onOpenPlayer, onLearnBook, onClaimMonthlyStipend, onExchange, onGoToSect, learnedBookIds = [], sectLocation = '未知', env, socialList, world, factionLedgers, openingConfig }) => {
    const [activeTab, setActiveTab] = useState<Tab>('hall');
    const 文案 = useMemo(() => 获取组织显示文案(sectData), [sectData]);
    const 显示职位 = (rank?: string) => 文案.rankMap[String(rank || '').trim()] || rank || '无';
    const 未加入门派 = 是否未加入组织(sectData);
    const tabs = useMemo(() => (
        未加入门派
            ? [{ id: 'hall' as Tab, label: 文案.hall }]
            : [
                { id: 'hall' as Tab, label: 文案.hall },
                { id: 'exchange' as Tab, label: 文案.exchange },
                { id: 'library' as Tab, label: 文案.library },
                { id: 'members' as Tab, label: 文案.members },
            ]
    ), [未加入门派, 文案]);

    useEffect(() => {
        if (未加入门派 && activeTab !== 'hall') {
            setActiveTab('hall');
        }
    }, [activeTab, 未加入门派]);

    const 累计贡献 = Math.max(sectData.玩家贡献 || 0, sectData.累计贡献 || 0);
    const 存档职位步骤 = 文案.rankLadder.find((item) => item.rank === 显示职位(sectData.玩家职位));
    const 贡献职位步骤 = [...文案.rankLadder].reverse().find((item) => 累计贡献 >= item.required);
    const 当前职位步骤 = 文案.isInfinite
        ? (贡献职位步骤 || 文案.rankLadder[0])
        : ([存档职位步骤, 贡献职位步骤, 文案.rankLadder[0]]
            .filter(Boolean)
            .sort((left, right) => (right?.lvl || 0) - (left?.lvl || 0))[0] || 文案.rankLadder[0]);
    const 当前职位名称 = 当前职位步骤?.rank || 显示职位(sectData.玩家职位);
    const 原始职位名称 = String(sectData.玩家职位 || '').trim();
    const 额外职务标签 = 文案.isInfinite && /队长/u.test(原始职位名称) && 当前职位名称 !== '队长'
        ? 原始职位名称.replace(/^(新人|正式队员|正式成员|资深者|骨干成员)/u, '') || '临时队长'
        : '';
    const 当前折扣 = 当前职位步骤?.discount || 0;
    const 当前折扣文本 = 当前折扣 > 0 ? `${Math.round((1 - 当前折扣) * 100)}折` : '无折扣';
    const 计算折后贡献 = (price: number) => Math.max(1, Math.ceil(price * (1 - 当前折扣)));
    const 取职位等级 = (rank?: string) => {
        const normalizedRank = 显示职位(rank);
        return 文案.rankLadder.find((item) => item.rank === normalizedRank)?.lvl ?? 职位等级排序[rank || ''] ?? 0;
    };
    const 职位可达 = (requiredRank?: string) => (当前职位步骤?.lvl || 0) >= 取职位等级(requiredRank || 文案.rankLadder[0]?.rank);
    const 月俸规则 = sectData.月俸规则;
    const 月俸可领取 = Boolean(月俸规则) && 本月月俸可领取(sectData, env);
    const 月俸数量 = 估算月俸数量(sectData);
    const 展示成员列表 = useMemo(() => 读取同门名录(sectData, { socialList, world, factionLedgers }), [sectData, socialList, world, factionLedgers]);
    const 实际轮回者人数 = 展示成员列表.length;
    const 展示人数 = 文案.isInfinite
        ? (Number(sectData.弟子总数 || 0) > 12 ? 实际轮回者人数 : Math.max(实际轮回者人数, Number(sectData.弟子总数 || 0) || 0))
        : (sectData.弟子总数 || 0);
    const 展示等级 = 文案.isInfinite
        ? (展示人数 >= 9 ? '精英轮回队' : 展示人数 >= 5 ? '稳定轮回队' : 展示人数 >= 3 ? '新人轮回队' : '临时轮回小队')
        : (sectData.门派等级 || '待评定');
    const 展示规模 = 文案.isInfinite
        ? (展示人数 >= 9 ? '大型轮回队' : 展示人数 >= 5 ? '标准小队' : 展示人数 >= 3 ? '小型轮回小队' : '双人小队')
        : (sectData.门派规模 || '待记录');
    const 显示资料名 = (name?: string) => {
        const raw = String(name || '').trim();
        if (!raw || !文案.isInfinite && 文案.library === '藏经阁') return raw;
        const orgName = String(sectData.名称 || '').trim();
        const candidates = [
            orgName,
            orgName.replace(/(轮回小队|主神小队|队伍房间|团战小队|临时同盟|公司|项目组|事务所|社区中心|门店|合作团队|营地|避难所|车队|安全点|哨站|救援站)$/u, '')
        ].filter(Boolean);
        for (const prefix of candidates) {
            if (raw.startsWith(prefix) && raw.length > prefix.length + 1) {
                return raw.slice(prefix.length);
            }
        }
        return raw;
    };

    return (
        <div className="sect-modal-body fixed inset-0 bg-black/90 backdrop-blur-sm z-[200] hidden md:flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-ink-black/95 border border-wuxia-gold/30 w-full max-w-6xl h-[700px] flex flex-col shadow-[0_0_80px_rgba(0,0,0,0.9)] relative overflow-hidden rounded-2xl">
                
                {/* --- Header --- */}
                <div className="h-20 shrink-0 border-b border-gray-800/50 bg-black/40 flex items-center justify-between px-8 relative z-50">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-wuxia-gold/10 border border-wuxia-gold/50 rounded-full flex items-center justify-center text-2xl font-serif font-bold text-wuxia-gold shadow-[0_0_15px_rgba(230,200,110,0.2)]">
                            {sectData.名称[0]}
                        </div>
                        <div>
                            <h3 className="text-wuxia-gold font-serif font-bold text-2xl tracking-[0.2em]">{sectData.名称}</h3>
                            <div className="flex gap-4 text-xs text-gray-500 font-mono mt-1">
                                <span>资金: <span className="text-gray-300">{sectData.门派资金}</span></span>
                                <span>物资: <span className="text-gray-300">{sectData.门派物资}</span></span>
                                <span>建设: <span className="text-gray-300">{sectData.建设度}</span></span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-6">
                        <div className="text-right">
                            <div className="text-xs text-gray-500 uppercase tracking-widest">身份</div>
                            <div className="text-wuxia-cyan font-bold font-serif text-lg">
                                {当前职位名称}{额外职务标签 ? ` · ${额外职务标签}` : ''}
                            </div>
                        </div>
                        <div className="text-right border-l border-gray-700 pl-6">
                            <div className="text-xs text-gray-500 uppercase tracking-widest">{文案.contribution}</div>
                            <div className="text-wuxia-gold font-bold font-mono text-xl">{sectData.玩家贡献}</div>
                        </div>
                        <button 
                            onClick={onClose}
                            className="w-8 h-8 flex items-center justify-center rounded-full bg-black/50 border border-gray-700 text-gray-400 hover:text-wuxia-red hover:border-wuxia-red transition-all ml-4"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* --- Main Content --- */}
                <div className="flex-1 flex overflow-hidden">
                    
                    {/* Sidebar Navigation */}
                    <div className="w-64 bg-black/20 border-r border-gray-800/50 flex flex-col py-6 gap-2">
                        {tabs.map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as Tab)}
                                className={`px-8 py-4 text-left font-serif font-bold tracking-widest transition-all text-sm ${
                                    activeTab === tab.id 
                                    ? 'text-wuxia-gold bg-wuxia-gold/5 border-l-4 border-wuxia-gold' 
                                    : 'text-gray-500 hover:text-gray-300 hover:bg-white/5 border-l-4 border-transparent'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Content Area */}
                    <div className="flex-1 bg-ink-wash/5 relative overflow-y-auto custom-scrollbar p-8">
                        
                        {/* --- HALL (Overview) --- */}
                        {activeTab === 'hall' && (
                            <div className="max-w-4xl mx-auto space-y-8 animate-slide-in">
                                {未加入门派 ? (
                                    <div className="bg-black/30 border border-gray-700 p-8 rounded-lg relative overflow-hidden">
                                        <div className="absolute top-0 right-0 p-4 opacity-10 text-[120px] font-serif leading-none pointer-events-none">散</div>
                                        <h4 className="text-wuxia-gold font-bold text-lg mb-4 flex items-center gap-2">
                                            <span className="w-1 h-6 bg-wuxia-gold"></span>
                                            尚未加入组织
                                        </h4>
                                        <p className="text-gray-300 font-serif leading-loose text-lg indent-8">
                                            当前仍是自由行动者，暂无晋升、贡献、{文案.library}、{文案.exchange}和{文案.members}。加入组织后，这里才会显示对应事务。
                                        </p>
                                    </div>
                                ) : (
                                <>
                                <div className="bg-black/30 border border-gray-700 p-8 rounded-lg relative overflow-hidden">
                                    <div className="absolute top-0 right-0 p-4 opacity-10 text-[120px] font-serif leading-none pointer-events-none">宗</div>
                                    <h4 className="text-wuxia-gold font-bold text-lg mb-4 flex items-center gap-2">
                                        <span className="w-1 h-6 bg-wuxia-gold"></span>
                                        {文案.principle}
                                    </h4>
                                    <p className="text-gray-300 font-serif leading-loose text-lg indent-8">
                                        "{sectData.简介}"
                                    </p>
                                    <div className="mt-6 flex flex-wrap gap-4">
                                        {sectData.门规.map((rule, i) => (
                                            <span key={i} className="text-xs bg-red-950/30 text-red-300 border border-red-900/50 px-3 py-1 rounded">
                                                {文案.rules}{i+1}: {rule}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                     <div className="bg-black/30 border border-gray-700 p-6 rounded-lg md:col-span-2">
                                        <h4 className="text-gray-100 font-bold text-sm uppercase tracking-widest mb-4">{文案.rankPath}</h4>
                                        <PromotionPyramid
                                            ladder={文案.rankLadder}
                                            members={展示成员列表}
                                            规范化={显示职位}
                                            当前职级={显示职位(sectData.玩家职位)}
                                            标题="同门晋升之路"
                                        />
                                        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3 relative">
                                            {文案.rankLadder.map(({ rank, lvl, required, perks }) => {
                                                const currentLvl = 当前职位步骤?.lvl || 0;
                                                const isCurrent = rank === 当前职位名称;
                                                const isPassed = lvl < currentLvl;
                                                const contributionReady = 累计贡献 >= required;

                                                if (lvl > currentLvl + 2 || lvl < currentLvl - 1) return null;

                                                return (
                                                    <div key={rank} className={`flex items-center gap-4 ${isCurrent ? 'opacity-100' : contributionReady ? 'opacity-85' : 'opacity-60'}`}>
                                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs border ${
                                                            isCurrent ? 'bg-wuxia-gold text-black border-wuxia-gold' : 
                                                            isPassed ? 'bg-gray-700 text-gray-100 border-gray-600' : contributionReady ? 'border-emerald-400 text-emerald-100' : 'border-gray-600 text-gray-200'
                                                        }`}>
                                                            {lvl}
                                                        </div>
                                                        <div className="flex-1">
                                                            <div className={`font-bold ${isCurrent ? 'text-wuxia-gold' : 'text-gray-100'}`}>{显示职位(rank)}</div>
                                                            <div className="mt-1 text-xs text-gray-200">累计贡献 {累计贡献} / {required}</div>
                                                            <div className="mt-1 text-[11px] text-gray-400">
                                                                {perks.join(' · ') || '暂无特权'}
                                                            </div>
                                                        </div>
                                                        {isCurrent && <span className="text-xs text-wuxia-gold border border-wuxia-gold px-2 rounded">当前</span>}
                                                        {!isCurrent && contributionReady && <span className="text-xs text-emerald-200 border border-emerald-400/50 px-2 rounded">贡献达标</span>}
                                                    </div>
                                                 )
                                      })}

                                  </div>
                                     </div>
                                     <div className="bg-black/30 border border-gray-700 p-6 rounded-lg md:col-span-2">
                                          <h4 className="text-gray-100 font-bold text-sm uppercase tracking-widest mb-4">{文案.contribution}总览</h4>
                                         <div className="grid grid-cols-2 gap-3 text-sm">
                                             <div className="rounded border border-wuxia-gold/20 bg-wuxia-gold/5 p-4">
                                                 <div className="text-gray-200">可用贡献</div>
                                                 <div className="mt-2 text-2xl font-mono font-bold text-wuxia-gold">{sectData.玩家贡献}</div>
                                             </div>
                                             <div className="rounded border border-emerald-400/20 bg-emerald-950/20 p-4">
                                                 <div className="text-gray-200">累计贡献</div>
                                                 <div className="mt-2 text-2xl font-mono font-bold text-emerald-200">{累计贡献}</div>
                                             </div>
                                         </div>
                                          <p className="mt-4 text-sm leading-6 text-gray-200">{文案.spendHint}</p>
                                          <div className="mt-4 rounded border border-wuxia-gold/20 bg-black/25 p-3">
                                             <div className="text-xs tracking-widest text-wuxia-gold/70">当前身份特权</div>
                                             <div className="mt-2 text-sm text-gray-100">{当前职位名称} · {文案.exchange}{当前折扣文本}</div>
                                             <div className="mt-2 flex flex-wrap gap-2">
                                                 {(当前职位步骤?.perks || ['基础事务']).map(item => (
                                                     <span key={item} className="rounded border border-white/10 bg-black/30 px-2 py-1 text-xs text-gray-200">{文案.rankMap[item] || item}</span>
                                                 ))}
                                              </div>
                                          </div>
                                      </div>
                                      <div className="bg-black/30 border border-gray-700 p-6 rounded-lg md:col-span-2">
                                          <h4 className="text-gray-100 font-bold text-sm uppercase tracking-widest mb-4">{文案.organizationPower}</h4>
                                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                                              <div className="rounded border border-cyan-400/20 bg-cyan-950/15 p-3">
                                                  <div className="text-gray-300">等级</div>
                                                  <div className="mt-1 font-serif text-cyan-100">{展示等级}</div>
                                              </div>
                                              <div className="rounded border border-white/10 bg-black/25 p-3">
                                                  <div className="text-gray-300">规模</div>
                                                  <div className="mt-1 text-gray-100">{展示规模}</div>
                                              </div>
                                              <div className="rounded border border-white/10 bg-black/25 p-3">
                                                  <div className="text-gray-300">{文案.memberCount}</div>
                                                  <div className="mt-1 font-mono text-gray-100">{展示人数}</div>
                                              </div>
                                              <div className="rounded border border-wuxia-gold/20 bg-wuxia-gold/5 p-3">
                                                  <div className="text-gray-300">财富</div>
                                                  <div className="mt-1 text-wuxia-gold">{sectData.财富评级 || '待评估'}</div>
                                              </div>
                                          </div>
                                          {月俸规则 && (
                                               <div className="mt-4 rounded border border-emerald-400/20 bg-emerald-950/15 p-3 text-sm text-emerald-100">
                                                   {文案.stipend}：基础 {月俸规则.基础俸禄}，贡献系数 {月俸规则.贡献系数}，规模系数 {月俸规则.规模系数}。{月俸规则.发放说明}
                                                   <div className="mt-1 text-emerald-200">{文案.nextStipend}：{计算下次月俸领取时间(sectData, env)}</div>
                                                   <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                                       <span className="text-xs text-emerald-100/80">
                                                           {文案.expectedStipend}：{月俸数量}
                                                           {sectLocation !== '门内' && <span className="ml-2 text-amber-300/90">（需在{sectData.名称}内领取）</span>}
                                                       </span>
                                                       <div className="flex items-center gap-2">
                                                           {sectLocation !== '门内' && onGoToSect && (
                                                               <button
                                                                   type="button"
                                                                   onClick={onGoToSect}
                                                                   className="rounded border border-wuxia-gold/50 bg-wuxia-gold/15 px-3 py-1.5 text-xs font-bold text-wuxia-gold hover:bg-wuxia-gold/25 transition-colors"
                                                               >
                                                                   前往门派
                                                               </button>
                                                           )}
                                                           <button
                                                               type="button"
                                                               disabled={!月俸可领取 || sectLocation !== '门内' || !onClaimMonthlyStipend}
                                                               onClick={onClaimMonthlyStipend}
                                                               className={`rounded px-3 py-1.5 text-xs font-bold transition-colors ${
                                                                   月俸可领取 && sectLocation === '门内' && onClaimMonthlyStipend
                                                                       ? 'border border-emerald-300/60 bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/25'
                                                                       : 'cursor-not-allowed border border-gray-700 bg-black/30 text-gray-500'
                                                               }`}
                                                           >
                                                               {!月俸可领取 ? 文案.claimedStipend : sectLocation !== '门内' ? '需在门内领取' : 文案.claimStipend}
                                                           </button>
                                                       </div>
                                                   </div>
                                               </div>
                                           )}
                                      </div>
                                 </div>
                                </>
                                )}
                            </div>
                        )}

                        {/* --- EXCHANGE --- */}
                        {(activeTab === 'library' || activeTab === 'exchange') && (
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm text-gray-300">{门派位置文案(sectLocation, sectData.名称)}</p>
                                {sectLocation !== '门内' && onGoToSect && (
                                    <button
                                        type="button"
                                        onClick={onGoToSect}
                                        className="rounded border border-wuxia-gold/50 bg-wuxia-gold/15 px-3 py-1 text-xs font-bold text-wuxia-gold hover:bg-wuxia-gold/25 transition-colors"
                                    >
                                        前往门派
                                    </button>
                                )}
                            </div>
                        )}
                        {activeTab === 'exchange' && (
                             <div className="space-y-5 animate-slide-in">
                                 <div className="rounded-lg border border-wuxia-gold/20 bg-wuxia-gold/5 p-4">
                                     <div className="text-lg font-bold text-wuxia-gold">{文案.exchange}</div>
                                     <p className="mt-2 text-sm leading-6 text-gray-300">{文案.exchangeHint}</p>
                                 </div>
                                 <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
                                      {(() => {
                                          const seen = new Set<string>();
                                          return sectData.兑换列表.filter((good: any) => {
                                              const key = String(good?.物品名称 || '').trim();
                                              if (!key) return false;
                                              if (seen.has(key)) return false;
                                              seen.add(key);
                                              return true;
                                          }).map(good => {
                                         const discountedPrice = 计算折后贡献(good.兑换价格);
                                         const canExchange = 职位可达(good.要求职位) && sectData.玩家贡献 >= discountedPrice && good.库存 > 0;
                                         const 品质文本 = String(good?.品质 || '').trim();
                                         return (
                                             <div key={good.id} className="bg-black/40 border border-gray-700 p-4 rounded-lg flex flex-col gap-3 group hover:border-wuxia-gold/50 transition-colors">
                                                 <div className="flex justify-between items-start">
                                                     <div className={`font-bold text-gray-100 ${品质文本 ? getRarityNameClass(品质文本) : ''}`}>{去除展示引用括号(good.物品名称)}</div>
                                                     <span className="text-xs bg-gray-800 text-gray-100 px-1.5 py-0.5 rounded">{good.类型}</span>
                                                 </div>
                                                 <兑换物品属性区 good={good} />
                                                 <div className="text-sm text-gray-200">
                                                     要求: <span className="text-gray-100">{显示职位(good.要求职位)}</span>
                                                 </div>
                                                 <div className="mt-auto pt-2 border-t border-gray-800 flex justify-between items-center">
                                                     <div className="text-wuxia-gold font-mono font-bold">
                                                         {discountedPrice} 贡献
                                                         {discountedPrice !== good.兑换价格 && (
                                                             <span className="ml-2 text-xs text-gray-400 line-through">{good.兑换价格}</span>
                                                         )}
                                                     </div>
                                                     <div className="text-xs text-gray-200">库存: {good.库存}</div>
                                                 </div>
                                                 {当前折扣 > 0 && <div className="text-[11px] text-emerald-300">身份折扣：{当前折扣文本}</div>}
                                                  <button
                                                      disabled={!canExchange}
                                                      onClick={() => { if (canExchange && onExchange) onExchange(good.id, discountedPrice); }}
                                                      className={`rounded px-3 py-2 text-sm font-bold transition-colors ${canExchange ? 'border border-wuxia-gold bg-wuxia-gold/15 text-wuxia-gold hover:bg-wuxia-gold hover:text-black' : 'border border-gray-700 bg-gray-900 text-gray-300 cursor-not-allowed'}`}
                                                  >
                                                     {canExchange ? '可兑换' : !职位可达(good.要求职位) ? '身份不足' : '贡献不足'}
                                                 </button>
                                              </div>
                                                  );
                                      });
                                      })()}

                                   </div>
                             </div>
                        )}

                        {/* --- LIBRARY --- */}
                        {activeTab === 'library' && (
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-5 animate-slide-in">
                                 {(sectData.藏经阁列表 || []).map(book => {
                                     const canRead = 职位可达(book.要求职位) && 累计贡献 >= book.要求累计贡献;
                                     const alreadyLearned = learnedBookIds.includes(book.id);
                                     const canLearn = sectLocation === '门内' && canRead && !alreadyLearned;
                                     return (
                                         <div key={book.id} className="bg-black/40 border border-gray-700 p-5 rounded-lg transition-colors hover:border-wuxia-gold/50">
                                             <div className="flex items-start justify-between gap-4">
                                                 <div>
                                                     <div className="text-lg font-bold text-gray-100">{显示资料名(book.名称)}</div>
                                                     <div className="mt-2 flex gap-2 text-xs">
                                                         <span className="rounded border border-wuxia-gold/30 px-2 py-0.5 text-wuxia-gold">{book.类型}</span>
                                                         <span className="rounded border border-white/15 px-2 py-0.5 text-gray-200">{book.品阶}</span>
                                                     </div>
                                                 </div>
                                                  <span className={`rounded border px-2 py-1 text-xs ${alreadyLearned ? 'border-gray-600 text-gray-300' : canRead ? 'border-emerald-400/50 text-emerald-200' : 'border-gray-700 text-gray-300'}`}>
                                                      {alreadyLearned ? 文案.learnedAction : sectLocation !== '门内' ? '需到场' : canRead ? 文案.canLearn : !职位可达(book.要求职位) ? '身份未足' : '贡献未足'}
                                                  </span>
                                             </div>
                                             <p className="mt-4 text-sm leading-6 text-gray-300">{book.简介}</p>
                                             <藏经功法预览区 book={book} sectName={sectData.名称} openingConfig={openingConfig} />
                                              <div className="mt-4 grid grid-cols-2 gap-2 text-sm text-gray-300">
                                                  <div className="rounded border border-white/10 bg-black/20 px-3 py-2">职位 {显示职位(book.要求职位)}</div>
                                                  <div className="rounded border border-white/10 bg-black/20 px-3 py-2">累计贡献 {book.要求累计贡献}</div>
                                              </div>
                                               <button
                                                   type="button"
                                                   disabled={!canLearn}
                                                   onClick={() => onLearnBook?.(book)}
                                                   className={`mt-4 w-full rounded px-3 py-2 text-sm font-bold transition-colors ${canLearn ? 'border border-wuxia-gold bg-wuxia-gold/15 text-wuxia-gold hover:bg-wuxia-gold hover:text-black' : 'border border-gray-700 bg-gray-900 text-gray-400 cursor-not-allowed'}`}
                                               >
                                                  {alreadyLearned ? 文案.learnedAction : sectLocation === '门内' ? 文案.learnAction : `到场后${文案.learnAction}`}
                                              </button>
                                          </div>
                                      );
                                 })}
                             </div>
                        )}

                        {/* --- MEMBERS --- */}
                        {activeTab === 'members' && (
                            <div className="space-y-4 animate-slide-in">
                                {展示成员列表.every(是主角成员) && (
                                    <p className="text-sm text-gray-300 [html[data-theme=day]_&]:text-stone-700">
                                        {展示成员列表.length ? '名录只收录已知成员，目前仅登记了主角。' : '名录只收录已知成员，目前还没有登记记录。'}
                                    </p>
                                )}
                                {展示成员列表.map(mem => {
                                    const isPlayer = 是主角成员(mem);
                                    return (
                                    <button
                                        key={mem.id}
                                        type="button"
                                        disabled={!isPlayer && mem.有社交档案 === false}
                                        onClick={() => (isPlayer ? onOpenPlayer?.() : onOpenNpc?.(mem))}
                                        className={`w-full text-left p-4 rounded-lg flex flex-col gap-3 relative overflow-hidden group transition-colors ${
                                            isPlayer
                                                ? 'bg-wuxia-gold/10 border-2 border-wuxia-gold/50 hover:bg-wuxia-gold/20'
                                                : 'bg-black/40 border border-gray-700 hover:bg-black/60 hover:border-wuxia-gold/40'
                                        }`}
                                    >
                                        <div className="flex items-start gap-4 z-10">
                                            <MemberAvatar member={mem} socialList={socialList} />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`font-bold text-lg ${isPlayer ? 'text-wuxia-gold' : 'text-gray-200'}`}>{mem.姓名}</span>
                                                    {isPlayer && <span className="shrink-0 rounded-full bg-wuxia-gold px-2 py-0.5 text-[10px] font-bold text-black [html[data-theme=day]_&]:bg-amber-100 [html[data-theme=day]_&]:text-amber-900">我（主角）</span>}
                                                    <span className="text-xs text-wuxia-gold font-bold bg-wuxia-gold/10 px-2 py-0.5 rounded border border-wuxia-gold/20">{mem.身份}</span>
                                                </div>
                                                <div className="text-xs text-gray-300 flex gap-3 mb-2">
                                                    <span>{mem.性别}</span>
                                                    <span>{mem.年龄 != null ? mem.年龄 + '岁' : ''}</span>
                                                    <span className="text-wuxia-cyan">{mem.境界}</span>
                                                </div>
                                                {(mem.外貌 || mem.体态 || mem.性格) && (
                                                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                                                        {mem.外貌 && <span className="rounded border border-slate-600/50 bg-slate-800/40 px-1.5 py-0.5 text-slate-300">长相：{mem.外貌}</span>}
                                                        {mem.体态 && <span className="rounded border border-slate-600/50 bg-slate-800/40 px-1.5 py-0.5 text-slate-300">体态：{mem.体态}</span>}
                                                        {mem.性格 && <span className="rounded border border-slate-600/50 bg-slate-800/40 px-1.5 py-0.5 text-slate-300">性情：{mem.性格}</span>}
                                                    </div>
                                                )}
                                                <p className={`text-sm font-serif border-t border-gray-800/50 pt-2 ${mem.简介 ? 'text-gray-200' : 'text-gray-600 italic'}`}>
                                                    "{mem.简介 || '暂无详细档案'}"
                                                </p>
                                            </div>
                                        </div>
                                    </button>
                                    );
                                })}
                            </div>
                        )}

                    </div>
                </div>
            </div>
        </div>
    );
};

export default SectModal;
