import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';
import { BoardCanvas, ElementContent } from '../components/BoardCanvas';
import { Button, IconButton } from '../components/ui';
import type { BoardEngine, Tool } from '../engine';
import { sharePng, shareText } from '../exporter';
import { LIMITS, PALETTE, SIZES, STICKY_COLORS, boardBounds, serialize, toSvg, visible, type BoardElement } from '../shared/board';
import { colors, radius } from '../theme';
import { RoomSheet } from './RoomSheet';

const TOOLS: ReadonlyArray<{ id: Tool; glyph: string; label: string }> = [
  { id: 'hand', glyph: '✋', label: '이동' },
  { id: 'pen', glyph: '✏️', label: '펜' },
  { id: 'highlighter', glyph: '🖍️', label: '형광펜' },
  { id: 'eraser', glyph: '🧽', label: '지우개' },
  { id: 'line', glyph: '／', label: '선' },
  { id: 'arrow', glyph: '➜', label: '화살표' },
  { id: 'rect', glyph: '▭', label: '사각형' },
  { id: 'ellipse', glyph: '◯', label: '원' },
  { id: 'text', glyph: 'Aa', label: '글자' },
  { id: 'sticky', glyph: '🗒️', label: '메모지' },
];

/** Renders the whole board off-screen and hands back a PNG (base64). */
function PngExport({ engine, onDone }: { engine: BoardEngine; onDone: (b64: string | null) => void }) {
  const ref = useRef<Svg>(null);
  const b = boardBounds(engine.board)!;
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
        {visible(engine.board).map((el) => <ElementContent key={el.id} el={el} />)}
      </Svg>
    </View>
  );
}

