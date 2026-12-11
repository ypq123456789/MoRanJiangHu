import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Props = {
    trigger: HTMLButtonElement;
    canSubmit: boolean;
    onClose: () => void;
    onConfirm: (request: string) => void;
};

export default function VariableEditRequestDialog({ trigger, canSubmit, onClose, onConfirm }: Props) {
    const id = useId();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [draft, setDraft] = useState('');
    const request = draft.trim();

    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        dialog.showModal();
        inputRef.current?.focus();
        return () => {
            if (dialog.open) dialog.close();
            trigger.focus({ preventScroll: true });
        };
    }, [trigger]);

    return createPortal(
        <dialog
            ref={dialogRef}
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-help`}
            className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-xl border border-wuxia-gold/45 bg-ink-gray p-0 text-paper-white shadow-xl backdrop:bg-[rgba(0,0,0,0.55)]"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
            onClick={event => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <form
                className="space-y-3 p-4 sm:p-5"
                onSubmit={event => {
                    event.preventDefault();
                    if (canSubmit && request) onConfirm(request);
                }}
            >
                <div className="flex items-center justify-between gap-3">
                    <h2 id={`${id}-title`} className="font-serif text-lg font-bold text-wuxia-gold">修改变量</h2>
                    <button type="button" aria-label="关闭修改变量" onClick={onClose}
                        className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-md border border-gray-700 text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-cyan">
                        <span aria-hidden="true">×</span>
                    </button>
                </div>
                <p id={`${id}-help`} className="text-sm leading-relaxed text-gray-300">
                    AI 会按你的要求在当前已结算的变量上修改，不重跑开局或本回合，也不改写正文。通过校验后将自动应用并保存，你可以查看实际改动。
                </p>
                <div>
                    <label htmlFor={`${id}-request`} className="mb-1 block text-sm font-medium">描述希望 AI 如何修正变量</label>
                    <textarea
                        id={`${id}-request`}
                        ref={inputRef}
                        rows={4}
                        value={draft}
                        onChange={event => setDraft(event.target.value)}
                        placeholder="例如：上一回合拿到的是两枚铜钱，请修正物品数量。"
                        className="block min-h-20 w-full resize-y rounded-md border border-gray-700 bg-ink-black p-2.5 text-base placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wuxia-cyan"
                    />
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={onClose}
                        className="min-h-11 rounded-md border border-gray-700 px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-cyan">
                        取消
                    </button>
                    <button type="submit" disabled={!canSubmit || !request}
                        className="min-h-11 rounded-md border border-cyan-600 bg-wuxia-cyan/10 px-4 text-sm font-bold text-wuxia-cyan transition hover:bg-wuxia-cyan/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-wuxia-cyan disabled:cursor-not-allowed disabled:opacity-50">
                        开始修改
                    </button>
                </div>
            </form>
        </dialog>,
        document.body
    );
}
