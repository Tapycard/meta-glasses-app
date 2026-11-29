import { useLanguage } from '../context/LanguageContext';
import { I18nManager, StyleSheet } from 'react-native';

/**
 * Hook for RTL-aware styling and layout helpers
 * Use this to create styles that automatically flip for Arabic/RTL languages
 */
export const useRTL = () => {
  const { isRTL } = useLanguage();
  
  // Get the actual RTL state from I18nManager (reflects system state after reload)
  const systemIsRTL = I18nManager.isRTL;

  /**
   * Returns the appropriate flex direction for horizontal layouts
   */
  const flexDirection = systemIsRTL ? 'row-reverse' : 'row';

  /**
   * Returns the appropriate text alignment
   */
  const textAlign = systemIsRTL ? 'right' : 'left';

  /**
   * Returns the opposite text alignment (for special cases)
   */
  const textAlignOpposite = systemIsRTL ? 'left' : 'right';

  /**
   * Returns the appropriate alignment for flex items
   */
  const alignSelf = systemIsRTL ? 'flex-end' : 'flex-start';

  /**
   * Flips a horizontal value (useful for margins, paddings, positions)
   * @param {object} style - Object with left/right properties
   * @returns {object} - Flipped style object for RTL
   */
  const flipHorizontal = (style) => {
    if (!systemIsRTL) return style;
    
    const flipped = { ...style };
    if ('left' in style) {
      flipped.right = style.left;
      delete flipped.left;
    }
    if ('right' in style) {
      flipped.left = style.right;
      delete flipped.right;
    }
    if ('marginLeft' in style) {
      flipped.marginRight = style.marginLeft;
      delete flipped.marginLeft;
    }
    if ('marginRight' in style) {
      flipped.marginLeft = style.marginRight;
      delete flipped.marginRight;
    }
    if ('paddingLeft' in style) {
      flipped.paddingRight = style.paddingLeft;
      delete flipped.paddingLeft;
    }
    if ('paddingRight' in style) {
      flipped.paddingLeft = style.paddingRight;
      delete flipped.paddingRight;
    }
    return flipped;
  };

  /**
   * Creates RTL-aware styles
   * @param {object} ltrStyles - Styles for LTR layout
   * @param {object} rtlStyles - Styles for RTL layout (optional overrides)
   * @returns {object} - Appropriate styles based on current direction
   */
  const rtlStyle = (ltrStyles, rtlStyles = {}) => {
    return systemIsRTL ? { ...ltrStyles, ...rtlStyles } : ltrStyles;
  };

  /**
   * Returns transform for icons that should flip in RTL (like arrows)
   */
  const iconTransform = systemIsRTL ? [{ scaleX: -1 }] : [];

  return {
    isRTL: systemIsRTL,
    flexDirection,
    textAlign,
    textAlignOpposite,
    alignSelf,
    flipHorizontal,
    rtlStyle,
    iconTransform,
  };
};

export default useRTL;
