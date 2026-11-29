const 无效地名集合 = new Set(['这里', '那里', '此处', '彼处', '前去', '过去', '一趟', '看看', '休息', '修炼']);

export const 提取移动目的地列表 = (text: string): string[] => {
    const raw = typeof text === 'string' ? text : '';
    if (!raw.trim()) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    const addDest = (name: string) => {
        const cleaned = name.replace(/[【】\[\]「」]/g, '').trim();
        if (!cleaned || cleaned.length < 2 || 无效地名集合.has(cleaned)) return;
        if (!seen.has(cleaned)) {
            seen.add(cleaned);
            result.push(cleaned);
        }
    };

    const bracketPattern = /(?:前往|去往|赶往|回到|返回)【([^】]{1,24})】/g;
    let m: RegExpExecArray | null;
    while ((m = bracketPattern.exec(raw)) !== null) {
        addDest(m[1]);
    }

    const plainPattern = /(?:^|[\s，,；;。、])(?:前往|去往|赶往|动身去|动身前往)([一-龥A-Za-z0-9]{2,14})(?=$|[\s，,；;。！？!?、])/g;
    while ((m = plainPattern.exec(raw)) !== null) {
        addDest(m[1]);
    }

    return result;
};

export const 检测移动目的地冲突 = (text: string): { hasConflict: boolean; destinations: string[] } => {
    const destinations = 提取移动目的地列表(text);
    return {
        hasConflict: destinations.length >= 2,
        destinations
    };
};
