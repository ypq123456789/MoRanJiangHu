// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import StoryModal from '../components/features/Story/StoryModal';

const 基础故事 = {
    当前章节: {
        标题: '第一章',
        当前分解组: 1,
        原著章节标题: '第一章',
        原著推进状态: '推进中',
        原著换章条件: ['主角离开山门'],
        已完成摘要: ['已经出发'],
        当前待解问题: ['如何进山'],
        切章后沉淀要点: []
    },
    下一章预告: { 标题: '', 大纲: [], 进入条件: [], 风险提示: [] },
    历史卷宗: []
} as any;

describe('StoryModal 原著换章条件显隐', () => {
    it('未启用同人融合时不渲染「原著换章条件」字段块', () => {
        render(<StoryModal story={基础故事} worldEvents={[]} onClose={() => {}} />);
        expect(screen.queryByText('原著换章条件')).toBeNull();
    });

    it('启用同人融合时渲染「原著换章条件」字段块', () => {
        render(<StoryModal story={基础故事} worldEvents={[]} isFandomMode onClose={() => {}} />);
        expect(screen.getByText('原著换章条件')).toBeTruthy();
        expect(screen.getByText('主角离开山门')).toBeTruthy();
    });
});
