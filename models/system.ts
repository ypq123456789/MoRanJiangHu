
// 系统配置相关定义 - 解耦自 types.ts

import { 角色数据结构 } from './character';
import { 环境信息结构 } from './environment';
import { 生图目标类型, 生图筛选性别类型, 生图筛选重要性类型, 场景图片档案 } from './imageGeneration';
import { NPC结构 } from './social';
import { 世界数据结构 } from './world';
import { 详细门派结构 } from './sect';
import { 任务结构, 约定结构 } from './task';
import { 剧情系统结构 } from './story';
import { 剧情规划结构 } from './storyPlan';
import { 女主剧情规划结构 } from './heroinePlan';
import { 同人剧情规划结构 } from './fandomPlanning/story';
import { 同人女主剧情规划结构 } from './fandomPlanning/heroinePlan';
import { 战斗状态结构 } from './battle';
import { 世界书结构 } from './worldbook';
import type { DirectorWorldBible } from './directorBible';

type 背景初始物品快照 = {
    名称: string;
    数量?: number;
    描述?: string;
    类型?: string;
};

type 背景开局货币快照 = 背景初始物品快照 & {
    最小数量?: number;
    最大数量?: number;
};

export type 接口供应商类型 = 'gemini' | 'claude' | 'openai' | 'xai_official' | 'deepseek' | 'zhipu' | 'mimo_api' | 'mimo_token_plan' | 'openai_compatible';

export type OpenAI兼容方案类型 = 'custom' | 'siliconflow' | 'together' | 'groq';

export type 请求协议覆盖类型 = 'auto' | 'openai' | 'gemini' | 'claude' | 'deepseek' | 'glm';
export type 主剧情消息模式类型 = 'Gemini模式' | 'GPT' | 'DeepSeek标准' | 'DeepSeek锁格式' | 'GLM标准' | 'GLM锁格式';
export type DeepSeek开局策略类型 = '禁止开局' | '标准开局' | '锁头开局';
export type GLM开局策略类型 = '禁止开局' | '标准开局' | '锁头开局';

export interface DeepSeek策略结构 {
    开局策略: DeepSeek开局策略类型;
    启用接管摘要: boolean;
    启用Prefix能力探测: boolean;
    启用输出健康度检测: boolean;
    健康度锁格式阈值: number;
    健康度救场阈值: number;
    续聊Thinking: boolean;
    开局Thinking: boolean;
}

export interface GLM策略结构 {
    开局策略: GLM开局策略类型;
    启用接管摘要: boolean;
    启用HTML注释思维链: boolean;
    启用Prefix能力探测: boolean;
    启用输出健康度检测: boolean;
    健康度锁格式阈值: number;
    健康度救场阈值: number;
    续聊Thinking: boolean;
    开局Thinking: boolean;
}

export type 图片响应格式类型 = 'url' | 'b64_json' | 'base64';
export type 文生图后端类型 = 'openai' | 'novelai' | 'sd_webui' | 'comfyui';
export type 文生图接口路径模式类型 = 'preset' | 'custom';
export type 文生图预设接口路径类型 = 'openai_images' | 'openai_chat' | 'novelai_generate' | 'sd_txt2img' | 'comfyui_prompt';
export type 生图画风类型 = '通用' | '二次元' | '写实' | '国风';
export type NovelAI采样器类型 = 'k_euler' | 'k_euler_ancestral' | 'k_dpmpp_2m' | 'k_dpmpp_2s_ancestral' | 'k_dpmpp_sde' | 'k_dpmpp_2m_sde';
export type NovelAI噪点表类型 = 'native' | 'karras' | 'exponential' | 'polyexponential';
export type 画师串预设适用范围类型 = 'npc' | 'scene' | 'all';
export type 词组转化器提示词预设类型 = 'nai' | 'npc' | 'scene' | 'scene_judge';
export type 角色锚点来源类型 = 'ai_extract' | 'manual' | 'imported';
export type 图片词组序列化策略类型 = 'flat' | 'nai_character_segments' | 'gemini_structured' | 'grok_structured';

export interface 画师串预设结构 {
    id: string;
    名称: string;
    适用范围: 画师串预设适用范围类型;
    画师串: string;
    正面提示词: string;
    负面提示词: string;
    createdAt: number;
    updatedAt: number;
}

export interface 词组转化器提示词预设结构 {
    id: string;
    名称: string;
    类型: 词组转化器提示词预设类型;
    提示词: string;
    角色锚定模式提示词?: string;
    场景角色锚定模式提示词?: string;
    无锚点回退提示词?: string;
    输出格式提示词?: string;
    createdAt: number;
    updatedAt: number;
}

export interface 角色锚点特征结构 {
    外貌标签?: string[];
    身材标签?: string[];
    胸部标签?: string[];
    发型标签?: string[];
    发色标签?: string[];
    眼睛标签?: string[];
    肤色标签?: string[];
    年龄感标签?: string[];
    服装基底标签?: string[];
    特殊特征标签?: string[];
}

export interface 角色锚点结构 {
    id: string;
    npcId: string;
    名称: string;
    是否启用: boolean;
    生成时默认附加: boolean;
    场景生图自动注入: boolean;
    正面提示词: string;
    负面提示词: string;
    结构化特征?: 角色锚点特征结构;
    来源: 角色锚点来源类型;
    视觉年龄签名?: string;
    原始提取文本?: string;
    提取模型信息?: string;
    createdAt: number;
    updatedAt: number;
}

export type PNG画风预设来源类型 = 'novelai' | 'sd_webui' | 'unknown';

export interface PNG解析参数结构 {
    采样器?: string;
    噪声计划?: string;
    步数?: number;
    CFG强度?: number;
    CFGScale?: number;
    CFG重缩放?: number;
    反向提示引导强度?: number;
    ClipSkip?: number;
    宽度?: number;
    高度?: number;
    随机种子?: number;
    SMEA?: boolean;
    SMEA动态?: boolean;
    动态阈值?: boolean;
    动态阈值百分位?: number;
    动态阈值模拟CFG?: number;
    高Sigma跳过CFG?: number;
    低Sigma跳过CFG?: number;
    偏好布朗噪声?: boolean;
    Euler祖先采样Bug兼容?: boolean;
    精细细节增强?: boolean;
    最小化Sigma无穷?: boolean;
    高分修复?: string;
    Hires修复?: {
        放大倍数?: number;
        步数?: number;
        放大器?: string;
        去噪强度?: number;
    };
    ADetailer?: {
        模型?: string;
        正向提示词?: string;
        负向提示词?: string;
    };
    模型?: string;
    V4正向提示?: {
        useCoords?: boolean;
        useOrder?: boolean;
        legacyUc?: boolean;
        characterCaptions?: Array<string | Record<string, unknown>>;
    };
    V4负向提示?: {
        useCoords?: boolean;
        useOrder?: boolean;
        legacyUc?: boolean;
        characterCaptions?: Array<string | Record<string, unknown>>;
    };
    原始参数?: Record<string, unknown>;
    LoRA列表?: Array<{
        名称: string;
        权重?: number;
    }>;
}

export interface PNG画风预设结构 {
    id: string;
    名称: string;
    来源: PNG画风预设来源类型;
    原始正面提示词: string;
    剥离后正面提示词: string;
    AI提炼正面提示词: string;
    正面提示词: string;
    负面提示词: string;
    画师串: string;
    画师命中项: string[];
    优先复刻原参数?: boolean;
    参数?: PNG解析参数结构;
    封面?: string;
    原始元数据?: string;
    元数据标签?: Record<string, string>;
    createdAt: number;
    updatedAt: number;
}

