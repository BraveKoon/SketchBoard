import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/ui';
import type { BoardEngine } from '../engine';
import { buildInvite, makeRoomCode, parseInvite } from '../shared/sync';
import { colors, radius } from '../theme';

/** Join (or leave) a shared room. The phone can join rooms; the desktop app or the relay server hosts them. */
export function RoomSheet({ engine, visible, freshBoard, onClose, onJoined }: {
  engine: BoardEngine; visible: boolean; onClose: () => void; onJoined: () => void;
  /** Join with an empty board (from Home), so the last opened board is not poured into someone else's room. */
  freshBoard?: boolean;
}) {
  const [name, setName] = useState(engine.me.name);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (visible) { setName(engine.me.name); setError(''); } }, [visible, engine]);
  const live = engine.session !== null;

  const join = () => {
    const raw = text.trim();
    let inv = parseInvite(raw);
    let created = false;
    if (!inv && /^(wss?:\/\/)?[\w.-]+(:\d+)?\/?$/i.test(raw)) {   // only a server address → open a fresh room on it
      const base = /^wss?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : `ws://${raw.replace(/\/+$/, '')}`;
      inv = parseInvite(buildInvite(base, makeRoomCode()));
      created = !!inv;
    }
    if (!inv) { setError('초대 주소가 올바르지 않아요. 예: ws://192.168.0.5:8787/ABC123'); return; }
    if (freshBoard) engine.newBoard();
    engine.join(inv.url, name);
    setError(created ? '새 방을 만들었어요. 주소를 친구에게 공유하세요.' : '');
    onJoined();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.root} contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Pressable accessibilityRole="button" accessibilityLabel="닫기" hitSlop={10} onPress={onClose}><Text style={styles.back}>‹ 뒤로</Text></Pressable>
            <Text style={styles.title}>함께 그리기</Text>
            <Text style={styles.desc}>같은 보드에 실시간으로 함께 그립니다</Text>
            <Text style={styles.label}>내 이름</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={24} placeholder="이름" placeholderTextColor={colors.sub} />
            {live ? (
              <View>
                <Text style={styles.status}>
                  {engine.status === 'online' ? `✅ 방에 들어와 있어요 (${engine.peers.length + 1}명)` : '연결하는 중이에요…'}
                </Text>
                <Text style={styles.label}>초대 주소</Text>
                <Text style={styles.invite} selectable>{engine.invite}</Text>
                <Button label="주소 공유하기" variant="secondary" onPress={() => { Share.share({ message: engine.invite ?? '' }).catch(() => {}); }} />
                <Button label="방에서 나가기" variant="danger" onPress={() => { engine.leave(); onClose(); }} style={{ marginTop: 8 }} />
              </View>
            ) : (
              <View>
                <Text style={styles.label}>초대 주소</Text>
                <TextInput
                  style={styles.input} value={text} onChangeText={setText} placeholder="ws://192.168.0.5:8787/ABC123"
                  placeholderTextColor={colors.sub} autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={join}
                />
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <Button big label="참가하기" onPress={join} style={{ marginTop: 6 }} />
                <Text style={styles.hint}>
                  데스크톱 앱(SketchBoard)에서 “방 열기”를 누르면 초대 주소가 나와요. 같은 Wi-Fi에서 입력하면 바로 함께 그릴 수 있어요.
                  인터넷으로 하려면 릴레이 서버의 wss:// 주소를 쓰세요.
                </Text>
              </View>
            )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  sheet: { padding: 20, paddingBottom: 36 },
  back: { color: colors.accentPress, fontSize: 17, fontWeight: '700', marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  desc: { marginTop: 6, marginBottom: 8, fontSize: 15, color: colors.sub },
  label: { marginTop: 10, marginBottom: 6, fontSize: 14, fontWeight: '700', color: colors.sub },
  input: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, padding: 14, fontSize: 16, color: colors.text },
  status: { marginTop: 8, fontSize: 16, fontWeight: '700', color: colors.text },
  invite: { backgroundColor: colors.accentSoft, borderRadius: radius.md - 2, padding: 12, marginBottom: 10, color: colors.text, fontSize: 14 },
  error: { marginTop: 8, color: colors.accentPress, fontWeight: '600' },
  hint: { marginTop: 12, color: colors.sub, fontSize: 13, lineHeight: 19 },
});
