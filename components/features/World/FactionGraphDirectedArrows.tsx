import React from 'react';
import { 计算有向边箭头坐标, 势力关系图边 } from '../../../utils/worldFactionRelations';

interface Props {
    edges: 势力关系图边[];
    aspectRatio: number;
}

/**
 * 为「附属 → 宗主」关系绘制不随画布宽高比拉伸变形的单向绿色箭头。
 */
export const FactionGraphDirectedArrows: React.FC<Props> = ({ edges, aspectRatio }) => {
    const directedEdges = edges.filter((edge) => edge.directed);
    if (directedEdges.length === 0) return null;

    return (
        <>
            {directedEdges.map((edge, idx) => {
                const { x, y, angleDeg } = 计算有向边箭头坐标(edge, aspectRatio);
                return (
                    <div
                        key={`arrow-${edge.sourceId}-${edge.targetId}-${idx}`}
                        data-directed-arrow={`${edge.sourceName}->${edge.targetName}`}
                        aria-label={`${edge.sourceName} 指向 ${edge.targetName}`}
                        className="pointer-events-none absolute flex h-3.5 w-3.5 items-center justify-center text-[#22c55e] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
                        style={{
                            left: `${x}%`,
                            top: `${y}%`,
                            transform: `translate(-50%, -50%) rotate(${angleDeg}deg)`
                        }}
                    >
                        <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" aria-hidden="true">
                            <path d="M2 2 L10 6 L2 10 L4.4 6 Z" fill="currentColor" />
                        </svg>
                    </div>
                );
            })}
        </>
    );
};
