// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import HeroinePlanModal from '../components/features/Story/HeroinePlanModal';

afterEach(() => cleanup());

// 玩家反馈：红颜卷宗「缘分推演」里大量「暂无内容 / 关联剧情任务：暂无」把卡片撑满。
// 空字段不再渲染空块；有内容的字段必须照常显示。

const 构建规划 = (事件补丁: Record<string, unknown> = {}) => ({
    阶段推进: [{ 阶段名: '青羊困局', 阶段目标: ['化解死契'], 主推女主: ['俞月荷'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: [], 切换条件: [] }],
    女主条目: [{
        女主姓名: '俞月荷',
        类型: '青梅',
        当前关系状态: '试探',
        当前阶段: '青羊困局',
        已成立事实: ['同住青羊县'],
        阶段目标: [],
        推进方式: [],
        阻断因素: [],
        允许突破条件: [],
        失败后回退: []
    }],
    女主互动事件: [{
        女主姓名: '俞月荷',
        事件名: '苦槐毒的秘密',
        事件说明: '杨培强嗅出药味异常，俞月荷被迫承认自己服药。',
        计划触发时间: '1-2回合内',
        前置条件: ['杨培强具备辨析草药药力的灵觉'],
        触发条件: ['当面闻出药味并追问'],
        阻断条件: ['俞月荷提前离开客栈'],
        成功结果: ['好感度增加'],
        失败结果: ['俞月荷警觉并隐瞒更深'],
        关联剧情任务: [],
        当前状态: '待触发',
        ...事件补丁
    }],
    女主镜头规划: [{
        女主姓名: '俞月荷',
        镜头标题: '窗外脚步',
        镜头内容: '街口灯影逼近。',
        触发时间: '本回合',
        触发条件: ['镇魔司巡街'],
        关联事件: [],
        关联剧情任务: [],
        沉淀内容: ['封街搜检压力'],
        当前状态: '待触发'
    }]
});

describe('红颜卷宗空字段不再显示占位', () => {
    it('桌面端事件卡不渲染「暂无内容」，也不拼「关联剧情任务：暂无」', () => {
        render(<HeroinePlanModal plan={构建规划() as any} onClose={() => {}} />);
        fireEvent.click(screen.getByRole('button', { name: /缘分推演/ }));
        expect(screen.getByText('苦槐毒的秘密')).toBeTruthy();
        expect(screen.getByText('当面闻出药味并追问')).toBeTruthy();
        expect(screen.getByText('俞月荷警觉并隐瞒更深')).toBeTruthy();
        expect(screen.queryByText('暂无内容')).toBeNull();
        expect(screen.queryByText(/关联剧情任务：暂无/)).toBeNull();
    });

    it('字段为空的事件仍能渲染卡片主体，不出现空占位块', () => {
        render(<HeroinePlanModal plan={构建规划({ 触发条件: [], 失败结果: [], 阻断条件: [], 前置条件: [], 成功结果: [] }) as any} onClose={() => {}} />);
        fireEvent.click(screen.getByRole('button', { name: /缘分推演/ }));
        expect(screen.getByText('苦槐毒的秘密')).toBeTruthy();
        expect(screen.queryByText('暂无内容')).toBeNull();
        expect(screen.queryByText('触发条件')).toBeNull();
        expect(screen.queryByText('阻断条件')).toBeNull();
    });

    it('阶段推进缺主推/目标时不渲染「暂无」行，有内容的阶段照常显示', () => {
        const 规划 = 构建规划();
        (规划.阶段推进 as any[])[0] = { ...(规划.阶段推进 as any[])[0], 主推女主: [], 阶段目标: [] };
        (规划.阶段推进 as any[]).push({ 阶段名: '青羊破局', 主推女主: ['俞月荷'], 阶段目标: ['查清死契底细'] });
        render(<HeroinePlanModal plan={规划 as any} onClose={() => {}} />);
        expect(screen.getAllByText('青羊困局').length).toBeGreaterThan(0);
        expect(screen.getByText('查清死契底细')).toBeTruthy();
        expect(screen.queryByText('暂无')).toBeNull();
    });
});
