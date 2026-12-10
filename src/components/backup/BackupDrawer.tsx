'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { formatLocalDate } from '@/utils/shiftHelper';
import {
  CheckCircle2,
  X,
  HardDrive,
  FileJson,
  Clock,
  UploadCloud,
  AlertCircle,
  RefreshCw,
  Folder,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  FileText,
  Cloud,
  Copy,
  Check,
  Zap,
  ShieldCheck,
} from 'lucide-react';

const APPS_SCRIPT_CODE = `function doGet() {
  return jsonRes({ success: true, status: 'Bo Phan RM Drive Sync Ready' });
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var action = data.action || 'backup';
    var folderId = (data.folderId || '').trim();
    var folder;

    if (folderId) {
      var match = folderId.match(/\\/folders\\/([a-zA-Z0-9_-]+)/);
      if (match && match[1]) folderId = match[1];
      folder = DriveApp.getFolderById(folderId);
    } else {
      var folders = DriveApp.getFoldersByName('Sao Lưu Bộ Phận RM');
      folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Sao Lưu Bộ Phận RM');
    }

    if (action === 'test') {
      return jsonRes({
        success: true,
        folderId: folder.getId(),
        folderName: folder.getName(),
        accountEmail: Session.getEffectiveUser().getEmail() || 'Google Drive cá nhân'
      });
    }

    if (action === 'list') {
      var files = folder.getFiles();
      var list = [];
      while (files.hasNext()) {
        var f = files.next();
        if (!f.isTrashed() && f.getMimeType() !== MimeType.FOLDER) {
          list.push({
            id: f.getId(),
            name: f.getName(),
            mimeType: f.getMimeType(),
            size: String(f.getSize()),
            createdTime: f.getDateCreated().toISOString(),
            webViewLink: f.getUrl()
          });
        }
      }
      list.sort(function(a, b) { return b.createdTime.localeCompare(a.createdTime); });
      return jsonRes({ success: true, files: list.slice(0, 15) });
    }

    if (action === 'download') {
      var target = DriveApp.getFileById(data.fileId);
      return jsonRes({ success: true, content: target.getBlob().getDataAsString() });
    }

    var created = folder.createFile(data.fileName, data.content, 'application/json');

    var allFiles = [];
    var it = folder.getFiles();
    while (it.hasNext()) {
      var item = it.next();
      if (!item.isTrashed() && item.getName().indexOf('BoPhanRM_Backup_') === 0) {
        allFiles.push(item);
      }
    }
    allFiles.sort(function(a, b) { return b.getDateCreated() - a.getDateCreated(); });
    for (var i = 30; i < allFiles.length; i++) {
      allFiles[i].setTrashed(true);
    }

    return jsonRes({
      success: true,
      folderId: folder.getId(),
      folderName: folder.getName(),
      file: {
        id: created.getId(),
        name: created.getName(),
        mimeType: created.getMimeType(),
        size: String(created.getSize()),
        createdTime: created.getDateCreated().toISOString(),
        webViewLink: created.getUrl()
      }
    });
  } catch (err) {
    return jsonRes({ success: false, error: err.message || String(err) });
  }
}

function jsonRes(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;

interface BackupDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

interface GoogleDriveBackupFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime: string;
  webViewLink?: string;
}

interface GoogleDriveConfigState {
  enabled: boolean;
  authType: 'apps_script' | 'oauth';
  appsScriptUrl?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthUserEmail?: string;
  isOAuthConnected?: boolean;
  folderId: string;
  folderName?: string;
  scheduleTime: string;
  frequency: 'daily' | '12h' | 'manual';
  hasClientSecret?: boolean;
  lastBackupTime?: string;
  lastBackupFileName?: string;
  lastBackupStatus?: 'success' | 'error' | 'idle';
  lastBackupError?: string;
}

export function BackupDrawer({ isOpen, onClose }: BackupDrawerProps) {
  const {
    currentUser,
    tasks,
    notifications,
    users,
    shiftsConfig,
    teams,
    shifts,
    scheduleApprovals,
    importBackup,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'gdrive' | 'local'>('gdrive');
  const [downloaded, setDownloaded] = useState(false);
  const [importStatus, setImportStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [driveConfig, setDriveConfig] = useState<GoogleDriveConfigState>({
    enabled: true,
    authType: 'apps_script',
    appsScriptUrl: '',
    oauthClientId: '',
    oauthClientSecret: '',
    folderId: '',
    scheduleTime: '00:00',
    frequency: 'daily',
    lastBackupStatus: 'idle',
  });

  const [copiedScript, setCopiedScript] = useState(false);
  const [showFolderOption, setShowFolderOption] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [syncingNow, setSyncingNow] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState<string | null>(null);
  const [syncErrorMsg, setSyncErrorMsg] = useState<string | null>(null);

  const [recentFiles, setRecentFiles] = useState<GoogleDriveBackupFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [restoringFileId, setRestoringFileId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && currentUser.role === 'ADMIN') {
      loadDriveConfig();
      loadRecentFiles();

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const driveConnected = params.get('drive_connected');
        const driveError = params.get('drive_error');

        if (driveConnected === 'true') {
          setTestResult({
            success: true,
            message: 'Đã liên kết Gmail cá nhân thành công! Bạn có thể bấm "Sao lưu ngay lên Drive".',
          });
          params.delete('drive_connected');
          const cleanQuery = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`);
        } else if (driveError) {
          setTestResult({
            success: false,
            message: `Liên kết Google thất bại: ${driveError}`,
          });
          params.delete('drive_error');
          const cleanQuery = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`);
        }
      }
    }
  }, [isOpen, currentUser.role]);

  const loadDriveConfig = async () => {
    try {
      const res = await fetch('/api/drive/config');
      const data = await res.json();
      if (data.success && data.config) {
        setDriveConfig((prev) => ({
          ...prev,
          ...data.config,
          authType: data.config.authType === 'oauth' ? 'oauth' : 'apps_script',
          oauthClientSecret: '',
        }));
      }
    } catch (err) {
      console.error('Lỗi nạp cấu hình Drive:', err);
    }
  };

  const loadRecentFiles = async () => {
    setLoadingFiles(true);
    try {
      const res = await fetch('/api/drive/backups');
      const data = await res.json();
      if (data.success && Array.isArray(data.files)) {
        setRecentFiles(data.files);
      }
    } catch (err) {
      console.error('Lỗi lấy danh sách file Drive:', err);
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleSaveConfig = async (customSuccessMessage?: string) => {
    setSavingConfig(true);
    setTestResult(null);
    try {
      const payload: any = {
        enabled: driveConfig.enabled,
        authType: driveConfig.authType,
        appsScriptUrl: driveConfig.appsScriptUrl,
        folderId: driveConfig.folderId,
        scheduleTime: driveConfig.scheduleTime,
        frequency: driveConfig.frequency,
        oauthClientId: driveConfig.oauthClientId,
      };
      if (driveConfig.oauthClientSecret) {
        payload.oauthClientSecret = driveConfig.oauthClientSecret;
      }

      const res = await fetch('/api/drive/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setDriveConfig((prev) => ({
          ...prev,
          ...data.config,
          authType: data.config.authType === 'oauth' ? 'oauth' : 'apps_script',
          oauthClientSecret: '',
        }));
        setTestResult({
          success: true,
          message: customSuccessMessage || 'Đã lưu cài đặt đồng bộ Google Drive!',
        });
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Lưu cài đặt thất bại.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Lỗi mạng khi lưu cài đặt.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setTestResult(null);
    setSyncErrorMsg(null);
    try {
      const payload: any = {
        authType: driveConfig.authType,
        appsScriptUrl: driveConfig.appsScriptUrl,
        folderId: driveConfig.folderId,
        oauthClientId: driveConfig.oauthClientId,
      };
      if (driveConfig.oauthClientSecret && !driveConfig.oauthClientSecret.includes('[ĐÃ BẢO MẬT]')) {
        payload.oauthClientSecret = driveConfig.oauthClientSecret;
      }

      const res = await fetch('/api/drive/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({
          success: true,
          message: data.message,
        });
        setDriveConfig((prev) => ({
          ...prev,
          enabled: true,
          folderName: data.folderName || prev.folderName,
          folderId: data.folderId || prev.folderId,
          oauthUserEmail: data.accountEmail || prev.oauthUserEmail,
        }));
        loadRecentFiles();
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Kiểm tra kết nối thất bại.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Không thể kết nối đến máy chủ.',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleStartOAuth = async () => {
    setConnectingOAuth(true);
    setTestResult(null);
    try {
      if (!driveConfig.oauthClientId?.trim()) {
        setTestResult({
          success: false,
          message: 'Vui lòng nhập OAuth Client ID trước khi bấm Đăng nhập Google.',
        });
        return;
      }
      if (!driveConfig.oauthClientSecret?.trim() && !driveConfig.hasClientSecret) {
        setTestResult({
          success: false,
          message: 'Vui lòng nhập OAuth Client Secret trước khi bấm Đăng nhập Google.',
        });
        return;
      }

      const saveRes = await fetch('/api/drive/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authType: 'oauth',
          oauthClientId: driveConfig.oauthClientId.trim(),
          oauthClientSecret: driveConfig.oauthClientSecret?.trim() || undefined,
          folderId: driveConfig.folderId,
        }),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json().catch(() => ({}));
        setTestResult({
          success: false,
          message: errData.error || 'Không thể lưu cấu hình OAuth.',
        });
        return;
      }

      const res = await fetch(
        `/api/drive/oauth/url?origin=${encodeURIComponent(window.location.origin)}&clientId=${encodeURIComponent(
          driveConfig.oauthClientId.trim()
        )}`
      );
      const data = await res.json();
      if (data.success && data.authUrl) {
        window.location.href = data.authUrl;
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Không thể tạo liên kết đăng nhập Google.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Lỗi khi bắt đầu xác thực Google.',
      });
    } finally {
      setConnectingOAuth(false);
    }
  };

  const handleDisconnectOAuth = async () => {
    if (!window.confirm('Ngắt liên kết tài khoản Google hiện tại để đổi sang tài khoản khác?')) {
      return;
    }
    try {
      const res = await fetch('/api/drive/disconnect', { method: 'POST' });
      const data = await res.json();
      if (data.success && data.config) {
        setDriveConfig((prev) => ({
          ...prev,
          ...data.config,
          isOAuthConnected: false,
          oauthUserEmail: '',
        }));
        setRecentFiles([]);
        setTestResult({
          success: true,
          message: 'Đã ngắt liên kết tài khoản Google.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Không thể ngắt kết nối Google Drive.',
      });
    }
  };

  const handleSyncNow = async () => {
    setSyncingNow(true);
    setSyncSuccessMsg(null);
    setSyncErrorMsg(null);
    setTestResult(null);

    try {
      const customConfig: any = {
        authType: driveConfig.authType,
        appsScriptUrl: driveConfig.appsScriptUrl,
        folderId: driveConfig.folderId,
        oauthClientId: driveConfig.oauthClientId,
      };
      if (driveConfig.oauthClientSecret && !driveConfig.oauthClientSecret.includes('[ĐÃ BẢO MẬT]')) {
        customConfig.oauthClientSecret = driveConfig.oauthClientSecret;
      }

      // Không gửi snapshotData (~5MB) từ client để tránh vượt giới hạn 4.5MB body của Vercel;
      // Server sẽ đọc trực tiếp toàn bộ dữ liệu mới nhất từ Supabase Cloud.
      const res = await fetch('/api/drive/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: customConfig,
          initiatedBy: `Quản trị viên ${currentUser.name}`,
        }),
      });

      const rawText = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Máy chủ trả về lỗi HTTP ${res.status}. Vui lòng thử lại.`);
      }

      if (data?.success && data?.backupFile) {
        setSyncSuccessMsg(`Đã sao lưu thành công file "${data.backupFile.name}" lên Google Drive!`);
        loadRecentFiles();
        loadDriveConfig();
      } else {
        setSyncErrorMsg(data?.error || 'Sao lưu lên Google Drive thất bại.');
      }
    } catch (err: any) {
      setSyncErrorMsg(err?.message || 'Lỗi mạng khi thực hiện sao lưu.');
    } finally {
      setSyncingNow(false);
    }
  };

  const handleRestoreFromDrive = async (file: GoogleDriveBackupFile) => {
    if (
      !window.confirm(
        `Khôi phục dữ liệu từ bản sao lưu "${file.name}"?\n\nDữ liệu hiện tại trên hệ thống sẽ được thay thế bằng bản sao lưu này.`
      )
    ) {
      return;
    }
    setRestoringFileId(file.id);
    setSyncSuccessMsg(null);
    setSyncErrorMsg(null);
    try {
      const res = await fetch('/api/drive/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileId: file.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.backupData) {
        setSyncErrorMsg(data.error || 'Không thể tải bản sao lưu từ Google Drive.');
        return;
      }
      const ok = importBackup(data.backupData);
      if (ok) {
        setSyncSuccessMsg(`Đã khôi phục thành công toàn bộ dữ liệu từ "${file.name}"!`);
      } else {
        setSyncErrorMsg('File sao lưu không đúng định dạng hệ thống.');
      }
    } catch (err: any) {
      setSyncErrorMsg(err?.message || 'Lỗi mạng khi khôi phục dữ liệu từ Google Drive.');
    } finally {
      setRestoringFileId(null);
    }
  };

  const handleExportBackup = () => {
    const backupData = {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      totalTasks: tasks.length,
      users,
      teams,
      shifts,
      tasks,
      notifications,
      shiftsConfig,
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `BoPhanRM_Backup_${formatLocalDate(new Date())}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 3000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        const ok = importBackup(json);
        if (ok) {
          setImportStatus('success');
          setTimeout(() => {
            setImportStatus('idle');
            window.location.reload();
          }, 1200);
        } else {
          setImportStatus('error');
        }
      } catch (err) {
        console.error('Lỗi đọc file JSON:', err);
        setImportStatus('error');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (!isOpen || currentUser.role !== 'ADMIN') return null;

  const isDriveReady =
    driveConfig.authType === 'oauth'
      ? Boolean(driveConfig.isOAuthConnected)
      : Boolean(driveConfig.appsScriptUrl?.trim());

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs animate-fade-in">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base leading-snug">Sao Lưu & Đồng Bộ Dữ Liệu</h3>
              <p className="text-xs text-slate-500 font-medium">Bảo vệ an toàn dữ liệu Bộ Phận RM trên Gmail cá nhân</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-white px-5 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('gdrive')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-2 cursor-pointer transition-all ${
              activeTab === 'gdrive'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span>Google Drive (Gmail cá nhân)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('local')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-2 cursor-pointer transition-all ${
              activeTab === 'local'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            <span>Tải về máy & Realtime</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'gdrive' ? (
            <div className="space-y-4">
              {/* 1. Thẻ trạng thái & Nút sao lưu nhanh */}
              <div className="bg-gradient-to-br from-blue-50/90 to-indigo-50/70 border border-blue-200 rounded-2xl p-4 shadow-2xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-900">Đồng bộ Gmail cá nhân (15GB miễn phí)</h4>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          isDriveReady
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                        }`}
                      >
                        {isDriveReady ? 'Đã kết nối' : 'Chưa kết nối'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {isDriveReady
                        ? `Đang lưu tại thư mục "${driveConfig.folderName || 'Sao Lưu Bộ Phận RM'}"${
                            driveConfig.oauthUserEmail ? ` (${driveConfig.oauthUserEmail})` : ''
                          }. Tự động giữ 30 bản gần nhất.`
                        : 'Chỉ mất 1 phút thiết lập 1 lần để sao lưu thủ công và tự động định kỳ lên Drive cá nhân.'}
                    </p>

                    {driveConfig.lastBackupTime && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>Lần sao lưu gần nhất:</span>
                        <span className="text-blue-700 font-bold">
                          {new Date(driveConfig.lastBackupTime).toLocaleString('vi-VN')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Nút thao tác chính */}
                <div className="mt-4 pt-3 border-t border-blue-200/80 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncNow}
                    disabled={syncingNow || !isDriveReady}
                    className="flex-1 min-w-[180px] flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-2.5 px-4 rounded-xl text-xs shadow-xs transition-all cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${syncingNow ? 'animate-spin' : ''}`} />
                    <span>{syncingNow ? 'Đang tải lên Drive...' : 'Sao lưu ngay lên Drive'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testingConnection || !isDriveReady}
                    className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 font-semibold py-2.5 px-3.5 rounded-xl text-xs shadow-2xs transition-all cursor-pointer"
                  >
                    <ShieldCheck className={`w-4 h-4 ${testingConnection ? 'animate-pulse text-blue-600' : 'text-emerald-600'}`} />
                    <span>{testingConnection ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}</span>
                  </button>
                </div>

                {/* Thông báo kết quả */}
                {syncSuccessMsg && (
                  <div className="mt-3 p-2.5 rounded-xl bg-emerald-100/90 border border-emerald-300 text-emerald-900 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="font-semibold">{syncSuccessMsg}</span>
                  </div>
                )}
                {syncErrorMsg && (
                  <div className="mt-3 p-2.5 rounded-xl bg-rose-100/90 border border-rose-300 text-rose-900 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <span className="font-semibold leading-relaxed">{syncErrorMsg}</span>
                  </div>
                )}
                {testResult && (
                  <div
                    className={`mt-3 p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                      testResult.success
                        ? 'bg-emerald-100/90 border-emerald-300 text-emerald-900'
                        : 'bg-rose-100/90 border-rose-300 text-rose-900'
                    }`}
                  >
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    )}
                    <span className="font-semibold leading-relaxed">{testResult.message}</span>
                  </div>
                )}
              </div>

              {/* 2. Kết nối Gmail cá nhân */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-emerald-600" />
                    <span>Kết nối Google Drive cá nhân</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setDriveConfig({
                        ...driveConfig,
                        authType: driveConfig.authType === 'apps_script' ? 'oauth' : 'apps_script',
                      })
                    }
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
                  >
                    {driveConfig.authType === 'apps_script'
                      ? 'Chuyển sang OAuth 2.0'
                      : 'Quay lại cách nhanh (Apps Script)'}
                  </button>
                </div>

                {driveConfig.authType === 'apps_script' ? (
                  <div className="space-y-3">
                    <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 text-[11px] text-slate-700 space-y-2 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 text-[10px]">
                          1
                        </span>
                        <div className="space-y-1.5">
                          <p>
                            Bấm nút copy mã bên dưới, sau đó mở{' '}
                            <a
                              href="https://script.google.com/home/start"
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 underline font-bold"
                            >
                              script.google.com
                            </a>{' '}
                            &gt; <strong>Dự án mới</strong> &gt; xóa code cũ và dán vào.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(APPS_SCRIPT_CODE);
                              setCopiedScript(true);
                              setTimeout(() => setCopiedScript(false), 2500);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
                          >
                            {copiedScript ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedScript ? 'Đã copy mã Apps Script!' : 'Copy mã Apps Script'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 text-[10px]">
                          2
                        </span>
                        <p>
                          Bấm <strong>Triển khai (Deploy)</strong> &gt; <strong>Tùy chọn triển khai mới</strong> &gt; Chọn{' '}
                          <strong>Ứng dụng web</strong> &gt; Quyền truy cập: <strong>Bất kỳ ai (Anyone)</strong> &gt; Cấp quyền Drive.
                        </p>
                      </div>

                      <div className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 text-[10px]">
                          3
                        </span>
                        <p>
                          Dán link Web App (<code className="bg-white px-1 rounded border border-emerald-200">.../exec</code>) vào ô bên dưới và bấm{' '}
                          <strong>Kết nối ngay</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={driveConfig.appsScriptUrl || ''}
                        onChange={(e) => setDriveConfig({ ...driveConfig, appsScriptUrl: e.target.value })}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className="flex-1 text-xs font-mono px-3 py-2.5 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-hidden"
                      />
                      <button
                        type="button"
                        onClick={handleTestConnection}
                        disabled={testingConnection || !driveConfig.appsScriptUrl?.trim()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0"
                      >
                        {testingConnection ? 'Đang kết nối...' : 'Kết nối ngay'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs space-y-2.5">
                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">OAuth Client ID:</label>
                        <input
                          type="text"
                          value={driveConfig.oauthClientId || ''}
                          onChange={(e) => setDriveConfig({ ...driveConfig, oauthClientId: e.target.value })}
                          placeholder="xxxx.apps.googleusercontent.com"
                          className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-xl bg-white focus:border-blue-500 focus:outline-hidden"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">OAuth Client Secret:</label>
                        <input
                          type="password"
                          value={driveConfig.oauthClientSecret || ''}
                          onChange={(e) => setDriveConfig({ ...driveConfig, oauthClientSecret: e.target.value })}
                          placeholder={driveConfig.hasClientSecret ? '•••••••••••••••• (Đã lưu)' : 'Dán Client Secret vào đây'}
                          className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-xl bg-white focus:border-blue-500 focus:outline-hidden"
                        />
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-600 bg-white/90 p-2 rounded-lg border border-indigo-100">
                      <span className="font-bold">Redirect URI: </span>
                      <span className="font-mono select-all break-all">
                        {typeof window !== 'undefined' ? `${window.location.origin}/api/drive/oauth/callback` : '/api/drive/oauth/callback'}
                      </span>
                    </div>

                    {driveConfig.isOAuthConnected ? (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold text-emerald-800 text-xs flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Đã kết nối: {driveConfig.oauthUserEmail || 'Gmail cá nhân'}</span>
                        </span>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={handleStartOAuth}
                            disabled={connectingOAuth}
                            className="text-xs text-blue-700 underline font-bold cursor-pointer"
                          >
                            Đăng nhập lại
                          </button>
                          <button
                            type="button"
                            onClick={handleDisconnectOAuth}
                            className="text-xs text-rose-700 underline font-bold cursor-pointer"
                          >
                            Ngắt kết nối
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartOAuth}
                        disabled={connectingOAuth || !driveConfig.oauthClientId}
                        className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Cloud className="w-4 h-4" />
                        <span>{connectingOAuth ? 'Đang chuyển sang Google...' : 'Đăng nhập Google cấp quyền'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Lịch tự động sao lưu */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">Tự động sao lưu định kỳ</span>
                    <span className="text-[11px] text-slate-500">Hệ thống tự động đẩy bản sao lưu lên Drive theo lịch</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={driveConfig.enabled}
                      onChange={(e) => setDriveConfig({ ...driveConfig, enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                  </label>
                </div>

                {driveConfig.enabled && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Giờ sao lưu:</label>
                      <input
                        type="time"
                        value={driveConfig.scheduleTime}
                        onChange={(e) => setDriveConfig({ ...driveConfig, scheduleTime: e.target.value })}
                        className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">Tần suất:</label>
                      <select
                        value={driveConfig.frequency}
                        onChange={(e) => setDriveConfig({ ...driveConfig, frequency: e.target.value as any })}
                        className="w-full text-xs font-semibold px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-hidden"
                      >
                        <option value="daily">Hàng ngày (Mỗi 24h)</option>
                        <option value="12h">Mỗi 12 giờ</option>
                        <option value="manual">Chỉ thủ công</option>
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <button
                    type="button"
                    onClick={() => setShowFolderOption(!showFolderOption)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-600" />
                    <span>Tùy chọn thư mục lưu riêng (không bắt buộc)</span>
                    {showFolderOption ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showFolderOption && (
                    <div className="mt-2">
                      <input
                        type="text"
                        value={driveConfig.folderId}
                        onChange={(e) => setDriveConfig({ ...driveConfig, folderId: e.target.value })}
                        placeholder="Để trống để tự tạo thư mục 'Sao Lưu Bộ Phận RM'"
                        className="w-full text-xs font-medium px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-hidden"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveConfig()}
                  disabled={savingConfig}
                  className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold py-2.5 px-4 rounded-xl text-xs shadow-xs transition-all cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{savingConfig ? 'Đang lưu cài đặt...' : 'Lưu cài đặt lịch sao lưu'}</span>
                </button>
              </div>

              {/* 4. Danh sách bản sao lưu trên Drive */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    <span>Bản sao lưu trên Google Drive</span>
                  </h4>
                  <button
                    type="button"
                    onClick={loadRecentFiles}
                    disabled={loadingFiles}
                    className="text-slate-500 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    title="Làm mới danh sách"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {recentFiles.length === 0 ? (
                  <div className="text-center py-5 text-slate-500 text-xs">
                    <p>Chưa có bản sao lưu nào trên Drive hoặc chưa kết nối.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {recentFiles.map((file) => (
                      <div
                        key={file.id}
                        className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <FileJson className="w-4 h-4 text-blue-600 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{file.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {file.createdTime ? new Date(file.createdTime).toLocaleString('vi-VN') : ''} •{' '}
                              {file.size ? `${(Number(file.size) / 1024).toFixed(1)} KB` : 'JSON'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRestoreFromDrive(file)}
                            disabled={restoringFileId === file.id}
                            className="text-xs font-bold text-emerald-800 hover:text-white bg-emerald-50 hover:bg-emerald-600 disabled:opacity-50 px-2.5 py-1.5 rounded-lg border border-emerald-200 hover:border-emerald-600 transition-colors cursor-pointer"
                          >
                            {restoringFileId === file.id ? 'Đang khôi phục...' : 'Khôi phục'}
                          </button>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg border border-blue-200 flex items-center gap-1 transition-colors"
                            >
                              <span>Mở Drive</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* TAB 2: LOCAL BACKUP & SUPABASE */
            <div className="space-y-5">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                <div className="flex items-start space-x-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-sm font-semibold text-emerald-900">Đồng Bộ Đám Mây Realtime: ĐANG HOẠT ĐỘNG</h4>
                    <p className="text-xs text-emerald-700 mt-1 leading-relaxed">
                      Hệ thống kết nối trực tiếp với <strong>Supabase Cloud</strong>. Mọi thay đổi về phân ca, công việc, báo cáo tự động đồng bộ tức thì giữa các thiết bị.
                    </p>
                    <div className="mt-3 flex items-center space-x-1.5 text-[11px] text-emerald-800 font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Trạng thái: Trực tuyến (Đã liên kết bophanrm&apos;s Project)</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Tải bản sao lưu về máy tính:</h4>
                <button
                  onClick={handleExportBackup}
                  className="w-full flex items-center justify-center space-x-2 bg-slate-900 hover:bg-slate-800 text-white font-medium py-3 px-4 rounded-xl shadow-xs transition-all text-sm cursor-pointer"
                >
                  <FileJson className="w-4 h-4 text-blue-400" />
                  <span>{downloaded ? 'Đã tải thành công file Backup!' : 'Tải toàn bộ dữ liệu về máy (.JSON)'}</span>
                </button>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Nạp dữ liệu từ file sao lưu:</h4>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center justify-center space-x-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-medium py-3 px-4 rounded-xl shadow-2xs transition-all text-sm cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4 text-blue-600" />
                  <span>Nạp file sao lưu vào máy (.JSON)</span>
                </button>

                {importStatus === 'success' && (
                  <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Nạp dữ liệu thành công! Đang làm mới hệ thống...</span>
                  </div>
                )}

                {importStatus === 'error' && (
                  <div className="mt-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>File không đúng định dạng sao lưu hoặc bị lỗi.</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
