import { describe, expect, it } from 'vitest';
import { 按职级分组 } from '../components/features/Sect/PromotionPyramid';

describe('晋升金字塔：职级与职务分离', () => {
    const ladder = [
        { rank: '掌门', lvl: 5 }, { rank: '长老', lvl: 4 }, { rank: '执事', lvl: 3 },
        { rank: '内门弟子', lvl: 2 }, { rank: '外门弟子', lvl: 1 }, { rank: '杂役弟子', lvl: 0 }
    ];
    it('成员按职级入层，具体职责保留为职务', () => {
        const 分组 = 按职级分组(ladder, [
            { 姓名: '柳如烟', 身份: '外务执事' },
            { 姓名: '韩青', 身份: '杂役弟子' },
            { 姓名: '掌事师叔', 身份: '长老' }
        ], (x) => x);
        expect(分组.get('执事')?.[0]).toMatchObject({ 姓名: '柳如烟', 职务: '外务' });
        expect(分组.get('杂役弟子')?.[0]).toMatchObject({ 姓名: '韩青', 职务: '' });
        expect(分组.get('长老')?.[0]).toMatchObject({ 姓名: '掌事师叔' });
    });
    it('未完成职级也有空层，不会漏层', () => {
        const 分组 = 按职级分组(ladder, [], (x) => x);
        expect(分组.size).toBe(ladder.length);
        expect([...分组.values()].every((v) => v.length === 0)).toBe(true);
    });
});
