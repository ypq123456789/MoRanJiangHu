import React, { useMemo, useRef, useState } from 'react';
import type { DirectorWorldBible } from '../../../models/directorBible';
import {
    构建战术交锋阵容,
    创建阵营交锋会话,
    推演阵营交锋一拍,
    选定交锋对手,
    可继续交锋,
    同步交锋在场阵容,
    结算战术交锋结果,
    type ClashFighter,
    type ClashRoster,
    type CombatantStanceProfile,
    type StatReasonItem,
    type TeamClashSession,
    type TacticalMoveId
} from '../../../engine/plugins/clashPlugin';
import type { NPC结构, 场外战果暂存结构, 战斗状态结构, 角色数据结构 } from '../../../types';
import { 判断角色对话位置, 角色对话确认键 } from '../../../utils/roleChatLocation';

interface Props {
    open: boolean;
    loading: boolean;
    role: 角色数据结构;
    env: any;
    social: NPC结构[];
    battle?: 战斗状态结构;
    directorBible?: DirectorWorldBible | null;
    pendingClashes: 场外战果暂存结构[];
    onCommitClash: (payload: { nextRole: 角色数据结构; record: 场外战果暂存结构 }) => void;
    onClearClashes: () => void;
    onClose: () => void;
    onOpenSettings?: () => void;
    /** 嵌入互动中枢时为 true：不渲染遮罩与圆角卡片，由中枢提供外框与选项卡。 */
    embedded?: boolean;
}

const MOVE_BUTTONS: Array<{ id: TacticalMoveId; title: string; subtitle: string; tone: string }> = [
    { id: 'press', title: '强攻压招', subtitle: '克虚晃 · 耗1气力打高额压制', tone: 'border-red-500/45 bg-red-950/25 text-red-200 hover:border-red-400' },
    { id: 'deflect', title: '卸力借势', subtitle: '破强攻 · 回1气力并逼出破绽', tone: 'border-cyan-500/45 bg-cyan-950/25 text-cyan-200 hover:border-cyan-400' },
    { id: 'feint', title: '虚晃寻隙', subtitle: '破卸力 · 零消耗骗招抢占先手', tone: 'border-amber-500/45 bg-amber-950/25 text-amber-200 hover:border-amber-400' },
    { id: 'withdraw', title: '借势脱身', subtitle: '比拼身法+胜势，撤离或逼停交锋', tone: 'border-emerald-500/45 bg-emerald-950/25 text-emerald-200 hover:border-emerald-400' }
];

const TacticalClashModal: React.FC<Props> = (props) => {
    const { open, role, social, env, battle, directorBible } = props;
    const roster = useMemo(() => 构建战术交锋阵容(role, social, env, battle, directorBible), [role, social, env, battle, directorBible]);
    if (!open) return null;
    const key = JSON.stringify([role.姓名, env?.大地点, env?.中地点, env?.小地点, env?.具体地点]);
    return <ClashPanel key={key} {...props} roster={roster} />;
};

const STAT_META: Record<'offense' | 'defense' | 'agility', {
    short: string;
    name: string;
    badgeClass: string;
    effect: string;
    upgrade: string;
}> = {
    offense: {
        short: '攻',
        name: '攻势',
        badgeClass: "border-red-500/40 bg-red-950/35 text-red-200 [html[data-theme='day']_&]:border-red-600/35 [html[data-theme='day']_&]:bg-red-50 [html[data-theme='day']_&]:text-red-800",
        effect: '决定【强攻压招】与正面硬碰时的压制力基数；高出对手守御越多，打掉的架势越多。',
        upgrade: '提升途径：突破修为境界、研习提升主修功法重数（每重+1，上限+6）、装备更高品质的主手武器。'
    },
    defense: {
        short: '守',
        name: '守御',
        badgeClass: "border-sky-500/40 bg-sky-950/35 text-sky-200 [html[data-theme='day']_&]:border-sky-600/35 [html[data-theme='day']_&]:bg-sky-50 [html[data-theme='day']_&]:text-sky-800",
        effect: '决定架势抗压韧性，减少被敌方强攻/反击打落的架势；同时增强【卸力借势】的反震威力。',
        upgrade: '提升途径：提升境界与体魄根骨、穿戴护甲/外袍等防具、及时疗愈重伤部位（重伤会扣减守御）。'
    },
    agility: {
        short: '敏',
        name: '身法',
        badgeClass: "border-emerald-500/40 bg-emerald-950/35 text-emerald-200 [html[data-theme='day']_&]:border-emerald-600/35 [html[data-theme='day']_&]:bg-emerald-50 [html[data-theme='day']_&]:text-emerald-800",
        effect: '影响【虚晃寻隙】与【卸力借势】的输出差值，并直接决定【借势脱身】（敏+胜势）能否成功脱离战局。',
        upgrade: '提升途径：提高角色基础敏捷（每5点+1敏）、佩戴副武器或暗器（+2敏）。'
    }
};