export interface 模型词组转化器预设结构 {
    id: string;
    名称: string;
    是否启用: boolean;
    模型专属提示词: string;
    锚定模式模型提示词?: string;
    词组序列化策略?: 图片词组序列化策略类型;
    NPC词组转化器提示词预设ID: string;
    场景词组转化器提示词预设ID: string;
    场景判定提示词预设ID: string;
    createdAt: number;
    updatedAt: number;
}

export interface 单接口配置结构 {
    id: string;
    名称: string;
    供应商: 接口供应商类型;
    兼容方案?: OpenAI兼容方案类型;
    协议覆盖?: 请求协议覆盖类型;
    baseUrl: string;
    apiKey: string;
    model: string;
    /**
     * 追加到每次请求上的自定义请求头，一行一个 `Key: Value`。
     * 用于校验厂商私有头的网关（例如 OpenCode 的 x-opencode-session）。
     */
    自定义请求头?: string;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    createdAt: number;
    updatedAt: number;
}

export interface 发现图片后端记录结构 {
    id: string;
    customerId?: string;
    label: string;
    backendType: 文生图后端类型 | 'comfyui';
    provider?: string;
    port: number;
    url: string;
    healthUrl?: string;
    workspace?: string;
    detectedFrom?: string;
    detectedAt: string;
    lastHeartbeatAt?: string;
    connectTokenProtected?: boolean;
    connectTokenMatched?: boolean;
    source: 'registry';
}

export type 生图配置档适用范围 = 'npc' | 'scene' | 'item';

export interface 生图配置档结构 {
    id: string;
    名称: string;
    适用范围: 生图配置档适用范围;
    说明?: string;
    配置: Partial<功能模型占位配置结构>;
    createdAt: number;
    updatedAt: number;
}

export interface 功能模型占位配置结构 {
    主剧情使用模型: string;
    新增接口后自动切换主剧情: boolean;
    DeepSeek稳定模型救场开关: boolean;
    DeepSeek稳定模型使用模型: string;
    DeepSeek稳定模型API地址: string;
    DeepSeek稳定模型API密钥: string;
    GLM稳定模型救场开关: boolean;
    GLM稳定模型使用模型: string;
    GLM稳定模型API地址: string;
    GLM稳定模型API密钥: string;
    剧情回忆独立模型开关: boolean;
    剧情回忆静默确认: boolean;
    剧情回忆完整原文条数N: number;
    剧情回忆最早触发回合: number;
    记忆总结独立模型开关: boolean;
    世界演变功能启用: boolean;
    世界演变独立模型开关: boolean;
    变量计算独立模型开关: boolean;
    变量生成模式: 'parallel' | 'serial' | 'single';
    变量生成并发数: number;
    规划分析功能启用: boolean;
    规划分析独立模型开关: boolean;
    女主规划独立模型开关: boolean;
    剧情规划独立模型开关: boolean;
    /** 2.0 导演推演（正文后伏笔核销/暗线推进/重规划）独立模型：未开启时回落主剧情接口。 */
    导演推演独立模型开关?: boolean;
    导演推演使用模型?: string;
    导演推演渠道ID?: string;
    导演推演API地址?: string;
    导演推演API密钥?: string;
    /** 2.0 导演推演非流式输出：开启后导演请求不走流式（进度只显示静态文案）。 */
    导演推演非流式输出?: boolean;
    文章优化独立模型开关: boolean;
    省次数模式启用: boolean;
    省次数模式使用模型: string;
    省次数模式渠道ID?: string;
    省次数模式API地址: string;
    省次数模式API密钥: string;
    /** 省次数模式：开局流程也合并成一次请求；总开关开启时默认启用，可单独关掉。 */
    省次数模式包含开局?: boolean;
    /** 省次数模式：剧情回忆不再单独请求，直接用本地预筛结果；总开关开启时默认启用，可单独关掉。 */
    省次数模式包含剧情回忆?: boolean;
    小说拆分功能启用: boolean;
    小说拆分独立模型开关: boolean;
    剧情回忆使用模型: string;
    剧情回忆渠道ID?: string;
    剧情回忆API地址: string;
    剧情回忆API密钥: string;
    记忆总结使用模型: string;
    记忆总结渠道ID?: string;
    记忆总结API地址: string;
    记忆总结API密钥: string;
    记忆精炼独立模型开关: boolean;
    记忆精炼使用模型: string;
    记忆精炼渠道ID?: string;
    记忆精炼API地址: string;
    记忆精炼API密钥: string;
    世界演变使用模型: string;
    世界演变渠道ID?: string;
    世界演变API地址: string;
    世界演变API密钥: string;
    变量计算使用模型: string;
    变量计算渠道ID?: string;
    变量计算API地址: string;
    变量计算API密钥: string;
    规划分析使用模型: string;
    规划分析渠道ID?: string;
    规划分析API地址: string;
    规划分析API密钥: string;
    女主规划使用模型: string;
    女主规划渠道ID?: string;
    女主规划API地址: string;
    女主规划API密钥: string;
    剧情规划使用模型: string;
    剧情规划渠道ID?: string;
    剧情规划API地址: string;
    剧情规划API密钥: string;
    文章优化使用模型: string;
    文章优化渠道ID?: string;
    文章优化API地址: string;
    文章优化API密钥: string;
    文章优化提示词: string;
    角色对话独立模型开关: boolean;
    角色对话使用模型: string;
    角色对话渠道ID?: string;
    角色对话API地址: string;
    角色对话API密钥: string;
    角色对话提示词: string;
    角色对话群聊开关: boolean;
    角色对话群聊自动回复上限: number;
    角色对话单聊气泡样式: 'single' | 'split';
    角色对话群聊气泡样式: 'single' | 'split';
    小说拆分使用模型: string;
    小说拆分渠道ID?: string;
    小说拆分API地址: string;
    小说拆分API密钥: string;
    小说拆分RPM限制: number;
    小说拆分按N章分组: number;
    小说拆分单次处理批量: number;
    小说拆分自动重试次数: number;
    小说拆分后台运行: boolean;
    小说拆分自动续跑: boolean;
    小说拆分主剧情注入: boolean;
    小说拆分规划分析注入: boolean;
    小说拆分世界演变注入: boolean;
    小说拆分主剧情保留原文注入: boolean;
    小说拆分主剧情字数优化: boolean;
    小说拆分主剧情注入上限: number;
    小说拆分详细注入上限: number;
    文生图功能启用: boolean;
    文生图后端类型: 文生图后端类型;
    文生图模型使用模型: string;
    文生图模型API地址: string;
    文生图模型API密钥: string;
    图片后端注册表地址: string;
    图片后端自动连接口令: string;
    当前图片后端发现ID: string;
    使用默认ComfyUI工作流: boolean;
    ComfyUI工作流JSON: string;
    图片需要代理?: boolean;
    自定义图片代理地址?: string;
    场景生图独立接口启用: boolean;
    场景生图后端类型: 文生图后端类型;
    场景生图模型使用模型: string;
    场景生图模型API地址: string;
    场景生图模型API密钥: string;
    当前场景图片后端发现ID: string;
    使用默认场景ComfyUI工作流: boolean;
    场景ComfyUI工作流JSON: string;
    NSFW生图独立接口启用: boolean;
    NSFW生图后端类型: 文生图后端类型;
    NSFW生图模型使用模型: string;
    NSFW生图模型API地址: string;
    NSFW生图模型API密钥: string;
    当前NSFW图片后端发现ID: string;
    使用默认NSFWComfyUI工作流: boolean;
    NSFWComfyUI工作流JSON: string;
    NSFW自定义图片代理地址?: string;
    文生图接口路径模式: 文生图接口路径模式类型;
    文生图预设接口路径: 文生图预设接口路径类型;
    文生图接口路径: string;
    文生图响应格式: 图片响应格式类型;
    文生图OpenAI自定义格式: boolean;
    画师串预设列表: 画师串预设结构[];
    当前NPC画师串预设ID: string;
    当前场景画师串预设ID: string;
    当前NPCPNG画风预设ID: string;
    当前场景PNG画风预设ID: string;
    自动NPC生图画风: 生图画风类型;
    自动场景生图画风: 生图画风类型;
    自动物品生图画风: 生图画风类型;
    自动物品生图渲染风格: '写实道具' | '国风插画' | '像素图标' | '3D渲染';
    自动物品生图分辨率?: string;
    自动场景生图构图要求?: '纯场景' | '故事快照' | '剧照';
    自动场景生图横竖屏?: '横屏' | '竖屏';
    自动场景生图分辨率?: string;
    NovelAI启用自定义参数: boolean;
    NovelAI采样器: NovelAI采样器类型;
    NovelAI噪点表: NovelAI噪点表类型;
    NovelAI步数: number;
    NovelAI负面提示词: string;
    NPC生图使用词组转化器: boolean;
    词组转化兼容模式: boolean;
    香闺秘档特写强制裸体语义: boolean;
    词组转化器启用独立模型: boolean;
    词组转化器使用模型: string;
    词组转化器API地址: string;
    词组转化器API密钥: string;
    词组转化器提示词: string;
    模型词组转化器预设列表: 模型词组转化器预设结构[];
    词组转化器提示词预设列表: 词组转化器提示词预设结构[];
    当前NAI词组转化器提示词预设ID: string;
    当前NPC词组转化器提示词预设ID: string;
    当前场景词组转化器提示词预设ID: string;
    当前场景判定提示词预设ID: string;
    自动角色锚点启用: boolean;
    角色锚点列表: 角色锚点结构[];
    当前角色锚点ID: string;
    PNG画风预设列表: PNG画风预设结构[];
    当前PNG画风预设ID: string;
    PNG提炼启用独立模型: boolean;
    PNG提炼使用模型: string;
    PNG提炼API地址: string;
    PNG提炼API密钥: string;
    场景生图启用: boolean;
    NPC生图启用: boolean;
    物品生图启用: boolean;
    NPC生图性别筛选: 生图筛选性别类型;
    NPC生图重要性筛选: 生图筛选重要性类型;
    自动生图子类型启用头像?: boolean;
    自动生图子类型启用立绘?: boolean;
    自动生图子类型启用半身?: boolean;
    自动生图子类型启用私密部位?: boolean;
    随机种子生成?: boolean; // ComfyUI 每次生图使用随机 seed 而非固定 0（默认开启）；PNG 复刻参数里的显式 seed 仍优先
    // NPC 生图固定性别前缀自定义：留空使用内置默认（如成年女性 "1woman, female, adult woman, feminine face, female body"）；
    // 填写后按性别整体替换内置固定前缀（英文 tags，逗号分隔），年龄感提示词仍会追加在后。
    NPC生图固定前缀自定义_女?: string;
    NPC生图固定前缀自定义_男?: string;
    NPC生图固定前缀自定义_男娘?: string;
    NPC生图固定前缀自定义_扶她?: string;

