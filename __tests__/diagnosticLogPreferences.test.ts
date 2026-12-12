// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    getVariableValidationLoggingEnabled,
    setVariableValidationLoggingEnabled,
    subscribeDiagnosticLogPreferences
} from '../services/diagnosticLogPreferences';

const key = 'moranjianghu.diagnosticLogPreferences';
const createStorage = () => {
    const values = new Map<string, string>();
    return { getItem: vi.fn((key: string) => values.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
        removeItem: vi.fn((key: string) => { values.delete(key); }), clear: vi.fn(() => values.clear()) };
};
beforeEach(() => { vi.stubGlobal('localStorage', createStorage()); setVariableValidationLoggingEnabled(false); localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('运行日志的变量校验详情偏好', () => {
    it('默认关闭，同步读取不产生写入，也不启用已有一般日志捕获', () => {
        const write = vi.spyOn(localStorage, 'setItem');
        expect(getVariableValidationLoggingEnabled()).toBe(false);
        expect(getVariableValidationLoggingEnabled()).not.toBeInstanceOf(Promise);
        expect(write).not.toHaveBeenCalled();
    });
    it.each(['not-json', 'null', '[]', '{"variableValidationLoggingEnabled":"true"}', '{"variableValidationLoggingEnabled":1}'])('坏值或非布尔值 %s 不能自动开启', raw => {
        localStorage.setItem(key, raw);
        expect(getVariableValidationLoggingEnabled()).toBe(false);
    });
    it('保存明确开关并即时同步读取，保留其他日志偏好', () => {
        localStorage.setItem(key, JSON.stringify({ futurePreference: 'keep' }));
        expect(setVariableValidationLoggingEnabled(true)).toBe(true);
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ futurePreference: 'keep', variableValidationLoggingEnabled: true });
        expect(setVariableValidationLoggingEnabled(false)).toBe(true);
        expect(getVariableValidationLoggingEnabled()).toBe(false);
    });
    it('读取当前持久化值而非陈旧快照，清空存储恢复默认关闭', () => {
        localStorage.setItem(key, '{"variableValidationLoggingEnabled":true}');
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        localStorage.clear();
        expect(getVariableValidationLoggingEnabled()).toBe(false);
    });
    it('存储不可用时读取安全默认值，明确选择在本次会话仍有效', () => {
        vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
        vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
        expect(getVariableValidationLoggingEnabled()).toBe(false);
        expect(setVariableValidationLoggingEnabled(true)).toBe(false);
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        expect(setVariableValidationLoggingEnabled(false)).toBe(false);
        expect(getVariableValidationLoggingEnabled()).toBe(false);
    });
    it('本页选择通知订阅者，坏订阅者不打断保存，解除订阅后不再通知', () => {
        const update = vi.fn();
        const unsubscribeBad = subscribeDiagnosticLogPreferences(() => { throw new Error('broken listener'); });
        const unsubscribe = subscribeDiagnosticLogPreferences(update);
        expect(setVariableValidationLoggingEnabled(true)).toBe(true);
        expect(update).toHaveBeenCalledTimes(1);
        unsubscribe(); unsubscribeBad();
        setVariableValidationLoggingEnabled(false);
        expect(update).toHaveBeenCalledTimes(1);
    });
    it('其他标签页的相同偏好更新和清空会通知，其他键不通知；监听不随订阅关闭而移除', () => {
        const remove = vi.spyOn(window, 'removeEventListener');
        const update = vi.fn(); const unsubscribe = subscribeDiagnosticLogPreferences(update);
        window.dispatchEvent(new StorageEvent('storage', { key: 'different' }));
        expect(update).not.toHaveBeenCalled();
        localStorage.setItem(key, '{"variableValidationLoggingEnabled":true}');
        window.dispatchEvent(new StorageEvent('storage', { key }));
        expect(update).toHaveBeenCalledTimes(1);
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        localStorage.clear(); window.dispatchEvent(new StorageEvent('storage', { key: null }));
        expect(update).toHaveBeenCalledTimes(2);
        expect(getVariableValidationLoggingEnabled()).toBe(false);
        unsubscribe(); expect(remove).not.toHaveBeenCalledWith('storage', expect.any(Function));
    });
});
