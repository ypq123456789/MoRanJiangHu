import {
归一化或补全境界体系提示词,
默认境界母板提示词,
默认累计境界武侠硬边界提示词,
仙侠累计境界硬边界提示词
} from '../prompts/runtime/fandom';
import { 构建题材默认境界体系提示词} from './topicRealmDefaults';
import type { 题材模式类型} from '../models/system';

/**
* 开局境界可视化编辑的纯逻辑层。
*
* 数值轴固定为 26 个累计值锚点（1~22、24、27、33、43），与现有境界体系
* 完整性校验、阶段推进表、大境突破表完全一致，不改变数值语义与老存档兼容。
* 标签与数值解耦：大境界与小阶标签数量任意（不再固定 26），增删境界或
* 调整小阶数不会吃掉其他境界的小阶；生成母板时把标签序列压缩映射到
* 26 个锚点，多标签共享同一累计值（母板多行同值），同锚点内小阶推进
* 靠叙事与境界文本，数值差距口径不变。
*/

export const 境界数值轴 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 27, 33, 43] as const;
export const 境界数值点总数 = 境界数值轴.length;

export type 境界后缀风格 = '重' | '层' | '阶' | '期' | '无';

export interface 境界分组 {
id: string;
名称: string;
后缀风格: 境界后缀风格;
/** 组内每个数值点对应的正式标签，长度即占用的数值点数。 */
标签: string[];
}

const 中文数字 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '二十一', '二十二', '二十三', '二十四', '二十五', '二十六'];

export const 生成境界标签 = (名称: string, 后缀风格: 境界后缀风格, 数量: number): string[] => {
const name = 名称.trim();
const count = Math.max(1, Math.floor(数量) || 1);
if (count === 1) return [name];
if (后缀风格 === '期' && count <= 4) {
const 期后缀 = ['初期', '中期', '后期', '圆满'];
// 3 小阶时用 初期/中期/圆满，跳过后期，保持传统写法。
const picked = count === 3? ['初期', '中期', '圆满']: 期后缀.slice(0, count);
return picked.map((suffix) => `${name}${suffix}`);
}
const unit = 后缀风格 === '无'? '重': 后缀风格;
return Array.from({ length: count}, (_, index) => `${name}${中文数字[index] || index + 1}${unit}`);
};

let 分组序号 = 0;
const 新分组ID = (): string => `realm-stage-${Date.now().toString(36)}-${(分组序号 += 1)}`;

export const 创建境界分组 = (名称: string, 后缀风格: 境界后缀风格, 数量: number): 境界分组 => ({
id: 新分组ID(),
名称: 名称.trim(),
后缀风格,
标签: 生成境界标签(名称, 后缀风格, 数量)
});

/** 从境界体系提示词文本中提取映射标签序列（按锚点顺序，支持多标签同锚点）。 */
export const 解析境界映射标签 = (prompt: string): string[] | null => {
const source = typeof prompt === 'string'? prompt: '';
// 带 <境界体系> 包装的完整文本中，映射在【境界映射母板】之后；
// 先定位母板标题再截取，避免在第一个【处截断导致整段映射丢失。
const mappingStart = source.indexOf('【境界映射母板】');
const scoped = mappingStart >= 0? source.slice(mappingStart + '【境界映射母板】'.length): source;
const blockMatch = scoped.match(/([\s\S]*?)(?=\n【|$)/);
const block = blockMatch? blockMatch[1]: scoped;
const byLevel = new Map<number, string[]>();
for (const line of block.split('\n')) {
const matched = line.trim().match(/^-?\s*(\d{1,2})\s*(?:=>|=|:|：)\s*(.+)$/);
if (!matched) continue;
const level = Number(matched[1]);
const label = (matched[2] || '').trim();
if (label && (境界数值轴 as readonly number[]).includes(level)) {
byLevel.set(level, [...(byLevel.get(level) || []), label]);
}
}
if (byLevel.size!== 境界数值点总数) return null;
const labels: string[] = [];
for (const level of 境界数值轴) {
for (const label of byLevel.get(level) || []) {
// 标签少于锚点时同一标签会占多个锚点，回读时折叠连续重复。
if (labels[labels.length - 1]!== label) labels.push(label);
}
}
return labels;
};

/**
* 标签序列 -> 每标签对应的累计值锚点（单调不减，首尾固定 1 与 43）。
* 标签数 >= 26 时均匀压缩、多标签共享锚点；少于 26 时按比例落点。
*/
export const 计算境界标签锚点 = (labels: string[]): number[] => {
const count = labels.length;
if (count === 0) return [];
if (count === 1) return [境界数值轴[0]];
return labels.map((_, index) => (
境界数值轴[Math.round(index * (境界数值点总数 - 1) / (count - 1))]
));
};

