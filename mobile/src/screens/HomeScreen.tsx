import React, { memo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Button, IconButton, LogoMark } from '../components/ui';
import type { BoardEntry } from '../shared/library';
import { colors, radius } from '../theme';

const PERKS = ['보드 수·그리기 제한 없음', '워터마크 없음', '광고·로그인·구독 없음', 'PNG·SVG 내보내기 무료'];
const STEPS = [
  ['1', '그리기', '펜·형광펜·도형·글자·메모지로 자유롭게 그려요. 두 손가락으로 확대·이동해요.'],
  ['2', '함께 그리기', '초대 주소를 입력하면 친구의 그림과 커서가 실시간으로 보여요.'],
  ['3', '저장·공유', '이미지(PNG), 벡터(SVG), 보드 파일로 내보내요.'],
  ['4', '한글 문서 열기', 'hwp·hwpx 문서의 글자와 표를 보드로 가져와 그 위에 그려요.'],
] as const;

function when(t: number) {
  if (!t) return '';
  const min = Math.floor((Date.now() - t) / 60000);
  if (min < 1) return '방금 전';
  if (min < 60) return `${min}분 전`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}시간 전`;
  const d = new Date(t);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

const Thumb = memo(function Thumb({ xml }: { xml: string }) {
  return (
    <View style={styles.thumb} pointerEvents="none">
      {xml ? <SvgXml xml={xml} width="100%" height="100%" onError={() => {}} /> : null}
    </View>
  );
});

export function HomeScreen({ boards, currentId, onOpen, onNew, onJoin, onOpenFile, onRename, onRemove }: {
  boards: BoardEntry[];
  /** The board that is in a shared room right now, if any. */
  currentId: string | null;
  onOpen: (id: string) => void; onNew: () => void; onJoin: () => void; onOpenFile: () => void;
  onRename: (id: string, name: string) => void; onRemove: (b: BoardEntry) => void;
}) {
  const [menu, setMenu] = useState<BoardEntry | null>(null);
  const [name, setName] = useState('');
  const saveName = () => { if (menu && name.trim() && name.trim() !== menu.name) onRename(menu.id, name); setMenu(null); };
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.body} bounces={false}>
        <View style={[styles.hero, boards.length > 0 && styles.heroSmall]}>
          <LogoMark size={boards.length ? 56 : 84} />
          <Text style={[styles.title, boards.length > 0 && { fontSize: 26, marginTop: 10 }]}>SketchBoard</Text>
          <Text style={styles.lead}>함께 그리는 화이트보드</Text>
        </View>

        <Button big label={boards.length ? '✏️  새 보드' : '✏️  그리기 시작'} onPress={onNew} />
        <View style={styles.row}>
          <Button variant="secondary" label="👥 초대로 참가" onPress={onJoin} style={styles.half} />
          <Button variant="secondary" label="📂 파일 열기" onPress={onOpenFile} style={styles.half} />
        </View>

        {boards.length ? (
          <View>
            <Text style={styles.section}>최근 보드</Text>
            <View style={styles.grid}>
              {boards.map((b) => (
                <View key={b.id} style={styles.board}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${b.name} 이어서 그리기`} onPress={() => onOpen(b.id)}
                    style={({ pressed }) => pressed && { opacity: 0.7 }}>
                    <Thumb xml={b.thumb} />
                  </Pressable>
                  <View style={styles.boardRow}>
                    <Pressable style={{ flex: 1 }} onPress={() => onOpen(b.id)} accessible={false}>
                      <Text style={styles.boardName} numberOfLines={1}>{b.name}</Text>
                      <Text style={styles.boardTime}>{b.id === currentId ? '함께 그리는 중' : when(b.updatedAt)}</Text>
                    </Pressable>
                    <IconButton label={`${b.name} 이름 바꾸기·삭제`} glyph="⋯" onPress={() => { setName(b.name); setMenu(b); }} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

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
      <Modal visible={menu !== null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenu(null)} accessibilityLabel="닫기" />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>보드 이름</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={80} returnKeyType="done" onSubmitEditing={saveName} accessibilityLabel="보드 이름" />
            <Button label="이름 저장" onPress={saveName} />
            <Button variant="danger" label="🗑  보드 삭제" onPress={() => { const b = menu; setMenu(null); if (b) setTimeout(() => onRemove(b), 350); }} style={{ marginTop: 8 }} />
            <Button variant="ghost" label="닫기" onPress={() => setMenu(null)} style={{ marginTop: 4 }} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 24, paddingBottom: 36, maxWidth: 560, width: '100%', alignSelf: 'center' },
  hero: { alignItems: 'center', marginTop: 20, marginBottom: 30 },
  heroSmall: { marginTop: 4, marginBottom: 20 },
  title: { marginTop: 16, fontSize: 32, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  lead: { marginTop: 4, fontSize: 17, color: colors.sub },
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  section: { marginTop: 28, marginBottom: 10, fontSize: 19, fontWeight: '800', color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  board: { width: '48.5%', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  thumb: { height: 112, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: colors.border, overflow: 'hidden' },
  boardRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingVertical: 4 },
  boardName: { fontSize: 15, fontWeight: '700', color: colors.text },
  boardTime: { fontSize: 12, color: colors.sub, marginTop: 1 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: 22, paddingBottom: 30 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text, marginBottom: 10 },
  input: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md - 2, backgroundColor: colors.bg, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: colors.text, marginBottom: 12 },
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
