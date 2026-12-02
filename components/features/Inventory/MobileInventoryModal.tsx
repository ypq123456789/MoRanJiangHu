import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getRarityNameClass, getRarityStyles } from '../../ui/rarityStyles';
import {
    自动装备最佳装备,
    装备物品到角色,
    卸下角色装备,
    是否可装备物品,
    获取物品可装备槽位,
    获取装备槽位标签
} from '../../../utils/equipmentActions';
import { 获取物品已选图标地址, 物品已在图库中, 提取图库物品名称, 查询用户图库图片 } from '../../../utils/itemImage';
import type { 用户图库条目 } from '../../../services/dbService';
import { 获取物品明细分组 } from '../../../utils/rulebook';
import { 是否杂物类物品, 是否装备类物品 } from '../../../utils/inventoryActions';
import { 获取题材界面文案 } from '../../../utils/resourceLabels';
import { 获取世界观BaseAmount单位标签, 获取世界观货币卡片信息, 获取背包货币物品聚合列表, 获取货币显示模式, 获取货币完整单位标签, 获取角色金钱BaseAmount, 计算货币物品兑换底层总值, 底层总值转角色金钱, 是否货币类物品, 格式化世界观BaseAmount } from '../../../utils/currencyDisplay';

interface Props {
    character: any;
    openingConfig?: any;
    onClose: () => void;
    onCharacterChange?: (nextCharacter: any) => void;
    onSellItem?: (itemId: string) => { ok: boolean; message: string } | undefined;
    onDiscardItem?: (itemId: string) => { ok: boolean; message: string } | undefined;
    onSellAllMisc?: () => { ok: boolean; message: string } | undefined;
    onDiscardAllMisc?: () => { ok: boolean; message: string } | undefined;
    onRegenerateItemImage?: (item: any, extraPrompt?: string) => Promise<void> | undefined;
    onSaveItemToGallery?: (item: any) => Promise<void> | void;
    onNavigateToGallery?: () => void;
    initialSelectedItemRef?: string;
}

type ItemCategory = '全部' | '装备' | '任务道具' | '消耗品' | '材料' | '秘籍' | '杂物';

const TYPE_ORDER = ['武器', '防具', '饰品', '储物', '任务道具', '秘籍', '消耗品', '材料', '杂物', '杂项'];
const QUALITY_ORDER = ['传说', '绝世', '极品', '上品', '良品', '凡品'];
const CATEGORIES: ItemCategory[] = ['全部', '装备', '任务道具', '消耗品', '材料', '秘籍', '杂物'];

const getSafeNumber = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const getSafeText = (value: unknown, fallback = '') => (
    typeof value === 'string' ? value.trim() : fallback
);

const getCategoryCount = (items: any[], category: ItemCategory) => {
    if (category === '全部') return items.length;
    if (category === '装备') return items.filter(是否装备类物品).length;
    if (category === '杂物') return items.filter(是否杂物类物品).length;
    if (category === '材料') return items.filter((item) => { const t = getSafeText(item?.类型); return t === '材料' || t.startsWith('货币:'); }).length;
    return items.filter((item) => getSafeText(item?.类型) === category).length;
};

const renderItemIcon = (type: string, className: string) => {
    const props = { className, fill: 'currentColor', viewBox: '0 0 24 24', xmlns: 'http://www.w3.org/2000/svg' };
    switch (type) {
        case '武器':
            return <svg {...props}><path d="M12 1L9 9h2v7H7v2h4v4h2v-4h4v-2h-4V9h2L12 1z" /></svg>;
        case '任务道具':
            return <svg {...props}><path d="M7 3h10l2 3v15H5V6l2-3zm1 5h8V6H8v2zm0 4h8v2H8v-2zm0 4h5v2H8v-2z" /></svg>;
        case '防具':
            return <svg {...props}><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z" /></svg>;
        case '储物':
            return <svg {...props}><path d="M9 7C9 5.3 10.3 4 12 4C13.7 4 15 5.3 15 7H17C18.1 7 19 7.9 19 9V19C19 20.1 18.1 21 17 21H7C5.9 21 5 20.1 5 19V9C5 7.9 5.9 7 7 7H9ZM11 7H13C13 6.4 12.6 6 12 6C11.4 6 11 6.4 11 7ZM8 11V13H16V11H8Z" /></svg>;
        case '饰品':
            return <svg {...props}><path d="M12 2C7.03 2 3 6.03 3 11c0 4.97 4.03 9 9 9s9-4.03 9-9c0-4.97-4.03-9-9-9zm0 16c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7zm0-12c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z" /></svg>;
        case '消耗品':
            return <svg {...props}><path d="M15 6v2H9V6h6zm-2-2V2h-2v2h-2v2h6V4h-2zM9 10v8c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-8H9zm2 8v-6h2v6h-2z" /></svg>;
        case '秘籍':
            return <svg {...props}><path d="M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h4.18c.42 1.16 1.54 2 2.82 2s2.4-.84 2.82-2H19c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 15.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm0-4c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" /></svg>;
        case '材料':
            return <svg {...props}><path d="M12 2C7.5 2 4 6.5 4 12s3.5 10 8 10 8-4.5 8-10-3.5-10-8-10zm0 18c-3.5 0-6-3.5-6-8s2.5-8 6-8 6 3.5 6 8-2.5 8-6 8zM12 6c-1.5 0-3 1.5-3 3s1.5 3 3 3 3-1.5 3-3-1.5-3-3-3z" /></svg>;
        default:
            return <svg {...props}><path d="M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z" /></svg>;
    }
};

