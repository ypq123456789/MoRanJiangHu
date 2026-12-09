import React, { useEffect, useMemo, useState } from 'react';
import { 按原型校准亲密边界档案, 构建默认亲密边界档案, 评估亲密边界判定 } from '../../../utils/intimacyBoundary';

export interface 亲密边界目标选项 {
    name: string;
    label?: string;
    isPresent?: boolean;
}

interface IntimacyBoundaryArchiveCardProps {
    archive: Record<string, any> | null | undefined;
    npcKey?: string;
    playerName?: string;
    presentOtherTargets?: 亲密边界目标选项[];
    favorability?: number;
    placePrivacy?: number;
    isConsensual?: boolean;
    hasBrokenVirginity?: boolean;
    occurredActs?: string[];
    firstIntimacyRecords?: any[];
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
        ? 'bg-gradient-to-r from-emerald-600/85 to-emerald-400/85'
        : 未达标色调 === 'red'
            ? 'bg-gradient-to-r from-red-600/85 to-rose-400/85'
            : 未达标色调 === 'amber'
                ? 'bg-gradient-to-r from-amber-600/85 to-amber-400/85'
                : 'bg-gradient-to-r from-fuchsia-600/85 to-pink-400/85';

    const 刻度线颜色 = 达标 ? '#10b981' : '#e11d48';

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
                    {!达标 && <span className="ml-1 font-semibold text-rose-400">(差 {差值})</span>}
                </div>
            </div>

            {/* 进度条底槽：显式边框与中性底色，确保日间浅底和夜间深底都清晰可见 */}
            <div className="relative mt-2 mb-1 h-2.5 w-full rounded-full border border-stone-500/35 bg-stone-500/20">
                <div
                    className={`h-full rounded-full transition-all duration-200 ${填充样式}`}
                    style={{ width: `${当前值}%` }}
                />
                {/* 醒目的目标阈值竖线 + 顶部小菱形标记 */}
                <div
                    className="pointer-events-none absolute -top-1.5 bottom-[-4px] flex flex-col items-center"
                    style={{ left: `calc(${阈值}% - 4px)`, width: '8px' }}
                    title={`目标阈值：${阈值}`}
                >
                    <div
                        className="h-2 w-2 rotate-45 rounded-[1px] border border-white/80 shadow-sm"
                        style={{ backgroundColor: 刻度线颜色 }}
                    />
                    <div
                        className="w-[2.5px] flex-1 rounded-full shadow-sm"
                        style={{ backgroundColor: 刻度线颜色 }}
                    />
                </div>
            </div>

            <div className={`mt-1.5 text-gray-400 ${compact ? 'text-[9px]' : 'text-[10px]'}`}>
                {说明}
            </div>
        </div>
    );
};

