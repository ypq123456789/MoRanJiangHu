import React from 'react';
import type { 势力关系图节点 } from '../../../utils/worldFactionRelations';
import './factionReputation.css';

/**
 * 玩家需求（v2.0.16）：主角在自己所属势力里不该看「声望」，那里衡量人的是**贡献**。
 * 所属势力那一行改为展示门派贡献（并明确标注「贡献」），其余势力仍展示声望。
 */
export function FactionReputationChart({ nodes, playerContribution }: { nodes: 势力关系图节点[]; playerContribution?: number }) {
    if (!nodes.length) return null;
    const 有贡献 = typeof playerContribution === 'number' && Number.isFinite(playerContribution);
    return (
        <figure className="faction-reputation" aria-label="主角势力声望">
            <figcaption>主角势力声望</figcaption>
            <div className="faction-axis-row" aria-hidden="true"><span /><div className="faction-axis-scale"><span>−100</span><span>0</span><span>+100</span></div></div>
            <ul>{nodes.map(({ id, name, reputation, isPlayerFaction }) => {
                if (isPlayerFaction) {
                    return (
                        <li key={id} className="faction-axis-row" data-tone="member">
                            <span className="faction-axis-name">
                                {name}<small className="faction-membership">主角所属</small>
                            </span>
                            <div className="faction-axis-track">
                                <span className="faction-axis-value" style={{ left: '1.5rem' }}>
                                    贡献 {有贡献 ? playerContribution : 0}
                                </span>
                            </div>
                        </li>
                    );
                }
                const tone = reputation === undefined ? 'unknown' : reputation > 0 ? 'positive' : reputation < 0 ? 'negative' : 'neutral';
                const label = reputation === undefined ? '未记录' : reputation < 0 ? `−${-reputation}` : reputation > 0 ? `+${reputation}` : '0';
                return (
                    <li key={id} className="faction-axis-row" data-tone={tone}>
                        <span className="faction-axis-name">{name}</span>
                        <div className="faction-axis-track">
                            {reputation !== undefined && <i style={{ left: `${50 + Math.min(reputation, 0) / 2}%`, width: `${Math.abs(reputation) / 2}%` }} />}
                            <span className="faction-axis-value" style={{ left: `clamp(1.5rem, ${50 + (reputation || 0) / 2}%, calc(100% - 1.5rem))` }}>{label}</span>
                        </div>
                    </li>
                );
            })}</ul>
            {有贡献 && <p className="faction-reputation-note">所属势力以「贡献」衡量身份，不参与声望结算。</p>}
        </figure>
    );
}
