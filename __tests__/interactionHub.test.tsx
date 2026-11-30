// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import InputArea from '../components/features/Chat/InputArea';
import InteractionHubModal, { INTERACTION_HUB_TAB_ORDER } from '../components/features/Chat/InteractionHubModal';
import { 构建主角明牌交锋面板 } from '../engine/plugins/clashPlugin';
import type { 角色数据结构 } from '../types';

afterEach(cleanup);

const baseInputProps = () => ({
    onSend: vi.fn(async () => ({})),
    onStop: vi.fn(),
    onRegenerate: vi.fn(() => '回档草稿'),
    loading: false,
    options: ['问掌柜', '去渡口']
});
const allOn = { role_chat: true, trade: true, clash: true };

describe('互动中枢入口', () => {
    it('三个互动按钮合并为一个「互动」按钮，暂存角标合计交易与战果', () => {
        const props = { ...baseInputProps(), onOpenInteractionHub: vi.fn(), interactionHubAvailable: allOn, tradePendingCount: 2, clashPendingCount: 1 };
        render(<InputArea {...props} />);
        const hub = screen.getByRole('button', { name: '互动' });
        expect(hub.textContent).toContain('互动');
        expect(hub.textContent).toContain('3');
        expect(screen.queryByRole('button', { name: '角色对话' })).toBeNull();
        expect(screen.queryByRole('button', { name: '情境交易' })).toBeNull();
        expect(screen.queryByRole('button', { name: '战术交锋' })).toBeNull();
        fireEvent.click(hub);
        expect(props.onOpenInteractionHub).toHaveBeenCalledOnce();
        expect(props.onSend).not.toHaveBeenCalled();
    });

    it('被设置关闭的入口不计入角标；全部关闭时不渲染入口', () => {
        const onlyChat = { ...baseInputProps(), onOpenInteractionHub: vi.fn(), interactionHubAvailable: { role_chat: true, trade: false, clash: false }, tradePendingCount: 5, clashPendingCount: 7 };
        const first = render(<InputArea {...onlyChat} />);
        const hub = screen.getByRole('button', { name: '互动' });
        expect(hub.textContent).not.toContain('12');
        first.unmount();

        render(<InputArea {...baseInputProps()} onOpenInteractionHub={vi.fn()} interactionHubAvailable={{ role_chat: false, trade: false, clash: false }} />);
        expect(screen.queryByRole('button', { name: '互动' })).toBeNull();
    });

    it('未接入中枢时仍回退为三个独立按钮（向后兼容）', () => {
        const props = { ...baseInputProps(), onOpenRoleChat: vi.fn(), onOpenTradePlugin: vi.fn(), onOpenTacticalClash: vi.fn(), tradePendingCount: 1, clashPendingCount: 1 };
        render(<InputArea {...props} />);
        expect(screen.queryByRole('button', { name: '互动' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '角色对话' }));
        fireEvent.click(screen.getByRole('button', { name: '情境交易' }));
        fireEvent.click(screen.getByRole('button', { name: '战术交锋' }));
        expect(props.onOpenRoleChat).toHaveBeenCalledOnce();
        expect(props.onOpenTradePlugin).toHaveBeenCalledOnce();
        expect(props.onOpenTacticalClash).toHaveBeenCalledOnce();
    });
});

