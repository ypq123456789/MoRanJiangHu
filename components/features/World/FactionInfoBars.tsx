import React from 'react';
import type { 势力结构 } from '../../../models/world';
import { 构建势力展示词条列表 } from '../../../utils/worldFactionDisplay';

interface Props {
    faction: Partial<势力结构>;
    factionNameIndex: Map<string, string>;
    itemClassName?: string;
}

/**
 * 统一渲染势力卡片内的结构化词条条栏（领袖 / 公开立场 / 当前态势 / 暗藏裂痕），
 * 避免长描述与句号分号混拼及全势力重复模板文案。
 */
export const FactionInfoBars: React.FC<Props> = ({
    faction,
    factionNameIndex,
    itemClassName = 'rounded border border-orange-900/20 bg-black/35 px-3 py-2'
}) => {
    const entries = 构建势力展示词条列表(faction, factionNameIndex);
    if (entries.length === 0) return null;

    return (
        <div className="mt-3 space-y-2">
            {entries.map((entry) => (
                <div
                    key={entry.key}
                    className={`flex items-start gap-2 text-xs leading-5 text-orange-100/85 ${itemClassName}`}
                >
                    <span className="shrink-0 rounded border border-orange-500/25 bg-orange-950/40 px-1.5 py-0.5 text-[10px] font-medium text-orange-300">
                        {entry.label}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{entry.text}</span>
                </div>
            ))}
        </div>
    );
};
