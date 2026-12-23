import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BoardRow, Empty, ToolCard } from '../components/Cards';
import { TAB_BAR_SPACE } from '../components/TabBar';
import { TOOLS } from '../tools';
import { colors, radius } from '../theme';
import type { TabProps } from './types';

export function SearchScreen({ boards, liveId, onTool, onBoard, onMore }: TabProps) {
  const [q, setQ] = useState('');
  const k = q.trim().toLowerCase();
  const tools = k ? TOOLS.filter((t) => (t.title + t.desc).toLowerCase().includes(k)) : [];
  const files = k ? boards.filter((b) => b.name.toLowerCase().includes(k)) : [];
  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <View style={s.box}>
        <Text style={{ fontSize: 18 }}>🔍</Text>
        <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="도구와 보드 검색" placeholderTextColor={colors.sub}
          autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: TAB_BAR_SPACE + 40 }} keyboardShouldPersistTaps="handled">
        {!k && <Empty text={'찾고 싶은 도구나 그린 보드의\n이름을 입력해 보세요.'} />}
        {!!k && tools.length + files.length === 0 && <Empty text="검색 결과가 없어요." />}
        {tools.length > 0 && <Text style={s.h}>도구</Text>}
        <View style={s.grid}>{tools.map((t) => <ToolCard key={t.id} tool={t} onOpen={onTool} />)}</View>
        {files.length > 0 && <Text style={s.h}>보드</Text>}
        {files.map((b) => <BoardRow key={b.id} board={b} live={b.id === liveId} onPress={onBoard} onMore={onMore} />)}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 20, marginTop: 16, paddingHorizontal: 16, backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  input: { flex: 1, paddingVertical: 14, fontSize: 16, color: colors.text },
  h: { fontSize: 14, fontWeight: '800', color: colors.sub, marginTop: 10, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
