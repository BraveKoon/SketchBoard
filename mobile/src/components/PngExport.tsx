import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { boardBounds, visible, type Board } from '../shared/board';
import { ElementContent } from './BoardCanvas';

/** Renders a (non-empty) board off-screen and hands back a PNG (base64). */
export function PngExport({ board, onDone }: { board: Board; onDone: (b64: string | null) => void }) {
  const ref = useRef<Svg>(null);
  const b = boardBounds(board)!;
  const pad = 40;
  const w = Math.ceil(b.w + pad * 2), h = Math.ceil(b.h + pad * 2);
  const scale = Math.min(2, 4096 / Math.max(w, h));
  useEffect(() => {
    const t = setTimeout(() => {
      try { ref.current?.toDataURL((b64) => onDone(b64 || null), { width: Math.round(w * scale), height: Math.round(h * scale) }); } catch { onDone(null); }
    }, 200);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const x = Math.floor(b.x - pad), y = Math.floor(b.y - pad);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -20000, top: 0, width: w, height: h }}>
      <Svg ref={ref} width={w} height={h} viewBox={`${x} ${y} ${w} ${h}`}>
        <Rect x={x} y={y} width={w} height={h} fill="#FFFFFF" />
        {visible(board).map((el) => <ElementContent key={el.id} el={el} />)}
      </Svg>
    </View>
  );
}
