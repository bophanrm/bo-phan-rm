import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const ROOT = process.cwd();

function loadEnvLocal() {
  const envPath = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const raw = fs.readFileSync(envPath, 'utf8');
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    out[k] = v;
  }
  return out;
}

function getVnTimestampLabel(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}_${get('hour')}-${get('minute')}-${get('second')}`;
}

async function listStorageFilesRecursive(supabase, bucket, prefix = '') {
  const files = [];
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !Array.isArray(data)) return files;

  for (const item of data) {
    const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
    // Supabase Storage folders have id === null and metadata === null
    if (!item.id && !item.metadata) {
      const nested = await listStorageFilesRecursive(supabase, bucket, itemPath);
      files.push(...nested);
    } else {
      files.push(itemPath);
    }
  }
  return files;
}

async function main() {
  const env = loadEnvLocal();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('Thieu NEXT_PUBLIC_SUPABASE_URL hoac NEXT_PUBLIC_SUPABASE_ANON_KEY trong .env.local');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const stamp = getVnTimestampLabel();
  const backupDir = path.join(ROOT, 'data', 'backups', `supabase-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  console.log(`Dang tai du lieu tu: ${supabaseUrl}`);
  const { data: rows, error } = await supabase
    .from('app_sync_store')
    .select('key, value, updated_at');

  if (error) {
    console.error('Loi khi doc app_sync_store:', error.message);
    process.exit(1);
  }

  const storeRows = Array.isArray(rows) ? rows : [];
  fs.writeFileSync(path.join(backupDir, 'store.json'), JSON.stringify(storeRows, null, 2), 'utf8');

  const keySummary = {};
  for (const row of storeRows) {
    if (Array.isArray(row.value)) {
      keySummary[row.key] = `Array(${row.value.length})`;
    } else if (row.value && typeof row.value === 'object') {
      keySummary[row.key] = `Object(${Object.keys(row.value).length} keys)`;
    } else {
      keySummary[row.key] = typeof row.value;
    }
  }

  // Tai toan bo tep trong Storage bucket 'task-attachments' (neu co)
  const storageFiles = await listStorageFilesRecursive(supabase, 'task-attachments');
  let downloadedStorageCount = 0;
  for (const filePath of storageFiles) {
    const { data: blob, error: dlErr } = await supabase.storage
      .from('task-attachments')
      .download(filePath);
    if (dlErr || !blob) continue;
    const dest = path.join(backupDir, 'storage', 'task-attachments', filePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const buf = Buffer.from(await blob.arrayBuffer());
    fs.writeFileSync(dest, buf);
    downloadedStorageCount++;
  }

  const manifest = {
    exportedAt: new Date().toISOString(),
    exportedAtVn: stamp,
    supabaseUrl,
    totalKeys: storeRows.length,
    keys: keySummary,
    storageFilesFound: storageFiles.length,
    storageFilesDownloaded: downloadedStorageCount,
  };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  console.log('=== BACKUP THANH CONG ===');
  console.log('Thu muc:', backupDir);
  console.log('Tong so key:', storeRows.length);
  console.log('Chi tiet:', JSON.stringify(keySummary, null, 2));
  console.log(`Anh Storage da tai: ${downloadedStorageCount}/${storageFiles.length}`);
}

main().catch((err) => {
  console.error('Backup that bai:', err);
  process.exit(1);
});
