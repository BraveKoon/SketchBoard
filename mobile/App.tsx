import React, { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { BoardEngine } from './src/engine';
import { BoardScreen } from './src/screens/BoardScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RoomSheet } from './src/screens/RoomSheet';
import { colors } from './src/theme';

export default function App() {
  const engine = useMemo(() => new BoardEngine(), []);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [screen, setScreen] = useState<'home' | 'board'>('home');
  const [ready, setReady] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const off = engine.subscribe(rerender);
    engine.restore().finally(() => setReady(true));
    return () => { off(); engine.leave(); };
  }, [engine]);

  const openFile = useCallback(async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets[0]) return;
      const text = await new File(res.assets[0].uri).text();
      const apply = () => { try { engine.loadFile(text); setScreen('board'); } catch (e) { Alert.alert('열지 못했어요', e instanceof Error ? e.message : ''); } };
      if (engine.hasContent()) {
        Alert.alert('지금 보드를 바꿀까요?', '열려 있는 보드가 이 파일로 바뀌어요. 되돌리기(↶)로 돌아올 수 있어요.', [
          { text: '취소', style: 'cancel' }, { text: '바꾸기', onPress: apply },
        ]);
      } else apply();
    } catch { Alert.alert('열지 못했어요', '파일을 읽는 중 문제가 생겼어요.'); }
  }, [engine]);

  const startNew = () => {
    const go = () => { engine.leave(); engine.clearAll(); engine.history.undo.length = 0; engine.history.redo.length = 0; engine.fit(); engine.emit(); setScreen('board'); };
    if (!engine.hasContent()) return setScreen('board');
    Alert.alert('새 보드를 시작할까요?', '지금 그림은 지워져요.', [{ text: '취소', style: 'cancel' }, { text: '새로 시작', style: 'destructive', onPress: go }]);
  };

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar style="dark" />
        {ready && screen === 'home' && (
          <HomeScreen
            hasBoard={engine.hasContent()}
            onContinue={() => setScreen('board')}
            onNew={startNew}
            onJoin={() => setJoining(true)}
            onOpenFile={openFile}
          />
        )}
        {ready && screen === 'board' && <BoardScreen engine={engine} onHome={() => setScreen('home')} onOpenFile={openFile} />}
        {screen === 'home' && (
          <RoomSheet engine={engine} visible={joining} onClose={() => setJoining(false)} onJoined={() => { setJoining(false); setScreen('board'); }} />
        )}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