    生图配置档列表?: 生图配置档结构[];
    当前NPC生图配置档ID?: string;
    当前场景生图配置档ID?: string;
    当前物品生图配置档ID?: string;
    地图生成功能启用: boolean;
    地图生成使用模型: string;
    地图生成渠道ID?: string;
    地图生成API地址: string;
    地图生成API密钥: string;
     地图自动更新独立模型开关: boolean;
     地图自动更新使用模型: string;
     地图自动更新渠道ID?: string;
     地图自动更新API地址: string;
     地图自动更新API密钥: string;
     主剧情非流式输出?: boolean;
     剧情回忆非流式输出?: boolean;
     文章优化非流式输出?: boolean;
     变量计算非流式输出?: boolean;
     世界演变非流式输出?: boolean;
     规划分析非流式输出?: boolean;
     地图自动更新非流式输出?: boolean;
     记忆总结非流式输出?: boolean;
     记忆精炼非流式输出?: boolean;
     小说拆分非流式输出?: boolean;
}

export interface 接口设置结构 {
    activeConfigId: string | null;
    configs: 单接口配置结构[];
    功能模型占位: 功能模型占位配置结构;
    主剧情模型跟随?: {
        渠道ID: string;
        模型: string;
        阶段模型键: string[];
    };
}

export type 可用视觉区域 = '聊天' | '旁白' | '角色对话' | '判定' | '顶部栏' | '左侧栏' | '右侧栏' | '角色档案';
export type 可用UI文字令牌 = '页面标题' | '分组标题' | '正文' | '辅助文本' | '按钮' | '标签' | '数字' | '等宽信息';

export interface 字体资源结构 {
    id: string;
    名称: string;
    fontFamily: string;
    来源: 'system' | 'upload';
    文件名?: string;
    mimeType?: string;
    dataUrl?: string;
}

export interface 区域文字样式结构 {
    启用自定义?: boolean;
    字体ID?: string;
    字体颜色?: string;
    字号?: number;
    行高?: number;
    字形?: 'normal' | 'italic';
}

export interface UI文字样式结构 {
    启用自定义?: boolean;
    字体ID?: string;
    字体颜色?: string;
    字号?: number;
    行高?: number;
    字形?: 'normal' | 'italic';
}

export interface 图片管理设置结构 {
    场景图历史上限: number;
}

export type 顶部时间显示格式 = '跟随题材' | '传统' | '数字';

export interface 视觉设置结构 {
    时间显示格式: 顶部时间显示格式;
    背景图片?: string; // URL 或 Base64
    常驻壁纸?: string; // URL 或 Base64
    渲染层数: number; // New: Default 30
    字体大小?: number; // 兼容旧字段，默认 16
    段落间距?: number; // 兼容旧字段，默认 1.6
    AI思考流式折叠?: boolean; // 默认 true，流式与常规回合中默认折叠思考内容
    底部滚动关闭显示?: boolean; // 默认 false，开启后隐藏底部世界大事滚动区
    字体资源列表?: 字体资源结构[];
    区域文字样式?: Partial<Record<可用视觉区域, 区域文字样式结构>>;
    UI文字样式?: Partial<Record<可用UI文字令牌, UI文字样式结构>>;

    // 背景音乐设置
    启用背景音乐?: boolean;
    全局音量?: number; // 0 到 100
    音频播放模式?: 'list-loop' | 'single-loop' | 'random';
    当前播放曲目ID?: string;
}

export interface MusicTrack {
    id: string;
    名称: string;
    URL: string; // Data URL or Blob URL
    时长: number;
    封面URL?: string;
    歌词?: string; // LRC format
}

export type 剧情风格类型 = '后宫' | '修炼' | '一般' | '修罗场' | '纯爱' | 'NTL后宫';
export type NTL后宫档位 = '禁止乱伦' | '假乱伦' | '无限制';
export type 酒馆提示词后处理类型 = '未选择' | '单一用户' | '严格' | '半严格';
export type 游戏难度 = 'relaxed' | 'easy' | 'normal' | 'hard' | 'extreme';
export type 初始关系模板类型 = '独行少系' | '家族牵引' | '师门牵引' | '世家官门' | '青梅旧识' | '旧仇旧债';
export type 关系侧重类型 = '亲情' | '友情' | '师门' | '情缘' | '利益' | '仇怨';
export type 开局切入偏好类型 = '日常低压' | '在途起手' | '家宅起手' | '门派起手' | '风波前夜';
export type 题材模式类型 = '武侠' | '仙侠' | '西方奇幻' | '灵气复苏' | '都市修仙' | '现代都市' | '末日丧尸' | '无限流';
export type 同人来源类型 = '小说' | '动漫' | '游戏' | '影视';
export type 同人融合强度类型 = '轻度映射' | '中度混编' | '显性同台';

