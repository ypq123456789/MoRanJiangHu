import { describe, expect, it } from 'vitest';
import { 是合法组织专名, 派生合法组织专名 } from '../utils/openingSectName';

describe('组织专名合法性（真实局「学与旧交会」）', () => {
    it('正常门派 / 帮会 / 商号名判为合法', () => {
        for (const name of [
            '青崖宗', '玄衡门', '云岫阁', '寒照山庄', '归雁镖局', '唐门', '丐帮', '明教',
            '天机阁', '永安镖局', '万宝商会', '和顺镖局', '同福客栈'
        ]) {
            expect(是合法组织专名(name), name).toBe(true);
        }
    });

    it('句子片段 / 虚词连接的名字判为非法', () => {
        for (const name of [
            '学与旧交会', '恩怨都不会', '以武林世家', '内修清明的宗门', '是与非', '旧交的家', '第三个门派',
            '缺少宗门', '暂无门派'
        ]) {
            expect(是合法组织专名(name), name).toBe(false);
        }
    });

    it('派生回退名稳定且合法', () => {
        const a = 派生合法组织专名('学与旧交会');
        const b = 派生合法组织专名('学与旧交会');
        expect(a).toBe(b);
        expect(是合法组织专名(a)).toBe(true);
    });
});
