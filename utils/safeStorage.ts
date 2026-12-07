const getLocalStorageSafe = (): Storage | null => {
    try {
        if (typeof localStorage !== 'undefined') return localStorage;
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
            return window.localStorage;
        }
    } catch {
        // 浏览器禁用存储或隐私沙盒拦截时降级忽略
    }
    return null;
};

export const safeLocalStorageGetItem = (key: string): string | null => {
    const storage = getLocalStorageSafe();
    if (!storage) return null;
    try {
        return storage.getItem(key);
    } catch {
        return null;
    }
};

export const safeLocalStorageSetItem = (key: string, value: string): boolean => {
    const storage = getLocalStorageSafe();
    if (!storage) return false;
    try {
        storage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
};

export const safeLocalStorageRemoveItem = (key: string): void => {
    const storage = getLocalStorageSafe();
    if (!storage) return;
    try {
        storage.removeItem(key);
    } catch {
        // 忽略存储删除失败
    }
};