/** 标签序列 -> 母板映射行：26 个锚点齐全，多标签同锚点多行。 */
export const 构建境界映射行 = (labels: string[]): string[] => {
if (labels.length === 0) return [];
if (labels.length < 境界数值点总数) {
// 标签少于锚点：每锚点取比例位置标签，保证 26 锚点齐全。
return 境界数值轴.map((level, index) => (
`${level} => ${labels[Math.floor(index * labels.length / 境界数值点总数)]}`
));
}
const anchors = 计算境界标签锚点(labels);
return labels.map((label, index) => `${anchors[index]} => ${label}`);
};

const 后缀解析规则: Array<{ pattern: RegExp; style: 境界后缀风格}> = [
{ pattern: /^(.*?)\d+重$/, style: '重'},
{ pattern: /^(.*?)\d+层$/, style: '层'},
{ pattern: /^(.*?)\d+阶$/, style: '阶'},
{ pattern: /^(.*?)\d+期$/, style: '期'},
{ pattern: /^(.*?)(?:初期|中期|后期|圆满)$/, style: '期'},
{ pattern: /^(.*?)(?:初阶|中阶)$/, style: '阶'},
{ pattern: new RegExp(`^(.*?)(?:${中文数字.join('|')})重$`), style: '重'},
{ pattern: new RegExp(`^(.*?)(?:${中文数字.join('|')})层$`), style: '层'},
{ pattern: new RegExp(`^(.*?)(?:${中文数字.join('|')})阶$`), style: '阶'},
{ pattern: new RegExp(`^(.*?)(?:${中文数字.join('|')})期$`), style: '期'},
{ pattern: /^(.*?)期$/, style: '期'}
];

const 拆分标签 = (label: string): { 名称: string; 后缀风格: 境界后缀风格} => {
for (const rule of 后缀解析规则) {
const matched = label.match(rule.pattern);
if (matched && matched[1].trim()) return { 名称: matched[1].trim(), 后缀风格: rule.style};
}
return { 名称: label, 后缀风格: '无'};
};

/** 把标签序列按相同前缀+后缀风格合并成大境界分组（保留原始标签文本）。 */
export const 标签列表转境界分组 = (labels: string[]): 境界分组[] => {
const stages: 境界分组[] = [];
for (const label of labels) {
const { 名称, 后缀风格} = 拆分标签(label);
const last = stages[stages.length - 1];
// 「炼气圆满」这类收尾标签与上一组同前缀时并入上一组。
if (last && last.名称 === 名称 && (last.后缀风格 === 后缀风格 || 后缀风格 === '期')) {
last.标签.push(label);
} else {
stages.push({ id: 新分组ID(), 名称, 后缀风格, 标签: [label]});
}
}
return stages;
};

/**
* 编辑器初始分组：优先解析已填写的手动境界提示词；为空时按题材默认体系；
* 都解析不了时回退武侠默认母板。
*/
export const 读取初始境界分组 = (manualRealmPrompt: string, 题材模式?: 题材模式类型 | null): 境界分组[] => {
const fromManual = 解析境界映射标签(manualRealmPrompt || '');
if (fromManual) return 标签列表转境界分组(fromManual);
// 仙侠/都市修仙/灵气复苏默认修真体系（与仙侠母板同口径），不回退武侠母板。
if (题材模式 === '仙侠' || 题材模式 === '都市修仙' || 题材模式 === '灵气复苏') {
return 标签列表转境界分组([
'炼气一层', '炼气二层', '炼气三层', '炼气四层', '炼气五层', '炼气六层',
'炼气七层', '炼气八层', '炼气九层', '炼气十层', '炼气十一层', '炼气圆满',
'筑基初期', '筑基中期', '筑基后期', '筑基圆满',
'金丹初期', '金丹中期', '金丹后期', '金丹圆满',
'元婴初期', '元婴中期', '元婴圆满', '化神期', '炼虚期', '合体期'
]);
}
const topicPrompt = 构建题材默认境界体系提示词(题材模式);
const fromTopic = topicPrompt? 解析境界映射标签(topicPrompt): null;
if (fromTopic) return 标签列表转境界分组(fromTopic);
const fromDefault = 解析境界映射标签(默认境界母板提示词);
return 标签列表转境界分组(fromDefault || 境界数值轴.map((level) => `境界${level}`));
};

