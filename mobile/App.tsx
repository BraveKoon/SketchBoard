import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, AppState, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { PngExport } from './src/components/PngExport';
import { TabBar, type TabId } from './src/components/TabBar';
import { BoardEngine, type Tool as DrawTool } from './src/engine';
import { sharePng, shareText } from './src/exporter';
import { library } from './src/library';
import { BoardScreen } from './src/screens/BoardScreen';
import { ExportScreen } from './src/screens/ExportScreen';
import { FilesScreen } from './src/screens/FilesScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { RoomSheet } from './src/screens/RoomSheet';
import { SearchScreen } from './src/screens/SearchScreen';
import { ToolsScreen } from './src/screens/ToolsScreen';
import { deserialize, toSvg, visible, type Board } from './src/shared/board';
import { openBytes } from './src/shared/hwp';
import type { BoardEntry } from './src/shared/library';
import { colors } from './src/theme';
import type { ExportKind, Tool } from './src/tools';

const MAX_FILE = 50 * 1024 * 1024;
const message = (e: unknown) => (e instanceof Error ? e.message : '');

export default function App() {
  const engine = useMemo(() => new BoardEngine(), []);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [screen, setScreen] = useState<'tabs' | 'board'>('tabs');
  const [tab, setTab] = useState<TabId>('home');
  const [exporting, setExporting] = useState<(Tool & { action: { exportAs: ExportKind } }) | null>(null);
  const [png, setPng] = useState<{ board: Board; name: string } | null>(null);
  const exportBusy = useRef(false); // one export at a time: a second tap must not swap the picture or open a second share sheet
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

  const goHome = () => { setScreen('tabs'); refresh(); };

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

  const openBoard = ({ id }: BoardEntry) => {
    if (id === engine.boardId) return setScreen('board');
    leavingRoom(() => { engine.openBoard(id).then(() => setScreen('board')).catch((e) => Alert.alert('열지 못했어요', message(e))); });
  };
  const startNew = (tool: DrawTool) => leavingRoom(() => { engine.newBoard(); engine.tool = tool; setScreen('board'); });

  const exportBoard = async (b: BoardEntry, kind: ExportKind) => {
    if (exportBusy.current) return;
    exportBusy.current = true;
    let drawing = false; // the PNG is still being drawn; onPng finishes the export
    try {
      await engine.flushSave(); // include strokes that are not stored yet
      const { text, name } = await library.load(b.id);
      const board = deserialize(text);
      if (!visible(board).length) Alert.alert('빈 보드예요', '내보낼 그림이 없어요.');
      else if (kind === 'png') { drawing = true; setPng({ board, name }); }
      else if (kind === 'svg') await shareText(name, 'svg', toSvg(board)!);
      else await shareText(name, 'sketchboard', text);
    } catch (e) { Alert.alert('내보내지 못했어요', message(e)); } finally { if (!drawing) exportBusy.current = false; }
  };
  const onPng = async (name: string, b64: string | null) => {
    setPng(null);
    try {
      if (b64) await sharePng(name, b64); else Alert.alert('이미지를 만들지 못했어요');
    } catch (e) { Alert.alert('공유하지 못했어요', message(e)); } finally { exportBusy.current = false; }
  };

  const openTool = (t: Tool) => {
    const a = t.action;
    if (a === 'join') { if (engine.session) setScreen('board'); else setJoining(true); }
    else if (a === 'open') openFile();
    else if ('draw' in a) startNew(a.draw);
    else setExporting({ ...t, action: a });
  };

  const rename = (b: BoardEntry) => Alert.prompt('보드 이름', undefined, [
    { text: '취소', style: 'cancel' },
    { text: '저장', onPress: (name?: string) => { if (name?.trim()) engine.rename(b.id, name).then(refresh).catch(() => Alert.alert('이름을 바꾸지 못했어요')); } },
  ], 'plain-text', b.name);
  const remove = (b: BoardEntry) => Alert.alert(`‘${b.name}’ 보드를 삭제할까요?`, '삭제한 보드는 되살릴 수 없어요.', [
    { text: '취소', style: 'cancel' },
    { text: '삭제', style: 'destructive', onPress: () => { engine.remove(b.id).then(refresh).catch(() => Alert.alert('삭제하지 못했어요')); } },
  ]);
  const boardMenu = (b: BoardEntry) => {
    const items: [string, () => void][] = [
      ['이어서 그리기', () => openBoard(b)],
      ['이름 바꾸기', () => rename(b)],
      ['이미지(PNG)로 내보내기', () => exportBoard(b, 'png')],
      ['벡터(SVG)로 내보내기', () => exportBoard(b, 'svg')],
      ['보드 파일로 저장·공유', () => exportBoard(b, 'file')],
      ['삭제', () => remove(b)],
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: b.name, options: [...items.map(([l]) => l), '취소'], cancelButtonIndex: items.length, destructiveButtonIndex: items.length - 1 },
      (i) => { if (items[i]) setTimeout(items[i][1], 350); }, // the next sheet can only appear once this one has closed
    );
  };

  const tabs = { boards, liveId: engine.session ? engine.boardId : null, onTool: openTool, onBoard: openBoard, onMore: boardMenu };
  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar style="dark" />
        {ready && screen === 'board' && <BoardScreen engine={engine} onHome={goHome} onOpenFile={openFile} />}
        {ready && screen === 'tabs' && exporting && (
          <ExportScreen tool={exporting} boards={boards} onBack={() => setExporting(null)} onPick={(b) => exportBoard(b, exporting.action.exportAs)} />
        )}
        {ready && screen === 'tabs' && !exporting && (
          <>
            {tab === 'home' && <HomeScreen {...tabs} />}
            {tab === 'files' && <FilesScreen {...tabs} onRecent={() => setTab('home')} />}
            {tab === 'search' && <SearchScreen {...tabs} />}
            {tab === 'tools' && <ToolsScreen onOpen={openTool} />}
            <TabBar tab={tab} onChange={setTab} />
          </>
        )}
        {screen === 'tabs' && (
          <RoomSheet engine={engine} visible={joining} freshBoard onClose={() => setJoining(false)} onJoined={() => { setJoining(false); setScreen('board'); }} />
        )}
        {png ? (
          <PngExport board={png.board} onDone={(b64) => onPng(png.name, b64)} />
        ) : null}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
