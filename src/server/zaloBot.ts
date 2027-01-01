import { Zalo, ThreadType, LoginQRCallbackEventType } from 'zca-js';
import fs from 'node:fs';
import path from 'node:path';
import { supabase } from '@/lib/supabase';
import { QuantracService, WellScheduleConfigItem, DEFAULT_WELL_SCHEDULE_CONFIGS } from './quantracService';
import { calculateShiftTimes } from '@/utils/shiftHelper';
import { getPersonalName } from '@/utils/nameHelper';
import { ShiftInfo, CalendarEvent } from '@/types';
import { INITIAL_MAINTENANCE_ITEMS } from '@/data/maintenancePlanSeed';
import { computeMaintenanceCell, getCurrentWeekInfo, getYearWeeks } from '@/utils/maintenanceHelper';
import {
  getEventDiffDaysVn,
  getVnMinutesOfDay,
  getVnDateString,
  buildEventDayBeforeMessage,
  buildEventTodayMessage,
} from '@/utils/eventHelper';
import { dispatchPushNotifications } from '@/lib/pushServer';
import {
  extractProjectTaskIdFromEventKey,
  hasSubmittedOrApprovedCompletionReport,
  shouldSkipProjectZaloReminder,
} from '@/utils/zaloHelper';

// File lưu phiên đăng nhập Zalo Bot trên máy chủ
const SESSION_FILE_PATH = path.join(process.cwd(), '.zalo-session.json');

export interface ZaloWellReportConfig {
  enabled: boolean;
  time: string; // Giờ gửi định kỳ mỗi ngày, vd: "00:05", "07:00"
  sendToUser: boolean; // Gửi đến Zalo cá nhân
  targetUserId: string | null; // ID Zalo cá nhân
  targetUserName?: string | null; // Tên hiển thị người nhận
  sendToGroup: boolean; // Gửi vào nhóm Zalo
  targetGroupId: string | null; // ID nhóm nhận
  targetGroupName?: string | null; // Tên nhóm nhận
  lastSentDate?: string | null; // Ngày đã gửi gần nhất (YYYY-MM-DD)
}

export interface ZaloWellScheduleConfig {
  enabled: boolean;
  time: string; // Giờ gửi tự động mỗi ngày, vd: "18:30"
  sendToUser: boolean; // Gửi đến Zalo cá nhân
  targetUserId: string | null; // ID Zalo cá nhân
  targetUserName?: string | null; // Tên hiển thị người nhận
  sendToGroup: boolean; // Gửi vào nhóm Zalo
  targetGroupId: string | null; // ID nhóm nhận
  targetGroupName?: string | null; // Tên nhóm nhận
  lastSentDate?: string | null; // Ngày đã gửi gần nhất (YYYY-MM-DD)
  wells: WellScheduleConfigItem[]; // Bảng thông số định mức, lưu lượng và độ trễ từng giếng
}

export interface ZaloBotConfig {
  enabled: boolean;
  groupId: string | null;
  groupName?: string | null;
  notifyOnNewTask: boolean;
  notifyDailyShiftReminder: boolean;
  notifyProjectDeadline: boolean;
  notifyOvertime?: boolean;
  notifyPersonalDirect?: boolean;
  notifyGroupOnTask?: boolean;
  wellReport?: ZaloWellReportConfig;
  wellSchedule?: ZaloWellScheduleConfig;
}

export interface ZaloGroupInfo {
  id: string;
  name: string;
  totalMember?: number;
  avatar?: string;
}

interface ZaloSessionData {
  cookie: any;
  imei: string;
  userAgent: string;
  userInfo?: {
    id: string;
    name: string;
    avatar?: string;
  };
  config?: ZaloBotConfig;
}

class ZaloBotService {
  private zalo: any = null;
  private api: any = null;
  public status: 'DISCONNECTED' | 'GENERATING_QR' | 'QR_READY' | 'SCANNED' | 'CONNECTED' | 'ERROR' = 'DISCONNECTED';
  public qrCodeBase64: string | null = null;
  public qrExpiresAt: number | null = null;
  public errorMessage: string | null = null;
  public userInfo: { id: string; name: string; avatar?: string } | null = null;
  public config: ZaloBotConfig = {
    enabled: true,
    groupId: null,
    groupName: null,
    notifyOnNewTask: true,
    notifyDailyShiftReminder: true,
    notifyProjectDeadline: true,
    notifyOvertime: true,
    notifyPersonalDirect: true,
    notifyGroupOnTask: false,
    wellReport: {
      enabled: false,
      time: '00:05',
      sendToUser: true,
      targetUserId: null,
      targetUserName: null,
      sendToGroup: false,
      targetGroupId: null,
      targetGroupName: null,
      lastSentDate: null,
    },
    wellSchedule: {
      enabled: false,
      time: '18:30',
      sendToUser: true,
      targetUserId: null,
      targetUserName: null,
      sendToGroup: false,
      targetGroupId: null,
      targetGroupName: null,
      lastSentDate: null,
      wells: DEFAULT_WELL_SCHEDULE_CONFIGS,
    },
  };

  private loginPromise: Promise<any> | null = null;
  private reconnectPromise: Promise<boolean> | null = null;
  private lastReconnectFailAt = 0;
  private qrAbortController: AbortController | null = null;
  private schedulerInterval: NodeJS.Timeout | null = null;

