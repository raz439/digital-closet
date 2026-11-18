import { createElement } from 'react';
import type { ImgHTMLAttributes } from 'react';
import { StoredImage } from './imageStorage';

export function hasWhiteColor(colors?: string[], legacyColor?: string): boolean {
  const canonicalColors = colors && colors.length > 0 ? colors : legacyColor ? [legacyColor] : [];
  return canonicalColors.some((color) => color.trim().toLowerCase() === 'white');
}

interface LookImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  storedUrl: string;
  fallbackStoredUrl?: string;
  isWhite: boolean;
}

export function LookImage({ storedUrl, fallbackStoredUrl, isWhite, ...props }: LookImageProps) {
  void isWhite;
  return createElement(StoredImage, { storedUrl, fallbackStoredUrl, ...props });
}