export type 酒馆预设消息角色类型 = 'system' | 'user' | 'assistant';

export interface 同人角色替换规则结构 {
    原名称: string;
    替换为: string;
}

export interface 同人融合配置结构 {
    enabled: boolean;
    作品名: string;
    来源类型: 同人来源类型;
    融合强度: 同人融合强度类型;
    保留原著角色: boolean;
    启用角色替换: boolean;
    替换目标角色名: string;
    附加替换角色名列表: string[];
    附加角色替换规则列表: 同人角色替换规则结构[];
    启用附加小说: boolean;
    附加小说数据集ID: string;
}

export interface 初始伙伴配置结构 {
    enabled: boolean;
    头像图片URL?: string;
    立绘图片URL?: string;
    图片档案?: import('./imageGeneration').NPC图片档案;
    姓名: string;
    性别: string;
    年龄: number;
    出生月: number;
    出生日: number;
    外貌: string;
    性格: string;
    属性: {
        力量: number;
        敏捷: number;
        体质: number;
        根骨: number;
        悟性: number;
        福源: number;
    };
    背景名称: string;
    背景描述: string;
    背景效果: string;
    天赋列表: Array<{
        名称: string;
        描述: string;
        效果: string;
    }>;
    关系: string;
    备注: string;
}

export interface 性别比例配置 {
    男: number;
    女: number;
    男娘: number;
    扶她: number;
}

export type 开局生成性别类型 = '男' | '女' | '男娘' | '扶她';

export interface CurrencyUnit {
    id: string;
    name: string;
    symbol?: string;
    baseRate: number;
    order: number;
    aliases?: string[];
}

export interface CurrencySystem {
    id: string;
    name: string;
    baseUnitId: string;
    units: CurrencyUnit[];
    formatStyle?: 'single' | 'compound';
    /** 多货币汇率系统扩展：多体系共存（可选） */
    systems?: Record<string, ExpandedSystemConfig>;
    /** 多货币汇率系统扩展：动态汇率策略（可选） */
    exchangeRatePolicies?: ExchangeRatePolicies;
}

export interface MoneyAmount {
    baseAmount: number;
}

export const 模式市场行情影响类型列表 = ['全部', '装备', '武器', '防具', '饰品', '任务道具', '消耗品', '材料', '秘籍', '法宝', '杂物', '杂项'] as const;
export type 模式市场行情影响类型 = typeof 模式市场行情影响类型列表[number];

export interface 模式市场行情模板 {
    标题: string;
    描述: string;
    影响类型: 模式市场行情影响类型;
    价格倍率: number;
    热点标签?: string;
}

/**
 * 模式包 UI 文案覆盖（全部可选）。
 * 键名与各消费侧的官方文案结构对齐；非法键在合并时被剔离，未覆盖的键回落到派生值或 baseMode 官方文案。
 */
export interface 模式界面文案覆盖 {
    菜单?: Record<string, string>;
    标题?: Record<string, string>;
    组织?: Record<string, string>;
    资源?: Record<string, string>;
    档案?: Record<string, string>;
    能力类别?: Record<string, string>;
    向导?: Record<string, string>;
    /** 键为官方密度选项 value（如 稀疏/适中/林立），值为覆盖后的选项显示文案 */
    密度选项?: Record<string, string>;
}

export interface ModeRuntimeProfile {
    identity: {
        modeId: string;
        displayName: string;
        baseMode: 题材模式类型;
        isModern: boolean;
        usesCultivation: boolean;
        isApocalypse: boolean;
        isSurvival: boolean;
        isFandomIp: boolean;
    };
    economy: {
        currencyDisplayMode: 'wuxia' | 'xianxia' | 'fantasy' | 'urban' | 'modern' | 'apocalypse' | 'infinite';
        primaryCurrency: string;
        accountingUnit: string;
        exchangeRules: string;
        currencyTiers: {
            upperName: string;
            middleName: string;
            lowerName: string;
            upperToMiddleRate: number;
            middleToLowerRate: number;
        };
        currencySystem?: CurrencySystem;
        marketName: string;
        marketVerb: string;
        allowedItemTypes: string[];
        bannedKeywords: string[];
        marketEventTemplates?: 模式市场行情模板[];
    };
    time: {
        displayFormat: 'traditional' | 'numeric' | 'western' | 'modern' | 'apocalypse' | 'infinite';
        calendarName: string;
        narrativeStyle: string;
        dayPeriodNames: string[];
        allowedTimeTerms: string[];
        bannedTimeTerms: string[];
        progressionPrompt: string;
    };
    organization: {
        organizationName: string;
        memberName: string;
        contributionName: string;
        rankNames: string[];
        organizationAliases: string[];
        memberAliases: string[];
    };
    ability: {
        primaryAxis: string;
        progressionNames: string[];
        attributePointRules: string;
        skillPool: string[];
        skillGrowthVerb: string;
        combatResolution: string;
        realmConfig?: {
            levelNames: string[];
            parseRules: Array<{ pattern: string; level: number }>;
        };
        kungfuTypes?: string[];
    };
    items: {
        initialItemPool: string[];
        rewardItemPool: string[];
        bannedItemKeywords: string[];
        exclusiveItemTypes: string[];
        resourceToggles: {
            food: boolean;
            water: boolean;
            ammo: boolean;
            medicine: boolean;
            fuel: boolean;
            batteries: boolean;
            spiritStones: boolean;
        };
        /** 可扩展的活跃资源计数器列表（替代 resourceToggles），仅含高度同质化资源 */
        activeResources: string[];
        resourceTypes?: string[];
    };
    map: {
        layerNames: string[];
        locationTypes: string[];
        poiTypes: string[];
        bannedLocationKeywords: string[];
        mapPrompt: string;
    };
    task: {
        mainQuestStyle: string;
        sideQuestDedupeKeys: string[];
        rewardDistributor: string;
        rewardVisualizationTemplate: string;
    };
    npc: {
        defaultIdentityPool: string[];
        relationTemplates: string[];
        requiredMainCharacterFields: string[];
        sexualityFallback: string;
        sensitivityFallback: string;
        autoImageStyle: string;
        genderRatio: string | 性别比例配置;
    };
    image: {
        characterClothingEra: string;
        sceneMaterials: string;
        itemRealismPrompt: string;
        negativePrompt: string;
        visualStyle: string;
    };
    opening: {
        defaultBackgrounds: string[];
        defaultTalents: string[];
        companionTemplate: string;
        cutInTemplates: string[];
        initialQuestTemplates: string[];
        allowedGeneratedGenders: 开局生成性别类型[];
        lockGeneratedGenders: boolean;
        defaultEquipment?: Record<string, string>;
        defaultCurrency?: Record<string, number>;
    };
    validation: {
        bannedWords: string[];
        conflictChecks: string[];
        migrationCleanupRules: string[];
    };
    性别比例演变预设?: boolean; // 题材模式建议值，游戏设置中未显式设置时使用
    uiLabels?: 模式界面文案覆盖;
    /** 开局向导可挂载；运行时以游戏设置为准 */
    叙事平静值配置?: 叙事平静值配置结构;
}

