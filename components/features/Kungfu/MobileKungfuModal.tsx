import React, { useEffect, useMemo, useState } from 'react';
import { 功法结构 } from '../../../models/kungfu';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import { 获取题材界面文案, 获取题材资源文案 } from '../../../utils/resourceLabels';
import { 格式化能力类别 } from '../../../utils/abilityCategoryLabels';
import { 是否自定义模式运行时配置 } from '../../../utils/effectiveTopicProfile';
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
    研习功法一步,
    突破功法重数,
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

const 获取移动功法文案 = (topicMode?: string, runtimeProfile?: ModeRuntimeProfile | null) => {
    const labels = 获取题材界面文案(topicMode as 题材模式类型 | undefined, runtimeProfile).标题;
    return {
        title: labels.能力,
        learned: `已掌握${labels.能力}`,
        empty: labels.能力空状态,
        choose: labels.能力详情提示标题,
        unit: labels.能力等级单位,
        params: labels.能力参数标题,
        baseValue: labels.能力基础数值,
        energyFactor: labels.能力能量系数,
        castTime: labels.能力施展耗时,
        cooldown: labels.能力冷却时间,
        cost: labels.能力消耗,
        target: labels.能力范围,
        progress: labels.能力熟练标题,
        breakthrough: labels.能力提升条件,
        limit: labels.能力门槛,
        direction: labels.能力大成方向,
        maxed: labels.能力圆满,
        effects: labels.能力附带效果
    };
};

