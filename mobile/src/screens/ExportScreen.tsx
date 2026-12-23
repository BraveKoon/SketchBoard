import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BoardRow, Empty } from '../components/Cards';
import type { BoardEntry } from '../shared/library';
import type { Tool } from '../tools';
import { colors } from '../theme';

/** Work screen of the export tools: pick a board, then the iOS share sheet opens. */
export function ExportScreen({ tool, boards, onBack, onPick }: { tool: Tool; boards: BoardEntry[]; onBack: () => void; onPick: (b: BoardEntry) => void }) {
  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={s.wrap}>
        <Pressable accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={10} onPress={onBack}><Text style={s.back}>‹ 뒤로</Text></Pressable>
        <Text style={s.title}>{tool.title}</Text>
        <Text style={s.desc}>{tool.desc}. 내보낼 보드를 고르세요.</Text>
        {boards.length === 0 ? <Empty text="아직 내보낼 보드가 없어요." /> : boards.map((b) => <BoardRow key={b.id} board={b} onPress={onPick} />)}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: 20, paddingBottom: 36 },
  back: { color: colors.accentPress, fontSize: 17, fontWeight: '700' },
  title: { marginTop: 12, fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  desc: { marginTop: 12, marginBottom: 8, fontSize: 15, color: colors.sub },
});
