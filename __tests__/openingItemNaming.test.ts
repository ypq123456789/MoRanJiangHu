import { describe, expect, it } from 'vitest';
import { 规范化角色物品容器映射 } from '../hooks/useGame/stateTransforms';
import { 获取物品可装备槽位 } from '../utils/equipmentActions';
import { 同步角色储物负重上限 } from '../utils/storageCarry';

describe('开局物品与装备引用', () => {
    it('背景资产接管时不会冲掉装备栏正在引用的物品', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            // 出身背景定义了必投资产 → 会触发「替换物品列表」分支
            出身背景: { 名称: '旁支子弟', 初始物品: [{ 名称: '家族令牌', 类型: '杂物' }] },
            装备: { 主武器: 'Item001', 胸部: 'Item002' },
            物品列表: [
                {
                    ID: 'Item001',
                    名称: '凡铁短刃',
                    类型: '武器',
                    品质: '凡品',
                    描述: '坊市寻常打铁铺所制凡铁短刃。',
                    当前耐久: 50,
                    最大耐久: 50
                },
                {
                    ID: 'Item002',
                    名称: '粗布短打内衬',
                    类型: '防具',
                    品质: '凡品',
                    描述: '浆洗干净的粗布短打内衬。',
                    当前耐久: 30,
                    最大耐久: 30
                }
            ]
        } as any, { 补建缺失装备引用: true });

        const names = role.物品列表.map((item: any) => String(item?.名称 || ''));
        expect(names).toContain('凡铁短刃');
        expect(names).toContain('粗布短打内衬');
        // 被保留的物品不应再退化成「按引用名补建」的空壳
        expect(names).not.toContain('主武器（补建）');
        expect(names).not.toContain('胸部（补建）');
    });

    it('补建装备时引用值是 ID 形态，不把 ID 当物品名', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            装备: { 主武器: 'Item001' },
            物品列表: []
        } as any, { 补建缺失装备引用: true });

        const 补建物品 = role.物品列表.find((item: any) => item.ID === role.装备.主武器);
        expect(补建物品).toBeTruthy();
        expect(补建物品?.名称).toBe('主武器');
        expect(补建物品?.描述).not.toMatch(/补建|模型|引用/);
        expect(String(补建物品?.名称)).not.toMatch(/^Item\d+$/);
    });

    it('历史存档里名为物品 ID 的补建装备会被改成可读名', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            装备: { 内衬: 'itm_equip_glnsl0' },
            物品列表: [
                {
                    ID: 'itm_equip_glnsl0',
                    名称: 'itm_equip_okoer3',
                    类型: '防具',
                    描述: '由「内衬」装备栏引用自动补建（模型未在物品列表写入该装备）。',
                    当前装备部位: '内衬'
                }
            ]
        } as any, { 补建缺失装备引用: true });

        const 物品 = role.物品列表.find((item: any) => item?.ID === 'itm_equip_glnsl0');
        expect(物品).toBeTruthy();
        expect(物品?.名称).toBe('内衬');
        expect(物品?.描述).not.toMatch(/补建|模型|引用/);
    });

    it('读档时还原两件衣物的普通说明，保留原 ID、耐久、词条和正常描述', () => {
        const description = '由「内衬」装备栏引用自动补建（模型未在物品列表写入该装备）。';
        const role = 规范化角色物品容器映射({
            装备: { 内衬: 'shirt', 腿部: 'pants' },
            物品列表: [
                { ID: 'shirt', 名称: '粗布衬衣', 类型: '防具', 描述: description },
                { ID: 'pants', 名称: '青布长裤', 类型: '防具', 描述: description, 当前耐久: 9, 最大耐久: 15, 词条列表: [{ 属性: '敏捷', 数值: 2 }] },
                { ID: 'token', 名称: '旧铜牌', 类型: '杂物', 描述: '背面刻着“工坊自动补建登记”。' }
            ]
        } as any);
        expect(role.装备).toMatchObject({ 内衬: 'shirt', 腿部: 'pants' });
        expect(role.物品列表.find((item) => item.ID === 'pants')).toMatchObject({
            名称: '青布长裤', 当前耐久: 9, 最大耐久: 15, 词条列表: [{ 属性: '敏捷', 数值: 2 }]
        });
        for (const item of role.物品列表.filter((item) => ['shirt', 'pants'].includes(item.ID))) {
            expect(item.描述).toBeTruthy();
            expect(item.描述).not.toMatch(/补建|模型|引用/);
        }
        expect(role.物品列表.find((item) => item.ID === 'token')?.描述).toBe('背面刻着“工坊自动补建登记”。');
    });

    it.each(['青布长裤', 'Item007'])('正式物品晚于装备引用 %s 落地时，替换同一件临时装备并保持稳定', (reference) => {
        const options = { 补建缺失装备引用: true };
        const initial = 规范化角色物品容器映射({ 装备: { 腿部: reference } } as any, options);
        const pants = { ID: 'Item007', 名称: '青布长裤', 类型: '防具', 描述: '裤脚留着手缝的针脚。', 当前耐久: 12, 最大耐久: 17 };
        const next = 规范化角色物品容器映射({ ...initial, 物品列表: [...initial.物品列表, pants] }, options);
        expect(next.装备.腿部).toBe('Item007');
        expect(next.物品列表.filter(item => item.当前装备部位 === '腿部' || item.名称 === '青布长裤' || item.ID === initial.装备.腿部)).toEqual([
            expect.objectContaining(pants)
        ]);
        expect(规范化角色物品容器映射(next).物品列表).toEqual(next.物品列表);
    });

    it('变量整表覆盖只留下正式物品时，旧装备 ID 仍能定位原件', () => {
        const options = { 补建缺失装备引用: true };
        const initial = 规范化角色物品容器映射({ 装备: { 内衬: '粗布衬衣' } } as any, options);
        const shirt = { ID: 'shirt', 名称: '粗布衬衣', 类型: '防具', 描述: '袖边有补丁。' };
        const next = 规范化角色物品容器映射({ ...initial, 物品列表: [shirt] }, options);
        expect(next.装备.内衬).toBe('shirt');
        expect(next.物品列表).toEqual([expect.objectContaining(shirt)]);
    });

    it('多个同名正式条目缺乏确切 ID 时保留各自属性和原有装备引用', () => {
        const options = { 补建缺失装备引用: true };
        const initial = 规范化角色物品容器映射({ 装备: { 腿部: '青布长裤' } } as any, options);
        const items = ['甲', '乙'].map(id => ({ ID: id, 名称: '青布长裤', 类型: '防具', 描述: id }));
        const next = 规范化角色物品容器映射({ ...initial, 物品列表: [...initial.物品列表, ...items] }, options);
        expect(next.物品列表.map(item => item.ID)).toEqual([initial.装备.腿部, '甲', '乙']);
        expect(next.装备.腿部).toBe(initial.装备.腿部);
    });

    it('出身已提供衣物说明时，穿戴的衣物承接原文且只发一件', () => {
        const role = 规范化角色物品容器映射({
            出身背景: { 名称: '裁缝学徒', 初始物品: [{ 名称: '粗布衬衣', 类型: '防具', 描述: '左袖缝有主人手绣的记号。' }] },
            装备: { 内衬: '粗布衬衣' }
        } as any, { 补建缺失装备引用: true });
        const items = role.物品列表.filter(item => item.名称 === '粗布衬衣');
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ ID: role.装备.内衬, 描述: '左袖缝有主人手绣的记号。' });
    });
    it('背景初始物品与 AI 重复写入的同名词物会合并成一条（不再出现 2 残卷/2 储物袋）', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            出身背景: {
                名称: '散修遗孤',
                初始物品: [
                    { 名称: '残卷', 描述: '父辈留下的半部功法残篇', 数量: 1 },
                    { 名称: '旧储物袋', 描述: '破损的粗布储物袋', 数量: 1 },
                    { 名称: '温热干粮', 描述: '行路口粮', 数量: 1 }
                ]
            },
            物品列表: [
                // 模拟 AI 开局又写入一份同名物品（不同 ID）
                { ID: 'Item010', 名称: '残卷', 类型: '杂物', 描述: '父辈留下的半部功法残篇，纸页泛黄。', 堆叠数量: 1 },
                { ID: 'Item011', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋，仅剩巴掌大的空间。', 堆叠数量: 1 },
                { ID: 'Item012', 名称: '温热干粮', 类型: '消耗品', 描述: '还带着一点余温的干粮。', 堆叠数量: 1 }
            ]
        } as any);

        const names = role.物品列表.map((item: any) => String(item?.名称 || ''));
        // 同名合并后只剩一条
        expect(names.filter((name) => name === '残卷').length).toBe(1);
        expect(names.filter((name) => name === '旧储物袋').length).toBe(1);
        // 武器/防具等不可堆叠类型不受影响，仍是独立条目
    });

    it('bg 归并承接 AI 条目的武器战斗属性（不吃掉最小/最大攻击与耐久）', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            出身背景: {
                名称: '散修遗孤',
                初始物品: [
                    { 名称: '旧储物袋', 描述: '破损的粗布储物袋', 数量: 1 }
                ]
            },
            物品列表: [
                // AI 补写的同名词目带完整武器数值（虽然名字是储物袋，模拟 AI 乱填数值的场景）
                { ID: 'Item030', 名称: '旧储物袋', 类型: '杂物', 品质: '良品', 描述: '更详细的描述文本。',
                  最小攻击: 5, 最大攻击: 12, 当前耐久: 30, 最大耐久: 45, 词条列表: [{ 名称: '扩容', 属性: '储物格', 数值: 3, 类型: '固定值' }] }
            ]
        } as any);

        const bags = role.物品列表.filter((item: any) => item.名称 === '旧储物袋');
        expect(bags).toHaveLength(1);
        const bag = bags[0] as any;
        // bg 归并必须承接 AI 侧独有的战斗字段，而不是丢弃
        expect(bag.最小攻击).toBe(5);
        expect(bag.最大攻击).toBe(12);
        expect(bag.当前耐久).toBe(30);
        expect(bag.最大耐久).toBe(45);
        expect(Array.isArray(bag.词条列表) && bag.词条列表.length).toBeGreaterThanOrEqual(1);
        // AI 侧的词条必须被承接（后处理链可能再按语义补词条，如储物袋自动补负重）
        expect(bag.词条列表.some((entry: any) => entry?.名称 === '扩容' && entry?.数值 === 3)).toBe(true);
        expect(bag.描述).toBe('更详细的描述文本。');
        // 堆叠数量累加
        expect(bag.堆叠数量).toBe(2);
    });

    it('装备链保护对象（itm_equip_ 前缀）不会被并入同名 bg 条目', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            出身背景: {
                名称: '散修遗孤',
                初始物品: [
                    { 名称: '青锋剑', 描述: '父亲留下的旧剑', 数量: 1 }
                ]
            },
            物品列表: [
                { ID: 'itm_equip_1', 名称: '青锋剑', 类型: '武器', 描述: 'AI 补写的装备实体', 最小攻击: 8, 最大攻击: 15, 当前装备部位: '主武器' }
            ],
            装备: { 主武器: 'itm_equip_1' }
        } as any);

        const swords = role.物品列表.filter((item: any) => item.名称 === '青锋剑');
        // 装备实体保持独立，不并入 bg 条目（否则装备引用悬空）
        expect(swords.length).toBeGreaterThanOrEqual(1);
        const equipEntity = swords.find((item: any) => item.ID === 'itm_equip_1') as any;
        expect(equipEntity).toBeTruthy();
        expect(equipEntity.最小攻击).toBe(8);
    });

    it('同名词物合并不会吃掉不同品质或武器类物品', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [
                { ID: 'Item020', 名称: '凡铁短剑', 类型: '武器', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item021', 名称: '凡铁短剑', 类型: '武器', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item022', 名称: '布包', 类型: '杂物', 品质: '凡品', 堆叠数量: 1 },
                { ID: 'Item023', 名称: '布包', 类型: '杂物', 品质: '上品', 堆叠数量: 1 }
            ]
        } as any);

        const names = role.物品列表.map((item: any) => String(item?.名称 || ''));
        // 武器不合并
        expect(names.filter((name) => name === '凡铁短剑').length).toBe(2);
        // 不同品质不合并（buildKey 含品质）
        expect(names.filter((name) => name === '布包').length).toBe(2);
    });

    it('开局重述背景物品：残卷不翻倍、粗布旧储物袋与旧储物袋只保留一条（diag_20261202113301）', () => {
        // 诊断单现场：建档时背景资产已落地（已补齐系统丹药预设=true），
        // AI 回合 0 又 push 了背景物品的具体化重述条目，且自动装备穿上了「粗布旧储物袋」。
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            已补齐系统丹药预设: true,
            出身背景: { 名称: '散修遗孤', 初始物品: [] },
            物品列表: [
                { ID: 'bg_item_残卷', 名称: '残卷', 类型: '杂物', 描述: '父辈留下的半部功法残篇', 堆叠数量: 1, 是否可堆叠: true, 最大堆叠: 99, 当前耐久: 1, 最大耐久: 1 },
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋', 堆叠数量: 1, 是否可堆叠: true, 最大堆叠: 99, 当前耐久: 1, 最大耐久: 1 },
                { ID: 'Item001', 名称: '粗布旧储物袋', 类型: '法器', 描述: '磨损严重的粗布旧储物袋，空间狭小。', 当前耐久: 35, 最大耐久: 80, 堆叠数量: 1 },
                { ID: 'Item002', 名称: '残卷', 类型: '秘籍', 描述: '半册纸页泛黄的旧修真残卷，父辈遗留之物。', 当前耐久: 40, 最大耐久: 60, 堆叠数量: 1 }
            ],
            装备: { 腰部: 'Item001' }
        } as any, { 补建缺失装备引用: true });

        const scrolls = role.物品列表.filter((item: any) => item.名称 === '残卷');
        expect(scrolls).toHaveLength(1);
        expect(scrolls[0].堆叠数量).toBe(1);
        expect(scrolls[0].当前耐久).toBe(40);
        const bags = role.物品列表.filter((item: any) => /储物袋/.test(item.名称));
        expect(bags).toHaveLength(1);
        expect(role.装备.储物).toBe(bags[0].ID);
        expect(role.装备.腰部).toBe('无');
        expect(bags[0].当前耐久).toBe(35);
    });
    it('背景占位条目被 AI 具体化后只剩一条，且储物袋归储物类、占位耐久/价值按品质补足', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            已补齐系统丹药预设: true,
            出身背景: { 名称: '散修遗孤', 初始物品: [] },
            物品列表: [
                // 背景物化占位：类型只有杂物、耐久 1/1、价值 0
                { ID: 'bg_item_残卷', 名称: '残卷', 类型: '杂物', 描述: '父辈留下的半部功法残篇', 堆叠数量: 1, 是否可堆叠: true, 最大堆叠: 99, 当前耐久: 1, 最大耐久: 1 },
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋，仅剩巴掌大的空间可用', 堆叠数量: 1, 是否可堆叠: true, 最大堆叠: 99, 当前耐久: 1, 最大耐久: 1 },
                // AI 按剧情把「残卷」具体化成「散修吐纳残卷」
                { ID: 'Item001', 名称: '散修吐纳残卷', 类型: '秘籍', 品质: '凡品', 描述: '记载散修吐纳法门的残卷，纸页泛黄，字迹尚可辨认。', 堆叠数量: 1 }
            ],
            装备: { 腰部: 'bg_item_旧储物袋' }
        } as any, { 补建缺失装备引用: true });

        // 1. 残卷只剩一条，且用 AI 的具体名称；占位条目被吸收，不出现「残卷 + 散修吐纳残卷」两条
        const scrolls = role.物品列表.filter((item: any) => /残卷/.test(item.名称));
        expect(scrolls).toHaveLength(1);
        expect(scrolls[0].名称).toBe('散修吐纳残卷');
        expect(scrolls[0].类型).toBe('秘籍');
        // 非装备不留耐久占位，且不能再是 0 价值
        expect(scrolls[0].最大耐久).toBe(0);
        expect(scrolls[0].价值).toBeGreaterThan(0);

        // 2. 储物袋是独立的「储物」类，既不是杂物也不是防具；耐久/价值不能停在 1/1、0
        const bags = role.物品列表.filter((item: any) => /储物袋/.test(item.名称));
        expect(bags).toHaveLength(1);
        expect(bags[0].类型).toBe('储物');
        expect(bags[0].最大耐久).toBeGreaterThan(1);
        expect(bags[0].当前耐久).toBe(bags[0].最大耐久);
        expect(bags[0].价值).toBeGreaterThan(0);
    });

    /**
     * 玩家反馈（v2.0.12 截图）：乾坤袋里出现两个「旧储物袋」，且都被标成「防具」；
     * 法宝装备栏里储物袋占着「上装（胸部）」槽，真正的粗布青灰道袍反而没穿上。
     *
     * 根因是同一件事：储物容器被归成「防具」→ 规范化会把它当护甲自动装备 →
     * 带上「当前装备部位」后被装备链保护 → 同名归并被跳过（两个储物袋并存），
     * 同时推断槽位时抢到护甲槽（道袍穿不上）。
     */
    it('储物容器不再归防具：不重复、只挂独立储物槽、不抢道袍胸部槽或腰部槽', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            已补齐系统丹药预设: true,
            出身背景: { 名称: '散修遗孤', 初始物品: [] },
            物品列表: [
                // 背景物化的占位储物袋
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋，仅剩巴掌大的空间可用', 堆叠数量: 1, 是否可堆叠: true, 最大堆叠: 99, 当前耐久: 1, 最大耐久: 1 },
                // AI 开局照建档又写一份同名储物袋，并按剧情写明类型（常见写法：杂物 / 法器 / 防具）
                { ID: 'Item003', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋，仅剩巴掌大的空间可用', 堆叠数量: 1 },
                // AI 给的开局衣物，类型由模型随意填写
                { ID: 'Item004', 名称: '粗布青灰道袍', 类型: '防具', 描述: '质地粗粝但裁制合身的青灰色旧道袍', 当前耐久: 25, 最大耐久: 30, 堆叠数量: 1 }
            ]
        } as any, { 补建缺失装备引用: true });

        const bags = role.物品列表.filter((item: any) => /储物袋/.test(item.名称));
        expect(bags).toHaveLength(1);
        expect(bags[0].类型).toBe('储物');

        // 储物袋只挂独立储物槽，绝不占胸部/盔甲/腰部等槽位
        expect(role.装备.储物).toBe(bags[0].ID);
        for (const slot of ['头部', '胸部', '盔甲', '内衬', '腿部', '手部', '足部', '腰部']) {
            expect(role.装备[slot as keyof typeof role.装备], `${slot} 不应被储物袋占用`).not.toBe(bags[0].ID);
        }

        // 道袍穿在它该在的护甲槽上
        const robe = role.物品列表.find((item: any) => item.名称 === '粗布青灰道袍');
        expect(role.装备.胸部).toBe(robe.ID);
    });

    it('AI 把储物容器写成「防具」时也会纠正为储物，且只挂独立储物槽', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [
                // 模型直接把纳戒标成防具、还写了「衣」字描述的情形
                { ID: 'Item010', 名称: '乌木纳戒', 类型: '防具', 描述: '可收纳衣物的乌木戒指', 堆叠数量: 1 }
            ]
        } as any);

        const ring = role.物品列表.find((item: any) => item.名称 === '乌木纳戒');
        expect(ring.类型).toBe('储物');
        expect(role.装备.储物).toBe(ring.ID);
        expect(role.装备.腰部).toBe('无');
        expect(role.装备.胸部).toBe('无');
    });

    it('描述里只是提到储物袋的衣物不会被改成储物，仍按防具穿在胸部', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [
                { ID: 'Item020', 名称: '粗布道袍', 类型: '防具', 描述: '内侧缝有放置储物袋的口袋。', 堆叠数量: 1 }
            ]
        } as any);

        const robe = role.物品列表[0];
        expect(robe.类型).toBe('防具');
        expect(role.装备.胸部).toBe(robe.ID);
        expect(role.装备.腰部).toBe('无');
        // 第二层：它也不能因为描述里有「储物袋」三个字就被凭空补一条「最大负重 +50」的扩容词条
        expect(JSON.stringify(robe.词条列表 || [])).not.toContain('最大负重');
    });

    it('旧档升级：非容器物品上旧版误生成的「储物扩容」词条会被迁移清理', () => {
        // 旧版缺陷会给「描述提到储物袋的道袍」自动塞「储物扩容 / 最大负重 +50」词条；
        // 升级后物品本体判定（storageCarry.物品本体是储物容器）会把这条残留词条当成容器证据，
        // 道袍重新占腰部槽、虚增负重 —— 必须在规范化与负重同步入口处清掉。
        const 旧词条 = [{ 名称: '储物扩容', 属性: '最大负重', 数值: 50, 依据: '储物袋/储物戒指直接提高负重上限。' }];
        const role = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 150,
            装备: { 胸部: 'Item020', 腰部: '无' },
            物品列表: [
                { ID: 'Item020', 名称: '粗布道袍', 类型: '防具', 描述: '内侧缝有放置储物袋的口袋。', 词条列表: [...旧词条], 堆叠数量: 1 }
            ]
        } as any);

        const robe = role.物品列表[0];
        expect(robe.类型).toBe('防具');
        expect(robe.词条列表).toHaveLength(0);
        expect(role.装备.腰部).toBe('无');
        expect(role.装备.胸部).toBe('Item020');
        expect(role.储物负重加成.总计).toBe(0);
        expect(role.最大负重).toBe(150);
    });

    it('旧档升级：AI 手写的储物扩容词条（依据不同）不会被误清', () => {
        const role = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 150,
            物品列表: [
                {
                    ID: 'Item030', 名称: '乌木纳戒', 类型: '储物', 描述: '空间不小的储物纳戒。',
                    词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 30, 依据: '戒指内部别有洞天，可容十斗之物。' }],
                    堆叠数量: 1
                }
            ]
        } as any);

        const ring = role.物品列表[0];
        expect(ring.词条列表).toHaveLength(1);
        expect(ring.词条列表[0].依据).toBe('戒指内部别有洞天，可容十斗之物。');
        expect(role.储物负重加成.总计).toBe(30);
    });

    it('旧档升级：真实储物容器上的固定扩容词条不会被误清，加成仍生效', () => {
        const role = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 150,
            物品列表: [
                {
                    ID: 'Item031', 名称: '旧储物袋', 类型: '储物', 描述: '破损的粗布储物袋。',
                    词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 50, 依据: '储物袋/储物戒指直接提高负重上限。' }],
                    堆叠数量: 1
                }
            ]
        } as any);

        const bag = role.物品列表[0];
        expect(bag.词条列表).toHaveLength(1);
        expect(role.储物负重加成.总计).toBe(50);
        expect(role.最大负重).toBe(200);
    });

    it('真实容器删掉容器属性后多轮同步，扩容词条不丢、容量不缩水（CodeRabbit round4 如意囊）', () => {
        const 建角色 = () => ({
            姓名: '杨培强',
            最大负重: 100,
            物品列表: [{
                ID: 'C1',
                名称: '如意囊',
                类型: '储物',
                描述: '一只小巧的储物袋，可容纳 80 斤之物。',
                容器属性: { 容器类型: '储物袋', 最大容量: 80 },
                堆叠数量: 1
            }]
        } as any);
        // 第一次同步生成扩容词条并删掉 容器属性；第二次同步时名称「如意囊」不在容器词表、
        // 容器字段已删——若只靠本体判定清理，80 斤词条会被误删、最大负重从 180 缩回 100。
        const 第一次 = 同步角色储物负重上限(建角色());
        expect(第一次.最大负重).toBe(180);
        expect(第一次.物品列表[0].容器属性).toBeUndefined();
        const 第二次 = 同步角色储物负重上限(JSON.parse(JSON.stringify(第一次)));
        expect(第二次.物品列表[0].词条列表).toHaveLength(1);
        expect(第二次.储物负重加成.总计).toBe(80);
        expect(第二次.最大负重).toBe(180);
        // 第三轮继续稳定
        const 第三次 = 同步角色储物负重上限(JSON.parse(JSON.stringify(第二次)));
        expect(第三次.最大负重).toBe(180);
    });

    it('升级旧档：真实容器只剩旧固定文案词条（容器字段已丢）时容量不缩水（CodeRabbit round5）', () => {
        // 旧版同步链会删掉 容器属性；升级输入里如意囊只剩名称 + 描述（带明确容量数字）
        // + 旧固定依据词条。描述带数字的旧词条是容器自身加成，不能按「误生成」清理。
        const role = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 100,
            物品列表: [{
                ID: 'C1',
                名称: '如意囊',
                类型: '储物',
                描述: '一只小巧的储物袋，可容纳 80 斤之物。',
                词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 80, 依据: '储物袋/储物戒指直接提高负重上限。' }],
                堆叠数量: 1
            }]
        } as any);
        const bag = role.物品列表[0];
        expect(bag.词条列表).toHaveLength(1);
        // 保留下来后由规范化重钉成容器本体依据，之后轮次不再进清理分支
        expect(bag.词条列表[0].依据).toBe('容器本体（如意囊）扩容，直接提高负重上限。');
        expect(role.储物负重加成.总计).toBe(80);
        expect(role.最大负重).toBe(180);
        // 再同步一轮仍稳定
        const 第二次 = 同步角色储物负重上限(JSON.parse(JSON.stringify(role)));
        expect(第二次.储物负重加成.总计).toBe(80);
        expect(第二次.最大负重).toBe(180);
    });

    it('升级旧档：描述直陈本体（无数字）的容器不按附着物误清（CodeRabbit round6）', () => {
        // 清理迁移按「表述形态」区分真伪容器（CodeRabbit round6 Major）：
        //   直陈本体：「一只小巧的储物袋」→ 真实容器，旧词条保留并重钉（数值无论 50 还是 80）；
        //   附着物表述：「内侧缝有放置储物袋的口袋」→ 旧版误生成来源，照清。
        // 不再用数值与默认表比较：真实容器的容量可能恰好等于关键词默认值（+50）。
        const 保留档80 = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 100,
            物品列表: [{
                ID: 'C1', 名称: '如意囊', 类型: '储物',
                描述: '一只小巧的储物袋。',
                词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 80, 依据: '储物袋/储物戒指直接提高负重上限。' }],
                堆叠数量: 1
            }]
        } as any);
        expect(保留档80.物品列表[0].词条列表).toHaveLength(1);
        expect(保留档80.物品列表[0].词条列表[0].依据).toBe('容器本体（如意囊）扩容，直接提高负重上限。');
        expect(保留档80.储物负重加成.总计).toBe(80);
        expect(保留档80.最大负重).toBe(180);

        // 容量恰好等于默认值的真实容器：+50 也保留（数值不是区分依据）
        const 保留档50 = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 100,
            物品列表: [{
                ID: 'C2', 名称: '如意囊', 类型: '储物',
                描述: '一只小巧的储物袋。',
                词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 50, 依据: '储物袋/储物戒指直接提高负重上限。' }],
                堆叠数量: 1
            }]
        } as any);
        expect(保留档50.物品列表[0].词条列表).toHaveLength(1);
        expect(保留档50.储物负重加成.总计).toBe(50);
        expect(保留档50.最大负重).toBe(150);

        // 对照：道袍（附着物表述 + 旧固定依据词条）仍会被清理，不改类、不挂腰部
        const 道袍档 = 同步角色储物负重上限({
            姓名: '杨培强',
            最大负重: 150,
            装备: { 胸部: 'Item020', 腰部: '无' },
            物品列表: [
                {
                    ID: 'Item020', 名称: '粗布道袍', 类型: '防具', 描述: '内侧缝有放置储物袋的口袋。',
                    词条列表: [{ 名称: '储物扩容', 属性: '最大负重', 数值: 50, 依据: '储物袋/储物戒指直接提高负重上限。' }],
                    堆叠数量: 1
                }
            ]
        } as any);
        expect(道袍档.物品列表[0].类型).toBe('防具');
        expect(JSON.stringify(道袍档.物品列表[0].词条列表 || [])).not.toContain('最大负重');
        expect(道袍档.储物负重加成.总计).toBe(0);
        expect(道袍档.装备.腰部).toBe('无');
    });

    it('没有容量字段的普通背包 / 包裹 / 腰袋：归储物类并能挂独立储物槽，但不会被虚构负重加成', () => {
        for (const 名称 of ['背包', '包裹', '腰袋']) {
            const role = 规范化角色物品容器映射({
                姓名: '杨培强',
                物品列表: [{ ID: `bag_${名称}`, 名称, 堆叠数量: 1 }]
            } as any);
            const bag = role.物品列表[0];
            expect(bag.类型, `${名称} 应归为储物`).toBe('储物');
            expect(获取物品可装备槽位(bag), `${名称} 应可装备到储物槽`).toEqual(['储物']);
            // 普通容器不是修行界储物袋：没有任何容量 / 扩容依据，不能凭空加负重上限
            const 加成后 = 同步角色储物负重上限(规范化角色物品容器映射({
                姓名: '杨培强', 最大负重: 100,
                物品列表: [{ ID: `bag_${名称}`, 名称, 堆叠数量: 1 }]
            } as any));
            expect(加成后.储物负重加成.总计, `${名称} 不应获得负重加成`).toBe(0);
            expect(加成后.最大负重).toBe(100);
        }
    });

    it('真正的储物袋仍会纠正为储物并使用独立储物槽位', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [{ ID: 'Item021', 名称: '旧储物袋', 类型: '杂物', 描述: '破损的粗布储物袋', 堆叠数量: 1 }]
        } as any);
        const bag = role.物品列表[0];
        expect(bag.类型).toBe('储物');
        expect(role.装备.储物).toBe(bag.ID);
        expect(role.装备.腰部).toBe('无');
        expect(获取物品可装备槽位(bag)).toEqual(['储物']);
    });

    it('饰品玉佩绝不因描述含「胸前」抢占胸部上装槽：玉佩进佩饰、青衫穿胸部、储物袋进储物槽（诊断单回归）', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            已补齐系统丹药预设: true,
            装备: {
                胸部: 'Item001',
                副法宝: 'Item001',
                腿部: 'Item003',
                足部: 'Item004',
                腰部: 'bg_item_旧储物袋'
            },
            物品列表: [
                { ID: 'bg_item_旧储物袋', 名称: '旧储物袋', 类型: '储物', 品质: '凡品', 描述: '破损的粗布储物袋', 堆叠数量: 1, 当前装备部位: '腰部' },
                { ID: 'Item001', 名称: '破旧玉佩', 类型: '饰品', 品质: '良品', 描述: '杨培强贴身佩戴在胸前的残缺古玉，遇险时隐隐发热并急促震动，似能预警祸福。', 堆叠数量: 1, 当前装备部位: '胸部' },
                { ID: 'Item002', 名称: '粗布青衫', 类型: '防具', 品质: '凡品', 装备位置: '胸部', 物理防御: 1, 内功防御: 0, 描述: '质地粗糙的凡品青布短衫', 堆叠数量: 1 },
                { ID: 'Item003', 名称: '粗布长裤', 类型: '防具', 品质: '凡品', 装备位置: '腿部', 物理防御: 1, 内功防御: 0, 堆叠数量: 1 },
                { ID: 'Item004', 名称: '旧布鞋', 类型: '防具', 品质: '凡品', 装备位置: '足部', 物理防御: 1, 内功防御: 0, 堆叠数量: 1 }
            ]
        } as any);

        const pendant = role.物品列表.find((item: any) => item.ID === 'Item001');
        const shirt = role.物品列表.find((item: any) => item.ID === 'Item002');
        const bag = role.物品列表.find((item: any) => item.ID === 'bg_item_旧储物袋');

        expect(获取物品可装备槽位(pendant)).toEqual(['饰品']);
        expect(获取物品可装备槽位(bag)).toEqual(['储物']);
        expect(获取物品可装备槽位(shirt)).toEqual(['胸部']);

        expect(role.装备.胸部).toBe('Item002');
        expect(role.装备.饰品).toBe('Item001');
        expect(role.装备.储物).toBe('bg_item_旧储物袋');
        expect(role.装备.腰部).toBe('无');
        expect(role.装备.腿部).toBe('Item003');
        expect(role.装备.足部).toBe('Item004');

        expect(shirt.当前装备部位).toBe('胸部');
        expect(pendant.当前装备部位).toBe('饰品');
        expect(bag.当前装备部位).toBe('储物');
    });

    it('AI 把开局衣物写成「衣物/衣服/服饰/护甲」等别名时照样自动穿上（玩家反馈：装备没有自动装备上）', () => {
        for (const 类型 of ['衣物', '衣服', '服饰', '服装', '布衣', '护甲', '盔甲', '上衣', '装备']) {
            const role = 规范化角色物品容器映射({
                姓名: '杨培强',
                物品列表: [
                    { ID: 'R1', 名称: '粗布青灰道袍', 类型, 描述: '质地粗粝的青灰色旧道袍', 堆叠数量: 1 }
                ]
            } as any);
            const robe = role.物品列表[0];
            expect(robe.类型, `类型「${类型}」应归一为防具`).toBe('防具');
            expect(role.装备.胸部, `类型「${类型}」的道袍应穿在胸部`).toBe(robe.ID);
        }
    });

    it('类型归一化只收无歧义的别名：法器/法宝/消耗品等保持原类型', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [
                { ID: 'A', 名称: '青竹飞剑', 类型: '法器', 描述: '青竹削成的飞剑', 堆叠数量: 1 },
                { ID: 'B', 名称: '护身玉符', 类型: '法宝', 描述: '贴身佩戴的护身玉符', 堆叠数量: 1 },
                { ID: 'C', 名称: '聚气丹', 类型: '消耗品', 描述: '服下后可聚气', 堆叠数量: 3 }
            ]
        } as any);
        expect(role.物品列表.map((item: any) => item.类型)).toEqual(['法器', '法宝', '消耗品']);
        // 护身玉符名字里有「符」，但类型是法宝，不应被当成防具/消耗品穿戴或服用
        expect(Object.values(role.装备).every((ref: any) => ref === '无')).toBe(true);
    });

    it('泛称「装备」按名称推断子类：铁剑归武器而不是防具（CodeRabbit round4）', () => {
        const role = 规范化角色物品容器映射({
            姓名: '杨培强',
            物品列表: [
                { ID: 'W1', 名称: '铁剑', 类型: '装备', 描述: '一柄制式铁剑。', 堆叠数量: 1 },
                { ID: 'A1', 名称: '皮质护甲', 类型: '装备', 描述: '硝好的皮甲。', 堆叠数量: 1 },
                { ID: 'M1', 名称: '乌石', 类型: '装备', 描述: '一块看不出用途的石头。', 堆叠数量: 1 }
            ]
        } as any);
        const sword = role.物品列表.find((item: any) => item.ID === 'W1');
        const armor = role.物品列表.find((item: any) => item.ID === 'A1');
        const stone = role.物品列表.find((item: any) => item.ID === 'M1');
        // 武器不能因为类型写成「装备」就被归成防具、自动穿上胸部
        expect(sword.类型).toBe('武器');
        expect(role.装备.主武器).toBe('W1');
        expect(role.装备.胸部).not.toBe('W1');
        expect(armor.类型).toBe('防具');
        // 名称推不出子类：保持未归类（空串），不会写成防具被自动穿上（CodeRabbit round4 ③）
        expect(stone.类型).toBe('');
        expect(Object.values(role.装备).every((ref: any) => ref !== 'M1')).toBe(true);
    });


});
