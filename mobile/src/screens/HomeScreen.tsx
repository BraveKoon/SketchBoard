import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BoardRow, Empty } from '../components/Cards';
import { TAB_BAR_SPACE } from '../components/TabBar';
import { LogoMark } from '../components/ui';
import { toolById } from '../tools';
import { colors, radius, shadow } from '../theme';
import type { TabProps } from './types';

const QUICK = ['new', 'join', 'hwp', 'sticky', 'board', 'png'];
const PROMOS = [
  { icon: '🎨', title: '모든 기능이 무료예요', body: '보드 수 제한도 워터마크도 없어요. 광고와 로그인도 없이 쓰세요.' },
  { icon: '👥', title: '함께 그려요', body: '초대 주소만 있으면 친구의 그림과 커서가 실시간으로 보여요.' },
  { icon: '📄', title: '한글 문서 위에 그려요', body: 'hwp·hwpx 문서의 글자와 표를 가져와 그 위에 메모하세요.' },
];

export function HomeScreen({ boards, liveId, onTool, onBoard, onMore }: TabProps) {
  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 40 }}>
        <View style={s.top}><LogoMark size={34} /><Text style={s.brand}>SketchBoard</Text></View>
        <Text style={s.h1}>환영합니다</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.promos} snapToInterval={296} decelerationRate="fast">
          {PROMOS.map((p) => (
            <View key={p.title} style={s.promo}>
              <View style={s.promoArt}><Text style={{ fontSize: 34 }}>{p.icon}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.promoTitle}>{p.title}</Text>
                <Text style={s.promoBody}>{p.body}</Text>
              </View>
            </View>
          ))}
        </ScrollView>

        <Text style={s.h2}>무엇을 하시겠습니까?</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.quick}>
          {QUICK.map((id) => {
            const t = toolById.get(id);
            if (!t) return null;
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityLabel={t.title} onPress={() => onTool(t)} style={s.q}>
                <View style={s.qIcon}><Text style={{ fontSize: 28 }}>{t.icon}</Text></View>
                <Text style={s.qLabel} numberOfLines={1}>{t.short}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={s.tabs}><Text style={s.tabOn}>최근 작업</Text></View>
        <View style={{ paddingHorizontal: 20 }}>
          {boards.length === 0
            ? <Empty text={'아직 그린 보드가 없어요.\n위에서 골라 시작해 보세요.'} />
            : boards.map((b) => <BoardRow key={b.id} board={b} live={b.id === liveId} onPress={onBoard} onMore={onMore} />)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 8 },
  brand: { fontSize: 17, fontWeight: '800', color: colors.text },
  h1: { fontSize: 34, fontWeight: '800', color: colors.text, marginTop: 22, marginHorizontal: 20, letterSpacing: -0.5 },
  promos: { paddingHorizontal: 20, gap: 12, paddingVertical: 18 },
  promo: { width: 284, flexDirection: 'row', gap: 14, alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, ...shadow },
  promoArt: { width: 74, height: 96, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  promoTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  promoBody: { marginTop: 4, fontSize: 13, lineHeight: 19, color: colors.sub },
  h2: { fontSize: 20, fontWeight: '700', color: colors.text, marginHorizontal: 20, marginTop: 8 },
  quick: { paddingHorizontal: 20, gap: 12, paddingVertical: 14 },
  q: { width: 84, alignItems: 'center' },
  qIcon: { width: 76, height: 76, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  qLabel: { marginTop: 8, fontSize: 13, color: colors.text, fontWeight: '600' },
  tabs: { flexDirection: 'row', marginTop: 22, marginHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabOn: { fontSize: 17, fontWeight: '800', color: colors.text, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 3, borderBottomColor: colors.accent, marginBottom: -1 },
});
