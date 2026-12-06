const ACTIVE_TREE_KEY = 'moranjianghu.activeSaveTree.v1';

export interface 当前存档树信息 {
    treeId: string;
    title: string;
    updatedAt: number;
}

const readTreeId = (value: unknown): string => (
    typeof value === 'string' ? value.trim() : ''
);

/** 记录当前进行中的存档树编码，供顶栏等 UI 实时展示。 */
export const 记录当前存档树 = (treeId: string, title = ''): void => {
    const normalized = readTreeId(treeId);
    if (!normalized || typeof localStorage === 'undefined') return;
    const payload: 当前存档树信息 = {
        treeId: normalized,
        title: (title || '').trim(),
        updatedAt: Date.now()
    };
    try {
        localStorage.setItem(ACTIVE_TREE_KEY, JSON.stringify(payload));
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('moran:active-save-tree-changed'));
        }
    } catch {
        /* 存储失败不影响主流程 */
    }
};

export const 读取当前存档树 = (): 当前存档树信息 | null => {
    if (typeof localStorage === 'undefined') return null;
    try {
        const parsed = JSON.parse(localStorage.getItem(ACTIVE_TREE_KEY) || 'null') as 当前存档树信息 | null;
        return parsed && readTreeId(parsed.treeId) ? parsed : null;
    } catch {
        return null;
    }
};

/** 展示用短码，例如 tree-a1b2c3d4e5f6 -> A1B2C3D4。 */
export const 格式化树编码 = (treeId: string): string => {
    const normalized = readTreeId(treeId).replace(/^tree-/i, '').toUpperCase();
    return normalized.slice(0, 8);
};
