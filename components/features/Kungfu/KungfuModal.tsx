import React, { useEffect, useMemo, useState } from 'react';
import { 功法结构 } from '../../../models/kungfu';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import { IconLock, IconScroll, IconSparkles, IconYinYang } from '../../ui/Icons';
import { 获取题材界面文案 } from '../../../utils/resourceLabels';
import { 格式化能力类别 } from '../../../utils/abilityCategoryLabels';
import type { ModeRuntimeProfile, 题材模式类型 } from '../../../models/system';
import type { 角色数据结构 } from '../../../types';
import {
    规范化功法装配,
    查询功法已装配槽位,
    判定功法适用槽位,
    装配功法到槽位,
    卸下功法槽位,
    一键最优装配功法,
    计算功法数值明细,
    计算角色战斗面板属性,
    获取功法数值悬浮说明,
    研习功法一步,
    突破功法重数,
    功法槽位上限,
    纠正功法标准类型,
    规范化功法传承来源,
    规范化功法境界要求,
    构建功法法门参数视图,
    构建功法全层级路线图
} from '../../../utils/cultivationSystem';
import { 取题材专属功法类型 } from '../../../hooks/useGame/stateTransforms';

interface Props {
    skills: 功法结构[];
    character?: 角色数据结构 | null;
    onUpdateCharacter?: (next: 角色数据结构, message?: string) => void;
    onClose: () => void;
    topicMode?: string;
    runtimeProfile?: ModeRuntimeProfile | null;
}

const 获取功法文案 = (topicMode?: string, runtimeProfile?: ModeRuntimeProfile | null) => {
    const labels = 获取题材界面文案(topicMode as 题材模式类型 | undefined, runtimeProfile).标题;
    return {
        title: labels.能力,
        subtitle: labels.能力副题,
        all: labels.能力全部,
        empty: labels.能力空状态,
        detailHintTitle: labels.能力详情提示标题,
        detailHint: labels.能力详情提示,
        source: labels.能力来源,
        fallbackSource: labels.能力默认来源,
        descriptionFallback: labels.能力描述兜底,
        masteryTitle: labels.能力熟练标题,
        levelText: labels.能力当前等级,
        levelUnit: labels.能力等级单位,
        masteryLabel: labels.能力熟练标签,
        limit: labels.能力门槛,
        limitFallback: labels.能力门槛兜底,
        breakthrough: labels.能力提升条件,
        breakthroughFallback: labels.能力提升兜底,
        truth: labels.能力参数标题,
        category: labels.能力类别,
        maxed: labels.能力圆满,
        baseValue: labels.能力基础数值,
        bonusValue: labels.能力加成数值,
        energyFactor: labels.能力能量系数,
        castTime: labels.能力施展耗时,
        cooldown: labels.能力冷却时间,
        cost: labels.能力消耗,
        range: labels.能力范围,
        effects: labels.能力附带效果,
        passive: labels.能力被动修正,
        stages: labels.能力层级总纲,
        stageFormat: labels.能力层级格式,
        special: labels.能力特效标题,
        unlockUnit: labels.能力解锁单位,
        masteryDirection: labels.能力大成方向
    };
};

