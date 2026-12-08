export interface 标准使用效果 {
    目标属性: string;
    数值: number;
    依据?: string;
}

const 取文本 = (value: unknown, fallback = ''): string => (
    typeof value === 'string' ? value.trim() : fallback
);

const 取数字 = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const 规范属性名 = (value: unknown): string => {
    const text = 取文本(value);
    if (!text || text === '目标属性' || text === '未知' || text === '无') return '';
    if (/气血|生命|血量|伤势/.test(text)) return '全身血量';
    if (/内力|真气|灵力/.test(text)) return '当前内力';
    if (/精力|体力|耐力/.test(text)) return '当前精力';
    if (/饱腹|饥饿/.test(text)) return '当前饱腹';
    if (/水分|口渴/.test(text)) return '当前水分';
    return text;
};

const 推断基础数值 = (item: any): number => {
    const quality = 取文本(item?.品质);
    const qualityBase: Record<string, number> = {
        凡品: 20,
        良品: 40,
        上品: 70,
        极品: 110,
        绝世: 160,
        传说: 240,
    };
    const byQuality = qualityBase[quality] ?? 35;
    const byValue = Math.round(Math.max(0, 取数字(item?.价值)) / 12);
    return Math.max(10, Math.min(300, Math.max(byQuality, byValue)));
};

const 是否攻杀消耗品 = (text: string): boolean => (
    /毒箭|毒羽箭|箭簇|羽箭|毒镖|毒针|毒刃|暗器|毒粉|迷烟|断肠|见血封喉|淬毒|涂毒|麻痹|致盲|控场/.test(text)
);

export const 规范化消耗品使用效果 = (item: any): 标准使用效果[] => {
    if (!item || 取文本(item?.类型) !== '消耗品') return [];

    const rawEffects = Array.isArray(item?.使用效果) ? item.使用效果 : [];
    const effects: 标准使用效果[] = rawEffects
        .map((effect: any) => ({
            目标属性: 规范属性名(effect?.目标属性),
            数值: 取数字(effect?.数值, Number.NaN),
            依据: 取文本(effect?.依据),
        }))
        .filter((effect) => (
            effect.目标属性
            && effect.目标属性 !== '目标属性'
            && Number.isFinite(effect.数值)
            && effect.数值 !== 0
        ));

    const text = `${取文本(item?.名称)} ${取文本(item?.描述)} ${取文本(item?.视觉描述)}`;
    const base = 推断基础数值(item);
    const inferred: 标准使用效果[] = [];
    const add = (目标属性: string, 数值: number, 依据: string) => {
        inferred.push({ 目标属性, 数值: Math.round(数值), 依据 });
    };

    if (是否攻杀消耗品(text)) {
        const toxicity = Math.max(取数字(item?.毒性), Math.round(base * 0.6));
        const attackEffects = effects.filter((effect) => /杀伤|敌方|中毒|命中|防御|身法|迟滞|麻痹|致盲/.test(effect.目标属性));
        if (!attackEffects.some((effect) => !/^敌方/.test(effect.目标属性) && effect.数值 > 0)) {
            add('杀伤力', Math.max(10, Math.round(base * 0.9)), '根据名称/描述中的毒箭、箭簇、淬毒或暗器特征补全为攻杀效能。');
        }
        if (!attackEffects.some((effect) => /^敌方/.test(effect.目标属性) || effect.数值 < 0)) {
            add('敌方中毒', -toxicity, '根据名称/描述中的毒性、断肠、见血封喉等词补全为对敌减益。');
        }
        return 合并同类效果([...attackEffects, ...inferred]);
    }

    if (effects.length > 0) return 合并同类效果(effects);

    if (/内力|真气|灵力|回气|补气|补内|元气|引气|聚气|吐纳|行气/.test(text)) {
        add('当前内力', base, '根据名称/描述中的内力、真气、回气、引气等词补全。');
    }
    if (/精力|体力|耐力|醒神|续航|疲劳|提神/.test(text)) {
        add('当前精力', base, '根据名称/描述中的精力、体力、醒神等词补全。');
    }
    if (/气血|生命|疗伤|活血|止血|接骨|续筋|回春|伤势|创伤|金创|外伤|生肌|愈伤|急救|回血|补血|跌打|护脉|续命|大还|小还|解毒|清毒|驱毒|化瘀|绷带|包扎|防感染|防止感染/.test(text)) {
        add('全身血量', Math.round(base * 0.75), '根据名称/描述中的金创、疗伤、止血、护脉或解毒等词补全。');
    }
    if (/火球|冰锥|雷光|雷击|五雷|天雷|剑符|飞剑符|爆裂|烈焰|烈火|风刃|炎爆|符箭/.test(text)) {
        add('杀伤力', Math.max(6, Math.round(base * 0.4)), '根据名称/描述中的攻杀符箓特征补全为对敌杀伤效能。');
        if (/冰锥|寒冰|迟滞|定身|束缚/.test(text)) {
            add('敌方身法', -Math.max(3, Math.round(base * 0.15)), '根据名称/描述中的寒冰/迟滞特征补全为对敌身法削弱。');
        }
    }
    if (/金刚符|护体符|护身符|铁甲符|金钟符|玄甲符/.test(text)) {
        add('防御', Math.max(3, Math.round(base * 0.15)), '根据名称/描述中的护体符箓特征补全为防御增益。');
    }
    if (/神行符|御风符|疾行符|轻身符|传音符|缩地符/.test(text)) {
        add('身法', Math.max(2, Math.round(base * 0.12)), '根据名称/描述中的身法/传音符箓特征补全为身法增益。');
    }
    if (/饱腹|干粮|食物|饭|肉|糕|饼|酒|茶/.test(text)) {
        add('当前饱腹', Math.round(base * 0.8), '根据名称/描述中的食物、干粮、酒茶等词补全。');
    }
    if (/水分|清水|泉水|甘露|饮水|解渴/.test(text)) {
        add('当前水分', Math.round(base * 0.8), '根据名称/描述中的水分、清水、甘露等词补全。');
    }
    if (/迷烟|烟弹|毒粉|麻痹|眩晕|致盲|控场/.test(text)) {
        add('敌方命中', -15, '根据名称/描述中的迷烟、麻痹、致盲等词补全为战术控场效果。');
    }
    if (inferred.length === 0 && /丹|药|丸|散|膏|露/.test(text)) {
        add('当前精力', Math.round(base * 0.6), '旧存档缺少明确效果，按丹药/药品兜底补为精力恢复。');
    }

    return 合并同类效果(inferred);
};

const 合并同类效果 = (effects: 标准使用效果[]): 标准使用效果[] => {
    const merged = new Map<string, 标准使用效果>();
    effects.forEach((effect) => {
        const current = merged.get(effect.目标属性);
        if (!current) {
            merged.set(effect.目标属性, { ...effect });
            return;
        }
        current.数值 += effect.数值;
        if (!current.依据 && effect.依据) current.依据 = effect.依据;
    });
    return Array.from(merged.values());
};