export function BoardScreen({ engine, onHome, onOpenFile }: { engine: BoardEngine; onHome: () => void; onOpenFile: () => void }) {
  const [menu, setMenu] = useState(false);
  const [room, setRoom] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState<{ el: BoardElement | null; at: [number, number] } | null>(null);
  const [draftText, setDraftText] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const empty = visible(engine.board).length === 0;
  const stickyTool = engine.tool === 'sticky';
  const showProps = engine.tool !== 'hand' && engine.tool !== 'eraser';

  const onTapText = useCallback((sx: number, sy: number) => {
    const el = engine.topTextAt(sx, sy);
    setDraftText(el?.text ?? '');
    setEditing({ el, at: engine.toBoard(sx, sy) });
  }, [engine]);

  const finishText = (save: boolean) => {
    if (editing && save) engine.saveText(editing.el, editing.at, draftText);
    setEditing(null);
  };

  const run = async (fn: () => Promise<void>) => {
    setMenu(false);
    try { await fn(); } catch (e) { say(e instanceof Error ? e.message : '실패했어요'); }
  };
  const exportSvg = () => run(async () => {
    const svg = toSvg(engine.board);
    if (!svg) return say('내보낼 그림이 아직 없어요');
    await shareText(engine.boardName, 'svg', svg);
  });
  const exportFile = () => run(async () => {
    if (empty) return say('저장할 그림이 아직 없어요');
    await shareText(engine.boardName, 'sketchboard', serialize(engine.board));
  });
  const exportPng = () => { setMenu(false); if (empty) return say('내보낼 그림이 아직 없어요'); setExportingPng(true); };
  const clearAll = () => {
    setMenu(false);
    if (empty) return;
    Alert.alert('전체를 지울까요?', '되돌리기(↶)로 다시 살릴 수 있어요.', [
      { text: '취소', style: 'cancel' },
      { text: '전체 지우기', style: 'destructive', onPress: () => engine.clearAll() },
    ]);
  };

  const online = engine.session !== null;
  const netLabel = !online ? '👥' : engine.status === 'online' ? `👥 ${engine.peers.length + 1}명` : '👥 연결 중…';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <View style={styles.top}>
        <IconButton label="홈으로" glyph="‹" onPress={onHome} />
        <IconButton label="되돌리기" glyph="↶" onPress={() => engine.undo()} disabled={engine.history.undo.length === 0} />
        <IconButton label="다시 하기" glyph="↷" onPress={() => engine.redo()} disabled={engine.history.redo.length === 0} />
        <Text style={styles.name} numberOfLines={1}>{engine.boardName}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="함께 그리기" onPress={() => setRoom(true)}
          style={[styles.net, online && engine.status !== 'online' && { backgroundColor: '#F6E7C4' }, online && engine.status === 'online' && { backgroundColor: '#DCEFE2' }]}>
          <Text style={styles.netText}>{netLabel}</Text>
        </Pressable>
        <IconButton label="메뉴" glyph="⋯" onPress={() => setMenu(true)} />
      </View>

      <View style={{ flex: 1 }}>
        <BoardCanvas engine={engine} onTapText={onTapText} />
        {empty && !engine.draft ? (
          <View pointerEvents="none" style={styles.empty}>
            <Text style={styles.emptyTitle}>빈 보드예요</Text>
            <Text style={styles.emptySub}>손가락으로 그려 보세요 · 두 손가락으로 확대·이동</Text>
          </View>
        ) : null}
        {toast ? <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View> : null}
      </View>

      <View style={styles.bottom}>
        {showProps ? (
          <View style={styles.props}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
              {(stickyTool ? STICKY_COLORS : PALETTE).map((c) => {
                const on = (stickyTool ? engine.sticky : engine.color).toLowerCase() === c.toLowerCase();
                return (
                  <Pressable key={c} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`색 ${c}`}
                    onPress={() => { if (stickyTool) engine.sticky = c; else engine.color = c; engine.emit(); }}
                    style={[styles.sw, { backgroundColor: c, borderRadius: stickyTool ? 9 : 16 }, on && styles.swOn]} />
                );
              })}
            </ScrollView>
            {!stickyTool ? (
              <View style={styles.sizes}>
                {SIZES.map((s) => (
                  <Pressable key={s} accessibilityRole="radio" accessibilityState={{ selected: engine.size === s }} accessibilityLabel={`굵기 ${s}`}
                    onPress={() => { engine.size = s; engine.emit(); }} style={[styles.sz, engine.size === s && { backgroundColor: colors.accentSoft }]}>
                    <View style={{ width: 4 + s * 1.3, height: 4 + s * 1.3, borderRadius: 20, backgroundColor: colors.text }} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
          {TOOLS.map((t) => {
            const on = engine.tool === t.id;
            return (
              <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
                onPress={() => { engine.tool = t.id; engine.emit(); }} style={[styles.tool, on && { backgroundColor: colors.accentSoft }]}>
                <Text style={styles.toolGlyph}>{t.glyph}</Text>
                <Text style={[styles.toolLabel, on && { color: colors.accentPress }]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {exportingPng ? (
        <PngExport engine={engine} onDone={(b64) => {
          setExportingPng(false);
          if (!b64) return say('이미지를 만들지 못했어요');
          sharePng(engine.boardName, b64).catch((e) => say(e instanceof Error ? e.message : '공유하지 못했어요'));
        }} />
      ) : null}

      <Modal visible={menu} transparent animationType="slide" onRequestClose={() => setMenu(false)}>
        <View style={styles.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenu(false)} accessibilityLabel="닫기" />
          <SafeAreaView edges={['bottom']} style={styles.sheet}>
            <View style={styles.grab} />
            <Button variant="secondary" label="🔍  그림 전체 보기" onPress={() => { engine.fit(); engine.emit(); setMenu(false); }} style={styles.menuBtn} />
            <Button variant="secondary" label="🖼  이미지(PNG)로 내보내기" onPress={exportPng} style={styles.menuBtn} />
            <Button variant="secondary" label="✏️  벡터(SVG)로 내보내기" onPress={exportSvg} style={styles.menuBtn} />
            <Button variant="secondary" label="💾  보드 파일로 저장·공유" onPress={exportFile} style={styles.menuBtn} />
            <Button variant="secondary" label="📂  파일 열기 (보드 · hwp · hwpx)" onPress={() => { setMenu(false); setTimeout(onOpenFile, 350); /* iOS cannot show the picker while the menu is closing */ }} style={styles.menuBtn} />
            <Button variant="danger" label="🗑  전체 지우기" onPress={clearAll} style={styles.menuBtn} />
            <Button variant="ghost" label="닫기" onPress={() => setMenu(false)} />
          </SafeAreaView>
        </View>
      </Modal>

      <RoomSheet engine={engine} visible={room} onClose={() => setRoom(false)} onJoined={() => setRoom(true)} />

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => finishText(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => finishText(true)} accessibilityLabel="입력 완료" />
          <View style={styles.sheet}>
            <Text style={styles.editTitle}>{editing?.el ? (editing.el.type === 'sticky' ? '메모 고치기' : '글자 고치기') : engine.tool === 'sticky' ? '메모 쓰기' : '글자 쓰기'}</Text>
            <TextInput
              style={styles.textInput} value={draftText} onChangeText={setDraftText} multiline autoFocus maxLength={LIMITS.text}
              placeholder="내용을 입력하세요" placeholderTextColor={colors.sub} accessibilityLabel="내용"
            />
            <View style={styles.editRow}>
              <Button variant="ghost" label="취소" onPress={() => finishText(false)} style={{ flex: 1 }} />
              <Button label="완료" onPress={() => finishText(true)} style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  name: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.text, paddingHorizontal: 6 },
  net: { height: 36, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.bg, justifyContent: 'center', marginRight: 2 },
  netText: { fontSize: 14, fontWeight: '700', color: colors.text },
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 6 },
  emptyTitle: { fontSize: 26, fontWeight: '800', color: '#C4BAA6' },
  emptySub: { fontSize: 14, color: colors.sub },
  toast: { position: 'absolute', bottom: 14, alignSelf: 'center', backgroundColor: colors.text, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.pill },
  toastText: { color: '#fff', fontWeight: '700' },
  bottom: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingBottom: 18 },
  props: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingTop: 8, gap: 8 },
  swatches: { gap: 10, paddingRight: 8, alignItems: 'center', paddingVertical: 4 },
  sw: { width: 32, height: 32, borderWidth: 2, borderColor: colors.border },
  swOn: { borderColor: colors.accent, borderWidth: 3 },
  sizes: { flexDirection: 'row', paddingRight: 8, borderLeftWidth: 1, borderLeftColor: colors.border, paddingLeft: 6 },
  sz: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  tools: { paddingHorizontal: 8, paddingTop: 6, gap: 2 },
  tool: { width: 62, paddingVertical: 6, borderRadius: radius.sm + 2, alignItems: 'center' },
  toolGlyph: { fontSize: 22, lineHeight: 28, color: colors.text },
  toolLabel: { marginTop: 1, fontSize: 11, fontWeight: '700', color: colors.sub },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: 20, paddingBottom: 24 },
  grab: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 14 },
  menuBtn: { marginBottom: 8, alignItems: 'flex-start' },
  editTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 10 },
  textInput: { minHeight: 110, maxHeight: 200, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md - 2, backgroundColor: colors.bg, padding: 14, fontSize: 17, color: colors.text, textAlignVertical: 'top' },
  editRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
});
