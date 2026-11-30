import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

export const UPLOADS_ROOT_DIR = path.resolve(__dirname, '../../uploads');
export const RECEIPTS_UPLOAD_DIR = path.join(UPLOADS_ROOT_DIR, 'receipts');

export function ensureUploadsDir(): void {
  fs.mkdirSync(RECEIPTS_UPLOAD_DIR, { recursive: true });
}

const MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, RECEIPTS_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext =
      MIME_EXT[file.mimetype.toLowerCase()] ||
      path.extname(file.originalname || '').toLowerCase() ||
      '.jpg';
    cb(null, `receipt-${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

export const receiptUploadMiddleware = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    if (mime.startsWith('image/')) {
      cb(null, true);
      return;
    }
    cb(new Error('Only image files are allowed for receipt uploads.'));
  },
});

export function saveBase64Receipt(rawInput: string): string {
  ensureUploadsDir();
  const match = rawInput.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  const mime = match ? match[1].toLowerCase() : 'image/jpeg';
  const base64Data = match ? match[2] : rawInput;
  const ext = MIME_EXT[mime] ?? '.jpg';
  const filename = `receipt-${Date.now()}-${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(RECEIPTS_UPLOAD_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(base64Data, 'base64'));
  return `/uploads/receipts/${filename}`;
}