export const IntimacyBoundaryArchiveCard: React.FC<IntimacyBoundaryArchiveCardProps> = ({
    archive,
    npcKey,
    playerName,
    presentOtherTargets = [],
    favorability,
    placePrivacy,
    isConsensual = true,
    hasBrokenVirginity,
    occurredActs,
    firstIntimacyRecords,
    compact = false
}) => {
    const [selectedTarget, setSelectedTarget] = useState<string>('__player__');

    useEffect(() => {
        setSelectedTarget('__player__');
    }, [npcKey]);

    const 是否缺失原始档案 = !archive || typeof archive !== 'object' || Object.keys(archive).length === 0;
    const 基础档案 = useMemo(() => (
        是否缺失原始档案
            ? 构建默认亲密边界档案({
                是否已失贞: hasBrokenVirginity,
                已发生行为: occurredActs
            })
            : (archive as Record<string, any>)
    ), [是否缺失原始档案, archive, hasBrokenVirginity, occurredActs]);

    const 可选他人列表 = useMemo(() => {
        const map = new Map<string, 亲密边界目标选项>();
        presentOtherTargets.forEach((t) => {
            const name = typeof t?.name === 'string' ? t.name.trim() : '';
            const label = typeof t?.label === 'string' && t.label.trim() ? t.label.trim() : name;
            if (name) map.set(name, { name, label, isPresent: t.isPresent !== false });
        });
        const othersMap = 基础档案?.对他人边界 && typeof 基础档案.对他人边界 === 'object' && !Array.isArray(基础档案.对他人边界)
            ? 基础档案.对他人边界 as Record<string, any>
            : {};
        Object.keys(othersMap).forEach((rawName) => {
            const name = rawName.trim();
            if (name && !map.has(name)) {
                map.set(name, { name, label: name, isPresent: false });
            }
        });
        return Array.from(map.values());
    }, [presentOtherTargets, 基础档案]);

    const selectedTargetOption = 可选他人列表.find((t) => t.name === selectedTarget);
    const 是否查看他人 = selectedTarget !== '__player__' && Boolean(selectedTargetOption);
    const selectedTargetLabel = selectedTargetOption?.label || selectedTarget;
    const 他人独立档案 = 是否查看他人 && 基础档案.对他人边界 && typeof 基础档案.对他人边界 === 'object'
        ? (基础档案.对他人边界 as Record<string, any>)[selectedTarget]
        : null;
    const 有他人独立档案 = Boolean(他人独立档案 && typeof 他人独立档案 === 'object');

    const 他人已发生行为 = useMemo(() => {
        if (!是否查看他人 || !Array.isArray(firstIntimacyRecords)) return [] as string[];
        const targetKeys = new Set([selectedTarget, selectedTargetLabel].map((s) => s.trim()).filter(Boolean));
        return firstIntimacyRecords
            .filter((r: any) => {
                if (!r?.是否已发生 || !r?.类型) return false;
                const objName = typeof r?.第一次对象 === 'string' ? r.第一次对象.trim() : '';
                return objName ? targetKeys.has(objName) : false;
            })
            .map((r: any) => String(r.类型).trim());
    }, [是否查看他人, firstIntimacyRecords, selectedTarget, selectedTargetLabel]);

    const 他人已失贞 = 他人已发生行为.includes('阴道交');

    const 生效档案 = 是否查看他人
        ? (有他人独立档案
            ? (() => {
                const sameProto = !他人独立档案.边界原型 || 他人独立档案.边界原型 === 基础档案.边界原型;
                const baseThresholds = 他人独立档案.ASD部位阈值
                    || (sameProto ? 基础档案.ASD部位阈值 : undefined);
                return 按原型校准亲密边界档案(
                    {
                        ...基础档案,
                        ...他人独立档案,
                        ASD部位阈值: baseThresholds
                    },
                    {
                        是否已失贞: 他人已失贞,
                        已发生行为: new Set(他人已发生行为)
                    }
                );
            })()
            : {
                ...基础档案,
                当前欲望值: 10
            })
        : 基础档案;

    const 生效好感 = 是否查看他人
        ? (Number.isFinite(Number(他人独立档案?.好感度)) ? Number(他人独立档案.好感度) : 0)
        : favorability;

    const evalResult = 评估亲密边界判定({
        archive: 生效档案,
        好感度: 生效好感,
        场所私密度: placePrivacy,
        是否自愿: isConsensual,
        是否已失贞: 是否查看他人 ? 他人已失贞 : hasBrokenVirginity,
        已发生行为: 是否查看他人 ? 他人已发生行为 : occurredActs
    });

    const 越界反应 = typeof 生效档案.越界反应 === 'string' ? 生效档案.越界反应.trim() : '';
    const stepCount = evalResult.部位阶梯.length;
    const 主角展示名 = playerName?.trim() ? `主角 (${playerName.trim()})` : '主角（默认）';

    return (
        <div className={`social-intimacy-archive rounded-lg border border-fuchsia-900/35 bg-black/45 p-3 ${compact ? 'mb-4 space-y-2.5' : 'mb-5 space-y-3'}`}>
            {/* 头部：标题 + 自愿前提 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className={compact ? 'text-[9px] font-bold tracking-[0.18em] text-fuchsia-300' : 'text-[10px] font-bold tracking-[0.22em] text-fuchsia-300'}>
                        亲密边界档案
                    </span>
                    <span
                        title={`由好感度(${evalResult.权重.好感}%) + 场所私密度(${evalResult.权重.私密度}%) + 当前欲望值(${evalResult.权重.欲望}%)加权计算 ASD 当前值，对照各部位阈值循序渐进解锁。`}
                        className={`cursor-help rounded border border-fuchsia-700/40 bg-fuchsia-950/20 text-fuchsia-300 ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
                    >
                        ASD 反荡妇机制
                    </span>
                    <span
                        title={evalResult.原型简介}
                        className={`cursor-help rounded border border-pink-700/40 bg-pink-950/20 text-pink-200 ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
                    >
                        {evalResult.边界原型}
                    </span>
                    {是否缺失原始档案 && (
                        <span
                            title="该角色尚未写入独立亲密边界档案，当前以默认原型与实时状态基线推演"
                            className={`cursor-help rounded border border-amber-600/35 bg-amber-950/25 text-amber-200/90 ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
                        >
                            基线推演
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {可选他人列表.length > 0 && (
                        <select
                            aria-label="切换亲密边界判定对象"
                            value={是否查看他人 ? selectedTarget : '__player__'}
                            onChange={(e) => setSelectedTarget(e.target.value)}
                            title="默认针对主角判定；可切换其他在场或已记录角色（适用于 NTR 场景观察）"
                            className={`rounded border border-fuchsia-700/50 bg-[#3a1228] text-fuchsia-100 outline-none focus:border-fuchsia-400 cursor-pointer ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}
                        >
                            <option value="__player__">对象：{主角展示名}</option>
                            {可选他人列表.map((t) => (
                                <option key={t.name} value={t.name}>
                                    对象：{t.label || t.name}{t.isPresent ? '（在场）' : '（已建档）'}
                                </option>
                            ))}
                        </select>
                    )}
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
            </div>

            {是否查看他人 && !有他人独立档案 && (
                <div className={`rounded border border-amber-600/35 bg-amber-950/20 text-amber-200/90 ${compact ? 'px-2 py-1 text-[9px]' : 'px-2.5 py-1.5 text-[10px]'}`}>
                    当前尚未单独记录对「{selectedTargetLabel}」的专属边界，暂按初始好感 0 与基线门槛推演（NTR 剧情触发后将自动写入独立数值）。
                </div>
            )}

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

            {/* 4. ASD 反荡妇机制（加权当前值 + 部位刻度连线 + 阶梯卡片） */}
            <div className={`rounded border border-fuchsia-900/30 bg-black/35 ${compact ? 'p-2' : 'p-3'}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <div className={compact ? 'text-[10px] font-bold text-fuchsia-200' : 'text-xs font-bold text-fuchsia-200'}>
                            4. ASD 反荡妇机制（循序渐进部位阶梯）
                        </div>
                        <div className={`text-gray-400 ${compact ? 'text-[8px]' : 'text-[10px]'}`}>
                            好感度({evalResult.权重.好感}%) + 场所私密度({evalResult.权重.私密度}%) + 当前欲望值({evalResult.权重.欲望}%) 加权得出当前值，刻度线已直连下方对应部位。
                        </div>
                    </div>
                    <div className="rounded border border-fuchsia-800/40 bg-black/40 px-2.5 py-1 text-right">
                        <div className={compact ? 'text-[8px] text-gray-400' : 'text-[9px] text-gray-400'}>ASD 当前值</div>
                        <div className={`font-mono font-bold text-fuchsia-200 ${compact ? 'text-sm' : 'text-base'}`}>
                            {evalResult.ASD当前值 !== null ? evalResult.ASD当前值 : '—'}
                        </div>
                    </div>
                </div>

                {/* ASD 总进度条 + 醒目部位刻度点 */}
                <div className="relative h-3 w-full rounded-full border border-stone-500/35 bg-stone-500/20">
                    <div
                        className={`h-full rounded-full transition-all duration-200 ${
                            evalResult.ASD当前值 !== null
                                ? 'bg-gradient-to-r from-fuchsia-600/85 via-pink-500/85 to-rose-400/85'
                                : 'bg-stone-500/40'
                        }`}
                        style={{ width: `${evalResult.ASD当前值 ?? 0}%` }}
                    />
                    {evalResult.部位阶梯.map((item) => {
                        const 已过刻度 = evalResult.是否自愿 && (evalResult.ASD当前值 ?? 0) >= item.阈值;
                        return (
                            <div
                                key={`tick_${item.部位}`}
                                className="pointer-events-none absolute -top-1 bottom-[-3px] flex flex-col items-center"
                                style={{ left: `calc(${item.阈值}% - 4px)`, width: '8px' }}
                                title={`${item.部位}：ASD 阈值 ${item.阈值}`}
                            >
                                <div
                                    className="h-2 w-2 rounded-full border border-white/90 shadow-sm"
                                    style={{ backgroundColor: 已过刻度 ? '#10b981' : '#be185d' }}
                                />
                                <div
                                    className="w-[2px] flex-1 rounded-full"
                                    style={{ backgroundColor: 已过刻度 ? '#10b981' : '#be185d' }}
                                />
                            </div>
                        );
                    })}
                </div>

                {/* SVG 刻度连线层：桌面端把进度条上的每个阈值点精确连到下方单行各卡片中心 */}
                {stepCount > 0 && (
                    <div className={compact ? 'hidden' : 'w-full h-6 overflow-visible'}>
                        <svg
                            viewBox="0 0 600 24"
                            preserveAspectRatio="none"
                            className="h-full w-full"
                            aria-hidden="true"
                        >
                            {evalResult.部位阶梯.map((item, idx) => {
                                const xTop = item.阈值 * 6;
                                const xBottom = ((idx + 0.5) / stepCount) * 600;
                                const 已过 = evalResult.是否自愿 && (evalResult.ASD当前值 ?? 0) >= item.阈值;
                                const color = item.通过
                                    ? '#10b981'
                                    : 已过
                                        ? '#d97706'
                                        : '#be185d';
                                return (
                                    <g key={`link_${item.部位}`}>
                                        <path
                                            d={`M ${xTop} 0 C ${xTop} 12, ${xBottom} 12, ${xBottom} 24`}
                                            fill="none"
                                            stroke={color}
                                            strokeWidth={item.通过 || 已过 ? 2 : 1.5}
                                            strokeDasharray={item.通过 || 已过 ? undefined : '3 3'}
                                            opacity={item.通过 || 已过 ? 0.9 : 0.65}
                                        />
                                        <circle cx={xBottom} cy={23} r={2.2} fill={color} />
                                    </g>
                                );
                            })}
                        </svg>
                    </div>
                )}

                {/* 部位阶梯网格：桌面端强制单行 repeat(stepCount, 1fr) 避开全局 md:grid-cols-6 覆盖，确保与上方 SVG 连线严格对齐 */}
                <div
                    className={`grid ${compact ? 'mt-2 grid-cols-3 gap-1.5' : 'mt-0 gap-1'}`}
                    style={!compact && stepCount > 0 ? { gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))` } : undefined}
                >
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
                            className={`cursor-help rounded border text-center min-w-0 ${compact ? 'p-1.5' : 'px-0.5 py-1.5'} ${
                                item.通过
                                    ? 'border-emerald-500/45 bg-emerald-950/25 text-emerald-200'
                                    : item.数值够但前置卡住
                                        ? 'border-amber-500/45 bg-amber-950/20 text-amber-200'
                                        : 'border-fuchsia-900/25 bg-black/30 text-gray-300'
                            }`}
                        >
                            <div className={compact ? 'text-[11px] font-bold truncate' : 'text-xs font-bold truncate'}>{item.部位}</div>
                            <div className={`social-asd-ladder-meta mt-0.5 font-mono leading-tight whitespace-nowrap ${compact ? 'text-[9px]' : 'text-[9px]'} text-gray-400`}>
                                <span>阈值{item.阈值}</span>
                                {!evalResult.是否自愿 ? (
                                    <span className="ml-0.5 text-red-400">(绕过)</span>
                                ) : item.通过 ? null : item.数值够但前置卡住 ? (
                                    <span className="ml-0.5 text-amber-400">(前置)</span>
                                ) : (
                                    <span className="ml-0.5 text-rose-400">(差{item.差值})</span>
                                )}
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
