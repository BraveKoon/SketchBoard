import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 60) || '내 보드';

async function shareFile(file: File, mimeType: string, UTI: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('이 기기에서는 공유를 쓸 수 없어요');
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: title });
}

export async function shareText(name: string, ext: 'svg' | 'sketchboard', content: string) {
  const file = new File(Paths.cache, `${safe(name)}.${ext}`);
  file.create({ overwrite: true });
  await file.write(content);
  if (ext === 'svg') await shareFile(file, 'image/svg+xml', 'public.svg-image', '벡터 이미지 저장·공유');
  else await shareFile(file, 'application/json', 'public.json', '보드 파일 저장·공유');
}

export async function sharePng(name: string, base64: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File(Paths.cache, `${safe(name)}.png`);
  file.create({ overwrite: true });
  await file.write(bytes);
  await shareFile(file, 'image/png', 'public.png', '이미지 저장·공유');
}
