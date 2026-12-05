import React, { useEffect, useMemo, useState } from 'react';

export interface ItemIconImageProps {
    src?: string;
    candidates?: string[];
    alt: string;
    fallback: React.ReactNode;
    className?: string;
    loading?: 'lazy' | 'eager';
    onClick?: (event: React.MouseEvent<HTMLImageElement>, activeSrc: string) => void;
}

export const ItemIconImage: React.FC<ItemIconImageProps> = ({
    src,
    candidates,
    alt,
    fallback,
    className = 'h-full w-full object-cover',
    loading = 'lazy',
    onClick,
}) => {
    const urls = useMemo(() => {
        const raw = Array.isArray(candidates) && candidates.length > 0
            ? (src ? [src, ...candidates] : candidates)
            : (src ? [src] : []);
        const seen = new Set<string>();
        const deduped: string[] = [];
        for (const item of raw) {
            const trimmed = typeof item === 'string' ? item.trim() : '';
            if (!trimmed || seen.has(trimmed)) continue;
            seen.add(trimmed);
            deduped.push(trimmed);
        }
        return deduped;
    }, [src, candidates]);

    const urlKey = urls.join('|');
    const [index, setIndex] = useState(0);

    useEffect(() => {
        setIndex(0);
    }, [urlKey]);

    const activeSrc = urls[index] || '';
    if (!activeSrc) return <>{fallback}</>;

    return (
        <img
            src={activeSrc}
            alt={alt}
            className={className}
            loading={loading}
            onError={() => setIndex((prev) => prev + 1)}
            onClick={onClick ? (event) => onClick(event, activeSrc) : undefined}
        />
    );
};
