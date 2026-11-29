// A live feed made of still frames that looks like video (P2): two stacked images. The next frame
// loads in the hidden layer and is only shown once it is decoded, so the view never goes blank or
// flickers between pictures; the last good frame stays up until a new one is ready.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View, type ImageResizeMode, type StyleProp, type ViewStyle } from 'react-native';

export function SmoothFrame({
  jpegBase64,
  style,
  resizeMode = 'cover',
}: {
  jpegBase64: string | null;
  style?: StyleProp<ViewStyle>;
  resizeMode?: ImageResizeMode;
}) {
  // Which layer is on top, and what each layer shows.
  const [front, setFront] = useState<0 | 1>(0);
  const [layers, setLayers] = useState<[string | null, string | null]>([jpegBase64, null]);
  const pending = useRef<string | null>(null);

  const back = front === 0 ? 1 : 0;
  // A new frame: put it into the hidden layer (unless that one is still loading the previous one;
  // then this frame is skipped and the next one comes soon).
  useEffect(() => {
    if (!jpegBase64 || pending.current !== null) return;
    setLayers((cur) => {
      if (jpegBase64 === cur[front] || jpegBase64 === cur[back]) return cur;
      pending.current = jpegBase64;
      const next: [string | null, string | null] = [...cur] as [string | null, string | null];
      next[back] = jpegBase64;
      return next;
    });
  }, [jpegBase64, front, back]);

  const onLoaded = useCallback(
    (layer: 0 | 1) => {
      if (layer !== back || pending.current === null) return;
      pending.current = null;
      setFront(layer); // decoded: bring it to the front in one step (no blank frame)
    },
    [back],
  );

  return (
    <View style={[styles.box, style]}>
      {([0, 1] as const).map((i) => {
        const src = layers[i];
        if (!src) return null;
        return (
          <Image
            key={i}
            source={{ uri: `data:image/jpeg;base64,${src}` }}
            style={[StyleSheet.absoluteFill, { zIndex: i === front ? 2 : 1 }]}
            resizeMode={resizeMode}
            fadeDuration={0}
            onLoad={() => onLoaded(i)}
            onError={() => {
              if (i === back) pending.current = null; // a bad frame: wait for the next one
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({ box: { overflow: 'hidden' } });