export interface OpeningConfig {
    配置约束启用?: boolean;
    题材模式: 题材模式类型;
    modeRuntimeProfile?: ModeRuntimeProfile;
    runtimeSnapshot?: OpeningRuntimeSnapshot;
    初始关系模板: 初始关系模板类型;
    关系侧重: 关系侧重类型[];
    开局切入偏好: 开局切入偏好类型;
    自定义开局时间?: string;
    开局生成门派: boolean;
    开局生成同门: boolean;
    允许生成性别: 开局生成性别类型[];
    生成性别锁定?: boolean;
    初始伙伴列表?: 初始伙伴配置结构[];
    初始伙伴?: 初始伙伴配置结构;
    同人融合: 同人融合配置结构;
    启用女主剧情规划?: boolean;
    /**
     * 本局开局的随机种子：每次新开局刷新，同一局内（重 roll 开局正文）保持不变。
     * 用于让门派词池名等「按角色档算稳定哈希」的随机项逐局变化；
     * 缺省时沿用旧行为（同一角色档恒得同一个名字）。
     */
    开局随机种子?: number;
    /**
     * 本局主角所属门派/组织的名字，由开局工作流在刷新随机种子后立刻算出并透传。
     * 世界生成阶段就要用它：否则模型不知道本局门派叫什么，世界母本里的门派只能凭空另起名，
     * 和随后落地的门派数据对不上。无门无派时为空。
     */
    开局门派名称?: string;
}

export interface OpeningRuntimeSnapshot {
    openingStreaming?: boolean;
    openingExtraRequirement?: string;
    openingExtraPrompt?: string;
    activeModuleExtraRules?: string;
    mainStoryDirection?: string;
    hiddenPlotPolicy?: string;
    modeWorldbooks?: 世界书结构[];
    workshopSelection?: {
        selectedMode?: 题材模式类型 | '';
        selectedModules?: Partial<Record<string, string>>;
    };
    modeBackgrounds?: Array<{
        名称: string;
        描述: string;
        效果: string;
        初始物品?: 背景初始物品快照[];
        可选初始物品?: 背景初始物品快照[];
        开局货币?: 背景开局货币快照[];
        自带天赋?: string[];
    }>;
    modeTalents?: Array<{
        名称: string;
        描述: string;
        效果: string;
        叙事约束?: string;
        隐藏?: boolean;
    }>;
}

export interface WorldGenConfig {
    worldName: string;
    worldSize: '弹丸之地' | '九州宏大' | '无尽位面';
    dynastySetting: string;
    sectDensity: '稀少' | '适中' | '林立';
    tianjiaoSetting: string;
    worldExtraRequirement: string;
    manualWorldPrompt: string;
    manualRealmPrompt: string;
    difficulty: 游戏难度;
    modeRuntimeProfile?: ModeRuntimeProfile;
    realmDiyDraft?: RealmDiyDraft;
    mapDiyDraft?: WorldMapDiyDraft;
    factionCount?: number;
    customFactions?: string;
}

export interface RealmDiyRow {
    id: string;
    name: string;
    level: number;
    power: string;
    breakthrough: string;
    parameters: string;
    description: string;
}

export type RealmDiySystemRole = 'primary_or_secondary' | 'primary_only' | 'secondary_only';

export interface RealmDiySystem {
    id: string;
    name: string;
    description: string;
    energyType: string;
    role: RealmDiySystemRole;
    rows: RealmDiyRow[];
}

export interface RealmDiyDraft {
    systems?: RealmDiySystem[];
    rows?: RealmDiyRow[];
    updatedAt?: number;
}

export interface AbilitySystemProgress {
    systemId?: string;
    systemName: string;
    realmName: string;
    systemLevel: number;
    powerLevel: number;
}

export interface CharacterAbilitySystems {
    primary: AbilitySystemProgress;
    secondary: AbilitySystemProgress[];
}

export type WorldMapDiyLayerType = '寰宇' | '大地点' | '中地点' | '小地点' | '区地点' | '子地点';

export type WorldMapDiyGeometryType = 'polygon' | 'point';
export type WorldMapDiyFeatureType = 'mountain' | 'river' | 'road' | 'waterway' | 'route' | 'portal';

export interface WorldMapDiyPoint {
    x: number;
    y: number;
}

export interface WorldMapDiyGeometry {
    type: WorldMapDiyGeometryType;
    points: WorldMapDiyPoint[];
    closed?: boolean;
}

export interface WorldMapDiyScaleFields {
    narrativeCore?: string;
    worldSummary?: string;
    civilization?: string;
    race?: string;
    calendar?: string;
    powerSystem?: string;
    climateRules?: string;
    geography?: string;
    climateZone?: string;
    populationScale?: string;
    history?: string;
    factions?: string;
    resources?: string;
    capital?: string;
    government?: string;
    military?: string;
    law?: string;
    religion?: string;
    economy?: string;
    specialty?: string;
    customs?: string;
    currentSituation?: string;
    security?: string;
    cityLayout?: string;
    industry?: string;
    classStructure?: string;
    localCustoms?: string;
    sectForces?: string;
    environment?: string;
    residentNpcs?: string;
    eventPool?: string;
    hiddenInfo?: string;
}

export interface WorldMapDiyNode {
    id: string;
    name: string;
    layer: WorldMapDiyLayerType;
    parentId: string;
    description: string;
    climate?: string;
    population?: string;
    culture?: string;
    transport?: string;
    narrativeCore?: string;
    geometry?: WorldMapDiyGeometry;
    scaleFields?: WorldMapDiyScaleFields;
    tags?: string[];
}

export interface WorldMapDiyFeature {
    id: string;
    type: WorldMapDiyFeatureType;
    name: string;
    parentId?: string;
    connectedNodeIds?: string[];
    points: WorldMapDiyPoint[];
    description?: string;
    fields?: Record<string, string>;
    tags?: string[];
}

export interface WorldMapDiyCanvas {
    width: number;
    height: number;
    zoom?: number;
    panX?: number;
    panY?: number;
}

export interface WorldMapDiyReferenceTransform {
    x: number;
    y: number;
    scale: number;
    rotation: number;
    locked: boolean;
}

export interface WorldMapDiyDraft {
    nodes: WorldMapDiyNode[];
    features?: WorldMapDiyFeature[];
    canvas?: WorldMapDiyCanvas;
    enabled?: boolean;
    referenceImage?: string;
    referenceOpacity?: number;
    referenceTransform?: WorldMapDiyReferenceTransform;
    updatedAt?: number;
}

export type SaveType = 'manual' | 'auto';

/** 正则脚本放置位置（与 SillyTavern regex_placement 枚举对齐） */
export type 酒馆正则放置位置 =
    | 0  // MD_DISPLAY (DEPRECATED)
    | 1  // USER_INPUT — 对用户输入执行
    | 2  // AI_OUTPUT — 对 AI 输出执行
    | 3  // SLASH_COMMAND — 对斜杠命令输出执行
    | 5  // WORLD_INFO — 对世界书条目执行
    | 6; // REASONING — 对推理/思维块执行

/** 正则脚本宏替换模式（与 SillyTavern substitute_find_regex 枚举对齐） */
export type 酒馆正则宏替换模式 =
    | 0  // NONE — 不做宏替换
    | 1  // RAW — 原始替换
    | 2; // ESCAPED — 转义后替换

/** 正则脚本数据结构（与 SillyTavern RegexScriptData 对齐） */
export interface 酒馆正则脚本结构 {
    id: string;
    scriptName: string;
    findRegex: string;
    replaceString: string;
    trimStrings: string[];
    placement: 酒馆正则放置位置[];
    disabled: boolean;
    markdownOnly: boolean;
    promptOnly: boolean;
    runOnEdit: boolean;
    substituteRegex: 酒馆正则宏替换模式;
    minDepth: number;
    maxDepth: number;
}

