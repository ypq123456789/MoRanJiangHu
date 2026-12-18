import React, { useEffect, useId, useRef, useState } from 'react';
import type { OpeningFailureDecision, OpeningFailureDisplay } from '../../models/openingStageFailure';
import GameButton from './GameButton';

export type OpeningStageFailureModalProps = {
    failure: OpeningFailureDisplay | null;
    onDecision: (requestId: number, decision: OpeningFailureDecision) => void;
};

// These rules are local to this modal; theme changes do not affect other dialogs.
const modalStyles = `
.opening-stage-failure-backdrop[open] {
    position: fixed; inset: 0; z-index: 1250; display: flex; align-items: center; justify-content: center;
    box-sizing: border-box; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; border: 0;
    padding: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
    background: rgb(126 111 83 / 0.48); backdrop-filter: blur(5px);
}
.opening-stage-failure-backdrop::backdrop { background: transparent; }
.opening-stage-failure {
    width: 100%; max-width: 44rem; max-height: 92vh; max-height: 92dvh; display: flex; flex-direction: column;
    border: 1px solid rgb(var(--c-wuxia-gold, 113 63 18) / 0.65); border-radius: 1rem;
    background: rgb(var(--c-ink-black, 248 244 232)); color: rgb(var(--c-paper-white, 31 41 55));
    box-shadow: 0 20px 70px rgb(66 50 25 / 0.3); padding: clamp(1rem, 3vw, 1.5rem);
    font-size: 0.875rem; line-height: 1.6;
}
.opening-stage-failure h2 { margin: 0; font-size: 1.25rem; font-weight: 700; font-family: serif; }
.opening-stage-failure p { margin: 0.5rem 0; }
.opening-stage-failure-body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0.25rem; margin: 0 -0.25rem; }
.opening-stage-failure-error {
    max-height: 24vh; max-height: 24dvh; overflow-y: auto; overscroll-behavior: contain;
    white-space: pre-wrap; overflow-wrap: anywhere; padding: 0.75rem; margin: 0.75rem 0;
    background: rgb(var(--c-ink-gray, 238 231 214)); border: 1px solid rgb(var(--c-wuxia-gold, 113 63 18) / 0.45); border-radius: 0.5rem;
}
.opening-stage-failure-actions { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.75rem; padding: 1rem 0.25rem 0.25rem; }
.opening-stage-failure .opening-stage-failure-action { width: 100%; min-height: 2.75rem; padding: 0.65rem 0.75rem; transform: none; }
.opening-stage-failure .opening-stage-failure-action > span { transform: none; letter-spacing: 0.02em; }
.opening-stage-failure .opening-stage-failure-action:disabled { cursor: wait; opacity: 0.7; }
.opening-stage-failure :focus-visible { outline: 3px solid rgb(var(--c-wuxia-gold, 113 63 18)); outline-offset: 3px; }
.opening-stage-failure .opening-stage-failure-action:focus-visible { outline: 3px solid rgb(var(--c-wuxia-gold, 113 63 18)); outline-offset: 3px; }
html[data-theme="day"] .opening-stage-failure { background: #fffdf5; color: #1f2937; border-color: #856139; }
html[data-theme="day"] .opening-stage-failure-error { background: #f1eadb; border-color: #a08051; color: #1f2937; }
html[data-theme="day"] .opening-stage-failure :focus-visible { outline-color: #713f12; }
@media (min-width: 640px) {
    .opening-stage-failure-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .opening-stage-failure-actions[data-repair="true"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
`;

