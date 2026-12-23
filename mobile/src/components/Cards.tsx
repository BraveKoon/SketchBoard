import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { BoardEntry } from '../shared/library';
import type { Tool } from '../tools';
import { colors, radius, shadow } from '../theme';

export function formatWhen(t: number) {
  if (!t) return '날짜 없음';
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return '방금 전';
  if (min < 60) return `${min}분 전`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}시간 전`;
  const d = new Date(t);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function ToolCard({ tool, onOpen }: { tool: Tool; onOpen: (t: Tool) => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tool.title} onPress={() => onOpen(tool)}
      style={({ pressed }) => [s.card, pressed && { backgroundColor: colors.sunken }]}>
      <View style={s.iconWrap}><Text style={s.icon}>{tool.icon}</Text></View>
      <Text style={s.cardTitle}>{tool.title}</Text>
      <Text style={s.cardDesc} numberOfLines={3}>{tool.desc}</Text>
    </Pressable>
  );
}

const Thumb = memo(function Thumb({ xml }: { xml: string }) {
  return (
    <View style={s.thumb} pointerEvents="none">
      {xml ? <SvgXml xml={xml} width={42} height={54} onError={() => {}} /> : <Text style={s.thumbText}>보드</Text>}
    </View>
  );
});

/** A saved board: tapping continues drawing, ⋯ opens its menu (left out where there is nothing more to choose). */
export function BoardRow({ board, live, onPress, onMore }: { board: BoardEntry; live?: boolean; onPress: (b: BoardEntry) => void; onMore?: (b: BoardEntry) => void }) {
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={board.name} onPress={() => onPress(board)}
        style={({ pressed }) => [s.rowMain, pressed && { opacity: 0.6 }]}>
        <Thumb xml={board.thumb} />
        <View style={{ flex: 1 }}>
          <Text style={s.rowName} numberOfLines={1}>{board.name}</Text>
          <Text style={s.rowMeta}>{live ? '👥 함께 그리는 중' : `보드 · ${formatWhen(board.updatedAt)}`}</Text>
        </View>
      </Pressable>
      {onMore ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${board.name} 메뉴`} hitSlop={10} onPress={() => onMore(board)}>
          <Text style={s.more}>⋯</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <Text style={s.empty}>{text}</Text>;
}

const s = StyleSheet.create({
  card: { width: '47.8%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.border, minHeight: 132, ...shadow },
  iconWrap: { width: 44, height: 44, borderRadius: radius.sm + 2, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 22 },
  cardTitle: { marginTop: 10, fontSize: 16, fontWeight: '700', color: colors.text },
  cardDesc: { marginTop: 3, fontSize: 13, color: colors.sub, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  thumb: { width: 44, height: 56, borderRadius: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbText: { fontSize: 11, fontWeight: '800', color: colors.accentPress },
  rowName: { fontSize: 17, fontWeight: '600', color: colors.text },
  rowMeta: { marginTop: 3, fontSize: 13, color: colors.sub },
  more: { fontSize: 26, color: colors.sub, paddingHorizontal: 6 },
  empty: { textAlign: 'center', color: colors.sub, marginTop: 28, fontSize: 15, lineHeight: 22 },
});
