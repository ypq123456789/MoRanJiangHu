// 内容指纹只用来判断“这段文本和某个版本的内置原文是否一字不差”。
// 计算前先去掉回车，避免不同平台检出的换行符不同，让同一份文本得到不同指纹。
export const 计算内容指纹 = (value: string): string => {
    const source = (typeof value === 'string' ? value : '').replace(/\r/g, '');
    let first = 0xdeadbeef;
    let second = 0x41c6ce57;
    for (let index = 0; index < source.length; index += 1) {
        const code = source.charCodeAt(index);
        first = Math.imul(first ^ code, 2654435761);
        second = Math.imul(second ^ code, 1597334677);
    }
    first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
    second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
    return `${source.length}:${(4294967296 * (2097151 & second) + (first >>> 0)).toString(36)}`;
};