const ItemIconImage: React.FC<{
    src: string;
    alt: string;
    fallback: React.ReactNode;
    className?: string;
    onClick?: React.MouseEventHandler<HTMLImageElement>;
}> = ({ src, alt, fallback, className = 'h-full w-full object-cover', onClick }) => {
    const [failed, setFailed] = useState(false);
    if (!src || failed) return <>{fallback}</>;
    return (
        <img
            src={src}
            alt={alt}
            className={className}
            loading="lazy"
            onError={() => setFailed(true)}
            onClick={onClick}
        />
    );
};

const MobileDetailMetricCard: React.FC<{ groupTitle: string; entry: any }> = ({ groupTitle, entry }) => (
    <div className="group relative rounded border border-gray-700 bg-black/25 px-2.5 py-2 focus-within:border-wuxia-gold/60">
        <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
                <div className="truncate text-[11px] font-semibold text-gray-100">{entry.标签}</div>
                <div className="mt-1 truncate font-mono text-sm font-bold text-amber-200">{entry.数值}</div>
            </div>
            <button
                type="button"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-wuxia-gold/35 bg-wuxia-gold/10 text-xs font-bold text-wuxia-gold"
                aria-label={`${entry.标签}说明`}
            >
                ?
            </button>
        </div>
        <div className="pointer-events-none absolute bottom-[calc(100%+6px)] right-0 z-[100] hidden w-72 max-w-[calc(100vw-3rem)] rounded border border-wuxia-gold/45 bg-[#14110a] p-3 text-xs leading-5 text-amber-50 shadow-2xl group-hover:block group-focus-within:block">
            <div className="mb-1 text-[10px] font-bold tracking-[0.14em] text-wuxia-gold">{groupTitle} · {entry.标签}</div>
            {entry.依据}
        </div>
    </div>
);

