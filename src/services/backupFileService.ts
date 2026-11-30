import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

export function buildBackupFilename(shopName: string): string {
  const slug = shopName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'shop';
  const datePart = new Date().toISOString().slice(0, 10);
  return `ShopBook_${slug}_${datePart}.json`;
}

export async function saveAndShareBackupFile(
  json: string,
  shopName: string
): Promise<{ filename: string; method: 'download' | 'file_share' | 'text_share' }> {
  const filename = buildBackupFilename(shopName);

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { filename, method: 'download' };
  }

  try {
    const file = new File(Paths.cache, filename);
    file.create({ intermediates: true, overwrite: true });
    await file.write(json);

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Save or Share Shop Backup',
        UTI: 'public.json',
      });
      return { filename, method: 'file_share' };
    }
  } catch {
    // Fall back to plain share if FileSystem / Sharing is unavailable
  }

  await Share.share({ message: json, title: filename });
  return { filename, method: 'text_share' };
}

export async function pickAndReadBackupFile(): Promise<{
  fileName: string;
  content: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const asset = result.assets[0];
  let content = '';
  if (asset.file && typeof asset.file.text === 'function') {
    content = await asset.file.text();
  } else {
    const pickedFile = new File(asset.uri);
    content = await pickedFile.text();
  }

  return {
    fileName: asset.name ?? 'backup.json',
    content,
  };
}
