import React from 'react';

/**
 * 晋升金字塔：把「职级」（晋升之路的层级）与「职务」（成员具体负责什么）分开显示。
 *
 * - 职级：来自 rankLadder（掌门/长老/执事/内门弟子/外门弟子/杂役弟子），决定纵向层级。
 * - 职务：成员身份里的具体职责（外务执事/掌事师叔/守山弟子），显示在人名旁边，不与职级混为一谈。
 *
 * 每层宽度自上而下递增形成金字塔；该职级的成员头像放在对应层里。
 */
export interface 金字塔层级 {
    rank: string;
    lvl: number;
}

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
    for (const mem of members) {
        const 身份 = String(mem?.身份 || '').trim();
        if (!身份) continue;
        // 命中哪个职级就挂哪一层；身份里的具体职责保留为「职务」，不当成职级。
        const 命中 = ladder
            .map(({ rank }) => ({ rank: 规范化(rank), 原始: rank }))
            .filter(({ rank }) => rank && 身份.includes(rank))
            .sort((a, b) => b.原始.length - a.原始.length)[0];
        if (!命中) continue;
        const 桶 = 分组.get(命中.rank);
        if (!桶) continue;
        const 职务 = 身份.replace(命中.rank, '').replace(/^[·：:／/\s-]+|[·：:／/\s-]+$/g, '').trim();
        桶.push({ 姓名: String(mem?.姓名 || '').trim(), 职务: 职务 === 命中.rank ? '' : 职务, 头像: mem?.头像图片URL || undefined });
    }
    return 分组;
};

export const PromotionPyramid: React.FC<{
    ladder: 金字塔层级[];
    members: Array<{ 姓名?: string; 身份?: string; 头像图片URL?: string }>;
    规范化: (rank: string) => string;
    当前职级?: string;
    标题?: string;
}> = ({ ladder, members, 规范化, 当前职级, 标题 = '晋升之路' }) => {
    // 按 lvl 从高到低画（顶层最高职级，底层最低职级）
    const 层级 = [...ladder].sort((a, b) => b.lvl - a.lvl);
    if (!层级.length) return null;
    const 分组 = 按职级分组(ladder, members, 规范化);
    const 最宽 = 层级.length;

    return (
        <section className="promotion-pyramid" aria-label={标题}>
            <h4 className="text-gray-100 font-bold text-sm uppercase tracking-widest mb-4">{标题}</h4>
            <div className="flex flex-col items-center gap-1.5 py-2">
                {层级.map(({ rank, lvl }, index) => {
                    const 职级 = 规范化(rank);
                    const 人 = 分组.get(职级) || [];
                    const 宽度 = 32 + ((index + 1) / 最宽) * 62;
                    const 是当前 = 职级 === 规范化(当前职级 || '') || rank === 当前职级;
                    return (
                        <div
                            key={`${rank}-${lvl}`}
                            data-rank={职级}
                            data-current={是当前 ? 'true' : undefined}
                            className={`flex flex-col items-center justify-center rounded-md border px-2 py-1.5 transition-all ${
                                是当前
                                    ? 'border-wuxia-gold bg-wuxia-gold/15'
                                    : 'border-gray-700/60 bg-black/30'
                            }`}
                            style={{ width: `${宽度}%` }}
                        >
                            <div className="flex items-center gap-1 text-[11px] font-bold text-gray-200">
                                <span className="font-mono text-gray-500">{lvl}</span>
                                <span>{职级}</span>
                                {是当前 && <span className="rounded bg-wuxia-gold px-1 text-[9px] text-black">我</span>}
                            </div>
                            {人.length > 0 && (
                                <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                                    {人.map((member) => (
                                        <span
                                            key={`${member.姓名}-${member.职务}`}
                                            className="flex items-center gap-1 rounded-full border border-gray-600/60 bg-gray-900/70 px-1.5 py-0.5 text-[10px] text-gray-300"
                                            title={member.职务 ? `${member.姓名} · ${member.职务}` : member.姓名}
                                        >
                                            {member.头像
                                                ? <img src={member.头像} alt="" className="h-4 w-4 rounded-full object-cover" />
                                                : <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-700 text-[8px] text-gray-200">{member.姓名.slice(0, 1)}</span>}
                                            <span>{member.姓名}</span>
                                            {member.职务 && <span className="text-gray-500">·{member.职务}</span>}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
};
