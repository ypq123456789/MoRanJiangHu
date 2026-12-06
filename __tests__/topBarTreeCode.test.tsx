// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import TopBar from '../components/layout/TopBar';
import { 环境信息结构 } from '../types';
import { 记录当前存档树 } from '../utils/activeSaveTree';

afterEach(cleanup);

const makeEnv = (): 环境信息结构 => ({
    时间: '0348:10:14:06:30',
    大地点: '东江州',
    中地点: '青溪镇',
    小地点: '河埠街',
    具体地点: '残卷堂屋前堂',
    节日: null,
    天气: { 天气: '晴', 结束日期: '0348:10:15:06:30' },
    环境变量: []
});

describe('顶栏存档树唯一编码', () => {
    it('保存后顶栏显示当前树的短编码', () => {
        记录当前存档树('tree-abcdef1234567890', '杨培强');
        render(<TopBar 环境={makeEnv()} timeFormat="数字" />);
        expect(screen.getByLabelText('当前存档树编码 ABCDEF12')).toBeTruthy();
    });

    it('未开档时不显示树编码', () => {
        localStorage.removeItem('moranjianghu.activeSaveTree.v1');
        render(<TopBar 环境={makeEnv()} timeFormat="数字" />);
        expect(screen.queryByLabelText(/当前存档树编码/)).toBeNull();
    });
});