const MobileInventoryModal: React.FC<Props> = ({ character, openingConfig, onClose, onCharacterChange, onSellItem, onDiscardItem, onSellAllMisc, onDiscardAllMisc, onRegenerateItemImage, onSaveItemToGallery, onNavigateToGallery, initialSelectedItemRef = '' }) => {
    const [activeCategory, setActiveCategory] = useState<ItemCategory>('全部');
    const [selectedItem, setSelectedItem] = useState<any | null>(null);
    const [actionMessage, setActionMessage] = useState('');
    const [imageViewer, setImageViewer] = useState<{ src: string; alt: string } | null>(null);
    const [customPrompt, setCustomPrompt] = useState('');
    const [galleryStatus, setGalleryStatus] = useState<'idle' | 'checking' | 'saving' | 'saved' | 'in-gallery'>('idle');
    const [galleryOverwriteTarget, setGalleryOverwriteTarget] = useState<用户图库条目 | null>(null);
    const 界面文案 = 获取题材界面文案(openingConfig?.题材模式, openingConfig?.modeRuntimeProfile);

    const items = Array.isArray(character?.物品列表) ? character.物品列表 : [];
    const totalWeight = getSafeNumber(character?.当前负重);
    const maxWeight = getSafeNumber(character?.最大负重, 50);
    const isOverloaded = totalWeight > maxWeight;

    const displayItems = useMemo(() => {
        const filtered = items.filter((item: any) => {
            const type = getSafeText(item?.类型);
            if (activeCategory === '全部') return true;
            if (activeCategory === '装备') return 是否装备类物品(item);
            if (activeCategory === '杂物') return 是否杂物类物品(item);
            if (activeCategory === '材料') return type === '材料' || type.startsWith('货币:');
            return type === activeCategory;
        });

        return [...filtered].sort((a, b) => {
            const leftType = TYPE_ORDER.indexOf(getSafeText(a?.类型));
            const rightType = TYPE_ORDER.indexOf(getSafeText(b?.类型));
            if (leftType !== rightType) return Math.max(leftType, 0) - Math.max(rightType, 0);

            const leftQuality = QUALITY_ORDER.indexOf(getSafeText(a?.品质));
            const rightQuality = QUALITY_ORDER.indexOf(getSafeText(b?.品质));
            if (leftQuality !== rightQuality) return Math.max(leftQuality, 0) - Math.max(rightQuality, 0);

            return getSafeText(a?.名称).localeCompare(getSafeText(b?.名称), 'zh-Hans-CN');
        });
    }, [activeCategory, items]);
    React.useEffect(() => {
        if (!selectedItem) return;
        const itemRef = getSafeText(selectedItem?.ID) || getSafeText(selectedItem?.名称);
        const freshItem = items.find((item: any) => item?.ID === itemRef || item?.名称 === itemRef);
        if (freshItem && freshItem !== selectedItem) setSelectedItem(freshItem);
    }, [items, selectedItem]);
    React.useEffect(() => {
        const targetRef = getSafeText(initialSelectedItemRef);
        if (!targetRef) return;
        const normalizedTarget = targetRef.replace(/[《》【】\[\]「」『』“”"']/g, '').replace(/\s+/g, '');
        const matched = items.find((item: any) => {
            const id = getSafeText(item?.ID).replace(/\s+/g, '');
            const name = getSafeText(item?.名称).replace(/\s+/g, '');
            return id === targetRef || name === targetRef || id === normalizedTarget || name === normalizedTarget;
        });
        if (matched) {
            setSelectedItem(matched);
            const type = getSafeText(matched?.类型);
            if (是否装备类物品(matched)) setActiveCategory('装备');
            else if (type === '任务道具' || type === '消耗品' || type === '材料' || type === '秘籍') setActiveCategory(type as ItemCategory);
            else if (是否杂物类物品(matched)) setActiveCategory('杂物');
            else setActiveCategory('全部');
        }
    }, [initialSelectedItemRef, items]);
    const selectedEquipSlots = selectedItem ? 获取物品可装备槽位(selectedItem) : [];
    const selectedCanEquip = selectedItem ? 是否可装备物品(selectedItem) : false;
    const currencyMode = 获取货币显示模式(openingConfig, character);
    const legacyValueUnit = 获取货币完整单位标签('铜钱', currencyMode);
    const valueUnit = 获取世界观BaseAmount单位标签(openingConfig, character, legacyValueUnit);
    const 货币卡片 = 获取世界观货币卡片信息(openingConfig, character);
    const 货币物品列表 = useMemo(() => 获取背包货币物品聚合列表(items), [items]);
    const selectedDetailGroups = selectedItem ? 获取物品明细分组(selectedItem, { 价值单位: valueUnit }) : [];
    const selectedCanExchange = Boolean(selectedItem) && 是否货币类物品(selectedItem);
    const 待兑换总值 = selectedCanExchange
        ? 计算货币物品兑换底层总值(selectedItem, openingConfig?.modeRuntimeProfile ?? null, currencyMode)
        : 0;
    const 待兑换文本 = 格式化世界观BaseAmount(待兑换总值, openingConfig, character, `${待兑换总值.toLocaleString()} ${legacyValueUnit}`);

    const applyCharacterChange = (nextCharacter: any, selectedItemRef?: string) => {
        onCharacterChange?.(nextCharacter);
        if (selectedItemRef) {
            const nextItem = Array.isArray(nextCharacter?.物品列表)
                ? nextCharacter.物品列表.find((item: any) => item?.ID === selectedItemRef || item?.名称 === selectedItemRef)
                : null;
            if (nextItem) setSelectedItem(nextItem);
        }
    };

    const handleEquipBest = () => {
        if (!onCharacterChange) return;
        const nextCharacter = 自动装备最佳装备(character);
        applyCharacterChange(nextCharacter, getSafeText(selectedItem?.ID) || getSafeText(selectedItem?.名称));
        setActionMessage('已自动换上当前最优装备');
    };

    const handleEquipSelected = () => {
        if (!selectedItem || !onCharacterChange) return;
        const itemRef = getSafeText(selectedItem?.ID) || getSafeText(selectedItem?.名称);
        const nextCharacter = 装备物品到角色(character, itemRef, selectedEquipSlots[0]);
        applyCharacterChange(nextCharacter, itemRef);
        setActionMessage(`已装备到${获取装备槽位标签(selectedEquipSlots[0])}`);
    };

    const handleUnequipSelected = () => {
        if (!selectedItem || !onCharacterChange) return;
        const itemRef = getSafeText(selectedItem?.ID) || getSafeText(selectedItem?.名称);
        const nextCharacter = 卸下角色装备(character, itemRef);
        applyCharacterChange(nextCharacter, itemRef);
        setActionMessage('已卸下装备');
    };

    const handleSellSelected = () => {
        if (!selectedItem || !onSellItem) return;
        const itemRef = getSafeText(selectedItem?.ID);
        if (!itemRef) return;
        const result = onSellItem(itemRef);
        setActionMessage((result && result.message) || '已送入拍卖行寄卖');
        if (!result || result.ok) setSelectedItem(null);
    };

    const handleDiscardSelected = () => {
        if (!selectedItem || !onDiscardItem) return;
        const itemRef = getSafeText(selectedItem?.ID);
        if (!itemRef) return;
        const result = onDiscardItem(itemRef);
        setActionMessage((result && result.message) || '已丢弃物品');
        if (!result || result.ok) setSelectedItem(null);
    };

    const handleExchangeSelected = () => {
        if (!selectedItem || !onCharacterChange) return;
        const itemRef = getSafeText(selectedItem?.ID) || getSafeText(selectedItem?.名称);
        const nextCharacter = JSON.parse(JSON.stringify(character)) as any;
        nextCharacter.物品列表 = Array.isArray(nextCharacter?.物品列表) ? nextCharacter.物品列表 : [];
        const itemIndex = nextCharacter.物品列表.findIndex((item: any) => item?.ID === itemRef || item?.名称 === itemRef);
        const item = itemIndex >= 0 ? nextCharacter.物品列表[itemIndex] : null;
        if (!item || !是否货币类物品(item)) {
            setActionMessage('此物品不是可兑换的货币');
            return;
        }
        const 兑换总值 = 计算货币物品兑换底层总值(item, openingConfig?.modeRuntimeProfile ?? null, currencyMode);
        if (兑换总值 <= 0) {
            setActionMessage('该货币没有可兑换的余额');
            return;
        }
        const 现有总值 = 获取角色金钱BaseAmount(nextCharacter?.金钱, openingConfig?.modeRuntimeProfile ?? null, currencyMode);
        nextCharacter.金钱 = 底层总值转角色金钱(现有总值 + 兑换总值, openingConfig?.modeRuntimeProfile ?? null, currencyMode);
        nextCharacter.物品列表.splice(itemIndex, 1);
        nextCharacter.当前负重 = nextCharacter.物品列表.reduce((sum: number, it: any) => (
            sum + getSafeNumber(it?.重量) * getSafeNumber(it?.堆叠数量, 1)
        ), 0);
        onCharacterChange(nextCharacter);
        setSelectedItem(null);
        setActionMessage(`已兑换 ${待兑换文本} 并入账`);
    };

    const handleRegenerateSelectedImage = async () => {
        if (!selectedItem || !onRegenerateItemImage) return;
        const extraPrompt = customPrompt.trim();
        try {
            await onRegenerateItemImage(selectedItem, extraPrompt);
            setActionMessage(extraPrompt ? '已提交自定义提示词重生图' : '已提交物品重生图');
        } catch {
            setActionMessage('重生图失败');
        }
    };

    const 检查图库状态 = React.useCallback(async () => {
        if (!selectedItem || !openingConfig?.题材模式) {
            setGalleryStatus('idle');
            return;
        }
        const itemName = 提取图库物品名称(selectedItem);
        if (!itemName) {
            setGalleryStatus('idle');
            return;
        }
        setGalleryStatus('checking');
        try {
            const exists = await 物品已在图库中(
                selectedItem,
                openingConfig.题材模式,
                openingConfig?.modeRuntimeProfile?.identity?.modeId || ''
            );
            setGalleryStatus(exists ? 'in-gallery' : 'idle');
        } catch {
            setGalleryStatus('idle');
        }
    }, [selectedItem, openingConfig?.题材模式, openingConfig?.modeRuntimeProfile?.identity?.modeId]);

    React.useEffect(() => {
        检查图库状态();
    }, [检查图库状态]);

    const handleSaveToGallery = async () => {
        if (!selectedItem || !onSaveItemToGallery) return;
        const hasIcon = Boolean(获取物品已选图标地址(selectedItem));
        if (!hasIcon) return;

        const itemName = 提取图库物品名称(selectedItem);
        if (itemName && openingConfig?.题材模式) {
            try {
                const existing = await 查询用户图库图片(
                    selectedItem,
                    openingConfig.题材模式,
                    openingConfig?.modeRuntimeProfile?.identity?.modeId || ''
                );
                if (existing?.assetId) {
                    setGalleryOverwriteTarget(existing);
                    return;
                }
            } catch {
                // 查询失败时直接存入
            }
        }

        setGalleryStatus('saving');
        try {
            await onSaveItemToGallery(selectedItem);
            setGalleryStatus('saved');
            setActionMessage('已存入用户图库');
            setTimeout(() => setGalleryStatus('in-gallery'), 1500);
        } catch {
            setGalleryStatus('idle');
            setActionMessage('存入图库失败');
        }
    };

    const handleConfirmOverwrite = async () => {
        if (!selectedItem || !onSaveItemToGallery) return;
        setGalleryOverwriteTarget(null);
        setGalleryStatus('saving');
        try {
            await onSaveItemToGallery(selectedItem);
            setGalleryStatus('saved');
            setActionMessage('已更新用户图库');
            setTimeout(() => setGalleryStatus('in-gallery'), 1500);
        } catch {
            setGalleryStatus('idle');
            setActionMessage('更新图库失败');
        }
    };

    const handleSellAllMisc = () => {
        if (!onSellAllMisc) return;
        const result = onSellAllMisc();
        setActionMessage((result && result.message) || '已一键寄售杂物');
        if (!result || result.ok) setSelectedItem(null);
    };

    const handleDiscardAllMisc = () => {
        if (!onDiscardAllMisc) return;
        const result = onDiscardAllMisc();
        setActionMessage((result && result.message) || '已一键丢弃杂物');
        if (!result || result.ok) setSelectedItem(null);
    };

    return (
        <div className="inventory-modal-body mobile-inventory-modal-body fixed inset-0 z-[200] flex items-center justify-center p-4 animate-fadeIn" style={{ backgroundColor: 'rgba(0,0,0,0.65)' }}>
            <div className="relative flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden rounded-xl border border-gray-700 bg-gray-900 shadow-2xl">
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-gray-800 bg-black/40 px-4">
                    <span className="font-bold tracking-wider text-gray-200">{界面文案.标题.背包}</span>
                    <div className="flex items-center gap-3">
                        <span className={`text-xs font-mono ${isOverloaded ? 'text-red-500' : 'text-gray-500'}`}>
                            {totalWeight}/{maxWeight}斤
                        </span>
                        <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white active:bg-white/15" aria-label="关闭">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-gray-800 bg-black/20 px-3 py-2 no-scrollbar">
                    <button
                        type="button"
                        onClick={handleEquipBest}
                        disabled={!onCharacterChange}
                        className="shrink-0 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-100 disabled:opacity-40"
                    >
                        最佳
                    </button>
                    {CATEGORIES.map((category) => (
                        <button
                            key={category}
                            type="button"
                            onClick={() => {
                                setActiveCategory(category);
                                setSelectedItem(null);
                            }}
                            className={`shrink-0 rounded-md border px-3 py-1 text-xs font-bold transition-all ${
                                activeCategory === category
                                    ? 'border-gray-600 bg-gray-800 text-gray-200'
                                    : 'border-transparent text-gray-500 hover:text-gray-300'
                            }`}
                        >
                            {category} {getCategoryCount(items, category)}
                        </button>
                    ))}
                    {onSellAllMisc ? (
                        <button
                            type="button"
                            onClick={handleSellAllMisc}
                            disabled={getCategoryCount(items, '杂物') <= 0}
                            className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-100 disabled:opacity-40"
                        >
                            杂物全售
                        </button>
                    ) : null}
                    <button
                        type="button"
                        onClick={handleDiscardAllMisc}
                        disabled={!onDiscardAllMisc || getCategoryCount(items, '杂物') <= 0}
                        className="shrink-0 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-bold text-red-100 disabled:opacity-40"
                    >
                        杂物全弃
                    </button>
                </div>

                <div className="shrink-0 border-b border-gray-800 bg-black/15 px-3 py-3">
                    <div className="rounded-lg border border-wuxia-gold/10 bg-black/25 px-3 py-2.5">
                        <div className="text-[10px] font-bold tracking-[0.22em] text-wuxia-gold/80">{货币卡片.title}</div>
                        <div className="mt-1 text-xs leading-5 text-gray-200">{货币卡片.summary}</div>
                        <div className="mt-1.5 text-[11px] leading-5 text-gray-400">{货币卡片.exchangeHint}</div>
                        {货币物品列表.length > 0 ? (
                            <div className="mt-2.5 border-t border-white/10 pt-2.5">
                                <div className="mb-1.5 text-[10px] font-bold tracking-[0.16em] text-gray-500">货币持有</div>
                                <div className="space-y-1.5">
                                    {货币物品列表.map((entry) => (
                                        <div key={entry.类型} className="rounded border border-white/8 bg-black/20 px-2 py-1.5">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="truncate text-gray-100">{entry.名称}</span>
                                                <span className="font-mono text-wuxia-gold">x{entry.数量.toLocaleString()}</span>
                                            </div>
                                            <div className="mt-0.5 text-[10px] text-gray-500">分类：{entry.分类名}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-black/10 p-2 space-y-2">
                    {displayItems.length > 0 ? displayItems.map((item, index) => {
                        const count = getSafeNumber(item?.堆叠数量, 1);
                        const styles = getRarityStyles(getSafeText(item?.品质));
                        const name = getSafeText(item?.名称, '未命名物品');
                        const description = getSafeText(item?.描述);
                        const isEquipped = Boolean(item?.当前装备部位);
                        const key = String(item?.ID ?? `${name}-${index}`);
                        const itemIconImage = 获取物品已选图标地址(item);

                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setSelectedItem(item)}
                                title={description || name}
                                className={`relative flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-all active:scale-95 ${styles.border} ${styles.bg}`}
                            >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-gray-800 bg-black/60">
                                    {itemIconImage ? (
                                        <ItemIconImage
                                            src={itemIconImage}
                                            alt={name}
                                            fallback={renderItemIcon(getSafeText(item?.类型), `w-6 h-6 opacity-80 ${styles.text}`)}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                setImageViewer({ src: itemIconImage, alt: name });
                                            }}
                                        />
                                    ) : (
                                        renderItemIcon(getSafeText(item?.类型), `w-6 h-6 opacity-80 ${styles.text}`)
                                    )}
                                </div>

                                <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className={`truncate text-xs ${getRarityNameClass(getSafeText(item?.品质))}`}>{name}</div>
                                        <span className="rounded bg-black/40 px-1 text-[10px] font-mono text-gray-400">x{count}</span>
                                    </div>
                                    <div className="mt-1 flex justify-between text-[10px] text-gray-500">
                                        <span className="flex gap-2">
                                            <span className={`${styles.text} ${styles.glow}`}>{getSafeText(item?.品质, '未知')}</span>
                                            {isEquipped ? <span className="text-blue-500">已装备</span> : null}
                                        </span>
                                        <span className="font-mono">{getSafeNumber(item?.重量)}斤</span>
                                    </div>
                                </div>
                            </button>
                        );
                    }) : (
                        <div className="flex flex-col items-center justify-center gap-2 py-10 text-gray-500 opacity-40">
                            <span className="text-3xl">空</span>
                            <span className="text-xs">当前分类下没有物品</span>
                        </div>
                    )}
                </div>

                {selectedItem ? (
                    <div className="absolute inset-0 z-10 flex flex-col bg-gray-900/95 animate-slideInRight">
                        <div className="flex h-10 shrink-0 items-center justify-between border-b border-gray-800 bg-black/20 px-4">
                            <div className="flex min-w-0 items-center gap-2">
                                {获取物品已选图标地址(selectedItem) ? (
                                    <button
                                        type="button"
                                        onClick={() => setImageViewer({ src: 获取物品已选图标地址(selectedItem), alt: getSafeText(selectedItem?.名称, '物品图标') })}
                                        className="h-8 w-8 shrink-0 overflow-hidden rounded border border-gray-700"
                                        aria-label={`放大查看${getSafeText(selectedItem?.名称, '物品图标')}`}
                                    >
                                        <ItemIconImage
                                            src={获取物品已选图标地址(selectedItem)}
                                            alt={getSafeText(selectedItem?.名称, '物品图标')}
                                            fallback={renderItemIcon(getSafeText(selectedItem?.类型), 'w-5 h-5 opacity-80 text-gray-300')}
                                        />
                                    </button>
                                ) : null}
                                <div className="min-w-0 truncate text-sm text-gray-100">
                                    <span className={getRarityNameClass(getSafeText(selectedItem?.品质))}>
                                        {getSafeText(selectedItem?.名称, '未命名物品')}
                                    </span>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSelectedItem(null)}
                                    className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300 active:bg-gray-700"
                                >
                                    返回
                                </button>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-700 bg-black/35 text-gray-300 active:border-red-300 active:text-red-200"
                                    aria-label="关闭物品"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 space-y-4 overflow-y-auto bg-black/10 p-4 text-xs text-gray-300">
                            <p className="rounded bg-black/20 p-2 leading-relaxed opacity-80">
                                {getSafeText(selectedItem?.描述, '暂无描述')}
                            </p>

                            <div className="space-y-2 rounded border border-gray-800/50 bg-black/20 p-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold tracking-[0.16em] text-wuxia-gold">属性与依据</span>
                                    <span className="text-[10px] text-gray-300">点按 ? 查看</span>
                                </div>
                                {selectedDetailGroups.map((group) => (
                                    <div key={group.标题}>
                                        <div className="mb-1 text-[10px] font-bold tracking-[0.16em] text-wuxia-gold/85">{group.标题}</div>
                                        <div className="grid grid-cols-2 gap-2">
                                            {group.条目.map((entry) => (
                                                <MobileDetailMetricCard key={`${group.标题}-${entry.标签}`} groupTitle={group.标题} entry={entry} />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded border border-emerald-500/20 bg-emerald-500/5 p-2">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-emerald-200">图标操作</span>
                                    <span className="truncate text-[10px] text-gray-500">{onSellItem ? '可重生图或进入拍卖行' : '可重生图或存入个人图库'}</span>
                                </div>
                                <textarea
                                    value={customPrompt}
                                    onChange={(event) => setCustomPrompt(event.target.value)}
                                    placeholder="可选：输入额外提示词"
                                    className="mb-2 h-16 w-full resize-none rounded border border-gray-700 bg-black/25 px-2 py-1.5 text-xs leading-5 text-gray-100 outline-none placeholder:text-gray-500 focus:border-cyan-400/60"
                                />
                                <div className={`grid ${onSellItem ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                                    <button
                                        type="button"
                                        onClick={handleRegenerateSelectedImage}
                                        disabled={!onRegenerateItemImage}
                                        className="rounded bg-cyan-700/40 px-3 py-2 text-xs font-bold text-cyan-100 disabled:opacity-40"
                                    >
                                        重生图
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveToGallery}
                                        disabled={!onSaveItemToGallery || galleryStatus === 'checking' || galleryStatus === 'saving' || galleryStatus === 'saved'}
                                        className="rounded bg-violet-700/40 px-3 py-2 text-xs font-bold text-violet-100 disabled:opacity-40"
                                    >
                                        {galleryStatus === 'checking' ? '检查中' : galleryStatus === 'saving' ? '存入中' : galleryStatus === 'saved' ? '已存入' : galleryStatus === 'in-gallery' ? '更新' : '存图'}
                                        </button>
                                        {(galleryStatus === 'saved' || galleryStatus === 'in-gallery') && onNavigateToGallery ? (
                                            <button
                                                type="button"
                                                onClick={onNavigateToGallery}
                                                className="rounded bg-violet-800/40 px-2 py-2 text-[10px] font-bold text-violet-200 underline"
                                            >
                                                查看图库≫
                                            </button>
                                        ) : null}
                                        {onSellItem ? (
                                            <button
                                                type="button"
                                                onClick={handleSellSelected}
                                                className="rounded bg-emerald-700/40 px-3 py-2 text-xs font-bold text-emerald-100"
                                            >
                                                出售
                                            </button>
                                        ) : null}
                                </div>
                            </div>

                            <div className="rounded border border-red-500/20 bg-red-500/5 p-2">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-red-200">直接丢弃</span>
                                    <span className="truncate text-[10px] text-gray-500">从背包移除</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleDiscardSelected}
                                    disabled={!onDiscardItem}
                                    className="w-full rounded bg-red-700/40 px-3 py-2 text-xs font-bold text-red-100 disabled:opacity-40"
                                >
                                    丢弃
                                </button>
                            </div>

                            {selectedCanEquip ? (
                                <div className="rounded border border-amber-500/20 bg-amber-500/5 p-2">
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold text-amber-200">装备操作</span>
                                        <span className="truncate text-[10px] text-gray-500">
                                            {selectedItem?.当前装备部位 ? `当前：${selectedItem.当前装备部位}` : selectedEquipSlots.map(获取装备槽位标签).join(' / ')}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={handleEquipSelected}
                                            disabled={!onCharacterChange}
                                            className="rounded bg-emerald-700/40 px-3 py-2 text-xs font-bold text-emerald-100 disabled:opacity-40"
                                        >
                                            装备
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleUnequipSelected}
                                            disabled={!onCharacterChange || !selectedItem?.当前装备部位}
                                            className="rounded bg-sky-700/40 px-3 py-2 text-xs font-bold text-sky-100 disabled:opacity-40"
                                        >
                                            卸下
                                        </button>
                                    </div>
                                    {actionMessage ? (
                                        <div className="mt-2 truncate text-[10px] text-amber-200/80">{actionMessage}</div>
                                    ) : null}
                                </div>
                            ) : null}

                            {selectedCanExchange ? (
                                <div className="rounded border border-yellow-500/25 bg-yellow-500/5 p-2">
                                    <div className="mb-2 flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold text-yellow-200">货币兑换</span>
                                        <span className="truncate text-[10px] text-gray-500">兑换后从背包移除</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleExchangeSelected}
                                        disabled={!onCharacterChange || 待兑换总值 <= 0}
                                        className="w-full rounded bg-yellow-600/40 px-3 py-2 text-xs font-bold text-yellow-100 disabled:opacity-40"
                                    >
                                        兑换为金钱（{待兑换文本}）
                                    </button>
                                </div>
                            ) : null}
                        </div>
                    </div>
                ) : null}
            </div>
            {imageViewer && typeof document !== 'undefined' && createPortal((
                <div
                    className="fixed inset-0 z-[360] flex items-center justify-center p-3 backdrop-blur-sm"
                    style={{ backgroundColor: 'rgba(0,0,0,0.88)' }}
                    onClick={() => setImageViewer(null)}
                    role="dialog"
                    aria-label="物品图片预览"
                >
                    <button
                        type="button"
                        onClick={() => setImageViewer(null)}
                        className="fixed z-[380] flex h-14 min-h-[56px] w-14 min-w-[56px] items-center justify-center rounded-full border-[3px] border-white bg-red-600 text-white shadow-[0_0_32px_rgba(220,38,38,0.9)] transition active:scale-95"
                        style={{ top: 'max(env(safe-area-inset-top, 0px), 14px)', right: 'max(env(safe-area-inset-right, 0px), 14px)' }}
                        aria-label="关闭图片预览"
                        title="关闭图片预览"
                    >
                        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.6} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                    <button
                        type="button"
                        onClick={() => setImageViewer(null)}
                        className="fixed left-1/2 z-[380] -translate-x-1/2 rounded-full border-2 border-white bg-red-600/95 px-5 py-2 text-sm font-bold tracking-widest text-white shadow-[0_0_16px_rgba(220,38,38,0.75)]"
                        style={{ bottom: 'max(env(safe-area-inset-bottom, 0px), 20px)' }}
                    >
                        关闭预览
                    </button>
                    <div className="relative max-h-full max-w-[92vw]" onClick={(event) => event.stopPropagation()}>
                        <img src={imageViewer.src} alt={imageViewer.alt} className="max-h-[82vh] max-w-[92vw] rounded-lg border border-white/25 object-contain shadow-2xl" />
                    </div>
                </div>
            ), document.body)}
            {galleryOverwriteTarget && typeof document !== 'undefined' && createPortal((
                <div
                    className="fixed inset-0 z-[390] flex items-center justify-center p-4 backdrop-blur-sm"
                    style={{ backgroundColor: 'rgba(0,0,0,0.88)' }}
                    onClick={() => setGalleryOverwriteTarget(null)}
                    role="dialog"
                    aria-label="确认更新图库"
                >
<div className="w-full max-w-md rounded-2xl border border-white/15 bg-gray-900 p-5 shadow-2xl [html[data-theme='day']_&]:border-gray-300 [html[data-theme='day']_&]:bg-white [html[data-theme='day']_&]:shadow-[0_18px_50px_rgba(0,0,0,0.22)]" onClick={(event) => event.stopPropagation()}>
                        <h3 className="mb-3 text-base font-bold text-white [html[data-theme='day']_&]:text-gray-900">确认更新图库图片？</h3>
                            <p className="mb-3 text-xs text-gray-300 [html[data-theme='day']_&]:text-gray-600">
                            物品：{selectedItem?.名称 || '未知'} ({openingConfig?.题材模式}·{selectedItem?.类型 || '未知'})
                        </p>
                        <div className="mb-3 flex items-center gap-3">
                            <div className="flex-1 text-center">
                                <p className="mb-1 text-[10px] text-gray-400 [html[data-theme='day']_&]:text-gray-500">旧图</p>
                                {galleryOverwriteTarget.thumbnailDataUrl ? (
                                    <img src={galleryOverwriteTarget.thumbnailDataUrl} alt="旧图" className="mx-auto max-h-28 rounded border border-white/15 object-contain [html[data-theme='day']_&]:border-gray-300" />
                                ) : (
                                    <div className="mx-auto flex h-28 w-28 items-center justify-center rounded border border-white/15 bg-black/30 text-[10px] text-gray-500 [html[data-theme='day']_&]:border-gray-300 [html[data-theme='day']_&]:bg-gray-100">无缩略图</div>
                                )}
                            </div>
                            <div className="text-xl text-gray-500">→</div>
                            <div className="flex-1 text-center">
                                <p className="mb-1 text-[10px] text-gray-400 [html[data-theme='day']_&]:text-gray-500">新图</p>
                                {(() => {
                                    const newSrc = 获取物品已选图标地址(selectedItem);
                                    return newSrc ? (
                                        <img src={newSrc} alt="新图" className="mx-auto max-h-28 rounded border border-white/15 object-contain [html[data-theme='day']_&]:border-gray-300" />
                                    ) : (
                                        <div className="mx-auto flex h-28 w-28 items-center justify-center rounded border border-white/15 bg-black/30 text-[10px] text-gray-500 [html[data-theme='day']_&]:border-gray-300 [html[data-theme='day']_&]:bg-gray-100">无图片</div>
                                    );
                                })()}
                            </div>
                        </div>
                        <p className="mb-3 text-center text-xs font-semibold text-amber-400 [html[data-theme='day']_&]:text-amber-700">⚠️ 更新后旧图将被替换且无法恢复</p>
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setGalleryOverwriteTarget(null)}
                                className="flex-1 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-gray-200 [html[data-theme='day']_&]:border-gray-300 [html[data-theme='day']_&]:bg-gray-100 [html[data-theme='day']_&]:text-gray-700"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmOverwrite}
                                className="flex-1 rounded bg-violet-700/40 px-3 py-2 text-xs font-bold text-violet-100 [html[data-theme='day']_&]:bg-violet-600 [html[data-theme='day']_&]:text-white"
                            >
                                确认更新
                            </button>
                        </div>
                    </div>
                </div>
            ), document.body)}
        </div>
    );
};

export default MobileInventoryModal;
