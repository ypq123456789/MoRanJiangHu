import React, { useEffect, useId, useMemo, useState } from 'react';
import {
    clearDiagnosticLogs,
    getDiagnosticLogs,
    subscribeDiagnosticLogs,
    type DiagnosticLogEntry,
    type DiagnosticLogLevel
} from '../../../services/diagnosticLog';
import { getDiagnosticReportQuota, submitDiagnosticReport } from '../../../services/diagnosticReport';
import { getVariableValidationLoggingEnabled, isVariableValidationLoggingSessionOnly, setVariableValidationLoggingEnabled, subscribeDiagnosticLogPreferences } from '../../../services/diagnosticLogPreferences';
import ToggleSwitch from '../../ui/ToggleSwitch';

const preferenceStyles = `
.log-viewer-preference { color: rgb(var(--c-paper-white)); border: 1px solid rgb(var(--c-wuxia-gold) / 0.35); background: rgb(var(--c-ink-gray) / 0.65); }
.log-viewer-preference-description { color: rgb(var(--c-paper-white) / 0.85); }
.log-viewer-preference-switch:focus-visible { outline: 3px solid rgb(var(--c-wuxia-gold)); outline-offset: 3px; }
html[data-theme="day"] .log-viewer-preference { color: #1f2937; background: #fffdf5; border-color: #a08051; }
html[data-theme="day"] .log-viewer-preference-description { color: #374151; }
html[data-theme="day"] .log-viewer-preference-switch { border-color: #64748b !important; background: #e2e8f0 !important; }
html[data-theme="day"] .log-viewer-preference-switch[aria-checked="true"] { border-color: #713f12 !important; background: #713f12 !important; }
html[data-theme="day"] .log-viewer-preference-switch > span { background: #fffdf5; border: 1px solid #64748b; }
html[data-theme="day"] .log-viewer-preference-switch:focus-visible { outline-color: #713f12; }
`;

const levelLabels: Record<DiagnosticLogLevel, string> = {
    log: '普通',
    info: '信息',
    warn: '警告',
    error: '错误',
    debug: '调试'
};

const levelClassNames: Record<DiagnosticLogLevel, string> = {
    log: 'border-gray-700 text-gray-300 bg-black/35',
    info: 'border-wuxia-cyan/40 text-wuxia-cyan bg-cyan-950/20',
    warn: 'border-yellow-500/45 text-yellow-300 bg-yellow-950/20',
    error: 'border-red-500/55 text-red-300 bg-red-950/25',
    debug: 'border-purple-400/40 text-purple-200 bg-purple-950/20'
};

const formatTime = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString('zh-CN', { hour12: false });
};

const buildDiagnosticText = (entries: DiagnosticLogEntry[]) => {
    const lines = entries.slice(0, 120).map(entry => [
        `[${formatTime(entry.time)}] [${levelLabels[entry.level]}] ${entry.message}`,
        entry.detail ? entry.detail : ''
    ].filter(Boolean).join('\n'));
    return [
        '墨染江湖运行诊断日志',
        `导出时间：${formatTime(new Date().toISOString())}`,
        `记录数量：${entries.length}`,
        '',
        ...lines
    ].join('\n');
};