  constructor() {
    // Không tự động gọi Zalo login trong lúc Next.js đang build static pages
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      return;
    }
    this.loadSavedSession();
    // Bật bộ lập lịch kiểm tra gửi báo cáo giếng, lịch mở giếng & tổng hợp chờ duyệt cuối ngày ngầm định kỳ
    // Bật bộ lập lịch kiểm tra gửi báo cáo giếng, lịch mở giếng, tổng hợp cuối ngày, gom việc sáng 07:20 & xả hàng đợi sau 06h
    this.schedulerInterval = setInterval(() => {
      this.checkAndTriggerWellReport();
      this.checkAndTriggerWellSchedule();
      this.checkAndTriggerMgmtPendingDigest();
      this.checkAndTriggerEventReminders();
      this.flushQuietHoursDigest();
      this.flushMorningTaskDigest();
    }, 30000);
  }

  // Tải cấu hình và phiên đã lưu từ trước (Hỗ trợ cả File cục bộ và Supabase Cloud)
  public async loadSavedSession() {
    try {
      // 1. Luôn tải CẤU HÌNH MỚI NHẤT từ Supabase (key = 'zalo_config') trước tiên!
      try {
        const { data: configRow } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'zalo_config')
          .maybeSingle();

        if (configRow?.value) {
          this.config = { ...this.config, ...configRow.value };
          console.log('[ZaloBot] Loaded latest config from Supabase zalo_config:', {
            wellReportEnabled: this.config.wellReport?.enabled,
            wellScheduleEnabled: this.config.wellSchedule?.enabled,
          });
        }
      } catch (e: any) {
        console.warn('[ZaloBot] Cannot load zalo_config from Supabase:', e.message);
      }

      // 2. Tải phiên đăng nhập (Cookie, IMEI, UserInfo) từ file hoặc Supabase zalo_session
      let data: ZaloSessionData | null = null;
      if (fs.existsSync(SESSION_FILE_PATH)) {
        try {
          const raw = fs.readFileSync(SESSION_FILE_PATH, 'utf-8');
          data = JSON.parse(raw);
        } catch (e) {
          // ignore
        }
      }

      if (!data || !data.cookie || !data.imei) {
        const { data: cloudRow } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'zalo_session')
          .maybeSingle();

        if (cloudRow?.value) {
          data = cloudRow.value;
          try {
            fs.writeFileSync(SESSION_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
          } catch (e) {
            // ignore
          }
        }
      }

      if (data && data.cookie && data.imei) {
        if (data.userInfo) this.userInfo = data.userInfo;
        // Khôi phục phiên ngầm (qua khóa đơn luồng chống gọi song song)
        await this.reconnect(data);
      }
    } catch (err: any) {
      console.warn('[ZaloBot] Cannot read saved session:', err.message);
    }
  }

  // Đảm bảo bot luôn ở trạng thái sẵn sàng kết nối, tự động thức dậy nếu container vừa khởi động lại hoặc ngủ đông
  public async ensureConnected(): Promise<boolean> {
    if (this.status === 'CONNECTED' && this.api) {
      return true;
    }
    if (this.reconnectPromise) {
      return await this.reconnectPromise;
    }
    console.log('[ZaloBot] Đang tự động nạp phiên và đánh thức kết nối bot từ Supabase...');
    await this.loadSavedSession();
    return this.status === 'CONNECTED' && Boolean(this.api);
  }

  // Tải nhanh cấu hình mới nhất từ Supabase mà không cần reconnect lại Zalo
  public async loadLatestConfigOnly() {
    try {
      const { data: configRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_config')
        .maybeSingle();

      if (configRow?.value) {
        this.config = { ...this.config, ...configRow.value };
      }
    } catch (e: any) {
      console.warn('[ZaloBot] Error in loadLatestConfigOnly:', e.message);
    }
  }

  // Lưu phiên và cấu hình vào file & Supabase Cloud
  private async saveSession(credentials: { cookie: any; imei: string; userAgent: string }) {
    try {
      const data: ZaloSessionData = {
        cookie: credentials.cookie,
        imei: credentials.imei,
        userAgent: credentials.userAgent,
        userInfo: this.userInfo || undefined,
        config: this.config,
      };

      try {
        fs.writeFileSync(SESSION_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
      } catch (e) {
        // ignore
      }

      // Đồng bộ lên Supabase Cloud
      await supabase.from('app_sync_store').upsert({
        key: 'zalo_session',
        value: data,
        updated_at: new Date().toISOString(),
      });

      console.log('[ZaloBot] Saved session successfully to file & cloud');
    } catch (err: any) {
      console.error('[ZaloBot] Failed to save session:', err.message);
    }
  }

  // Giải mã link nhóm Zalo (ví dụ https://zalo.me/g/qxgadv733) thành ID nhóm thực tế
  public async resolveGroupLink(linkOrCode: string): Promise<{ groupId: string; name?: string } | null> {
    if (!this.api) return null;
    try {
      const fullLink = linkOrCode.startsWith('http') ? linkOrCode : `https://zalo.me/g/${linkOrCode}`;
      console.log('[ZaloBot] Resolving group link:', fullLink);
      const res = await this.api.getGroupLinkInfo({ link: fullLink });
      console.log('[ZaloBot] getGroupLinkInfo result:', JSON.stringify(res));
      if (res && res.groupId) {
        return {
          groupId: String(res.groupId),
          name: res.name || undefined,
        };
      }
    } catch (e: any) {
      console.error('[ZaloBot] Failed to resolve group link:', e.message);
    }
    return null;
  }

  // Cập nhật cấu hình (Nhóm Zalo, các nút bật/tắt)
  public async updateConfig(newConfig: Partial<ZaloBotConfig>) {
    if (newConfig.groupId && (newConfig.groupId.includes('zalo.me') || !/^\d+$/.test(newConfig.groupId))) {
      const resolved = await this.resolveGroupLink(newConfig.groupId);
      if (resolved) {
        newConfig.groupId = resolved.groupId;
        if (resolved.name) {
          newConfig.groupName = resolved.name;
        }
      }
    }

    this.config = { ...this.config, ...newConfig };
    try {
      if (fs.existsSync(SESSION_FILE_PATH)) {
        try {
          const raw = fs.readFileSync(SESSION_FILE_PATH, 'utf-8');
          const data = JSON.parse(raw);
          data.config = this.config;
          fs.writeFileSync(SESSION_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
        } catch (e) {}
      }

      // 1. Lưu vào bảng app_sync_store với key = zalo_config
      await supabase.from('app_sync_store').upsert({
        key: 'zalo_config',
        value: this.config,
        updated_at: new Date().toISOString(),
      });

      // 2. Đồng bộ lại vào zalo_session trên Supabase
      const { data: sessionRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_session')
        .maybeSingle();

      if (sessionRow?.value) {
        const sessionData = sessionRow.value;
        sessionData.config = this.config;
        await supabase.from('app_sync_store').upsert({
          key: 'zalo_session',
          value: sessionData,
          updated_at: new Date().toISOString(),
        });
      }

      console.log('[ZaloBot] Config successfully synced to Supabase zalo_config & zalo_session');
    } catch (e: any) {
      console.error('[ZaloBot] Error updating config in Supabase:', e.message);
    }
  }

  // Cảnh báo Admin qua Web Push (tối đa 1 lần/ngày) khi Zalo Bot rớt phiên
  private async notifyAdminDisconnect(reason?: string) {
    if (process.env.NEXT_PHASE === 'phase-production-build') return;
    try {
      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      const lockKey = `lock_zalo_disconnect_alert_${todayVnStr}`;
      const { error: lockError } = await supabase.from('app_sync_store').insert({
        key: lockKey,
        value: { lockedAt: new Date().toISOString(), reason: reason || 'Session expired' },
      });
      if (lockError) return;

      const { data: usersRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'users')
        .maybeSingle();

      const allUsers = Array.isArray(usersRow?.value) ? usersRow.value : [];
      const adminIds: string[] = allUsers
        .filter((u: any) => u?.role === 'ADMIN' && typeof u?.id === 'string')
        .map((u: any) => u.id);

      if (adminIds.length === 0) return;

      await dispatchPushNotifications(
        adminIds.map((userId) => ({
          userId,
          title: '⚠️ Zalo Bot vừa mất kết nối',
          message: `Phiên đăng nhập Zalo Bot đã hết hạn (${reason || 'cần quét lại QR'}). Vui lòng mở mục Zalo Bot để quét lại mã QR.`,
        }))
      );
    } catch (e) {
      // ignore push alert error
    }
  }

  // Khôi phục kết nối từ cookie đã lưu (có khóa đơn luồng & cooldown chống spam Zalo)
  public async reconnect(data: ZaloSessionData): Promise<boolean> {
    if (this.status === 'CONNECTED' && this.api) return true;
    if (this.reconnectPromise) return await this.reconnectPromise;

    // Nếu vừa mới thất bại trong 30 giây gần nhất, tránh bắn lại login() liên tục
    if (this.lastReconnectFailAt && Date.now() - this.lastReconnectFailAt < 30_000) {
      return false;
    }

    this.reconnectPromise = (async () => {
      try {
        this.zalo = new Zalo();
        const api = await this.zalo.login({
          cookie: data.cookie,
          imei: data.imei,
          userAgent: data.userAgent,
        });
        this.api = api;
        this.status = 'CONNECTED';
        this.errorMessage = null;
        this.lastReconnectFailAt = 0;

        try {
          const acc = await api.fetchAccountInfo();
          const profile = acc?.profile || acc?.data;
          if (profile) {
            this.userInfo = {
              id: String(profile.userId || profile.uid || '478612719720194465'),
              name: profile.displayName || profile.name || 'Nguyên Nguyễn',
              avatar: profile.avatar,
            };
          }
        } catch (e) {
          if (!this.userInfo) {
            this.userInfo = {
              id: '478612719720194465',
              name: 'Nguyên Nguyễn',
            };
          }
        }

        // Tự động cập nhật cookie mới nếu Zalo cấp lại trong phiên
        try {
          const ctx = typeof api.getContext === 'function' ? api.getContext() : null;
          const freshCookie = ctx?.cookie;
          if (freshCookie && JSON.stringify(freshCookie) !== JSON.stringify(data.cookie)) {
            await this.saveSession({
              cookie: freshCookie,
              imei: ctx?.imei || data.imei,
              userAgent: ctx?.userAgent || data.userAgent,
            });
          }
        } catch (e) {
          // ignore
        }

        // Tự động gán nhóm NDCM nếu chưa có nhóm
        if (!this.config.groupId) {
          this.config.groupId = '1433362129226216673';
          this.config.groupName = 'NDCM';
        }

        console.log('[ZaloBot] Reconnected successfully to Zalo account:', this.userInfo?.name);
        return true;
      } catch (err: any) {
        console.warn('[ZaloBot] Reconnect failed, need new QR scan:', err.message);
        this.status = 'DISCONNECTED';
        this.errorMessage = err?.message || 'Đăng nhập thất bại';
        this.lastReconnectFailAt = Date.now();
        this.notifyAdminDisconnect(err?.message).catch(() => {});
        return false;
      } finally {
        this.reconnectPromise = null;
      }
    })();

    return await this.reconnectPromise;
  }

  // Bắt đầu tạo mã QR để người dùng quét
  public async startQRLogin(): Promise<{ status: string; qrCode: string | null; errorMessage?: string | null }> {
    if (this.status === 'QR_READY' && this.qrCodeBase64 && this.qrExpiresAt && Date.now() < this.qrExpiresAt) {
      return { status: this.status, qrCode: this.qrCodeBase64 };
    }

    this.status = 'GENERATING_QR';
    this.qrCodeBase64 = null;
    this.errorMessage = null;
    this.zalo = new Zalo();

    try {
      await supabase.from('app_sync_store').upsert({
        key: 'zalo_qr_state',
        value: { status: 'GENERATING_QR', qrCode: null, updatedAt: Date.now() },
        updated_at: new Date().toISOString(),
      });
    } catch (e) {}

    return new Promise((resolve) => {
      let resolved = false;
      const safeResolve = (res: { status: string; qrCode: string | null; errorMessage?: string | null }) => {
        if (!resolved) {
          resolved = true;
          resolve(res);
        }
      };

      // Timeout 15 giây nếu Zalo chưa phản hồi kịp
      const timeoutTimer = setTimeout(() => {
        safeResolve({ status: this.status, qrCode: this.qrCodeBase64, errorMessage: this.errorMessage });
      }, 15000);

      this.loginPromise = (async () => {
        try {
          const api = await this.zalo.loginQR(
            {
              userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
            },
            async (event: any) => {
              if (event.type === LoginQRCallbackEventType.QRCodeGenerated) {
                this.status = 'QR_READY';
                this.qrCodeBase64 = event.data.image.startsWith('data:image')
                  ? event.data.image
                  : `data:image/png;base64,${event.data.image}`;
                this.qrExpiresAt = Date.now() + 90000;
                console.log('[ZaloBot] QR Code generated successfully.');

                try {
                  await supabase.from('app_sync_store').upsert({
                    key: 'zalo_qr_state',
                    value: { status: 'QR_READY', qrCode: this.qrCodeBase64, expiresAt: this.qrExpiresAt, updatedAt: Date.now() },
                    updated_at: new Date().toISOString(),
                  });
                } catch (e) {}

                clearTimeout(timeoutTimer);
                safeResolve({ status: 'QR_READY', qrCode: this.qrCodeBase64 });
              } else if (event.type === LoginQRCallbackEventType.QRCodeScanned) {
                this.status = 'SCANNED';
                console.log('[ZaloBot] QR Code has been scanned by user!');
                try {
                  await supabase.from('app_sync_store').upsert({
                    key: 'zalo_qr_state',
                    value: { status: 'SCANNED', qrCode: this.qrCodeBase64, updatedAt: Date.now() },
                    updated_at: new Date().toISOString(),
                  });
                } catch (e) {}
              } else if (event.type === LoginQRCallbackEventType.QRCodeExpired) {
                this.status = 'DISCONNECTED';
                this.qrCodeBase64 = null;
                this.errorMessage = 'Mã QR đã hết hạn, vui lòng bấm thử lại.';
                console.log('[ZaloBot] QR Code expired.');
                try {
                  await supabase.from('app_sync_store').upsert({
                    key: 'zalo_qr_state',
                    value: { status: 'DISCONNECTED', qrCode: null, errorMessage: this.errorMessage, updatedAt: Date.now() },
                    updated_at: new Date().toISOString(),
                  });
                } catch (e) {}
              } else if (event.type === LoginQRCallbackEventType.QRCodeDeclined) {
                this.status = 'DISCONNECTED';
                this.qrCodeBase64 = null;
                this.errorMessage = 'Đăng nhập bị từ chối trên điện thoại.';
                console.log('[ZaloBot] QR Code declined.');
                try {
                  await supabase.from('app_sync_store').upsert({
                    key: 'zalo_qr_state',
                    value: { status: 'DISCONNECTED', qrCode: null, errorMessage: this.errorMessage, updatedAt: Date.now() },
                    updated_at: new Date().toISOString(),
                  });
                } catch (e) {}
              } else if (event.type === LoginQRCallbackEventType.GotLoginInfo) {
                this.config.enabled = true;
                await this.saveSession(event.data);
                await this.updateConfig({ enabled: true });
                try {
                  await supabase.from('app_sync_store').upsert({
                    key: 'zalo_qr_state',
                    value: { status: 'CONNECTED', qrCode: null, updatedAt: Date.now() },
                    updated_at: new Date().toISOString(),
                  });
                } catch (e) {}
              }
            }
          );

          this.api = api;
          this.status = 'CONNECTED';
          this.qrCodeBase64 = null;
          this.errorMessage = null;

          // Lấy thông tin tài khoản vừa đăng nhập
          try {
            const accountInfo = await api.fetchAccountInfo();
            if (accountInfo && accountInfo.data) {
              this.userInfo = {
                id: accountInfo.data.userId || accountInfo.data.uid,
                name: accountInfo.data.name || accountInfo.data.displayName || 'Tài khoản Zalo',
                avatar: accountInfo.data.avatar,
              };
            }
          } catch (e) {
            this.userInfo = {
              id: 'zalo-user',
              name: 'Zalo Bot Cấp 2',
            };
          }

          // Cập nhật lại file với userInfo
          if (fs.existsSync(SESSION_FILE_PATH)) {
            try {
              const raw = fs.readFileSync(SESSION_FILE_PATH, 'utf-8');
              const data = JSON.parse(raw);
              data.userInfo = this.userInfo;
              fs.writeFileSync(SESSION_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
            } catch (e) {}
          }

          console.log('[ZaloBot] Login completely successful! User:', this.userInfo?.name);
        } catch (err: any) {
          console.error('[ZaloBot] Login error:', err.message);
          this.status = 'ERROR';
          this.errorMessage = err.message || 'Lỗi kết nối Zalo';
          clearTimeout(timeoutTimer);
          safeResolve({ status: 'ERROR', qrCode: null, errorMessage: this.errorMessage });
        }
      })();
    });
  }

  // Lấy danh sách nhóm Zalo mà tài khoản đang tham gia
  public async getGroups(): Promise<ZaloGroupInfo[]> {
    if (this.status !== 'CONNECTED' || !this.api) {
      return [];
    }

    try {
      const res = await this.api.getAllGroups();
      console.log('[ZaloBot] getAllGroups raw response:', JSON.stringify(res));

      let groupIds: string[] = [];
      if (res) {
        if (Array.isArray(res.gridList)) {
          groupIds = res.gridList;
        } else if (res.gridVerMap && typeof res.gridVerMap === 'object') {
          groupIds = Object.keys(res.gridVerMap);
        } else if (Array.isArray(res)) {
          groupIds = res;
        }
      }

      // Luôn đảm bảo nhóm NDCM có trong danh sách
      if (!groupIds.includes('1433362129226216673')) {
        groupIds.unshift('1433362129226216673');
      }

      console.log(`[ZaloBot] Extracted ${groupIds.length} group IDs:`, groupIds);

      // Lấy chi tiết thông tin các nhóm bằng getGroupInfo
      try {
        const infoRes = await this.api.getGroupInfo(groupIds);
        console.log('[ZaloBot] getGroupInfo raw response keys:', infoRes ? Object.keys(infoRes) : null);
        const gridInfoMap = infoRes?.gridInfoMap || {};

        return groupIds.map((gid) => {
          const info = gridInfoMap[gid];
          const isNDCM = gid === '1433362129226216673';
          return {
            id: String(gid),
            name: info?.name || (isNDCM ? 'NDCM' : `Nhóm ${gid}`),
            totalMember: info?.totalMember || (isNDCM ? 21 : (Array.isArray(info?.memberIds) ? info.memberIds.length : undefined)),
            avatar: info?.avt,
          };
        });
      } catch (errInfo: any) {
        console.warn('[ZaloBot] getGroupInfo failed, falling back to ID list:', errInfo.message);
        return groupIds.map((gid) => ({
          id: String(gid),
          name: gid === '1433362129226216673' ? 'NDCM' : `Nhóm ${gid}`,
          totalMember: gid === '1433362129226216673' ? 21 : undefined,
        }));
      }
    } catch (err: any) {
      console.error('[ZaloBot] Failed to get groups:', err.message);
      return [];
    }
  }

  /**
   * Khung giờ yên tĩnh (21:00 -> 06:00 sáng hôm sau theo giờ Việt Nam)
   * để tránh gửi tin nhắn Zalo làm phiền mọi người vào ban đêm.
   */
  public isQuietHours(now: Date = new Date()): boolean {
    const vnHourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      hour12: false,
    }).format(now);
    const vnHour = Number(vnHourStr) % 24;
    return vnHour >= 21 || vnHour < 6;
  }

  /**
   * Khung giờ gom việc mới buổi sáng (06:00 -> trước 07:20 GMT+7 HCMC):
   * Các công việc bình thường giao trong khung này sẽ được gom thành 1 tin tổng hợp lúc 07:20.
   */
  public isMorningBatchWindow(now: Date = new Date()): boolean {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const mins = h * 60 + m;
    return mins >= 6 * 60 && mins < 7 * 60 + 20;
  }

  // Gửi tin nhắn vào nhóm
  public async sendGroupMessage(groupId: string, messageText: string): Promise<{ success: boolean; error?: string }> {
    await this.ensureConnected();
    if (this.status !== 'CONNECTED' || !this.api) {
      return { success: false, error: 'Zalo Bot chưa được kết nối hoặc phiên đăng nhập đã hết hạn' };
    }

    try {
      await this.api.sendMessage(
        {
          msg: messageText,
        },
        groupId,
        ThreadType.Group
      );
      console.log(`[ZaloBot] Sent message to group ${groupId} successfully!`);
      return { success: true };
    } catch (err: any) {
      console.error('[ZaloBot] Error sending message:', err.message);
      return { success: false, error: err.message };
    }
  }

  // Gửi tin nhắn cá nhân (1:1 chat)
  public async sendDirectMessage(userId: string, messageText: string): Promise<{ success: boolean; error?: string }> {
    await this.ensureConnected();
    if (this.status !== 'CONNECTED' || !this.api) {
      return { success: false, error: 'Zalo Bot chưa được kết nối hoặc phiên đăng nhập đã hết hạn' };
    }

    try {
      await this.api.sendMessage(
        { msg: messageText },
        userId,
        ThreadType.User
      );
      console.log(`[ZaloBot] Sent direct message to user ${userId} successfully!`);
      return { success: true };
    } catch (err: any) {
      console.error('[ZaloBot] Error sending direct message:', err.message);
      return { success: false, error: err.message };
    }
  }

  /**
   * Gửi tin nhắn riêng 1-1 có khóa chống gửi trùng (eventKeyPrefix),
   * kiểm tra cooldown (chống spam khi nộp lại liên tiếp) và lọc trùng người nhận.
   */
  public async sendDirectNotificationsWithGuard(params: {
    recipientUserIds?: string[];
    directZaloUserIds?: string[];
    message: string;
    eventKeyPrefix?: string;
    cooldownKeyPrefix?: string;
    cooldownMs?: number;
    type?: string;
  }): Promise<{
    success: boolean;
    sentCount: number;
    skippedCount: number;
    results: { userId?: string; zaloUserId?: string; status: string; error?: string }[];
  }> {
    await this.ensureConnected();
    if (this.status !== 'CONNECTED' || !this.api) {
      return {
        success: false,
        sentCount: 0,
        skippedCount: 0,
        results: [{ status: 'error', error: 'Zalo Bot chưa được kết nối hoặc phiên đăng nhập đã hết hạn' }],
      };
    }

    const {
      recipientUserIds = [],
      directZaloUserIds = [],
      message,
      eventKeyPrefix,
      cooldownKeyPrefix,
      cooldownMs = 0,
      type = 'DIRECT',
    } = params;

    if (type !== 'TEST' && this.isQuietHours()) {
      console.log('[ZaloBot] Đã tạm hoãn gửi tin 1-1 vì đang trong khung giờ nghỉ (21:00 - 06:00).');
      return {
        success: true,
        sentCount: 0,
        skippedCount: recipientUserIds.length + directZaloUserIds.length,
        results: [{ status: 'skipped_quiet_hours' }],
      };
    }

    // Tải danh sách users từ Supabase để ánh xạ userId -> zaloUserId
    let appUsers: any[] = [];
    if (recipientUserIds.length > 0) {
      try {
        const { data } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'users')
          .maybeSingle();
        if (Array.isArray(data?.value)) {
          appUsers = data.value;
        }
      } catch {
        // ignore
      }
    }

    const targets: { userId?: string; zaloUserId: string }[] = [];
    const seenZaloIds = new Set<string>();
    const results: { userId?: string; zaloUserId?: string; status: string; error?: string }[] = [];

    for (const uid of Array.from(new Set(recipientUserIds))) {
      const matched = appUsers.find((u) => u.id === uid);
      const zId = matched?.zaloUserId ? String(matched.zaloUserId).trim() : '';
      if (!zId) {
        results.push({ userId: uid, status: 'skipped_no_zalo_id' });
        continue;
      }
      if (seenZaloIds.has(zId)) continue;
      seenZaloIds.add(zId);
      targets.push({ userId: uid, zaloUserId: zId });
    }

    for (const rawZaloId of directZaloUserIds) {
      const zId = String(rawZaloId || '').trim();
      if (!zId || seenZaloIds.has(zId)) continue;
      seenZaloIds.add(zId);
      targets.push({ zaloUserId: zId });
    }

    if (targets.length === 0) {
      return { success: true, sentCount: 0, skippedCount: results.length, results };
    }

    // Nạp bảng cooldown nếu có
    let cooldownMap: Record<string, number> = {};
    let cooldownUpdated = false;
    if (cooldownKeyPrefix && cooldownMs > 0) {
      try {
        const { data } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'zalo_direct_cooldowns')
          .maybeSingle();
        if (data?.value && typeof data.value === 'object') {
          cooldownMap = data.value as Record<string, number>;
        }
      } catch {
        // ignore
      }
    }

    let sentCount = 0;
    let skippedCount = results.length;
    const sentLogs: any[] = [];

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];

      const lockKey = eventKeyPrefix ? `lock_zalo_evt_${eventKeyPrefix}_${target.zaloUserId}` : null;

      // 1. Kiểm tra khóa nguyên tử chống gửi trùng theo sự kiện
      if (lockKey) {
        const { error: lockError } = await supabase
          .from('app_sync_store')
          .insert({ key: lockKey, value: { sentAt: new Date().toISOString(), type } });
        if (lockError) {
          skippedCount++;
          results.push({ userId: target.userId, zaloUserId: target.zaloUserId, status: 'skipped_duplicate_event' });
          continue;
        }
      }

      // 2. Kiểm tra cooldown chống spam nộp lặp liên tục
      if (cooldownKeyPrefix && cooldownMs > 0) {
        const cKey = `${cooldownKeyPrefix}_${target.zaloUserId}`;
        const lastMs = cooldownMap[cKey] || 0;
        if (Date.now() - lastMs < cooldownMs) {
          if (lockKey) {
            await supabase.from('app_sync_store').delete().eq('key', lockKey);
          }
          skippedCount++;
          results.push({ userId: target.userId, zaloUserId: target.zaloUserId, status: 'skipped_cooldown' });
          continue;
        }
        cooldownMap[cKey] = Date.now();
        cooldownUpdated = true;
      }

      const sendRes = await this.sendDirectMessage(target.zaloUserId, message);
      if (sendRes.success) {
        sentCount++;
        results.push({ userId: target.userId, zaloUserId: target.zaloUserId, status: 'sent' });
        sentLogs.push({
          id: `zlog-${Date.now()}-${i}`,
          type,
          userId: target.userId || null,
          zaloUserId: target.zaloUserId,
          eventKeyPrefix: eventKeyPrefix || null,
          sentAt: new Date().toISOString(),
        });
      } else {
        // Giải phóng khóa nếu gửi thất bại để lần chạy sau có thể gửi bù lại
        if (lockKey) {
          await supabase.from('app_sync_store').delete().eq('key', lockKey);
        }
        results.push({ userId: target.userId, zaloUserId: target.zaloUserId, status: 'error', error: sendRes.error });
      }

      // Giãn cách 600ms giữa các người nhận để tránh Zalo chặn spam
      if (i < targets.length - 1) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    if (cooldownUpdated) {
      try {
        await supabase.from('app_sync_store').upsert({
          key: 'zalo_direct_cooldowns',
          value: cooldownMap,
          updated_at: new Date().toISOString(),
        });
      } catch {
        // ignore
      }
    }

    if (sentLogs.length > 0) {
      try {
        const { data: logRow } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'zalo_direct_logs')
          .maybeSingle();
        const existing = Array.isArray(logRow?.value) ? logRow.value : [];
        await supabase.from('app_sync_store').upsert({
          key: 'zalo_direct_logs',
          value: [...sentLogs, ...existing].slice(0, 200),
          updated_at: new Date().toISOString(),
        });
      } catch {
        // ignore
      }
    }

    return { success: true, sentCount, skippedCount, results };
  }

  // Lấy danh sách bạn bè / danh bạ Zalo
  public async getFriendsList(): Promise<{ id: string; name: string; avatar?: string }[]> {
    if (this.status !== 'CONNECTED' || !this.api) return [];
    try {
      const friends = await this.api.getAllFriends();
      if (!Array.isArray(friends)) return [];
      return friends.map((f: any) => ({
        id: String(f.userId || f.id),
        name: f.displayName || f.zaloName || f.name || 'Người dùng Zalo',
        avatar: f.avatar || f.avatarUrl || f.avt || undefined,
      }));
    } catch (err: any) {
      console.error('[ZaloBot] Failed to get friends list:', err.message);
      return [];
    }
  }

  // Helper chuyển đổi chuỗi giờ "HH:mm" thành số phút trong ngày
  private parseTimeToMinutes(timeStr: string): number {
    if (!timeStr || !timeStr.includes(':')) return 0;
    const parts = timeStr.split(':').map((v) => parseInt(v, 10));
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }

  // Bộ lập lịch ngầm kiểm tra và gửi báo cáo giếng đúng giờ
  public async checkAndTriggerWellReport() {
    try {
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (!this.config.wellReport?.enabled) return;
      if (this.isQuietHours()) return;

      const now = new Date();
      const vnTime = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

      const targetTime = this.config.wellReport.time || '07:00';
      const currentMinutes = this.parseTimeToMinutes(vnTime);
      const targetMinutes = this.parseTimeToMinutes(targetTime);
      const diffMinutes = currentMinutes - targetMinutes;

      // Nếu đã gửi hôm nay rồi thì không gửi lại
      if (this.config.wellReport.lastSentDate === todayVnStr) return;

      // Chưa đến giờ hẹn
      if (diffMinutes < 0) return;

      // Nếu đã trễ quá 120 phút (2 tiếng) so với giờ hẹn, đánh dấu qua giờ để tránh gửi bù sai buổi
      if (diffMinutes > 120) {
        console.log(`[ZaloBot] Đã quá giờ hẹn gửi báo cáo giếng (${vnTime} trễ hơn ${targetTime} > 120 phút), hủy gửi bù cho ngày ${todayVnStr}.`);
        this.config.wellReport.lastSentDate = todayVnStr;
        await this.updateConfig({ wellReport: this.config.wellReport });
        return;
      }

      // Đang trong khung giờ hợp lệ:
      // KHÓA NGUYÊN TỬ (Distributed Lock): Đảm bảo chỉ DUY NHẤT 1 server được gửi tin,
      // triệt tiêu hoàn toàn trường hợp Vercel chạy song song nhiều instance / nhiều project gửi trùng tin!
      const lockKey = `lock_well_report_${todayVnStr}`;
      const { error: lockError } = await supabase
        .from('app_sync_store')
        .insert({
          key: lockKey,
          value: { lockedAt: new Date().toISOString(), serverTime: vnTime }
        });

      if (lockError) {
        console.log(`[ZaloBot] Báo cáo giếng ${todayVnStr} đã được tiến trình khác gửi (Lock active). Hủy gửi để chống trùng tin.`);
        return;
      }

      console.log(`[ZaloBot] Đến giờ tự động gửi báo cáo giếng (${vnTime} ~ ${targetTime}) ngày ${todayVnStr}! Đang cào dữ liệu...`);

      // Crawl số liệu 24h của NGÀY HÔM TRƯỚC (từ 0h hôm trước đến 0h hôm nay)
      const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
      const yesterdayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(yesterday);
      const report = await QuantracService.get24hWellData(yesterdayVnStr);
      const msg = QuantracService.formatZaloMessage(report, this.config.wellSchedule?.wells);

      let sentSuccess = false;

      // Gửi Zalo cá nhân nếu bật
      if (this.config.wellReport.sendToUser && this.config.wellReport.targetUserId) {
        await this.sendDirectMessage(this.config.wellReport.targetUserId, msg);
        sentSuccess = true;
      }

      // Gửi Nhóm Zalo nếu bật
      if (this.config.wellReport.sendToGroup && this.config.wellReport.targetGroupId) {
        await this.sendGroupMessage(this.config.wellReport.targetGroupId, msg);
        sentSuccess = true;
      }

      if (sentSuccess) {
        console.log(`[ZaloBot] Đã gửi báo cáo giếng thành công ngày ${todayVnStr}!`);
        this.config.wellReport.lastSentDate = todayVnStr;
        await this.updateConfig({ wellReport: this.config.wellReport });
      } else {
        await supabase.from('app_sync_store').delete().eq('key', lockKey);
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerWellReport:', err.message);
      // Mở khóa để lần cron kế tiếp hoặc khi người dùng mở web có thể gửi bù
      try {
        const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
        await supabase.from('app_sync_store').delete().eq('key', `lock_well_report_${todayVnStr}`);
      } catch (e) {}
    }
  }

  // Bộ lập lịch ngầm kiểm tra và gửi LỊCH MỞ GIẾNG tự động theo bảng tính
  public async checkAndTriggerWellSchedule() {
    try {
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (!this.config.wellSchedule?.enabled) return;
      if (this.isQuietHours()) return;

      const now = new Date();
      const vnTime = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);
      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

      const targetTime = this.config.wellSchedule.time || '18:30';
      const currentMinutes = this.parseTimeToMinutes(vnTime);
      const targetMinutes = this.parseTimeToMinutes(targetTime);
      const diffMinutes = currentMinutes - targetMinutes;

      // Nếu đã gửi hôm nay rồi thì không gửi lại
      if (this.config.wellSchedule.lastSentDate === todayVnStr) return;

      // Chưa đến giờ hẹn
      if (diffMinutes < 0) return;

      // Nếu đã trễ quá 120 phút (2 tiếng) so với giờ hẹn, đánh dấu qua giờ để tránh gửi bù sai buổi
      if (diffMinutes > 120) {
        console.log(`[ZaloBot] Đã quá giờ hẹn gửi lịch mở giếng (${vnTime} trễ hơn ${targetTime} > 120 phút), hủy gửi bù cho ngày ${todayVnStr}.`);
        this.config.wellSchedule.lastSentDate = todayVnStr;
        await this.updateConfig({ wellSchedule: this.config.wellSchedule });
        return;
      }

      // Đang trong khung giờ hợp lệ:
      // KHÓA NGUYÊN TỬ (Distributed Lock): Đảm bảo chỉ DUY NHẤT 1 server được gửi lịch mở giếng, chống gửi trùng
      const lockKey = `lock_well_schedule_${todayVnStr}`;
      const { error: lockError } = await supabase
        .from('app_sync_store')
        .insert({
          key: lockKey,
          value: { lockedAt: new Date().toISOString(), serverTime: vnTime }
        });

      if (lockError) {
        console.log(`[ZaloBot] Lịch mở giếng ${todayVnStr} đã được tiến trình khác gửi (Lock active). Hủy gửi để chống trùng tin.`);
        return;
      }

      console.log(`[ZaloBot] Đến giờ tự động gửi LỊCH MỞ GIẾNG (${vnTime} ~ ${targetTime}) ngày ${todayVnStr}! Đang tính toán...`);

      // Tính toán lịch mở giếng dựa trên số liệu hiện tại & cấu hình của Admin
      const schedule = await QuantracService.calculateWellSchedule(
        this.config.wellSchedule.wells,
        todayVnStr
      );
      const msg = QuantracService.formatWellScheduleMessage(schedule);

      let sentSuccess = false;

      // Gửi Zalo cá nhân nếu bật
      if (this.config.wellSchedule.sendToUser && this.config.wellSchedule.targetUserId) {
        await this.sendDirectMessage(this.config.wellSchedule.targetUserId, msg);
        sentSuccess = true;
      }

      // Gửi Nhóm Zalo nếu bật
      if (this.config.wellSchedule.sendToGroup && this.config.wellSchedule.targetGroupId) {
        await this.sendGroupMessage(this.config.wellSchedule.targetGroupId, msg);
        sentSuccess = true;
      }

      if (sentSuccess) {
        console.log(`[ZaloBot] Đã gửi lịch mở giếng thành công ngày ${todayVnStr}!`);
        this.config.wellSchedule.lastSentDate = todayVnStr;
        await this.updateConfig({ wellSchedule: this.config.wellSchedule });
      } else {
        await supabase.from('app_sync_store').delete().eq('key', lockKey);
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerWellSchedule:', err.message);
      // Mở khóa để lần cron kế tiếp hoặc khi người dùng mở web có thể gửi bù
      try {
        const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
        await supabase.from('app_sync_store').delete().eq('key', `lock_well_schedule_${todayVnStr}`);
      } catch (e) {}
    }
  }

  // Bộ lập lịch ngầm kiểm tra và gửi NHẮC NHỞ CA TRỰC RIÊNG TỪNG NHÂN VIÊN trước khi hết ca 60 phút
  public async checkAndTriggerShiftReminders() {
    try {
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (this.config.enabled === false || this.config.notifyDailyShiftReminder === false) return;
      if (this.config.notifyPersonalDirect === false) return;
      if (this.isQuietHours()) return;

      const now = new Date();
      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

      const { data: rows } = await supabase
        .from('app_sync_store')
        .select('key, value')
        .in('key', ['tasks', 'shifts', 'shifts_config', 'users', 'zalo_shift_remind_history']);

      const tasks: any[] = (rows?.find((r) => r.key === 'tasks')?.value as any[]) || [];
      const shifts: any[] = (rows?.find((r) => r.key === 'shifts')?.value as any[]) || [];
      const shiftsConfigList: ShiftInfo[] = (rows?.find((r) => r.key === 'shifts_config')?.value as ShiftInfo[]) || [];
      const users: any[] = (rows?.find((r) => r.key === 'users')?.value as any[]) || [];
      const remindHistory: Record<string, string> = (rows?.find((r) => r.key === 'zalo_shift_remind_history')?.value as Record<string, string>) || {};

      const shiftsConfigMap: Record<string, ShiftInfo> = shiftsConfigList.reduce((acc, s) => {
        acc[s.id] = s;
        return acc;
      }, {} as Record<string, ShiftInfo>);

      // Gom nhóm các việc chưa nộp THEO TỪNG CÁ NHÂN + CA TRỰC (Bảo mật tuyệt đối: ai chỉ nhận việc của người đó)
      const userShiftReminders: Record<
        string,
        {
          user: any;
          shiftId: string;
          shiftInfo: ShiftInfo;
          reminderTimeText: string;
          endTimeText: string;
          tasks: any[];
        }
      > = {};

      tasks.forEach((t) => {
        if (!t.isDaily) return;
        if (t.isManagementOnly) return;
        if (hasSubmittedOrApprovedCompletionReport(t)) return;
        if (t.isDismissedOverdue) return;

        // Xử lý công việc nhiều ngày và công việc trong ngày
        const isMultiDay = t.durationDays && t.durationDays > 1;
        if (isMultiDay) {
          const startD = new Date(t.startDate || t.createdAt);
          const startVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(startD);
          const endD = new Date(t.reportDeadline || t.dueDate);
          const endVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(endD);

          const isActiveToday = (todayVnStr >= startVnStr && todayVnStr <= endVnStr) || (todayVnStr > endVnStr && t.status !== 'APPROVED');
          if (!isActiveToday) return;

          // Nếu hôm nay nhân viên đã gửi báo cáo kết quả hoặc đã nộp cập nhật tiến độ thì không nhắc (theo GMT+7 HCMC)
          const toVnDate = (iso?: string) => {
            if (!iso) return '';
            try {
              return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(iso));
            } catch {
              return iso.slice(0, 10);
            }
          };
          const hasReportedToday =
            (t.reports && t.reports.some((r: any) => toVnDate(r.submittedAt) === todayVnStr && (r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW'))) ||
            (t.progressUpdates && t.progressUpdates.some((pu: any) => toVnDate(pu.updatedAt) === todayVnStr));
          if (hasReportedToday) return;
        } else {
          if (t.reports && t.reports.some((r: any) => r.status === 'ACCEPTED' || r.status === 'PENDING_REVIEW')) return;
          const taskDate = new Date(t.reportDeadline || t.dueDate || t.createdAt);
          const taskDateVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(taskDate);
          if (taskDateVnStr !== todayVnStr) return;
        }

        const assignees: string[] = t.assignedTo || [];
        assignees.forEach((assigneeId) => {
          const userObj = users.find((u) => u.id === assigneeId);
          if (!userObj || !userObj.zaloUserId) return;

          const userShift = shifts.find((s) => s.userId === assigneeId && s.date === todayVnStr);
          const shiftId = userShift?.shiftId || 'HANH_CHINH';

          if (shiftId === 'OFF' || shiftId === 'OFF_HALF') return;

          const shiftCalc = calculateShiftTimes(shiftId, now, shiftsConfigMap);
          const reminderDate = new Date(shiftCalc.reminderDateIso);
          const deadlineDate = new Date(shiftCalc.dueDateIso);

          // Đến giờ nhắc (trước hết ca 60 phút) và không quá 6 tiếng sau khi ca hết
          const isDue = now >= reminderDate && now.getTime() - deadlineDate.getTime() <= 6 * 3600 * 1000;
          if (isDue) {
            const entryKey = `${assigneeId}__${shiftId}`;
            if (!userShiftReminders[entryKey]) {
              userShiftReminders[entryKey] = {
                user: userObj,
                shiftId,
                shiftInfo: shiftCalc.shiftInfo,
                reminderTimeText: shiftCalc.formattedReminderText,
                endTimeText: shiftCalc.formattedDeadlineText,
                tasks: [],
              };
            }
            if (!userShiftReminders[entryKey].tasks.some((item) => item.id === t.id)) {
              userShiftReminders[entryKey].tasks.push(t);
            }
          }
        });
      });

      let updatedHistory = false;
      const entries = Object.values(userShiftReminders);
      for (let idx = 0; idx < entries.length; idx++) {
        const entry = entries[idx];
        if (entry.tasks.length === 0) continue;

        const shiftUserKey = `${entry.shiftId}-${entry.user.id}-${todayVnStr}`;
        if (remindHistory[shiftUserKey] === todayVnStr) continue;

        let taskListText = '';
        entry.tasks.slice(0, 10).forEach((t, tIdx) => {
          const statusText = t.status === 'IN_PROGRESS' ? 'Đang thực hiện' : 'Chưa thực hiện';
          const extraTag =
            t.durationDays && t.durationDays > 1 ? ` [Tiến độ: ${t.progressPercent || 0}%]` : '';
          taskListText += `${tIdx + 1}. ${t.title}${extraTag}\n   • Trạng thái: ${statusText}\n   • Hạn nộp: ${entry.endTimeText} hôm nay\n`;
        });

        if (entry.tasks.length > 10) {
          taskListText += `... và ${entry.tasks.length - 10} công việc khác.\n`;
        }

        const displayName = getPersonalName(entry.user.name, false);
        const message =
`⏰ [NHẮC HẠN BÁO CÁO] ${entry.shiftInfo.name} (Hạn: ${entry.endTimeText})
━━━━━━━━━━━━━━━━━━━━
Chào ${displayName}, bạn còn ${entry.tasks.length} công việc chưa nộp báo cáo hôm nay:

${taskListText.trim()}
━━━━━━━━━━━━━━━━━━━━
👉 Vui lòng hoàn tất và nộp báo cáo trên app Bộ Phận RM trước ${entry.endTimeText}!`;

        console.log(`[ZaloBot] Gửi tin nhắc ca trực riêng cho ${displayName} (${entry.shiftId}, ${entry.reminderTimeText})`);
        // Dùng chung khóa nguyên tử eventKeyPrefix với client (zaloHelper) để tuyệt đối không gửi 2 lần
        const res = await this.sendDirectNotificationsWithGuard({
          recipientUserIds: [entry.user.id],
          message,
          eventKeyPrefix: `shift-remind-${entry.shiftId}_${entry.user.id}_${todayVnStr}`,
          type: 'DAILY_REMINDER',
        });
        if (res.sentCount > 0 || res.results.some((r) => r.status === 'skipped_duplicate_event')) {
          remindHistory[shiftUserKey] = todayVnStr;
          updatedHistory = true;
        }

        if (idx < entries.length - 1) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }

      if (updatedHistory) {
        await supabase.from('app_sync_store').upsert({
          key: 'zalo_shift_remind_history',
          value: remindHistory,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerShiftReminders:', err.message);
    }
  }

  /**
   * Nhắc nhở Bảo Trì Định Kỳ đầu tuần (Thứ 2 từ 07:30 trở đi) gửi riêng 1-1 cho Cấp 1 & Cấp 2
   */
  public async checkAndTriggerMaintenanceReminders() {
    try {
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (this.config.enabled === false || this.config.notifyPersonalDirect === false) return;
      if (this.isQuietHours()) return;

      const now = new Date();
      const vnNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
      // Chỉ gửi nhắc nhở đầu tuần vào Thứ 2 sau 07:30 sáng
      if (vnNow.getDay() !== 1) return;
      const minutes = vnNow.getHours() * 60 + vnNow.getMinutes();
      if (minutes < 7 * 60 + 30) return;

      const { year, week } = getCurrentWeekInfo(vnNow);
      const yearWeeks = getYearWeeks(year);
      const currentWeekInfo = yearWeeks.find((w) => w.week === week);
      if (!currentWeekInfo) return;

      if (this.status !== 'CONNECTED' || !this.api) return;

      const lockKey = `lock_maint_weekly_${year}_W${week}`;
      const { error: lockError } = await supabase
        .from('app_sync_store')
        .insert({ key: lockKey, value: { lockedAt: new Date().toISOString() } });
      if (lockError) return;

      const { data: rows } = await supabase
        .from('app_sync_store')
        .select('key, value')
        .in('key', ['maintenance_items', 'maintenance_executions', 'tasks', 'users']);

      const items =
        (rows?.find((r) => r.key === 'maintenance_items')?.value as any[]) ||
        INITIAL_MAINTENANCE_ITEMS;
      const executions = (rows?.find((r) => r.key === 'maintenance_executions')?.value as any[]) || [];
      const tasks = (rows?.find((r) => r.key === 'tasks')?.value as any[]) || [];
      const users = (rows?.find((r) => r.key === 'users')?.value as any[]) || [];

      const dueItems: any[] = [];
      const missedItems: any[] = [];

      for (const item of items) {
        const currCell = computeMaintenanceCell({
          item,
          year,
          weekInfo: currentWeekInfo,
          totalWeeks: yearWeeks.length,
          executions,
          tasks,
          currentYear: year,
          currentWeek: week,
        });
        if (currCell.state === 'DUE_NOW') {
          dueItems.push({ item, deferredFrom: currCell.deferredFromWeeks });
        }
        for (const w of yearWeeks) {
          if (w.week >= week) break;
          const prevCell = computeMaintenanceCell({
            item,
            year,
            weekInfo: w,
            totalWeeks: yearWeeks.length,
            executions,
            tasks,
            currentYear: year,
            currentWeek: week,
          });
          if (prevCell.state === 'MISSED') {
            missedItems.push({ item, week: w.week });
          }
        }
      }

      if (dueItems.length === 0 && missedItems.length === 0) return;

      const recipientIds = users
        .filter(
          (u) =>
            u.zaloUserId &&
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY')
        )
        .map((u) => u.id);

      if (recipientIds.length === 0) return;

      const dueLines = dueItems
        .slice(0, 8)
        .map(
          (d, i) =>
            `${i + 1}. [${d.item.stt}] ${d.item.title}${d.deferredFrom.length ? ` (Dời từ T${d.deferredFrom.join(',')})` : ''}`
        )
        .join('\n');

      const missedText =
        missedItems.length > 0
          ? `\n⚠️ Đang có ${missedItems.length} lượt bị sót từ các tuần trước cần giao bù.`
          : '';

      const message =
`🔧 [BẢO TRÌ ĐỊNH KỲ] Kế hoạch Tuần ${week}/${year} (${currentWeekInfo.shortRange})
━━━━━━━━━━━━━━━━━━━━
📋 Có ${dueItems.length} hạng mục đến kỳ tuần này:
${dueLines}${dueItems.length > 8 ? `\n... và ${dueItems.length - 8} mục khác.` : ''}${missedText}
━━━━━━━━━━━━━━━━━━━━
👉 Mở mục "Bảo trì năm" trên app Bộ Phận RM để Giao việc hoặc Dời tuần sau nếu bận việc phát sinh.`;

      const sendRes = await this.sendDirectNotificationsWithGuard({
        recipientUserIds: recipientIds,
        message,
        eventKeyPrefix: `maint-weekly-${year}-W${week}`,
        type: 'MAINTENANCE_WEEKLY',
      });
      if (
        sendRes.sentCount === 0 &&
        !sendRes.results?.some((r) => r.status === 'skipped_duplicate_event' || r.status === 'skipped_cooldown')
      ) {
        await supabase.from('app_sync_store').delete().eq('key', lockKey);
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerMaintenanceReminders:', err.message);
    }
  }

  /**
   * Tổng hợp 1 tin duy nhất cuối ngày (từ 16:45 - 21:00 giờ VN) gửi Cấp 1 & Cấp 2
   * liệt kê các công việc hằng ngày đang chờ duyệt nghiệm thu (giảm tải tin nhắn lẻ tẻ trong ngày).
   */
  public async checkAndTriggerMgmtPendingDigest() {
    try {
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (this.config.enabled === false || this.config.notifyPersonalDirect === false) return;
      if (this.isQuietHours()) return;

      const now = new Date();
      const vnNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
      const minutes = vnNow.getHours() * 60 + vnNow.getMinutes();
      if (minutes < 16 * 60 + 45 || minutes > 21 * 60) return;

      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);

      const { data: rows } = await supabase
        .from('app_sync_store')
        .select('key, value')
        .in('key', ['tasks', 'users']);

      const tasks: any[] = (rows?.find((r) => r.key === 'tasks')?.value as any[]) || [];
      const users: any[] = (rows?.find((r) => r.key === 'users')?.value as any[]) || [];

      const pendingDailyTasks = tasks.filter(
        (t) =>
          t.isDaily &&
          !t.isDirectToStaff &&
          !t.maintenanceMeta &&
          !t.isManagementOnly &&
          t.status === 'SUBMITTED'
      );

      if (pendingDailyTasks.length === 0) return;

      const recipientIds = users
        .filter(
          (u) =>
            u.zaloUserId &&
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY')
        )
        .map((u) => u.id);

      if (recipientIds.length === 0) return;

      if (this.status !== 'CONNECTED' || !this.api) return;

      const lockKey = `lock_mgmt_digest_${todayVnStr}`;
      const { error: lockError } = await supabase
        .from('app_sync_store')
        .insert({ key: lockKey, value: { lockedAt: new Date().toISOString() } });
      if (lockError) return;

      const lines = pendingDailyTasks
        .slice(0, 12)
        .map((t, idx) => {
          const latestRep = t.reports?.[t.reports.length - 1];
          const leadTag = latestRep?.leadStatus === 'LEAD_ACCEPTED' ? ' [Cấp 3 đã sơ duyệt]' : '';
          return `${idx + 1}. ${t.title}${leadTag}`;
        })
        .join('\n');

      const message =
`📋 [TỔNG HỢP CUỐI NGÀY] ${pendingDailyTasks.length} công việc hằng ngày chờ duyệt (${todayVnStr.split('-').reverse().join('/')})
━━━━━━━━━━━━━━━━━━━━
${lines}${pendingDailyTasks.length > 12 ? `\n... và ${pendingDailyTasks.length - 12} công việc khác.` : ''}
━━━━━━━━━━━━━━━━━━━━
👉 Kính mời Cấp 1 & Cấp 2 mở app Bộ Phận RM để duyệt chốt trong 1 lượt.`;

      const sendRes = await this.sendDirectNotificationsWithGuard({
        recipientUserIds: recipientIds,
        message,
        eventKeyPrefix: `mgmt-digest-${todayVnStr}`,
        type: 'MGMT_DAILY_DIGEST',
      });
      if (
        sendRes.sentCount === 0 &&
        !sendRes.results?.some((r) => r.status === 'skipped_duplicate_event' || r.status === 'skipped_cooldown')
      ) {
        await supabase.from('app_sync_store').delete().eq('key', lockKey);
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerMgmtPendingDigest:', err.message);
    }
  }

  /**
   * Nhắc nhở Lịch Event qua Zalo 1-1 đúng 2 mốc (từ 07:20 GMT+7):
   * 1. Trước 1 ngày (diffDays === 1): thông tin các công việc cần chuẩn bị.
   * 2. Sáng ngày diễn ra (diffDays === 0): thông báo lịch Event ngày hôm nay.
   */
  public async checkAndTriggerEventReminders() {
    try {
      if (this.config.enabled === false) return;
      if (this.status !== 'CONNECTED' || !this.api) return;

      const now = new Date();
      const minutes = getVnMinutesOfDay(now);
      if (minutes < 7 * 60 + 20) return;

      const todayVnStr = getVnDateString(now);

      const { data: rows } = await supabase
        .from('app_sync_store')
        .select('key, value')
        .in('key', ['events', 'users']);

      const events = (rows?.find((r) => r.key === 'events')?.value as CalendarEvent[]) || [];
      const users = (rows?.find((r) => r.key === 'users')?.value as any[]) || [];
      if (events.length === 0 || users.length === 0) return;

      const watcherIds = users
        .filter(
          (u) =>
            u.zaloUserId &&
            u.role !== 'ADMIN' &&
            (u.level === 'LEVEL_1_MANAGER' ||
              u.level === 'LEVEL_2_SECRETARY' ||
              u.role === 'MANAGER' ||
              u.role === 'SECRETARY' ||
              (u.employeeId || '').trim().toUpperCase() === '2727')
        )
        .map((u) => u.id);

      for (const ev of events) {
        if (ev.status === 'COMPLETED' || ev.status === 'CANCELLED') continue;
        const diffDays = getEventDiffDaysVn(ev.eventDate, now);
        if (diffDays !== 1 && diffDays !== 0) continue;

        const isDayBefore = diffDays === 1;
        const lockKey = isDayBefore
          ? `lock_event_day_before_${ev.id}_${todayVnStr}`
          : `lock_event_today_${ev.id}_${todayVnStr}`;

        const { error: lockError } = await supabase
          .from('app_sync_store')
          .insert({ key: lockKey, value: { lockedAt: new Date().toISOString() } });
        if (lockError) continue;

        const workAssigneeIds = (ev.workItems || []).flatMap((w) => w.assigneeIds || []);
        const itemAssigneeIds = (ev.checklist || []).flatMap((c) => c.assigneeIds || []);
        const recipientUserIds = Array.from(
          new Set([...(ev.dutyStaffIds || []), ...workAssigneeIds, ...itemAssigneeIds, ...watcherIds])
        );
        if (recipientUserIds.length === 0) {
          await supabase.from('app_sync_store').delete().eq('key', lockKey);
          continue;
        }

        const message = isDayBefore
          ? buildEventDayBeforeMessage(ev)
          : buildEventTodayMessage(ev);

        const sendRes = await this.sendDirectNotificationsWithGuard({
          recipientUserIds,
          message,
          eventKeyPrefix: isDayBefore
            ? `evt-before-${ev.id}-${todayVnStr}`
            : `evt-today-${ev.id}-${todayVnStr}`,
          type: 'EVENT_REMINDER',
        });

        if (
          sendRes.sentCount === 0 &&
          !sendRes.results?.some((r) => r.status === 'skipped_duplicate_event' || r.status === 'skipped_cooldown')
        ) {
          await supabase.from('app_sync_store').delete().eq('key', lockKey);
        }
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in checkAndTriggerEventReminders:', err.message);
    }
  }

  /**
   * Đưa thông báo phát sinh trong khung giờ nghỉ (21:00 - 06:00) vào hàng đợi
   * để 06:00 sáng hôm sau gom thành 1 tin nhắn tổng hợp duy nhất cho mỗi người/nhóm.
   */
  public async enqueueQuietHourNotification(params: {
    targetType: 'DIRECT' | 'GROUP';
    recipientUserIds?: string[];
    directZaloUserIds?: string[];
    groupId?: string;
    message: string;
    type?: string;
    eventKeyPrefix?: string;
  }): Promise<{ queuedCount: number }> {
    try {
      const {
        targetType,
        recipientUserIds = [],
        directZaloUserIds = [],
        groupId,
        message,
        type = 'DIRECT',
        eventKeyPrefix,
      } = params;

      const { data: qRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_quiet_queue')
        .maybeSingle();

      const existingQueue: any[] = Array.isArray(qRow?.value) ? qRow.value : [];
      const newItems: any[] = [];
      const nowIso = new Date().toISOString();

      if (targetType === 'GROUP') {
        if (!groupId) return { queuedCount: 0 };
        const dup = eventKeyPrefix
          ? existingQueue.some((it) => it.targetType === 'GROUP' && it.groupId === groupId && it.eventKeyPrefix === eventKeyPrefix)
          : false;
        if (!dup) {
          newItems.push({
            id: `qq-${Date.now()}-g`,
            targetType: 'GROUP',
            groupId,
            type,
            message,
            eventKeyPrefix: eventKeyPrefix || null,
            createdAt: nowIso,
          });
        }
      } else {
        let users: any[] = [];
        if (recipientUserIds.length > 0) {
          const { data: uRow } = await supabase
            .from('app_sync_store')
            .select('value')
            .eq('key', 'users')
            .maybeSingle();
          if (Array.isArray(uRow?.value)) users = uRow.value;
        }
        const seenZalo = new Set<string>();
        const zaloTargets: string[] = [];

        for (const uid of recipientUserIds) {
          const u = users.find((usr: any) => usr.id === uid);
          const zId = u?.zaloUserId ? String(u.zaloUserId).trim() : '';
          if (zId && !seenZalo.has(zId)) {
            seenZalo.add(zId);
            zaloTargets.push(zId);
          }
        }
        for (const rawId of directZaloUserIds) {
          const zId = String(rawId || '').trim();
          if (zId && !seenZalo.has(zId)) {
            seenZalo.add(zId);
            zaloTargets.push(zId);
          }
        }

        zaloTargets.forEach((zId, idx) => {
          const dup = eventKeyPrefix
            ? existingQueue.some((it) => it.targetType === 'DIRECT' && it.zaloUserId === zId && it.eventKeyPrefix === eventKeyPrefix)
            : false;
          if (!dup) {
            newItems.push({
              id: `qq-${Date.now()}-${idx}`,
              targetType: 'DIRECT',
              zaloUserId: zId,
              type,
              message,
              eventKeyPrefix: eventKeyPrefix || null,
              createdAt: nowIso,
            });
          }
        });
      }

      if (newItems.length === 0) return { queuedCount: 0 };

      await supabase.from('app_sync_store').upsert({
        key: 'zalo_quiet_queue',
        value: [...existingQueue, ...newItems].slice(-200),
        updated_at: nowIso,
      });

      return { queuedCount: newItems.length };
    } catch (err: any) {
      console.error('[ZaloBot] Error in enqueueQuietHourNotification:', err.message);
      return { queuedCount: 0 };
    }
  }

  private formatQuietQueueItemSummary(rawMsg: string): string {
    const lines = String(rawMsg || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !/^[━─=]+$/.test(l) && !l.startsWith('👉'));
    return lines.slice(0, 4).join(' | ');
  }

  /**
   * Kiểm tra trực tiếp trên dữ liệu mới nhất ở Supabase Cloud xem dự án dài hạn
   * đã nộp báo cáo hoàn thành / đã duyệt hoàn thành / đã xóa hay chưa để chặn tuyệt đối nhắc nhở Zalo từ tab cũ.
   */
  public async shouldSuppressProjectReminderOnServer(taskId: string): Promise<boolean> {
    try {
      if (!taskId) return false;
      const { data, error } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'tasks')
        .maybeSingle();

      if (error || !Array.isArray(data?.value)) return false;
      const liveTask = (data.value as any[]).find((t) => t?.id === taskId);
      return shouldSkipProjectZaloReminder(liveTask);
    } catch (err: any) {
      console.error('[ZaloBot] Error in shouldSuppressProjectReminderOnServer:', err.message);
      return false;
    }
  }

  /**
   * Sau 06:00 sáng: Gom toàn bộ thông báo phát sinh trong khung giờ nghỉ (21:00 - 06:00)
   * thành 1 tin nhắn tổng hợp duy nhất cho mỗi người nhận / nhóm.
   */
  public async flushQuietHoursDigest() {
    try {
      if (this.isQuietHours()) return;
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (this.config.enabled === false) return;

      const { data: qRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_quiet_queue')
        .maybeSingle();

      const queue: any[] = Array.isArray(qRow?.value) ? qRow.value : [];
      if (queue.length === 0) return;

      // Xóa hàng đợi ngay trước khi gửi để tránh 2 tiến trình cron gửi trùng
      await supabase.from('app_sync_store').upsert({
        key: 'zalo_quiet_queue',
        value: [],
        updated_at: new Date().toISOString(),
      });

      // Nếu hàng đợi có nhắc hạn dự án, kiểm tra lại trạng thái mới nhất trên Cloud để bỏ qua dự án đã nộp/duyệt hoàn thành
      const hasProjectReminders = queue.some((it) => it?.type === 'PROJECT_REMINDER');
      let liveTaskMap: Map<string, any> | null = null;
      if (hasProjectReminders) {
        const { data: tasksRow } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'tasks')
          .maybeSingle();
        if (Array.isArray(tasksRow?.value)) {
          liveTaskMap = new Map((tasksRow.value as any[]).map((t) => [t?.id, t]));
        }
      }

      const directGroups = new Map<string, any[]>();
      const groupBuckets = new Map<string, any[]>();

      for (const item of queue) {
        if (item?.type === 'PROJECT_REMINDER' && liveTaskMap) {
          const projectTaskId = extractProjectTaskIdFromEventKey(item.eventKeyPrefix);
          if (projectTaskId && shouldSkipProjectZaloReminder(liveTaskMap.get(projectTaskId))) {
            continue;
          }
        }
        if (item.targetType === 'GROUP' && item.groupId) {
          const list = groupBuckets.get(item.groupId) || [];
          list.push(item);
          groupBuckets.set(item.groupId, list);
        } else if (item.zaloUserId) {
          const list = directGroups.get(item.zaloUserId) || [];
          list.push(item);
          directGroups.set(item.zaloUserId, list);
        }
      }

      const buildDigest = (items: any[]) => {
        const body = items
          .slice(0, 12)
          .map((it, idx) => `${idx + 1}. ${this.formatQuietQueueItemSummary(it.message)}`)
          .join('\n\n');
        const extra = items.length > 12 ? `\n\n... và ${items.length - 12} thông báo khác.` : '';
        return (
`🌅 [TỔNG HỢP THÔNG BÁO SAU 06:00] (${items.length} thông báo phát sinh ban đêm)
━━━━━━━━━━━━━━━━━━━━
${body}${extra}
━━━━━━━━━━━━━━━━━━━━
👉 Mở app Bộ Phận RM để xem chi tiết đầy đủ.`
        );
      };

      for (const [zaloUserId, items] of directGroups.entries()) {
        if (this.config.notifyPersonalDirect === false) continue;
        await this.sendDirectMessage(zaloUserId, buildDigest(items));
        await new Promise((r) => setTimeout(r, 600));
      }

      for (const [groupId, items] of groupBuckets.entries()) {
        await this.sendGroupMessage(groupId, buildDigest(items));
        await new Promise((r) => setTimeout(r, 600));
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in flushQuietHoursDigest:', err.message);
    }
  }

  /**
   * Đưa công việc mới giao trong khung sáng (06:00 - trước 07:20) vào hàng đợi
   * để 07:20 gom thành 1 tin nhắn tổng hợp duy nhất cho mỗi người nhận.
   */
  public async enqueueMorningTaskNotification(params: {
    recipientUserIds: string[];
    taskId?: string;
    title: string;
    priority?: string;
    deadlineText?: string;
    creatorName?: string;
  }): Promise<{ queuedCount: number }> {
    try {
      const { recipientUserIds, taskId, title, priority, deadlineText, creatorName } = params;
      if (!recipientUserIds || recipientUserIds.length === 0) return { queuedCount: 0 };

      const { data: qRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_morning_task_queue')
        .maybeSingle();

      const existingQueue: any[] = Array.isArray(qRow?.value) ? qRow.value : [];
      const nowIso = new Date().toISOString();
      const newItems: any[] = [];

      recipientUserIds.forEach((userId, idx) => {
        const dup = taskId
          ? existingQueue.some((it) => it.userId === userId && it.taskId === taskId)
          : false;
        if (!dup) {
          newItems.push({
            id: `mq-${Date.now()}-${idx}`,
            userId,
            taskId: taskId || null,
            title,
            priority: priority || 'MEDIUM',
            deadlineText: deadlineText || 'Trong ca hôm nay',
            creatorName: creatorName || 'Quản lý',
            createdAt: nowIso,
          });
        }
      });

      if (newItems.length === 0) return { queuedCount: 0 };

      await supabase.from('app_sync_store').upsert({
        key: 'zalo_morning_task_queue',
        value: [...existingQueue, ...newItems].slice(-300),
        updated_at: nowIso,
      });

      return { queuedCount: newItems.length };
    } catch (err: any) {
      console.error('[ZaloBot] Error in enqueueMorningTaskNotification:', err.message);
      return { queuedCount: 0 };
    }
  }

  /**
   * Từ 07:20 sáng (GMT+7): Gom toàn bộ việc mới giao đầu ngày (06:00 - 07:19)
   * thành 1 tin nhắn tổng hợp duy nhất gửi riêng cho từng người nhận (Cấp 3 / nhân sự).
   */
  public async flushMorningTaskDigest() {
    try {
      if (this.isQuietHours() || this.isMorningBatchWindow()) return;
      if (this.status !== 'CONNECTED' || !this.api) return;
      if (this.config.enabled === false || this.config.notifyOnNewTask === false) return;
      if (this.config.notifyPersonalDirect === false) return;

      const { data: qRow } = await supabase
        .from('app_sync_store')
        .select('value')
        .eq('key', 'zalo_morning_task_queue')
        .maybeSingle();

      const queue: any[] = Array.isArray(qRow?.value) ? qRow.value : [];
      if (queue.length === 0) return;

      await supabase.from('app_sync_store').upsert({
        key: 'zalo_morning_task_queue',
        value: [],
        updated_at: new Date().toISOString(),
      });

      const byUser = new Map<string, any[]>();
      for (const item of queue) {
        if (!item?.userId) continue;
        const list = byUser.get(item.userId) || [];
        list.push(item);
        byUser.set(item.userId, list);
      }

      const todayVnStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
      const [y, m, d] = todayVnStr.split('-');

      const failedItems: any[] = [];
      for (const [userId, items] of byUser.entries()) {
        const lines = items
          .slice(0, 15)
          .map((it, idx) => `${idx + 1}. ${it.title} (Hạn: ${it.deadlineText})`)
          .join('\n');
        const extra = items.length > 15 ? `\n... và ${items.length - 15} công việc khác.` : '';

        const message =
`☀️ [DANH SÁCH VIỆC SÁNG NAY 07:20] (${d}/${m}/${y})
━━━━━━━━━━━━━━━━━━━━
📋 Bạn có ${items.length} công việc mới được giao đầu ngày:

${lines}${extra}
━━━━━━━━━━━━━━━━━━━━
👉 Mở app Bộ Phận RM để xem chi tiết & triển khai.`;

        const sendRes = await this.sendDirectNotificationsWithGuard({
          recipientUserIds: [userId],
          message,
          eventKeyPrefix: `morning-digest-${todayVnStr}-${items.length}-${items[0]?.id || ''}`,
          type: 'NEW_TASK',
        });
        if (
          sendRes.sentCount === 0 &&
          !sendRes.results?.some((r) => r.status === 'skipped_duplicate_event' || r.status === 'skipped_cooldown')
        ) {
          failedItems.push(...items);
        }
      }

      if (failedItems.length > 0) {
        const { data: latestRow } = await supabase
          .from('app_sync_store')
          .select('value')
          .eq('key', 'zalo_morning_task_queue')
          .maybeSingle();
        const latestQueue: any[] = Array.isArray(latestRow?.value) ? latestRow.value : [];
        const mergedBack = [...failedItems, ...latestQueue];
        await supabase.from('app_sync_store').upsert({
          key: 'zalo_morning_task_queue',
          value: mergedBack,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      console.error('[ZaloBot] Error in flushMorningTaskDigest:', err.message);
    }
  }

  // Đăng xuất và xóa phiên
  public logout() {
    this.status = 'DISCONNECTED';
    this.api = null;
    this.userInfo = null;
    this.qrCodeBase64 = null;
    try {
      if (fs.existsSync(SESSION_FILE_PATH)) {
        fs.unlinkSync(SESSION_FILE_PATH);
      }
    } catch (e) {
      // ignore
    }
    console.log('[ZaloBot] Logged out successfully');
  }
}

// Global Singleton Instance để giữ nguyên trạng thái kết nối trên máy chủ Next.js
const globalForZalo = global as unknown as { zaloBotInstance?: ZaloBotService };
export const zaloBot = globalForZalo.zaloBotInstance ?? new ZaloBotService();
if (process.env.NODE_ENV !== 'production') {
  globalForZalo.zaloBotInstance = zaloBot;
}
