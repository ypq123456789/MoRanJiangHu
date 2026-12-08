import React, { useEffect, useState } from 'react';
import { IntimacyBoundaryArchiveCard } from './IntimacyBoundaryArchiveCard';

export const IntimacyBoundaryPreview: React.FC = () => {
    const [theme, setTheme] = useState<'day' | 'night'>('day');
    const [是否自愿, set是否自愿] = useState<boolean>(true);
    const [好感度, set好感度] = useState<number>(68);
    const [私密度, set私密度] = useState<number>(75);
    const [欲望值, set欲望值] = useState<number>(58);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme === 'day' ? 'day' : 'dark');
    }, [theme]);

    const isDay = theme === 'day';

    const 示例档案 = {
        好感阈值: 50,
        私密度阈值: 90,
        欲望阈值: 50,
        当前欲望值: 欲望值,
        ASD部位阈值: {
            亲吻: 30,
            抚摸: 40,
            手交: 55,
            口交: 65,
            阴道交: 80,
            肛交: 85
        },
        越界反应: '会后退、抿唇、低声拒绝，若对方强来则冷脸离开并降低好感。'
    };

    return (
        <div className={`min-h-screen p-5 transition-colors ${isDay ? 'bg-[#f6efe2] text-[#3f2118]' : 'bg-[#0b0a0e] text-stone-200'}`}>
            <div className="mx-auto max-w-4xl space-y-5">
                <div className={`rounded-xl border p-4 ${isDay ? 'border-[#b88a4a]/40 bg-[#fffaf1] shadow-sm' : 'border-fuchsia-900/40 bg-black/50'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                            <h1 className="text-base font-bold tracking-wider">极简亲密边界 & ASD 判定面板（正式组件同步预览）</h1>
                            <p className={`mt-0.5 text-xs ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                                直接渲染正式版 IntimacyBoundaryArchiveCard，拖动滑块可实时体验桌面端与移动端效果。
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

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                        <label className="flex items-center gap-2 rounded border border-current/15 px-2.5 py-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={是否自愿}
                                onChange={(e) => set是否自愿(e.target.checked)}
                                className="accent-fuchsia-600"
                            />
                            <span>双方自愿（取消即模拟迷晕/胁迫）</span>
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>好感度（阈值 50）</span>
                                <span className="font-mono font-bold">{好感度}</span>
                            </div>
                            <input type="range" min={0} max={100} value={好感度} onChange={(e) => set好感度(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>场所私密度（阈值 90）</span>
                                <span className="font-mono font-bold">{私密度}</span>
                            </div>
                            <input type="range" min={0} max={100} value={私密度} onChange={(e) => set私密度(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                        <label className="flex flex-col gap-1 rounded border border-current/15 px-2.5 py-1.5">
                            <div className="flex justify-between">
                                <span>当前欲望值（阈值 50）</span>
                                <span className="font-mono font-bold">{欲望值}</span>
                            </div>
                            <input type="range" min={0} max={100} value={欲望值} onChange={(e) => set欲望值(Number(e.target.value))} className="accent-fuchsia-600" />
                        </label>
                    </div>
                </div>

                <div className="space-y-2">
                    <div className={`text-xs font-semibold tracking-wider ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                        桌面端效果（SocialModal）
                    </div>
                    <IntimacyBoundaryArchiveCard
                        archive={示例档案}
                        favorability={好感度}
                        placePrivacy={私密度}
                        isConsensual={是否自愿}
                    />
                </div>

                <div className="space-y-2">
                    <div className={`text-xs font-semibold tracking-wider ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                        移动端紧凑效果（MobileSocial · 375px）
                    </div>
                    <div className="w-[375px] max-w-full">
                        <IntimacyBoundaryArchiveCard
                            archive={示例档案}
                            favorability={好感度}
                            placePrivacy={私密度}
                            isConsensual={是否自愿}
                            compact
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default IntimacyBoundaryPreview;
