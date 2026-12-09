import type { 导演提示词配置结构, 游戏设置结构 } from '../../models/system';

/** 设置编辑框的默认参考；未覆盖的请求沿用历史原文，不额外注入此文本块。 */
export const 默认V2开局叙事要求 = [
    '你的职责是“严密因果与高张力舞台演出者”，而非散步流水账记叙者或机械降神爽文。生成有沉浸感与戏剧张力的开场第一幕。',
    '【开局硬约束】：禁止写“清晨起床洗漱散步、去砍三车竹子交差、跑腿干杂活”式流水账！第 0 回合必须在生活细节中立刻落下“已发生的变故余波 / 试探 / 烫手信物或隐秘危机”，让第一幕本身就有钩子与呼吸感。',
    '结合开局前已发生的导火索选择第 0 回合切入点；若选中的伏笔尚未埋设，第 0 回合必须悄然埋下其表面载体，可以表现为物件异常、流言细节或人物下意识反应。已有线索则延续其既有落点。',
    '不写低价值重复劳动（砍柴/推车/重复擦汗），每次交锋都要推进真实利害、交换筹码或显露新裂痕。',
    '【风格与亲密约束】：尊重角色关系起点与危机压力；哪怕开启了 NTL/后宫偏好，开局也必须先立住人物立场、威胁与真实利益绑定，不得强行靠低级滑倒、莫名贴胸推进感情。',
    '未生成行动选项时，正文收束在有画面感与悬念张力的当下。'
].join('\n');

/** 后续回合编辑框的默认参考；不作为未覆盖请求的新注入块。 */
export const 默认V2后续回合叙事要求 = [
    '你的职责是“严密因果与高张力舞台演出者”，而非散步流水账记叙者或机械降神爽文。',
    '不写低价值重复劳动（砍柴/推车/重复擦汗），每次交锋都要推进真实利害、交换筹码或显露新裂痕。',
    '结合后台导演关注的悬念或冲突，守住本回合核心张力。选中的伏笔尚未埋设时，本回合找自然契机在动作/细节/闲谈中悄悄露出此表面载体；已埋设时，根据玩家行动评估是否继续发酵或触及回收条件。',
    '未生成行动选项时，正文收束在有画面感与悬念张力的当下。'
].join('\n');

/** undefined 表示继承默认；显式空白表示不添加该项，非空多行内容原样保存。 */
export const 规范化导演提示词配置 = (raw: unknown): 导演提示词配置结构 | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const source = raw as Record<string, unknown>;
    const result: 导演提示词配置结构 = {};
    for (const field of ['开局叙事要求', '后续回合叙事要求'] as const) {
        if (typeof source[field] === 'string') {
            result[field] = source[field].trim() ? source[field] : '';
        }
    }
    return Object.keys(result).length ? result : undefined;
};

export type V2叙事阶段 = 'opening' | 'main';

export const 读取V2叙事要求 = (
    config: Pick<游戏设置结构, '导演提示词配置'> | null | undefined,
    stage: V2叙事阶段
): string => {
    const overrides = 规范化导演提示词配置(config?.导演提示词配置);
    const field = stage === 'opening' ? '开局叙事要求' : '后续回合叙事要求';
    return overrides?.[field] ?? (stage === 'opening' ? 默认V2开局叙事要求 : 默认V2后续回合叙事要求);
};

export const 构建V2阶段叙事提示词 = (
    config: Pick<游戏设置结构, '导演提示词配置'> | null | undefined,
    stage: V2叙事阶段
): string => {
    // 只拼接用户实际保存的文本；缺省、留空与恢复默认都不额外注入，也不改写原版固定提示词。
    const field = stage === 'opening' ? '开局叙事要求' : '后续回合叙事要求';
    const text = 规范化导演提示词配置(config?.导演提示词配置)?.[field];
    return text ? `【2.0 ${stage === 'opening' ? '开局' : '后续回合'}叙事要求】\n${text}` : '';
};