const ActiveFailureModal: React.FC<{ failure: OpeningFailureDisplay; onDecision: OpeningStageFailureModalProps['onDecision'] }> = ({ failure, onDecision }) => {
    const nativeDialog = useRef<HTMLDialogElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const title = useRef<HTMLHeadingElement>(null);
    const submitted = useRef(false);
    const [deciding, setDeciding] = useState(false);
    const titleId = useId(), descriptionId = useId();
    const repair = failure.stageId === 'variable' && failure.kind === 'variable-repair' && failure.canReroll;
    const stageLabel = failure.stageLabel.startsWith('开局') ? failure.stageLabel : `开局${failure.stageLabel}`;
    const split = repair && stageLabel === '开局变量分步生成';
    const heading = split ? '开局变量分步生成失败' : repair ? '开局变量补写失败' : failure.stageId === 'variable' ? '开局变量生成失败' : `${stageLabel}失败`;

    useEffect(() => {
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const dialog = nativeDialog.current;
        if (dialog && !dialog.open) {
            // Native top layer stays usable even when a portrait preview is already modal.
            if (typeof dialog.showModal === 'function') dialog.showModal();
            else dialog.setAttribute('open', ''); // Environments without the native dialog API (e.g. jsdom).
        }
        title.current?.focus();
        const keepFocusInside = (event: FocusEvent) => {
            if (event.target instanceof Node && !panel.current?.contains(event.target)) title.current?.focus();
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            if (event.key !== 'Tab' || !panel.current) return;
            // Include the scrollable error region so keyboard users can read long diagnostics.
            const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>(
                'button:not([disabled]), [tabindex="0"]'
            ));
            const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
            const nextIndex = currentIndex === -1
                ? (event.shiftKey ? focusable.length - 1 : 0)
                : (currentIndex + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
            event.preventDefault();
            (focusable[nextIndex] ?? title.current)?.focus();
        };
        document.addEventListener('focusin', keepFocusInside);
        document.addEventListener('keydown', handleKeyDown, true);
        return () => {
            document.removeEventListener('focusin', keepFocusInside);
            document.removeEventListener('keydown', handleKeyDown, true);
            if (dialog?.open) {
                if (typeof dialog.close === 'function') dialog.close();
                else dialog.removeAttribute('open');
            }
            if (previousFocus?.isConnected) previousFocus.focus();
        };
    }, []);

    const decide = (decision: OpeningFailureDecision) => {
        if (submitted.current) return;
        submitted.current = true;
        setDeciding(true);
        onDecision(failure.requestId, decision);
    };

    return (
        <dialog ref={nativeDialog} className="opening-stage-failure-backdrop" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
            onCancel={event => event.preventDefault()} onMouseDown={event => {
                if (event.target === event.currentTarget) event.preventDefault();
            }}>
            <style>{modalStyles}</style>
            <div ref={panel} className="opening-stage-failure">
                <h2 ref={title} id={titleId} tabIndex={-1}>{heading}</h2>
                <p id={descriptionId}>流程已暂停，等待你选择</p>
                <div className="opening-stage-failure-body">
                    <p>本阶段第 {failure.manualAttempt} 次尝试</p>
                    {(failure.channelName || failure.modelName) && <p>渠道：{failure.channelName || '未配置渠道'} · 模型：{failure.modelName || '未选择模型'}</p>}
                    <div className="opening-stage-failure-error" role="region" aria-label="失败详情" tabIndex={0}>{failure.errorText}</div>
                    {repair ? <>
                        {split ? <p><strong>重试失败步骤：</strong>保留已完成的步骤，只重新请求或补写失败项。</p>
                            : <p><strong>重试补写：</strong>保留通过校验的命令，继续修复剩余失败项。</p>}
                        <p><strong>全量重 Roll 变量：</strong>放弃本批变量及补写结果，按原初始化上下文重新生成全部开局变量；保留开局正文，{split ? '将再次发起多个请求。' : '将重新消耗一次完整变量生成额度。'}</p>
                        <p><strong>跳过：</strong>本批变量不会写入，继续后续阶段。</p>
                    </> : <p>重试会重新执行当前阶段；跳过会放弃本阶段结果，继续后续阶段。</p>}
                </div>
                <div className="opening-stage-failure-actions" data-repair={repair}>
                    <GameButton type="button" className="opening-stage-failure-action" disabled={deciding} onClick={() => decide('retry')}>
                        {split ? '重试失败步骤' : repair ? '重试补写' : '重试'}
                    </GameButton>
                    {repair && <GameButton type="button" variant="secondary" className="opening-stage-failure-action" disabled={deciding} onClick={() => decide('reroll')}>
                        全量重 Roll 变量
                    </GameButton>}
                    <GameButton type="button" variant="secondary" className="opening-stage-failure-action" disabled={deciding} onClick={() => decide('skip')}>
                        跳过
                    </GameButton>
                </div>
            </div>
        </dialog>
    );
};

const OpeningStageFailureModal: React.FC<OpeningStageFailureModalProps> = ({ failure, onDecision }) => (
    failure ? <ActiveFailureModal key={failure.requestId} failure={failure} onDecision={onDecision} /> : null
);

export default OpeningStageFailureModal;
