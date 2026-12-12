import { safeLocalStorageGetItem, safeLocalStorageSetItem } from '../utils/safeStorage';

// 与现有运行日志一致，偏好仅驻留本机 localStorage，不进入游戏存档或云端设置。
const STORAGE_KEY = 'moranjianghu.diagnosticLogPreferences';
const listeners = new Set<() => void>();
let sessionOverride: boolean | undefined;

const readPreferences = (): Record<string, unknown> => {
    try {
        const parsed: unknown = JSON.parse(safeLocalStorageGetItem(STORAGE_KEY) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : {};
    } catch {
        return {};
    }
};

/** 同步读取：只有明确保存的 true 才启用，旧设置和损坏数据均维持默认关闭。 */
export const getVariableValidationLoggingEnabled = (): boolean => (
    sessionOverride ?? (readPreferences().variableValidationLoggingEnabled === true)
);

/** 保存失败仅驻留会话时为 true，日志页重新挂载也能恢复降级提示。 */
export const isVariableValidationLoggingSessionOnly = (): boolean => sessionOverride !== undefined;

const emitPreferences = () => {
    for (const listener of listeners) {
        try { listener(); } catch { /* 偏好通知不得打断日志/应用流程。 */ }
    }
};

/** 立即生效；返回是否成功持久化。存储受限时仅保留本次会话选择。 */
export const setVariableValidationLoggingEnabled = (enabled: boolean): boolean => {
    const value = enabled === true;
    const saved = safeLocalStorageSetItem(STORAGE_KEY, JSON.stringify({
        ...readPreferences(), variableValidationLoggingEnabled: value
    }));
    sessionOverride = saved ? undefined : value;
    ensureStorageListener();
    emitPreferences();
    return saved;
};

const handleStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    sessionOverride = undefined;
    emitPreferences();
};

let storageListenerInstalled = false;
// sessionOverride 存在期间必须持续监听其他标签页的关闭/修改，不能随日志页关闭而停止失效。
const ensureStorageListener = () => {
    if (storageListenerInstalled || typeof window === 'undefined') return;
    storageListenerInstalled = true;
    window.addEventListener('storage', handleStorage);
};

/** 共用设置界面订阅本页保存与其他标签页的偏好变化。 */
export const subscribeDiagnosticLogPreferences = (listener: () => void): (() => void) => {
    ensureStorageListener();
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
