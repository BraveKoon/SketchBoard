import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow } from '../theme';

export type TabId = 'home' | 'files' | 'search' | 'tools';
const TABS: { id: TabId; icon: string; label: string }[] = [
  { id: 'home', icon: '🏠', label: '홈' },
  { id: 'files', icon: '📁', label: '파일' },
  { id: 'search', icon: '🔍', label: '검색' },
  { id: 'tools', icon: '🧰', label: '도구' },
];

/** Floating pill tab bar. */
export function TabBar({ tab, onChange }: { tab: TabId; onChange: (t: TabId) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[s.wrap, { paddingBottom: Math.max(bottom, 10) }]}>
      <View style={s.bar}>
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
              onPress={() => onChange(t.id)} style={[s.item, on && s.itemOn]}>
              <Text style={s.icon}>{t.icon}</Text>
              <Text style={[s.label, on && s.labelOn]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const TAB_BAR_SPACE = 110;

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  bar: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 6, borderWidth: 1, borderColor: colors.border, ...shadow },
  item: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill },
  itemOn: { backgroundColor: colors.accentSoft },
  icon: { fontSize: 20 },
  label: { marginTop: 2, fontSize: 12, fontWeight: '600', color: colors.sub },
  labelOn: { color: colors.accentPress, fontWeight: '800' },
});