export const 校验境界分组 = (stages: 境界分组[]): string[] => {
const errors: string[] = [];
if (stages.length === 0) errors.push('至少保留一个境界。');
for (const stage of stages) {
if (stage.标签.length > 200) errors.push(`境界「${stage.名称.trim() || '未命名'}」小阶最多 200，当前 ${stage.标签.length}，请精简。`);
}
const names = new Set<string>();
const labels = new Set<string>();
for (const stage of stages) {
const name = stage.名称.trim();
if (!name) errors.push('存在未填写名称的境界。');
else if (names.has(name)) errors.push(`境界名称重复：${name}。`);
names.add(name);
if (stage.标签.length === 0) errors.push(`境界「${name || '未命名'}」至少需要一个小阶。`);
for (const label of stage.标签) {
if (!label.trim()) errors.push('存在空的境界标签。');
else if (labels.has(label)) errors.push(`境界标签重复：${label}。`);
labels.add(label);
}
}
return [...new Set(errors)];
};

const 已知境界区块标题 = ['境界映射母板', '九阶命名与能力边界', '境界差距口径', '终点文案', '阶段推进表', '大境突破表', '题材硬边界', '武侠硬边界', '仙侠硬边界', '都市硬边界', '末日硬边界', '能力硬边界', '硬边界'];

/** 提取【标题】区块正文（到下一个【标题】或 </境界体系> 为止）。 */
const 提取境界区块 = (source: string, titles: string[]): string => {
for (const title of titles) {
const marker = `【${title}】`;
const start = source.indexOf(marker);
if (start < 0) continue;
const rest = source.slice(start + marker.length);
const endMatch = rest.match(/\n【[^】]+】|<\/境界体系>/);
return (endMatch && typeof endMatch.index === 'number'? rest.slice(0, endMatch.index): rest).trim();
}
return '';
};

/** 原提示词中不属于已知区块的自定义段落，编辑后原样保留。 */
const 提取自定义保留段落 = (source: string): string[] => {
const segments: string[] = [];
const pattern = /【([^】]+)】([\s\S]*?)(?=\n【[^】]+】|<\/境界体系>|$)/g;
let matched: RegExpExecArray | null;
while ((matched = pattern.exec(source)) !== null) {
const title = matched[1].trim();
if (已知境界区块标题.includes(title)) continue;
const body = matched[2].trim();
if (body) segments.push(`【${title}】\n${body}`);
}
return segments;
};

/**
* 把保留下来的原规则文本里的旧境界标签/组名同步为编辑后的新名，
* 避免同一提示词里映射与能力规则、硬边界互相矛盾。
*/
const 同步旧境界名称 = (text: string, 原提示词: string, stages: 境界分组[]): string => {
if (!text) return text;
const oldLabels = 解析境界映射标签(原提示词);
if (!oldLabels) return text;
const newLabels = stages.flatMap((stage) => stage.标签);
const pairs: Array<[string, string]> = [];
// 标签数变化（增删境界/小阶）时逐标签配对会错位，只同步组名。
if (oldLabels.length === newLabels.length) oldLabels.forEach((oldLabel, index) => {
const newLabel = newLabels[index];
if (oldLabel && newLabel && oldLabel !== newLabel) pairs.push([oldLabel, newLabel]);
});
const oldStages = 标签列表转境界分组(oldLabels);
if (oldStages.length === stages.length) {
oldStages.forEach((oldStage, index) => {
const newName = stages[index].名称.trim();
if (oldStage.名称 && newName && oldStage.名称 !== newName) pairs.push([oldStage.名称, newName]);
});
}
let result = text;
for (const [from, to] of pairs.sort((a, b) => b[0].length - a[0].length)) {
result = result.split(from).join(to);
}
return result;
};

const 修真题材 = (题材模式?: 题材模式类型 | null): boolean => (
题材模式 === '仙侠' || 题材模式 === '都市修仙' || 题材模式 === '灵气复苏'
);

