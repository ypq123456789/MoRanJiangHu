// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import LogViewer from '../components/features/Settings/LogViewer';
import { getVariableValidationLoggingEnabled, setVariableValidationLoggingEnabled } from '../services/diagnosticLogPreferences';

vi.mock('../services/diagnosticLog', () => ({
    clearDiagnosticLogs: vi.fn(), getDiagnosticLogs: vi.fn(() => []), subscribeDiagnosticLogs: vi.fn(() => () => {})
}));
vi.mock('../services/diagnosticReport', () => ({
    getDiagnosticReportQuota: vi.fn(() => ({ used: 0, remaining: 10, limit: 10 })), submitDiagnosticReport: vi.fn()
}));

const createStorage = () => {
    const values = new Map<string, string>();
    return { getItem: vi.fn((key: string) => values.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
        removeItem: vi.fn((key: string) => { values.delete(key); }), clear: vi.fn(() => values.clear()) };
};
beforeEach(() => { vi.stubGlobal('localStorage', createStorage()); setVariableValidationLoggingEnabled(false); localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-theme'); });

describe('共用运行日志页变量校验详情设置', () => {
    it('首次渲染默认关闭，并明确完整命令范围和分享/上报影响', () => {
        render(<LogViewer />);
        expect(screen.getByRole('switch', { name: '记录变量校验失败详情' }).getAttribute('aria-checked')).toBe('false');
        expect(screen.getByText(/没有可识别的完整命令标签.*纯 JSON.*只记录原因/)).toBeTruthy();
        expect(screen.getByText(/分享或上报日志.*所记录的命令/)).toBeTruthy();
    });
    it('点击立即保存并同步生效，重开日志页保留选择，关闭后恢复默认行为', () => {
        const first = render(<LogViewer />);
        fireEvent.click(screen.getByRole('switch', { name: '记录变量校验失败详情' }));
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
        first.unmount(); render(<LogViewer />);
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
        fireEvent.click(screen.getByRole('switch'));
        expect(getVariableValidationLoggingEnabled()).toBe(false);
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    });
    it('共享偏好同步更新当前日志页，并处理另一标签页的变更', () => {
        render(<LogViewer />);
        act(() => { setVariableValidationLoggingEnabled(true); });
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
        localStorage.setItem('moranjianghu.diagnosticLogPreferences', '{"variableValidationLoggingEnabled":false}');
        act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'moranjianghu.diagnosticLogPreferences' })));
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    });
    it('本地存储失败不崩溃，明确告知只在本次会话生效', () => {
        render(<LogViewer />);
        vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError'); });
        fireEvent.click(screen.getByRole('switch'));
        expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
        expect(getVariableValidationLoggingEnabled()).toBe(true);
        expect(screen.getByRole('status').textContent).toContain('本次会话');
    });
    it('清空日志不会关闭偏好或改变既有日志操作', async () => {
        const logs = await import('../services/diagnosticLog');
        render(<LogViewer />); fireEvent.click(screen.getByRole('switch'));
        fireEvent.click(screen.getByRole('button', { name: /^清空$/ }));
        expect(logs.clearDiagnosticLogs).toHaveBeenCalledTimes(1);
        expect(getVariableValidationLoggingEnabled()).toBe(true);
    });
    it('桌面和移动设置直接复用同一个日志组件，不分叉开关实现', () => {
        for (const file of ['../components/features/Settings/SettingsModal.tsx', '../components/features/Settings/mobile/MobileSettingsModal.tsx']) {
            const source = readFileSync(new URL(file, import.meta.url), 'utf8');
            expect(source).toContain("if (activeTab === 'logs') return <LogViewer />;");
        }
    });
    it('白天主题使用仅限此设置的可读颜色与可见键盘焦点，不依赖深色 text-gray 类', () => {
        document.documentElement.dataset.theme = 'day';
        render(<LogViewer />);
        const preference = screen.getByRole('group', { name: '记录变量校验失败详情' });
        expect(preference.classList.contains('log-viewer-preference')).toBe(true);
        const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).filter((rule): rule is CSSStyleRule => 'selectorText' in rule);
        const day = rules.find(rule => rule.selectorText.replace(/["']/g, '') === 'html[data-theme=day] .log-viewer-preference')!;
        expect(day).toBeTruthy();
        expect(day.style.color).toBe('rgb(31, 41, 55)');
        expect(day.style.background).toBe('rgb(255, 253, 245)');
        const luminance = (channels: number[]) => channels.map(value => {
            const n = value / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        }).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
        expect((luminance([255, 253, 245]) + 0.05) / (luminance([31, 41, 55]) + 0.05)).toBeGreaterThanOrEqual(4.5);
        expect(rules.some(rule => rule.selectorText.includes('.log-viewer-preference-switch:focus-visible') && rule.style.outline.includes('3px'))).toBe(true);
    });
});