describe('互动中枢选项卡', () => {
    const renderHub = (overrides: Partial<React.ComponentProps<typeof InteractionHubModal>> = {}) => {
        const onTabChange = vi.fn();
        const utils = render(
            <InteractionHubModal
                open
                tab="role_chat"
                onTabChange={onTabChange}
                onClose={vi.fn()}
                available={allOn}
                {...overrides}
            >
                {(active) => <div data-testid={`panel-${active}`}>面板:{active}</div>}
            </InteractionHubModal>
        );
        return { ...utils, onTabChange };
    };

    it('顶部按固定顺序列出全部选项卡，只渲染当前选项卡的面板', () => {
        renderHub();
        const tabs = screen.getAllByRole('tab').map((el) => el.textContent);
        expect(tabs.map((t) => t?.replace(/\d+$/u, ''))).toEqual(['角色对话', '情境交易', '战术交锋']);
        expect(INTERACTION_HUB_TAB_ORDER).toEqual(['role_chat', 'trade', 'clash']);
        expect(screen.getByRole('tab', { name: '角色对话' }).getAttribute('aria-selected')).toBe('true');
        expect(screen.getByRole('tab', { name: '情境交易' }).getAttribute('aria-selected')).toBe('false');
        expect(screen.getByTestId('panel-role_chat')).toBeTruthy();
        expect(screen.queryByTestId('panel-trade')).toBeNull();
    });

    it('点击其他选项卡触发 onTabChange；选项卡角标按各自暂存数显示', () => {
        const { onTabChange } = renderHub({ pendingCounts: { trade: 2, clash: 1 } });
        expect(screen.getByRole('tab', { name: /情境交易/ }).textContent).toContain('2');
        expect(screen.getByRole('tab', { name: /战术交锋/ }).textContent).toContain('1');
        expect(screen.getByRole('tab', { name: /角色对话/ }).textContent).not.toMatch(/\d/u);
        fireEvent.click(screen.getByRole('tab', { name: /战术交锋/ }));
        expect(onTabChange).toHaveBeenCalledWith('clash');
    });

    it('被设置关闭的入口不显示选项卡；当前选项卡失效时回退到第一个可用项', () => {
        const { onTabChange } = renderHub({ tab: 'clash', available: { role_chat: true, trade: true, clash: false } });
        expect(screen.queryByRole('tab', { name: /战术交锋/ })).toBeNull();
        expect(screen.getAllByRole('tab')).toHaveLength(2);
        expect(onTabChange).toHaveBeenCalledWith('role_chat');
    });

    it('全部入口关闭时给出提示而不是空白', () => {
        renderHub({ available: { role_chat: false, trade: false, clash: false } });
        expect(screen.queryAllByRole('tab')).toHaveLength(0);
        expect(screen.getByText('所有互动入口都已在设置中关闭。')).toBeTruthy();
    });

    it('右上角关闭按钮只触发 onClose，不改动选项卡', () => {
        const onClose = vi.fn();
        const { onTabChange } = renderHub({ onClose });
        fireEvent.click(screen.getByRole('button', { name: '关闭' }));
        expect(onClose).toHaveBeenCalledOnce();
        expect(onTabChange).not.toHaveBeenCalled();
    });
});

describe('战术交锋面板的装备名解析', () => {
    const role = (装备: Record<string, string>, 物品列表: Array<Record<string, string>> = []) => ({ 姓名: '玩家', 境界: '炼气期', 装备, 物品列表 } as unknown as 角色数据结构);
    const labels = (r: 角色数据结构) => {
        const p = 构建主角明牌交锋面板(r);
        return [...p.offenseReasons, ...p.defenseReasons, ...p.agilityReasons].map((x) => x.label);
    };

    it('装备槽存的是物品 ID 时显示物品真名与品质', () => {
        const r = role(
            { 主武器: 'Item001', 盔甲: 'Item002', 暗器: 'Item003' },
            [{ ID: 'Item001', 名称: '青锋剑', 品质: '凡品' }, { ID: 'Item002', 名称: '粗布衣', 品质: '良品' }, { ID: 'Item003', 名称: '柳叶飞刀', 品质: '上品' }]
        );
        const all = labels(r);
        expect(all).toContain('主武器《青锋剑》(凡品)');
        expect(all).toContain('护具《粗布衣》(良品)');
        expect(all).toContain('副手/暗器《柳叶飞刀》');
        expect(all.some((l) => l.includes('Item00'))).toBe(false);
    });

    it('装备槽直接存名称（旧存档）时按名称匹配物品列表取品质', () => {
        const r = role({ 盔甲: '玄铁甲' }, [{ ID: 'armor_x', 名称: '玄铁甲', 品质: '极品' }]);
        expect(labels(r)).toContain('护具《玄铁甲》(极品)');
    });

    it('引用在物品列表里找不到且形如 ID 时不显示，走「暂无防具」提示（不补占位）', () => {
        const p = 构建主角明牌交锋面板(role({ 盔甲: 'Item001' }));
        expect(p.defenseReasons.some((x) => x.label.includes('Item001'))).toBe(false);
        expect(p.upgradeTips.some((t) => t.startsWith('身上暂无防具'))).toBe(true);
    });

    it('引用找不到但本身像名字时原样显示并按默认品质计', () => {
        expect(labels(role({ 盔甲: '祖传软甲' }))).toContain('护具《祖传软甲》(良品)');
    });
});