/**
* 分组 -> 等价手动境界提示词（完整母板结构，走现有校验与注入链路）。
*
* 九阶命名、终点文案、阶段推进表按编辑后的分组同步生成，不再套用固定
* 武侠区块；原提示词里的能力规则、差距口径、题材硬边界与自定义段落
* 予以保留（旧境界名同步替换为新名）。原提示词为空时，硬边界按当前
* 题材取（修真题材用仙侠硬边界，其余题材用其默认硬边界）。
*/
export const 境界分组转手动提示词 = (
stages: 境界分组[],
options?: { 原提示词?: string; 题材模式?: 题材模式类型 | null }
): string => {
const labels = stages.flatMap((stage) => stage.标签);
const mappingLines = 构建境界映射行(labels);
const labelAt = (level: number): string => {
const line = mappingLines.find((item) => item.startsWith(`${level} => `));
return line? line.slice(`${level} => `.length): `累计值${level}`;
};
const mapping = mappingLines.join('\n');
const 原提示词 = options?.原提示词 || '';
const 题材模式 = options?.题材模式;

// 组范围从映射行取该组标签的最小/最大累计值，与母板映射行口径一致
// （标签少于 26 时同一标签占多个锚点，范围是带状而非单点）。
const labelLevels = new Map<string, number[]>();
for (const line of mappingLines) {
const matched = line.match(/^(\d+) => (.+)$/);
if (matched) labelLevels.set(matched[2], [...(labelLevels.get(matched[2]) || []), Number(matched[1])]);
}
const groupRanges = stages.map((stage) => {
const levels = stage.标签.flatMap((label) => labelLevels.get(label) || []);
return { stage, start: Math.min(...levels), end: Math.max(...levels) };
});
const 九阶命名 = [
'- 九阶命名顺序固定：',
...groupRanges.map(({ stage, start, end }) => (
start === end
? `  - ${stage.名称.trim()}（\`${start}\`）`
: `  - ${stage.名称.trim()}（\`${start}~${end}\`）`
))
].join('\n');

// 能力边界：优先保留原提示词的自定义规则（同步旧名）；原规则是武侠
// 默认文案而当前为修真题材时，改用与新境界名一致的通用口径。
const 原九阶区块 = 提取境界区块(原提示词, ['九阶命名与能力边界']);
const abilityStart = 原九阶区块.indexOf('境界能力边界');
let 能力边界 = abilityStart >= 0? 原九阶区块.slice(abilityStart).trim(): '';
if (abilityStart >= 0 && !能力边界.startsWith('-')) 能力边界 = `- ${能力边界}`;
if (能力边界 && 修真题材(题材模式) && /凡俗武道|武侠边界/.test(能力边界)) 能力边界 = '';
能力边界 = 同步旧境界名称(能力边界, 原提示词, stages) || [
'- 境界能力边界：',
`  - ${labelAt(1)}~${labelAt(4)}：强于常人，但仍明显受围攻、地形、资源与伤势压制`,
`  - ${labelAt(5)}~${labelAt(12)}：成熟好手到地方强者门槛，仍非刀枪不入`,
`  - ${labelAt(13)}~${labelAt(20)}：攻防转换成熟，可成大势力中坚，但依旧受伤势、资源、围攻与环境约束`,
`  - ${labelAt(21)}~${labelAt(24)}：一流上位，短时高机动与压制感增强，但仍会疲、会伤、会死`,
`  - ${labelAt(27)}~${labelAt(43)}：顶尖到顶峰，能左右高端战局，但仍受规则、资源、伤势与同阶制衡`
].join('\n');

const 差距口径 = 同步旧境界名称(提取境界区块(原提示词, ['境界差距口径']), 原提示词, stages) || [
'- 累计境界差值统一按以下层次体现：',
'  - 小差距：`1~2`，体现稳定性、细节和爆发窗口优势',
'  - 明显差距：`3~5`，低位方需要地利、克制或奇策来弥补',
'  - 压制差距：`6~9`，正面硬拼通常进入稳弱势',
'  - 断层差距：`10+`，攻防、续航、掌控力会出现明显代差'
].join('\n');

const 终点文案 = `- 当前境界文案位于本段终点写法：\`${groupRanges.map(({ stage }) => stage.标签[stage.标签.length - 1]).join(' / ')}\``;

const 阶段段 = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20], [21, 22, 24]];
const 阶段推进表 = [
'- 阶段推进统一采用以下跳转表：',
...阶段段.map((segment) => `  - ${labelAt(segment[0])}~${labelAt(segment[segment.length - 1])}：\`${segment.join('→')}\``)
].join('\n');

const 大境突破表 = [
'- 大境突破统一采用以下跳转表：',
'  - `4→5`', '  - `8→9`', '  - `12→13`', '  - `16→17`',
'  - `20→21`', '  - `24→27`', '  - `27→33`', '  - `33→43`'
].join('\n');

