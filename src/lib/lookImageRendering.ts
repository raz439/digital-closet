import { createElement } from 'react';
import type { ImgHTMLAttributes } from 'react';
import { StoredImage } from './imageStorage';

export function hasWhiteColor(colors?: string[], legacyColor?: string): boolean {
  const canonicalColors = colors && colors.length > 0 ? colors : legacyColor ? [legacyColor] : [];
  return canonicalColors.some((color) => color.trim().toLowerCase() === 'white');
}

interface LookImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  storedUrl: string;
  isWhite: boolean;
}

export function LookImage({ storedUrl, isWhite, ...props }: LookImageProps) {
  void isWhite;
  return createElement(StoredImage, { storedUrl, ...props });
}
