import { 标准时间串转结构化, 结构化时间对象 } from '../hooks/useGame/timeUtils';

export const mapHourToWuxia = (hour: number): string => {
    if (hour >= 23 || hour < 1) return '子时';
    if (hour >= 1 && hour < 3) return '丑时';
    if (hour >= 3 && hour < 5) return '寅时';
    if (hour >= 5 && hour < 7) return '卯时';
    if (hour >= 7 && hour < 9) return '辰时';
    if (hour >= 9 && hour < 11) return '巳时';
    if (hour >= 11 && hour < 13) return '午时';
    if (hour >= 13 && hour < 15) return '未时';
    if (hour >= 15 && hour < 17) return '申时';
    if (hour >= 17 && hour < 19) return '酉时';
    if (hour >= 19 && hour < 21) return '戌时';
    return '亥时';
};

export const mapMinuteToKe = (minute: number): string => {
    if (minute === 30) return '正刻';
    if (minute < 15) return '初刻';
    if (minute < 30) return '一刻';
    if (minute < 45) return '二刻';
    return '三刻';
};

export const parseGameTime = (input?: string): 结构化时间对象 | null => 标准时间串转结构化(input);

export const formatGameTime24h = (input?: string): string => {
    const t = parseGameTime(input);
    if (!t) return '';
    return `${String(t.时).padStart(2, '0')}:${String(t.分).padStart(2, '0')}`;
};

export const formatGameDate = (input?: string, eraName?: string): string => {
    const t = parseGameTime(input);
    if (!t) return input?.trim() || '未知日期';
    const dateStr = `${t.年}年${String(t.月).padStart(2, '0')}月${String(t.日).padStart(2, '0')}日`;
    const era = typeof eraName === 'string' ? eraName.trim() : '';
    return era ? `${era} · ${dateStr}` : dateStr;
};

export const formatGameTimeTraditional = (input?: string): string => {
    const t = parseGameTime(input);
    if (!t) return '未知时刻';
    return `${mapHourToWuxia(t.时)} · ${mapMinuteToKe(t.分)}`;
};

export const formatGameDateTimeTraditional = (input?: string, eraName?: string): string => {
    const t = parseGameTime(input);
    if (!t) return input?.trim() || '未知时间';
    return `${formatGameDate(input, eraName)} ${formatGameTimeTraditional(input)}`;
};

export const formatGameTime24hTooltip = (input?: string, eraName?: string): string => {
    const t = parseGameTime(input);
    if (!t) return input?.trim() || '未知时间';
    const time24 = formatGameTime24h(input);
    const traditional = formatGameTimeTraditional(input);
    const dateStr = formatGameDate(input, eraName);
    return `24小时制：${time24}（${dateStr} ${traditional}）`;
};