/** 正则脚本安全分类（5 级） */
export type 酒馆正则脚本安全类型 =
    | '安全清理'     // 纯正则替换，不含 HTML/JS
    | '选项渲染'     // 匹配 <options>/<branches> 并渲染选项按钮
    | 'HTML美化'     // 包含 HTML 但不含 <script>/JS
    | 'JS交互'       // 含 <script>/JS/DOM 操作，但可桥接到沙箱 iframe 渲染
    | '仍跳过';      // 含不可桥接操作（外部脚本加载/网络请求/复杂存储 API），完全跳过

/** 正则脚本在本项目中的执行状态 */
export type 酒馆正则脚本执行状态 =
    | '已安全执行'       // 安全清理脚本：正则替换已直接执行
    | '已适配为选项按钮'  // 选项渲染脚本：转为本项目的安全回合按钮
    | 'HTML美化已执行'    // HTML 美化：正则替换执行，HTML 由渲染器安全处理
    | 'iframe沙箱已渲染'  // JS 交互脚本：正则替换执行，产出在沙箱 iframe 中渲染
    | '已跳过';           // 仍跳过脚本：含不可桥接操作，完全跳过

/** 带安全分类的正则脚本条目 */
export interface 酒馆正则脚本分类条目 {
    script: 酒馆正则脚本结构;
    safetyType: 酒馆正则脚本安全类型;
    /** 本项目中该脚本的实际执行状态 */
    executionStatus?: 酒馆正则脚本执行状态;
}

/** 沙箱 iframe 与 React 之间的桥接动作协议 */
export type 酒馆沙箱动作类型 = 'inject_text' | 'send_text' | 'resize' | 'get_theme' | 'ready';

export interface 酒馆沙箱动作 {
    type: 'tavern_sandbox';
    action: 酒馆沙箱动作类型;
    /** inject_text/send_text 时为要注入/发送的文本 */
    value?: string;
    /** resize 时为请求的 iframe 高度（px） */
    height?: number;
}

export interface 酒馆预设提示词结构 {
    identifier: string;
    name?: string;
    role: 酒馆预设消息角色类型;
    content: string;
    system_prompt?: boolean;
    marker?: boolean;
    injection_position?: number;   // 0=相对, 1=绝对深度
    injection_depth?: number;
    injection_order?: number;
    enabled?: boolean;
}

export interface 酒馆预设顺序项结构 {
    identifier: string;
    enabled: boolean;
}

export interface 酒馆预设顺序结构 {
    character_id: number;
    order: 酒馆预设顺序项结构[];
}

/** Instruct 模板结构（与 SillyTavern Instruct Mode 对齐） */
export interface Instruct模板结构 {
    name: string;
    input_sequence: string;
    output_sequence: string;
    input_suffix: string;
    output_suffix: string;
    system_sequence: string;
    system_suffix: string;
    stop_sequence: string;
    wrap: boolean;
    macro: boolean;
    names_behavior: 'force' | 'surround' | 'none';
    activation_regex?: string;
    first_input_sequence?: string;
    first_output_sequence?: string;
    last_input_sequence?: string;
    last_output_sequence?: string;
    last_system_sequence?: string;
    story_string_prefix?: string;
    story_string_suffix?: string;
    skip_examples?: boolean;
    user_alignment_message?: string;
    system_same_as_user?: boolean;
    sequences_as_stop_strings?: boolean;
}

/** Context 模板结构（与 SillyTavern Context Template 对齐） */
export interface Context模板结构 {
    name: string;
    story_string: string;
    example_separator: string;
    chat_start: string;
    use_stop_strings?: boolean;
    names_as_stop_strings?: boolean;
    story_string_position?: number;
    story_string_depth?: number;
    story_string_role?: number;
    always_force_name2?: boolean;
    trim_sentences?: boolean;
    single_line?: boolean;
}

/** 系统提示词模板结构（与 SillyTavern System Prompt Preset 对齐） */
export interface SystemPrompt模板结构 {
    name: string;
    content: string;
    post_history: string;
}

/** Reasoning 格式模板结构（与 SillyTavern Reasoning Template 对齐） */
export interface Reasoning模板结构 {
    name: string;
    prefix: string;
    suffix: string;
    separator: string;
}

/** 预设内含的生成参数（从 OpenAI preset 中提取） */
export interface 酒馆预设生成参数结构 {
    temperature?: number;
    top_p?: number;
    top_k?: number;
    frequency_penalty?: number;
    presence_penalty?: number;
    repetition_penalty?: number;
    max_tokens?: number;
    max_context?: number;
    stream?: boolean;
    assistant_prefill?: string;
    continue_prefill?: boolean;
    custom_prompt_post_processing?: string;
}

export interface 酒馆预设兼容性结构 {
    正则脚本总数: number;
    安全清理脚本数: number;
    选项渲染脚本数: number;
    仅保留元数据脚本数: number;
    HTML美化脚本数: number;
    JS交互脚本数: number;
    仍跳过脚本数: number;
    /** @deprecated 使用 仍跳过脚本数 代替 */
    危险跳过脚本数: number;
    说明: string[];
    已分类脚本列表?: 酒馆正则脚本分类条目[];
    未支持宏?: string[];
    助手脚本数?: number;
    助手变量数?: number;
}

export interface 酒馆预设结构 {
    prompts: 酒馆预设提示词结构[];
    prompt_order: 酒馆预设顺序结构[];
    extensions?: Record<string, unknown>;
    兼容性?: 酒馆预设兼容性结构;
    instruct?: Instruct模板结构;
    context?: Context模板结构;
    sysprompt?: SystemPrompt模板结构;
    reasoning?: Reasoning模板结构;
    generationParams?: 酒馆预设生成参数结构;
}

export interface 酒馆预设条目结构 {
    id: string;
    名称: string;
    预设: 酒馆预设结构;
    角色ID?: number | null;
    导入时间?: number;
    来源?: '创意工坊' | '玩家自行上传';
    工坊模块ID?: string;
    工坊来源?: 'builtin' | 'cloud' | 'local';
    贡献者?: string;
}

export interface 叙事状态结构 {
    平静计数: number;         // 0~32，连续无剧情波折的回合数
    情节事件记录: string[];    // 最近 30 次介入/退出/结束记录（供 AI 上下文参考）
}

export interface 叙事平静值配置结构 {
    启用: boolean;              // 总开关
    无标签增量: number;          // 默认 2
    延续增量: number;            // 默认 1
    上限: number;                // 默认 32
    最低触发阈值: number;        // 默认 12，低于此值不注入任何文本
    阈值文本: string[];          // 从最低触发阈值到上限等分若干段，每段一个文本（默认 6 段）
}

export interface 游玩请求超时设置结构 {
    首次响应超时秒: number;
    流式空闲超时秒: number;
    单回合总等待上限分钟?: number;
}

export interface 导演提示词配置结构 {
    /** undefined：沿用原版；空字符串：不额外注入此阶段的叙事要求，固定提示词仍保留。 */
    开局叙事要求?: string;
    /** undefined：沿用原版；空字符串：不额外注入此阶段的叙事要求，固定提示词仍保留。 */
    后续回合叙事要求?: string;
}

