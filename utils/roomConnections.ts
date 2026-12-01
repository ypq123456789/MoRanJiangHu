interface RoomRef {
    ID: string;
    名称: string;
    层级: string;
    连通房间?: string[];
}

export function readRoomExits(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((entry): entry is string => typeof entry === 'string')
        .map(entry => entry.trim()).filter(Boolean))];
}

/** A recorded exit is bidirectional. Resolve only within this venue to avoid linking namesakes. */
export function getRoomPassages<T extends RoomRef>(children: T[]): Array<[T, T]> {
    const rooms = children.filter(child => child.层级 === '子地点');
    const byName = new Map(rooms.map(room => [room.名称, room]));
    const byId = new Map(rooms.map(room => [room.ID, room]));
    const seen = new Set<string>();
    const passages: Array<[T, T]> = [];
    for (const room of rooms) {
        for (const ref of readRoomExits(room.连通房间)) {
            const other = byId.get(ref) || byName.get(ref);
            if (!other || room === other) continue;
            const key = JSON.stringify([room.ID, other.ID].sort());
            if (seen.has(key)) continue;
            seen.add(key);
            passages.push([room, other]);
        }
    }
    return passages;
}

/**
 * 渲染侧通路兜底 (#22)：AI 漏写或写歪「连通房间」时，在视图派生层补出最小通路，
 * 保证玩家所在房间不是零通路孤岛。只补展示，不回写存档——存档里的真实通路仍以 AI
 * 显式登记为准，下一轮地图更新时 AI 看到的还是原始数据。
 * 三层兜底：
 * 1) 悬空引用救活——连通房间写了不存在的对端名，但与本场所某房名相互包含时视为同一房间；
 * 2) 全孤岛串链——所有房间都没登记通路时，按收录顺序串成一条链；
 * 3) 部分孤岛挂靠——个别孤岛挂到既有通路图的任一已连通房间上。
 */
export function 补齐孤立房间通路<T extends RoomRef>(children: T[]): Array<[T, T]> {
    const rooms = children.filter(child => child.层级 === '子地点');
    if (rooms.length < 2) return [];
    const byName = new Map(rooms.map(room => [room.名称, room]));
    const explicit = getRoomPassages(children);
    const connected = new Map<string, Set<string>>();
    rooms.forEach(room => connected.set(room.ID, new Set()));
    explicit.forEach(([a, b]) => {
        connected.get(a.ID)?.add(b.ID);
        connected.get(b.ID)?.add(a.ID);
    });

    // 1) 悬空引用救活：只处理完全解析失败的引用（精确房名/ID 都没命中）
    const rescued: Array<[T, T]> = [];
    const rescuedPairs = new Set<string>();
    const pairKey = (left: string, right: string) => JSON.stringify([left, right].sort());
    rooms.forEach(room => {
        for (const ref of readRoomExits(room.连通房间)) {
            if (byName.has(ref) || rooms.some(other => other.ID === ref)) continue;
            const other = rooms.find(candidate => candidate.ID !== room.ID
                && Boolean(ref) && Boolean(candidate.名称)
                && (candidate.名称.includes(ref) || ref.includes(candidate.名称)));
            if (!other) continue;
            const key = pairKey(room.ID, other.ID);
            if (rescuedPairs.has(key) || connected.get(room.ID)?.has(other.ID)) continue;
            rescuedPairs.add(key);
            rescued.push([room, other]);
            connected.get(room.ID)?.add(other.ID);
            connected.get(other.ID)?.add(room.ID);
        }
    });

    // 2) / 3) 孤岛兜底：把所有仍无通路的房间串成一条链，链头挂到既有通路图（或首个孤岛）
    const isolated = rooms.filter(room => (connected.get(room.ID)?.size || 0) === 0);
    if (isolated.length === 0) return [...explicit, ...rescued];
    const anchor = rooms.find(room => (connected.get(room.ID)?.size || 0) > 0) || isolated[0];
    const chain: Array<[T, T]> = [];
    let cursor = anchor;
    for (const room of isolated) {
        if (room.ID === cursor.ID) continue;
        chain.push([cursor, room]);
        connected.get(cursor.ID)?.add(room.ID);
        connected.get(room.ID)?.add(cursor.ID);
        cursor = room;
    }
    return [...explicit, ...rescued, ...chain];
}
