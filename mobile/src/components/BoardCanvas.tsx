import React, { memo, useEffect, useRef } from 'react';
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Ellipse, G, Path, Rect, Text as SvgText, TSpan } from 'react-native-svg';
import { STICKY_H, STICKY_W, arrowHeadD, fontSize, pathD, textLines, visible, type BoardElement } from '../shared/board';
import type { BoardEngine } from '../engine';

/** One board element as react-native-svg nodes (mirrors elementSvg() in shared/board.js). */
export function ElementContent({ el }: { el: BoardElement }) {
  const common = { stroke: el.color, strokeWidth: el.size, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
  switch (el.type) {
    case 'pen': return <Path d={pathD(el.points!)} {...common} />;
    case 'highlighter': return <Path d={pathD(el.points!)} {...common} strokeWidth={el.size! * 4} opacity={0.38} />;
    case 'line': return <Path d={`M${el.x} ${el.y}L${el.x2} ${el.y2}`} {...common} />;
    case 'arrow': return <Path d={`M${el.x} ${el.y}L${el.x2} ${el.y2}${arrowHeadD(el)}`} {...common} />;
    case 'rect':
      return <Rect x={Math.min(el.x!, el.x2!)} y={Math.min(el.y!, el.y2!)} width={Math.abs(el.x2! - el.x!)} height={Math.abs(el.y2! - el.y!)} rx={4} {...common} />;
    case 'ellipse':
      return <Ellipse cx={(el.x! + el.x2!) / 2} cy={(el.y! + el.y2!) / 2} rx={Math.abs(el.x2! - el.x!) / 2} ry={Math.abs(el.y2! - el.y!) / 2} {...common} />;
    case 'text': {
      const fs = fontSize(el);
      return (
        <SvgText x={el.x} y={el.y} fontSize={fs} fill={el.color}>
          {textLines(el).map((l, i) => <TSpan key={i} x={el.x} dy={i === 0 ? fs : fs * 1.25}>{l}</TSpan>)}
        </SvgText>
      );
    }
    case 'sticky':
      return (
        <G>
          <Rect x={el.x! + 2} y={el.y! + 4} width={STICKY_W} height={STICKY_H} rx={8} fill="#3C2814" opacity={0.12} />
          <Rect x={el.x} y={el.y} width={STICKY_W} height={STICKY_H} rx={8} fill={el.color} stroke="#00000022" />
          <SvgText x={el.x! + 14} y={el.y! + 14} fontSize={18} fill="#2B2623">
            {textLines(el).map((l, i) => <TSpan key={i} x={el.x! + 14} dy={i === 0 ? 18 : 22}>{l}</TSpan>)}
          </SvgText>
        </G>
      );
    default: return null;
  }
}

const Memo = memo(ElementContent, (a, b) => a.el === b.el);

/** Drawing surface: renders the board and turns touches into engine gestures (1 finger draws/pans, 2 fingers pinch-zoom). */
export function BoardCanvas({ engine, onTapText }: { engine: BoardEngine; onTapText: (sx: number, sy: number) => void }) {
  const mode = useRef<'draw' | 'pan' | 'tap' | 'pinch' | null>(null);
  const start = useRef({ sx: 0, sy: 0, vx: 0, vy: 0 });
  const pinch = useRef({ d: 1, s: 1, cx: 0, cy: 0, vx: 0, vy: 0 });
  const tapMoved = useRef(false);
  const tapHandler = useRef(onTapText);
  useEffect(() => { tapHandler.current = onTapText; }, [onTapText]);

  const pos = (e: GestureResponderEvent) => [e.nativeEvent.locationX, e.nativeEvent.locationY] as const;
  const two = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return { d: Math.hypot(a.locationX - b.locationX, a.locationY - b.locationY) || 1, cx: (a.locationX + b.locationX) / 2, cy: (a.locationY + b.locationY) / 2 };
  };

  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const [sx, sy] = pos(e);
      tapMoved.current = false;
      start.current = { sx, sy, vx: engine.view.x, vy: engine.view.y };
      mode.current = engine.down(sx, sy);
    },
    onPanResponderMove: (e) => {
      const touches = e.nativeEvent.touches;
      if (touches.length >= 2) {
        const t = two(e);
        if (mode.current !== 'pinch') {
          if (mode.current === 'draw') engine.cancelGesture();
          mode.current = 'pinch';
          pinch.current = { ...t, s: engine.view.s, vx: engine.view.x, vy: engine.view.y };
        }
        const p = pinch.current;
        const s = Math.min(8, Math.max(0.1, (p.s * t.d) / p.d));
        const bx = (p.cx - p.vx) / p.s, by = (p.cy - p.vy) / p.s;
        engine.view = { s, x: t.cx - bx * s, y: t.cy - by * s };
        engine.emit();
        return;
      }
      if (mode.current === 'pinch') return;
      const [sx, sy] = pos(e);
      if (mode.current === 'pan') {
        engine.view = { ...engine.view, x: start.current.vx + sx - start.current.sx, y: start.current.vy + sy - start.current.sy };
        engine.emit();
      } else if (mode.current === 'draw') engine.move(sx, sy);
      else if (mode.current === 'tap' && Math.hypot(sx - start.current.sx, sy - start.current.sy) > 12) tapMoved.current = true;
    },
    onPanResponderRelease: (e) => {
      if (mode.current === 'draw') engine.up();
      else if (mode.current === 'tap' && !tapMoved.current) { const [sx, sy] = pos(e); tapHandler.current(sx, sy); }
      mode.current = null;
    },
    onPanResponderTerminate: () => { if (mode.current === 'draw') engine.up(); mode.current = null; },
  })).current;

  const { view, draft } = engine;
  const els = visible(engine.board);
  const now = Date.now();
  return (
    <View style={styles.fill} onLayout={(e) => engine.setSize(e.nativeEvent.layout.width, e.nativeEvent.layout.height)}>
      <Svg width="100%" height="100%" pointerEvents="none">
        <G transform={`translate(${view.x} ${view.y}) scale(${view.s})`}>
          {els.map((el) => (draft && el.id === draft.id ? null : <Memo key={el.id} el={el} />))}
          {draft ? <ElementContent el={draft} /> : null}
        </G>
      </Svg>
      {[...engine.cursors.entries()].filter(([, c]) => now - c.t < 6000).map(([id, c]) => (
        <View key={id} pointerEvents="none" style={[styles.cursor, { left: c.x * view.s + view.x, top: c.y * view.s + view.y }]}>
          <View style={[styles.dot, { backgroundColor: c.peer?.color ?? '#D97757' }]} />
          {c.peer ? <Text style={[styles.cursorName, { backgroundColor: c.peer.color }]}>{c.peer.name}</Text> : null}
        </View>
      ))}
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers} accessibilityLabel="화이트보드" />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  cursor: { position: 'absolute', flexDirection: 'row', alignItems: 'flex-start' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  cursorName: { marginLeft: 4, marginTop: 8, color: '#fff', fontSize: 12, fontWeight: '700', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 9, overflow: 'hidden' },
});
