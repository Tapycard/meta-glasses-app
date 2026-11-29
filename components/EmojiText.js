import React, { useMemo } from 'react';
import { Text, StyleSheet, Platform } from 'react-native';

// Emoji mapping to ensure proper rendering - using Unicode code points
// Only valid wellness emojis (no sick emoji for wellness scores)
const EMOJI_MAP = {
  '😊': '\u{1F60A}', // SMILING FACE WITH SMILING EYES
  '😢': '\u{1F622}', // CRYING FACE
  '😔': '\u{1F614}', // PENSIVE FACE
  '🤒': '\u{1F912}', // FACE WITH THERMOMETER (only for vitals, not wellness)
  'happy': '\u{1F60A}',
  'sad': '\u{1F622}',
  'depressed': '\u{1F614}',
  'sick': '\u{1F912}', // Only for vital analysis, not wellness
};

// Valid wellness emojis (exclude sick)
const VALID_WELLNESS_EMOJIS = ['😊', '😢', '😔'];

// Emoji component that ensures proper rendering
export const EmojiText = ({ children, style, size = 16, filterSick = false, ...props }) => {
  // Normalize emoji - ensure it's a valid emoji character
  const normalizedEmoji = useMemo(() => {
    if (!children) return '\u{1F60A}'; // Default to 😊
    
    const emojiStr = String(children).trim();
    
    // If filterSick is true (for wellness scores), filter out sick emoji
    if (filterSick && emojiStr === '🤒') {
      return '\u{1F60A}'; // Replace sick with happy for wellness
    }
    
    // If it's a key in our map, return the mapped emoji
    if (EMOJI_MAP[emojiStr]) {
      const mapped = EMOJI_MAP[emojiStr];
      // If filtering sick and mapped is sick emoji, return happy
      if (filterSick && mapped === '\u{1F912}') {
        return '\u{1F60A}';
      }
      return mapped;
    }
    
    // Check if it's already a valid emoji (contains emoji characters)
    // Extended regex for all emoji ranges
    const emojiRegex = /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]/u;
    
    if (emojiRegex.test(emojiStr)) {
      // Extract just the emoji part, remove any question marks or invalid chars
      const match = emojiStr.match(emojiRegex);
      if (match && match[0] && !match[0].includes('?')) {
        const matchedEmoji = match[0];
        // If filtering sick and matched is sick emoji, return happy
        if (filterSick && matchedEmoji === '🤒') {
          return '\u{1F60A}';
        }
        // If filtering sick and not in valid wellness emojis, return happy
        if (filterSick && !VALID_WELLNESS_EMOJIS.includes(matchedEmoji)) {
          return '\u{1F60A}';
        }
        return matchedEmoji;
      }
    }
    
    // If contains question mark, return default
    if (emojiStr.includes('?') || emojiStr === '?') {
      return '\u{1F60A}'; // 😊
    }
    
    // Default fallback
    return '\u{1F60A}'; // 😊
  }, [children, filterSick]);
  
  return (
    <Text
      style={[
        styles.emoji,
        { fontSize: size },
        style,
      ]}
      allowFontScaling={false}
      {...props}
    >
      {normalizedEmoji}
    </Text>
  );
};

const styles = StyleSheet.create({
  emoji: {
    // Use system default emoji font - don't override with custom fonts
    fontFamily: Platform.select({
      ios: undefined, // Let iOS use system emoji font
      android: undefined, // Let Android use system emoji font
      default: undefined,
    }),
    includeFontPadding: false,
    textAlignVertical: 'center',
    // Ensure proper rendering
    lineHeight: undefined,
  },
});

