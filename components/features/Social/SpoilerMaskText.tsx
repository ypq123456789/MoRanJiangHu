import React, { useEffect, useState } from 'react';
import { 拆分剧透文本片段 } from '../../../utils/spoilerMask';

interface Props {
    text?: string | null;
    className?: string;
    interactive?: boolean;
    scopeKey?: string;
}

/**
 * 剧透文本打码显示：默认使用与真名一致的马赛克模糊样式隐藏涉嫌剧透片段，点击/回车可揭示或重新打码。
 * 在 pointer-events-none 的悬浮提示中传入 interactive={false}，仅保留马赛克遮挡而不泄露信息。
 */
export default function SpoilerMaskText({ text, className = '', interactive = true, scopeKey = '' }: Props) {
    const [revealed, setRevealed] = useState(false);
    const source = typeof text === 'string' ? text : '';

    useEffect(() => {
        setRevealed(false);
    }, [source, scopeKey]);

    if (!source) return null;
    const segments = 拆分剧透文本片段(source);
    if (segments.length === 1 && !segments[0].isSpoiler) {
        return className ? <span className={className}>{source}</span> : <>{source}</>;
    }

    return (
        <span className={className || undefined}>
            {segments.map((segment, index) => {
                if (!segment.isSpoiler) {
                    return <React.Fragment key={index}>{segment.text}</React.Fragment>;
                }
                if (!interactive) {
                    return (
                        <span key={index} className="inline-block align-baseline">
                            <span
                                aria-hidden="true"
                                className="npc-real-name-mosaic inline-block align-baseline"
                                data-spoiler-masked="true"
                            >
                                {segment.text}
                            </span>
                            <span className="sr-only">（剧透已遮罩）</span>
                        </span>
                    );
                }
                const hint = revealed ? '剧透信息已揭示，点击重新打码' : '涉嫌剧透（主角尚不知），点击显示';
                const toggle = (event: React.MouseEvent | React.KeyboardEvent) => {
                    event.stopPropagation();
                    setRevealed((prev) => !prev);
                };
                return (
                    <span
                        key={index}
                        role="button"
                        tabIndex={0}
                        title={hint}
                        aria-label={hint}
                        aria-pressed={revealed}
                        data-spoiler-toggle="true"
                        onClick={toggle}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                toggle(event);
                            }
                        }}
                        className={`inline-block cursor-pointer rounded px-0.5 align-baseline transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-wuxia-gold/60 ${revealed ? 'text-amber-200/95 [html[data-theme=\'day\']_&]:text-amber-900' : 'npc-real-name-mosaic'}`}
                    >
                        {segment.text}
                    </span>
                );
            })}
        </span>
    );
}
