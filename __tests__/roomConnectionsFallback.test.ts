import { describe, expect, it } from 'vitest';
import { getRoomPassages, 补齐孤立房间通路 } from '../utils/roomConnections';

const room = (id: string, name: string, exits: string[] = []) => ({
    ID: id, 名称: name, 层级: '子地点', 父级ID: 'inn', 连通房间: exits,
});

describe('补齐孤立房间通路（渲染侧兜底 #22）', () => {
    it('全孤岛串成一条链', () => {
        const kids = [room('a', '大堂'), room('b', '客房'), room('c', '厨房')];
        const passages = 补齐孤立房间通路(kids);
        expect(passages).toHaveLength(2);
        expect(passages.map(([a, b]) => `${a.ID}-${b.ID}`)).toEqual(['a-b', 'b-c']);
    });

    it('显式通路完整时不追加任何兜底', () => {
        const kids = [room('a', '大堂', ['客房']), room('b', '客房', ['厨房']), room('c', '厨房')];
        expect(补齐孤立房间通路(kids)).toHaveLength(2);
    });

    it('部分孤岛挂到既有通路图', () => {
        const kids = [room('a', '大堂', ['客房']), room('b', '客房'), room('c', '厨房'), room('d', '柴房')];
        const passages = 补齐孤立房间通路(kids);
        expect(passages).toHaveLength(3);
        const linked = passages.flatMap(([a, b]) => [a.ID, b.ID]);
        expect(linked).toContain('c');
        expect(linked).toContain('d');
    });

    it('悬空引用救活：写了不存在的对端名但与本场所房名相互包含', () => {
        const kids = [room('a', '大堂', ['客栈大堂客房']), room('b', '客房', [])];
        const passages = 补齐孤立房间通路(kids);
        expect(passages).toHaveLength(1);
        expect(passages[0][0].ID).toBe('a');
        expect(passages[0][1].ID).toBe('b');
    });

    it('悬空引用指向场所自身名时拒绝自连，房间退化为孤岛走串链兜底', () => {
        const kids = [room('a', '大堂', ['槐花客栈']), room('b', '客房', [])];
        const passages = 补齐孤立房间通路(kids);
        // 「槐花客栈」救活失败（唯一模糊匹配是自己，拒自连）→ a/b 都是孤岛 → 串链兜底接 1 条 a-b
        expect(passages).toHaveLength(1);
        expect(passages[0][0].ID).toBe('a');
        expect(passages[0][1].ID).toBe('b');
    });

    it('少于两间房不产出通路', () => {
        expect(补齐孤立房间通路([room('a', '大堂')])).toHaveLength(0);
    });

    it('非子地点条目不参与兜底', () => {
        const venue = { ID: 'inn', 名称: '槐花客栈', 层级: '区地点', 父级ID: '', 连通房间: ['客房'] };
        const kids = [venue as any, room('a', '大堂'), room('b', '客房')];
        const passages = 补齐孤立房间通路(kids);
        expect(passages).toHaveLength(1);
        expect(passages[0][0].ID).toBe('a');
    });

    it('兜底不会重复已显式登记的通路对', () => {
        const kids = [room('a', '大堂', ['客房']), room('b', '客房', ['大堂']), room('c', '厨房')];
        const passages = 补齐孤立房间通路(kids);
        // 显式 1 条 + 孤岛厨房挂靠 1 条
        expect(passages).toHaveLength(2);
        const pairs = passages.map(([a, b]) => [a.ID, b.ID].sort().join('|'));
        expect(new Set(pairs).size).toBe(pairs.length);
    });
});