const COMBAT_TERM_HINTS = {
    posture: '架势（0%–100%）：双方站桩与防线稳固度。先降至 0% 的一方判负（切磋止步 / 生死溃败）；战后损耗的架势会按比例消耗精力。',
    stamina: '气力（上限 3 点）：出招的内劲节奏。强攻耗 1 点、勾选催动绝学再耗 1 点；虚晃 0 消耗；卸力借势可回 1 点气力。',
    momentum: '胜势（-4 至 +5）：临场势头优劣。招式克制或硬碰占优时 +1~+2，被克制或脱身受阻则 -1。每点胜势直接转化为出招压制力，并提高【借势脱身】成功率。',
    pressure: '压制力：单拍压垮对手架势的综合威势 = 攻 + 胜势 + (催动绝学 +3) + (敌方破绽 +3)。克制时按与敌方守御的差额成倍削减对方架势。',
    exposed: '破绽（+3 压制力）：你用【卸力借势】成功破解敌方【强攻压招】后逼出的破绽，下一拍出招自动获得 +3 压制力。'
};

const ClashHoverBadge: React.FC<{
    label: React.ReactNode;
    hint: string;
    className?: string;
}> = ({ label, hint, className = '' }) => (
    <span className="group/clash-hint relative inline-flex items-center">
        <span
            tabIndex={0}
            title={hint}
            className={`cursor-help ${className}`}
        >
            {label}
        </span>
        <span className="pointer-events-none absolute left-1/2 bottom-[calc(100%+6px)] z-[9999] hidden w-60 max-w-[75vw] -translate-x-1/2 rounded-lg border border-wuxia-gold/40 bg-[#12100d]/95 p-2.5 text-left text-[11px] font-normal leading-5 text-amber-50 shadow-2xl backdrop-blur group-hover/clash-hint:block group-focus-within/clash-hint:block">
            {hint}
        </span>
    </span>
);