const MobileKungfuModal: React.FC<Props> = ({ skills, character, onUpdateCharacter, onClose, topicMode, runtimeProfile }) => {
    const 文案 = 获取移动功法文案(topicMode, runtimeProfile);
    const 资源文案 = 获取题材资源文案(topicMode as 题材模式类型 | undefined, runtimeProfile);
    const 题材默认能量 = 资源文案.能量 || '内力';
    const 使用自定义类别 = 是否自定义模式运行时配置(runtimeProfile, topicMode as 题材模式类型 | undefined);
    // 官方模式保持移动端历史展示（直接渲染原始类别），仅自定义模式包走统一类别换源
    const 显示类别 = (value?: string) => (
        使用自定义类别 ? 格式化能力类别(value, topicMode as 题材模式类型 | undefined, runtimeProfile) : value
    );
    const isXianxiaTopic = /仙侠|玄幻|修仙/u.test(String(topicMode || runtimeProfile?.identity?.baseMode || '')) || 题材默认能量 === '灵力';
    const safeSkills = useMemo(() => (
        (Array.isArray(skills) ? skills : []).map((s) => {
            const inferXianxia = isXianxiaTopic
                || /灵|仙|真宫|剑宗|引气|炼气|筑基|法诀|术法|神通|遁法/u.test(`${s.名称 || ''} ${s.来源 || ''} ${s.消耗类型 || ''} ${s.类型 || ''}`);
            // 题材专属能力类型（西幻「魔法」、现代「医疗」等）原样保留，不能被武学纠正规则改成「外功」
            const genreType = 取题材专属功法类型(s.类型, { 题材: topicMode as 题材模式类型 | undefined, runtimeProfile });
            const rawCorrected = genreType ?? 纠正功法标准类型(s.名称, s.类型, inferXianxia);
            const correctedType = genreType ?? (inferXianxia
                ? (rawCorrected === '内功' ? '法诀' : rawCorrected === '轻功' ? '遁法' : rawCorrected)
                : (rawCorrected === '法诀' ? '内功' : rawCorrected === '遁法' ? '轻功' : rawCorrected));
            const rawConsume = String(s.消耗类型 || '').trim();
            const normalizedConsumeType = (
                rawConsume && rawConsume !== '内力' && rawConsume !== '灵力'
                    ? rawConsume
                    : (inferXianxia ? '灵力' : 题材默认能量)
            ) as 功法结构['消耗类型'];
            return {
                ...s,
                类型: correctedType,
                消耗类型: normalizedConsumeType,
                来源: 规范化功法传承来源(s.来源),
                境界限制: 规范化功法境界要求(s.境界限制, s.品质, inferXianxia)
            };
        })
    ), [skills, isXianxiaTopic, 题材默认能量, topicMode, runtimeProfile]);
    const [selectedId, setSelectedId] = useState<string | null>(safeSkills.length > 0 ? safeSkills[0].ID : null);
    const [actionFeedback, setActionFeedback] = useState<string>('');
    const [inspectedStageLevel, setInspectedStageLevel] = useState<number | null>(null);
    const slots = useMemo(
        () => 规范化功法装配(safeSkills, character?.功法装配, {
            禁止自动补装: character?.功法装配手动管理 === true
        }),
        [safeSkills, character?.功法装配, character?.功法装配手动管理]
    );

    useEffect(() => {
        if (!selectedId || !safeSkills.some((s) => s.ID === selectedId)) {
            setSelectedId(safeSkills.length > 0 ? safeSkills[0].ID : null);
        }
    }, [selectedId, safeSkills]);

    const current = useMemo(
        () => safeSkills.find((s) => s.ID === selectedId) || null,
        [safeSkills, selectedId]
    );
    useEffect(() => {
        setInspectedStageLevel(null);
    }, [current?.ID, current?.当前重数]);
    const effects = Array.isArray(current?.附带效果) ? current.附带效果 : [];

    return (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[200] flex items-center justify-center p-3 md:hidden animate-fadeIn">
            <div className="bg-ink-black/95 border border-wuxia-gold/30 w-full max-w-[560px] h-[84vh] flex flex-col shadow-[0_0_60px_rgba(0,0,0,0.8)] relative overflow-hidden rounded-2xl">
                <div className="h-12 shrink-0 border-b border-gray-800/60 bg-black/40 flex items-center justify-between px-4">
                    <h3 className="text-wuxia-gold font-serif font-bold text-base tracking-[0.3em]">{文案.title}</h3>
                    <button
                        onClick={onClose}
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-black/50 border border-gray-700 text-gray-400 hover:text-wuxia-red hover:border-wuxia-red transition-all"
                        title="关闭"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-4 bg-ink-wash/5">
                    <div className="bg-black/40 border border-gray-800 rounded-xl p-3">
                        <div className="text-[10px] text-gray-500 tracking-[0.2em] mb-2">{文案.learned}</div>
                        <div className="flex gap-2 overflow-x-auto no-scrollbar">
                            {safeSkills.map((s) => {
                                const selected = s.ID === selectedId;
                                return (
                                    <button
                                        key={s.ID}
                                        onClick={() => setSelectedId(s.ID)}
                                        className={`min-w-[130px] p-2 border rounded-lg text-left ${
                                            selected ? 'border-wuxia-gold/60 bg-wuxia-gold/5' : 'border-gray-800 bg-black/30'
                                        }`}
                                    >
                                        <div className={`text-sm font-serif ${getRarityNameClass(s.品质)} ${selected ? 'font-bold' : ''}`}>{s.名称}</div>
                                        <div className="text-[10px] text-gray-500 flex items-center gap-1.5">
                                            <span>{显示类别(s.类型)} · 第{s.当前重数}{文案.unit}</span>
                                            <span className={`${getRarityStyles(s.品质).text} ${getRarityStyles(s.品质).glow}`}>{s.品质}</span>
                                        </div>
                                    </button>
                                );
                            })}
                            {safeSkills.length === 0 && <div className="text-xs text-gray-600 py-6 w-full text-center">{文案.empty}</div>}
                        </div>
                        {/* 一键最优装配作用于全部槽位，放在功法列表底部，而不是某一门功法的详情里 */}
                        {character && onUpdateCharacter && safeSkills.length > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    const res = 一键最优装配功法(safeSkills, slots);
                                    setActionFeedback(res.message);
                                    onUpdateCharacter({ ...character, 功法装配: res.slots, 功法装配手动管理: true }, res.message);
                                }}
                                className="mt-3 w-full rounded border border-sky-500/40 bg-sky-950/40 px-3 py-1.5 text-xs text-sky-200 [html[data-theme='day']_&]:border-sky-500/60 [html[data-theme='day']_&]:bg-sky-50 [html[data-theme='day']_&]:text-sky-900"
                            >
                                一键最优装配
                            </button>
                        )}
                    </div>

                    {current ? (
                        <>
                            <div className="bg-black/40 border border-gray-800 rounded-xl p-4">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <div className={`text-xl font-serif font-bold ${getRarityNameClass(current.品质)}`}>{current.名称}</div>
                                        <div className="text-[10px] text-gray-500 mt-1">{current.来源}</div>
                                    </div>
                                    <div className="text-right text-[10px] text-gray-400">
                                        <div className={`inline-block px-1.5 py-0.5 rounded border ${getRarityStyles(current.品质).badge}`}>{current.品质}</div>
                                        <div className="mt-1">{显示类别(current.类型)}</div>
                                    </div>
                                </div>
                                <p className="text-xs text-gray-300 mt-3 leading-relaxed">{current.描述}</p>
                            </div>

                            {(() => {
                                const equippedSlot = 查询功法已装配槽位(slots, current);
                                const detail = 计算功法数值明细(current, equippedSlot);
                                const allowedSlots = 判定功法适用槽位(current);
                                const maxLv = Math.max(1, current.最高重数 || 10);
                                const canBreakthrough = current.当前熟练度 >= Math.max(current.升级经验 || 100, 1) && current.当前重数 < maxLv;
                                const roadmap = 构建功法全层级路线图(current, equippedSlot, 题材默认能量);
                                const activeStage = roadmap.find((s) => s.level === (inspectedStageLevel ?? current.当前重数))
                                    || roadmap[Math.min(roadmap.length - 1, Math.max(0, (current.当前重数 || 1) - 1))]
                                    || roadmap[0];
                                const paramView = 构建功法法门参数视图(current, character, equippedSlot, 题材默认能量);

                                return (
                                    <>
                                        {/* 分段式全层级经验条 + 满级紫阶神通 */}
                                        <div className="bg-black/40 border border-gray-800 rounded-xl p-4 space-y-2.5">
                                            <div className="flex justify-between items-center text-[11px] text-gray-400">
                                                <span className="font-bold text-wuxia-gold">{文案.progress} · 第{current.当前重数}/{maxLv}{文案.unit}</span>
                                                <span className="font-mono text-gray-300">{current.当前熟练度} / {current.升级经验}</span>
                                            </div>
                                            <div className="flex w-full items-stretch gap-1" role="group" aria-label="全层级修行火候分段条">
                                                {roadmap.map((seg) => {
                                                    const isInspected = activeStage?.level === seg.level;
                                                    return (
                                                        <button
                                                            key={`mseg-${seg.level}`}
                                                            type="button"
                                                            onClick={() => setInspectedStageLevel(seg.level)}
                                                            style={{ width: `${seg.widthPercent}%` }}
                                                            className={`flex flex-col justify-between rounded border px-1 py-1 text-left min-w-[26px] ${
                                                                seg.isMaxStage
                                                                    ? isInspected
                                                                        ? 'border-purple-400 bg-purple-950/50'
                                                                        : 'border-purple-500/45 bg-purple-950/25'
                                                                    : isInspected
                                                                        ? 'border-wuxia-gold bg-wuxia-gold/15'
                                                                        : seg.status === 'completed'
                                                                            ? 'border-wuxia-gold/40 bg-wuxia-gold/10'
                                                                            : 'border-gray-800 bg-black/50'
                                                            }`}
                                                        >
                                                            <span className={`text-[9px] font-mono font-bold truncate ${seg.isMaxStage ? 'text-purple-300' : 'text-wuxia-gold'}`}>
                                                                {seg.level}{seg.isMaxStage ? '极' : ''}
                                                            </span>
                                                            <div className="mt-1 h-1.5 w-full rounded-full bg-gray-900 overflow-hidden">
                                                                <div
                                                                    className={`h-full ${seg.isMaxStage ? 'bg-purple-500' : 'bg-wuxia-gold'}`}
                                                                    style={{ width: `${seg.fillPercent}%` }}
                                                                />
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {activeStage && (
                                                <div className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                                                    activeStage.isMaxStage ? 'border-purple-500/45 bg-purple-950/25 text-purple-100' : 'border-gray-800 bg-black/45 text-gray-300'
                                                }`}>
                                                    <div className="flex flex-wrap justify-between gap-1">
                                                        <span className="font-bold">第 {activeStage.level} {文案.unit}（满熟练 {activeStage.expRequired}）</span>
                                                        <span className="font-mono text-emerald-300">{activeStage.gainsSummary}</span>
                                                    </div>
                                                    <div className="text-gray-400">{activeStage.stageDesc}</div>
                                                    {activeStage.isMaxStage && activeStage.purpleSpecialBonus && (
                                                        <div className="mt-1 font-semibold text-purple-300">
                                                            ★ {activeStage.purpleSpecialTitle}：{activeStage.purpleSpecialBonus}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            <div className="pt-1 space-y-2 border-t border-gray-800/80">
                                                <div className="text-[11px] text-emerald-300 font-mono flex flex-wrap gap-2">
                                                    {detail.攻击力 > 0 && <span>攻击+{detail.攻击力}</span>}
                                                    {detail.防御力 > 0 && <span>防御+{detail.防御力}</span>}
                                                    {detail.身法 > 0 && <span>身法+{detail.身法}</span>}
                                                    {detail.气血上限 > 0 && <span>气血+{detail.气血上限}</span>}
                                                    {detail.灵力上限 > 0 && <span>{题材默认能量}+{detail.灵力上限}</span>}
                                                </div>
                                                {character && onUpdateCharacter && (
                                                    <div className="flex flex-wrap gap-2">
                                                        {equippedSlot ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const nextSlots = 卸下功法槽位(slots, current);
                                                                    const msg = `已从「${equippedSlot}」卸下「${current.名称}」。`;
                                                                    setActionFeedback(msg);
                                                                    onUpdateCharacter({ ...character, 功法装配: nextSlots, 功法装配手动管理: true }, msg);
                                                                }}
                                                                className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-[11px] text-amber-200"
                                                            >
                                                                卸下（{equippedSlot}）
                                                            </button>
                                                        ) : (
                                                            allowedSlots.map((slotName) => (
                                                                <button
                                                                    key={slotName}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const res = 装配功法到槽位(safeSkills, slots, current, slotName, { 禁止自动补装: true });
                                                                        setActionFeedback(res.message);
                                                                        onUpdateCharacter({ ...character, 功法装配: res.slots, 功法装配手动管理: true }, res.message);
                                                                    }}
                                                                    className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-[11px] text-emerald-200"
                                                                >
                                                                    装配{slotName}
                                                                </button>
                                                            ))
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const res = 研习功法一步(character, current.ID || current.名称);
                                                                setActionFeedback(res.message);
                                                                if (res.ok && res.nextCharacter) onUpdateCharacter(res.nextCharacter, res.message);
                                                            }}
                                                            className="rounded border border-wuxia-gold/40 bg-wuxia-gold/15 px-2.5 py-1 text-[11px] text-wuxia-gold"
                                                        >
                                                            研习（-10精力）
                                                        </button>
                                                        {canBreakthrough && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const res = 突破功法重数(character, current.ID || current.名称);
                                                                    setActionFeedback(res.message);
                                                                    if (res.ok && res.nextCharacter) onUpdateCharacter(res.nextCharacter, res.message);
                                                                }}
                                                                className="rounded border border-purple-400/50 bg-purple-950/60 px-2.5 py-1 text-[11px] text-purple-200"
                                                            >
                                                                突破第 {current.当前重数 + 1} 层
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                                {actionFeedback && <div className="text-[11px] text-wuxia-cyan">{actionFeedback}</div>}
                                            </div>

                                            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                                                <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.limit}: {current.境界限制}</div>
                                                <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.breakthrough}: {current.突破条件 || '勤修参悟'}</div>
                                            </div>
                                        </div>

                                        {/* 差异化法门参数与最终结果 */}
                                        <div className="bg-black/40 border border-gray-800 rounded-xl p-4 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-[10px] text-gray-500 tracking-[0.2em]">{文案.params}</span>
                                                <span className="text-[10px] text-wuxia-gold">{paramView.archetypeBadge}</span>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2 text-[11px]">
                                                {paramView.cards.map((c, idx) => (
                                                    <div key={`mc-${idx}`} title={c.tooltip} className="border border-gray-800 rounded p-2 text-center">
                                                        <div className="text-[10px] text-gray-500">{c.label}</div>
                                                        <div className="font-mono font-bold text-wuxia-gold text-sm mt-0.5">{c.value}</div>
                                                        <div className="text-[9px] text-gray-400 mt-0.5 truncate">{c.sub}</div>
                                                    </div>
                                                ))}
                                            </div>
                                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                                                {paramView.cadenceItems.map((ci, idx) => (
                                                    <span key={`mci-${idx}`} title={ci.tooltip} className="border border-gray-800 rounded px-2 py-1 text-gray-300">
                                                        {ci.label}: {ci.value}
                                                    </span>
                                                ))}
                                            </div>
                                            <div className="rounded-lg border border-wuxia-gold/35 bg-wuxia-gold/10 p-2.5 text-[11px] space-y-1">
                                                <div className="font-bold text-wuxia-gold">◆ {paramView.finalResultLabel}</div>
                                                <div className="flex flex-wrap gap-1.5 font-mono text-wuxia-gold">
                                                    {paramView.finalResultBadges.map((b, idx) => (
                                                        <span key={`mfr-${idx}`} className="rounded bg-black/50 px-1.5 py-0.5 border border-wuxia-gold/30">{b}</span>
                                                    ))}
                                                </div>
                                                <div className="text-[10px] text-gray-300">{paramView.finalFormulaNote}</div>
                                            </div>
                                        </div>
                                    </>
                                );
                            })()}

                            {effects.length > 0 && (
                                <div className="bg-black/40 border border-gray-800 rounded-xl p-4">
                                    <div className="text-[10px] text-gray-500 tracking-[0.2em] mb-2">{文案.effects}</div>
                                    <div className="space-y-2">
                                        {effects.map((e, i) => (
                                            <div key={i} className="border border-gray-800 rounded p-2 text-[11px]">
                                                <div className="text-wuxia-cyan font-bold">{e.名称}</div>
                                                <div className="text-gray-400 mt-1">触发 {e.触发概率} · 持续 {e.持续时间}</div>
                                                <div className="text-gray-500 mt-1">间隔 {e.生效间隔} · 参数 {e.数值参数}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="text-center text-gray-600 text-xs py-10">{文案.choose}</div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MobileKungfuModal;
