import React, { useEffect, useState } from 'react';
import { IntimacyBoundaryArchiveCard } from './IntimacyBoundaryArchiveCard';
import { 亲密边界原型预设表, 获取经历档案对齐顺序 } from '../../../utils/intimacyBoundary';

const 原型列表 = Object.values(亲密边界原型预设表);

export const IntimacyBoundaryPreview: React.FC = () => {
    const [theme, setTheme] = useState<'day' | 'night'>('day');
    const [selectedProto, setSelectedProto] = useState<string>('传统保守型');
    const [是否已突破, set是否已突破] = useState<boolean>(false);
    const [是否自愿, set是否自愿] = useState<boolean>(true);
    const [好感度, set好感度] = useState<number>(72);
    const [私密度, set私密度] = useState<number>(90);
    const [欲望值, set欲望值] = useState<number>(65);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme === 'day' ? 'day' : 'dark');
    }, [theme]);

    const isDay = theme === 'day';

    const preset = 亲密边界原型预设表[selectedProto] || 亲密边界原型预设表.标准渐进型;
    const 示例档案 = {
        边界原型: preset.名称,
        ASD权重: { ...preset.默认权重 },
        好感阈值: preset.默认好感阈值,
        私密度阈值: preset.默认私密度阈值,
        欲望阈值: preset.默认欲望阈值,
        当前欲望值: 欲望值,
        ASD部位阈值: 是否已突破
            ? {
                ...preset.默认部位阈值,
                ...(selectedProto === '传统保守型'
                    ? { 拥抱: 18, 亲吻: 26, 抚摸: 36, 阴道交: 58, 足交: 62, 手交: 64, 乳交: 68, 股交: 70, 口交: 74, 肛交: 92 }
                    : {})
            }
            : { ...preset.默认部位阈值 },
        越界反应: `【${preset.名称}】会沉下脸低声提醒此处不妥，若强行继续则起身离开并冷落数日。`,
        对他人边界: {
            赵公子: {
                好感度: 82,
                边界原型: '欲望驱动型',
                ASD权重: { 好感: 25, 私密度: 20, 欲望: 55 },
                好感阈值: 45,
                私密度阈值: 75,
                欲望阈值: 40,
                当前欲望值: 78,
                越界反应: '面对赵公子的逼近，神色微乱却未真正推开。'
            }
        }
    };

    const 模拟其他在场角色 = [
        { name: '赵公子', isPresent: true },
        { name: '林师兄', isPresent: true }
    ];

    const 对齐十项顺序 = 获取经历档案对齐顺序({
        archive: 示例档案,
        是否已失贞: 是否已突破,
        已发生行为: 是否已突破 ? ['阴道交', '抚摸', '亲吻', '拥抱'] : []
    });
    const 经历记录列表 = 对齐十项顺序.map((类型) => {
        const 已发生 = 是否已突破 && (类型 === '阴道交' || 类型 === '抚摸' || 类型 === '亲吻' || 类型 === '拥抱');
        return {
            类型,
            是否已发生: 已发生,
            第一次对象: 已发生 ? '玩家' : undefined,
            第一次时间: 已发生 ? '2026:03:15:21:30' : undefined,
            第一次描述: 已发生 ? `在静室之中与玩家初次${类型}。` : undefined
        };
    });

    const 已发生列表 = 经历记录列表.filter((r) => r.是否已发生).map((r) => r.类型);

    return (
        <div className={`min-h-screen p-5 transition-colors ${isDay ? 'bg-[#f6efe2] text-[#3f2118]' : 'bg-[#0b0a0e] text-stone-200'}`}>
            <div className="mx-auto max-w-4xl space-y-5">
                {/* 顶部调试控制栏 */}
                <div className={`rounded-xl border p-4 ${isDay ? 'border-[#b88a4a]/40 bg-[#fffaf1] shadow-sm' : 'border-fuchsia-900/40 bg-black/50'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                            <h1 className="text-base font-bold tracking-wider">完整「香闺秘档」本地预览</h1>
                            <p className={`mt-0.5 text-xs ${isDay ? 'text-[#7a5230]' : 'text-stone-400'}`}>
                                完整还原 NSFW经历档案（10 项全对齐）+ 亲密边界档案（7 大原型 / 10 项单行连线 / 突破前后对比）。
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => set是否已突破((v) => !v)}
                                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                                    是否已突破
                                        ? 'border-pink-600 bg-pink-600 text-white'
                                        : (isDay ? 'border-[#b88a4a]/50 bg-[#fff3df] text-[#6d3b14]' : 'border-pink-700/50 bg-pink-950/30 text-pink-200')
                                }`}
                            >
                                {是否已突破 ? '当前：已破处/已有亲密' : '当前：未突破（守身如玉）'}
                            </button>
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
                        {原型列表.map((p) => (
                            <button
                                key={p.名称}
                                type="button"
                                onClick={() => setSelectedProto(p.名称)}
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                                    selectedProto === p.名称
                                        ? (isDay
                                            ? 'border-[#8c2d5c] bg-[#8c2d5c] text-white'
                                            : 'border-fuchsia-500 bg-fuchsia-600 text-white')
                                        : (isDay
                                            ? 'border-[#b88a4a]/40 bg-white/80 text-[#5b193f] hover:bg-[#fff3df]'
                                            : 'border-fuchsia-900/40 bg-black/40 text-fuchsia-200 hover:bg-fuchsia-950/30')
                                }`}
                            >
                                {p.名称}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 完整香闺秘档面板本体 */}
                <div className={`rounded-xl border p-5 ${isDay ? 'border-[#9d5a7c]/30 bg-[#fffaf1] shadow-sm' : 'border-pink-900/40 bg-black/60'}`}>
                    <div className="mb-4 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className={`text-sm font-bold tracking-wider ${isDay ? 'text-[#5b193f]' : 'text-pink-300'}`}>
                                ♥ 香闺秘档
                            </span>
                            <span className="rounded border border-pink-500/35 bg-pink-500/10 px-2 py-0.5 font-mono text-[10px] tracking-[0.2em] text-pink-500">
                                TOP SECRET
                            </span>
                        </div>
                        <span className={`rounded border px-2.5 py-0.5 text-[11px] font-medium ${
                            是否已突破
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                                : 'border-pink-500/30 bg-pink-500/10 text-pink-500'
                        }`}>
                            {是否已突破 ? '● 已有亲密' : '● 守身如玉'}
                        </span>
                    </div>

                    {/* NSFW经历档案（单行 10 项） */}
                    <div className="social-intimacy-archive mb-5 rounded-lg border border-pink-900/35 bg-black/45 p-3">
                        <div className="mb-2.5 flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold tracking-[0.22em] text-pink-300">NSFW经历档案</span>
                            <span className={`rounded border px-2 py-0.5 text-[10px] ${
                                是否已突破
                                    ? 'border-amber-500/40 text-amber-400 bg-amber-950/20'
                                    : 'border-pink-700/40 text-pink-300 bg-pink-950/20'
                            }`}>
                                {是否已突破 ? '已失贞' : '未失贞'}
                            </span>
                        </div>
                        <div
                            className="grid gap-1"
                            style={{ gridTemplateColumns: `repeat(${经历记录列表.length}, minmax(0, 1fr))` }}
                        >
                            {经历记录列表.map((record) => (
                                <div
                                    key={record.类型}
                                    title={record.是否已发生 ? `对象：${record.第一次对象} · 时间：${record.第一次时间}\n${record.第一次描述}` : `${record.类型}：尚未发生`}
                                    className="social-intimacy-record cursor-help rounded border border-pink-900/25 bg-black/35 px-1 py-1.5 text-center min-w-0"
                                >
                                    <div className="text-xs font-bold text-pink-300 truncate">{record.类型}</div>
                                    <div className="mt-1 flex items-center justify-center">
                                        <span className={`rounded border px-1 py-0.5 text-[9px] font-bold whitespace-nowrap ${
                                            record.是否已发生
                                                ? 'border-pink-500/35 bg-pink-500/12 text-pink-700'
                                                : 'border-stone-300 bg-[#fff8ec] text-stone-700'
                                        }`}>
                                            {record.是否已发生 ? '已发生' : '未发生'}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* 亲密边界档案 */}
                    <IntimacyBoundaryArchiveCard
                        archive={示例档案}
                        npcKey={selectedProto}
                        playerName="陆沉"
                        presentOtherTargets={模拟其他在场角色}
                        favorability={好感度}
                        placePrivacy={私密度}
                        isConsensual={是否自愿}
                        hasBrokenVirginity={是否已突破}
                        occurredActs={已发生列表}
                    />
                </div>
            </div>
        </div>
    );
};

export default IntimacyBoundaryPreview;
