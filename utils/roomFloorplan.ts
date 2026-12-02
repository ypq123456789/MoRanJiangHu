export type RoomBox = { x: number; y: number; w: number; h: number };

/** Old saves use discovery order. Persisted slots survive later full-map updates and removals. */
export function getRoomSlots(rooms: Array<{ ID: string; 房间格序?: number }>): Map<string, number> {
    const slots = new Map<string, number>();
    const taken = new Set<number>();
    for (const room of rooms) {
        const slot = room.房间格序;
        // Ignore malformed imported coordinates; avoid allocating an arbitrarily large floor plan.
        if (slot === undefined || !Number.isSafeInteger(slot) || slot < 0 ||
            slot > Math.max(4096, rooms.length * 4) || taken.has(slot)) continue;
        slots.set(room.ID, slot);
        taken.add(slot);
    }
    let next = 0;
    for (const room of rooms) {
        if (slots.has(room.ID)) continue;
        while (taken.has(next)) next++;
        slots.set(room.ID, next);
        taken.add(next++);
    }
    return slots;
}

const makeRandom = (seed: string) => {
    let state = 2166136261;
    for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
};

/** Split the same venue the same way on every visit. Only unexplored cells are subdivided. */
export function layoutRoomGrid(venueId: string, bounds: RoomBox, roomCount: number) {
    const random = makeRandom(venueId);
    const split = (box: RoomBox, cols: number, rows: number) => {
        const cuts = (n: number) => Array.from({ length: n + 1 }, (_, i) =>
            i === 0 ? 0 : i === n ? 1 : (i + (random() - 0.5) * 0.28) / n);
        const xs = cuts(cols), ys = cuts(rows);
        const cells: RoomBox[] = [];
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                cells.push({
                    x: box.x + xs[col] * box.w, y: box.y + ys[row] * box.h,
                    w: (xs[col + 1] - xs[col]) * box.w, h: (ys[row + 1] - ys[row]) * box.h
                });
            }
        }
        return cells;
    };
    const shuffle = (cells: RoomBox[]) => {
        for (let i = cells.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [cells[i], cells[j]] = [cells[j], cells[i]];
        }
        return cells;
    };
    const cols = Math.max(2, Math.min(8, Math.round(Math.sqrt(16 * bounds.w / bounds.h))));
    let available = shuffle(split(bounds, cols, Math.max(2, Math.round(16 / cols))));
    const occupied: RoomBox[] = [];
    while (roomCount - occupied.length > Math.ceil(available.length / 2)) {
        occupied.push(...available.splice(0, Math.ceil(available.length / 2)));
        available = shuffle(available.flatMap(cell => split(cell, 2, 2)));
    }
    occupied.push(...available.splice(0, roomCount - occupied.length));

    // Draw walls/gutters inside each cell, leaving the partition itself immutable.
    const inset = ({ x, y, w, h }: RoomBox): RoomBox => {
        const pad = Math.min(w, h) * 0.035;
        return { x: x + pad, y: y + pad, w: w - pad * 2, h: h - pad * 2 };
    };
    return { rooms: occupied.map(inset), fog: available.map(inset) };
}

export function roomDoorPoint(box: RoomBox, other: RoomBox) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const dx = other.x + other.w / 2 - cx, dy = other.y + other.h / 2 - cy;
    const scale = 0.5 / Math.max(Math.abs(dx / box.w), Math.abs(dy / box.h));
    return { x: cx + dx * scale, y: cy + dy * scale };
}

/** 两盒子是否共享边（x 或 y 方向重叠、另一方向贴边）。用于判定房间在网格中是否相邻。 */
export function roomBoxesAdjacent(a: RoomBox, b: RoomBox): boolean {
    const xOverlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const yOverlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (xOverlap > 0 && yOverlap > 0) return false; // 互相覆盖不算「相邻」
    const xGap = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
    const yGap = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
    const gap = Math.min(Math.min(a.w, a.h), Math.min(b.w, b.h)) * 0.35;
    if (xOverlap > 0 && yGap >= 0 && yGap <= gap) return true;
    if (yOverlap > 0 && xGap >= 0 && xGap <= gap) return true;
    return false;
}

const 盒子中心 = (box: RoomBox) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

/** 两盒子最近边界的间隙距离；贴边（含对穿）为 0。 */
const 盒子间隙 = (a: RoomBox, b: RoomBox): number => {
    const gx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0);
    const gy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0);
    return Math.max(gx, gy);
};

/**
 * 在 cellBoxes 中为「无显式格序、但连通了已知房间」的新房间分配邻接格。
 * movable 是允许挪动的房间 ID 集合（无显式格序的新房间）；已定格序的房间是稳定锚点。
 * 新房间优先放到连通对端「间隙最小 → 距离最近」的空格，避免通路斜穿未知地块。
 */
