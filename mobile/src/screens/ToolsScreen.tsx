import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ToolCard } from '../components/Cards';
import { TAB_BAR_SPACE } from '../components/TabBar';
import { GROUPS, toolById, type Tool } from '../tools';
import { colors } from '../theme';


export function ToolsScreen({ onOpen }: { onOpen: (t: Tool) => void }) {
  const [cat, setCat] = useState(-1);
  const ids = cat < 0 ? GROUPS.flatMap((g) => g.ids) : GROUPS[cat].ids;
  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <Text style={s.h1}>도구</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={s.tabs}>
        {['모두', ...GROUPS.map((g) => g.label)].map((l, i) => (
          <Pressable key={l} accessibilityRole="tab" accessibilityState={{ selected: cat === i - 1 }} onPress={() => setCat(i - 1)}>
            <Text style={[s.tab, cat === i - 1 && s.tabOn]}>{l}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView contentContainerStyle={[s.grid, { paddingBottom: TAB_BAR_SPACE + 40 }]}>
        {ids.map((id) => { const t = toolById.get(id); return t ? <ToolCard key={id} tool={t} onOpen={onOpen} /> : null; })}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { fontSize: 34, fontWeight: '800', color: colors.text, marginTop: 14, marginHorizontal: 20, letterSpacing: -0.5 },
  tabsScroll: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: 20, gap: 22, paddingVertical: 14 },
  tab: { fontSize: 17, color: colors.sub, fontWeight: '600', paddingBottom: 6, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { color: colors.text, fontWeight: '800', borderBottomColor: colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 20 },
});
