/**
 * 身份/职位文本的分隔符清洗。
 *
 * AI 生成的身份字段偶发把多重身份用混合分隔符拼接，
 * 例如「青阳镇守府供奉、/、苍梧俞氏外戚执事」——
 * 顿号与斜杠混用且中间夹出孤立分隔符，直接透传到界面就变成 bug。
 *
 * 策略：只有文本中确实混用分隔符时才切分清洗；
 * 正常单身份文本（无分隔符）原样返回。
 */

const 身份分隔符正则 = /[、／\/|]+/u;

export const 清洗身份混合分隔 = (value: unknown): string => {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return '';
    if (!身份分隔符正则.test(raw)) return raw;
    const parts = raw
        .split(身份分隔符正则)
        .map((part) => part.trim())
        .filter((part) => /[\p{L}\p{N}]/u.test(part));
    return parts.length > 0 ? parts.join('、') : '';
};
