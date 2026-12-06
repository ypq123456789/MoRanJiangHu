import React, { useEffect, useRef, useState } from 'react';
import type { 玩家可见世界圣经概览 } from '../../../engine/storyV2/legacySaveBridge';

function Spoiler({ label, children }: { label: string; children: React.ReactNode }) {
    const [revealed, setRevealed] = useState(false);
    const timerRef = useRef<number | null>(null);

    const 清理长按 = () => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
        }
        setRevealed(false);
    };

    const 开始长按 = () => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
        }
        timerRef.current = window.setTimeout(() => {
            setRevealed(true);
        }, 380);
    };

    useEffect(() => () => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
        }
    }, []);

    return (
        <div
            onMouseUp={清理长按}
            onMouseLeave={清理长按}
            onTouchEnd={清理长按}
            onTouchCancel={清理长按}
            onBlur={清理长按}
            className="mt-2 space-y-2 select-none"
        >
            <button
                type="button"
                aria-label={`长按查看${label}`}
                aria-expanded={revealed}
                onMouseDown={开始长按}
                onTouchStart={开始长按}
                onKeyDown={(e) => {
                    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                        e.preventDefault();
                        开始长按();
                    }
                }}
                onKeyUp={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        清理长按();
                    }
                }}
                className="w-full rounded-xl border border-amber-500/25 bg-black/75 px-3 py-3 text-center backdrop-blur-[8px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-gold [html[data-theme='day']_&]:border-amber-900/20 [html[data-theme='day']_&]:bg-[#f2e8d5]/88"
            >
                <div className="text-xs font-serif tracking-[0.35em] text-amber-200/90 [html[data-theme='day']_&]:text-amber-950">
                    天机不可泄露
                </div>
                <div className="mt-1.5 text-[11px] text-gray-400 [html[data-theme='day']_&]:text-amber-800/80">
                    {revealed ? `正在揭示${label}（松开即隐）` : `长按查看${label}（松开即隐）`}
                </div>
            </button>
            {revealed && (
                <div className="rounded-xl border border-amber-500/25 bg-black/35 p-3 transition-opacity duration-150 [html[data-theme='day']_&]:border-amber-900/20 [html[data-theme='day']_&]:bg-amber-950/5">
                    {children}
                </div>
            )}
        </div>
    );
}

export function ActSolution({ act }: { act: 玩家可见世界圣经概览['公开分幕大纲'][number] }) {
    if (!act.主角目标与破局路径) return null;
    return (
        <div className="mt-2 text-xs leading-6 text-gray-300">
            <span>破局方向</span>
            <Spoiler key={act.主角目标与破局路径} label={`第 ${act.幕次} 幕破局方向`}>
                <p>{act.主角目标与破局路径}</p>
            </Spoiler>
        </div>
    );
}

export function WorldTiers({ tiers }: { tiers: 玩家可见世界圣经概览['空间阶梯'] }) {
    return (
        <Spoiler key={JSON.stringify(tiers)} label="天地空间阶梯">
            <div className="space-y-3">
                {tiers.map(tier => (
                    <div key={tier.层级序号} className="rounded-xl border border-gray-800 bg-black/35 p-3 text-xs leading-6 md:p-4">
                        <div className="font-bold text-amber-200">L{tier.层级序号} · {tier.层级名称}</div>
                        {tier.典型区域.length > 0 && <div className="mt-1 text-gray-400">代表地域：{tier.典型区域.join('、')}</div>}
                        {tier.准入壁垒 && <div className="text-gray-400">准入壁垒：{tier.准入壁垒}</div>}
                        {tier.核心资源与垄断者 && <div className="text-gray-400">核心资源与垄断者：{tier.核心资源与垄断者}</div>}
                        {tier.主要压迫冲突 && <div className="text-gray-300">主导冲突：{tier.主要压迫冲突}</div>}
                    </div>
                ))}
            </div>
        </Spoiler>
    );
}

type WorldBibleModuleTab = 'power' | 'geography' | 'society' | 'relics';