export function refineRoomSlotsWithPassages(
    slots: Map<string, number>,
    passages: Array<[{ ID: string }, { ID: string }]>,
    cellBoxes: RoomBox[],
    movable: Set<string>
): Map<string, number> {
    if (passages.length === 0 || cellBoxes.length === 0 || movable.size === 0) return slots;
    const next = new Map(slots);
    const taken = new Set(next.values());
    const byId = new Map<string, { ID: string }>();
    for (const [a, b] of passages) {
        byId.set(a.ID, a);
        byId.set(b.ID, b);
    }
    for (const [from, to] of passages) {
        // 只处理「可挪动的新房间 ↔ 已定格序锚点」的通路。
        const candidates = [
            { room: byId.get(from.ID)!, peer: byId.get(to.ID)! },
            { room: byId.get(to.ID)!, peer: byId.get(from.ID)! }
        ].filter(({ room, peer }) => movable.has(room.ID) && !movable.has(peer.ID));
        for (const { room, peer } of candidates) {
            const peerSlot = next.get(peer.ID);
            if (peerSlot === undefined) continue;
            const peerBox = cellBoxes[peerSlot];
            if (!peerBox) continue;
            const current = next.get(room.ID);
            // 按「间隙距离 → 中心距离」挑最近的空格；原格自身可以重新入选。
            let best = -1;
            let bestKey = Infinity;
            for (let i = 0; i < cellBoxes.length; i++) {
                if (taken.has(i) && i !== current) continue;
                const box = cellBoxes[i];
                const gap = 盒子间隙(box, peerBox);
                const center = 盒子中心(box);
                const peerCenter = 盒子中心(peerBox);
                const dist = Math.hypot(center.x - peerCenter.x, center.y - peerCenter.y);
                const key = gap * 1000 + dist;
                if (key < bestKey) {
                    bestKey = key;
                    best = i;
                }
            }
            if (best >= 0) {
                if (current !== undefined) taken.delete(current);
                next.set(room.ID, best);
                taken.add(best);
            }
        }
    }
    return next;
}

/**
 * 让每条通路的两端真正相邻。旧 refineRoomSlotsWithPassages 只挪「无显式格序的新房间」，
 * 已落盘格序的房间即使被新通路连上也会相隔很远，表现为地图上的通路画成 L 形折线。
 * 这里在视图派生层统一对齐：优先挪动未定格序的一端；格子全占用时与邻格房主交换；
 * 结果对同一输入确定，不改变存档里的房间格序。
 */
export function alignPassageSlots(
    slots: Map<string, number>,
    passages: Array<[{ ID: string }, { ID: string }]>,
    cellBoxes: RoomBox[],
    pinned: Set<string> = new Set()
): Map<string, number> {
    if (passages.length === 0 || cellBoxes.length === 0 || slots.size === 0) return slots;
    const next = new Map(slots);
    const 相邻 = (a?: number, b?: number): boolean => (
        a !== undefined && b !== undefined
        && Boolean(cellBoxes[a] && cellBoxes[b] && roomBoxesAdjacent(cellBoxes[a], cellBoxes[b]))
    );
    const 中心距离 = (a: number, b: number): number => {
        const ca = 盒子中心(cellBoxes[a]);
        const cb = 盒子中心(cellBoxes[b]);
        return Math.hypot(ca.x - cb.x, ca.y - cb.y);
    };

    for (let pass = 0; pass < Math.max(2, passages.length * 2); pass++) {
        let moved = false;
        for (const [a, b] of passages) {
            const sa = next.get(a.ID);
            const sb = next.get(b.ID);
            if (sa === undefined || sb === undefined || 相邻(sa, sb)) continue;
            const aPinned = pinned.has(a.ID);
            const bPinned = pinned.has(b.ID);
            const moveA = aPinned ? false : bPinned ? true : a.ID.localeCompare(b.ID) > 0;
            const mover = moveA ? a : b;
            const peer = moveA ? b : a;
            const peerSlot = next.get(peer.ID)!;
            const oldSlot = next.get(mover.ID)!;
            const 占用 = new Map<number, string>();
            next.forEach((slot, id) => {
                if (id !== mover.ID) 占用.set(slot, id);
            });
            const 目标 = cellBoxes
                .map((box, index) => ({ box, index }))
                .filter(({ box }) => roomBoxesAdjacent(box, cellBoxes[peerSlot]))
                .map(({ index }) => {
                    const holder = 占用.get(index);
                    return { index, holder, 可换: !holder || !pinned.has(holder), cost: 中心距离(index, peerSlot) };
                })
                .filter((entry) => entry.可换)
                // 空格优先于交换；同类按到对端的距离，保证同输入同结果
                .sort((x, y) => (x.holder ? 1 : 0) - (y.holder ? 1 : 0) || x.cost - y.cost)[0];
            if (!目标) continue;
            if (目标.holder) next.set(目标.holder, oldSlot);
            next.set(mover.ID, 目标.index);
            moved = true;
        }
        if (!moved) break;
    }
    return next;
}

/** 两盒子中心连线上（含端点附近）是否覆盖了第三盒子的主体。用于 L 形折线拐点避开已探明房间。 */
export function roomLineHitsBox(a: RoomBox, b: RoomBox, box: RoomBox, eps = 1): boolean {
    if (box === a || box === b) return false;
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const 最近点 = (px: number, py: number) => {
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
    };
    const c = 最近点(box.x + box.w / 2, box.y + box.h / 2);
    const 内边距 = Math.min(box.w, box.h) * 0.2;
    return Math.abs(c.x - (box.x + box.w / 2)) <= (box.w / 2 - 内边距) + eps
        && Math.abs(c.y - (box.y + box.h / 2)) <= (box.h / 2 - 内边距) + eps;
}