const KungfuModal: React.FC<Props> = ({ skills, character, onUpdateCharacter, onClose, topicMode, runtimeProfile }) => {
    const 文案 = 获取功法文案(topicMode, runtimeProfile);
    const isXianxiaTopic = /仙侠|玄幻|修仙/u.test(String(topicMode || runtimeProfile?.identity?.baseMode || ''));
    const safeSkills = useMemo(() => (
        (Array.isArray(skills) ? skills : []).map((s) => {
            const inferXianxia = isXianxiaTopic
                || /灵|仙|真宫|剑宗|引气|炼气|筑基|法诀|术法|神通|遁法/u.test(`${s.名称 || ''} ${s.来源 || ''} ${s.消耗类型 || ''} ${s.类型 || ''}`);
            // 题材专属能力类型（西幻「魔法」、现代「医疗」等）原样保留，不能被武学纠正规则改成「外功」
            const genreType = 取题材专属功法类型(s.类型, { 题材: topicMode as 题材模式类型 | undefined, runtimeProfile });
            const rawCorrected = genreType ?? 纠正功法标准类型(s.名称, s.类型, inferXianxia);
            // 同题材下收束同义门类，避免右上角筛选同时出现「内功」和「法诀」两个重复的心法标签
            const correctedType = genreType ?? (inferXianxia
                ? (rawCorrected === '内功' ? '法诀' : rawCorrected === '轻功' ? '遁法' : rawCorrected)
                : (rawCorrected === '法诀' ? '内功' : rawCorrected === '遁法' ? '轻功' : rawCorrected));
            return {
                ...s,
                类型: correctedType,
                来源: 规范化功法传承来源(s.来源),
                境界限制: 规范化功法境界要求(s.境界限制, s.品质, inferXianxia)
            };
        })
    ), [skills, isXianxiaTopic, topicMode, runtimeProfile]);
    const [selectedId, setSelectedId] = useState<string | null>(
        safeSkills.length > 0 ? safeSkills[0].ID : null
    );
    const [actionFeedback, setActionFeedback] = useState<string>('');
    const [inspectedStageLevel, setInspectedStageLevel] = useState<number | null>(null);
    const slots = useMemo(
        () => 规范化功法装配(safeSkills, character?.功法装配, {
            禁止自动补装: character?.功法装配手动管理 === true
        }),
        [safeSkills, character?.功法装配, character?.功法装配手动管理]
    );
    const totalPanel = useMemo(
        () => (character ? 计算角色战斗面板属性({ ...character, 功法列表: safeSkills, 功法装配: slots }) : null),
        [character, safeSkills, slots]
    );

    useEffect(() => {
        if (!selectedId || !safeSkills.some((s) => s.ID === selectedId)) {
            setSelectedId(safeSkills.length > 0 ? safeSkills[0].ID : null);
        }
    }, [selectedId, safeSkills]);

    const currentSkill = useMemo(
        () => safeSkills.find((s) => s.ID === selectedId) || null,
        [safeSkills, selectedId]
    );

    useEffect(() => {
        setInspectedStageLevel(null);
    }, [currentSkill?.ID, currentSkill?.当前重数]);

    const StatBox: React.FC<{ label: string; value: string | number; sub?: string; icon?: React.ReactNode; tooltip?: string }> = ({ label, value, sub, icon, tooltip }) => (
        <div
            title={tooltip}
            className={`bg-gradient-to-br from-black/60 to-black/30 border border-wuxia-gold/10 p-3 rounded-xl flex flex-col items-center justify-center min-w-[90px] shadow-inner hover:border-wuxia-gold/30 transition-colors group ${tooltip ? 'cursor-help' : ''}`}
        >
            <div className="flex items-center gap-1.5 mb-1.5">
                {icon && <span className="text-wuxia-gold/50 opacity-70 group-hover:opacity-100 transition-opacity">{icon}</span>}
                <span className="text-[10px] text-gray-500 uppercase tracking-widest font-serif">{label}</span>
                {tooltip && <span className="text-[9px] text-wuxia-gold/60 border border-wuxia-gold/30 rounded-full w-3.5 h-3.5 inline-flex items-center justify-center">?</span>}
            </div>
            <span className="font-mono text-xl text-wuxia-gold font-bold drop-shadow-[0_0_5px_rgba(212,175,55,0.3)]">{value}</span>
            {sub && <span className="text-[9px] text-gray-400 mt-1 bg-black/40 px-2 py-0.5 rounded-full border border-gray-800">{sub}</span>}
        </div>
    );

    const categories = useMemo(() => {
        const cats = new Set(safeSkills.map(s => s.类型));
        return Array.from(cats);
    }, [safeSkills]);

    const [activeFilter, setActiveFilter] = useState<string>('全部');

    const filteredSkills = useMemo(() => {
        if (activeFilter === '全部') return safeSkills;
        return safeSkills.filter(s => s.类型 === activeFilter);
    }, [safeSkills, activeFilter]);

    return (
        <div className="fixed inset-0 bg-black/95 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-ink-black/95 w-full max-w-7xl max-h-[90vh] h-[90vh] flex flex-col rounded-2xl border border-wuxia-gold/20 shadow-[0_0_80px_rgba(0,0,0,0.9)] shadow-wuxia-gold/10 relative overflow-hidden">
                
                {/* 装饰类背景层 */}
                <div className="absolute inset-0 z-0 pointer-events-none">
                    <div className="absolute inset-0 bg-[url('/assets/images/ui/paper-texture.png')] opacity-5 mix-blend-overlay"></div>
                    <div className="absolute inset-0 bg-gradient-to-br from-wuxia-gold/5 via-transparent to-black"></div>
                </div>

                {/* 顶栏 */}
                <div className="h-14 shrink-0 border-b border-wuxia-gold/10 bg-gradient-to-r from-black/80 to-black/40 flex items-center justify-between px-6 relative z-50">
                    <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-sm rotate-45 bg-wuxia-gold animate-pulse shadow-[0_0_10px_rgba(212,175,55,0.8)]"></div>
                        <h3 className="text-wuxia-gold font-serif font-bold text-xl tracking-[0.4em] drop-shadow-md">
                            {文案.title}
                            <span className="text-[10px] text-wuxia-gold/50 ml-2 font-mono tracking-widest border border-wuxia-gold/20 px-2 py-0.5 rounded-full">{文案.subtitle}</span>
                        </h3>
                    </div>

                    <div className="flex items-center gap-4">
                        <div className="flex flex-wrap bg-black/50 rounded-lg p-1 border border-gray-800 gap-1" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                            <button
                                onClick={() => setActiveFilter('全部')}
                                className={`px-4 py-1.5 text-xs rounded transition-all font-serif tracking-widest ${activeFilter === '全部' ? 'bg-wuxia-gold/20 text-wuxia-gold shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                            >
                                {文案.all}
                            </button>
                            {categories.map(cat => (
                                <button
                                    key={cat}
                                    onClick={() => setActiveFilter(cat)}
                                    className={`px-4 py-1.5 text-xs rounded transition-all font-serif tracking-widest ${activeFilter === cat ? 'bg-wuxia-gold/20 text-wuxia-gold shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}
                                >
                                    {格式化能力类别(cat, topicMode as 题材模式类型 | undefined, runtimeProfile)}
                                </button>
                            ))}
                        </div>
                        <button
                            onClick={onClose}
                            className="w-8 h-8 flex items-center justify-center rounded-full bg-black/50 border border-gray-700 text-gray-400 hover:text-red-400 hover:border-red-400 hover:bg-red-400/10 transition-all hover:rotate-90"
                            title="合卷"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>

                <div className="flex-1 flex overflow-hidden relative z-10">
                    {/* 左侧：秘籍列表与功法槽位 */}
                    <div className="w-[320px] shrink-0 border-r border-wuxia-gold/10 bg-black/40 backdrop-blur-sm flex flex-col relative overflow-hidden">
                        <div className="p-3 border-b border-wuxia-gold/15 bg-black/50 space-y-2">
                            <div className="text-[11px] font-serif text-wuxia-gold/80 tracking-widest flex items-center justify-between">
                                <span>功法槽位装配</span>
                                {totalPanel && (
                                    <span className="font-mono text-[10px] text-emerald-400">
                                        攻+{totalPanel.拆解.功法攻击} 防+{totalPanel.拆解.功法防御} 敏+{Math.max(0, totalPanel.身法 - Math.round(totalPanel.有效六维.敏捷 * 1.5 + Math.max(1, Number(character?.境界层级) || 1) * 3))} 灵+{totalPanel.灵力加成}
                                    </span>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-serif">
                                <div className="rounded border border-wuxia-gold/15 bg-black/50 px-2 py-1 text-gray-300 flex justify-between">
                                    <span>主修心法</span>
                                    <span className="font-mono text-wuxia-gold">{slots.主修心法 ? 1 : 0}/{功法槽位上限.主修心法}</span>
                                </div>
                                <div className="rounded border border-wuxia-gold/15 bg-black/50 px-2 py-1 text-gray-300 flex justify-between">
                                    <span>辅修心法</span>
                                    <span className="font-mono text-wuxia-gold">{slots.辅修心法.length}/{功法槽位上限.辅修心法}</span>
                                </div>
                                <div className="rounded border border-wuxia-gold/15 bg-black/50 px-2 py-1 text-gray-300 flex justify-between">
                                    <span>外功招式</span>
                                    <span className="font-mono text-wuxia-gold">{slots.外功招式.length}/{功法槽位上限.外功招式}</span>
                                </div>
                                <div className="rounded border border-wuxia-gold/15 bg-black/50 px-2 py-1 text-gray-300 flex justify-between">
                                    <span>身法遁法</span>
                                    <span className="font-mono text-wuxia-gold">{slots.身法遁法 ? 1 : 0}/{功法槽位上限.身法遁法}</span>
                                </div>
                            </div>
                            {/* 一键最优装配作用于全部槽位，放在槽位总览里，而不是某一门功法的详情里 */}
                            {character && onUpdateCharacter && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const res = 一键最优装配功法(safeSkills, slots);
                                        setActionFeedback(res.message);
                                        onUpdateCharacter({ ...character, 功法装配: res.slots, 功法装配手动管理: true }, res.message);
                                    }}
                                    className="w-full rounded border border-sky-500/40 bg-sky-950/40 px-3 py-1.5 text-xs font-serif text-sky-200 hover:bg-sky-900/50 [html[data-theme='day']_&]:border-sky-500/60 [html[data-theme='day']_&]:bg-sky-50 [html[data-theme='day']_&]:text-sky-900"
                                >
                                    一键最优装配
                                </button>
                            )}
                            {!currentSkill && actionFeedback && (
                                <div className="text-xs font-serif text-wuxia-cyan px-1">{actionFeedback}</div>
                            )}
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                            {filteredSkills.map((skill) => {
                                const isSelected = selectedId === skill.ID;
                                const qStyles = getRarityStyles(skill.品质);
                                const expMax = Math.max(skill.升级经验 || 0, 1);
                                const progress = Math.min((skill.当前熟练度 / expMax) * 100, 100);
                                const isMaxed = skill.当前重数 >= (skill.最高重数 || 10);
                                const equippedSlot = 查询功法已装配槽位(slots, skill);

                                return (
                                    <button
                                        key={skill.ID}
                                        onClick={() => setSelectedId(skill.ID)}
                                        className={`w-full text-left p-4 rounded-xl transition-all relative group overflow-hidden border flex flex-col gap-2 ${
                                            isSelected
                                                ? `bg-gradient-to-br ${qStyles.bg} bg-opacity-10 border-wuxia-gold/40 shadow-[0_0_15px_rgba(212,175,55,0.1)]`
                                                : 'border-wuxia-gold/5 bg-black/40 hover:border-wuxia-gold/20 hover:bg-white/5'
                                        }`}
                                    >
                                        {isSelected && <div className="absolute left-0 top-0 bottom-0 w-1 bg-wuxia-gold shadow-[0_0_10px_rgba(212,175,55,0.8)]"></div>}
                                        
                                        <div className="flex justify-between items-start w-full relative z-10">
                                            <div className="flex-1 min-w-0 pr-2">
                                                <div className={`font-serif text-lg truncate drop-shadow-sm ${getRarityNameClass(skill.品质)} ${isSelected ? 'font-bold' : ''}`}>
                                                    {skill.名称}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1">
                                                    <span className={`text-[10px] px-1.5 py-0.5 border rounded-sm font-serif tracking-widest shadow-inner bg-black/60 ${qStyles.text} ${qStyles.border}`}>
                                                        {skill.品质}
                                                    </span>
                                                    <span className="text-[10px] text-gray-500 font-serif tracking-widest">{格式化能力类别(skill.类型, topicMode as 题材模式类型 | undefined, runtimeProfile)}</span>
                                                    {equippedSlot && (
                                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-300">
                                                            {equippedSlot}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="shrink-0 flex flex-col items-end">
                                                <div className="text-[10px] text-wuxia-gold/60 font-serif tracking-widest mb-1">{文案.masteryTitle}</div>
                                                <div className="flex items-baseline gap-0.5 text-wuxia-gold font-mono">
                                                    <span className="text-xl leading-none font-bold">{skill.当前重数}</span>
                                                    <span className="text-xs text-gray-500">{文案.levelUnit}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="w-full relative z-10 mt-1">
                                            <div className="h-1 bg-black/60 rounded-full border border-white/5 overflow-hidden">
                                                <div 
                                                    className={`h-full transition-all duration-500 shadow-[0_0_5px_currentColor] ${isMaxed ? 'bg-wuxia-gold' : 'bg-wuxia-gold/60'}`} 
                                                    style={{ width: `${progress}%` }}
                                                ></div>
                                            </div>
                                        </div>
                                        
                                        {/* 装饰修饰 */}
                                        <div className="absolute right-0 bottom-0 text-7xl font-serif text-wuxia-gold opacity-[0.03] transform translate-y-4 translate-x-4 select-none pointer-events-none group-hover:opacity-[0.05] transition-opacity">
                                            {格式化能力类别(skill.类型, topicMode as 题材模式类型 | undefined, runtimeProfile)[0] || '武'}
                                        </div>
                                    </button>
                                );
                            })}
                            {filteredSkills.length === 0 && (
                                <div className="text-center text-wuxia-gold/40 font-serif text-lg py-20 tracking-widest border border-dashed border-wuxia-gold/10 rounded-xl bg-black/20">
                                    <span className="block mb-4 opacity-50"><IconScroll size={40} className="mx-auto" /></span>
                                    {文案.empty}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 右侧：典籍详情 */}
                    <div className="flex-1 p-8 overflow-y-auto relative" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                        {currentSkill ? (
                            <div className="max-w-4xl mx-auto space-y-8 animate-fadeIn relative z-10">
                                
                                {/* 卷首语：标题与信息 */}
                                <div className="flex items-start justify-between border-b-2 border-wuxia-gold/20 pb-8 relative">
                                    <div className="absolute -left-4 top-0 bottom-0 w-1 bg-gradient-to-b from-wuxia-gold/0 via-wuxia-gold/50 to-wuxia-gold/0"></div>
                                    <div className="flex-1">
                                        <div className="flex items-center gap-4 mb-4">
                                            <div className="w-4 h-4 rotate-45 border-2 border-wuxia-gold/50 flex items-center justify-center bg-black/50 shadow-[0_0_10px_rgba(212,175,55,0.3)]">
                                                <div className="w-1.5 h-1.5 bg-wuxia-gold"></div>
                                            </div>
                                            <h2 className={`text-4xl font-black font-serif tracking-[0.1em] drop-shadow-lg ${getRarityNameClass(currentSkill.品质)}`}>{currentSkill.名称}</h2>
                                        </div>
                                        
                                        <div className="flex items-center gap-3 mb-6">
                                            <span className={`text-xs px-3 py-1 border rounded-sm font-serif tracking-widest shadow-inner bg-black/60 ${getRarityStyles(currentSkill.品质).text} ${getRarityStyles(currentSkill.品质).border}`}>
                                                品质 · {currentSkill.品质}
                                            </span>
                                            <span className="text-[10px] px-3 py-1.5 bg-gray-900 text-gray-400 rounded-sm border border-gray-700 font-serif tracking-widest shadow-inner">
                                                {文案.category} · {格式化能力类别(currentSkill.类型, topicMode as 题材模式类型 | undefined, runtimeProfile)}
                                            </span>
                                            <div className="flex-1 border-b border-dashed border-wuxia-gold/20 mx-4"></div>
                                            <div className="text-xs text-wuxia-gold/60 font-serif italic border border-wuxia-gold/10 px-3 py-1 rounded bg-black/40">
                                                {文案.source}：<span className="text-gray-300 not-italic">{currentSkill.来源 || 文案.fallbackSource}</span>
                                            </div>
                                        </div>

                                        <div className="bg-black/30 border-l-4 border-wuxia-gold/40 p-5 rounded-r-xl shadow-inner relative overflow-hidden">
                                            <svg className="absolute text-wuxia-gold/5 w-24 h-24 -top-4 -right-4 rotate-12" fill="currentColor" viewBox="0 0 24 24"><path d="M4 4h16v16H4V4zm2 2v12h12V6H6zm2 2h8v2H8V8zm0 4h8v2H8v-2z" /></svg>
                                            <p className="text-gray-300 text-base font-serif italic leading-loose tracking-wide">
                                                “ {currentSkill.描述 || 文案.descriptionFallback} ”
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                {/* 功法造诣概览：分段式全层级经验条 + 满级紫阶神通 */}
                                {(() => {
                                    const equippedSlot = 查询功法已装配槽位(slots, currentSkill);
                                    const detail = 计算功法数值明细(currentSkill, equippedSlot);
                                    const allowedSlots = 判定功法适用槽位(currentSkill);
                                    const maxLv = Math.max(1, currentSkill.最高重数 || 10);
                                    const canBreakthrough = currentSkill.当前熟练度 >= Math.max(currentSkill.升级经验 || 100, 1) && currentSkill.当前重数 < maxLv;
                                    const roadmap = 构建功法全层级路线图(currentSkill, equippedSlot);
                                    const activeStage = roadmap.find((s) => s.level === (inspectedStageLevel ?? currentSkill.当前重数))
                                        || roadmap[Math.min(roadmap.length - 1, Math.max(0, (currentSkill.当前重数 || 1) - 1))]
                                        || roadmap[0];
                                    const maxStage = roadmap[roadmap.length - 1];
                                    const paramView = 构建功法法门参数视图(currentSkill, character, equippedSlot);

                                    return (
                                        <>
                                            <div className="bg-gradient-to-br from-black/60 to-black/30 border border-wuxia-gold/20 p-6 rounded-2xl shadow-[0_0_20px_rgba(0,0,0,0.5)]">
                                                <div className="flex flex-wrap justify-between items-end gap-4 mb-4 border-b border-wuxia-gold/10 pb-4">
                                                    <div className="flex items-center gap-3">
                                                        <IconYinYang size={24} className="text-wuxia-gold drop-shadow-md" />
                                                        <div>
                                                            <h4 className="text-wuxia-gold font-serif font-bold text-lg tracking-widest">{文案.masteryTitle}</h4>
                                                            <div className="text-[11px] text-gray-400 font-serif mt-1">
                                                                {文案.levelText}：第 {currentSkill.当前重数} / {maxLv} {文案.levelUnit}（悬停或点击下方任意层级分段可查看对应经验与增益）
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <span className="text-3xl font-mono text-wuxia-gold font-bold drop-shadow-[0_0_8px_rgba(212,175,55,0.4)]">{currentSkill.当前熟练度}</span>
                                                        <span className="text-gray-500 font-mono text-lg ml-2">/ {currentSkill.升级经验}</span>
                                                        <div className="text-[10px] text-wuxia-gold/50 tracking-widest font-serif mt-1 border-t border-wuxia-gold/10 pt-1">本层{文案.masteryLabel}</div>
                                                    </div>
                                                </div>

                                                {/* 按各层级所需经验划分的分段式火候经验条（满级继承紫色神通样式） */}
                                                <div className="mb-4 space-y-1.5" role="group" aria-label="全层级修行火候分段条">
                                                    <div className="flex w-full items-stretch gap-1">
                                                        {roadmap.map((seg) => {
                                                            const isInspected = activeStage?.level === seg.level;
                                                            const segTooltip = `第 ${seg.level} 层${seg.isMaxStage ? '（圆满·紫阶神通）' : ''}｜突破需 ${seg.expRequired} 熟练度｜本层增益：${seg.gainsSummary}${seg.purpleSpecialBonus ? `｜${seg.purpleSpecialBonus}` : ''}`;
                                                            return (
                                                                <button
                                                                    key={`seg-${seg.level}`}
                                                                    type="button"
                                                                    title={segTooltip}
                                                                    onMouseEnter={() => setInspectedStageLevel(seg.level)}
                                                                    onClick={() => setInspectedStageLevel(seg.level)}
                                                                    style={{ width: `${seg.widthPercent}%` }}
                                                                    className={`group/seg relative flex flex-col justify-between rounded-lg border px-1.5 py-1.5 text-left transition-all cursor-pointer min-w-[38px] ${
                                                                        seg.isMaxStage
                                                                            ? isInspected
                                                                                ? "border-purple-400 bg-purple-950/50 ring-1 ring-purple-400/60 [html[data-theme='day']_&]:border-purple-600 [html[data-theme='day']_&]:bg-purple-100/90"
                                                                                : "border-purple-500/45 bg-purple-950/30 hover:border-purple-400/80 [html[data-theme='day']_&]:border-purple-400/60 [html[data-theme='day']_&]:bg-purple-50/85"
                                                                            : isInspected
                                                                                ? 'border-wuxia-gold bg-wuxia-gold/15 ring-1 ring-wuxia-gold/40'
                                                                                : seg.status === 'completed'
                                                                                    ? 'border-wuxia-gold/40 bg-wuxia-gold/10 hover:border-wuxia-gold/70'
                                                                                    : 'border-gray-700/70 bg-black/45 hover:border-wuxia-gold/40'
                                                                    }`}
                                                                >
                                                                    <div className="flex items-center justify-between gap-0.5 text-[10px] font-mono leading-none">
                                                                        <span className={`font-bold truncate ${
                                                                            seg.isMaxStage
                                                                                ? "text-purple-300 [html[data-theme='day']_&]:text-purple-800"
                                                                                : seg.status !== 'locked'
                                                                                    ? 'text-wuxia-gold'
                                                                                    : 'text-gray-400'
                                                                        }`}>
                                                                            {seg.level}{文案.levelUnit}{seg.isMaxStage ? '·极' : ''}
                                                                        </span>
                                                                        <span className={`hidden sm:inline text-[9px] ${
                                                                            seg.isMaxStage
                                                                                ? "text-purple-300/80 [html[data-theme='day']_&]:text-purple-700"
                                                                                : 'text-gray-500'
                                                                        }`}>
                                                                            {seg.expRequired}
                                                                        </span>
                                                                    </div>
                                                                    <div className="mt-1.5 h-2 w-full rounded-full bg-black/70 overflow-hidden border border-white/5">
                                                                        <div
                                                                            className={`h-full transition-all duration-500 ${
                                                                                seg.isMaxStage
                                                                                    ? 'bg-gradient-to-r from-purple-600 to-fuchsia-400 shadow-[0_0_8px_rgba(168,85,247,0.75)]'
                                                                                    : 'bg-gradient-to-r from-wuxia-gold-dark to-wuxia-gold shadow-[0_0_6px_rgba(212,175,55,0.55)]'
                                                                            }`}
                                                                            style={{ width: `${seg.fillPercent}%` }}
                                                                        />
                                                                    </div>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {/* 选中/悬停层级的预设增益与口诀明细 + 满级紫阶神通固定预览 */}
                                                    {activeStage && (
                                                        <div className={`rounded-xl border px-4 py-3 text-xs transition-colors ${
                                                            activeStage.isMaxStage
                                                                ? "border-purple-500/45 bg-purple-950/25 text-purple-100 [html[data-theme='day']_&]:border-purple-400/60 [html[data-theme='day']_&]:bg-purple-50/90 [html[data-theme='day']_&]:text-purple-950"
                                                                : 'border-wuxia-gold/20 bg-black/45 text-gray-200'
                                                        }`}>
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className={`font-serif font-bold ${
                                                                        activeStage.isMaxStage
                                                                            ? "text-purple-300 [html[data-theme='day']_&]:text-purple-800"
                                                                            : 'text-wuxia-gold'
                                                                    }`}>
                                                                        第 {activeStage.level} {文案.levelUnit}{activeStage.isMaxStage ? '（圆满紫阶）' : activeStage.level === currentSkill.当前重数 ? '（当前所处）' : activeStage.status === 'completed' ? '（已修成）' : '（待突破预览）'}
                                                                    </span>
                                                                    <span className="font-mono text-[11px] text-gray-400">
                                                                        本层满熟练度：{activeStage.expRequired}
                                                                    </span>
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                                                                    {activeStage.gainsBadges.map((b, i) => (
                                                                        <span
                                                                            key={`ag-${i}`}
                                                                            className={`rounded px-2 py-0.5 border ${
                                                                                activeStage.isMaxStage
                                                                                    ? "border-purple-400/45 bg-purple-900/40 text-purple-200 [html[data-theme='day']_&]:border-purple-500/45 [html[data-theme='day']_&]:bg-purple-100 [html[data-theme='day']_&]:text-purple-900"
                                                                                    : 'border-emerald-600/35 bg-emerald-950/35 text-emerald-300'
                                                                            }`}
                                                                        >
                                                                            {b}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <div className="mt-1.5 text-[11px] text-gray-400 font-serif">
                                                                火候纲要：{activeStage.stageDesc}
                                                            </div>
                                                            {activeStage.isMaxStage && activeStage.purpleSpecialBonus && (
                                                                <div className="mt-1.5 text-[11px] font-semibold text-purple-300 [html[data-theme='day']_&]:text-purple-800">
                                                                    ★ {activeStage.purpleSpecialTitle} — {activeStage.purpleSpecialBonus}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {maxStage && (!activeStage || !activeStage.isMaxStage) && maxStage.purpleSpecialBonus && (
                                                        <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 [html[data-theme='day']_&]:border-purple-400/55 [html[data-theme='day']_&]:bg-purple-50/85">
                                                            <span className="font-serif font-bold text-purple-300 [html[data-theme='day']_&]:text-purple-800">
                                                                ★ 第 {maxStage.level} {文案.levelUnit}圆满 · {maxStage.purpleSpecialTitle}
                                                            </span>
                                                            <span className="font-mono text-[11px] text-purple-200 [html[data-theme='day']_&]:text-purple-900">
                                                                {maxStage.purpleSpecialBonus}（满级总增益：{maxStage.gainsSummary}）
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="mb-5 space-y-3">
                                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-wuxia-gold/15 bg-black/50 px-4 py-2.5">
                                                        <div className="text-xs font-mono text-emerald-300 flex flex-wrap gap-x-3 gap-y-1">
                                                            <span className="text-gray-400 font-serif">当前第 {currentSkill.当前重数} {文案.levelUnit}生效增益：</span>
                                                            {detail.攻击力 > 0 && <span>攻击 +{detail.攻击力}</span>}
                                                            {detail.防御力 > 0 && <span>防御 +{detail.防御力}</span>}
                                                            {detail.身法 > 0 && <span>身法 +{detail.身法}</span>}
                                                            {detail.气血上限 > 0 && <span>气血上限 +{detail.气血上限}</span>}
                                                            {detail.灵力上限 > 0 && <span>灵力上限 +{detail.灵力上限}</span>}
                                                            {detail.调息回复 > 0 && <span>调息 +{detail.调息回复}/息</span>}
                                                            {detail.暴击率 > 0 && <span>暴击 +{detail.暴击率}%</span>}
                                                            {detail.闪避率 > 0 && <span>闪避 +{detail.闪避率}%</span>}
                                                        </div>
                                                        {character && onUpdateCharacter && (
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                {equippedSlot ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const nextSlots = 卸下功法槽位(slots, currentSkill);
                                                                            const msg = `已从「${equippedSlot}」卸下「${currentSkill.名称}」。`;
                                                                            setActionFeedback(msg);
                                                                            onUpdateCharacter({ ...character, 功法装配: nextSlots, 功法装配手动管理: true }, msg);
                                                                        }}
                                                                        className="rounded border border-amber-500/40 bg-amber-950/40 px-3 py-1 text-xs font-serif text-amber-200 hover:bg-amber-900/50"
                                                                    >
                                                                        卸下（{equippedSlot}）
                                                                    </button>
                                                                ) : (
                                                                    allowedSlots.map((slotName) => (
                                                                        <button
                                                                            key={slotName}
                                                                            type="button"
                                                                            onClick={() => {
                                                                                const res = 装配功法到槽位(safeSkills, slots, currentSkill, slotName, { 禁止自动补装: true });
                                                                                setActionFeedback(res.message);
                                                                                onUpdateCharacter({ ...character, 功法装配: res.slots, 功法装配手动管理: true }, res.message);
                                                                            }}
                                                                            className="rounded border border-emerald-500/40 bg-emerald-950/40 px-3 py-1 text-xs font-serif text-emerald-200 hover:bg-emerald-900/50"
                                                                        >
                                                                            装配到{slotName}
                                                                        </button>
                                                                    ))
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const res = 研习功法一步(character, currentSkill.ID || currentSkill.名称);
                                                                        setActionFeedback(res.message);
                                                                        if (res.ok && res.nextCharacter) onUpdateCharacter(res.nextCharacter, res.message);
                                                                    }}
                                                                    className="rounded border border-wuxia-gold/40 bg-wuxia-gold/15 px-3 py-1 text-xs font-serif text-wuxia-gold hover:bg-wuxia-gold/25"
                                                                >
                                                                    研习修炼（-10精力）
                                                                </button>
                                                                {canBreakthrough && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const res = 突破功法重数(character, currentSkill.ID || currentSkill.名称);
                                                                            setActionFeedback(res.message);
                                                                            if (res.ok && res.nextCharacter) onUpdateCharacter(res.nextCharacter, res.message);
                                                                        }}
                                                                        className="rounded border border-purple-400/50 bg-purple-950/60 px-3 py-1 text-xs font-serif text-purple-200 hover:bg-purple-900/70"
                                                                    >
                                                                        突破第 {currentSkill.当前重数 + 1} 层
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {actionFeedback && (
                                                        <div className="text-xs font-serif text-wuxia-cyan px-1">{actionFeedback}</div>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    <div className="flex bg-black/40 border border-wuxia-gold/10 rounded-xl overflow-hidden shadow-inner">
                                                        <div className="bg-gradient-to-b from-gray-900 to-black p-3 flex flex-col items-center justify-center border-r border-wuxia-gold/10 shrink-0 w-24">
                                                            <span className="text-gray-500 text-[10px] font-serif tracking-widest mb-1">{文案.limit}</span>
                                                            <IconLock size={14} className="text-wuxia-gold/60" />
                                                        </div>
                                                        <div className="p-3 flex items-center text-sm font-serif text-gray-300 flex-1 pl-4">
                                                            {currentSkill.境界限制 ? currentSkill.境界限制 : <span className="text-gray-600 italic">{文案.limitFallback}</span>}
                                                        </div>
                                                    </div>
                                                    <div className="flex bg-black/40 border border-wuxia-gold/10 rounded-xl overflow-hidden shadow-inner">
                                                        <div className="bg-gradient-to-b from-gray-900 to-black p-3 flex flex-col items-center justify-center border-r border-wuxia-gold/10 shrink-0 w-24">
                                                            <span className="text-gray-500 text-[10px] font-serif tracking-widest mb-1">{文案.breakthrough}</span>
                                                            <IconSparkles size={14} className="text-wuxia-gold/60" />
                                                        </div>
                                                        <div className="p-3 flex items-center text-sm font-serif text-gray-300 flex-1 pl-4 leading-relaxed">
                                                            {currentSkill.突破条件 ? currentSkill.突破条件 : <span className="text-gray-600 italic">{文案.breakthroughFallback}</span>}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 差异化法门参数与最终折算结果 */}
                                            <div>
                                                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b border-wuxia-gold/20 pb-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="w-1.5 h-1.5 rotate-45 bg-wuxia-gold/50"></span>
                                                        <div className="text-base text-wuxia-gold/90 font-serif tracking-widest font-bold">{文案.truth}</div>
                                                    </div>
                                                    <span className="text-xs font-serif px-2.5 py-0.5 rounded border border-wuxia-gold/30 bg-wuxia-gold/10 text-wuxia-gold">
                                                        {paramView.archetypeBadge}
                                                    </span>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                                                    {paramView.cards.map((card, idx) => (
                                                        <StatBox
                                                            key={`pcard-${idx}`}
                                                            label={card.label}
                                                            value={card.value}
                                                            sub={card.sub}
                                                            tooltip={card.tooltip}
                                                        />
                                                    ))}
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2.5 mb-3">
                                                    {paramView.cadenceItems.map((cItem, idx) => (
                                                        <div
                                                            key={`cad-${idx}`}
                                                            title={cItem.tooltip}
                                                            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-2 cursor-help ${
                                                                cItem.tone === 'cost'
                                                                    ? 'border-red-900/45 bg-red-950/25 text-red-300'
                                                                    : cItem.tone === 'emerald'
                                                                        ? 'border-emerald-800/45 bg-emerald-950/25 text-emerald-300'
                                                                        : 'border-gray-800 bg-black/40 text-gray-300'
                                                            }`}
                                                        >
                                                            <span className="text-gray-400 font-serif">{cItem.label}：</span>
                                                            <span className="font-mono font-bold">{cItem.value}</span>
                                                            <span className="text-[10px] opacity-65">?</span>
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* 最终折算结果汇总栏 */}
                                                <div className="rounded-xl border border-wuxia-gold/35 bg-gradient-to-r from-wuxia-gold/15 via-black/50 to-black/40 p-4 space-y-2">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-xs font-serif font-bold text-wuxia-gold tracking-wider">
                                                            ◆ {paramView.finalResultLabel}
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {paramView.finalResultBadges.map((badge, i) => (
                                                                <span
                                                                    key={`fr-${i}`}
                                                                    className="px-2.5 py-1 rounded-md border border-wuxia-gold/45 bg-black/60 font-mono text-xs font-bold text-wuxia-gold shadow-sm"
                                                                >
                                                                    {badge}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                    <div className="text-[11px] text-gray-300 leading-relaxed">
                                                        {paramView.finalFormulaNote}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* 附加词条与额外六维被动修正（仅在存在时展示，已移除旧版重复层级总纲/大成感悟/法门圆满） */}
                                            {((currentSkill.附带效果 && currentSkill.附带效果.length > 0) || (currentSkill.被动修正 && currentSkill.被动修正.length > 0)) && (
                                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pt-2">
                                                    {currentSkill.附带效果 && currentSkill.附带效果.length > 0 && (
                                                        <div>
                                                            <div className="flex items-center gap-2 mb-3 border-b border-cyan-900/30 pb-2">
                                                                <span className="w-1 h-3 bg-cyan-600/70 rounded-full"></span>
                                                                <div className="text-sm text-cyan-400/90 font-serif tracking-widest font-bold">{文案.effects}</div>
                                                            </div>
                                                            <div className="space-y-3">
                                                                {currentSkill.附带效果.map((eff, i) => (
                                                                    <div key={`eff-${i}`} className="bg-gradient-to-r from-cyan-950/20 to-black border border-cyan-900/30 p-4 rounded-xl shadow-inner">
                                                                        <div className="flex justify-between items-center mb-2">
                                                                            <span className="text-cyan-300 font-serif font-bold text-base">{eff.名称}</span>
                                                                            <span className="text-[10px] text-cyan-200/70 font-mono bg-cyan-950/50 border border-cyan-900/50 px-2 py-0.5 rounded">
                                                                                触发机率: {eff.触发概率}
                                                                            </span>
                                                                        </div>
                                                                        <div className="text-xs font-mono text-gray-300 flex flex-wrap gap-4">
                                                                            <span>持续：{eff.持续时间}</span>
                                                                            <span>间隔：{eff.生效间隔}</span>
                                                                            <span>效果：{eff.数值参数 || 0}</span>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {currentSkill.被动修正 && currentSkill.被动修正.length > 0 && (
                                                        <div>
                                                            <div className="flex items-center gap-2 mb-3 border-b border-emerald-900/30 pb-2">
                                                                <span className="w-1 h-3 bg-emerald-600/70 rounded-full"></span>
                                                                <div className="text-sm text-emerald-400/90 font-serif tracking-widest font-bold">{文案.passive}</div>
                                                            </div>
                                                            <div className="bg-gradient-to-br from-black/40 to-black/80 border border-emerald-900/20 p-4 rounded-xl shadow-inner divide-y divide-emerald-900/20">
                                                                {currentSkill.被动修正.map((mod, i) => (
                                                                    <div
                                                                        key={`mod-${i}`}
                                                                        title={获取功法数值悬浮说明('被动修正', currentSkill, character, mod)}
                                                                        className="flex justify-between items-center text-sm py-2 first:pt-0 last:pb-0 px-2 -mx-2 rounded cursor-help"
                                                                    >
                                                                        <span className="text-gray-300 font-serif flex items-center gap-2">
                                                                            <span>{mod.属性名}</span>
                                                                            <span className="text-[10px] text-emerald-500/70">(悬浮查看折算)</span>
                                                                        </span>
                                                                        <span className="text-emerald-400 font-mono font-bold bg-emerald-950/40 border border-emerald-900/30 px-2 py-0.5 rounded">
                                                                            {mod.数值 > 0 ? '+' : ''}{mod.数值}{mod.类型 === '百分比' ? '%' : ''}
                                                                        </span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    );
                                })()}
                                <div className="h-10"></div> {/* 底部留白 */}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center h-full text-wuxia-gold/30 font-serif gap-6">
                                <IconScroll size={120} className="opacity-20 drop-shadow-2xl" />
                                <span className="text-2xl tracking-[0.3em] font-bold">{文案.detailHintTitle}</span>
                                <span className="text-sm text-gray-500 tracking-widest">{文案.detailHint}</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default KungfuModal;