export function StructuredWorldBiblePanel({
    bible,
    compact = false
}: {
    bible?: 玩家可见世界圣经概览['世界设定集'];
    compact?: boolean;
}) {
    const [tab, setTab] = useState<WorldBibleModuleTab>('power');
    if (!bible) return null;
    const powerRules = bible.力量法则与禁忌 || [];
    const geos = bible.地理风物与特产 || [];
    const laws = bible.文明社会法则 || [];
    const relics = bible.关键奇物台账 || [];
    if (!powerRules.length && !geos.length && !laws.length && !relics.length) return null;

    const tabs: Array<{ id: WorldBibleModuleTab; label: string; count: number }> = [
        { id: 'power', label: '力量法则', count: powerRules.length },
        { id: 'geography', label: '地理风物', count: geos.length },
        { id: 'society', label: '文明社会', count: laws.length },
        { id: 'relics', label: '奇物台账', count: relics.length }
    ];

    return (
        <section className={compact
            ? 'rounded-3xl border border-wuxia-gold/20 bg-black/50 p-4 space-y-3'
            : 'rounded-2xl border border-wuxia-gold/25 bg-black/35 p-5 space-y-4'}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={compact ? 'text-xs font-bold tracking-[0.18em] text-wuxia-gold' : 'text-sm font-serif font-bold text-wuxia-gold tracking-[0.22em]'}>
                    结构化世界设定集
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {tabs.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setTab(item.id)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                                tab === item.id
                                    ? 'border-wuxia-gold/50 bg-wuxia-gold/15 text-wuxia-gold font-semibold'
                                    : 'border-gray-700/80 bg-black/30 text-gray-400 hover:border-wuxia-gold/30 hover:text-gray-200'
                            }`}
                        >
                            {item.label}（{item.count}）
                        </button>
                    ))}
                </div>
            </div>

            {tab === 'power' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {powerRules.length > 0 ? powerRules.map((rule, idx) => (
                        <div key={`power-${idx}`} className="rounded-xl border border-gray-800 bg-black/35 p-3.5 text-xs leading-6">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-amber-200">{rule.名称}</span>
                                {rule.层级或阶段 && (
                                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                                        {rule.层级或阶段}
                                    </span>
                                )}
                            </div>
                            {rule.核心法则 && <div className="mt-1.5 text-gray-300">{rule.核心法则}</div>}
                            {rule.禁忌与代价 && <div className="mt-1 text-red-300/90"><span className="text-gray-500">禁忌代价：</span>{rule.禁忌与代价}</div>}
                        </div>
                    )) : <div className="text-xs text-gray-500 italic">暂未记录独立力量法则条目。</div>}
                </div>
            )}

            {tab === 'geography' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {geos.length > 0 ? geos.map((geo, idx) => (
                        <div key={`geo-${idx}`} className="rounded-xl border border-gray-800 bg-black/35 p-3.5 text-xs leading-6">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-200">{geo.地域名称}</span>
                                {geo.所属大区 && <span className="text-[10px] text-gray-400">{geo.所属大区}</span>}
                            </div>
                            {geo.风貌与生态 && <div className="mt-1.5 text-gray-300">{geo.风貌与生态}</div>}
                            {geo.特产与资源 && <div className="mt-1 text-cyan-200/90"><span className="text-gray-500">特产资源：</span>{geo.特产与资源}</div>}
                            {geo.禁区与风险 && <div className="mt-1 text-amber-200/85"><span className="text-gray-500">禁区风险：</span>{geo.禁区与风险}</div>}
                        </div>
                    )) : <div className="text-xs text-gray-500 italic">暂未记录地理风物条目。</div>}
                </div>
            )}

            {tab === 'society' && (
                <div className="space-y-2">
                    {laws.length > 0 ? laws.map((law, idx) => (
                        <div key={`law-${idx}`} className="rounded-xl border border-gray-800 bg-black/35 px-3.5 py-2.5 text-xs leading-6 text-gray-300">
                            <span className="mr-2 font-mono text-wuxia-gold">0{idx + 1}.</span>{law}
                        </div>
                    )) : <div className="text-xs text-gray-500 italic">暂未记录独立社会法则。</div>}
                </div>
            )}

            {tab === 'relics' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {relics.length > 0 ? relics.map((relic, idx) => (
                        <div key={`relic-${idx}`} className="rounded-xl border border-gray-800 bg-black/35 p-3.5 text-xs leading-6">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-wuxia-gold">{relic.名称}</span>
                                <span className="rounded-full border border-wuxia-gold/30 px-2 py-0.5 text-[10px] text-wuxia-gold">{relic.品级与类别}</span>
                            </div>
                            <div className="mt-1 text-gray-400">当前传闻归属：{relic.当前归属}</div>
                            {relic.已知传闻 && <div className="mt-1 text-gray-300">{relic.已知传闻}</div>}
                        </div>
                    )) : <div className="text-xs text-gray-500 italic">暂未记录关键奇物台账。</div>}
                </div>
            )}
        </section>
    );
}
