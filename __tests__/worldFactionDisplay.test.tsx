// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { 将势力暗账投影为世界势力 } from '../models/directorBible';
import { 构建势力名称索引 } from '../utils/worldFactionRelations';
import { 构建势力展示词条列表, 解析势力描述段落 } from '../utils/worldFactionDisplay';
import WorldModal from '../components/features/World/WorldModal';
import MobileWorldModal from '../components/features/World/MobileWorldModal';

describe('world faction display and projection', () => {
    it('splits legacy semicolon-joined faction descriptions without leaving 。； artifacts', () => {
        const parsed = 解析势力描述段落(
            '领袖：平阳长公主；依然自称九州正统，呼吁各地勤王。；暗藏裂痕：复国派与妥协派争权夺利，禁军统领暗中倒向了青云剑宗。'
        );

        expect(parsed).toEqual({
            领袖: '平阳长公主',
            公开立场: '依然自称九州正统，呼吁各地勤王。',
            暗藏裂痕: '复国派与妥协派争权夺利，禁军统领暗中倒向了青云剑宗。',
            简介: '',
            结构化分段: true
        });
    });

    it('replaces repetitive boilerplate 当前状态 with relation/territory-derived status in UI bars', () => {
        const factions = [
            {
                ID: 'FCT-001',
                名称: '大胤皇室残党',
                类型: '官府' as const,
                实力等级: 8,
                地盘归属: '洛阳城',
                描述: '领袖：平阳长公主；依然自称九州正统，呼吁各地勤王。；暗藏裂痕：复国派与妥协派争权夺利，禁军统领暗中倒向了青云剑宗。',
                关系网: { 'FCT-002': '敌对' as const },
                当前状态: '表面平稳，暗流涌动'
            },
            {
                ID: 'FCT-002',
                名称: '青云剑宗',
                类型: '门派' as const,
                实力等级: 9,
                地盘归属: '霜城',
                描述: '领袖：剑尊独孤求败；名门正派，斩妖除魔。；暗藏裂痕：剑修一脉与气修一脉水火不容。',
                关系网: { 'FCT-001': '敌对' as const, 'FCT-003': '友好' as const },
                当前状态: '表面平稳，暗流涌动'
            },
            {
                ID: 'FCT-003',
                名称: '俞氏宗族',
                类型: '家族' as const,
                实力等级: 4,
                地盘归属: '余杭镇',
                描述: '领袖：俞伯远；书香修真世家。',
                关系网: { 'FCT-002': '从属' as const },
                当前状态: '正在筹备秋季祖祠大典'
            }
        ];

        const index = 构建势力名称索引(factions as any);
        const dayinItems = 构建势力展示词条列表(factions[0], index);
        const qingyunItems = 构建势力展示词条列表(factions[1], index);
        const yuItems = 构建势力展示词条列表(factions[2], index);

        expect(dayinItems.map((i) => i.label)).toEqual(['领袖', '公开立场', '当前态势', '暗藏裂痕']);
        expect(dayinItems.find((i) => i.key === 'status')?.text).toBe('坐镇洛阳城，正与青云剑宗敌对交锋');
        expect(qingyunItems.find((i) => i.key === 'status')?.text).toBe('正与大胤皇室残党敌对交锋，与俞氏宗族互为声援');
        expect(yuItems.find((i) => i.key === 'status')?.text).toBe('正在筹备秋季祖祠大典');
    });

    it('projects director faction ledgers with newline sections and varied 当前状态', () => {
        const projected = 将势力暗账投影为世界势力([
            {
                id: 'FCT-001',
                名称: '大胤皇室残党',
                类型: '官府',
                实力等级: 8,
                层级: 3,
                领袖: '平阳长公主',
                核心人物: ['平阳长公主'],
                内部裂痕: '复国派与妥协派争权夺利。',
                对外公开立场: '依然自称九州正统，呼吁各地勤王。',
                当前态势: '正暗中遣使联络南方世家',
                真实诉求与暗中图谋: '秘密寻回传国玉玺',
                致命弱点或忌讳: '内部内耗严重',
                跨势力账目: [{ 对方势力: 'FCT-002', 关系: '敌对', 具体渊源: '夺位旧怨' }],
                地盘: ['LOC-1']
            },
            {
                id: 'FCT-002',
                名称: '青云剑宗',
                类型: '门派',
                实力等级: 9,
                层级: 3,
                领袖: '剑尊独孤求败',
                核心人物: ['剑尊独孤求败'],
                内部裂痕: '剑修一脉与气修一脉水火不容。',
                对外公开立场: '名门正派，斩妖除魔。',
                真实诉求与暗中图谋: '独揽九州灵脉',
                致命弱点或忌讳: '外门怨声载道',
                跨势力账目: [{ 对方势力: 'FCT-001', 关系: '敌对', 具体渊源: '立场对立' }],
                地盘: ['LOC-2']
            }
        ], [
            { ID: 'LOC-1', 名称: '洛阳城' } as any,
            { ID: 'LOC-2', 名称: '霜城' } as any
        ]);

        expect(projected[0].描述).not.toContain('。；');
        expect(projected[0].描述).toContain('领袖：平阳长公主\n公开立场：依然自称九州正统，呼吁各地勤王。\n暗藏裂痕：复国派与妥协派争权夺利。');
        expect(projected[0].当前状态).toBe('正暗中遣使联络南方世家');
        expect(projected[1].当前状态).toBe('坐镇霜城，正与大胤皇室残党敌对交锋');
        expect(projected.every((f) => f.当前状态 !== '表面平稳，暗流涌动')).toBe(true);
    });

    it('renders labeled faction info strips on desktop and mobile world modals without boilerplate status', () => {
        const world = {
            势力列表: [
                {
                    ID: 'FCT-001',
                    名称: '大胤皇室残党',
                    类型: '官府',
                    实力等级: 8,
                    地盘归属: '洛阳城',
                    描述: '领袖：平阳长公主；依然自称九州正统，呼吁各地勤王。；暗藏裂痕：复国派与妥协派争权夺利。',
                    代表性物品风格: '核心成员：平阳长公主',
                    关系网: { 'FCT-002': '敌对' },
                    库藏物品池: [],
                    当前状态: '表面平稳，暗流涌动'
                },
                {
                    ID: 'FCT-002',
                    名称: '青云剑宗',
                    类型: '门派',
                    实力等级: 9,
                    地盘归属: '霜城',
                    描述: '领袖：剑尊独孤求败；名门正派。',
                    代表性物品风格: '',
                    关系网: { 'FCT-001': '敌对', 'FCT-003': '从属' },
                    库藏物品池: [],
                    当前状态: '表面平稳，暗流涌动'
                },
                {
                    ID: 'FCT-003',
                    名称: '俞氏宗族',
                    类型: '家族',
                    实力等级: 4,
                    地盘归属: '余杭镇',
                    描述: '领袖：俞伯远；书香世家。',
                    代表性物品风格: '',
                    关系网: { 'FCT-002': '从属' },
                    库藏物品池: [],
                    当前状态: '表面平稳，暗流涌动'
                }
            ],
            待执行事件: [],
            进行中事件: [],
            已结算事件: [],
            活跃NPC列表: [],
            世界镜头规划: [],
            江湖史册: []
        } as any;

        const { container, unmount } = render(<WorldModal world={world} initialTab="npcs" onClose={() => {}} />);
        expect(screen.queryByText('表面平稳，暗流涌动')).toBeNull();
        expect(screen.getAllByText('领袖').length).toBeGreaterThanOrEqual(2);
        expect(screen.getAllByText('公开立场').length).toBeGreaterThanOrEqual(2);
        expect(screen.getAllByText('当前态势').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('暗藏裂痕')).toBeTruthy();
        expect(screen.getByText('平阳长公主')).toBeTruthy();
        expect(screen.getByText('依然自称九州正统，呼吁各地勤王。')).toBeTruthy();
        expect(screen.getByText('俞氏宗族: 附属')).toBeTruthy();
        expect(screen.getByText('青云剑宗: 宗主')).toBeTruthy();
        expect(screen.queryByText(/从属/)).toBeNull();
        expect(container.querySelector('[data-directed-arrow="俞氏宗族->青云剑宗"]')).toBeTruthy();
        expect(screen.queryByText(/。；/)).toBeNull();
        unmount();

        const mobile = render(<MobileWorldModal world={world} initialTab="npcs" onClose={() => {}} />);
        expect(screen.queryByText('表面平稳，暗流涌动')).toBeNull();
        expect(screen.getByText('坐镇洛阳城，正与青云剑宗敌对交锋')).toBeTruthy();
        expect(screen.getByText('正与大胤皇室残党敌对交锋（下辖附属俞氏宗族）')).toBeTruthy();
        expect(screen.getByText('驻守余杭镇，现为青云剑宗附属')).toBeTruthy();
        expect(mobile.container.querySelector('[data-directed-arrow="俞氏宗族->青云剑宗"]')).toBeTruthy();
    });
});
