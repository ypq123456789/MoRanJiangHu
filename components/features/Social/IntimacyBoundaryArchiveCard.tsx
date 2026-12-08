import React from 'react';
import { 评估亲密边界判定 } from '../../../utils/intimacyBoundary';

interface IntimacyBoundaryArchiveCardProps {
    archive: Record<string, any> | null | undefined;
    favorability?: number;
    placePrivacy?: number;
    isConsensual?: boolean;
    compact?: boolean;
}

interface 条件进度条Props {
    标签: string;
    当前值: number;
    阈值: number;
    状态文案: string;
    达标: boolean;
    未达标色调?: 'red' | 'amber' | 'pink';
    说明: string;
    compact?: boolean;
}

const 条件进度条: React.FC<条件进度条Props> = ({
    标签,
    当前值,
    阈值,
    状态文案,
    达标,
    未达标色调 = 'pink',
    说明,
    compact = false
}) => {
    const 差值 = Math.max(0, 阈值 - 当前值);
    const 徽章样式 = 达标
        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
        : 未达标色调 === 'red'
            ? 'border-red-500/40 bg-red-950/30 text-red-300'
            : 未达标色调 === 'amber'
                ? 'border-amber-500/40 bg-amber-950/30 text-amber-300'
                : 'border-fuchsia-500/40 bg-fuchsia-950/30 text-fuchsia-300';

    const 填充样式 = 达标
        ? 'bg-gradient-to-r from-emerald-600/80 to-emerald-400/80'
        : 未达标色调 === 'red'
            ? 'bg-gradient-to-r from-red-600/80 to-rose-400/80'
            : 未达标色调 === 'amber'
                ? 'bg-gradient-to-r from-amber-600/80 to-amber-400/80'
                : 'bg-gradient-to-r from-fuchsia-600/80 to-pink-400/80';

    return (
        <div
            title={说明}
            className={`cursor-help rounded border border-fuchsia-900/25 bg-black/35 ${compact ? 'p-2' : 'p-2.5'}`}
        >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className={compact ? 'text-[10px] font-bold text-fuchsia-200' : 'text-xs font-bold text-fuchsia-200'}>
                        {标签}
                    </span>
                    <span className={`rounded border px-1.5 py-0.5 ${compact ? 'text-[8px]' : 'text-[10px]'} ${徽章样式}`}>
                        {状态文案}
                    </span>
                </div>
                <div className={`font-mono ${compact ? 'text-[10px]' : 'text-xs'} text-fuchsia-100`}>
                    <span className="font-bold">{当前值}</span>
                    <span className="text-gray-400"> / 阈值 {阈值}</span>
                    {!达标 && <span className="ml-1 text-rose-300">(差 {差值})</span>}
                </div>
            </div>

            <div className="relative h-2 w-full rounded-full bg-white/10">
                <div
                    className={`h-full rounded-full transition-all duration-200 ${填充样式}`}
                    style={{ width: `${当前值}%` }}
                />
                <div
                    className="absolute -top-0.5 bottom-[-2px] w-0.5 rounded-full bg-white/80"
                    style={{ left: `calc(${阈值}% - 1px)` }}
                    title={`目标阈值：${阈值}`}
                />
            </div>

            <div className={`mt-1 text-gray-400 ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
                {说明}
            </div>
        </div>
    );
};

export const IntimacyBoundaryArchiveCard: React.FC<IntimacyBoundaryArchiveCardProps> = ({
    archive,
    favorability,
    placePrivacy,
    isConsensual = true,
    compact = false
}) => {
    if (!archive || typeof archive !== 'object') return null;

    const evalResult = 评估亲密边界判定({
        archive,
        好感度: favorability,
        场所私密度: placePrivacy,
        是否自愿: isConsensual
    });

    const 越界反应 = typeof archive.越界反应 === 'string' ? archive.越界反应.trim() : '';

    return (
        <div className={`social-intimacy-archive rounded-lg border border-fuchsia-900/35 bg-black/45 p-3 ${compact ? 'mb-4 space-y-2.5' : 'mb-5 space-y-3'}`}>
            {/* 头部：标题 + 自愿前提 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className={compact ? 'text-[9px] font-bold tracking-[0.18em] text-fuchsia-300' : 'text-[10px] font-bold tracking-[0.22em] text-fuchsia-300'}>
                        亲密边界档案
                    </span>
                    <span
                        title="由好感度(40%) + 场所私密度(25%) + 当前欲望值(35%)加权计算 ASD 当前值，对照各部位阈值循序渐进解锁。"
                        className={`cursor-help rounded border border-fuchsia-700/40 bg-fuchsia-950/20 text-fuchsia-300 ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
                    >
                        ASD 反荡妇机制
                    </span>
                </div>
                <span
                    title="双方自愿是前置条件；若存在迷晕、下药、胁迫等非自愿情况，不触发 ASD 反荡妇机制，按伤害/敌对处理。"
                    className={`cursor-help rounded-full border ${compact ? 'px-2 py-0.5 text-[9px]' : 'px-2.5 py-0.5 text-[10px]'} ${
                        evalResult.是否自愿
                            ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                            : 'border-red-500/45 bg-red-950/30 text-red-300'
                    }`}
                >
                    {evalResult.是否自愿 ? '前提：双方自愿' : '前提：非自愿（不触发 ASD）'}
                </span>
            </div>

            {/* 三大条件进度条 */}
            <div className="space-y-2">
                <条件进度条
                    标签="1. 好感度（最大前提）"
                    当前值={evalResult.好感度}
                    阈值={evalResult.好感阈值}
                    达标={evalResult.好感达标}
                    未达标色调="red"
                    状态文案={evalResult.好感达标 ? '已达标' : '未达标 · 强求降好感'}
                    说明="最大前提：不达阈值时任何亲密行为都无法发生，强行推进会直接降低好感。"
                    compact={compact}
                />
                <条件进度条
                    标签="2. 场所私密度"
                    当前值={evalResult.场所私密度}
                    阈值={evalResult.私密度阈值}
                    达标={evalResult.私密达标}
                    未达标色调="amber"
                    状态文案={evalResult.私密达标 ? '环境安全私密' : '私密度不足 · 需换场所'}
                    说明="结合当前房间与旁人在场人数；未达标时会克制推拒并提示转移到私密房间。"
                    compact={compact}
                />
                <条件进度条
                    标签="3. 当前欲望值"
                    当前值={evalResult.当前欲望值}
                    阈值={evalResult.欲望阈值}
                    达标={evalResult.欲望达标}
                    未达标色调="pink"
                    状态文案={evalResult.欲望达标 ? '氛围到位' : '欲拒还迎 · 可继续升温'}
                    说明="好感达标但欲望不足时不反感，表现为「没到时候、欲拒还迎」，可继续调情提升。"
                    compact={compact}
                />
            </div>

            {/* 4. ASD 反荡妇机制（加权当前值 + 部位阶梯） */}
            <div className={`rounded border border-fuchsia-900/30 bg-black/35 ${compact ? 'p-2' : 'p-3'}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <div className={compact ? 'text-[10px] font-bold text-fuchsia-200' : 'text-xs font-bold text-fuchsia-200'}>
                            4. ASD 反荡妇机制（循序渐进部位阶梯）
                        </div>
                        <div className={`text-gray-400 ${compact ? 'text-[8px]' : 'text-[10px]'}`}>
                            好感度(40%) + 场所私密度(25%) + 当前欲望值(35%) 加权得出当前值，过哪个部位阈值即可发生对应关系。
                        </div>
                    </div>
                    <div className="rounded border border-fuchsia-800/40 bg-black/40 px-2.5 py-1 text-right">
                        <div className={compact ? 'text-[8px] text-gray-400' : 'text-[9px] text-gray-400'}>ASD 当前值</div>
                        <div className={`font-mono font-bold text-fuchsia-200 ${compact ? 'text-sm' : 'text-base'}`}>
                            {evalResult.ASD当前值 !== null ? evalResult.ASD当前值 : '—'}
                        </div>
                    </div>
                </div>

                {/* ASD 总进度条 + 部位刻度 */}
                <div className="relative mb-2.5 h-2.5 w-full rounded-full bg-white/10">
                    <div
                        className={`h-full rounded-full transition-all duration-200 ${
                            evalResult.ASD当前值 !== null
                                ? 'bg-gradient-to-r from-fuchsia-600/85 via-pink-500/85 to-rose-400/85'
                                : 'bg-stone-500/40'
                        }`}
                        style={{ width: `${evalResult.ASD当前值 ?? 0}%` }}
                    />
                    {evalResult.部位阶梯.map((item) => (
                        <div
                            key={`tick_${item.部位}`}
                            className="absolute -top-0.5 bottom-[-2px] w-0.5 bg-white/65"
                            style={{ left: `${item.阈值}%` }}
                            title={`${item.部位}：ASD 阈值 ${item.阈值}`}
                        />
                    ))}
                </div>

                {/* 部位阶梯网格 */}
                <div className={`grid gap-1.5 ${compact ? 'grid-cols-3' : 'grid-cols-3 md:grid-cols-6'}`}>
                    {evalResult.部位阶梯.map((item) => (
                        <div
                            key={item.部位}
                            title={`${item.部位}（ASD 阈值 ${item.阈值}）：${
                                !evalResult.是否自愿
                                    ? '非自愿状态不触发 ASD 机制'
                                    : item.通过
                                        ? '三大前提与 ASD 阈值均已越过，可发生'
                                        : item.数值够但前置卡住
                                            ? 'ASD 分数已够，但好感 / 私密度 / 欲望前置尚未全部达标'
                                            : `还差 ${item.差值} 点 ASD 才可解锁`
                            }`}
                            className={`cursor-help rounded border p-1.5 text-center ${
                                item.通过
                                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                                    : item.数值够但前置卡住
                                        ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                                        : 'border-fuchsia-900/25 bg-black/30 text-gray-300'
                            }`}
                        >
                            <div className={compact ? 'text-[10px] font-bold' : 'text-[11px] font-bold'}>{item.部位}</div>
                            <div className={`font-mono text-gray-400 ${compact ? 'text-[9px]' : 'text-[10px]'}`}>阈值 {item.阈值}</div>
                            <div className={`mt-0.5 font-medium ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
                                {!evalResult.是否自愿
                                    ? '绕过ASD'
                                    : item.通过
                                        ? '✓ 可发生'
                                        : item.数值够但前置卡住
                                            ? '待前置达标'
                                            : `差 ${item.差值}`}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* 实时判定总结 */}
            <div
                className={`rounded border leading-relaxed ${compact ? 'p-2 text-[9px]' : 'p-2.5 text-[11px]'} ${
                    evalResult.状态 === 'ready'
                        ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
                        : evalResult.状态 === 'non_consensual' || evalResult.状态 === 'low_favor'
                            ? 'border-red-900/40 bg-red-950/20 text-red-200'
                            : evalResult.状态 === 'low_privacy'
                                ? 'border-amber-600/35 bg-amber-950/20 text-amber-200'
                                : 'border-fuchsia-800/35 bg-fuchsia-950/20 text-fuchsia-200'
                }`}
            >
                <div className="font-bold">当前判定：{evalResult.标题}</div>
                <div className="mt-0.5 opacity-85">{evalResult.描述}</div>
            </div>

            {越界反应 && (
                <div className={`rounded border border-red-900/35 bg-red-950/15 leading-relaxed text-red-100/85 ${compact ? 'p-1.5 text-[9px]' : 'p-2 text-[11px]'}`}>
                    <span className="font-bold text-red-300">越界反应：</span>{越界反应}
                </div>
            )}
        </div>
    );
};
