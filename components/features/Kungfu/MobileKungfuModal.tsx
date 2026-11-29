import React, { useEffect, useMemo, useState } from 'react';
import { 功法结构 } from '../../../models/kungfu';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import { 获取题材界面文案 } from '../../../utils/resourceLabels';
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
    计算功法数值明细,
    获取功法数值悬浮说明,
    研习功法一步,
    突破功法重数
} from '../../../utils/cultivationSystem';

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
    const 使用自定义类别 = 是否自定义模式运行时配置(runtimeProfile, topicMode as 题材模式类型 | undefined);
    // 官方模式保持移动端历史展示（直接渲染原始类别），仅自定义模式包走统一类别换源
    const 显示类别 = (value?: string) => (
        使用自定义类别 ? 格式化能力类别(value, topicMode as 题材模式类型 | undefined, runtimeProfile) : value
    );
    const safeSkills = useMemo(() => (Array.isArray(skills) ? skills : []), [skills]);
    const [selectedId, setSelectedId] = useState<string | null>(safeSkills.length > 0 ? safeSkills[0].ID : null);
    const [actionFeedback, setActionFeedback] = useState<string>('');
    const slots = useMemo(
        () => 规范化功法装配(safeSkills, character?.功法装配),
        [safeSkills, character?.功法装配]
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

                            <div className="bg-black/40 border border-gray-800 rounded-xl p-4 space-y-2">
                                <div className="text-[10px] text-gray-500 tracking-[0.2em]">{文案.params}</div>
                                <div className="grid grid-cols-2 gap-2 text-[11px]">
                                    <div title={获取功法数值悬浮说明('基础伤害', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">{文案.baseValue}: {current.基础伤害}</div>
                                    <div title={获取功法数值悬浮说明('属性加成', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">属性加成: x{current.加成系数 || 0} ({current.加成属性 || '力量'})</div>
                                    <div title={获取功法数值悬浮说明('灵力系数', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">{文案.energyFactor}: x{current.内力系数}</div>
                                    <div title={获取功法数值悬浮说明('施展耗时', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">{文案.castTime}: {current.施展耗时}</div>
                                    <div title={获取功法数值悬浮说明('冷却时间', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">{文案.cooldown}: {current.冷却时间}</div>
                                    <div title={获取功法数值悬浮说明('消耗数值', current, character)} className="border border-gray-800 rounded p-2 text-gray-300">{文案.cost}: {current.消耗数值}{current.消耗类型}</div>
                                    <div className="border border-gray-800 rounded p-2 text-gray-300 col-span-2">{文案.target}: {current.目标类型}({current.最大目标数})</div>
                                </div>
                                {(() => {
                                    const equippedSlot = 查询功法已装配槽位(slots, current);
                                    const detail = 计算功法数值明细(current, equippedSlot);
                                    const allowedSlots = 判定功法适用槽位(current);
                                    const canBreakthrough = current.当前熟练度 >= Math.max(current.升级经验 || 100, 1) && current.当前重数 < (current.最高重数 || 10);
                                    return (
                                        <div className="pt-2 space-y-2 border-t border-gray-800/80">
                                            <div className="text-[11px] text-emerald-300 font-mono flex flex-wrap gap-2">
                                                {detail.攻击力 > 0 && <span>攻击+{detail.攻击力}</span>}
                                                {detail.防御力 > 0 && <span>防御+{detail.防御力}</span>}
                                                {detail.身法 > 0 && <span>身法+{detail.身法}</span>}
                                                {detail.气血上限 > 0 && <span>气血+{detail.气血上限}</span>}
                                                {detail.灵力上限 > 0 && <span>灵力+{detail.灵力上限}</span>}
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
                                                                onUpdateCharacter({ ...character, 功法装配: nextSlots }, msg);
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
                                                                    const res = 装配功法到槽位(safeSkills, slots, current, slotName);
                                                                    setActionFeedback(res.message);
                                                                    onUpdateCharacter({ ...character, 功法装配: res.slots }, res.message);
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
                                    );
                                })()}
                            </div>

                            <div className="bg-black/40 border border-gray-800 rounded-xl p-4">
                                <div className="flex justify-between text-[10px] text-gray-500 mb-1">
                                    <span>{文案.progress}</span>
                                    <span className="font-mono text-gray-300">{current.当前熟练度}/{current.升级经验}</span>
                                </div>
                                <div className="h-2 bg-gray-900 border border-gray-800 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-wuxia-gold"
                                        style={{ width: `${Math.min((current.当前熟练度 / Math.max(current.升级经验, 1)) * 100, 100)}%` }}
                                    />
                                </div>
                                <div className="grid grid-cols-1 gap-2 mt-3 text-[11px]">
                                    <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.breakthrough}: {current.突破条件 || '无'}</div>
                                    <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.limit}: {current.境界限制 || '无'}</div>
                                    <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.direction}: {current.大成方向 || '暂无'}</div>
                                    <div className="border border-gray-800 rounded p-2 text-gray-300">{文案.maxed}: {current.圆满效果 || '暂无'}</div>
                                </div>
                            </div>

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
