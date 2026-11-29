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
