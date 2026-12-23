import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BoardRow, Empty } from '../components/Cards';
import { TAB_BAR_SPACE } from '../components/TabBar';
import { toolById } from '../tools';
import { colors } from '../theme';
import type { TabProps } from './types';

export function FilesScreen({ boards, liveId, onTool, onBoard, onMore, onRecent }: TabProps & { onRecent: () => void }) {
  const rows: { icon: string; label: string; onPress: () => void }[] = [
    { icon: '🕘', label: '최근 작업', onPress: onRecent },
    { icon: '📁', label: 'iPhone 파일', onPress: () => onTool(toolById.get('board')!) },
    { icon: '📄', label: '한글 문서 (hwp · hwpx)', onPress: () => onTool(toolById.get('hwp')!) },
  ];
  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 40 }}>
        <Text style={s.h1}>파일 위치</Text>
        <View style={s.list}>
          {rows.map((r) => (
            <Pressable key={r.label} accessibilityRole="button" accessibilityLabel={r.label} onPress={r.onPress} style={s.row}>
              <Text style={s.icon}>{r.icon}</Text>
              <Text style={s.label}>{r.label}</Text>
              <Text style={s.chev}>›</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.h2}>이 앱에 저장된 보드</Text>
        <View style={{ paddingHorizontal: 20 }}>
          {boards.length === 0 ? <Empty text="아직 저장된 보드가 없어요." /> : boards.map((b) => <BoardRow key={b.id} board={b} live={b.id === liveId} onPress={onBoard} onMore={onMore} />)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { fontSize: 34, fontWeight: '800', color: colors.text, marginTop: 14, marginHorizontal: 20, letterSpacing: -0.5 },
  list: { marginTop: 14, marginHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: colors.border },
  icon: { fontSize: 22, width: 30 },
  label: { flex: 1, fontSize: 18, color: colors.text },
  chev: { fontSize: 26, color: colors.sub },
  h2: { fontSize: 14, fontWeight: '800', color: colors.sub, marginHorizontal: 20, marginTop: 26 },
});
