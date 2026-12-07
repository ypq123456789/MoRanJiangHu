/**
 * 玩家可见文本的引用括号清洗。
 *
 * 玩家需求（v2.0.16 反馈）：正文、选项、任务、道具、功法、宗门等所有面向玩家的文本里，
 * 物品引用的书名号《》与尖括号<>都不该出现在界面上——它们是给 AI 的引用标记，
 * 展示时应只保留名字本身（必要时由组件自己加高亮/特殊样式）。
 *
 * 注意：只在「展示层」清洗，不要写回存档/AI 协议文本，否则下一回合模型会失去引用线索。
 */
const 书名号 = /《\s*([^《》\n]{1,40}?)\s*》/gu;
const 尖括号 = /[<＜]\s*([^<>＜＞\n]{1,40}?)\s*[>＞]/gu;
// 【】是旁白/判定/角色名的协议标签，不去；「」是普通引号，也不去。
export const 去除展示引用括号 = (value: unknown): string => {
    if (typeof value !== 'string' || !value) return typeof value === 'string' ? value : '';
    return value.replace(书名号, '$1').replace(尖括号, '$1');
};

/**
 * 将装备槽位中保存的物品 ID（如 Item001、itm_guyucanpei、bg_item_xxx）
 * 或原始引用字符串解析为面向玩家的干净物品名称。
 */
export const 解析装备引用展示名称 = (raw: unknown, items?: any[]): string => {
    const v = typeof raw === 'string' ? raw.trim() : '';
    if (!v || v === '无' || v === '暂无') return '无';
    if (Array.isArray(items)) {
        const normalizedRef = v.toLowerCase();
        const found = items.find((it: any) => {
            if (!it || typeof it !== 'object') return false;
            const id = String(it.ID ?? it.id ?? '').trim().toLowerCase();
            const name = String(it.名称 ?? it.name ?? '').trim();
            return (id && id === normalizedRef) || name === v;
        });
        if (found) {
            const name = String(found.名称 ?? found.name ?? '').trim();
            if (name) return 去除展示引用括号(name);
        }
    }
    return 去除展示引用括号(v);
};
