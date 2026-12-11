import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, LogoMark } from '../components/ui';
import { colors, radius } from '../theme';

const PERKS = ['보드 수·그리기 제한 없음', '워터마크 없음', '광고·로그인·구독 없음', 'PNG·SVG 내보내기 무료'];
const STEPS = [
  ['1', '그리기', '펜·형광펜·도형·글자·메모지로 자유롭게 그려요. 두 손가락으로 확대·이동해요.'],
  ['2', '함께 그리기', '초대 주소를 입력하면 친구의 그림과 커서가 실시간으로 보여요.'],
  ['3', '저장·공유', '이미지(PNG), 벡터(SVG), 보드 파일로 내보내요.'],
] as const;

export function HomeScreen({ hasBoard, onContinue, onNew, onJoin, onOpenFile }: {
  hasBoard: boolean; onContinue: () => void; onNew: () => void; onJoin: () => void; onOpenFile: () => void;
}) {
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body} bounces={false}>
        <View style={styles.hero}>
          <LogoMark size={84} />
          <Text style={styles.title}>SketchBoard</Text>
          <Text style={styles.lead}>함께 그리는 화이트보드</Text>
        </View>

        {hasBoard ? <Button big label="✏️  이어서 그리기" onPress={onContinue} /> : <Button big label="✏️  그리기 시작" onPress={onNew} />}
        <Button big variant="secondary" label="👥  초대 주소로 참가" onPress={onJoin} style={{ marginTop: 12 }} />
        <View style={styles.row}>
          {hasBoard ? <Button variant="ghost" label="새 보드" onPress={onNew} style={styles.half} /> : null}
          <Button variant="ghost" label="📂 파일 열기" onPress={onOpenFile} style={styles.half} />
        </View>

        <View style={styles.card}>
          {STEPS.map(([n, t, d]) => (
            <View key={n} style={styles.step}>
              <View style={styles.stepNum}><Text style={styles.stepNumText}>{n}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{t}</Text>
                <Text style={styles.stepDesc}>{d}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.perks}>
          {PERKS.map((p) => (
            <View key={p} style={styles.perk}><Text style={styles.perkText}>✓ {p}</Text></View>
          ))}
        </View>
        <Text style={styles.foot}>모든 기능이 무료예요</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 24, paddingBottom: 36, maxWidth: 560, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', marginTop: 20, marginBottom: 30 },
  title: { marginTop: 16, fontSize: 32, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  lead: { marginTop: 4, fontSize: 17, color: colors.sub },
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  half: { flex: 1 },
  card: { marginTop: 22, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, gap: 16, borderWidth: 1, borderColor: colors.border },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  stepNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: colors.accentPress, fontWeight: '800', fontSize: 16 },
  stepTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  stepDesc: { marginTop: 2, fontSize: 14, color: colors.sub, lineHeight: 20 },
  perks: { marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  perk: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 12 },
  perkText: { color: colors.sub, fontSize: 13, fontWeight: '600' },
  foot: { marginTop: 16, textAlign: 'center', color: colors.accentPress, fontWeight: '700' },
});
