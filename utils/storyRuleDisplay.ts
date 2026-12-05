/**
 * 卷宗面板「换章规则 / 换组规则」展示行。
 * 原创模式读 `剧情规划.换章规则`，同人模式读 `同人剧情规划.换组规则`，两套字段名不同但含义一一对应；
 * 某一项仍为空时显示「未设定」，方便玩家一眼看出 AI 还没生成这部分判据。
 */
const 换章字段表: Array<{ 原创: string; 同人: string }> = [
    { 原创: '本章完成判定', 同人: '当前组完成判定' },
    { 原创: '允许切章条件', 同人: '下一组进入条件' },
    { 原创: '禁止切章条件', 同人: '禁止换组条件' },
    { 原创: '切章后需沉淀内容', 同人: '换组后沉淀内容' },
    { 原创: '切章后需清空字段', 同人: '换组后需清空字段' },
    { 原创: '切章后需重建字段', 同人: '换组后需重建字段' }
];

const 取字符串数组 = (value: unknown): string[] => (Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []);

export const 构建换章规则展示行 = (rule: unknown, isFandomMode: boolean): string[] => {
    const source = rule && typeof rule === 'object' ? (rule as Record<string, unknown>) : {};
    return 换章字段表.map(({ 原创, 同人 }) => {
        const key = isFandomMode ? 同人 : 原创;
        const values = 取字符串数组(source[key] ?? source[原创] ?? source[同人]);
        return `${key}：${values.join('；') || '未设定'}`;
    });
};

/** 换章规则里最关键的三组判据是否都已生成（完成判定 / 允许切章 / 禁止切章）。 */
export const 换章核心条件已生成 = (rule: unknown, isFandomMode: boolean): boolean => {
    const source = rule && typeof rule === 'object' ? (rule as Record<string, unknown>) : {};
    return 换章字段表.slice(0, 3).every(({ 原创, 同人 }) => {
        const key = isFandomMode ? 同人 : 原创;
        return 取字符串数组(source[key] ?? source[原创] ?? source[同人]).length > 0;
    });
};
