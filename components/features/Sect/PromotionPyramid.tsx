import React from 'react';

/**
 * 晋升金字塔：把「职级」（晋升之路的层级）与「职务」（成员具体负责什么）分开显示。
 *
 * - 职级：来自 rankLadder（掌门/长老/执事/内门弟子/外门弟子/杂役弟子），决定纵向层级。
 * - 职务：成员身份里的具体职责（外务执事/掌事师叔/守山弟子），显示在人名旁边，不与职级混为一谈。
 *
 * 玩家反馈（2026-12-05）：上面一张图列出一堆层，下面另有一份「晋升条件」只显示 3 层，两边对不上，
 * 而且每行职级名前面还顶着内部序号。现在合并成**一层一行**：职级名 + 同门 + 晋升条件（累计贡献 / 特权 / 状态）
 * 全在同一行，层级一律按当前题材的完整梯队倒序列出（空层也保留，否则那一层的门槛就没了）。
 */
export interface 金字塔层级 {
    rank: string;
    lvl: number;
    required?: number;
    perks?: string[];
}

const 职级同义词映射表: Array<{ pattern: RegExp; candidates: string[] }> = [
    { pattern: /副掌门|副宗主|副门主|副帮主|副阁主|副庄主|副教主|少掌门|少宗主|少庄主|少主/u, candidates: ['副掌门', '长老'] },
    { pattern: /掌门|宗主|门主|帮主|庄主|阁主|谷主|教主|岛主|盟主|家主|掌教|观主|方丈|住持|领袖|首领/u, candidates: ['掌门', '队长', '负责人', '营地统治者'] },
    { pattern: /太上|长老|首座|护法|堂主|峰主|院主|掌事师[叔伯]|传功师[叔伯]|师叔祖|师伯|师叔/u, candidates: ['长老', '执事'] },
    { pattern: /执事|管事|掌事|教习|总管|司务|值守|巡守|典座|知客/u, candidates: ['执事', '内门弟子', '外门弟子'] },
    { pattern: /真传|亲传|嫡传|首席弟子|大师兄|大师姐/u, candidates: ['真传弟子', '内门弟子'] },
    { pattern: /核心成员|骨干/u, candidates: ['长老', '内门弟子', '资深者', '项目骨干', '营地骨干'] },
    { pattern: /内门/u, candidates: ['内门弟子', '弟子'] },
    { pattern: /外门/u, candidates: ['外门弟子', '弟子'] },
    { pattern: /杂役|记名|挂名|仆役|洒扫|火工|药童|书童|门丁/u, candidates: ['杂役弟子', '外门弟子'] },
    { pattern: /^弟子$|门下弟子|普通弟子|宗门成员|门派成员/u, candidates: ['外门弟子', '杂役弟子'] }
];

const 推断同义职级 = (身份: string, 可选职级: Set<string>): string | null => {
    for (const rule of 职级同义词映射表) {
        if (!rule.pattern.test(身份)) continue;
        for (const candidate of rule.candidates) {
            if (可选职级.has(candidate)) return candidate;
        }
    }
    return null;
};

export const 按职级分组 = (
    ladder: 金字塔层级[],
    members: Array<{ 姓名?: string; 身份?: string; 头像图片URL?: string }>,
    规范化: (rank: string) => string
): Map<string, Array<{ 姓名: string; 职务: string; 头像?: string }>> => {
    const 分组 = new Map<string, Array<{ 姓名: string; 职务: string; 头像?: string }>>();
    for (const { rank } of ladder) {
        const 职级 = 规范化(rank);
        if (职级) 分组.set(职级, []);
    }
    const 可选职级 = new Set(分组.keys());
    for (const mem of members) {
        const 身份 = String(mem?.身份 || '').trim();
        if (!身份) continue;
        // 优先精确子串命中职级；未命中时按宗门常见称谓（如内门师姐/掌事师叔/藏经阁值守）映射到对应职级层，原称谓保留为具体职务。
        const 直接命中 = ladder
            .map(({ rank }) => ({ rank: 规范化(rank), 原始: rank }))
            .filter(({ rank }) => rank && 身份.includes(rank))
            .sort((a, b) => b.原始.length - a.原始.length)[0];
        const 同义职级 = 直接命中 ? null : 推断同义职级(身份, 可选职级);
        const 目标职级 = 直接命中?.rank || 同义职级;
        if (!目标职级) continue;
        const 桶 = 分组.get(目标职级);
        if (!桶) continue;
        const 职务 = 直接命中
            ? 身份.replace(直接命中.rank, '').replace(/^[·：:／/\s-]+|[·：:／/\s-]+$/g, '').trim()
            : 身份.replace(/^[·：:／/\s-]+|[·：:／/\s-]+$/g, '').trim();
        桶.push({ 姓名: String(mem?.姓名 || '').trim(), 职务: 职务 === 目标职级 ? '' : 职务, 头像: mem?.头像图片URL || undefined });
    }
    return 分组;
};

