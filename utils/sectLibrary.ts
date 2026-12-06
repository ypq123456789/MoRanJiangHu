import type { 世界数据结构, 环境信息结构 } from '../types';
import type { 详细门派结构, 门派藏经 } from '../models/sect';
import type { OpeningConfig } from '../models/system';
import { 构建地点树 } from './locationTree';

export type 组织题材风格 = 'infinite' | 'apocalypse' | 'modern' | 'ancient';

export const 识别组织题材风格 = (
    sectData?: Partial<详细门派结构> | null,
    openingConfig?: Pick<OpeningConfig, '题材模式' | 'modeRuntimeProfile'> | null
): 组织题材风格 => {
    const semantic = String((sectData as any)?.组织语义 || (sectData as any)?.组织类型 || (sectData as any)?.题材组织类型 || '').trim();
    if (semantic === '轮回小队') return 'infinite';
    if (semantic === '末世营地' || semantic === '末日营地' || semantic === '避难所') return 'apocalypse';
    if (semantic === '现代组织') return 'modern';
    if (semantic === '修仙宗门' || semantic === '江湖门派' || semantic === '宗门') return 'ancient';

    const topicMode = String(
        openingConfig?.modeRuntimeProfile?.identity?.baseMode
        || openingConfig?.题材模式
        || ''
    ).trim();
    if (topicMode === '无限流') return 'infinite';
    if (topicMode === '末日丧尸') return 'apocalypse';
    if (topicMode === '现代都市') return 'modern';
    if (topicMode === '武侠' || topicMode === '仙侠') return 'ancient';

    const coreText = [
        sectData?.名称,
        sectData?.简介,
        ...(Array.isArray(sectData?.门规) ? sectData.门规 : [])
    ].filter(Boolean).join(' ');

    if (/主神|轮回小队|轮回者|奖励点|支线剧情|基因锁|主神空间|恐怖片/u.test(coreText)) {
        return 'infinite';
    }
    const hasStrongApocalypse = /末日|丧尸|感染|尸群|避难所|幸存者营地|营地成员|营地骨干|营地统治者|搜救队|救援站|燃油|口粮|弹药/u.test(coreText);
    if (hasStrongApocalypse) {
        return 'apocalypse';
    }
    const hasAncientSignals = /修真|仙宗|宗门|门派|山门|藏经阁|聚宝阁|掌门|宗主|外门弟子|内门弟子|真传弟子/u.test(coreText);
    if (!hasAncientSignals && /安全点|车队|哨站|后勤巡逻|医疗维修/u.test(coreText)) {
        return 'apocalypse';
    }
    if (!hasAncientSignals && /公司|项目组|事务所|社区中心|门店|合作团队|合同|客户|技术成员|行政联系人/u.test(coreText)) {
        return 'modern';
    }
    return 'ancient';
};

export type 门派所在状态 = '门内' | '门外' | '未知';

export const 获取门派所在状态 = (
    sect: 详细门派结构 | undefined, env?: 环境信息结构 | null, world?: 世界数据结构 | null
): 门派所在状态 => {
    const name = sect?.名称?.trim();
    if (!sect || !name || !env) return '未知';
    const places = [env.大地点, env.中地点, env.小地点, env.具体地点]
        .flatMap(field => (field || '').split(/[>＞／/\\·•—|｜→-]+/u))
        .map(field => field.trim()).filter(field => field && !/^(?:未知.*|不明|未指定|待定|无)$/u.test(field));
    if (!places.length) return '未知';
    const outside = /^(?:山门外|驻地外|宗门外|门派外|大门外)/u;
    if (places.some(place => outside.test(place) || (place.startsWith(name) && /^(?:外$|外侧|外围|之外|以外|山门外|大门外|驻地外)/u.test(place.slice(name.length))))) return '门外';
    const isNamedGround = (place: string) => place === name || (
        place.startsWith(name) && /^(?:山门|驻地|正殿|大殿|内院|外院|内门|外门|后山|藏经阁|聚宝阁|分舵|总坛|总部|大楼|基地)/u.test(place.slice(name.length))
    );
    const faction = world?.势力列表?.find(item => item.名称 === name || item.ID === sect.ID);
    const { 面包屑 } = 构建地点树(world, env);
    const grounds = 面包屑.filter(node => node.层级 === '区地点' || node.层级 === '子地点');
    if (!grounds.some(node => places.includes(node.名称))) return places.some(isNamedGround) ? '门内' : '门外';
    const controlled = [...grounds].reverse().find(node => node.控制势力);
    if (controlled) return [name, sect.ID, faction?.ID, faction?.名称].includes(controlled.控制势力) ? '门内' : '门外';
    if (places.some(isNamedGround) || grounds.some(node => isNamedGround(node.名称))) return '门内';
    // 地盘只有精确指向建筑或房间时才证明到场，整座城镇可以同时容纳多个门派。
    if (grounds.some(node => node.名称 === faction?.地盘归属)) return '门内';
    return '门外';
};

export const 门派位置文案 = (status: 门派所在状态, name: string) =>
    status === '门内' ? `当前位于${name}` : status === '门外' ? `当前不在${name}` : `当前位置未确认，请前往${name}`;

export const 已习得门派藏经 = (skills: Array<{ 来源藏经ID?: string; ID?: string; 名称?: string }> | undefined, book: 门派藏经) =>
    skills?.some(skill => skill?.来源藏经ID === book.id || skill?.ID === `sect_${book.id}` || skill?.名称 === book.名称) === true;

export const 门派研习标记 = '【门派研习】';

export const 构建门派研习行动 = (sect: 详细门派结构, book: 门派藏经): string =>
    `${门派研习标记}我在${sect.名称}申请研习《${book.名称}》（${book.类型}，${book.品阶}）：${book.简介}。要求职位「${book.要求职位}」，要求累计贡献 ${book.要求累计贡献}。请按当前条件演绎学习过程，明确是否学成；仅在实际学成时登记这门功法，名称「${book.名称}」、来源藏经ID「${book.id}」。累计贡献仅为资格门槛。`;