let 硬边界 = 提取境界区块(原提示词, ['题材硬边界', '武侠硬边界', '仙侠硬边界', '都市硬边界', '末日硬边界', '能力硬边界', '硬边界']);
if (硬边界 && 修真题材(题材模式) && /凡俗武道|武侠边界/.test(硬边界)) 硬边界 = '';
硬边界 = 同步旧境界名称(硬边界, 原提示词, stages);
if (!硬边界) {
if (修真题材(题材模式)) {
硬边界 = 仙侠累计境界硬边界提示词;
} else {
const topicPrompt = 构建题材默认境界体系提示词(题材模式);
硬边界 = (topicPrompt? 提取境界区块(topicPrompt, ['题材硬边界']): '') || 默认累计境界武侠硬边界提示词;
}
}

const text = [
'【境界映射母板】',
mapping,
'',
'【九阶命名与能力边界】',
九阶命名,
能力边界,
'',
'【境界差距口径】',
差距口径,
'',
'【终点文案】',
终点文案,
'',
'【阶段推进表】',
阶段推进表,
'',
'【大境突破表】',
大境突破表,
'',
'【题材硬边界】',
硬边界,
].join('\n');
// 归一化只重建已知区块，自定义段落在其后补回（同步旧境界名）。
const normalized = 归一化或补全境界体系提示词(text);
const customSegments = 提取自定义保留段落(原提示词)
.map((segment) => 同步旧境界名称(segment, 原提示词, stages))
.filter((segment) => !normalized.includes(segment.split('\n')[0]));
return customSegments.length > 0? `${normalized}\n\n${customSegments.join('\n\n')}`: normalized;
};

const 唯一新境界名 = (stages: 境界分组[]): string => {
const names = new Set(stages.map((stage) => stage.名称.trim()));
if (!names.has('新境界')) return '新境界';
for (let i = 2; i <= 99; i += 1) {
if (!names.has(`新境界${i}`)) return `新境界${i}`;
}
return '新境界';
};

const 重生成分组标签 = (stage: 境界分组, 数量: number): 境界分组 => {
const style = stage.后缀风格 === '无' && 数量 > 1? '重': stage.后缀风格;
return {...stage, 后缀风格: style, 标签: 生成境界标签(stage.名称, style, 数量)};
};

/** 在指定分组后新增一个境界：不影响其他境界的小阶。 */
export const 新增境界分组 = (stages: 境界分组[], afterIndex: number): 境界分组[] => {
const next = [...stages];
next.splice(afterIndex + 1, 0, 创建境界分组(唯一新境界名(stages), '无', 1));
return next;
};

/** 删除境界：只删该组，不影响其他境界的小阶。 */
export const 删除境界分组 = (stages: 境界分组[], index: number): 境界分组[] => {
if (stages.length <= 1 ||!stages[index]) return stages;
return stages.filter((_, i) => i!== index);
};

/** 调整某组小阶数：只增减本组标签，不吃其他境界的小阶。 */
export const 调整境界小阶数 = (stages: 境界分组[], index: number, delta: number): 境界分组[] => {
const stage = stages[index];
if (!stage || delta === 0) return stages;
const nextCount = stage.标签.length + (delta > 0? 1: -1);
if (nextCount < 1) return stages;
return stages.map((item, i) => (i === index? 重生成分组标签(item, nextCount): item));
};

/** 重命名境界：只替换标签前缀，保留原有小阶写法。 */
export const 重命名境界分组 = (stages: 境界分组[], index: number, 名称: string): 境界分组[] => stages.map((stage, i) => {
if (i!== index) return stage;
const oldName = stage.名称;
const labels = stage.标签.map((label) => (
oldName && label.startsWith(oldName)? `${名称}${label.slice(oldName.length)}`: label
));
const allReplaced = labels.every((label, labelIndex) => label!== stage.标签[labelIndex] ||!名称);
return {
...stage,
名称,
标签: allReplaced && 名称.trim()? labels: 生成境界标签(名称, stage.后缀风格, stage.标签.length)
};
});

export const 切换境界后缀风格 = (stages: 境界分组[], index: number, 后缀风格: 境界后缀风格): 境界分组[] => stages.map((stage, i) => (
i === index? {...stage, 后缀风格, 标签: 生成境界标签(stage.名称, 后缀风格, stage.标签.length)}: stage
));

export const 移动境界分组 = (stages: 境界分组[], index: number, direction: -1 | 1): 境界分组[] => {
const target = index + direction;
if (!stages[index] || target < 0 || target >= stages.length) return stages;
const next = [...stages];
[next[index], next[target]] = [next[target], next[index]];
return next;
};