export const PromotionPyramid: React.FC<{
    ladder: 金字塔层级[];
    members: Array<{ 姓名?: string; 身份?: string; 头像图片URL?: string }>;
    规范化: (rank: string) => string;
    当前职级?: string;
    当前累计贡献?: number;
    标题?: string;
}> = ({ ladder, members, 规范化, 当前职级, 当前累计贡献 = 0, 标题 }) => {
    // 按 lvl 从高到低画（顶层最高职级，底层最低职级）
    const 层级 = [...ladder].sort((a, b) => b.lvl - a.lvl);
    if (!层级.length) return null;
    const 分组 = 按职级分组(ladder, members, 规范化);
    const 当前职级名 = 规范化(当前职级 || '');
    const 当前等级 = 层级.find((item) => 规范化(item.rank) === 当前职级名 || item.rank === 当前职级)?.lvl || 0;

    return (
        <section className="promotion-pyramid w-full" aria-label={标题 || '晋升之路'}>
            {标题 ? <h4 className="text-gray-100 font-bold text-sm uppercase tracking-widest mb-2">{标题}</h4> : null}
            <div className="flex flex-col items-stretch gap-1 py-1 w-full">
                {层级.map(({ rank, lvl, required, perks }) => {
                    const 职级 = 规范化(rank);
                    const 人 = 分组.get(职级) || [];
                    const 是当前 = 职级 === 当前职级名 || rank === 当前职级;
                    const 已越过 = 当前等级 > lvl;
                    const 门槛 = typeof required === 'number' ? required : null;
                    const 达标 = 门槛 !== null && 当前累计贡献 >= 门槛;
                    return (
                        <div
                            key={`${rank}-${lvl}`}
                            data-rank={职级}
                            data-current={是当前 ? 'true' : undefined}
                            title={[职级, Array.isArray(perks) && perks.length ? `特权：${perks.join(' · ')}` : ''].filter(Boolean).join('｜')}
                            className={`flex min-h-0 items-center gap-2 rounded-md border px-2 py-1 transition-all ${
                                是当前
                                    ? 'border-wuxia-gold bg-wuxia-gold/15'
                                    : 人.length ? 'border-gray-700/60 bg-black/30' : 'border-gray-800/50 bg-black/20'
                            }`}
                        >
                            {/* 职级名固定在行最左；不再显示内部职级序号 */}
                            <div className={`flex w-[5.5rem] shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-bold ${
                                是当前 ? 'text-wuxia-gold' : 人.length ? 'text-gray-200' : 'text-gray-400'
                            }`}>
                                <span>{职级}</span>
                                {是当前 && <span className="rounded bg-wuxia-gold px-1 text-[10px] font-normal text-black [html[data-theme=day]_&]:bg-amber-100 [html[data-theme=day]_&]:text-amber-900">我</span>}
                            </div>
                            {/* 同门 */}
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 gap-y-0.5">
                                {人.length === 0 ? (
                                    <span className="text-[10px] text-gray-500">暂无同门</span>
                                ) : (
                                    人.map((member) => (
                                        <span
                                            key={`${member.姓名}-${member.职务}`}
                                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-gray-600/60 bg-gray-900/75 px-1.5 py-0 text-[10px] leading-4 text-gray-200 [html[data-theme=day]_&]:border-stone-300 [html[data-theme=day]_&]:bg-stone-100 [html[data-theme=day]_&]:text-stone-800"
                                            title={member.职务 ? `${member.姓名} · ${member.职务}` : member.姓名}
                                        >
                                            {member.头像 ? (
                                                <img src={member.头像} alt="" className="h-3.5 w-3.5 shrink-0 rounded-full object-cover" />
                                            ) : null}
                                            <span>{member.姓名}</span>
                                            {member.职务 && <span className="text-gray-400">· {member.职务}</span>}
                                        </span>
                                    ))
                                )}
                            </div>
                            {/* 晋升条件：原来单独一份「晋升条件」列表，现在并进同一行 */}
                            <div className="flex shrink-0 items-center gap-2 text-[10px] leading-4">
                                {Array.isArray(perks) && perks.length > 0 && (
                                    <>
                                        <span className="hidden max-w-[15rem] truncate text-gray-400 xl:inline" title={perks.join(' · ')}>
                                            {perks.join(' · ')}
                                        </span>
                                        {/* 窄屏不能把特权整块隐藏掉，至少露出第一条（点按看全文）。 */}
                                        <span
                                            className="max-w-[7rem] truncate text-gray-500 xl:hidden"
                                            title={perks.join(' · ')}
                                            aria-label={`特权：${perks.join('、')}`}
                                            onClick={(event) => event.stopPropagation()}
                                        >
                                            {perks[0]}
                                        </span>
                                    </>
                                )}
                                {门槛 !== null && (
                                    <span className={`whitespace-nowrap font-mono ${达标 || 已越过 ? 'text-emerald-300' : 'text-gray-400'}`}>
                                        {当前累计贡献} / {门槛}
                                    </span>
                                )}
                                {是当前 ? (
                                    <span className="whitespace-nowrap rounded border border-wuxia-gold px-1.5 text-[10px] text-wuxia-gold">当前</span>
                                ) : 达标 && 门槛 !== null && 门槛 > 0 ? (
                                    <span className="whitespace-nowrap rounded border border-emerald-400/50 px-1.5 text-[10px] text-emerald-200">贡献达标</span>
                                ) : null}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};