const CombatantBreakdownCard: React.FC<{
    profile: CombatantStanceProfile;
    isPlayer: boolean;
}> = ({ profile, isPlayer }) => {
    const groups: Array<{ key: 'offense' | 'defense' | 'agility'; total: number; reasons: StatReasonItem[] }> = [
        { key: 'offense', total: profile.offense, reasons: profile.offenseReasons },
        { key: 'defense', total: profile.defense, reasons: profile.defenseReasons },
        { key: 'agility', total: profile.agility, reasons: profile.agilityReasons }
    ];

    return (
        <div className={`rounded-xl border ${isPlayer ? 'border-wuxia-gold/30' : 'border-cyan-500/30'} bg-black/40 p-3 space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold ${isPlayer ? 'text-wuxia-gold' : 'text-wuxia-cyan'}`}>
                    {profile.name}（{profile.realm}）
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                    {groups.map((g) => {
                        const meta = STAT_META[g.key];
                        return (
                            <ClashHoverBadge
                                key={g.key}
                                label={`${meta.short} ${g.total}`}
                                hint={`${meta.name}：${g.total}｜${meta.effect} ${meta.upgrade}`}
                                className={`px-1.5 py-0.5 rounded border font-semibold ${meta.badgeClass}`}
                            />
                        );
                    })}
                </div>
            </div>
            <div className="space-y-1.5">
                {groups.map((g) => {
                    const meta = STAT_META[g.key];
                    return (
                        <div key={g.key} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <ClashHoverBadge
                                label={`${meta.short} ${g.total}`}
                                hint={`${meta.effect} ${meta.upgrade}`}
                                className={`shrink-0 px-1.5 py-0.5 rounded border font-bold ${meta.badgeClass}`}
                            />
                            {g.reasons.map((r, idx) => (
                                <ClashHoverBadge
                                    key={`${g.key}-${idx}`}
                                    label={`${r.label} ${r.delta >= 0 ? `+${r.delta}` : r.delta}`}
                                    hint={r.hint || `${meta.name}构成项：${r.label}`}
                                    className={`px-2 py-0.5 rounded border ${r.delta >= 0 ? 'border-gray-700 bg-black/50 text-gray-300' : 'border-red-500/40 bg-red-950/30 text-red-300'}`}
                                />
                            ))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const RosterLine = ({ label, fighters }: { label: string; fighters: ClashFighter[] }) => (
    <div aria-label={label} className="text-xs text-gray-300">
        <strong className="text-wuxia-gold">{label}</strong>　{fighters.length
            ? fighters.map((fighter) => `${fighter.profile.name}（${fighter.leftScene ? '离场' : fighter.posture > 0 ? fighter.posture + '%' : '退场'}）`).join('、')
            : '暂无'}
    </div>
);

const ClashPanel: React.FC<Props & { roster: ClashRoster }> = ({
    loading,
    role,
    env,
    social,
    roster,
    pendingClashes,
    onCommitClash,
    onClearClashes,
    onClose,
    onOpenSettings,
    embedded = false
}) => {
    const [mode, setMode] = useState<TeamClashSession['mode']>('生死交锋');
    const [sparringKey, setSparringKey] = useState('');
    const [useSignature, setUseSignature] = useState(false);
    const [confirmedLocationKey, setConfirmedLocationKey] = useState('');
    const [encounter, setEncounter] = useState(() => ({ roster, session: 创建阵营交锋会话(roster, '生死交锋') }));
    const [committedMsg, setCommittedMsg] = useState('');
    const [showRules, setShowRules] = useState(false);
    const committed = useRef(false);
    const session = encounter.session;
    const setSession = (next: TeamClashSession | null) => setEncounter({ roster, session: next });
    // 参战者移动后先更新本地会话，避免已消失的上一场在新敌人出现时恢复。
    if (encounter.roster !== roster) setSession(同步交锋在场阵容(session, roster, mode, sparringKey));

    const allies = session?.allies ?? (mode === '切磋试探' ? roster.allies.slice(0, 1) : roster.allies);
    const enemies = session?.enemies ?? [];
    const playerProfile = (allies.find(可继续交锋) || allies[0]).profile;
    const enemyProfile = enemies.find((fighter) => fighter.key === session?.targetKey)?.profile;
    const targetNpc = social.find((npc) => npc && 'npc:' + (npc.id || npc.姓名) === session?.targetKey);
    const location = targetNpc ? 判断角色对话位置(targetNpc, env) : undefined;
    const confirmKey = targetNpc ? 角色对话确认键(targetNpc, env) : '';
    const locationConfirmed = !location || (location.可选 && (!location.需要确认 || confirmedLocationKey === confirmKey));
    const validRecords = pendingClashes.filter((entry) => typeof entry?.战果摘要 === 'string' && entry.战果摘要.trim());

    const restartSession = (nextMode: TeamClashSession['mode'], key = '') => {
        setMode(nextMode);
        setSparringKey(key);
        committed.current = false;
        setCommittedMsg('');
        setUseSignature(false);
        setSession(创建阵营交锋会话(roster, nextMode, key));
    };

    const handleMove = (moveId: TacticalMoveId) => {
        if (!session || !enemyProfile || !locationConfirmed || session.finished || loading) return;
        setSession(推演阵营交锋一拍(session, moveId, useSignature));
        setUseSignature(false);
    };

    const handleCommitOutcome = () => {
        if (!session || !session.finished || !locationConfirmed || committed.current || loading) return;
        const settled = 结算战术交锋结果({ session, role });
        committed.current = true;
        onCommitClash(settled);
        setCommittedMsg(`战果已写入待注入队列，并在下次主剧情发送时承接：${settled.record.战果摘要}`);
    };

    const dynamicTips = useMemo(() => {
        const list = [...playerProfile.upgradeTips];
        if (enemyProfile && enemyProfile.offense - playerProfile.offense >= 3) {
            list.unshift(`对方攻势高出你 ${enemyProfile.offense - playerProfile.offense} 点，硬拼极吃亏；建议盯准征兆多用【卸力借势】打反手或【借势脱身】！`);
        }
        return list.slice(0, 3);
    }, [playerProfile, enemyProfile]);

    const dialogCard = (
        <div role="dialog" aria-label="战术交锋" className={embedded ? 'w-full h-full overflow-hidden flex flex-col' : 'w-full max-w-4xl max-h-[90vh] rounded-2xl border border-wuxia-gold/35 bg-ink-black/95 shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col'}>
            <div className="px-4 py-3 border-b border-gray-800 bg-black/50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-serif font-bold tracking-wider text-wuxia-gold">直观战术交锋 · 明牌对阵</span>
                        <div className="flex items-center gap-1">
                            {(['生死交锋', '切磋试探'] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    aria-pressed={mode === m}
                                    onClick={() => { if (mode !== m) restartSession(m); }}
                                    className={`px-2 py-1 rounded text-[11px] border ${mode === m ? 'border-wuxia-gold bg-wuxia-gold/20 text-wuxia-gold' : 'border-gray-700 text-gray-400'}`}
                                >
                                    {m}
                                </button>
                            ))}
                        </div>
                        {mode === '切磋试探' ? (
                            <select aria-label="切磋对象" value={sparringKey} onChange={(e) => restartSession(mode, e.target.value)}
                                className="bg-black/70 border border-gray-700 rounded px-2.5 py-1 text-xs text-paper-white">
                                <option value="">选择切磋对象</option>
                                {roster.sparringPartners.map((fighter) => <option key={fighter.key} value={fighter.key}>{fighter.profile.name}</option>)}
                            </select>
                        ) : session && (
                            <select aria-label="当前交锋目标" value={session.targetKey} disabled={session.finished}
                                onChange={(e) => setSession(选定交锋对手(session, e.target.value))}
                                className="bg-black/70 border border-gray-700 rounded px-2.5 py-1 text-xs text-paper-white">
                                {enemies.map((fighter) => <option key={fighter.key} value={fighter.key} disabled={!可继续交锋(fighter)}>{fighter.profile.name}</option>)}
                            </select>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {onOpenSettings && (
                            <button type="button" onClick={onOpenSettings} className="px-2 py-1 text-[11px] rounded border border-gray-700 text-gray-400 hover:text-wuxia-cyan">
                                插件设置
                            </button>
                        )}
                        {!embedded && (
                            <button type="button" onClick={onClose} className="px-2.5 py-1 text-xs rounded border border-gray-700 text-gray-300 hover:text-white">
                                关闭
                            </button>
                        )}
                    </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-4">
                    <div className="grid gap-2 sm:grid-cols-2">
                        <RosterLine label="己方阵容" fighters={allies} />
                        <RosterLine label={mode === '切磋试探' ? '切磋方阵容' : '敌方阵容'} fighters={enemies} />
                    </div>
                    {!enemyProfile || !session ? (
                        <div className="py-10 text-center text-xs text-gray-400">
                            {mode === '生死交锋' ? '当前没有在场敌手。想与同伴过招，可切换到「切磋试探」。'
                                : roster.sparringPartners.length ? '请选择一位在场人物进行单人切磋。' : '当前没有在场的切磋对象。'}
                        </div>
                    ) : (
                        <>
                            {!locationConfirmed && location?.可选 && targetNpc && (
                                <button type="button" onClick={() => setConfirmedLocationKey(confirmKey)}
                                    className="rounded-lg border border-current px-3 py-2 text-sm text-wuxia-gold">
                                    确认{targetNpc.姓名}在交手距离内
                                </button>
                            )}
                            {/* Rules & Victory Guide */}
                            <div className="rounded-xl border border-wuxia-gold/25 bg-black/35 px-3 py-2 text-xs text-gray-300 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-wuxia-gold">交锋法则</span>
                                        <span className="text-[11px] text-gray-400">
                                            强攻压招克虚晃 · 虚晃寻隙克卸力 · 卸力借势克强攻｜先把对手架势压到 0% 即胜（或攒胜势+身法脱身）
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowRules((prev) => !prev)}
                                        className="shrink-0 rounded border border-wuxia-gold/35 bg-wuxia-gold/10 px-2 py-0.5 text-[11px] text-wuxia-gold hover:bg-wuxia-gold/20"
                                    >
                                        {showRules ? '收起机制详解' : '查看机制详解'}
                                    </button>
                                </div>
                                {showRules && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 border-t border-gray-800/80 pt-2 text-[11px] leading-5 text-gray-300">
                                        <div>
                                            <div className="font-semibold text-amber-300">怎么操作与获胜</div>
                                            <div>1. 观察红框「对手动作征兆」，预判对方下一拍意图；</div>
                                            <div>2. 选出克制招式（如对方蓄势强攻，便用【卸力借势】破招回气）；</div>
                                            <div>3. 将对方架势压至 0% 即胜出；战斗结束后点击「结算体力并写入主剧情」落账。</div>
                                        </div>
                                        <div>
                                            <div className="font-semibold text-cyan-300">气力、胜势与压制力</div>
                                            <div>· <strong>气力（上限3）</strong>：强攻耗1，催动绝学再耗1；卸力回1；虚晃不耗气；</div>
                                            <div>· <strong>胜势（-4~+5）</strong>：克制/占优+1~2，被克-1；每点直接加进出招压制力并助脱身；</div>
                                            <div>· <strong>压制力</strong> = 攻 + 胜势 + 绝学(+3) + 对手破绽(+3)，差额决定削减多少架势。</div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Transparent Breakdown */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <CombatantBreakdownCard profile={playerProfile} isPlayer />
                                <CombatantBreakdownCard profile={enemyProfile} isPlayer={false} />
                            </div>

                            {/* Actionable Upgrade Guidance */}
                            {dynamicTips.length > 0 && (
                                <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 px-3 py-2 text-xs text-amber-200/90 space-y-1">
                                    <div className="font-semibold text-amber-300">战前明牌诊断与变强指引：</div>
                                    {dynamicTips.map((tip, idx) => (
                                        <div key={`tip-${idx}`}>· {tip}</div>
                                    ))}
                                </div>
                            )}

                            {/* Live Posture & Controls */}
                            <div className="rounded-xl border border-gray-800 bg-black/45 p-3 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                    <div>
                                        <div className="flex justify-between mb-1 gap-2">
                                            <ClashHoverBadge
                                                label={`${playerProfile.name} 架势：${session.playerPosture}%`}
                                                hint={COMBAT_TERM_HINTS.posture}
                                                className="text-amber-200 underline decoration-dotted decoration-amber-400/50 underline-offset-2"
                                            />
                                            <span className="flex items-center gap-1.5 text-gray-400">
                                                <ClashHoverBadge
                                                    label={`气力：${session.playerStamina}/${playerProfile.maxStamina}`}
                                                    hint={COMBAT_TERM_HINTS.stamina}
                                                    className="underline decoration-dotted decoration-gray-500 underline-offset-2"
                                                />
                                                <span>·</span>
                                                <ClashHoverBadge
                                                    label={`胜势 ${session.momentum >= 0 ? `+${session.momentum}` : session.momentum}`}
                                                    hint={COMBAT_TERM_HINTS.momentum}
                                                    className="underline decoration-dotted decoration-gray-500 underline-offset-2"
                                                />
                                            </span>
                                        </div>
                                        <div className="h-2.5 rounded-full bg-gray-800 overflow-hidden">
                                            <div className="h-full bg-wuxia-gold transition-all" style={{ width: `${session.playerPosture}%` }} />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="flex justify-between mb-1">
                                            <ClashHoverBadge
                                                label={`${session.targetName} 架势：${session.enemyPosture}%`}
                                                hint={COMBAT_TERM_HINTS.posture}
                                                className="text-cyan-200 underline decoration-dotted decoration-cyan-400/50 underline-offset-2"
                                            />
                                            {session.enemyExposed ? (
                                                <ClashHoverBadge
                                                    label="【破绽已露 +3】"
                                                    hint={COMBAT_TERM_HINTS.exposed}
                                                    className="text-red-300 font-bold"
                                                />
                                            ) : (
                                                <span className="text-red-300">{`第 ${session.beat} 拍`}</span>
                                            )}
                                        </div>
                                        <div className="h-2.5 rounded-full bg-gray-800 overflow-hidden">
                                            <div className="h-full bg-cyan-400 transition-all" style={{ width: `${session.enemyPosture}%` }} />
                                        </div>
                                    </div>
                                </div>

                                {!session.finished ? (
                                    <>
                                        <div className="rounded-lg border border-red-500/25 bg-red-950/15 px-3 py-2 text-xs text-red-200">
                                            对手动作征兆：{session.nextEnemyTelegraph}
                                        </div>

                                        {playerProfile.signatureArtName && (
                                            <div className="flex flex-wrap items-center gap-2 text-xs text-wuxia-gold">
                                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={useSignature}
                                                        disabled={session.playerStamina < 1}
                                                        onChange={(e) => setUseSignature(e.target.checked)}
                                                    />
                                                    催动绝学《{playerProfile.signatureArtName}》（多耗 1 气力，本拍 +3 压制力）
                                                </label>
                                                <ClashHoverBadge
                                                    label="[压制力说明]"
                                                    hint={COMBAT_TERM_HINTS.pressure}
                                                    className="text-[11px] text-amber-300/80 underline decoration-dotted underline-offset-2"
                                                />
                                            </div>
                                        )}

                                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                            {MOVE_BUTTONS.map((btn) => {
                                                const disabled = !locationConfirmed || (btn.id === 'press' && session.playerStamina < (useSignature ? 2 : 1)) || loading;
                                                return (
                                                    <button
                                                        key={btn.id}
                                                        type="button"
                                                        disabled={disabled}
                                                        onClick={() => handleMove(btn.id)}
                                                        className={`rounded-xl border p-2.5 text-left transition-all disabled:opacity-35 ${btn.tone}`}
                                                    >
                                                        <div className="text-xs font-bold">{btn.title}</div>
                                                        <div className="text-[10px] opacity-80 mt-0.5 leading-4">{btn.subtitle}</div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </>
                                ) : (
                                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 flex flex-wrap items-center justify-between gap-2">
                                        <div className="text-xs text-emerald-200">
                                            交锋已分结果：<span className="font-bold text-wuxia-gold">{session.outcome}</span>（共 {session.logs.length} 拍）
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => restartSession(mode, sparringKey)}
                                                className="px-3 py-1 rounded border border-gray-700 text-xs text-gray-300 hover:text-white"
                                            >
                                                重新演练
                                            </button>
                                            <button
                                                type="button"
                                                disabled={!locationConfirmed || Boolean(committedMsg) || loading}
                                                onClick={handleCommitOutcome}
                                                className="px-3 py-1 rounded border border-wuxia-gold bg-wuxia-gold/20 text-xs font-bold text-wuxia-gold hover:bg-wuxia-gold hover:text-ink-black disabled:opacity-45"
                                            >
                                                {committedMsg ? '已落账并暂存' : loading ? '等待当前回合结算' : '结算体力并写入主剧情'}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {committedMsg && (
                                    <div className="text-xs text-emerald-200 border border-emerald-500/30 bg-emerald-950/25 rounded px-3 py-2">
                                        {committedMsg}
                                    </div>
                                )}
                            </div>

                            {/* Beat Log */}
                            {session.logs.length > 0 && (
                                <div aria-label="出招拆解实录" className="rounded-xl border border-gray-800 bg-black/35 p-3 space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                                    <div className="text-[11px] text-gray-400">出招拆解实录</div>
                                    {session.logs.map((l) => (
                                        <div key={`beat-${l.beat}`} className="text-xs text-gray-200 border-l-2 border-wuxia-gold/40 pl-2 leading-5">
                                            {l.summary}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    )}

                    {validRecords.length > 0 && (
                        <div className="rounded-xl border border-gray-800 bg-black/35 p-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-gray-400">
                                <span>已暂存待写入下一回合主剧情的交锋战果（{validRecords.length} 条）：</span>
                                <button type="button" onClick={onClearClashes} className="text-[11px] text-red-300 hover:underline">清空待注入战果</button>
                            </div>
                            {validRecords.map((c) => (
                                <div key={c.id} className="text-xs text-cyan-200/90 border-l-2 border-cyan-500/50 pl-2">{c.战果摘要}</div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
    );

    if (embedded) return dialogCard;
    return (
        <div className="fixed inset-0 z-[230] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
            {dialogCard}
        </div>
    );
};

export default TacticalClashModal;