export interface 游戏设置结构 {
    字数要求: number; // Minimum logs body length
    字数不足处理方式?: '重新生成' | '仅提示'; // Whether short body should trigger regeneration or only a warning
    叙事人称: '第一人称' | '第二人称' | '第三人称';
    启用行动选项: boolean; // Whether to require action_options output
    启用COT伪装注入: boolean; // Inject pseudo historical COT message before latest user input
    启用GPT模式: boolean; // Main-story normal mode: send current user input directly as the user trigger message
    /** 开启后把静态规则锁定在 system 前缀、每回合动态状态后置到最新 user 消息，提高单模型长对话的 Prefix Cache 命中率。 */
    启用前缀缓存优化?: boolean;
    /** 开启后主剧情启用单模型多步 Agent Loop（OpenAI tools / tool_calls 自修正闭环）；不支持工具的模型自动降级回常规模式。 */
    启用Agent引擎模式?: boolean;
    主剧情消息模式: 主剧情消息模式类型; // Main-story prompt/message compatibility mode
    DeepSeek策略: DeepSeek策略结构; // DeepSeek main-story stability strategy
    GLM策略: GLM策略结构; // GLM main-story stability strategy
    启用女主剧情规划: boolean; // Inject heroine planning prompts as optional addon
    启用防止说话: boolean; // Inject NoControl prompt to avoid speaking for player
    启用真实世界模式: boolean; // Inject realism guardrails so the world can reject, punish, or kill the protagonist
    启用免责声明输出: boolean; // Require a separate disclaimer block at the end
    启用标签检测完整性: boolean; // Validate required label protocol completeness before accepting response
    启用标签修复: boolean; // Auto repair malformed labels before parsing
    启用严格正文对白格式?: boolean; // Validate narrator/dialogue line format before accepting response
    启用正文词汇审查?: boolean; // Validate body text/name-sensitive keyword guards before accepting response
    启用自动重试: boolean; // Auto retry failed generation/parsing up to the built-in max attempts
    启用标签协议失败自动回炉: boolean; // Auto regenerate once more with explicit tag-fix guidance when protocol parsing fails
    禁用APK自动更新: boolean; // Disable automatic APK update checks and release-note popups; manual update remains available
    启用回合结束自动存档: boolean; // Auto save after each completed story turn
    启用正文后暂停后续步骤?: boolean; // 正文（含文章优化）完成后暂停变量/世界/规划/地图，等玩家确认正文后再一键继续；默认关闭（保持原有全自动体验）
    启用2_0剧情引擎?: boolean; // Enable 2.0 Causal Director Story Engine (default enabled when wired)
    /** 仅 V2 正文演出使用；只附加用户自定义文本，不改写原版固定提示词；缺失或留空不额外注入。 */
    导演提示词配置?: 导演提示词配置结构;
    启用情境交易插件?: boolean; // Enable bottom-left contextual trade plugin (default: true)
    启用战术交锋插件?: boolean; // Enable bottom-left transparent tactical clash plugin (default: true)
    启用回合提示音?: boolean; // Play a short notification sound when a turn completes (default: true)
    启用繁体模式: boolean; // Require AI-generated in-game text to use Traditional Chinese
    启用非流式输出: boolean; // Disable streaming output, use non-streaming request instead
    启用NSFW模式: boolean; // Gate NSFW prompt and heroine privacy UI
    启用男娘NSFW内容: boolean; // Gate femboy/male NSFW archive prompts, UI, and auto secret image generation
    启用NPC调试日志?: boolean; // 开启后输出 NPC 私密生图 / 社交规范化相关的调试日志；默认关闭，避免普通玩家被调试信息刷屏
    启用亲密边界机制: boolean; // Require consent, privacy, relationship thresholds, and character agency for intimacy
    启用饱腹口渴系统: boolean; // Toggle hunger/thirst prompt injection and UI visibility
    启用修炼体系: boolean; // Toggle cultivation/realm/kungfu prompt injection and related UI visibility
    启用修炼体系已手动设置?: boolean; // 玩家在设置页手动改过修炼开关；为 true 时题材包默认值不再覆盖（见 utils/modeCultivationDefault.ts）
    剧情风格: 剧情风格类型; // Story style injected as assistant context before COT
    NTL后宫档位: NTL后宫档位; // NTL-only tier selector
    启用酒馆预设模式: boolean; // Use SillyTavern preset prompt/order pipeline
    酒馆预设保留内置文风?: boolean; // Keep built-in white-sketch short-sentence style block under Tavern preset mode
    酒馆预设列表?: 酒馆预设条目结构[];
    当前酒馆预设ID?: string | null;
    酒馆提示词后处理?: 酒馆提示词后处理类型;
    酒馆角色卡描述?: string;
    酒馆预设?: 酒馆预设结构 | null;
    酒馆预设角色ID?: number | null;
    酒馆预设名称?: string;
    独立APIGPT模式?: {
        剧情回忆: boolean;
        记忆总结: boolean;
        文章优化: boolean;
        世界演变: boolean;
        变量生成: boolean;
        规划分析: boolean;
        小说拆分: boolean;
    };
    额外提示词: string; // Custom prompt injected at the end
    activeModuleExtraRules?: string; // Creative workshop module safety/usage rules, injected as system_rule
    游玩请求超时设置?: 游玩请求超时设置结构; // Main gameplay AI request timeout, in seconds
    性别比例自动演变?: boolean; // 是否允许世界演变自动更新世界性别比例，默认false；未设置时使用题材预设
     叙事平静值配置?: 叙事平静值配置结构; // Narrative blandness value config
     自动存档最大保留数?: number; // 自动存档保留数量上限，范围 5-50，默认 15
}

export interface 记忆配置结构 {
    短期记忆阈值: number; // 默认 30（短期 -> 中期）
    中期记忆阈值: number; // 默认 50（中期 -> 长期）
    重要角色关键记忆条数N: number; // 默认 20
    NPC记忆总结阈值: number; // 默认 20（NPC 记忆总结分段阈值）
    即时消息上传条数N: number; // 默认 10（按回合计数，用于即时 -> 短期滑动与 Script 上下文窗口）
    剧情回忆检索基础超时秒数: number; // 默认 25（首次基础超时）
    剧情回忆检索每10回合追加秒数: number; // 默认 6（每 10 回合追加超时，反映上下文增长）
    剧情回忆检索最大超时秒数: number; // 默认 180（动态追加的上限）
    短期转中期提示词: string; 
    中期转长期提示词: string;
    NPC记忆总结提示词: string;
}

export interface 记忆系统结构 {
    回忆档案: 回忆条目结构[]; // 结构化回忆索引（用于互动历史存档）
    即时记忆: string[]; // 近期回合逐条记忆（第0回合开场也写入）
    短期记忆: string[]; // 短期摘要记忆条目
    中期记忆: string[];
    长期记忆: string[];
}

export interface 回忆条目结构 {
    名称: string; // 例如：【回忆001】
    概括: string; // 对应短期记忆
    原文: string; // 对应即时记忆
    回合: number; // 顺序号
    记录时间: string; // YYYY:MM:DD:HH:MM
    时间戳: string; // YYYY:MM:DD:HH:MM
}

export type ThemePreset = 'day' | 'ink' | 'azure' | 'ember' | 'jade' | 'violet' | 'moon' | 'crimson' | 'sand';

export interface 聊天记录结构 {
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: number;
    gameTime?: string; // 结构化时间戳字符串
    inputTokens?: number; // 上传/输入token估算值
    responseDurationSec?: number; // 发送到完整回复结束耗时（秒）
    outputTokens?: number; // AI输出token估算值
    [key: string]: any; // Allow extensibility for structuredResponse etc.
}

// 群聊长记录的压缩摘要：按“听众集合”分别保存，只在记录变长时生成一次，之后复用。
export interface 群聊摘要条目 {
    群聊ID?: string; // 摘要是哪一个群聊的；写入/读取都按它定位，避免多群并存时挂错群
    听众键: string; // 听众 NPCId 排序去重后 join('|')，不同听众集合不能共用摘要
    覆盖到时间: number; // 这份摘要覆盖到哪一条消息的时间（含）
    内容: string; // 渲染好的摘要正文（事实清单 + 概述）
    生成时间: number;
    事实?: string[]; // 最近的具体事实（渲染进【要点】）
    早期事实?: string[]; // 超出最近清单的事实，降级保留（渲染进【早期约定】），不丢弃
    概述?: string;
    补充课?: boolean; // 是否为“中途加入者补课”摘要
    用量?: { promptTokens?: number; completionTokens?: number; totalTokens?: number; credit?: number };
}

