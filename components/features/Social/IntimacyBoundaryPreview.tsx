import React, { useEffect, useState } from 'react';
import { IntimacyBoundaryArchiveCard } from './IntimacyBoundaryArchiveCard';
import { 亲密边界原型预设表 } from '../../../utils/intimacyBoundary';

const 原型列表 = Object.values(亲密边界原型预设表);

export const IntimacyBoundaryPreview: React.FC = () => {
    const [theme, setTheme] = useState<'day' | 'night'>('day');
    const [selectedProto, setSelectedProto] = useState<string>('标准渐进型');
    const [是否自愿, set是否自愿] = useState<boolean>(true);
    const [好感度, set好感度] = useState<number>(68);
    const [私密度, set私密度] = useState<number>(88);
    const [欲望值, set欲望值] = useState<number>(62);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme === 'day' ? 'day' : 'dark');
    }, [theme]);

    const isDay = theme === 'day';

    const 构建原型档案 = (protoName: string) => {
        const preset = 亲密边界原型预设表[protoName] || 亲密边界原型预设表.标准渐进型;
        return {
            边界原型: preset.名称,
            ASD权重: { ...preset.默认权重 },
            好感阈值: preset.默认好感阈值,
            私密度阈值: preset.默认私密度阈值,
            欲望阈值: preset.默认欲望阈值,
            当前欲望值: 欲望值,
            ASD部位阈值: { ...preset.默认部位阈值 },
            越界反应: `【${preset.名称}】${preset.简介}`
        };
    };

    const 当前交互档案 = 构建原型档案(selectedProto);

    return (
        <div className={`min-h-screen p-5 transition-colors ${isDay ? 'bg-[#f6efe2] text-[#3f2118]' : 'bg-[#0b0a0e] text-stone-200'}`}>
            <div className="mx-auto max-w-5xl space-y-6">
                {/* 顶部控制条 */}
                <div className={`rounded-xl border p-4 ${isDay ? 'border-[#b88a4a]/40 bg-[#fffaf1] shadow-sm' : 'border-fuchsia-900/40 bg-black/50'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                            <h1 className="text-base font-bold tracking-wider">亲密边界原型 & 动态权重/部位排序预览</h1>
                            <p className={`mt-0.5 text-xs ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                                可在上方切换单个原型调试，下方同时列出全部 7 类原型在同一数值下的对比表现。
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                                isDay
                                    ? 'border-[#b88a4a]/50 bg-[#fff3df] text-[#6d3b14]'
                                    : 'border-fuchsia-700/50 bg-fuchsia-950/30 text-fuchsia-200'
                            }`}
                        >
                            切换为{isDay ? '夜间墨色' : '日间宣纸'}主题
                        </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs mb-3">
                        <label className="flex items-center gap-2 rounded border border-current/15 px-2.5 py-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={是否自愿}
                                onChange={(e) => set是否自愿(e.target.checked)}
                                className="accent-fuchsia-600"
                            />
                            <span>双方自愿（取消模拟迷晕/胁迫）</span>
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>好感度</span>
                                <span className="font-mono font-bold">{好感度}</span>
                            </div>
                            <input type="range" min={0} max={100} value={好感度} onChange={(e) => set好感度(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>场所私密度</span>
                                <span className="font-mono font-bold">{私密度}</span>
                            </div>
                            <input type="range" min={0} max={100} value={私密度} onChange={(e) => set私密度(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>当前欲望值</span>
                                <span className="font-mono font-bold">{欲望值}</span>
                            </div>
                            <input type="range" min={0} max={100} value={欲望值} onChange={(e) => set欲望值(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                        {原型列表.map((proto) => (
                            <button
                                key={proto.名称}
                                type="button"
                                onClick={() => setSelectedProto(proto.名称)}
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                    selectedProto === proto.名称
                                        ? (isDay
                                            ? 'border-[#8c2d5c] bg-[#8c2d5c] text-white'
                                            : 'border-fuchsia-500 bg-fuchsia-600 text-white')
                                        : (isDay
                                            ? 'border-[#b88a4a]/40 bg-white/80 text-[#5b193f] hover:bg-[#fff3df]'
                                            : 'border-fuchsia-900/40 bg-black/40 text-fuchsia-200 hover:bg-fuchsia-950/30')
                                }`}
                            >
                                {proto.名称}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 当前选中原型（桌面 + 移动） */}
                <div className="space-y-2">
                    <div className={`text-xs font-semibold tracking-wider ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                        当前选中原型：{selectedProto}（桌面端单行对齐效果）
                    </div>
                    <IntimacyBoundaryArchiveCard
                        archive={当前交互档案}
                        favorability={好感度}
                        placePrivacy={私密度}
                        isConsensual={是否自愿}
                    />
                </div>

                {/* 全部 7 种原型对比展示 */}
                <div className="space-y-4 pt-2 border-t border-current/15">
                    <div className={`text-sm font-bold tracking-wider ${isDay ? 'text-[#5b193f]' : 'text-fuchsia-200'}`}>
                        全原型同场对比总览（全部 {原型列表.length} 类）
                    </div>
                    <div className="space-y-5">
                        {原型列表.map((proto) => (
                            <div key={`all_${proto.名称}`} className="space-y-1.5">
                                <div className={`text-xs font-semibold ${isDay ? 'text-[#7a5230]' : 'text-stone-300'}`}>
                                    {proto.名称}（权重：好感 {proto.默认权重.好感}% / 私密度 {proto.默认权重.私密度}% / 欲望 {proto.默认权重.欲望}%）— {proto.简介}
                                </div>
                                <IntimacyBoundaryArchiveCard
                                    archive={构建原型档案(proto.名称)}
                                    favorability={好感度}
                                    placePrivacy={私密度}
                                    isConsensual={是否自愿}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default IntimacyBoundaryPreview;