const LogViewer: React.FC = () => {
    const [logs, setLogs] = useState<DiagnosticLogEntry[]>(() => getDiagnosticLogs());
    const [query, setQuery] = useState('');
    const [level, setLevel] = useState<DiagnosticLogLevel | 'all'>('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [reportMessage, setReportMessage] = useState('');
    const [quota, setQuota] = useState(() => getDiagnosticReportQuota());
    const [variableValidationLogging, setVariableValidationLogging] = useState(getVariableValidationLoggingEnabled);
    const [preferenceWarning, setPreferenceWarning] = useState(() => isVariableValidationLoggingSessionOnly() ? '本地存储不可用，当前选择仅在本次会话生效。' : '');
    const preferenceLabelId = useId(), preferenceDescriptionId = useId();

    useEffect(() => subscribeDiagnosticLogs(() => setLogs(getDiagnosticLogs())), []);
    useEffect(() => subscribeDiagnosticLogPreferences(() => { setVariableValidationLogging(getVariableValidationLoggingEnabled()); setPreferenceWarning(isVariableValidationLoggingSessionOnly() ? '本地存储不可用，当前选择仅在本次会话生效。' : ''); }), []);

    const handleVariableValidationLoggingChange = (enabled: boolean) => {
        const saved = setVariableValidationLoggingEnabled(enabled);
        setPreferenceWarning(saved ? '' : '本地存储不可用，当前选择仅在本次会话生效。');
    };

    const filteredLogs = useMemo(() => {
        const keyword = query.trim().toLowerCase();
        return logs.filter(entry => {
            if (level !== 'all' && entry.level !== level) return false;
            if (!keyword) return true;
            return `${entry.level}\n${entry.message}\n${entry.detail || ''}`.toLowerCase().includes(keyword);
        });
    }, [logs, level, query]);

    const counts = useMemo(() => {
        return logs.reduce<Record<DiagnosticLogLevel, number>>((acc, entry) => {
            acc[entry.level] += 1;
            return acc;
        }, { log: 0, info: 0, warn: 0, error: 0, debug: 0 });
    }, [logs]);

    const handleCopy = async () => {
        const text = buildDiagnosticText(filteredLogs);
        await navigator.clipboard?.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
    };

    const handleExport = () => {
        const payload = {
            exportedAt: new Date().toISOString(),
            counts,
            logs: filteredLogs
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `moranjianghu-diagnostic-${Date.now()}.json`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
    };

    const handleSubmitReport = async () => {
        setReporting(true);
        setReportMessage('');
        try {
            const result = await submitDiagnosticReport(logs);
            setQuota(getDiagnosticReportQuota());
            setReportMessage(`上报成功，诊断编号：${result.id}。已包含全部日志、解析失败原文与最近存档快照；今日还可上报 ${result.remainingToday} 次。`);
            await navigator.clipboard?.writeText(result.id).catch(() => undefined);
        } catch (error: any) {
            setQuota(getDiagnosticReportQuota());
            setReportMessage(error?.message || '诊断日志上报失败');
        } finally {
            setReporting(false);
        }
    };

    return (
        <div className="h-full min-h-0 flex flex-col animate-fadeIn">
            <style>{preferenceStyles}</style>
            <div className="shrink-0 flex flex-col gap-2 md:gap-3 md:flex-row md:items-start md:justify-between mb-2 md:mb-4">
                <div className="flex items-center justify-between gap-3 md:block">
                    <h3 className="text-wuxia-gold font-serif font-bold text-base md:text-lg">运行日志</h3>
                    <div className="shrink-0 rounded-full border border-gray-700 bg-black/25 px-2 py-0.5 text-[10px] text-gray-300 md:hidden">
                        {filteredLogs.length}/{logs.length}
                    </div>
                    <div className="hidden md:block text-[11px] text-gray-500 mt-1">
                        捕获最近 {logs.length} 条浏览器与应用运行记录；上报会包含全部日志、解析失败原文与最近存档快照。
                    </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5 md:flex md:flex-wrap md:gap-2">
                    <button
                        onClick={handleCopy}
                        className="log-viewer-action log-viewer-action-copy px-2 md:px-3 py-1.5 md:py-2 text-[11px] md:text-xs rounded-md border border-wuxia-gold/50 text-wuxia-gold bg-[#332812] hover:border-wuxia-gold/80"
                    >
                        {copied ? '已复制' : '复制'}
                    </button>
                    <button
                        onClick={handleExport}
                        className="log-viewer-action log-viewer-action-export px-2 md:px-3 py-1.5 md:py-2 text-[11px] md:text-xs rounded-md border border-sky-500/45 text-sky-200 bg-sky-950/25 hover:border-sky-300/60"
                    >
                        导出
                    </button>
                    <button
                        onClick={handleSubmitReport}
                        disabled={reporting || logs.length === 0 || quota.remaining <= 0}
                        className="log-viewer-action log-viewer-action-report px-2 md:px-3 py-1.5 md:py-2 text-[11px] md:text-xs rounded-md border border-emerald-500/45 text-emerald-200 bg-emerald-950/25 hover:border-emerald-300/60 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {reporting ? '上报中' : '上报'}
                    </button>
                    <button
                        onClick={clearDiagnosticLogs}
                        className="log-viewer-action log-viewer-action-clear px-2 md:px-3 py-1.5 md:py-2 text-[11px] md:text-xs rounded-md border border-red-900/60 text-red-300 bg-red-950/20 hover:bg-red-900/25"
                    >
                        清空
                    </button>
                </div>
            </div>

            <div className="log-viewer-preference shrink-0 mb-2 md:mb-3 rounded-md px-2.5 md:px-3 py-2 md:py-3" role="group" aria-labelledby={preferenceLabelId} aria-describedby={preferenceDescriptionId}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <h4 id={preferenceLabelId} className="font-bold text-xs md:text-sm">记录变量校验失败详情</h4>
                        <p id={preferenceDescriptionId} className="log-viewer-preference-description mt-1 text-[10px] md:text-xs leading-4 md:leading-5">
                            默认关闭，关闭时维持现有日志行为。开启后记录校验失败原因，并附上原始回复中可识别的完整命令块，不保存整份响应。没有可识别的完整命令标签或定向补写返回纯 JSON 时，只记录原因。
                        </p>
                        <p className="log-viewer-preference-description mt-1 text-[10px] md:text-xs leading-4 md:leading-5">分享或上报日志会包含所记录的命令，请在分享前确认。</p>
                    </div>
                    <ToggleSwitch checked={variableValidationLogging} onChange={handleVariableValidationLoggingChange} ariaLabel="记录变量校验失败详情" className="log-viewer-preference-switch" />
                </div>
                {preferenceWarning && <p role="status" className="log-viewer-preference-description mt-1 text-[10px] md:text-xs">{preferenceWarning}</p>}
            </div>

            <div className="shrink-0 mb-2 md:mb-3 rounded-md border border-emerald-500/20 bg-emerald-950/10 px-2.5 md:px-3 py-1.5 md:py-2 text-[10px] md:text-xs leading-4 md:leading-5 text-emerald-100/85">
                <span>今日上报 {quota.used}/{quota.limit}，剩余 {quota.remaining} 次。</span>
                <span className="hidden md:inline"> 上报不受当前筛选影响，并会保存到云端诊断桶 1 个月后过期。</span>
                {reportMessage && <div className="mt-1 text-wuxia-gold line-clamp-2 md:line-clamp-none">{reportMessage}</div>}
            </div>

            <div className="shrink-0 flex gap-1.5 overflow-x-auto custom-scrollbar pb-1 md:grid md:grid-cols-5 md:gap-2 md:overflow-visible md:pb-0 mb-2 md:mb-3">
                {(['error', 'warn', 'info', 'debug', 'log'] as DiagnosticLogLevel[]).map(item => (
                    <button
                        key={item}
                        onClick={() => setLevel(prev => prev === item ? 'all' : item)}
                        className={`shrink-0 min-w-[72px] md:min-w-0 rounded-md border px-2 md:px-3 py-1.5 md:py-2 text-left text-[11px] md:text-xs transition-colors ${levelClassNames[item]} ${level === item ? 'ring-1 ring-wuxia-gold/70' : ''}`}
                    >
                        <div className="font-bold leading-none">{levelLabels[item]}</div>
                        <div className="mt-1 font-mono text-sm md:text-base leading-none">{counts[item]}</div>
                    </button>
                ))}
            </div>

            <div className="shrink-0 mb-2 md:mb-3 flex flex-row gap-2">
                <input
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索日志内容 / 错误 / 接口 / 存档"
                    className="min-w-0 flex-1 bg-black/40 border border-gray-700 px-2.5 py-2 md:p-2.5 text-xs md:text-sm text-white rounded-md outline-none focus:border-wuxia-gold"
                />
                {level !== 'all' && (
                    <button
                        onClick={() => setLevel('all')}
                        className="shrink-0 px-2.5 md:px-3 py-2 text-[11px] md:text-xs rounded-md border border-gray-700 text-gray-300 bg-black/35"
                    >
                        全部
                    </button>
                )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar bg-black/20 border border-gray-800 rounded-lg p-2 md:p-3 space-y-1.5 md:space-y-2">
                {filteredLogs.map(entry => {
                    const expanded = expandedId === entry.id;
                    return (
                        <div key={entry.id} className={`rounded-md md:rounded-lg border overflow-hidden ${levelClassNames[entry.level]}`}>
                            <button
                                onClick={() => setExpandedId(prev => prev === entry.id ? null : entry.id)}
                                className="w-full text-left px-2.5 md:px-3 py-2 md:py-2.5 hover:bg-white/5 transition-colors"
                            >
                                <div className="flex items-start md:items-center justify-between gap-2 md:gap-3">
                                    <div className="min-w-0 flex items-start md:items-center gap-1.5 md:gap-2">
                                        <span className="shrink-0 rounded border border-current/35 px-1.5 py-0.5 text-[10px]">{levelLabels[entry.level]}</span>
                                        <span className="line-clamp-2 md:truncate text-xs md:text-sm text-gray-100 leading-4">{entry.message}</span>
                                    </div>
                                    <span className="shrink-0 max-w-[74px] md:max-w-none text-right text-[9px] md:text-[10px] leading-3 text-gray-500">{formatTime(entry.time)}</span>
                                </div>
                            </button>
                            {expanded && (
                                <div className="border-t border-current/15 px-2.5 md:px-3 py-2.5 md:py-3">
                                    <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-gray-300">{entry.detail || entry.message}</pre>
                                </div>
                            )}
                        </div>
                    );
                })}

                {filteredLogs.length === 0 && (
                    <div className="text-center text-gray-600 py-12">暂无匹配日志</div>
                )}
            </div>
        </div>
    );
};

export default LogViewer;
