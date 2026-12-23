import React, { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Alert, AppState, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { BoardEngine } from './src/engine';
import { library } from './src/library';
import { BoardScreen } from './src/screens/BoardScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RoomSheet } from './src/screens/RoomSheet';
import { openBytes } from './src/shared/hwp';
import type { BoardEntry } from './src/shared/library';
import { colors } from './src/theme';

const MAX_FILE = 50 * 1024 * 1024;
const message = (e: unknown) => (e instanceof Error ? e.message : '');

export default function App() {
  const engine = useMemo(() => new BoardEngine(), []);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [screen, setScreen] = useState<'home' | 'board'>('home');
  const [ready, setReady] = useState(false);
  const [joining, setJoining] = useState(false);
  const [boards, setBoards] = useState<BoardEntry[]>([]);

  const refresh = useCallback(async () => {
    await engine.flushSave();
    try { setBoards(await library.list()); } catch { Alert.alert('보드 목록을 읽지 못했어요'); }
  }, [engine]);

  useEffect(() => {
    const off = engine.subscribe(rerender);
    engine.onSaveError = () => Alert.alert('자동 저장을 하지 못했어요', '기기의 저장 공간을 확인해 주세요.');
    engine.migrate().catch(() => {}).then(refresh).finally(() => setReady(true));
    // iOS may end the app any time after it leaves the screen, so store pending strokes right away.
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') engine.flushSave(); });
    return () => { off(); sub.remove(); engine.leave(); };
  }, [engine, refresh]);

  const goHome = () => { setScreen('home'); refresh(); };

  /** Runs `go`, asking first when it would take the person out of a shared room. */
  const leavingRoom = useCallback((go: () => void) => {
    if (!engine.session) return go();
    Alert.alert('방에서 나갈까요?', '함께 그린 그림은 내 보드에 남아요.', [{ text: '취소', style: 'cancel' }, { text: '나가기', onPress: go }]);
  }, [engine]);

  const openFile = useCallback(async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      const asset = res.canceled ? null : res.assets[0];
      if (!asset) return;
      const file = new File(asset.uri);
      if ((asset.size ?? file.size ?? 0) > MAX_FILE) return Alert.alert('열지 못했어요', '파일이 너무 커요 (최대 50MB)');
      const doc = openBytes(await file.bytes());
      const name = asset.name.replace(/\.(sketchboard|hwpx?|json)$/i, '') || '보드';
      leavingRoom(async () => {
        setScreen('board');
        await engine.openImported(doc.board, name);
        if (doc.truncated) Alert.alert('앞부분만 가져왔어요', `문서가 길어서 ${doc.pages}쪽까지만 보드에 넣었어요.`);
      });
    } catch (e) { Alert.alert('열지 못했어요', message(e) || '파일을 읽는 중 문제가 생겼어요.'); }
  }, [engine, leavingRoom]);

  const openBoard = (id: string) => {
    if (id === engine.boardId) return setScreen('board');
    leavingRoom(() => { engine.openBoard(id).then(() => setScreen('board')).catch((e) => Alert.alert('열지 못했어요', message(e))); });
  };
  const startNew = () => leavingRoom(() => { engine.newBoard(); setScreen('board'); });
  const rename = (id: string, name: string) => { engine.rename(id, name).then(refresh).catch(() => Alert.alert('이름을 바꾸지 못했어요')); };
  const remove = (b: BoardEntry) => {
    Alert.alert(`‘${b.name}’ 보드를 삭제할까요?`, '삭제한 보드는 되살릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => { engine.remove(b.id).then(refresh).catch(() => Alert.alert('삭제하지 못했어요')); } },
    ]);
  };

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar style="dark" />
        {ready && screen === 'home' && (
          <HomeScreen
            boards={boards}
            currentId={engine.session ? engine.boardId : null}
            onOpen={openBoard}
            onNew={startNew}
            onJoin={() => setJoining(true)}
            onOpenFile={openFile}
            onRename={rename}
            onRemove={remove}
          />
        )}
        {ready && screen === 'board' && <BoardScreen engine={engine} onHome={goHome} onOpenFile={openFile} />}
        {screen === 'home' && (
          <RoomSheet engine={engine} visible={joining} freshBoard onClose={() => setJoining(false)} onJoined={() => { setJoining(false); setScreen('board'); }} />
        )}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
