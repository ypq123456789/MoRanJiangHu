import { 归一化或补全境界体系提示词, 默认境界母板提示词} from '../prompts/runtime/fandom';
import { 构建题材默认境界体系提示词} from './topicRealmDefaults';
import type { 题材模式类型} from '../models/system';

/**
* 开局境界可视化编辑的纯逻辑层。
*
* 数值轴固定为 26 个累计值点（1~22、24、27、33、43），与现有境界体系
* 完整性校验、阶段推进表、大境突破表完全一致，不改变数值语义与老存档兼容。
* 编辑器以「大境界分组」为单位增删改：每组占若干数值点，组内小阶标签由
* 组名 + 后缀风格生成；增删组或调整小阶数时，数值点在组间转移，总数恒为 26。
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

/** 从境界体系提示词文本中提取「数值 => 名称」映射（按数值轴顺序）。 */
export const 解析境界映射标签 = (prompt: string): string[] | null => {
const source = typeof prompt === 'string'? prompt: '';
const blockMatch = source.match(/([\s\S]*?)(?=\n【|$)/);
const block = blockMatch? blockMatch[1]: source;
const byLevel = new Map<number, string>();
for (const line of block.split('\n')) {
const matched = line.trim().match(/^-?\s*(\d{1,2})\s*(?:=>|=|:|：)\s*(.+)$/);
if (!matched) continue;
const level = Number(matched[1]);
const label = (matched[2] || '').trim();
if (label && (境界数值轴 as readonly number[]).includes(level)) byLevel.set(level, label);
}
if (byLevel.size!== 境界数值点总数) return null;
return 境界数值轴.map((level) => byLevel.get(level) || '');
};

const 后缀解析规则: Array<{ pattern: RegExp; style: 境界后缀风格}> = [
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

/** 把 26 个标签按相同前缀+后缀风格合并成大境界分组（保留原始标签文本）。 */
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
const topicPrompt = 构建题材默认境界体系提示词(题材模式);
const fromTopic = topicPrompt? 解析境界映射标签(topicPrompt): null;
if (fromTopic) return 标签列表转境界分组(fromTopic);
// 仙侠题材没有题材默认提示词（走仙侠母板），手动为空时用仙侠标签兜底。
if (题材模式 === '仙侠') {
return 标签列表转境界分组([
'炼气一层', '炼气二层', '炼气三层', '炼气四层', '炼气五层', '炼气六层',
'炼气七层', '炼气八层', '炼气九层', '炼气十层', '炼气十一层', '炼气圆满',
'筑基初期', '筑基中期', '筑基后期', '筑基圆满',
'金丹初期', '金丹中期', '金丹后期', '金丹圆满',
'元婴初期', '元婴中期', '元婴圆满', '化神期', '炼虚期', '合体期'
]);
}
const fromDefault = 解析境界映射标签(默认境界母板提示词);
return 标签列表转境界分组(fromDefault || 境界数值轴.map((level) => `境界${level}`));
};

export const 校验境界分组 = (stages: 境界分组[]): string[] => {
const errors: string[] = [];
if (stages.length === 0) errors.push('至少保留一个境界。');
const total = stages.reduce((sum, stage) => sum + stage.标签.length, 0);
if (total!== 境界数值点总数) errors.push(`境界小阶总数需为 ${境界数值点总数}，当前 ${total}。`);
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

/** 分组 -> 等价手动境界提示词（完整母板结构，走现有校验与注入链路）。 */
export const 境界分组转手动提示词 = (stages: 境界分组[]): string => {
const labels = stages.flatMap((stage) => stage.标签);
const mapping = 境界数值轴.map((level, index) => `${level} => ${labels[index] || ''}`).join('\n');
return 归一化或补全境界体系提示词('【境界映射母板】\n' + mapping);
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

/** 在指定分组后新增一个境界：从该组（或点数最多的组）匀出 1 个数值点。 */
export const 新增境界分组 = (stages: 境界分组[], afterIndex: number): 境界分组[] => {
if (stages.length >= 境界数值点总数) return stages;
const donorIndex = stages[afterIndex] && stages[afterIndex].标签.length > 1
? afterIndex
: stages.reduce((best, stage, index) => (stage.标签.length > stages[best].标签.length? index: best), 0);
if (!stages[donorIndex] || stages[donorIndex].标签.length <= 1) return stages;
const next = stages.map((stage, index) => (
index === donorIndex? 重生成分组标签(stage, stage.标签.length - 1): stage
));
next.splice(afterIndex + 1, 0, 创建境界分组(唯一新境界名(stages), '无', 1));
return next;
};

/** 删除境界：其数值点并入相邻分组（优先下一组），总数不变。 */
export const 删除境界分组 = (stages: 境界分组[], index: number): 境界分组[] => {
if (stages.length <= 1 ||!stages[index]) return stages;
const removed = stages[index];
const next = stages.filter((_, i) => i!== index);
const mergeIndex = Math.min(index, next.length - 1);
next[mergeIndex] = 重生成分组标签(next[mergeIndex], next[mergeIndex].标签.length + removed.标签.length);
return next;
};

/** 调整某组小阶数：增减的数值点与相邻组互转（增加时从点数最多的其他组匀）。 */
export const 调整境界小阶数 = (stages: 境界分组[], index: number, delta: number): 境界分组[] => {
const stage = stages[index];
if (!stage || delta === 0) return stages;
if (delta < 0) {
if (stage.标签.length <= 1) return stages;
const next = stages.map((item, i) => (i === index? 重生成分组标签(item, item.标签.length - 1): item));
const mergeIndex = index + 1 < next.length? index + 1: index - 1;
if (mergeIndex < 0) return stages;
next[mergeIndex] = 重生成分组标签(next[mergeIndex], next[mergeIndex].标签.length + 1);
return next;
}
const donorIndex = stages.reduce((best, item, i) => (
i!== index && item.标签.length > 1 && (best < 0 || item.标签.length > stages[best].标签.length)? i: best
), -1);
if (donorIndex < 0) return stages;
return stages.map((item, i) => {
if (i === index) return 重生成分组标签(item, item.标签.length + 1);
if (i === donorIndex) return 重生成分组标签(item, item.标签.length - 1);
return item;
});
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
