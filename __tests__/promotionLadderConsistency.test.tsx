// @vitest-environment jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import SectModal from '../components/features/Sect/SectModal';
import MobileSect from '../components/features/Sect/MobileSect';
import { 规范化门派状态 } from '../hooks/useGame/storyState';

afterEach(cleanup);

// 玩家反馈（2026-12-05）：
// 1) 「晋升之路」金字塔每行职级名前面带着内部职级序号（8 掌门 / 5 执事），像乱码，要去掉；
// 2) 金字塔下面那份「晋升条件」只显示 3 层，和上面 6 层对不上——它被「当前职位 ±N」裁掉了。
//    这份梯队本来就按题材切换（古风 8 层 / 现代 6 层 / 末日·无限流 5 层），现在合并成「一层一行」：
//    职级 + 同门 + 晋升条件在同一行，层数与当前题材的梯队严格一致。

const 建门派 = (extra: Record<string, unknown>) => 规范化门派状态({
    ID: 'sect001',
    名称: '青崖真宫',
    玩家职位: '杂役弟子',
    弟子总数: 120,
    重要成员: [
        { 姓名: '萧听雪', 身份: '掌门' },
        { 姓名: '程承岳', 身份: '外务执事' },
        { 姓名: '叶清砚', 身份: '真传师兄' }
    ],
    ...extra
} as any);

describe.each([['桌面', SectModal], ['手机', MobileSect]] as const)('%s晋升之路', (_, Component) => {
    it('金字塔每一行都以职级名开头，不再带内部职级序号', () => {
        const { container } = render(<Component sectData={建门派({})} onClose={() => {}} />);
        const rows = Array.from(container.querySelectorAll('[data-rank]'));
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
            const text = (row.textContent || '').trim();
            expect(text).not.toMatch(/^\d/);
            expect(row.textContent || '').toContain(row.getAttribute('data-rank') || '');
        }
    });

    it('晋升条件列表与金字塔同源：古风梯队 8 层全部列出，不再只显示 3 层', () => {
        const { container } = render(<Component sectData={建门派({})} onClose={() => {}} />);
        const text = container.textContent || '';
        // 当前职位是杂役弟子（lvl 1），旧实现会砍掉 lvl 4 以上，这里必须都能看到
        expect(text).toContain('副掌门');
        expect(text).toContain('长老');
        expect(text).toContain('杂役弟子');
        // 桌面端列表还带贡献门槛，越过高层的门槛同样要出现在列表里
        if (Component === SectModal) {
            // 门槛已和成员并到同一行，格式是「当前累计 / 门槛」
            expect(text).toContain('0 / 3200');
            expect(text).toContain('0 / 6500');
            expect(text).toContain('0 / 12000');
        }
        // 小队/营地题材才有「营地统治者」，古风不该出现
        expect(text).not.toContain('营地统治者');
    });

    it('梯队随题材切换：末日题材只有 5 层营地层级', () => {
        const { container } = render(
            <Component sectData={建门派({ 名称: '第七号营地', 简介: '丧尸围城后的幸存者营地，靠口粮与燃油运转。', 玩家职位: '营地成员' })} onClose={() => {}} />
        );
        const text = container.textContent || '';
        expect(text).toContain('营地统治者');
        expect(text).toContain('营地骨干');
        expect(text).not.toContain('副掌门');
        expect(text).not.toContain('杂役弟子');
    });
});
