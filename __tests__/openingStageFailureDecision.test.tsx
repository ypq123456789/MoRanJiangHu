// @vitest-environment jsdom
import React, { StrictMode, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useOpeningStageFailureDecision } from '../hooks/useOpeningStageFailureDecision';
import OpeningStageFailureModal from '../components/ui/OpeningStageFailureModal';
import type { OpeningFailureDecision, OpeningFailureDisplay, OpeningFailureRequest } from '../models/openingStageFailure';
import { THEMES } from '../styles/themes';

const makeRequest = (signal = new AbortController().signal): OpeningFailureRequest => ({
    stageId: 'variable', stageLabel: '变量生成', errorText: '接口暂时不可用\n请稍后重试',
    manualAttempt: 1, signal, kind: 'stage', canReroll: false
});
const makeRepairRequest = (signal = new AbortController().signal): OpeningFailureRequest => ({
    ...makeRequest(signal), kind: 'variable-repair', canReroll: true
});
const makeDisplay = (repair = false, requestId = 1): OpeningFailureDisplay => {
    const { signal: _signal, ...display } = repair ? makeRepairRequest() : makeRequest();
    return { ...display, requestId };
};
const observe = (promise: Promise<OpeningFailureDecision>) => {
    const resolved = vi.fn(), rejected = vi.fn();
    const completion = promise.then(resolved, rejected);
    return { resolved, rejected, completion };
};
const expectPending = (result: ReturnType<typeof observe>) => {
    expect(result.resolved).not.toHaveBeenCalled();
    expect(result.rejected).not.toHaveBeenCalled();
};

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('开局失败决策 FIFO 队列', () => {
    it('持续等待明确决策，不设超时，只向 UI 暴露展示字段', async () => {
        vi.useFakeTimers();
        const { result } = renderHook(useOpeningStageFailureDecision);
        let waiting!: ReturnType<typeof observe>;
        act(() => { waiting = observe(result.current.requestDecision(makeRequest())); });
        expect(result.current.currentFailure).toEqual({ ...makeDisplay(), requestId: expect.any(Number) });
        expect(Object.keys(result.current.currentFailure!).sort()).toEqual([
            'canReroll', 'errorText', 'kind', 'manualAttempt', 'requestId', 'stageId', 'stageLabel'
        ]);
        await act(async () => { await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000); });
        expectPending(waiting);
        act(() => { result.current.resolveDecision(result.current.currentFailure!.requestId, 'retry'); });
        await waiting.completion;
        expect(waiting.resolved).toHaveBeenCalledExactlyOnceWith('retry');
        expect(result.current.currentFailure).toBeNull();
    });

    it('并行失败按 FIFO 展示，每次只完成当前 Promise', async () => {
        const { result } = renderHook(useOpeningStageFailureDecision);
        let first!: ReturnType<typeof observe>, second!: ReturnType<typeof observe>;
        act(() => {
            first = observe(result.current.requestDecision({ ...makeRequest(), stageId: 'world', stageLabel: '动态世界' }));
            second = observe(result.current.requestDecision({ ...makeRequest(), stageId: 'map', stageLabel: '地图更新' }));
        });
        const firstId = result.current.currentFailure!.requestId;
        expect(result.current.currentFailure!.stageId).toBe('world');
        expectPending(first); expectPending(second);
        act(() => { result.current.resolveDecision(firstId, 'skip'); });
        await first.completion;
        expect(first.resolved).toHaveBeenCalledExactlyOnceWith('skip');
        expectPending(second);
        expect(result.current.currentFailure!.stageId).toBe('map');
        expect(result.current.currentFailure!.requestId).toBeGreaterThan(firstId);
        act(() => { result.current.resolveDecision(result.current.currentFailure!.requestId, 'retry'); });
        await second.completion;
        expect(second.resolved).toHaveBeenCalledExactlyOnceWith('retry');
        expect(result.current.currentFailure).toBeNull();
    });

    it('旧 ID、排队 ID、重复点击、未知决策和普通阶段 reroll 均无效', async () => {
        const { result } = renderHook(useOpeningStageFailureDecision);
        let first!: ReturnType<typeof observe>, second!: ReturnType<typeof observe>;
        act(() => {
            first = observe(result.current.requestDecision(makeRequest()));
            second = observe(result.current.requestDecision(makeRepairRequest()));
        });
        const firstId = result.current.currentFailure!.requestId;
        act(() => {
            result.current.resolveDecision(firstId + 1, 'skip');
            result.current.resolveDecision(firstId, 'reroll');
            result.current.resolveDecision(firstId, 'unexpected' as OpeningFailureDecision);
            result.current.resolveDecision(firstId - 1, 'skip');
        });
        await act(async () => {});
        expectPending(first); expectPending(second);
        act(() => {
            result.current.resolveDecision(firstId, 'retry');
            result.current.resolveDecision(firstId, 'skip');
            result.current.resolveDecision(firstId, 'reroll');
        });
        await first.completion;
        expect(first.resolved).toHaveBeenCalledExactlyOnceWith('retry');
        expectPending(second);
        act(() => { result.current.resolveDecision(result.current.currentFailure!.requestId, 'reroll'); });
        await second.completion;
        expect(second.resolved).toHaveBeenCalledExactlyOnceWith('reroll');
    });

    it('补写声明错误地用于其他阶段时仍不接受 reroll', async () => {
        const { result } = renderHook(useOpeningStageFailureDecision);
        let waiting!: ReturnType<typeof observe>;
        act(() => { waiting = observe(result.current.requestDecision({ ...makeRepairRequest(), stageId: 'map' })); });
        act(() => { result.current.resolveDecision(result.current.currentFailure!.requestId, 'reroll'); });
        await act(async () => {});
        expectPending(waiting);
    });

    it('已中止 signal 立即以 AbortError 拒绝且不注册监听或展示', async () => {
        const controller = new AbortController(); controller.abort(new Error('会话结束'));
        const add = vi.spyOn(controller.signal, 'addEventListener');
        const { result } = renderHook(useOpeningStageFailureDecision);
        const waiting = observe(result.current.requestDecision(makeRequest(controller.signal)));
        await waiting.completion;
        expect(waiting.rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' }));
        expect(waiting.resolved).not.toHaveBeenCalled();
        expect(add).not.toHaveBeenCalled();
        expect(result.current.currentFailure).toBeNull();
    });

    it('取消当前项后展示下一项，并取消排队项、解除各自监听', async () => {
        const controllers = Array.from({ length: 3 }, () => new AbortController());
        const removals = controllers.map(controller => vi.spyOn(controller.signal, 'removeEventListener'));
        const { result } = renderHook(useOpeningStageFailureDecision);
        const waiting: ReturnType<typeof observe>[] = [];
        act(() => { controllers.forEach(controller => waiting.push(observe(result.current.requestDecision(makeRequest(controller.signal))))); });
        const firstId = result.current.currentFailure!.requestId;
        act(() => { controllers[2].abort(); });
        await waiting[2].completion;
        expect(result.current.currentFailure!.requestId).toBe(firstId);
        act(() => { controllers[0].abort(); });
        await waiting[0].completion;
        expect(result.current.currentFailure!.requestId).toBeGreaterThan(firstId);
        expectPending(waiting[1]);
        act(() => { result.current.resolveDecision(result.current.currentFailure!.requestId, 'retry'); });
        await waiting[1].completion;
        expect(result.current.currentFailure).toBeNull();
        [waiting[0], waiting[2]].forEach(item => expect(item.rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' })));
        removals.forEach(remove => expect(remove).toHaveBeenCalledWith('abort', expect.any(Function)));
        act(() => { controllers[1].abort(); result.current.resolveDecision(firstId, 'skip'); });
        expect(waiting[1].resolved).toHaveBeenCalledTimes(1);
    });

    it('共用 signal 中止会清空所有等待，取消始终不是 skip', async () => {
        const controller = new AbortController();
        const { result } = renderHook(useOpeningStageFailureDecision);
        const waiting: ReturnType<typeof observe>[] = [];
        act(() => {
            waiting.push(observe(result.current.requestDecision(makeRequest(controller.signal))));
            waiting.push(observe(result.current.requestDecision(makeRepairRequest(controller.signal))));
            controller.abort();
        });
        await Promise.all(waiting.map(item => item.completion));
        waiting.forEach(item => {
            expect(item.rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' }));
            expect(item.resolved).not.toHaveBeenCalled();
        });
        expect(result.current.currentFailure).toBeNull();
    });

    it('StrictMode replay 后仍可请求；真实卸载拒绝全部等待并拒收迟到请求', async () => {
        const controller = new AbortController();
        const remove = vi.spyOn(controller.signal, 'removeEventListener');
        const wrapper = ({ children }: React.PropsWithChildren) => <StrictMode>{children}</StrictMode>;
        const { result, unmount } = renderHook(useOpeningStageFailureDecision, { wrapper });
        const { requestDecision, resolveDecision } = result.current;
        const waiting: ReturnType<typeof observe>[] = [];
        act(() => {
            waiting.push(observe(requestDecision(makeRequest(controller.signal))));
            waiting.push(observe(requestDecision(makeRepairRequest(controller.signal))));
        });
        const id = result.current.currentFailure!.requestId;
        unmount();
        await Promise.all(waiting.map(item => item.completion));
        const late = observe(requestDecision(makeRequest())); await late.completion;
        [...waiting, late].forEach(item => {
            expect(item.rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' }));
            expect(item.resolved).not.toHaveBeenCalled();
        });
        expect(remove).toHaveBeenCalledTimes(2);
        act(() => { controller.abort(); resolveDecision(id, 'skip'); });
        waiting.forEach(item => expect(item.rejected).toHaveBeenCalledTimes(1));
    });

    it('StrictMode 挂载 effect 创建的旧请求取消，重放创建的新请求可正常作答', async () => {
        const waiting: ReturnType<typeof observe>[] = [];
        let latest!: ReturnType<typeof useOpeningStageFailureDecision>;
        function Host() {
            latest = useOpeningStageFailureDecision();
            useEffect(() => { waiting.push(observe(latest.requestDecision(makeRequest()))); }, []);
            return null;
        }
        render(<StrictMode><Host /></StrictMode>);
        expect(waiting).toHaveLength(2);
        await waiting[0].completion;
        expect(waiting[0].rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' }));
        expect(latest.currentFailure).not.toBeNull();
        expectPending(waiting[1]);
        act(() => { latest.resolveDecision(latest.currentFailure!.requestId, 'retry'); });
        await waiting[1].completion;
        expect(waiting[1].resolved).toHaveBeenCalledExactlyOnceWith('retry');
    });
});

describe('开局阶段失败专用弹窗', () => {
    it('没有失败时不显示', () => {
        render(<OpeningStageFailureModal failure={null} onDecision={vi.fn()} />);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('以原生 modal dialog 进入 top layer，取消事件不关闭，卸载释放原生模态', () => {
        const prototype = HTMLDialogElement.prototype;
        const originalShow = Object.getOwnPropertyDescriptor(prototype, 'showModal');
        const originalClose = Object.getOwnPropertyDescriptor(prototype, 'close');
        const show = vi.fn(function (this: HTMLDialogElement) { this.open = true; });
        const close = vi.fn(function (this: HTMLDialogElement) { this.open = false; });
        Object.defineProperty(prototype, 'showModal', { configurable: true, value: show });
        Object.defineProperty(prototype, 'close', { configurable: true, value: close });
        try {
            const onDecision = vi.fn();
            const view = render(<OpeningStageFailureModal failure={makeDisplay(true)} onDecision={onDecision} />);
            const dialog = screen.getByRole('dialog');
            expect(dialog.tagName).toBe('DIALOG'); expect(show).toHaveBeenCalledTimes(1);
            const cancel = new Event('cancel', { cancelable: true }); fireEvent(dialog, cancel);
            expect(cancel.defaultPrevented).toBe(true); expect((dialog as HTMLDialogElement).open).toBe(true);
            expect(onDecision).not.toHaveBeenCalled();
            view.unmount(); expect(close).toHaveBeenCalledTimes(1);
        } finally {
            if (originalShow) Object.defineProperty(prototype, 'showModal', originalShow); else delete prototype.showModal;
            if (originalClose) Object.defineProperty(prototype, 'close', originalClose); else delete prototype.close;
        }
    });

    it.each<OpeningFailureDecision>(['retry', 'skip'])('普通失败只提供双选，%s 提交当前 ID', decision => {
        const onDecision = vi.fn();
        render(<OpeningStageFailureModal failure={makeDisplay()} onDecision={onDecision} />);
        const dialog = screen.getByRole('dialog', { name: '开局变量生成失败' });
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
        expect(screen.getAllByRole('button')).toHaveLength(2);
        expect(screen.queryByRole('button', { name: '全量重 Roll 变量' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: decision === 'retry' ? '重试' : '跳过' }));
        expect(onDecision).toHaveBeenCalledExactlyOnceWith(1, decision);
    });

    it.each<OpeningFailureDecision>(['retry', 'reroll', 'skip'])('补写失败说明后果，%s 只提交一次', decision => {
        const onDecision = vi.fn();
        render(<OpeningStageFailureModal failure={makeDisplay(true, 23)} onDecision={onDecision} />);
        expect(screen.getByRole('dialog', { name: '开局变量补写失败' })).toBeTruthy();
        expect(screen.getAllByRole('button')).toHaveLength(3);
        expect(screen.getByText(/保留通过校验的命令/)).toBeTruthy();
        expect(screen.getByText(/按原初始化上下文重新生成全部开局变量/)).toBeTruthy();
        expect(screen.getByText(/保留开局正文.*完整变量生成额度/)).toBeTruthy();
        expect(screen.getByText(/本批变量不会写入/)).toBeTruthy();
        const button = screen.getByRole('button', { name: ({ retry: '重试补写', reroll: '全量重 Roll 变量', skip: '跳过' })[decision] });
        fireEvent.click(button); fireEvent.click(button);
        expect(onDecision).toHaveBeenCalledExactlyOnceWith(23, decision);
    });

    it('阶段标题准确，错误作为纯文本显示且不会执行 HTML', () => {
        render(<OpeningStageFailureModal failure={{ ...makeDisplay(), stageId: 'map', stageLabel: '地图更新', errorText: '<img src=x onerror=alert(1)>\n错误原因' }} onDecision={vi.fn()} />);
        expect(screen.getByRole('dialog', { name: '开局地图更新失败' })).toBeTruthy();
        const error = screen.getByRole('region', { name: '失败详情' });
        expect(error.textContent).toBe('<img src=x onerror=alert(1)>\n错误原因');
        expect(error.querySelector('img')).toBeNull();
    });

    it('阶段名称已有开局前缀时不重复，次数明确表示尝试次数', () => {
        render(<OpeningStageFailureModal failure={{ ...makeDisplay(), stageId: 'world', stageLabel: '开局动态世界', manualAttempt: 1 }} onDecision={vi.fn()} />);
        expect(screen.queryByText(/渠道：/)).toBeNull();
        expect(screen.getByRole('dialog', { name: '开局动态世界失败' })).toBeTruthy();
        expect(screen.getByText('本阶段第 1 次尝试')).toBeTruthy();
        cleanup();
        render(<OpeningStageFailureModal failure={{ ...makeDisplay(), stageId: 'polish', stageLabel: '文章优化', channelName: '文章优化独立渠道：维云', modelName: 'gemini-neon' }} onDecision={vi.fn()} />);
        expect(screen.getByText(/渠道：文章优化独立渠道：维云 · 模型：gemini-neon/)).toBeTruthy();
    });

    it('失焦、隐藏、遮罩、Esc、Enter 和长时间等待都不作答；signal 取消才关闭', async () => {
        vi.useFakeTimers();
        const controller = new AbortController();
        let latest!: ReturnType<typeof useOpeningStageFailureDecision>;
        function Host() {
            latest = useOpeningStageFailureDecision();
            return <OpeningStageFailureModal failure={latest.currentFailure} onDecision={latest.resolveDecision} />;
        }
        render(<Host />);
        let waiting!: ReturnType<typeof observe>;
        act(() => { waiting = observe(latest.requestDecision(makeRepairRequest(controller.signal))); });
        const dialog = screen.getByRole('dialog');
        expect(screen.getByText('流程已暂停，等待你选择')).toBeTruthy();
        fireEvent.blur(window);
        fireEvent(document, new Event('visibilitychange'));
        fireEvent.click(dialog.parentElement!);
        fireEvent.keyDown(document, { key: 'Escape' });
        fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
        await act(async () => { await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000); });
        expect(screen.getByRole('dialog')).toBe(dialog);
        expectPending(waiting);
        act(() => { controller.abort(); });
        await waiting.completion;
        expect(waiting.rejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'AbortError' }));
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('初始焦点安全、Tab 双向循环，外部抢焦点会回到弹窗，关闭恢复原焦点', () => {
        const opener = document.createElement('button'); opener.textContent = '原焦点'; document.body.append(opener); opener.focus();
        const view = render(<StrictMode><OpeningStageFailureModal failure={makeDisplay(true)} onDecision={vi.fn()} /></StrictMode>);
        const title = screen.getByRole('heading', { name: '开局变量补写失败' });
        expect(document.activeElement).toBe(title);
        const error = screen.getByRole('region', { name: '失败详情' });
        const buttons = screen.getAllByRole('button').filter(button => button !== opener);
        fireEvent.keyDown(title, { key: 'Tab' }); expect(document.activeElement).toBe(error);
        buttons[buttons.length - 1].focus();
        fireEvent.keyDown(document.activeElement!, { key: 'Tab' }); expect(document.activeElement).toBe(error);
        fireEvent.keyDown(error, { key: 'Tab', shiftKey: true }); expect(document.activeElement).toBe(buttons[buttons.length - 1]);
        opener.focus(); expect(document.activeElement).toBe(title);
        fireEvent.keyDown(title, { key: 'Tab', shiftKey: true }); expect(document.activeElement).toBe(buttons[buttons.length - 1]);
        view.unmount(); expect(document.activeElement).toBe(opener);
        opener.remove();
    });

    it('日间覆盖局限于本弹窗，所有主题正文/按钮/焦点色满足对比度', () => {
        render(<OpeningStageFailureModal failure={makeDisplay(true)} onDecision={vi.fn()} />);
        const css = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]);
        const rules = css.filter((rule): rule is CSSStyleRule => 'selectorText' in rule);
        const panel = rules.find(rule => rule.selectorText === '.opening-stage-failure')!;
        expect(panel.style.background).toContain('--c-ink-black');
        expect(panel.style.color).toContain('--c-paper-white');
        const luminance = (values: number[]) => values.map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
        const ratio = (a: number[], b: number[]) => {
            const light = luminance(a), dark = luminance(b);
            return (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05);
        };
        for (const colors of Object.values(THEMES)) {
            const color = (key: string) => colors[key].split(' ').map(Number);
            const surface = color('--c-ink-black');
            expect(ratio(color('--c-paper-white'), surface)).toBeGreaterThanOrEqual(4.5);
            expect(ratio(color('--c-paper-white'), color('--c-ink-gray'))).toBeGreaterThanOrEqual(4.5);
            expect(ratio(color('--c-wuxia-gold'), surface)).toBeGreaterThanOrEqual(4.5);
            expect(ratio(color('--c-wuxia-cyan'), surface)).toBeGreaterThanOrEqual(4.5);
        }
        const dayRules = rules.filter(rule => rule.selectorText.startsWith('html[data-theme="day"]'));
        expect(dayRules.length).toBeGreaterThan(0);
        expect(dayRules.every(rule => rule.selectorText.includes('.opening-stage-failure'))).toBe(true);
        expect(ratio([31, 41, 55], [255, 253, 245])).toBeGreaterThanOrEqual(4.5);
        expect(ratio([31, 41, 55], [241, 234, 219])).toBeGreaterThanOrEqual(4.5);
        const focus = rules.find(rule => rule.selectorText === '.opening-stage-failure .opening-stage-failure-action:focus-visible')!;
        expect(focus.style.outline).toContain('3px solid');
        const narrow = rules.find(rule => rule.selectorText === '.opening-stage-failure-actions')!;
        expect(narrow.style.getPropertyValue('grid-template-columns')).toBe('minmax(0, 1fr)');
    });

    it('FIFO 切换请求会重置安全焦点和点击保护，旧按钮不能作答新 ID', () => {
        const onDecision = vi.fn();
        const view = render(<OpeningStageFailureModal failure={makeDisplay(true, 41)} onDecision={onDecision} />);
        const oldButton = screen.getByRole('button', { name: '全量重 Roll 变量' });
        fireEvent.click(oldButton);
        view.rerender(<OpeningStageFailureModal failure={makeDisplay(false, 42)} onDecision={onDecision} />);
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: '开局变量生成失败' }));
        fireEvent.click(screen.getByRole('button', { name: '重试' }));
        expect(onDecision.mock.calls).toEqual([[41, 'reroll'], [42, 'retry']]);
    });
});
