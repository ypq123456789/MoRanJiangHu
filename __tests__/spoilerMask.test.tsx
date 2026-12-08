// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { 拆分剧透文本片段 } from '../utils/spoilerMask';
import SpoilerMaskText from '../components/features/Social/SpoilerMaskText';

describe('剧透文本自动打码模块', () => {
    it('优先按提示词约定的 [剧透]...[/剧透] 标签打码，已知晓后去掉标签即明文显示', () => {
        expect(拆分剧透文本片段('悦来客栈掌柜[剧透]（水浪帮暗桩）[/剧透]')).toEqual([
            { text: '悦来客栈掌柜', isSpoiler: false },
            { text: '（水浪帮暗桩）', isSpoiler: true }
        ]);
        // 剧情揭露后模型移除 [剧透] 标签，即使包含“水浪帮暗桩/卧底”等词也不再误打码
        expect(拆分剧透文本片段('悦来客栈掌柜（水浪帮暗桩）')).toEqual([
            { text: '悦来客栈掌柜（水浪帮暗桩）', isSpoiler: false }
        ]);
    });

    it('兼容旧档中括号明确标注主角尚不知的元信息', () => {
        expect(拆分剧透文本片段('悦来客栈掌柜（水浪帮暗桩，主角尚不知）')).toEqual([
            { text: '悦来客栈掌柜', isSpoiler: false },
            { text: '（水浪帮暗桩，主角尚不知）', isSpoiler: true }
        ]);
        expect(拆分剧透文本片段('青云宗外门弟子')).toEqual([
            { text: '青云宗外门弟子', isSpoiler: false }
        ]);
    });

    it('默认使用马赛克样式遮挡，点击后揭示，再点击重新打码', () => {
        const { container } = render(<SpoilerMaskText text="悦来客栈掌柜（水浪帮暗桩，主角尚不知）" />);
        expect(screen.getByText('悦来客栈掌柜')).toBeTruthy();
        const toggle = container.querySelector('[data-spoiler-toggle="true"]') as HTMLElement;
        expect(toggle).toBeTruthy();
        expect(toggle.className).toContain('npc-real-name-mosaic');

        fireEvent.click(toggle);
        expect(toggle.className).not.toContain('npc-real-name-mosaic');

        fireEvent.click(toggle);
        expect(toggle.className).toContain('npc-real-name-mosaic');
    });

    it('非交互悬浮提示模式只展示马赛克遮挡，不可点击泄露', () => {
        const { container } = render(<SpoilerMaskText text="悦来客栈掌柜（水浪帮暗桩，主角尚不知）" interactive={false} />);
        expect(container.querySelector('[data-spoiler-masked="true"]')?.className).toContain('npc-real-name-mosaic');
        expect(container.querySelector('[data-spoiler-toggle="true"]')).toBeNull();
    });
});