// 「角色对话」侧聊暂存消息：独立模型扮演单个 NPC 的场外对话，
// 不进入聊天记录，仅在玩家下一次提交主行动时打包注入主剧情上下文。
export interface 场外对话消息结构 {
    role: 'player' | 'npc';
    npcId?: string; // 该条对话的目标 NPC 标识（id 优先，缺 id 时用姓名）；用于按角色隔离回放
    会话类型?: 'single' | 'group';
    群聊ID?: string;
    听众NPCIds?: string[]; // 群聊发言发生时实际能听见的人；新加入者不会补听旧消息
    听众?: string[];
    完成状态?: 'complete' | 'partial';
    群聊摘要?: 群聊摘要条目[]; // 长记录压缩结果，挂在被摘要的最后一条消息上，随存档一起复用
    发言人: string; // 玩家角色名 / NPC 姓名
    内容: string;
    时间: number; // 现实时间戳 Date.now()
}

export interface 场外交易记录结构 {
    id: string;
    对象类型: 'npc' | 'venue';
    对象名称: string;
    npcId?: string;
    地点: string;
    玩家支出物品: Array<{ 名称: string; 数量: number }>;
    玩家获得物品: Array<{ 名称: string; 数量: number }>;
    玩家支出金钱Base: number;
    玩家获得金钱Base: number;
    成交摘要: string;
    时间: number;
}

export interface 场外战果暂存结构 {
    id: string;
    对手姓名: string;
    己方阵容?: string[];
    敌方阵容?: string[];
    npcId?: string;
    模式: '切磋试探' | '生死交锋';
    结果: '胜出' | '逼退脱身' | '落败撤离' | '僵持罢手';
    回合数: number;
    主角伤势消耗描述: string;
    战果摘要: string;
    时间: number;
}

export interface 存档元数据结构 {
    schemaVersion?: number;
    已核对开局局外人物?: boolean;
    历史记录条数?: number;
    游戏回合数?: number;
    历史记录是否裁剪?: boolean;
    自动存档签名?: string;
    自动存档节点ID?: string;
    现实保存时间戳?: number;
    现实保存时间ISO?: string;
    存档哈希?: string;
    旧寄售迁移原档哈希?: string;
    对象存储哈希?: string;
    对象存储存档ID?: string;
    对象存储同步时间?: string;
    存档系列ID?: string;
    /** 每棵树开局时生成的全局唯一编码；同名角色多次开局也绝不复用。 */
    存档树ID?: string;
    存档父节点哈希?: string;
    存档根节点哈希?: string;
    存档分支输入?: string;
    存档谱系深度?: number;
    存档谱系版本?: number;
}

export interface 核心提示词快照结构 {
    世界观母本?: string;
    境界体系?: string;
}

export interface 存档结构 {
    id: number;
    类型: 'manual' | 'auto'; // Added Save Type
    时间戳: number;
    描述?: string; // Legacy field, no longer required by UI
    元数据?: 存档元数据结构;
    游戏初始时间?: string;
    角色数据: 角色数据结构;
    环境信息: 环境信息结构;
    历史记录: 聊天记录结构[];
    
    // Extended fields
    社交?: NPC结构[];
    世界?: 世界数据结构;
    战斗?: 战斗状态结构;
    玩家门派?: 详细门派结构;
    任务列表?: 任务结构[];
    约定列表?: 约定结构[];
    剧情?: 剧情系统结构;
    剧情规划?: 剧情规划结构;
    女主剧情规划?: 女主剧情规划结构;
    同人剧情规划?: 同人剧情规划结构;
    同人女主剧情规划?: 同人女主剧情规划结构;
    导演圣经?: DirectorWorldBible;
    上一回合导演圣经?: DirectorWorldBible;
    世界大事?: string[];
    场外交易暂存?: 场外交易记录结构[];
    场外战果暂存?: 场外战果暂存结构[];
    
    // New Settings in Save
    记忆系统?: 记忆系统结构;
    openingConfig?: OpeningConfig;
    游戏设置?: 游戏设置结构;
    记忆配置?: 记忆配置结构;
    视觉设置?: Partial<视觉设置结构>;
    场景图片档案?: 场景图片档案;
    核心提示词快照?: 核心提示词快照结构;
    角色锚点列表?: 角色锚点结构[];
    当前角色锚点ID?: string;
    拍卖行?: any;
    叙事平静值?: 叙事状态结构;
    场外对话?: 场外对话消息结构[];
}

export type PromptCategory = '核心设定' | '数值设定' | '难度设定' | '写作设定' | '自定义';

export interface 提示词结构 {
    id: string;
    标题: string;
    内容: string;
    类型: PromptCategory;
    启用: boolean;
    // 内置提示词上次同步时的内容指纹；内容仍与它一致说明玩家没改过，新版本可以直接升级。
    内置指纹?: string;
}

export interface 节日结构 {
    id: string;
    名称: string;
    月: number;
    日: number;
    描述: string;
    效果: string; // 如：鬼怪出现率增加
}

// ========== 多货币汇率系统（MCX）接口定义 ==========

export interface QualityTemplate {
    baseUnit: string;
    qualities: string[];
    qualityUpgradeRatio?: number;
    inMarket?: boolean;
    excludeFromValuation?: boolean;
}

export interface TransformDefinition {
    fromUnit: string;
    toUnit: string;
    ratio: number;
    process?: string;
}

export interface TransformBatchConfig {
    targetSystem: string;
    targetTemplate: string;
    autoMapQualities?: boolean;
    qualityMapping?: Record<string, string>;
    /** 目标品质模板（autoMapQualities 模式使用） */
    targetQualityTemplate?: QualityTemplate;
    /** 转化比率 */
    ratio?: number;
    /** 转化流程说明 */
    process?: string;
}

/** 货币单位定义（多货币汇率系统） */
export interface UnitDefinition {
    displayName: string;
    displayOrder: number;
    inMarket?: boolean;
    /** 是否排除估值（不可上市交易） */
    excludeFromValuation?: boolean;
    aliases?: string[];
    qualityUpgradeTo?: string;
    qualityUpgradeRatio?: number;
}

/** 展开后的体系配置（多货币汇率系统） */
export interface ExpandedSystemConfig {
    displayName: string;
    displayOrder: number;
    exchangeable?: boolean;
    units: Record<string, UnitDefinition>;
    qualityTemplate?: QualityTemplate;
    transforms?: TransformDefinition[];
    /** 批量转化配置：按品质模板自动映射到目标体系 */
    transformsTo?: TransformBatchConfig;
}

/** 完整展开的货币系统（多货币汇率系统） */
export interface ExpandedCurrencySystem {
    systems: Record<string, ExpandedSystemConfig>;
    transforms: TransformDefinition[];
    validatedPolicies?: ExchangeRatePolicies;
}

/** 汇率策略（多货币汇率系统） */
export interface ExchangeRatePolicy {
    fromUnit: string;
    toUnit: string;
    type: 'fixed' | 'range';
    fixedRate?: number;
    minRate?: number;
    maxRate?: number;
    defaultRate?: number;
    symmetric?: boolean;
    expireByLayer?: Record<string, number>;
    description?: string;
}

/** 汇率策略字典（多货币汇率系统） */
export interface ExchangeRatePolicies {
    [policyId: string]: ExchangeRatePolicy;
}
