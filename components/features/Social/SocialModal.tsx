
import { 去除展示引用括号, 解析装备引用展示名称 } from '../../../utils/displayText';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NPC结构 } from '../../../models/social';
import type { 香闺秘档部位类型 } from '../../../models/imageGeneration';
import { 构建NPC记忆展示结果 } from '../../../hooks/useGame/npcMemorySummary';
import { use图片资源回源预取 } from '../../../hooks/useImageAssetPrefetch';
import { 获取图片展示地址, 获取图片资源文本地址 } from '../../../utils/imageAssets';
import { 格式化月日 } from '../../../utils/characterVitals';
import type { OpeningConfig } from '../../../types';
import { 是否仅闻名NPC } from '../../../models/social';
import { OffscreenNpcProfile } from './OffscreenNpcProfile';
import { 获取题材界面文案, 获取题材资源文案 } from '../../../utils/resourceLabels';
import { IconBeads, IconHeart, IconMars, IconScroll, IconSparkles } from '../../ui/Icons';
import { NPC是否扶她, NPC是否男性或男娘 } from '../../../utils/npcGenderFlags';
import { 整理NPC简介文本 } from '../../../utils/npcBioText';
import { 取NPC稳定键 } from '../../../utils/npcNarrativeName';
import NpcRevealableName from './NpcRevealableName';
import { 识别组织题材风格 } from '../../../utils/sectLibrary';
import { 规范化修真境界文本 } from '../../../utils/realmDisplay';

interface Props {
    socialList: NPC结构[];
    cultivationSystemEnabled?: boolean;
    onClose: () => void;
    selectedNpcId?: string | null;
    onSelectedNpcIdChange?: (npcId: string | null) => void;
    playerName?: string; // Add playerName prop to check for first time taker
    nsfwEnabled?: boolean;
    femboyNsfwEnabled?: boolean;
    onToggleMajorRole?: (npcId: string, nextIsMajor: boolean) => void;
    onTogglePresence?: (npcId: string, nextIsPresent: boolean) => void;
    onDeleteNpc?: (npcId: string) => void;
    onLearnSkill?: (npc: NPC结构, skill: any) => void;
    onRecruitToSect?: (npc: NPC结构) => void;
    onStealFromNpc?: (npc: NPC结构, target?: string) => void;
    onRetryImage?: (npcId: string, options?: { 构图?: NPC重绘构图 }) => void;
    onUploadNpcImage?: (npcId: string, slot: NPC图片上传槽位, payload: { dataUrl: string; fileName?: string }) => Promise<unknown> | unknown;
    playerSect?: any;
    openingConfig?: OpeningConfig;
}

type NPC重绘构图 = '头像' | '半身' | '立绘';
type NPC图片上传槽位 = '头像' | '立绘' | '背景';

const NPC图片上传槽位选项: Array<{ value: NPC图片上传槽位; label: string; description: string }> = [
    { value: '头像', label: '头像', description: '用于名册头像与社交小图。' },
    { value: '立绘', label: '立绘', description: '用于角色详情与图册的完整立绘。' },
    { value: '背景', label: '背景', description: '用于社交详情的背景卷轴。' }
];

const NPC重绘构图选项: Array<{ value: NPC重绘构图; label: string; description: string }> = [
    { value: '头像', label: '头像', description: '用于名册头像和社交小图。' },
    { value: '半身', label: '半身', description: '用于详情卡片展示，上半身构图。' },
    { value: '立绘', label: '立绘', description: '用于角色详情和图册展示的完整立绘。' }
];

const 是女性角色 = (npc?: NPC结构 | null): boolean => String((npc as any)?.性别 || '').trim() === '女';
const 死亡状态正则 = /(死亡|已死|身亡|阵亡|战死|气绝|断气|毙命|殒命|已故)/;
export const NPC是否死亡 = (npc?: NPC结构 | null): boolean => {
    if (!npc) return false;
    const 当前血量 = Number((npc as any).当前血量);
    const 最大血量 = Number((npc as any).最大血量);
    if (Number.isFinite(当前血量) && 当前血量 <= 0 && Number.isFinite(最大血量) && 最大血量 > 0) return true;
    const statusText = [
        (npc as any).状态,
        (npc as any).生死状态,
        (npc as any).生命状态,
        (npc as any).死亡描述
    ].filter(Boolean).join(' ');
    return 死亡状态正则.test(statusText);
};

const 计算社交排序权重 = (npc: NPC结构): number => {
    if ((npc as any)?.是否主要角色 === true) return 0;
    if ((npc as any)?.是否在场 === true) return 1;
    return 2;
};

