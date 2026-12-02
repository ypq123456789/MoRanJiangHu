/**
 * 场所内房间的「圆形拓扑」：错落摆放与通路绕行（v2.0.13）。
 *
 * 旧版把房间圆画在矩形格子的正中：同排几个格子中心共线，房间整齐排成一行，
 * 两端房间之间的通路直线必然横穿中间的房间。这里做两件事：
 * 1. 错落：每个房间圆按「自己 id」的稳定哈希从格子中心偏移一点，房间不再共线。
 *    偏移只取决于 id，与场所里还有哪些房间无关——新增、删除别的房间都不会让
 *    某个房间在地图上挪动（存档稳定性优先于任何「整体更好看」的全局优化）。
 *    半径同时缩到格子的 72%，偏移后相邻格子的圆仍不会碰到一起。
 * 2. 通路：直线被第三方房间圆挡住时给出绕行拐点，连线不穿过任何房间圆。
 *
 * 全程不使用随机数：同一份存档每次打开地图，布局完全一致。
 */
export type 房间点 = { x: number; y: number };
export type 圆形 = { cx: number; cy: number; r: number };
export type 房间框 = { x: number; y: number; w: number; h: number };
export type 圆形种子 = 圆形 & { id: string };

/** 字符串 → [0, 1) 的稳定哈希（FNV-1a），用来给布局一个固定而非随机的扰动。 */
export const 稳定哈希 = (seed: string): number => {
    let state = 2166136261;
    for (let index = 0; index < seed.length; index++) {
        state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
    }
    return ((state >>> 0) % 1000003) / 1000003;
};

/** 线段 p→q 是否进入圆盘 c（留 1.5% 容差，贴边不算穿过）。 */
export const 线段穿圆 = (p: 房间点, q: 房间点, c: 圆形): boolean => {
    const dx = q.x - p.x, dy = q.y - p.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 1e-12
        ? Math.max(0, Math.min(1, ((c.cx - p.x) * dx + (c.cy - p.y) * dy) / len2))
        : 0;
    return Math.hypot(p.x + t * dx - c.cx, p.y + t * dy - c.cy) < c.r * 0.985;
};

/** 把点钳制到圆内（离圆缘至少留 margin）。 */
export const 钳制到圆内 = (point: 房间点, circle: 圆形, margin: number): 房间点 => {
    const limit = Math.max(0, circle.r - margin);
    const dx = point.x - circle.cx, dy = point.y - circle.cy;
    const dist = Math.hypot(dx, dy);
    if (dist <= limit || dist < 1e-9) return point;
    return { x: circle.cx + (dx / dist) * limit, y: circle.cy + (dy / dist) * limit };
};

/**
 * 在格子中心的基础上给房间圆做稳定的错落偏移。
 * @param seeds   每个房间的初始圆心（格子中心）与半径
 * @param bounds  场所内框，所有圆心必须落在其中
 */
export const 错落圆形布局 = (
    seeds: 圆形种子[],
    bounds: 房间框
): Map<string, 圆形> => {
    const result = new Map<string, 圆形>();
    if (seeds.length === 0 || bounds.w <= 0 || bounds.h <= 0) return result;
    const circles: 圆形种子[] = seeds.map(seed => ({ ...seed }));

    const r = circles[0].r;
    const 钳制 = (circle: 圆形种子) => {
        circle.cx = Math.max(bounds.x + r, Math.min(bounds.x + bounds.w - r, circle.cx));
        circle.cy = Math.max(bounds.y + r, Math.min(bounds.y + bounds.h - r, circle.cy));
    };

    // 1) 错落：每个圆按「自己 id」的稳定哈希做固定偏移。偏移只取决于 id，不取决于有哪些别的房间，
    //    所以新增、删除别的房间都不会让这个房间在地图上挪动（存档稳定性优先于任何全局优化）。
    //    偏移幅度按半径的 0.42 封顶：相邻格子的圆即使朝相反方向偏也不会碰到一起。
    const jitter = r * 0.42;
    if (circles.length > 1) {
        circles.forEach(circle => {
            const angle = 稳定哈希(circle.id + '|j') * Math.PI * 2;
            const reach = jitter * (0.45 + 稳定哈希(circle.id + '|d') * 0.55);
            circle.cx += Math.cos(angle) * reach;
            circle.cy += Math.sin(angle) * reach;
        });
    }
    circles.forEach(钳制);

    circles.forEach(circle => result.set(circle.id, { cx: circle.cx, cy: circle.cy, r: circle.r }));
    return result;
};

/**
 * 两圆之间的通路折线：直线通畅时就是圆缘到圆缘的一条线段；
 * 被其他房间圆挡住时，在中点两侧或挡路圆的外围找一个拐点绕行，两段都不再穿过任何房间圆。
 * 所有候选都不通时退回直线（至少不比原来差）。
 * @param others 同一场所的全部房间圆（含两端自己，用于保证拐点不落在任何圆内）
 * @param bounds 可选的场所内框；有候选点落在框内时优先选它
 */
export const 通路折线 = (from: 圆形, to: 圆形, others: 圆形[], bounds?: 房间框): 房间点[] => {
    const dx = to.cx - from.cx, dy = to.cy - from.cy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const start = { x: from.cx + ux * from.r, y: from.cy + uy * from.r };
    const end = { x: to.cx - ux * to.r, y: to.cy - uy * to.r };
    const 挡路 = (p: 房间点, q: 房间点) => others.some(circle => 线段穿圆(p, q, circle));
    if (!挡路(start, end)) return [start, end];

    const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const reach = Math.max(from.r, to.r) * 2;
    const candidates: 房间点[] = [];
    for (const ratio of [0.6, 1, 1.5, 2.2, 3]) {
        for (const sign of [1, -1]) {
            candidates.push({ x: mid.x - uy * reach * ratio * sign, y: mid.y + ux * reach * ratio * sign });
        }
    }
    for (const circle of others) {
        for (const ring of [1.25, 1.8, 2.6]) {
            for (let index = 0; index < 12; index++) {
                const angle = (index * Math.PI) / 6 + 0.26;
                candidates.push({
                    x: circle.cx + Math.cos(angle) * circle.r * ring,
                    y: circle.cy + Math.sin(angle) * circle.r * ring,
                });
            }
        }
    }
    const 在框内 = (point: 房间点) => !bounds
        || (point.x >= bounds.x && point.x <= bounds.x + bounds.w
            && point.y >= bounds.y && point.y <= bounds.y + bounds.h);
    const 畅通 = (point: 房间点) => !挡路(start, point) && !挡路(point, end);
    const clear = candidates.find(point => 在框内(point) && 畅通(point))
        || candidates.find(畅通);
    return clear ? [start, clear, end] : [start, end];
};