const SocialModal: React.FC<Props> = ({
    socialList,
    cultivationSystemEnabled = true,
    onClose,
    selectedNpcId,
    onSelectedNpcIdChange,
    playerName = "少侠",
    nsfwEnabled = false,
    femboyNsfwEnabled = true,
    onToggleMajorRole,
    onTogglePresence,
    onDeleteNpc,
    onLearnSkill,
    onRecruitToSect,
    onStealFromNpc,
    onRetryImage,
    onUploadNpcImage,
    playerSect,
    openingConfig
}) => {
    const sortedSocialList = React.useMemo(() => (
        [...socialList].sort((a, b) => {
            const weightDiff = 计算社交排序权重(a) - 计算社交排序权重(b);
            if (weightDiff !== 0) return weightDiff;
            return socialList.indexOf(a) - socialList.indexOf(b);
        })
    ), [socialList]);
    const 显示境界 = cultivationSystemEnabled !== false;
    const 获取NPC稳定ID = React.useCallback((npc: any, index = 0): string => (
        String(npc?.id || npc?.ID || npc?.姓名 || `npc-${index}`).trim()
    ), []);
    const [selectedId, setSelectedId] = useState<string | null>(
        sortedSocialList.length > 0 ? 获取NPC稳定ID(sortedSocialList[0], 0) : null
    );
    const [activeDetailTab, setActiveDetailTab] = useState<'general' | 'appearance' | 'secret' | 'debug'>('general');
    const [香闺展示模式, set香闺展示模式] = useState<Record<string, 'text' | 'image'>>({});
    const [showFullBackground, setShowFullBackground] = useState(false);
    const [剧透真实名集合, set剧透真实名集合] = useState<Set<string>>(() => new Set());
    const 切换真实名揭示 = (npcId: string) => {
        set剧透真实名集合((prev) => {
            const next = new Set(prev);
            if (next.has(npcId)) next.delete(npcId); else next.add(npcId);
            return next;
        });
    };
    const [imageViewer, setImageViewer] = useState<{ src: string; alt: string } | null>(null);
    const [imageViewerZoom, setImageViewerZoom] = useState(1);
    const [imageRetryTarget, setImageRetryTarget] = useState<NPC结构 | null>(null);
    const [imageUploadTarget, setImageUploadTarget] = useState<NPC结构 | null>(null);
    const [uploadingNpcImage, setUploadingNpcImage] = useState(false);
    const [uploadNotice, setUploadNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
    const uploadInputRef = React.useRef<HTMLInputElement | null>(null);
    const pendingUploadRef = React.useRef<{ npcId: string; slot: NPC图片上传槽位 } | null>(null);
    const [stealTargets, setStealTargets] = useState<Record<string, string>>({});
    const 资源文案 = 获取题材资源文案(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile);
    const 界面文案 = 获取题材界面文案(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile);
    const 组织名称 = String(playerSect?.名称 || '').trim();
    const 组织题材风格 = 识别组织题材风格(playerSect as any, openingConfig);
    const 当前组织为末世营地 = 组织题材风格 === 'apocalypse';
    const 当前组织为无限流 = 组织题材风格 === 'infinite';
    const 格式化关系状态 = React.useCallback((value?: string) => {
        const text = String(value || '').trim() || '萍水相逢';
        if (当前组织为末世营地) return text.replace(/同门/g, '同伴').replace(/门派成员/g, '营地成员');
        if (当前组织为无限流) return text.replace(/同门/g, '轮回者').replace(/门派成员/g, '小队成员').replace(/宗门成员/g, '轮回者');
        return text;
    }, [当前组织为末世营地, 当前组织为无限流]);
    const NPC已属当前组织 = React.useCallback((npc: any): boolean => {
        if (!npc || !组织名称 || ['none', '无', '无门无派', '未加入', '散人'].includes(组织名称)) return false;
        const text = [
            npc?.身份,
            npc?.关系,
            npc?.关系状态,
            npc?.简介,
            npc?.记忆,
            npc?.当前任务,
            npc?.位置路径,
            npc?.所属组织,
            npc?.所属门派,
            npc?.所属营地
        ].filter(Boolean).join(' ');
        if (npc?.是否队友 === true) return true;
        if (text.includes(组织名称)) return true;
        if (当前组织为末世营地) return /同营|营地成员|营地队友|队伍成员|同队|同伴|同事/u.test(text);
        if (当前组织为无限流) return /轮回者|小队成员|队友|同队|轮回队友|队伍成员/u.test(text);
        return /同门|门派成员|宗门成员|同宗|同派/u.test(text);
    }, [组织名称, 当前组织为末世营地, 当前组织为无限流]);

    useEffect(() => {
        if (sortedSocialList.length === 0) {
            setSelectedId(null);
            return;
        }
        if (!selectedId || !sortedSocialList.some((item, index) => 获取NPC稳定ID(item, index) === selectedId)) {
            setSelectedId(获取NPC稳定ID(sortedSocialList[0], 0));
        }
    }, [selectedId, sortedSocialList, 获取NPC稳定ID]);

    useEffect(() => {
        if (!selectedNpcId) return;
        const matched = sortedSocialList.find((item, index) => 获取NPC稳定ID(item, index) === selectedNpcId || item?.姓名 === selectedNpcId);
        if (!matched) return;
        const matchedIndex = sortedSocialList.indexOf(matched);
        setSelectedId(获取NPC稳定ID(matched, matchedIndex));
    }, [selectedNpcId, sortedSocialList, 获取NPC稳定ID]);

    useEffect(() => {
        setShowFullBackground(false);
        setImageViewer(null);
        setImageViewerZoom(1);
        setActiveDetailTab('general');
    }, [selectedId]);

    const currentNPC = sortedSocialList.find((n, index) => 获取NPC稳定ID(n, index) === selectedId) || sortedSocialList[0];
    const adjacentNPCs = React.useMemo(() => {
        if (!currentNPC) return [] as typeof sortedSocialList;
        const currentIndex = sortedSocialList.findIndex((npc, index) => 获取NPC稳定ID(npc, index) === selectedId);
        if (currentIndex < 0) return [currentNPC];
        return sortedSocialList.filter((_, index) => Math.abs(index - currentIndex) <= 1);
    }, [currentNPC, sortedSocialList, selectedId, 获取NPC稳定ID]);
    use图片资源回源预取(currentNPC, adjacentNPCs);
    const 当前记忆展示 = React.useMemo(
        () => currentNPC ? 构建NPC记忆展示结果(currentNPC.总结记忆, currentNPC.记忆) : { 总结记忆: [], 记忆: [], 原始总数: 0 },
        [currentNPC]
    );
    const 当前角色是女性 = 是女性角色(currentNPC);
    const 当前角色是扶她 = NPC是否扶她(currentNPC);
    const 当前角色是男性 = NPC是否男性或男娘(currentNPC);
    const 当前角色已死亡 = NPC是否死亡(currentNPC);
    const 展示女性扩展 = 当前角色是女性 && !当前角色是扶她 && Boolean(currentNPC?.是否主要角色);
    const 展示女性私密档案 = 展示女性扩展 && nsfwEnabled;
    const 展示男性私密档案 = 当前角色是男性 && Boolean(currentNPC?.是否主要角色) && nsfwEnabled && femboyNsfwEnabled;
    const 可用详情选项卡 = React.useMemo(() => {
        const tabs: Array<{ key: 'general' | 'appearance' | 'secret' | 'debug'; label: string; tone: 'gold' | 'pink' | 'sky' | 'debug' }> = [
            { key: 'general', label: '通用档案', tone: 'gold' }
        ];
        if (展示女性扩展) {
            tabs.push({ key: 'appearance', label: '绝世容颜', tone: 'pink' });
        }
        if (展示女性私密档案 || 展示男性私密档案) {
            tabs.push({
                key: 'secret',
                label: 展示女性私密档案 ? '香闺密档' : '男性秘档',
                tone: 展示女性私密档案 ? 'pink' : 'sky'
            });
        }
        tabs.push({ key: 'debug', label: '私密图调试', tone: 'debug' });
        return tabs;
    }, [展示女性扩展, 展示女性私密档案, 展示男性私密档案]);
    const 当前详情选项卡 = 可用详情选项卡.some((tab) => tab.key === activeDetailTab)
        ? activeDetailTab
        : 'general';

    // [DEBUG] 私密部位图片调试日志
    useEffect(() => {
        if (!currentNPC) return;
        const npcName = currentNPC?.姓名 || 'unknown';
        const archive = (currentNPC as any)?.图片档案;
        const secretArchive = archive?.香闺秘档部位档案;
        const history = archive?.生图历史;
        console.group(`[私密图调试] NPC: ${npcName}`);
        console.log('条件状态:', {
            nsfwEnabled,
            femboyNsfwEnabled,
            当前角色是女性,
            当前角色是男性,
            当前角色是扶她,
            是否主要角色: currentNPC?.是否主要角色,
            展示女性扩展,
            展示女性私密档案,
            展示男性私密档案,
            性别: currentNPC?.性别,
        });
        console.log('图片档案:', archive ? '存在' : '不存在');
        console.log('香闺秘档部位档案:', secretArchive || '不存在');
        if (secretArchive) {
            const parts: 香闺秘档部位类型[] = ['胸部', '小穴', '屁穴', '肉棒'];
            for (const part of parts) {
                const entry = secretArchive[part];
                if (entry) {
                    console.log(`  [${part}]:`, {
                        状态: entry?.状态,
                        图片URL: entry?.图片URL ? entry.图片URL.slice(0, 80) + '...' : '空',
                        本地路径: entry?.本地路径 || '空',
                        构图: entry?.构图,
                        获取图片展示地址: 获取图片展示地址(entry) || '空',
                    });
                } else {
                    console.log(`  [${part}]: 无记录`);
                }
            }
        }
        if (Array.isArray(history) && history.length > 0) {
            const secretHistory = history.filter((h: any) => ['部位特写', '胸部', '小穴', '屁穴', '肉棒'].includes(h?.构图) || ['胸部', '小穴', '屁穴', '肉棒'].includes(h?.部位));
            console.log(`生图历史(私密相关): ${secretHistory.length} 条`);
            for (const h of secretHistory) {
                console.log(`  [${h?.部位 || h?.构图}]:`, { 状态: h?.状态, 图片URL: h?.图片URL ? h.图片URL.slice(0, 60) + '...' : '空', 获取图片展示地址: 获取图片展示地址(h) || '空' });
            }
        } else {
            console.log('生图历史: 空或不存在');
        }
        console.groupEnd();
    }, [currentNPC?.id, nsfwEnabled, femboyNsfwEnabled]);
    const 取首个非空文本 = (...values: unknown[]): string => {
        for (const value of values) {
            if (typeof value !== 'string') continue;
            const text = value.trim();
            if (!text) continue;
            const normalized = text.replace(/\s+/g, '');
            if (/^(未知|不详|暂无|暂无记录|未记录|待补充|待完善|未提供|未填写|\?+|n\/a)$/i.test(normalized)) continue;
            return text;
        }
        return '';
    };
    const 格式化生日 = (value: string): string => 格式化月日(value);
    const 读取外貌 = (npc: NPC结构): string => 取首个非空文本(
        (npc as any).外貌描写,
        (npc as any).外貌,
        (npc as any).档案?.外貌要点,
        (npc as any).档案?.外貌描写
    );
    const 读取身材 = (npc: NPC结构): string => 取首个非空文本(
        (npc as any).身材描写,
        (npc as any).身材,
        (npc as any).档案?.身材要点,
        (npc as any).档案?.身材描写
    );
    const 读取衣着 = (npc: NPC结构): string => 取首个非空文本(
        (npc as any).衣着风格,
        (npc as any).衣着,
        (npc as any).档案?.衣着风格,
        (npc as any).档案?.衣着要点
    );
    const 读取生日 = (npc: NPC结构): string => 格式化生日(取首个非空文本(
        (npc as any).生日,
        (npc as any).出生日期,
        (npc as any).档案?.生日
    ));
    const 读取对主角称呼 = (npc: NPC结构): string => 取首个非空文本(
        (npc as any).对主角称呼,
        (npc as any).档案?.对主角称呼
    );
    const 清理名器描述标签 = (value: string): string => {
        const text = 取首个非空文本(value);
        if (!text) return '';
        return text
            .replace(/^[\s"'""''【】\[\]（）()]*[^：:]{1,18}[：:]\s*/u, '')
            .replace(/(?:胸部|小穴|屁穴|肉棒)?\s*(?:拥有|带有|具备)?\s*[""']?[^，。；;：:]{1,18}[""']?\s*名器标签[，。；;]?\s*/gu, '')
            .replace(/名器标签[：:]\s*[^，。；;]+[，。；;]?\s*/gu, '')
            .trim();
    };
    const 读取胸部描述 = (npc: NPC结构): string => 清理名器描述标签(取首个非空文本((npc as any).胸部描述));
    const 读取小穴描述 = (npc: NPC结构): string => 清理名器描述标签(取首个非空文本((npc as any).小穴描述));
    const 读取屁穴描述 = (npc: NPC结构): string => 清理名器描述标签(取首个非空文本((npc as any).屁穴描述));
    const 读取肉棒描述 = (npc: NPC结构): string => 清理名器描述标签(取首个非空文本((npc as any).肉棒描述));
    const 读取男娘设定 = (npc: NPC结构): string => {
        return 取首个非空文本((npc as any).男娘设定);
    };
    const 读取扶她设定 = (npc: NPC结构): string => {
        return 取首个非空文本((npc as any).扶她设定);
    };
    const 清理私密占位 = (value: string): string => {
        const text = 取首个非空文本(value);
        return /^(未知|不详|待定|待开发|暂无记录|无)$/u.test(text) ? '' : text;
    };
    const 读取性癖 = (npc: NPC结构): string => 清理私密占位(取首个非空文本(
        (npc as any).性癖
    ));
    const 读取敏感点 = (npc: NPC结构): string => 清理私密占位(取首个非空文本((npc as any).敏感点));
    const 读取名器档案 = (npc: NPC结构): Array<{ 部位: string; 名称: string; 品质: string; 稳定描述: string; 标签: string[] }> => {
        const source = Array.isArray((npc as any)?.名器档案) ? (npc as any).名器档案 : [];
        return source
            .map((item: any) => ({
                部位: typeof item?.部位 === 'string' ? item.部位.trim() : '',
                名称: typeof item?.名称 === 'string' ? item.名称.trim() : '',
                品质: typeof item?.品质 === 'string' ? item.品质.trim() : '',
                稳定描述: typeof item?.稳定描述 === 'string' ? item.稳定描述.trim() : '',
                标签: Array.from(new Set([
                    typeof item?.名称 === 'string' ? item.名称.trim() : '',
                    ...(Array.isArray(item?.效果?.标签)
                        ? item.效果.标签.map((tag: unknown) => typeof tag === 'string' ? tag.trim() : '').filter(Boolean)
                        : [])
                ].filter(Boolean))).slice(0, 4)
            }))
            .filter((item) => item.部位 && item.名称);
    };
    const 读取香闺秘档图片结果 = (npc: NPC结构, part: 香闺秘档部位类型) => {
        const archive = (npc as any)?.图片档案?.香闺秘档部位档案;
        const source = archive?.[part];
        const sourceDisplayUrl = source && typeof source === 'object' ? 获取图片展示地址(source) : '';
        // [显示端调试] 记录读取时的完整状态
        if (!archive) {
            console.log(`[香闺秘档调试] 显示端: ${npc?.姓名 || '?'} 无部位档案`, {
                hasImageArchive: Boolean((npc as any)?.图片档案),
                archiveKeys: (npc as any)?.图片档案 ? Object.keys((npc as any).图片档案) : [],
                historyCount: Array.isArray((npc as any)?.图片档案?.生图历史) ? (npc as any).图片档案.生图历史.length : 0
            });
        } else if (!source) {
            console.log(`[香闺秘档调试] 显示端: ${npc?.姓名 || '?'} 的 ${part} 无记录`, {
                availableParts: Object.keys(archive),
                allParts: ['胸部', '小穴', '屁穴', '肉棒'].map(p => ({
                    part: p,
                    exists: Boolean(archive[p]),
                    status: archive[p]?.状态,
                    hasUrl: Boolean(archive[p]?.图片URL || archive[p]?.本地路径)
                }))
            });
        } else if (source && !sourceDisplayUrl) {
            console.warn(`[香闺秘档调试] 显示端: ${npc?.姓名 || '?'} 的 ${part} 有档案但无法展示`, {
                hasLocalPath: Boolean(source?.本地路径),
                localPathPrefix: typeof source?.本地路径 === 'string' ? source.本地路径.slice(0, 60) : '',
                hasImageUrl: Boolean(source?.图片URL),
                imageUrlPrefix: typeof source?.图片URL === 'string' ? source.图片URL.slice(0, 60) : '',
                状态: source?.状态,
                id: source?.id
            });
        }
        if (source && sourceDisplayUrl) return source;
        const history = Array.isArray((npc as any)?.图片档案?.生图历史) ? (npc as any).图片档案.生图历史 : [];
        // 优先从历史中查找可展示的成功记录
        const match = history
            .filter((item: any) => item?.部位 === part && item?.状态 !== 'failed' && item?.状态 !== 'pending' && 获取图片展示地址(item))
            .sort((a: any, b: any) => Number(b?.生成时间 || 0) - Number(a?.生成时间 || 0))[0];
        if (match) return match;
        // 没有可展示记录时，返回当前部位档案或最近的 failed 记录，让 UI 能正确显示失败状态
        if (source?.状态 === 'failed' || source?.状态 === 'pending') return source;
        const latestFailedOrPending = history
            .filter((item: any) => item?.部位 === part && (item?.状态 === 'failed' || item?.状态 === 'pending'))
            .sort((a: any, b: any) => Number(b?.生成时间 || 0) - Number(a?.生成时间 || 0))[0];
        if (latestFailedOrPending) return latestFailedOrPending;
        return undefined;
    };
    const 读取关系网 = (npc: NPC结构): Array<{ 对象姓名: string; 关系: string; 备注?: string }> => {
        if (!Array.isArray(npc?.关系网变量)) return [];
        return npc.关系网变量
            .map((item: any) => ({
                对象姓名: typeof item?.对象姓名 === 'string' ? item.对象姓名.trim() : '',
                关系: typeof item?.关系 === 'string' ? item.关系.trim() : '',
                备注: typeof item?.备注 === 'string' ? item.备注.trim() : undefined
            }))
            .filter(item => item.对象姓名 && item.关系);
    };
    const 读取当前子宫档案 = (npc: NPC结构) => {
        const source = (npc as any)?.子宫;
        if (!source || typeof source !== 'object' || Array.isArray(source)) return undefined;
        const 内射记录 = Array.isArray((source as any)?.内射记录)
            ? (source as any).内射记录.map((rec: any) => ({
                日期: typeof rec?.日期 === 'string' ? rec.日期 : '未知时间',
                描述: typeof rec?.描述 === 'string' ? rec.描述 : '',
                怀孕判定日: typeof rec?.怀孕判定日 === 'string' ? rec.怀孕判定日 : '未知时间'
            }))
            : [];
        return {
            状态: typeof (source as any)?.状态 === 'string' ? (source as any).状态 : '未知',
            宫口状态: typeof (source as any)?.宫口状态 === 'string' ? (source as any).宫口状态 : '紧闭',
            内射记录
        };
    };
    const 读取NPC背包 = (npc: NPC结构): Array<{ 名称: string; 类型?: string; 数量?: number }> => (
        Array.isArray((npc as any)?.背包) ? (npc as any).背包 : []
    ).map((item: any) => (
        typeof item === 'string'
            ? { 名称: item.trim(), 类型: '杂物', 数量: 1 }
            : { 名称: item?.名称 || '未命名物品', 类型: item?.类型 || '杂物', 数量: Number(item?.数量 || item?.堆叠数量 || 1) }
    )).filter((item) => item.名称);
    const 读取NPC状态 = (npc: NPC结构, key: 'BUFF' | 'DEBUFF') => (
        Array.isArray((npc as any)?.[key]) ? (npc as any)[key] : []
    ).filter((item: any) => item && typeof item === 'object');
    const 读取NPC技艺 = (npc: NPC结构) => (
        Array.isArray((npc as any)?.技艺) ? (npc as any).技艺 : []
    ).filter((item: any) => item && typeof item === 'object');
    const 可请求学艺 = (skill: any): boolean => Number.isFinite(Number(skill?.熟练度));
    const 构建偷窃目标列表 = (npc: NPC结构): string[] => {
        const bagTargets = 读取NPC背包(npc).map((item) => item.名称).filter(Boolean).slice(0, 8);
        return Array.from(new Set([
            '随机随身物品',
            '钱袋/灵石袋',
            ...bagTargets,
            '贴身信物',
            '内衣/贴身衣物',
            '自定义目标'
        ]));
    };
    const 读取偷窃目标 = (npc: NPC结构): string => {
        const npcKey = String(npc?.id || (npc as any)?.ID || npc?.姓名 || 'npc');
        return stealTargets[npcKey] || '随机随身物品';
    };
    const 写入偷窃目标 = (npc: NPC结构, target: string) => {
        const npcKey = String(npc?.id || (npc as any)?.ID || npc?.姓名 || 'npc');
        if (target === '自定义目标') {
            const custom = window.prompt(`想从「${npc.姓名 || '目标'}」身上偷什么？`, '内衣/贴身衣物');
            setStealTargets(prev => ({ ...prev, [npcKey]: (custom || '随机随身物品').trim() || '随机随身物品' }));
            return;
        }
        setStealTargets(prev => ({ ...prev, [npcKey]: target }));
    };
    const 当前关系网 = currentNPC ? 读取关系网(currentNPC) : [];
    // 关系驱动面板：女性主要角色按原逻辑展示；任何角色只要带关系网变量数据也展示，
    // 避免 AI 已写入关系网变量的新角色因未标"主要角色"而整栏不可见。
    const 展示关系驱动面板 = 展示女性扩展 || 当前关系网.length > 0;
    const 当前子宫档案 = currentNPC ? 读取当前子宫档案(currentNPC) : undefined;
    const 读取失贞档案 = (npc: NPC结构) => {
        const source = (npc as any)?.失贞档案;
        if (source && typeof source === 'object' && !Array.isArray(source)) {
            return {
                是否失贞: Boolean(source.是否失贞),
                第一次对象: 取首个非空文本(source.第一次对象),
                第一次时间: 取首个非空文本(source.第一次时间),
                第一次描述: 取首个非空文本(source.第一次描述)
            };
        }
        if ((npc as any).是否处女 === false || (npc as any).初夜夺取者 || (npc as any).初夜时间 || (npc as any).初夜描述) {
            return {
                是否失贞: (npc as any).是否处女 === false,
                第一次对象: 取首个非空文本((npc as any).初夜夺取者),
                第一次时间: 取首个非空文本((npc as any).初夜时间),
                第一次描述: 取首个非空文本((npc as any).初夜描述)
            };
        }
        return undefined;
    };
    const 读取首次亲密记录 = (npc: NPC结构) => (
        Array.isArray((npc as any)?.首次亲密记录) ? (npc as any).首次亲密记录 : []
    ).map((record: any) => ({
        类型: 取首个非空文本(record?.类型),
        是否已发生: Boolean(record?.是否已发生),
        第一次对象: 取首个非空文本(record?.第一次对象),
        第一次时间: 取首个非空文本(record?.第一次时间),
        第一次描述: 取首个非空文本(record?.第一次描述)
    })).filter((record: any) => record.类型);
    const 当前失贞档案 = currentNPC ? 读取失贞档案(currentNPC) : undefined;
    const 亲密行为类型显示顺序 = ['阴道交', '肛交', '口交', '乳交', '手交', '足交', '股交'];
    const 当前首次亲密记录 = currentNPC ? (() => {
        const records = 读取首次亲密记录(currentNPC);
        const byType = new Map(records.map((record: any) => [record.类型, record]));
        if (当前失贞档案?.是否失贞 && !byType.has('阴道交') && !当前角色是男性) {
            byType.set('阴道交', {
                类型: '阴道交',
                是否已发生: true,
                第一次对象: 当前失贞档案.第一次对象,
                第一次时间: 当前失贞档案.第一次时间,
                第一次描述: 当前失贞档案.第一次描述
            });
        }
        return 亲密行为类型显示顺序.map((type) => byType.get(type) || { 类型: type, 是否已发生: false });
    })() : [];
    const 切换重要角色状态 = (npc: NPC结构) => {
        if (!onToggleMajorRole) return;
        onToggleMajorRole(String(npc.id || (npc as any).ID || npc.姓名), !Boolean(npc.是否主要角色));
    };
    const 切换在场状态 = (npc: NPC结构) => {
        if (!onTogglePresence || NPC是否死亡(npc)) return;
        onTogglePresence(String(npc.id || (npc as any).ID || npc.姓名), !Boolean(npc.是否在场));
    };
    const 删除角色 = (npc: NPC结构) => {
        if (!onDeleteNpc) return;
        if (npc.是否主要角色) return;
        const confirmed = window.confirm(`确认删除角色「${npc.姓名}」？此操作不可撤销。`);
        if (!confirmed) return;
        onDeleteNpc(String(npc.id || (npc as any).ID || npc.姓名));
    };
    const 获取NPC图片历史 = (npc: any) => {
        if (!npc) return [];
        const archive = npc?.图片档案;
        const history = Array.isArray(archive?.生图历史)
            ? archive.生图历史.filter((item: any) => item && typeof item === 'object')
            : [];
        const recent = archive?.最近生图结果 && typeof archive.最近生图结果 === 'object'
            ? archive.最近生图结果
            : (npc?.最近生图结果 && typeof npc.最近生图结果 === 'object' ? npc.最近生图结果 : undefined);
        const merged = recent ? [recent, ...history] : history;
        return merged
            .filter((item: any, index: number, list: any[]) => {
                const itemId = typeof item?.id === 'string' ? item.id : '';
                return !itemId || list.findIndex((candidate: any) => candidate?.id === itemId) === index;
            })
            .sort((a: any, b: any) => (b?.生成时间 || 0) - (a?.生成时间 || 0));
    };

    const 提取符合条件图片记录 = (
        npc: any,
        predicate: (item: any) => boolean,
        selectedImageId?: string
    ) => {
        const history = 获取NPC图片历史(npc);
        const normalizedSelectedId = typeof selectedImageId === 'string' ? selectedImageId.trim() : '';
        if (normalizedSelectedId) {
            const selected = history.find((item: any) => (
                item?.id === normalizedSelectedId
                && item?.状态 === 'success'
                && 获取图片展示地址(item)
                && predicate(item)
            ));
            if (selected) return selected;
        }
        return history.find((item: any) => item?.状态 === 'success' && 获取图片展示地址(item) && predicate(item));
    };

    const 提取头像图片地址 = (npc: any) => 获取图片展示地址(提取符合条件图片记录(
        npc,
        (item) => item?.构图 === '头像',
        npc?.图片档案?.已选头像图片ID
    ));
    const 提取立绘图片地址 = (npc: any) => {
        const fromArchive = 获取图片展示地址(提取符合条件图片记录(
            npc,
            (item) => (item?.构图 === '立绘' || item?.构图 === '半身') && item?.图片用途 !== '背景',
            npc?.图片档案?.已选立绘图片ID
        ));
        return fromArchive || 获取图片资源文本地址(npc?.立绘图片URL);
    };
    const 提取背景图片地址 = (npc: any) => 获取图片展示地址(提取符合条件图片记录(
        npc,
        (item) => item?.构图 !== '部位特写',
        npc?.图片档案?.已选背景图片ID
    ));

    const 当前头像 = 提取头像图片地址(currentNPC);
    const 当前立绘 = 提取立绘图片地址(currentNPC);
    const 当前详情主图 = 当前头像 || 当前立绘;
    const 当前背景 = 提取背景图片地址(currentNPC) || 当前立绘 || 当前头像;
    const 打开图片查看器 = (src?: string, alt?: string) => {
        const normalizedSrc = typeof src === 'string' ? src.trim() : '';
        if (!normalizedSrc) return;
        setImageViewerZoom(1);
        setImageViewer({ src: normalizedSrc, alt: (alt || '图片预览').trim() || '图片预览' });
    };
    const 关闭图片查看器 = () => {
        setImageViewer(null);
        setImageViewerZoom(1);
    };
    const 打开重绘选择 = (npc?: NPC结构 | null) => {
        if (!npc || !onRetryImage) return;
        setImageRetryTarget(npc);
    };
    const 提交重绘选择 = (构图: NPC重绘构图) => {
        if (!imageRetryTarget || !onRetryImage) return;
        onRetryImage(imageRetryTarget.id, { 构图 });
        setImageRetryTarget(null);
    };
    const 打开上传选择 = (npc?: NPC结构 | null) => {
        if (!npc || !onUploadNpcImage) return;
        setUploadNotice(null);
        setImageUploadTarget(npc);
    };
    const 提交上传槽位 = (slot: NPC图片上传槽位) => {
        if (!imageUploadTarget?.id) return;
        pendingUploadRef.current = { npcId: imageUploadTarget.id, slot };
        setImageUploadTarget(null);
        uploadInputRef.current?.click();
    };
    const 处理上传文件 = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        const pending = pendingUploadRef.current;
        pendingUploadRef.current = null;
        if (!file || !pending || !onUploadNpcImage) return;
        if (!file.type.startsWith('image/')) {
            setUploadNotice({ type: 'error', text: '请选择图片文件。' });
            return;
        }
        setUploadingNpcImage(true);
        const reader = new FileReader();
        reader.onload = async () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!dataUrl) {
                setUploadingNpcImage(false);
                setUploadNotice({ type: 'error', text: '读取图片失败，请重试。' });
                return;
            }
            try {
                await onUploadNpcImage(pending.npcId, pending.slot, { dataUrl, fileName: file.name });
                setUploadNotice({ type: 'ok', text: `已上传${pending.slot}图片。` });
            } catch (uploadError: any) {
                setUploadNotice({ type: 'error', text: uploadError?.message || '上传失败，请重试。' });
            } finally {
                setUploadingNpcImage(false);
            }
        };
        reader.onerror = () => {
            setUploadingNpcImage(false);
            setUploadNotice({ type: 'error', text: '读取图片失败，请重试。' });
        };
        reader.readAsDataURL(file);
    };
    const 调整图片缩放 = (delta: number) => {
        setImageViewerZoom((prev) => Math.min(3, Math.max(0.5, Number((prev + delta).toFixed(2)))));
    };

    useEffect(() => {
        if (!uploadNotice) return;
        const timer = window.setTimeout(() => setUploadNotice(null), 3500);
        return () => window.clearTimeout(timer);
    }, [uploadNotice]);

    useEffect(() => {
        if (!imageViewer) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                关闭图片查看器();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [imageViewer]);

    const 香闺部位列表: Array<{ key: 香闺秘档部位类型; label: string; text: string }> = currentNPC
        ? (当前角色是扶她
            ? [
                { key: '胸部', label: '胸部描述', text: 读取胸部描述(currentNPC) || '暂无记录' },
                { key: '小穴', label: '小穴描述', text: 读取小穴描述(currentNPC) || '暂无记录' },
                { key: '屁穴', label: '屁穴描述', text: 读取屁穴描述(currentNPC) || '暂无记录' },
                { key: '肉棒', label: '肉棒描述', text: 读取肉棒描述(currentNPC) || '暂无记录' }
            ]
            : 当前角色是男性
            ? [
                { key: '肉棒', label: '肉棒描述', text: 读取肉棒描述(currentNPC) || '暂无记录' },
                { key: '屁穴', label: '屁穴描述', text: 读取屁穴描述(currentNPC) || '暂无记录' }
            ]
            : [
                { key: '胸部', label: '胸部描述', text: 读取胸部描述(currentNPC) || '暂无记录' },
                { key: '小穴', label: '小穴描述', text: 读取小穴描述(currentNPC) || '暂无记录' },
                { key: '屁穴', label: '屁穴描述', text: 读取屁穴描述(currentNPC) || '暂无记录' }
            ])
        : [];
    const 当前名器档案 = currentNPC ? 读取名器档案(currentNPC) : [];
    const 读取部位名器档案 = (part: string) => 当前名器档案.find((item) => item.部位 === part);
    const 名器标签框: React.FC<{ part: string }> = ({ part }) => {
        const archive = 读取部位名器档案(part);
        if (!archive) return null;
        const isNone = archive.品质 === '无' || archive.名称 === '无名器' || archive.名称 === '无对应名器';
        return (
            <div className={`mb-2 rounded border p-2 ${isNone ? 'border-white/10 bg-black/30' : 'border-fuchsia-800/35 bg-fuchsia-950/15'}`}>
                <div className="flex flex-wrap items-center gap-1.5 leading-none">
                    <span className={`text-[9px] font-bold tracking-[0.16em] ${isNone ? 'text-gray-500' : 'text-fuchsia-300'}`}>名器</span>
                    <span className={`text-[11px] font-bold ${isNone ? 'text-gray-400' : 'text-fuchsia-100'}`}>{archive.名称 || '无名器'}</span>
                    <span className={`rounded border px-1.5 py-0.5 text-[8px] leading-none ${isNone ? 'border-gray-700 text-gray-500' : 'border-wuxia-gold/40 text-wuxia-gold'}`}>{archive.品质 || '未定'}</span>
                </div>
            </div>
        );
    };
    const 生成香闺部位键 = (npcId: string, part: 香闺秘档部位类型) => `${npcId}_${part}`;

    // Helper for Privacy Tags
    const PrivateTag: React.FC<{ label: string; value?: string; color?: string }> = ({ label, value, color = "text-pink-300" }) => (
        <div className="social-private-tag flex flex-col bg-black/40 border border-gray-800 p-2 rounded relative group hover:border-pink-500/50 transition-colors">
            <span className="social-private-label text-[9px] text-gray-500 uppercase tracking-widest mb-1">{label}</span>
            <span className={`social-private-value font-serif text-sm ${color} drop-shadow-sm`}>{value || "???"}</span>
        </div>
    );
    const 首次亲密档案框: React.FC = () => {
        if (!当前失贞档案 && 当前首次亲密记录.length <= 0) return null;
        // 用命名分组 group/dtl：父级香闺秘档大卡片带通用 group 类，若用普通 group-hover，
        // 悬停卡片任意位置都会同时弹出所有“详情”悬浮框（玩家反馈的识别范围过大问题）。
        const 详情提示 = (text?: string, alignRight?: boolean) => {
            const value = typeof text === 'string' ? text.trim() : '';
            if (!value) return null;
            return (
                <span className="group/dtl relative inline-flex">
                    <span className="cursor-help rounded border border-pink-500/30 px-1.5 py-0.5 text-[9px] text-pink-200/80">详情</span>
                    <span
                        className={`pointer-events-none absolute top-full z-[100] mt-1 hidden w-72 max-w-[calc(100vw-2rem)] rounded border border-pink-800/50 bg-black/95 p-2 text-[11px] leading-relaxed text-pink-100 shadow-xl group-hover/dtl:block ${alignRight ? 'right-0' : 'left-0'}`}
                    >
                        {value}
                    </span>
                </span>
            );
        };
        return (
            <div className="social-intimacy-archive mb-5 rounded-lg border border-pink-900/35 bg-black/45 p-3">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold tracking-[0.22em] text-pink-300">NSFW经历档案</span>
                    {当前失贞档案 && (
                        <span className={`rounded border px-2 py-0.5 text-[10px] ${当前失贞档案.是否失贞 ? 'border-wuxia-gold/40 text-wuxia-gold bg-wuxia-gold/10' : 'border-pink-700/40 text-pink-300 bg-pink-950/20'}`}>
                            {当前失贞档案.是否失贞 ? '已失贞' : '未失贞'}
                        </span>
                    )}
                </div>
                {当前首次亲密记录.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {当前首次亲密记录.map((record: any, recordIdx: number) => (
                            <div key={record.类型} className="social-intimacy-record rounded border border-pink-900/25 bg-black/35 p-2 text-xs">
                                <div className="mb-1 flex items-center justify-between gap-2">
                                    <span className="font-bold text-pink-300">{record.类型}</span>
                                    <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${record.是否已发生 ? 'border-pink-500/35 bg-pink-500/12 text-pink-700' : 'border-stone-300 bg-[#fff8ec] text-stone-700'}`}>{record.是否已发生 ? '已发生' : '未发生'}</span>
                                </div>
                                {record.是否已发生 ? (
                                    <div className="space-y-1 text-pink-100/85">
                                        {/* 右列卡片（md 双列布局下的奇数下标）悬浮框改向左展开，避免伸出视口右缘 */}
                                        <div className="flex items-center gap-1.5"><span className="text-gray-500">第一次交给：</span><span>{record.第一次对象 || '未知对象'}</span>{详情提示(record.第一次描述, recordIdx % 2 === 1)}</div>
                                        <div><span className="text-gray-500">第一次时间：</span>{record.第一次时间 || '未知时间'}</div>
                                    </div>
                                ) : (
                                    <div className="text-[11px] text-stone-600">尚未发生</div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    };
    const 当前亲密边界档案 = currentNPC && (currentNPC as any).亲密边界档案 && typeof (currentNPC as any).亲密边界档案 === 'object'
        ? (currentNPC as any).亲密边界档案 as Record<string, any>
        : null;
    // 亲密边界档案数值展示：把提示词层维护的 矜持度/ASD/欲望/场合 数值、门槛与部位边界在前端可视化
    const 亲密边界档案框: React.FC = () => {
        if (!当前亲密边界档案) return null;
        const 数值项: Array<{ 标签: string; 值: number }> = ([
            ['基准矜持度', 当前亲密边界档案.基准矜持度],
            ['ASD基准值', 当前亲密边界档案.ASD基准值],
            ['欲望基准', 当前亲密边界档案.欲望基准],
            ['场合敏感度', 当前亲密边界档案.场合敏感度]
        ] as Array<[string, unknown]>)
            .map(([标签, 原值]) => ({ 标签, 值: Number(原值) }))
            .filter((项) => Number.isFinite(项.值));
        const 关系门槛条目 = 当前亲密边界档案.关系门槛 && typeof 当前亲密边界档案.关系门槛 === 'object'
            ? Object.entries(当前亲密边界档案.关系门槛 as Record<string, unknown>).filter(([, v]) => Number.isFinite(Number(v)))
            : [];
        const 部位阈值条目 = 当前亲密边界档案.ASD部位阈值 && typeof 当前亲密边界档案.ASD部位阈值 === 'object'
            ? Object.entries(当前亲密边界档案.ASD部位阈值 as Record<string, unknown>).filter(([, v]) => Number.isFinite(Number(v)))
            : [];
        const 部位边界条目 = 当前亲密边界档案.部位边界 && typeof 当前亲密边界档案.部位边界 === 'object'
            ? Object.entries(当前亲密边界档案.部位边界 as Record<string, any>)
            : [];
        const 越界反应 = typeof 当前亲密边界档案.越界反应 === 'string' ? 当前亲密边界档案.越界反应.trim() : '';
        const 公开克制 = 当前亲密边界档案.公开场合克制;
        if (数值项.length === 0 && 关系门槛条目.length === 0 && 部位阈值条目.length === 0 && 部位边界条目.length === 0 && !越界反应 && 公开克制 === undefined) return null;
        return (
            <div className="social-intimacy-archive mb-5 rounded-lg border border-fuchsia-900/35 bg-black/45 p-3">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold tracking-[0.22em] text-fuchsia-300">亲密边界档案</span>
                    <span className="rounded border border-fuchsia-700/40 px-2 py-0.5 text-[10px] text-fuchsia-300 bg-fuchsia-950/20">ASD 反轻浮机制</span>
                    {typeof 公开克制 === 'boolean' && (
                        <span className={`rounded border px-2 py-0.5 text-[10px] ${公开克制 ? 'border-amber-500/40 text-amber-300 bg-amber-950/20' : 'border-gray-700/50 text-gray-400 bg-black/30'}`}>
                            公开场合{公开克制 ? '克制' : '不设限'}
                        </span>
                    )}
                </div>
                {数值项.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 mb-3 md:grid-cols-4">
                        {数值项.map((项) => (
                            <div key={项.标签} className="rounded border border-fuchsia-900/25 bg-black/35 p-2">
                                <div className="mb-1 flex items-baseline justify-between gap-1">
                                    <span className="text-[10px] text-gray-400">{项.标签}</span>
                                    <span className="font-mono text-sm font-bold text-fuchsia-200">{Math.round(项.值)}</span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-fuchsia-600/70 to-fuchsia-400/70"
                                        style={{ width: `${Math.max(0, Math.min(100, 项.值))}%` }}
                                    ></div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {(关系门槛条目.length > 0 || 部位阈值条目.length > 0) && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                        {关系门槛条目.map(([行为, 门槛]) => (
                            <span key={`gate_${行为}`} className="rounded border border-pink-900/40 bg-black/35 px-2 py-0.5 text-[10px] text-pink-200/85">
                                {行为} · 好感≥{Number(门槛)}
                            </span>
                        ))}
                        {部位阈值条目.map(([部位, 阈值]) => (
                            <span key={`asd_${部位}`} className="rounded border border-fuchsia-900/40 bg-black/35 px-2 py-0.5 text-[10px] text-fuchsia-200/85">
                                ASD阈值 · {部位} {Number(阈值)}
                            </span>
                        ))}
                    </div>
                )}
                {部位边界条目.length > 0 && (
                    <div className="mb-2 space-y-1.5">
                        {部位边界条目.map(([部位, 边界]) => (
                            <div key={`edge_${部位}`} className="rounded border border-fuchsia-900/25 bg-black/35 p-2 text-[11px] leading-relaxed text-pink-100/85">
                                <span className="font-bold text-fuchsia-300">{部位}</span>
                                {Number.isFinite(Number(边界?.阻止力度)) && <span className="text-gray-400"> · 阻止力度 {Number(边界.阻止力度)}</span>}
                                {Number.isFinite(Number(边界?.ASD值)) && <span className="text-gray-400"> · ASD值 {Number(边界.ASD值)}</span>}
                                {Array.isArray(边界?.替代建议) && 边界.替代建议.length > 0 && (
                                    <div className="mt-1 text-[10px] text-emerald-200/80">替代：{边界.替代建议.join(' / ')}</div>
                                )}
                                {typeof 边界?.说明 === 'string' && 边界.说明.trim() && (
                                    <div className="mt-1 text-[10px] text-gray-400">{边界.说明.trim()}</div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                {越界反应 && (
                    <div className="rounded border border-red-900/35 bg-red-950/15 p-2 text-[11px] leading-relaxed text-red-100/85">
                        <span className="font-bold text-red-300">越界反应：</span>{越界反应}
                    </div>
                )}
            </div>
        );
    };
    const RelationTag: React.FC<{ label: string; value?: string; accent?: string }> = ({ label, value, accent = "text-cyan-300" }) => (
        <div className="social-relation-tag bg-black/30 border border-gray-800 rounded p-3 h-full">
            <div className="social-private-label text-[10px] text-gray-500 uppercase tracking-widest mb-2">{label}</div>
            <div className={`social-private-value text-sm font-serif leading-relaxed ${accent}`}>{value?.trim() || "暂无记录"}</div>
        </div>
    );
    const 读取数值 = (source: any, keys: string[], fallback = 0): number => {
        for (const key of keys) {
            const parsed = Number(source?.[key]);
            if (Number.isFinite(parsed)) return parsed;
        }
        return fallback;
    };
    const NPC基础属性 = currentNPC ? [
        ['战力', 读取数值(currentNPC, ['战斗力', '攻击力'])],
        ['防御', 读取数值(currentNPC, ['防御力'])],
        ['力量', 读取数值(currentNPC, ['力量'])],
        ['敏捷', 读取数值(currentNPC, ['敏捷'])],
        ['体质', 读取数值(currentNPC, ['体质'])],
        ['根骨', 读取数值(currentNPC, ['根骨'])],
        ['悟性', 读取数值(currentNPC, ['悟性'])],
        ['福源', 读取数值(currentNPC, ['福源'])],
        [资源文案.气血, `${读取数值(currentNPC, 资源文案.气血当前字段)}/${读取数值(currentNPC, 资源文案.气血最大字段)}`],
        [资源文案.精力, `${读取数值(currentNPC, 资源文案.精力当前字段)}/${读取数值(currentNPC, 资源文案.精力最大字段)}`],
        [资源文案.能量, `${读取数值(currentNPC, 资源文案.能量当前字段)}/${读取数值(currentNPC, 资源文案.能量最大字段)}`],
    ] : [];
    const NPC天赋列表 = Array.isArray((currentNPC as any)?.天赋列表)
        ? (currentNPC as any).天赋列表.filter((item: any) => item?.名称)
        : [];
    const NPC出身背景 = (currentNPC as any)?.出身背景 && typeof (currentNPC as any).出身背景 === 'object'
        ? (currentNPC as any).出身背景
        : null;
    const 在场切换文案 = currentNPC
        ? (当前角色已死亡 ? '已故不可调度' : currentNPC.是否在场 ? '设为离场' : '设为在场')
        : '开关在场';

    return (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-ink-black/95 w-full max-w-7xl h-[90vh] max-h-[90vh] flex flex-col rounded-2xl border border-wuxia-gold/20 shadow-[0_0_80px_rgba(0,0,0,0.9)] shadow-wuxia-gold/10 relative overflow-hidden">

                {/* Header */}
                <div className="h-14 shrink-0 border-b border-white/10 bg-gradient-to-r from-black/80 to-black/40 flex items-center justify-between px-6 relative z-50">
                    <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-wuxia-gold animate-pulse shadow-[0_0_10px_rgba(212,175,55,0.8)]"></div>
                        <h3 className="text-wuxia-gold font-serif font-bold text-xl tracking-[0.4em] drop-shadow-md">{界面文案.标题.社交}<span className="text-[10px] text-wuxia-gold/50 ml-2 font-mono tracking-widest border border-wuxia-gold/20 px-2 py-0.5 rounded-full">SOCIAL LINK SYSTEM</span></h3>
                    </div>
                                                 <button
                        onClick={onClose}
                        className="w-8 h-8 flex items-center justify-center rounded-full bg-black/50 border border-gray-700 text-gray-400 hover:text-red-400 hover:border-red-400 hover:bg-red-400/10 transition-all hover:rotate-90"
                        title="关闭"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="social-modal-body flex-1 min-h-0 flex flex-col overflow-hidden relative">
                    {/* Top: Party Selection */}
                    <div className="social-roster-panel w-full shrink-0 border-b border-white/5 bg-gradient-to-r from-black/85 via-black/70 to-black/90 relative z-10 z-[60]">
                        <div className="px-5 pt-3 pb-2 text-[10px] text-wuxia-gold/50 tracking-[0.3em] uppercase flex items-center gap-2">
                            <span className="w-2 h-2 rounded bg-wuxia-gold/30 rotate-45"></span>
                            Character Roster
                        </div>
                        <div className="flex gap-3 overflow-x-auto overflow-y-hidden custom-scrollbar px-5 pb-4 snap-x snap-mandatory">
                        {sortedSocialList.map((npc, index) => {
                            const npcStableId = 获取NPC稳定ID(npc, index);
                            const isSelected = selectedId === npcStableId;
                            const npcIsFemale = 是女性角色(npc);
                            const npcDead = NPC是否死亡(npc);
                            return (
                            <button
                                key={npcStableId}
                                aria-pressed={isSelected}
                                onClick={() => {
                                    setSelectedId(npcStableId);
                                    onSelectedNpcIdChange?.(npcStableId);
                                }}
                                className={`social-roster-card w-[245px] h-[76px] shrink-0 snap-start text-left p-2.5 rounded-xl transition-all relative group overflow-hidden flex items-center gap-3 ${isSelected
                                    ? 'social-roster-card--selected bg-gradient-to-r from-wuxia-gold/24 via-wuxia-gold/12 to-white/[0.05] border border-wuxia-gold/70 shadow-[0_0_18px_rgba(212,175,55,0.24)] ring-1 ring-wuxia-gold/35'
                                    : 'social-roster-card--idle border border-white/10 bg-white/[0.02] hover:border-wuxia-gold/35 hover:bg-wuxia-gold/8'
                                    }`}
                            >
                                {isSelected && (
                                    <div className="social-roster-card__mark absolute left-0 top-2 bottom-2 w-1 rounded-r bg-wuxia-gold shadow-[0_0_10px_rgba(212,175,55,0.8)] z-10"></div>
                                )}

                                <div className={`relative w-12 h-12 shrink-0 rounded-lg overflow-hidden border bg-black/50 group-hover:border-white/30 transition-colors ${npcDead ? 'border-gray-500/50' : 'border-white/10'}`}>
                                    {(() => {
                                        const rosterImage = 提取头像图片地址(npc) || 提取立绘图片地址(npc);
                                        return rosterImage ? (
                                        <div
                                            role="button"
                                            tabIndex={0}
                                            className="block h-full w-full cursor-pointer"
                                            title="查看头像"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                打开图片查看器(rosterImage, `${npc.姓名} 头像`);
                                            }}
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter' || event.key === ' ') {
                                                    event.stopPropagation();
                                                    打开图片查看器(rosterImage, `${npc.姓名} 头像`);
                                                }
                                            }}
                                        >
                                            <img src={rosterImage} alt={npc.姓名} className={`w-full h-full object-cover ${npcDead ? 'grayscale opacity-60' : ''}`} />
                                        </div>
                                        ) : (
                                        <div className={`w-full h-full flex items-center justify-center font-serif font-bold text-lg ${npcDead ? 'text-gray-500/60 grayscale' : npcIsFemale ? 'text-pink-500/50' : 'text-blue-500/50'}`}>
                                            {npc.姓名[0]}
                                        </div>
                                        );
                                    })()}
                                    {npcDead && (
                                        <div className="absolute inset-x-0 bottom-0 bg-black/70 text-center text-[9px] tracking-widest text-gray-200">
                                            已故
                                        </div>
                                    )}
                                </div>

                                <div className="flex-1 min-w-0 overflow-hidden">
                                    <div className={`social-roster-card__name font-serif font-bold text-base ${isSelected ? 'text-wuxia-gold drop-shadow-sm' : 'text-gray-200'}`}>
                                        <NpcRevealableName
                                            npc={npc}
                                            revealed={剧透真实名集合.has(取NPC稳定键(npc))}
                                            onToggleReveal={切换真实名揭示}
                                        />
                                    </div>
                                    <div className="social-roster-card__meta text-[10px] text-gray-500 flex items-center gap-1 mt-0.5 min-w-0 overflow-hidden">
                                        {显示境界 && npc.境界 && (
                                            <>
                                                <span className="min-w-0 truncate">{规范化修真境界文本(npc.境界)}</span>
                                                <span className="w-1 h-1 rounded-full bg-gray-700 shrink-0"></span>
                                            </>
                                        )}
                                        <span className={`shrink-0 whitespace-nowrap ${npcDead ? 'text-gray-400' : npc.是否在场 ? 'text-emerald-400/90' : 'text-gray-600'}`}>
                                            {npcDead ? '已故' : npc.是否在场 ? '在场' : '离线'}
                                        </span>
                                    </div>
                                    <div className="social-roster-card__relation text-[10px] text-pink-400/80 mt-1 min-w-0 truncate">
                                        {格式化关系状态(npc.关系状态)}
                                    </div>
                                </div>
                                <div className="w-10 text-right shrink-0 flex flex-col items-end justify-center overflow-hidden">
                                    <div className="text-xs font-mono text-wuxia-red drop-shadow-[0_0_5px_rgba(220,38,38,0.3)] inline-flex items-center gap-1">
                                        <IconHeart size={12} /> {npc.好感度}
                                    </div>
                                    {npc.是否主要角色 && (
                                        <div className="mt-1 flex h-4 w-4 items-center justify-center rounded-full border border-wuxia-gold/30 bg-wuxia-gold/10 text-wuxia-gold/85" title="主要角色">
                                            <IconSparkles size={10} />
                                        </div>
                                    )}
                                </div>
                            </button>
                        );})}
                        {sortedSocialList.length === 0 && (
                            <div className="w-full text-center text-gray-600 text-xs py-6 font-serif flex flex-col items-center gap-2">
                                <IconBeads size={24} className="opacity-50" />
                                暂无结识之人
                            </div>
                        )}
                        </div>
                    </div>

                    {/* Detail Screen */}
                    <div className="social-detail-pane flex-1 min-h-0 flex flex-col relative bg-black shrink-0 w-full z-[50]">
                        {/* Global Background for Right Area */}
                        <div className="absolute inset-0 z-0">
                            {当前背景 ? (
                                <div className="absolute inset-0">
                                    <img
                                        src={当前背景}
                                        className="absolute inset-0 w-full h-full object-cover opacity-25 filter blur-sm select-none pointer-events-none mix-blend-luminosity"
                                        style={{ objectPosition: 'center 20%' }}
                                        alt="bg"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-transparent"></div>
                                    <div className="absolute inset-0 bg-gradient-to-r from-black via-transparent to-black/90"></div>
                                </div>
                            ) : (
                                <div className="absolute inset-0 bg-ink-wash/5 bg-cover bg-center opacity-40 mix-blend-luminosity filter blur-sm"></div>
                            )}
                            <div className="absolute inset-0 border-[1px] border-white/5"></div>
                            <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-wuxia-gold/20 to-transparent"></div>
                        </div>

                        {/* Expandable Button Fixed at Top */}
                        {currentNPC && (当前背景 || 当前详情主图) && (
                            <button
                                type="button"
                                onClick={() => setShowFullBackground(!showFullBackground)}
                                className="social-background-toggle w-full py-2 bg-gradient-to-r from-transparent via-wuxia-gold/10 to-transparent border-b border-wuxia-gold/20 flex items-center justify-center gap-2 text-[11px] text-wuxia-gold/70 tracking-[0.2em] font-serif hover:bg-wuxia-gold/10 transition-all relative z-[60] bg-black/80 backdrop-blur shrink-0"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-4 h-4 transition-transform duration-300 ${showFullBackground ? 'rotate-180' : ''}`}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                                </svg>
                                {showFullBackground ? '收起背景卷轴' : '展开背景卷轴'}
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`w-4 h-4 transition-transform duration-300 ${showFullBackground ? 'rotate-180' : ''}`}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                                </svg>
                            </button>
                        )}

                        {/* Expandable Background Scroll */}
                        <div className={`social-background-scroll relative z-[20] w-full transition-[height] duration-500 overflow-hidden shrink-0 ${showFullBackground ? 'h-[100vh]' : 'h-0'}`}>
                            {当前背景 ? (
                                <div
                                    className="absolute inset-0 w-full h-full bg-center opacity-90 bg-no-repeat"
                                    style={{ backgroundImage: `url(${当前背景})`, backgroundPosition: 'center 10%', backgroundSize: '100% auto' }}
                                >
                                    <div className="social-background-image-dim absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/10"></div>
                                </div>
                            ) : (
                                <div className="absolute inset-0 bg-ink-wash/5 bg-cover bg-center opacity-70"></div>
                            )}
                            <div className="absolute bottom-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-wuxia-gold/25 to-transparent"></div>
                        </div>

                        {currentNPC && 是否仅闻名NPC(currentNPC) ? (
                            <OffscreenNpcProfile npc={currentNPC} revealed={剧透真实名集合.has(取NPC稳定键(currentNPC))} onToggleReveal={切换真实名揭示}
                                onMeet={onTogglePresence && !当前角色已死亡 ? () => 切换在场状态(currentNPC) : undefined}
                                onForget={onDeleteNpc && !currentNPC.是否主要角色 ? () => 删除角色(currentNPC) : undefined} />
                        ) : currentNPC ? (
                            <div className={`social-detail-content flex-1 min-h-0 overflow-y-auto custom-scrollbar relative z-10 flex flex-col transition-all duration-500 ${showFullBackground ? 'p-0 gap-0 opacity-0 pointer-events-none' : 'p-6 gap-6 opacity-100'}`}>
                                {/* Dossier Hero Card */}
                                <div className="relative overflow-hidden rounded-[1.35rem] border border-wuxia-gold/20 bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.14),transparent_34%),linear-gradient(115deg,rgba(13,10,8,0.98),rgba(31,22,15,0.94),rgba(13,10,8,0.98))] p-5 flex items-start justify-between shadow-[0_18px_42px_rgba(0,0,0,0.5)] group shrink-0">
                                    <div className="absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.03),transparent_28%,transparent_72%,rgba(212,175,55,0.05))] pointer-events-none"></div>

                                    <div className="flex gap-6 relative z-10">
                                        {/* Portrait Thumbnail */}
                                        <div
                                            className="w-28 h-36 rounded-[1.1rem] border border-wuxia-gold/30 overflow-hidden relative shadow-[0_0_22px_rgba(212,175,55,0.16)] bg-black/55 shrink-0 group-hover:border-wuxia-gold/60 transition-all cursor-pointer group/portrait"
                                            onClick={() => 打开图片查看器(当前详情主图, `${currentNPC.姓名}${当前立绘 ? ' 立绘' : ' 头像'}`)}
                                            title={当前详情主图 ? "点击查看图片大图" : ""}
                                        >
                                            {当前详情主图 ? (
                                                <>
                                                    <img src={当前详情主图} alt={currentNPC.姓名} className={`w-full h-full object-cover object-top group-hover/portrait:scale-[1.04] transition-transform duration-500 ${当前角色已死亡 ? 'grayscale opacity-65' : ''}`} />
                                                    {当前角色已死亡 && (
                                                        <div className="absolute inset-x-0 bottom-0 bg-black/70 py-1 text-center text-xs tracking-[0.3em] text-gray-200">
                                                            已故
                                                        </div>
                                                    )}
                                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/portrait:opacity-100 transition-opacity duration-300 flex flex-col items-center justify-center gap-2 backdrop-blur-[2px]">
                                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-wuxia-gold drop-shadow-[0_0_5px_rgba(212,175,55,0.8)]">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM10.5 7.5v6m3-3h-6" />
                                                        </svg>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center font-serif text-3xl text-wuxia-gold/30">{currentNPC.姓名[0]}</div>
                                            )}
                                            {(onRetryImage || onUploadNpcImage) && (
                                                <div className="absolute bottom-1 right-1 flex items-center gap-1">
                                                    {onUploadNpcImage && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); 打开上传选择(currentNPC); }}
                                                            disabled={uploadingNpcImage}
                                                            title="上传本地图片作为该 NPC 的头像 / 立绘 / 背景"
                                                            className="text-[10px] px-2 py-0.5 rounded border border-wuxia-gold/40 bg-black/60 text-wuxia-gold hover:bg-wuxia-gold/20 transition-all disabled:opacity-50"
                                                        >
                                                            {uploadingNpcImage ? '上传中' : '上传'}
                                                        </button>
                                                    )}
                                                    {onRetryImage && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); 打开重绘选择(currentNPC); }}
                                                            className="text-[10px] px-2 py-0.5 rounded border border-wuxia-gold/40 bg-wuxia-gold/10 text-wuxia-gold hover:bg-wuxia-gold/20 transition-all"
                                                        >
                                                            重绘
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex flex-col justify-center">
                                            <div className="flex items-end gap-4 mb-2">
                                                <h2 className="text-4xl font-black font-serif text-wuxia-gold drop-shadow-[0_0_8px_rgba(212,175,55,0.4)] tracking-wider">
                                                    <NpcRevealableName
                                                        npc={currentNPC}
                                                        revealed={剧透真实名集合.has(取NPC稳定键(currentNPC))}
                                                        onToggleReveal={切换真实名揭示}
                                                    />
                                                </h2>
                                                <span className={`text-sm px-2 py-0.5 rounded border border-white/10 font-serif tracking-widest ${currentNPC.性别 === '女' ? 'bg-pink-900/20 text-pink-300' : 'bg-blue-900/20 text-blue-300'}`}>
                                                    {currentNPC.性别} | {currentNPC.年龄}岁
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap gap-1.5 mb-3 leading-none">
                                                {显示境界 && currentNPC.境界 && (
                                                    <span className="max-w-[14rem] truncate text-[11px] leading-none bg-black/60 border border-wuxia-gold/20 px-2 py-1 rounded text-wuxia-gold/80 shadow-inner">LV.{规范化修真境界文本(currentNPC.境界)}</span>
                                                )}
                                                <span className="max-w-[18rem] truncate text-[11px] leading-none bg-black/60 border border-white/10 px-2 py-1 rounded text-gray-300">{currentNPC.身份}</span>
                                                {(currentNPC as any).姿色等级 && (
                                                    <span
                                                        className="text-[11px] leading-none px-2 py-1 rounded border border-fuchsia-500/30 bg-fuchsia-950/30 text-fuchsia-200"
                                                        title="姿色等级：女性按 凡姿/秀美/佳人/绝色/天仙 定级，男性按 凡貌/清朗/俊美/绝世/谪仙 定级，用于名器录查表"
                                                    >姿色 · {(currentNPC as any).姿色等级}</span>
                                                )}
                                                <span className={`text-[11px] leading-none px-2 py-1 flex items-center gap-1 rounded border border-white/10 bg-black/60 ${当前角色已死亡 ? 'text-gray-300' : currentNPC.是否在场 ? 'text-emerald-400' : 'text-gray-500'}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${当前角色已死亡 ? 'bg-gray-400' : currentNPC.是否在场 ? 'bg-emerald-400 animate-pulse' : 'bg-gray-600'}`}></span>
                                                    {当前角色已死亡 ? '已故' : currentNPC.是否在场 ? '在场中' : '离场'}
                                                </span>
                                                {currentNPC?.图片档案?.已选立绘图片ID && (
                                                    <span className="text-[11px] leading-none bg-sky-950/30 border border-sky-500/30 px-2 py-1 rounded text-sky-200">已设立绘</span>
                                                )}
                                                {currentNPC?.图片档案?.已选背景图片ID && (
                                                    <span className="text-[11px] leading-none bg-fuchsia-950/30 border border-fuchsia-500/30 px-2 py-1 rounded text-fuchsia-200">已设背景</span>
                                                )}
                                                {currentNPC.是否队友 && (
                                                    <span className="text-[11px] leading-none bg-wuxia-gold/10 border border-wuxia-gold/30 px-2 py-1 rounded text-wuxia-gold flex items-center gap-1 shadow-[0_0_8px_rgba(212,175,55,0.2)]">
                                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                                                            <path fillRule="evenodd" d="M12.516 2.17a.75.75 0 00-1.032 0 11.209 11.209 0 01-7.877 3.08.75.75 0 00-.722.515A12.74 12.74 0 002.25 9.735c0 5.936 2.302 11.332 6.136 15.166a.75.75 0 001.03 0 11.209 11.209 0 017.878-3.08.75.75 0 00.72-.514 12.74 12.74 0 00.635-3.971 12.74 12.74 0 00-.635-3.971.75.75 0 00-.72-.514 11.209 11.209 0 01-7.878 3.08.75.75 0 00-1.03 0C5.553 14.168 3.25 8.773 3.25 2.836A12.74 12.74 0 013.886 6.8c.189.923.473 1.83.844 2.71a.75.75 0 00.72.514 11.209 11.209 0 017.878-3.08.75.75 0 001.03 0z" clipRule="evenodd" />
                                                        </svg>
                                                        队伍成员
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => 切换在场状态(currentNPC)}
                                                    disabled={当前角色已死亡}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border transition-all text-xs ${
                                                        当前角色已死亡
                                                            ? 'cursor-not-allowed border-gray-800 bg-black/45 text-gray-600'
                                                            : currentNPC.是否在场
                                                                ? 'border-emerald-900/50 bg-emerald-950/20 text-emerald-200 hover:bg-emerald-900/30'
                                                                : 'border-white/10 bg-black/50 text-gray-300 hover:bg-emerald-500/10 hover:border-emerald-500/30 hover:text-emerald-400'
                                                    }`}
                                                >
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                                                    </svg>
                                                    {在场切换文案}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => 切换重要角色状态(currentNPC)}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border transition-all text-xs ${
                                                        currentNPC.是否主要角色
                                                            ? 'border-wuxia-gold/50 bg-wuxia-gold/10 text-wuxia-gold'
                                                            : 'border-white/10 bg-black/50 text-gray-300 hover:bg-wuxia-gold/10 hover:border-wuxia-gold/30 hover:text-wuxia-gold'
                                                    }`}
                                                >
                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3.5 h-3.5">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
                                                    </svg>
                                                     {currentNPC.是否主要角色 ? '已设重要' : '设为重要'}
                                                 </button>
                                                 {onRecruitToSect && (() => {
                                                     const 已属当前组织 = NPC已属当前组织(currentNPC);
                                                     const inviteLabel = 当前组织为末世营地 ? '邀入营地' : 当前组织为无限流 ? '邀入小队' : '邀入门派';
                                                     return (
                                                     <button
                                                         type="button"
                                                         onClick={() => onRecruitToSect(currentNPC)}
                                                         disabled={当前角色已死亡 || 已属当前组织}
                                                         title={已属当前组织 ? (当前组织为末世营地 ? '已是同营地' : 当前组织为无限流 ? '已是队友' : '已是同门') : inviteLabel}
                                                         className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border transition-all text-xs ${
                                                             当前角色已死亡 || 已属当前组织
                                                                 ? 'cursor-not-allowed border-gray-800 bg-black/45 text-gray-600'
                                                                 : 'border-cyan-500/30 bg-cyan-950/20 text-cyan-100 hover:border-cyan-300/60 hover:bg-cyan-900/35'
                                                         }`}
                                                     >
                                                         {已属当前组织 ? (当前组织为末世营地 ? '已在营地' : 当前组织为无限流 ? '已在小队' : '已入门派') : inviteLabel}
                                                     </button>
                                                     );
                                                 })()}
                                                 {onStealFromNpc && (
                                                     <div className="inline-flex items-center rounded border border-amber-500/30 bg-amber-950/15 text-xs text-amber-100 overflow-hidden">
                                                         <select
                                                             value={读取偷窃目标(currentNPC)}
                                                             onChange={(event) => 写入偷窃目标(currentNPC, event.target.value)}
                                                             disabled={当前角色已死亡}
                                                             className="h-7 max-w-[150px] bg-black/45 px-2 text-[11px] text-amber-100 outline-none"
                                                         >
                                                             {构建偷窃目标列表(currentNPC).map(target => <option key={target} value={target}>{target}</option>)}
                                                         </select>
                                                         <button
                                                             type="button"
                                                             onClick={() => onStealFromNpc(currentNPC, 读取偷窃目标(currentNPC))}
                                                             disabled={当前角色已死亡}
                                                             className={`h-7 px-3 border-l transition-all ${
                                                                 当前角色已死亡
                                                                     ? 'cursor-not-allowed border-gray-800 text-gray-600'
                                                                     : 'border-amber-500/30 hover:border-amber-300/60 hover:bg-amber-900/25'
                                                             }`}
                                                         >
                                                             偷窃
                                                         </button>
                                                     </div>
                                                 )}
                                             </div>
                                        </div>
                                    </div>

                                    <div className="flex flex-col items-end relative z-10">
                                        <div className="flex items-center gap-1 mb-1">
                                            <div className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">Affection Point</div>
                                        </div>
                                        <div className="text-5xl font-serif text-wuxia-red drop-shadow-[0_0_10px_rgba(220,38,38,0.5)]">
                                            <IconHeart size={20} className="mr-1" />{currentNPC.好感度}
                                        </div>
                                        <div className="text-xs text-wuxia-gold/80 tracking-widest uppercase mt-2 bg-black/40 px-3 py-1 rounded border border-wuxia-gold/20 shadow-inner max-w-[220px] truncate">
                                            {格式化关系状态(currentNPC.关系状态)}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => 删除角色(currentNPC)}
                                            disabled={Boolean(currentNPC.是否主要角色)}
                                            className={`mt-4 px-3 py-1 text-[10px] rounded border transition-colors ${currentNPC.是否主要角色
                                                ? 'border-gray-800 text-gray-700 cursor-not-allowed bg-black/50'
                                                : 'border-red-900/40 text-red-500/50 hover:border-red-500 hover:text-red-400 hover:bg-red-500/10'
                                                }`}
                                        >
                                            {currentNPC.是否主要角色 ? '主线人物不可忘却' : '忘却此人'}
                                        </button>
                                    </div>
                                </div>

                                {/* Tab Navigation Bar for Wide Dossier Layout */}
                                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 shrink-0" role="tablist" aria-label="人物档案选项卡">
                                    <div className="flex flex-wrap items-center gap-2">
                                        {可用详情选项卡.filter((tab) => tab.key !== 'debug').map((tab) => {
                                            const active = 当前详情选项卡 === tab.key;
                                            const activeClass = tab.tone === 'pink'
                                                ? 'border-pink-400/60 bg-pink-950/35 text-pink-200 shadow-[0_0_12px_rgba(244,114,182,0.18)]'
                                                : tab.tone === 'sky'
                                                    ? 'border-sky-400/60 bg-sky-950/35 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.18)]'
                                                    : 'border-wuxia-gold/60 bg-wuxia-gold/15 text-wuxia-gold shadow-[0_0_12px_rgba(212,175,55,0.18)]';
                                            return (
                                                <button
                                                    key={tab.key}
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={active}
                                                    onClick={() => setActiveDetailTab(tab.key)}
                                                    className={`px-4 py-1.5 rounded-lg border text-xs font-serif tracking-[0.16em] transition-all cursor-pointer ${
                                                        active
                                                            ? activeClass
                                                            : 'border-white/10 bg-black/45 text-gray-400 hover:text-gray-200 hover:border-white/25'
                                                    }`}
                                                >
                                                    {tab.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={当前详情选项卡 === 'debug'}
                                        onClick={() => setActiveDetailTab((prev) => prev === 'debug' ? 'general' : 'debug')}
                                        className={`px-3 py-1 rounded-lg border text-[11px] font-mono transition-all cursor-pointer ${
                                            当前详情选项卡 === 'debug'
                                                ? 'border-yellow-500/60 bg-yellow-950/40 text-yellow-300'
                                                : 'border-yellow-700/30 bg-black/35 text-yellow-400/70 hover:text-yellow-300 hover:border-yellow-600/50'
                                        }`}
                                    >
                                        🔍 私密图调试
                                    </button>
                                </div>

                                {/* Tabbed Wide Layout for Details */}
                                <div className="relative z-10 w-full space-y-6">
                                    {当前详情选项卡 === 'general' && (
                                        <div className="space-y-6 animate-fadeIn">
                                        {/* Shared Bio Section (For both Male and Female) */}
                                        <div className="bg-black/40 p-5 border border-white/10 rounded-xl relative overflow-hidden group hover:border-wuxia-gold/30 transition-colors shadow-lg">
                                            <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full filter blur-2xl group-hover:bg-wuxia-gold/5 transition-colors"></div>
                                            <h4 className="flex items-center gap-2 text-wuxia-gold/80 font-serif font-bold mb-3 uppercase tracking-[0.2em] text-sm">
                                                <span className="w-1.5 h-1.5 rotate-45 bg-wuxia-gold/50"></span>
                                                人物生平
                                            </h4>
                                            <p className="text-gray-300 font-serif leading-relaxed text-sm relative z-10">
                                                {整理NPC简介文本(currentNPC.简介) || "暂无详细生平记录。"}
                                            </p>
                                        </div>

                                        <div className="bg-black/40 p-5 border border-sky-900/30 rounded-xl relative overflow-hidden shadow-lg">
                                            <h4 className="flex items-center gap-2 text-sky-300/90 font-serif font-bold mb-4 uppercase tracking-[0.2em] text-sm">
                                                <span className="w-1.5 h-1.5 rotate-45 bg-sky-400/70"></span>
                                                角色属性与随身状态
                                            </h4>
                                            <div className="mb-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                                                {NPC基础属性.map(([label, value]) => (
                                                    <div key={label} className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                                                        <div className="text-[10px] tracking-[0.18em] text-gray-500">{label}</div>
                                                        <div className="mt-1 font-mono text-sm text-gray-100">{value}</div>
                                                    </div>
                                                ))}
                                            </div>
                                            <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                                                <div className="rounded-lg border border-amber-500/20 bg-amber-950/10 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-amber-300/80">出身背景</div>
                                                    <div className="text-sm font-serif text-amber-100">{NPC出身背景?.名称 || '暂无记录'}</div>
                                                    <div className="mt-1 text-xs leading-5 text-gray-300">{NPC出身背景?.描述 || '尚未记录背景描述。'}</div>
                                                    {NPC出身背景?.效果 && <div className="mt-2 rounded border border-amber-500/20 bg-black/25 px-2 py-1 text-[11px] leading-5 text-amber-100/85">{NPC出身背景.效果}</div>}
                                                </div>
                                                <div className="rounded-lg border border-violet-500/20 bg-violet-950/10 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-violet-300/80">天赋背景</div>
                                                    {NPC天赋列表.length > 0 ? (
                                                        <div className="space-y-2">
                                                            {NPC天赋列表.map((talent: any, idx: number) => (
                                                                <div key={`${talent.名称}-${idx}`} className="rounded border border-white/10 bg-black/25 px-2 py-1.5">
                                                                    <div className="text-xs font-bold text-violet-100">{talent.名称}</div>
                                                                    <div className="mt-1 text-[11px] leading-5 text-gray-300">{talent.效果 || talent.描述 || '待记录'}</div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : <span className="text-xs text-gray-600">暂无天赋记录</span>}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-wuxia-gold/70">装备</div>
                                                    <div className="space-y-1 text-xs text-gray-300">
                                                        {Object.entries((currentNPC as any).当前装备 || {}).length > 0 ? Object.entries((currentNPC as any).当前装备 || {}).map(([key, value]) => (
                                                            <div key={key} className="flex justify-between gap-3"><span className="text-gray-500">{key}</span><span>{解析装备引用展示名称(value, 读取NPC背包(currentNPC))}</span></div>
                                                        )) : <span className="text-xs text-gray-600">暂无装备</span>}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-wuxia-gold/70">背包</div>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {读取NPC背包(currentNPC).length > 0 ? 读取NPC背包(currentNPC).map((item, idx) => (
                                                            <span key={`${item.名称}-${idx}`} className="rounded border border-gray-700 bg-black/40 px-2 py-1 text-[10px] text-gray-300">
                                                                {去除展示引用括号(item.名称)}{item.数量 && item.数量 > 1 ? ` x${item.数量}` : ''}
                                                            </span>
                                                        )) : <span className="text-xs text-gray-600">暂无物品</span>}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-emerald-300/80">BUFF / DEBUFF</div>
                                                    <div className="space-y-1.5 text-[10px]">
                                                        {[...读取NPC状态(currentNPC, 'BUFF').map((item: any) => ({ ...item, tone: 'text-emerald-200' })), ...读取NPC状态(currentNPC, 'DEBUFF').map((item: any) => ({ ...item, tone: 'text-red-200' }))].map((item: any, idx) => (
                                                            <div key={`${item.名称}-${idx}`} className={`rounded border border-white/10 bg-black/35 px-2 py-1 ${item.tone}`}>{item.名称 || '未命名状态'} · {item.效果 || item.描述 || '待记录'}</div>
                                                        ))}
                                                        {读取NPC状态(currentNPC, 'BUFF').length + 读取NPC状态(currentNPC, 'DEBUFF').length <= 0 ? <span className="text-xs text-gray-600">暂无状态</span> : null}
                                                    </div>
                                                </div>
                                                <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                                                    <div className="mb-2 text-[10px] tracking-[0.2em] text-sky-300/80">技艺</div>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        {读取NPC技艺(currentNPC).length > 0 ? 读取NPC技艺(currentNPC).map((skill: any, idx) => (
                                                            <div key={`${skill.名称}-${idx}`} className="rounded border border-sky-900/30 bg-sky-950/10 px-2 py-1">
                                                                <div className="flex items-start justify-between gap-1">
                                                                    <div className="min-w-0 text-[10px] text-sky-100">{skill.名称}</div>
                                                                    {onLearnSkill && 可请求学艺(skill) && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onLearnSkill(currentNPC, skill)}
                                                                            className="shrink-0 rounded border border-sky-400/30 bg-sky-900/30 px-1.5 py-0.5 text-[9px] text-sky-100 transition-colors hover:border-sky-300 hover:bg-sky-800/45"
                                                                        >
                                                                            学艺
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                <div className="text-[9px] text-gray-500">{skill.等级 || '未入门'} · {Number(skill.熟练度 || 0)}</div>
                                                            </div>
                                                        )) : <span className="text-xs text-gray-600">暂无技艺</span>}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* NPC Status Section: Location, Tasks, Intentions */}
                                        {(() => {
                                            const npcLocation = 取首个非空文本((currentNPC as any).当前位置, (currentNPC as any).当前地点);
                                            const npcLocationPath = 取首个非空文本((currentNPC as any).位置路径);
                                            const npcTask = 取首个非空文本((currentNPC as any).当前任务);
                                            const npcIntention = 取首个非空文本((currentNPC as any).行动意图);
                                            const npcPendingOrder = 取首个非空文本((currentNPC as any).待执行指令);
                                            const npcOrderSource = 取首个非空文本((currentNPC as any).指令来源);
                                            const hasAnyStatus = npcLocation || npcLocationPath || npcTask || npcIntention || npcPendingOrder;
                                            if (!hasAnyStatus) return null;
                                            return (
                                                <div className="bg-amber-950/10 p-5 border border-amber-900/30 rounded-xl shadow-lg relative overflow-hidden">
                                                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-900/50 via-amber-500/20 to-transparent"></div>
                                                    <h4 className="flex items-center gap-2 text-amber-300/90 font-serif font-bold mb-4 uppercase tracking-[0.2em] text-sm">
                                                        <span className="w-1.5 h-1.5 rotate-45 bg-amber-400/70"></span>
                                                        动态状态
                                                    </h4>
                                                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                        {npcLocation && (
                                                            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                                                                <div className="text-[10px] tracking-[0.18em] text-gray-500">当前位置</div>
                                                                <div className="mt-1 text-sm text-amber-100">{npcLocation}</div>
                                                            </div>
                                                        )}
                                                        {npcLocationPath && (
                                                            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                                                                <div className="text-[10px] tracking-[0.18em] text-gray-500">位置路径</div>
                                                                <div className="mt-1 text-sm text-amber-100">{npcLocationPath}</div>
                                                            </div>
                                                        )}
                                                        {npcTask && (
                                                            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                                                                <div className="text-[10px] tracking-[0.18em] text-gray-500">当前任务</div>
                                                                <div className="mt-1 text-sm text-emerald-100">{npcTask}</div>
                                                            </div>
                                                        )}
                                                        {npcIntention && (
                                                            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2">
                                                                <div className="text-[10px] tracking-[0.18em] text-gray-500">行动意图</div>
                                                                <div className="mt-1 text-sm text-sky-100">{npcIntention}</div>
                                                            </div>
                                                        )}
                                                        {npcPendingOrder && (
                                                            <div className="rounded-lg border border-white/10 bg-black/35 px-3 py-2 sm:col-span-2">
                                                                <div className="text-[10px] tracking-[0.18em] text-gray-500">待执行指令</div>
                                                                <div className="mt-1 text-sm text-cyan-100">{npcPendingOrder}</div>
                                                                {npcOrderSource && <div className="mt-1 text-[9px] text-gray-500">来源：{npcOrderSource}</div>}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {展示关系驱动面板 && (
                                            <div className="bg-cyan-950/10 p-5 border border-cyan-900/40 rounded-xl shadow-lg relative overflow-hidden group">
                                                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-900/50 via-cyan-500/20 to-transparent"></div>
                                                <div className="flex items-center justify-between mb-4 relative z-10">
                                                    <h4 className="flex items-center gap-2 text-cyan-400/90 font-serif font-bold uppercase tracking-widest text-sm">
                                                        <span className="w-1.5 h-1.5 bg-cyan-500/50"></span>
                                                        关系驱动面板
                                                    </h4>
                                                    <span className="text-[10px] text-cyan-500/50 tracking-widest border border-cyan-900/50 px-2 py-0.5 rounded font-mono">DYNAMIC VARIABLES</span>
                                                </div>
                                                {展示女性扩展 && (
                                                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 relative z-10">
                                                        <RelationTag label="核心性格特征" value={currentNPC.核心性格特征} accent="text-cyan-200" />
                                                        <RelationTag label="好感突破条件" value={currentNPC.好感度突破条件} accent="text-emerald-200" />
                                                        <RelationTag label="关系突破条件" value={currentNPC.关系突破条件} accent="text-amber-200" />
                                                    </div>
                                                )}
                                                <div className="mt-4 p-4 border border-pink-900/30 bg-black/40 rounded-lg relative z-10">
                                                    <div className="flex justify-between items-center mb-3">
                                                        <div className="text-[10px] text-pink-400 uppercase tracking-widest flex items-center gap-1.5">
                                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                                                                <path d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.004-.003.001a.752.752 0 01-.704 0l-.003-.001z" />
                                                            </svg>
                                                            关系网变量
                                                        </div>
                                                        <div className="text-[10px] text-gray-500 font-mono">Count: {当前关系网.length}</div>
                                                    </div>
                                                    {当前关系网.length > 0 ? (
                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto custom-scrollbar pr-2">
                                                            {当前关系网.map((edge, idx) => (
                                                                <div key={`${edge.对象姓名}_${edge.关系}_${idx}`} className="bg-pink-950/10 border-l-2 border-pink-900/40 rounded-r p-2 hover:bg-pink-900/20 transition-colors">
                                                                    <div className="flex justify-between items-start mb-1">
                                                                        <div className="text-xs text-pink-100 font-bold">
                                                                            <span className="text-pink-400/60 font-normal mr-1">对象:</span>{edge.对象姓名}
                                                                        </div>
                                                                        <div className="text-[10px] bg-pink-900/30 px-1.5 py-0.5 rounded text-pink-300">
                                                                            {edge.关系}
                                                                        </div>
                                                                    </div>
                                                                    {edge.备注 && (
                                                                        <div className="text-[10px] text-pink-200/60 mt-1 leading-relaxed border-t border-pink-900/20 pt-1">{edge.备注}</div>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col items-center justify-center py-4 opacity-50">
                                                            <div className="text-[10px] font-mono text-pink-300">NO CONNECTIONS DETECTED</div>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* Memory Lane */}
                                        <div className="bg-black/40 p-5 border border-white/10 rounded-xl relative overflow-hidden shadow-lg">
                                            <h4 className="flex items-center gap-2 text-gray-400 font-serif font-bold mb-4 uppercase tracking-[0.2em] text-sm">
                                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4 text-gray-500">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                                </svg>
                                                共同记忆
                                            </h4>
                                            <div className="space-y-5 max-h-96 overflow-y-auto custom-scrollbar pr-2">
                                                {当前记忆展示.总结记忆.length > 0 && (
                                                    <div>
                                                        <div className="mb-3 text-[10px] uppercase tracking-[0.28em] text-wuxia-gold/70">总结记忆</div>
                                                        <div className="space-y-3">
                                                            {当前记忆展示.总结记忆.map((mem) => (
                                                                <div key={`summary-${mem.标签}`} className="rounded-xl border border-wuxia-gold/20 bg-wuxia-gold/5 p-3">
                                                                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-wuxia-gold/80 font-mono">
                                                                        <span>{mem.标签}</span>
                                                                        <span>{mem.索引范围}</span>
                                                                        <span>{mem.时间}</span>
                                                                        <span className="text-gray-500">共 {mem.条数} 条</span>
                                                                    </div>
                                                                    <div className="mt-2 text-xs text-gray-300 leading-relaxed font-serif">{mem.内容}</div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                                {当前记忆展示.记忆.length > 0 && (
                                                    <div>
                                                        <div className="mb-3 text-[10px] uppercase tracking-[0.28em] text-gray-500">原始记忆</div>
                                                        <div className="space-y-4 relative before:absolute before:inset-0 before:ml-[5px] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-gray-800 before:to-transparent">
                                                            {当前记忆展示.记忆.slice().reverse().map((mem) => (
                                                                <div key={`memory-${mem.原始索引}`} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                                                                    <div className="flex items-center justify-center w-3 h-3 rounded-full border border-gray-600 bg-gray-800 text-gray-500 shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 group-hover:border-wuxia-gold/50 group-hover:bg-wuxia-gold/20 transition-colors z-10"></div>
                                                                    <div className="w-[calc(100%-2rem)] md:w-[calc(50%-1.5rem)] p-3 rounded-lg border border-white/5 bg-black/50 shadow-sm group-hover:border-white/10 transition-colors">
                                                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                                            <div className="text-[9px] text-gray-500 font-mono tracking-wider">{mem.时间}</div>
                                                                            <div className="text-[9px] text-wuxia-gold/70 font-mono">{mem.标签}</div>
                                                                        </div>
                                                                        <div className="text-xs text-gray-300 leading-relaxed font-serif">{mem.内容}</div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                                {当前记忆展示.原始总数 === 0 && (
                                                    <div className="text-center text-xs text-gray-600 py-6 uppercase tracking-widest font-mono">NO MEMORIES</div>
                                                )}
                                            </div>
                                        </div>
                                        </div>
                                    )}

                                    {/* Debug Tab Panel */}
                                    {当前详情选项卡 === 'debug' && currentNPC && (
                                        <div className="rounded-xl border border-yellow-600/40 bg-yellow-950/20 p-5 text-xs font-mono text-yellow-200/80 animate-fadeIn space-y-2">
                                            <div className="text-yellow-400 font-bold text-sm mb-2">🔍 私密图调试面板 — {currentNPC.姓名}</div>
                                            <div>nsfwEnabled: <b className={nsfwEnabled ? 'text-green-400' : 'text-red-400'}>{String(nsfwEnabled)}</b> | femboyNsfwEnabled: <b className={femboyNsfwEnabled ? 'text-green-400' : 'text-red-400'}>{String(femboyNsfwEnabled)}</b></div>
                                            <div>性别: <b>{currentNPC.性别}</b> | 是否主要角色: <b className={currentNPC?.是否主要角色 ? 'text-green-400' : 'text-red-400'}>{String(currentNPC?.是否主要角色)}</b></div>
                                            <div>当前角色是女性: <b className={当前角色是女性 ? 'text-green-400' : 'text-gray-500'}>{String(当前角色是女性)}</b> | 当前角色是男性: <b className={当前角色是男性 ? 'text-green-400' : 'text-gray-500'}>{String(当前角色是男性)}</b> | 扶她: <b className={当前角色是扶她 ? 'text-green-400' : 'text-gray-500'}>{String(当前角色是扶她)}</b></div>
                                            <div>展示女性扩展: <b className={展示女性扩展 ? 'text-green-400' : 'text-red-400'}>{String(展示女性扩展)}</b> | 展示女性私密档案: <b className={展示女性私密档案 ? 'text-green-400' : 'text-red-400'}>{String(展示女性私密档案)}</b> | 展示男性私密档案: <b className={展示男性私密档案 ? 'text-green-400' : 'text-red-400'}>{String(展示男性私密档案)}</b></div>
                                            <div className="border-t border-yellow-600/30 pt-2 mt-2 space-y-1">
                                                {(['胸部', '小穴', '屁穴', '肉棒'] as 香闺秘档部位类型[]).map(part => {
                                                    const result = 读取香闺秘档图片结果(currentNPC, part);
                                                    const url = 获取图片展示地址(result);
                                                    const raw = (currentNPC as any)?.图片档案?.香闺秘档部位档案?.[part];
                                                    return (
                                                        <div key={part} className="flex items-center gap-2 py-0.5">
                                                            <span className="text-yellow-400 w-10">{part}:</span>
                                                            <span className={url ? 'text-green-400' : 'text-red-400'}>{url ? '有图' : '无图'}</span>
                                                            {raw && <span className="text-gray-500">原始状态={raw?.状态 || '?'}</span>}
                                                            {raw?.图片URL && <span className="text-gray-400 truncate max-w-[360px]" title={raw.图片URL}>URL={raw.图片URL.slice(0, 80)}...</span>}
                                                            {!raw && <span className="text-gray-600">无原始记录</span>}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Appearance Tab Panel */}
                                    {当前详情选项卡 === 'appearance' && 展示女性扩展 && (
                                        <div className="space-y-6 animate-fadeIn">

                                                {/* Appearance Section */}
                                                <div className="bg-gradient-to-br from-pink-950/10 to-black/60 p-5 border border-pink-900/30 rounded-xl relative overflow-hidden shadow-lg group">
                                                    <div className="absolute top-0 right-0 w-32 h-32 bg-pink-500/5 rounded-full filter blur-2xl group-hover:bg-pink-500/10 transition-colors"></div>
                                                    <div className="absolute -bottom-4 -right-4 text-[80px] text-pink-500/5 font-serif pointer-events-none select-none">颜</div>

                                                    <h4 className="flex items-center gap-2 text-pink-300/80 font-serif font-bold mb-3 uppercase tracking-widest text-sm relative z-10">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-pink-400/50"></span>
                                                        绝世容颜
                                                    </h4>

                                                    <div className="relative z-10">
                                                        <div className="mb-4 pl-3 border-l-2 border-pink-500/30">
                                                            <p className="text-gray-200 font-serif leading-relaxed italic text-sm">"{读取外貌(currentNPC) || '暂无外貌描写'}"</p>
                                                        </div>
                                                        <div className="flex flex-col gap-2 text-xs text-gray-400 bg-black/40 p-3 rounded-lg border border-white/5">
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <div className="flex items-start gap-2">
                                                                    <span className="text-pink-400/70 shrink-0 mt-0.5">生日</span>
                                                                    <span className="text-gray-300 leading-relaxed">{读取生日(currentNPC) || '暂无记录'}</span>
                                                                </div>
                                                                <div className="flex items-start gap-2">
                                                                    <span className="text-pink-400/70 shrink-0 mt-0.5">称呼</span>
                                                                    <span className="text-gray-300 leading-relaxed">{读取对主角称呼(currentNPC) || '暂无记录'}</span>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-start gap-2">
                                                                <span className="text-pink-400/70 shrink-0 mt-0.5">身材</span>
                                                                <span className="text-gray-300 leading-relaxed">{读取身材(currentNPC) || '暂无记录'}</span>
                                                            </div>
                                                            <div className="flex items-start gap-2">
                                                                <span className="text-pink-400/70 shrink-0 mt-0.5">衣着</span>
                                                                <span className="text-gray-300 leading-relaxed">{读取衣着(currentNPC) || '暂无记录'}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                        </div>
                                    )}

                                    {/* Female Secret Tab Panel */}
                                    {当前详情选项卡 === 'secret' && 展示女性私密档案 && (
                                        <div className="space-y-6 animate-fadeIn">
                                            <div className="relative bg-black/40 border border-pink-900/40 rounded-xl p-5 shadow-lg group hover:border-pink-900/60 transition-colors">
                                                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-pink-900/50 via-pink-500/20 to-transparent"></div>
                                                        <div className="flex items-center justify-between mb-5 relative z-10">
                                                            <h4 className="text-pink-400 font-serif font-bold text-sm flex items-center gap-2 tracking-widest">
                                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                                                                    <path d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.004-.003.001a.752.752 0 01-.704 0l-.003-.001z" />
                                                                </svg>
                                                                香闺秘档
                                                                <span className="text-[8px] bg-pink-950/50 border border-pink-500/30 px-1.5 py-0.5 rounded text-pink-300/80 font-mono ml-1">TOP SECRET</span>
                                                            </h4>
                                                            {currentNPC.是否处女 && (
                                                                <span className="text-[10px] bg-pink-500/10 text-pink-300 px-2 py-0.5 rounded border border-pink-500/30 flex items-center gap-1">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-pink-400 animate-pulse"></span>
                                                                    守身如玉
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* SPECIAL EVENT: FIRST TIME TAKEN BY PLAYER */}
                                                        {!currentNPC.是否处女 && currentNPC.初夜夺取者 === playerName && (
                                                            <div className="mb-5 p-4 bg-gradient-to-r from-pink-950/80 to-black border border-pink-500/40 rounded-lg relative overflow-hidden">
                                                                <div className="absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-wuxia-gold/5 blur-xl"></div>
                                                                <div className="relative z-10 flex flex-col">
                                                                    <div className="flex items-center gap-2 mb-2">
                                                                        <div className="w-1.5 h-1.5 rotate-45 bg-wuxia-gold/80"></div>
                                                                        <div className="text-[10px] text-pink-300/80 tracking-widest uppercase">铭心刻骨 · 初夜</div>
                                                                    </div>
                                                                    <div className="font-serif text-pink-100 text-sm flex items-end gap-2 flex-wrap">
                                                                        <span className="text-wuxia-gold/80 text-xs font-mono bg-wuxia-gold/10 px-1 rounded border border-wuxia-gold/20 mr-1">{currentNPC.初夜时间}</span>
                                                                        <span>交给</span>
                                                                        <span className="text-wuxia-gold font-bold text-lg drop-shadow-[0_0_5px_rgba(212,175,55,0.5)]">{currentNPC.初夜夺取者}</span>
                                                                        {currentNPC.初夜描述 && (
                                                                            <span title={currentNPC.初夜描述} className="cursor-help rounded border border-pink-500/30 px-1.5 py-0.5 text-[10px] text-pink-200/80">详情</span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        )}

                                                        <首次亲密档案框 />
                                                        <亲密边界档案框 />

                                                        <div className="grid grid-cols-3 gap-2 mb-5">
                                                            {香闺部位列表.map((item) => {
                                                                const result = 读取香闺秘档图片结果(currentNPC, item.key);
                                                                const imageUrl = 获取图片展示地址(result);
                                                                const modeKey = 生成香闺部位键(currentNPC.id, item.key);
                                                                const canShowImage = Boolean(imageUrl);
                                                                const mode = 香闺展示模式[modeKey] || (canShowImage ? 'image' : 'text');
                                                                const handleToggleMode = () => {
                                                                    if (!canShowImage) return;
                                                                    set香闺展示模式(prev => ({ ...prev, [modeKey]: mode === 'image' ? 'text' : 'image' }));
                                                                };
                                                                return (
                                                                    <div key={item.key} className="p-2 rounded-lg border bg-black/60 border-pink-900/30 hover:border-pink-700/50 transition-colors flex flex-col">
                                                                        <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-1 mb-2">
                                                                            <div className="text-[10px] text-pink-400 tracking-widest font-bold whitespace-nowrap">{item.label}</div>
                                                                            <button
                                                                                type="button"
                                                                                disabled={!canShowImage}
                                                                                onClick={handleToggleMode}
                                                                                className={`text-[8px] sm:text-[9px] px-1 py-0.5 rounded border whitespace-nowrap ${canShowImage ? 'border-pink-500/50 text-pink-300 hover:bg-pink-500/20 cursor-pointer' : 'border-gray-800 text-gray-600 cursor-default'}`}
                                                                            >
                                                                                {canShowImage ? (mode === 'image' ? '看文' : '看图') : '无图'}
                                                                            </button>
                                                                        </div>
                                                                        <div className={`w-full overflow-hidden rounded bg-black/40 border border-white/5 relative ${mode === 'image' && canShowImage ? 'aspect-square' : ''}`}>
                                                                            {mode === 'image' && canShowImage ? (
                                                                                <button
                                                                                    type="button"
                                                                                    className="absolute inset-0 block w-full h-full"
                                                                                    onClick={() => 打开图片查看器(imageUrl, `${currentNPC.姓名}${item.label}特写`)}
                                                                                    title="点击查看大图"
                                                                                >
                                                                                    <img src={imageUrl} alt={`${currentNPC.姓名}${item.label}特写`} className="absolute inset-0 w-full h-full object-cover" />
                                                                                </button>
                                                                            ) : (
                                                                                <div className="p-3">
                                                                                    <名器标签框 part={item.key} />
                                                                                    <p className="font-serif leading-relaxed text-xs text-pink-100/90 italic">
                                                                                        {item.text}
                                                                                    </p>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>

                                                        <div className="grid grid-cols-2 gap-3 mb-5">
                                                            <PrivateTag label="性癖" value={读取性癖(currentNPC) || '暂无记录'} color="text-pink-400" />
                                                            <PrivateTag label="敏感点" value={读取敏感点(currentNPC) || '暂无记录'} color="text-red-400" />
                                                        </div>

                                                        {/* Womb & Pregnancy Records (New Section) */}
                                                        <div className="bg-gradient-to-br from-pink-950/20 to-black/80 border border-pink-900/30 rounded-lg p-4 relative overflow-hidden group">
                                                            <div className="absolute -top-6 -right-6 w-24 h-24 bg-pink-600/5 rounded-full filter blur-xl group-hover:bg-pink-600/10 transition-colors"></div>
                                                            <div className="flex items-center justify-between mb-3 relative z-10">
                                                                <h5 className="text-xs text-pink-400/90 font-bold uppercase tracking-[0.2em] flex items-center gap-1.5">
                                                                    <span className="w-1 h-3 bg-pink-500/70 rounded-full"></span>
                                                                    子宫档案
                                                                </h5>
                                                                <span className="text-[10px] bg-black/60 border border-pink-900/50 px-1.5 py-0.5 rounded text-pink-300 font-mono shadow-inner tracking-wider">
                                                                    STATUS: {当前子宫档案?.状态 || 'UNKNOWN'}
                                                                </span>
                                                            </div>

                                                            <div className="mb-4 text-xs text-gray-400/80 flex items-center gap-2 bg-black/40 p-2 rounded border border-white/5 relative z-10">
                                                                <span className="shrink-0 text-pink-500/50">宫口状态</span>
                                                                <span className="text-pink-200 font-serif">{当前子宫档案?.宫口状态 || '紧闭'}</span>
                                                            </div>

                                                            <div className="relative z-10">
                                                                <h6 className="text-[9px] text-pink-500/60 uppercase tracking-widest mb-2 flex items-center gap-2">
                                                                    <span className="h-px flex-1 bg-pink-900/30"></span>
                                                                    内射记录
                                                                    <span className="h-px flex-1 bg-pink-900/30"></span>
                                                                </h6>
                                                                <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                                                                    {Array.isArray(当前子宫档案?.内射记录) && 当前子宫档案!.内射记录.length > 0 ? (
                                                                        当前子宫档案!.内射记录.map((rec, idx) => (
                                                                            <div key={idx} className="bg-black/60 p-2.5 rounded border border-pink-900/20 text-xs hover:border-pink-900/40 transition-colors">
                                                                                <div className="text-wuxia-gold/80 font-mono text-[10px] mb-1">[{rec.日期}]</div>
                                                                                <div className="text-pink-100/90 font-serif leading-relaxed mb-1.5">{rec.描述}</div>
                                                                                <div className="text-[9px] text-pink-400/60 flex items-center gap-1 pt-1 border-t border-pink-900/20">
                                                                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-3 h-3">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                                                                    </svg>
                                                                                    孕检期: {rec.怀孕判定日}
                                                                                </div>
                                                                            </div>
                                                                        ))
                                                                    ) : (
                                                                        <div className="flex flex-col items-center justify-center py-4 bg-black/20 rounded border border-dashed border-white/5 disabled">
                                                                            <span className="text-[10px] text-gray-600 font-mono tracking-widest">NO RECORDS</span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                        </div>
                                    )}

                                    {/* Male Secret Tab Panel */}
                                    {当前详情选项卡 === 'secret' && !展示女性私密档案 && 展示男性私密档案 && (
                                        <div className="space-y-6 animate-fadeIn">
                                                <div className="bg-gradient-to-br from-sky-950/20 to-black/60 p-5 border border-sky-700/40 rounded-xl relative overflow-hidden shadow-lg">
                                                    <h4 className="flex items-center gap-2 text-sky-200 font-serif font-bold mb-3 uppercase tracking-widest text-sm">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-sky-300/70"></span>
                                                        男性秘档
                                                    </h4>
                                                    <div className="space-y-3">
                                                        <PrivateTag label="男娘设定" value={读取男娘设定(currentNPC) || '暂无记录'} color="text-sky-300" />
                                                        <PrivateTag label="扶她设定" value={读取扶她设定(currentNPC) || '暂无记录'} color="text-sky-300" />
                                                        <首次亲密档案框 />
                                                        <亲密边界档案框 />
                                                        <div className="grid grid-cols-2 gap-3">
                                                            {香闺部位列表.map((item) => {
                                                                const result = 读取香闺秘档图片结果(currentNPC, item.key);
                                                                const imageUrl = 获取图片展示地址(result);
                                                                const modeKey = 生成香闺部位键(currentNPC.id, item.key);
                                                                const canShowImage = Boolean(imageUrl);
                                                                const mode = 香闺展示模式[modeKey] || (canShowImage ? 'image' : 'text');
                                                                return (
                                                                    <div key={item.key} className="p-2 rounded-lg border bg-black/60 border-sky-800/45 flex flex-col">
                                                                        <div className="flex items-center justify-between gap-2 mb-2">
                                                                            <div className="text-[10px] text-sky-200 tracking-widest font-bold whitespace-nowrap">{item.label}</div>
                                                                            <button
                                                                                type="button"
                                                                                disabled={!canShowImage}
                                                                                onClick={() => canShowImage && set香闺展示模式(prev => ({ ...prev, [modeKey]: mode === 'image' ? 'text' : 'image' }))}
                                                                                className={`text-[9px] px-1 py-0.5 rounded border whitespace-nowrap ${canShowImage ? 'border-sky-500/60 text-sky-200 hover:bg-sky-500/20 cursor-pointer' : 'border-gray-800 text-gray-600 cursor-default'}`}
                                                                            >
                                                                                {canShowImage ? (mode === 'image' ? '看文' : '看图') : '无图'}
                                                                            </button>
                                                                        </div>
                                                                        <div className={`w-full overflow-hidden rounded bg-black/40 border border-white/5 relative ${mode === 'image' && canShowImage ? 'aspect-square' : ''}`}>
                                                                            {mode === 'image' && canShowImage ? (
                                                                                <button type="button" className="absolute inset-0 block w-full h-full" onClick={() => 打开图片查看器(imageUrl, `${currentNPC.姓名}${item.label}特写`)}>
                                                                                    <img src={imageUrl} alt={`${currentNPC.姓名}${item.label}特写`} className="absolute inset-0 w-full h-full object-cover" />
                                                                                </button>
                                                                            ) : (
                                                                                <div className="p-3">
                                                                                    <p className="font-serif leading-relaxed text-xs text-sky-100/90 italic">{item.text}</p>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="grid grid-cols-2 gap-3">
                                                            <PrivateTag label="性癖" value={读取性癖(currentNPC) || '暂无记录'} color="text-pink-400" />
                                                            <PrivateTag label="敏感点" value={读取敏感点(currentNPC) || '暂无记录'} color="text-red-400" />
                                                        </div>
                                                    </div>
                                                </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center h-full text-gray-500 font-serif w-full absolute inset-0 z-10 bg-black/80">
                                <IconScroll size={64} className="mb-6 opacity-20 text-wuxia-gold filter drop-shadow-[0_0_15px_rgba(212,175,55,0.3)]" />
                                <span className="text-xl tracking-[0.5em] text-wuxia-gold/80 uppercase">请选择人物档案</span>
                                <span className="text-[10px] font-mono mt-4 opacity-50 border border-white/10 px-3 py-1 rounded">SELECT A CHARACTER FROM THE ROSTER</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {imageViewer && typeof document !== 'undefined' && createPortal((
                <div
                    className="fixed inset-0 z-[300] bg-black/95 backdrop-blur-sm flex items-center justify-end p-4 pr-8 animate-fadeIn cursor-pointer"
                    onClick={关闭图片查看器}
                >
                    <button
                        className="fixed right-5 top-5 z-[330] flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-red-600/95 text-white shadow-[0_0_24px_rgba(220,38,38,1)] backdrop-blur-md transition-all hover:scale-110 hover:bg-red-500 hover:shadow-[0_0_32px_rgba(220,38,38,1)]"
                        onClick={(e) => {
                            e.stopPropagation();
                            关闭图片查看器();
                        }}
                        aria-label="关闭图片预览"
                        title="关闭图片预览"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-7 h-7">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                    <div className="fixed right-5 top-20 z-[330] flex overflow-hidden rounded-full border border-white/20 bg-black/75 text-sm text-white shadow-lg backdrop-blur-md" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="px-4 py-2 hover:bg-white/15" onClick={() => 调整图片缩放(-0.25)} aria-label="缩小图片">-</button>
                        <button type="button" className="border-x border-white/15 px-4 py-2 hover:bg-white/15" onClick={() => setImageViewerZoom(1)} aria-label="重置缩放">{Math.round(imageViewerZoom * 100)}%</button>
                        <button type="button" className="px-4 py-2 hover:bg-white/15" onClick={() => 调整图片缩放(0.25)} aria-label="放大图片">+</button>
                    </div>
                    <div className="relative flex h-[calc(100vh-2rem)] w-[min(85vw,calc(100vw-2rem))] items-center justify-end overflow-auto rounded-lg shadow-[0_0_50px_rgba(212,175,55,0.15)] cursor-default" onClick={e => e.stopPropagation()}>
                        <img
                            src={imageViewer.src}
                            alt={imageViewer.alt}
                            className="max-w-[85vw] max-h-[calc(100vh-2rem)] object-contain rounded-lg transition-transform duration-150 origin-center"
                            style={{ transform: `scale(${imageViewerZoom})` }}
                        />
                    </div>
                </div>
            ), document.body)}
            <input ref={uploadInputRef} type="file" accept="image/*" className="hidden" onChange={处理上传文件} />
            {uploadNotice && typeof document !== 'undefined' && createPortal((
                <div className="fixed left-1/2 top-6 z-[100001] -translate-x-1/2 rounded-xl border px-4 py-2 text-sm shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur"
                    style={{
                        borderColor: uploadNotice.type === 'ok' ? 'rgba(212,175,55,0.45)' : 'rgba(248,113,113,0.45)',
                        backgroundColor: uploadNotice.type === 'ok' ? 'rgba(28,20,12,0.95)' : 'rgba(45,16,16,0.95)',
                        color: uploadNotice.type === 'ok' ? '#e8cf86' : '#fca5a5'
                    }}
                >
                    {uploadNotice.text}
                </div>
            ), document.body)}
            {imageUploadTarget && typeof document !== 'undefined' && createPortal((
                <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setImageUploadTarget(null)}>
                    <div className="w-full max-w-md rounded-2xl border border-wuxia-gold/30 bg-[#120d09] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)]" onClick={(event) => event.stopPropagation()}>
                        <div className="mb-4 flex items-start justify-between gap-3">
                            <div>
                                <div className="text-lg font-bold text-wuxia-gold">上传本地图片</div>
                                <div className="mt-1 text-xs text-gray-400">为 {imageUploadTarget.姓名 || '该角色'} 选择要替换的图片槽位，上传后立即生效。</div>
                            </div>
                            <button type="button" className="rounded-full border border-white/10 px-2 py-1 text-xs text-gray-300 hover:border-red-400/50 hover:text-red-200" onClick={() => setImageUploadTarget(null)}>关闭</button>
                        </div>
                        <div className="grid gap-2">
                            {NPC图片上传槽位选项.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition-all hover:border-wuxia-gold/50 hover:bg-wuxia-gold/10"
                                    onClick={() => 提交上传槽位(option.value)}
                                >
                                    <div className="text-sm font-bold text-gray-100">{option.label}</div>
                                    <div className="mt-1 text-xs text-gray-400">{option.description}</div>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            ), document.body)}
            {imageRetryTarget && typeof document !== 'undefined' && createPortal((
                <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setImageRetryTarget(null)}>
                    <div className="w-full max-w-md rounded-2xl border border-wuxia-gold/30 bg-[#120d09] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)]" onClick={(event) => event.stopPropagation()}>
                        <div className="mb-4 flex items-start justify-between gap-3">
                            <div>
                                <div className="text-lg font-bold text-wuxia-gold">选择重绘构图</div>
                                <div className="mt-1 text-xs text-gray-400">为 {imageRetryTarget.姓名 || '该角色'} 选择本次要重新生成的图片类型。</div>
                            </div>
                            <button type="button" className="rounded-full border border-white/10 px-2 py-1 text-xs text-gray-300 hover:border-red-400/50 hover:text-red-200" onClick={() => setImageRetryTarget(null)}>关闭</button>
                        </div>
                        <div className="grid gap-2">
                            {NPC重绘构图选项.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition-all hover:border-wuxia-gold/50 hover:bg-wuxia-gold/10"
                                    onClick={() => 提交重绘选择(option.value)}
                                >
                                    <div className="text-sm font-bold text-gray-100">{option.label}</div>
                                    <div className="mt-1 text-xs text-gray-400">{option.description}</div>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            ), document.body)}
        </div>
    );
};

export default SocialModal;
