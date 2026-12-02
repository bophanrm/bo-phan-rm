'use client';

import React, { useState, useEffect } from 'react';
import { BellRing, CheckCircle2, Smartphone, AlertTriangle, Send, X } from 'lucide-react';
import {
  enablePushNotifications,
  getPushSupportState,
  PushSupportState,
} from '@/lib/pushClient';

interface PushNotificationCardProps {
  compact?: boolean;
  onDismiss?: () => void;
}

export function PushNotificationCard({ compact = false, onDismiss }: PushNotificationCardProps) {
  const [pushState, setPushState] = useState<PushSupportState>('unsupported');
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setMounted(true);
    setPushState(getPushSupportState());
  }, []);

  if (!mounted) return null;

  const handleEnable = async () => {
    setLoading(true);
    setFeedback(null);
    const res = await enablePushNotifications();
    setPushState(res.state);
    if (res.success) {
      setFeedback({
        type: 'success',
        text: 'Đã bật thông báo đẩy thành công! Điện thoại sẽ nhảy thông báo và hiện chấm đỏ khi có việc mới.',
      });
    } else if (res.error) {
      setFeedback({ type: 'error', text: res.error });
    }
    setLoading(false);
  };

  const handleTestPush = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/push/test', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Không thể gửi thông báo thử.' });
      } else if (data.sent > 0) {
        setFeedback({
          type: 'success',
          text: 'Đã gửi thông báo thử! Vui lòng kiểm tra thanh thông báo điện thoại.',
        });
      } else {
        // Nếu thiết bị chưa được đồng bộ subscription -> thử đồng bộ lại rồi gửi
        const reEnable = await enablePushNotifications();
        if (reEnable.success) {
          const retryRes = await fetch('/api/push/test', { method: 'POST' });
          const retryData = await retryRes.json();
          if (retryRes.ok && retryData?.sent > 0) {
            setFeedback({
              type: 'success',
              text: 'Đã kết nối thiết bị & gửi thông báo thử thành công!',
            });
            setTesting(false);
            return;
          }
        }
        setFeedback({
          type: 'error',
          text: 'Thiết bị chưa có kết nối Push hợp lệ. Hãy bấm "Bật lại" hoặc tải lại app.',
        });
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e?.message || 'Lỗi kết nối máy chủ.' });
    } finally {
      setTesting(false);
    }
  };

  if (pushState === 'unsupported' && compact) {
    return null;
  }

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 ${
        pushState === 'granted'
          ? 'bg-emerald-50/80 border-emerald-200'
          : pushState === 'denied'
          ? 'bg-rose-50/80 border-rose-200'
          : 'bg-blue-50/80 border-blue-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start space-x-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
              pushState === 'granted'
                ? 'bg-emerald-600 text-white'
                : pushState === 'denied'
                ? 'bg-rose-600 text-white'
                : 'bg-blue-700 text-white'
            }`}
          >
            {pushState === 'granted' ? (
              <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
            ) : pushState === 'ios-needs-install' ? (
              <Smartphone aria-hidden="true" className="w-4 h-4" />
            ) : pushState === 'denied' ? (
              <AlertTriangle aria-hidden="true" className="w-4 h-4" />
            ) : (
              <BellRing aria-hidden="true" className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <p className="text-xs sm:text-sm font-bold text-slate-900">
              {pushState === 'granted'
                ? 'Thông báo điện thoại đang BẬT'
                : pushState === 'ios-needs-install'
                ? 'Cài App lên Màn hình chính để nhận thông báo'
                : pushState === 'denied'
                ? 'Quyền thông báo đang bị tắt trên thiết bị'
                : pushState === 'unsupported'
                ? 'Trình duyệt không hỗ trợ thông báo đẩy'
                : 'Bật thông báo màn hình khóa & chấm đỏ'}
            </p>
            <p className="text-xs text-slate-700 leading-relaxed">
              {pushState === 'granted'
                ? 'Tự động nhảy thông báo khi có việc mới/báo cáo ngay cả khi đã tắt app và hiện chấm đỏ trên icon.'
                : pushState === 'ios-needs-install'
                ? 'Trên iPhone/iPad: bấm nút Chia sẻ ở thanh Safari → chọn "Thêm vào Màn hình chính", sau đó mở App mới bật được thông báo.'
                : pushState === 'denied'
                ? 'Vui lòng vào Cài đặt trình duyệt / Cài đặt điện thoại → Thông báo → Cho phép Bộ Phận RM.'
                : pushState === 'unsupported'
                ? 'Hãy mở bằng Chrome (Android) hoặc Safari (iOS 16.4+) để nhận thông báo.'
                : 'Nhấn một chạm để điện thoại nhảy thông báo trên màn hình và hiện chấm đỏ ở icon App.'}
            </p>
          </div>
        </div>

        {onDismiss && pushState !== 'granted' && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng gợi ý bật thông báo"
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-black/5 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-2.5 rounded-xl text-xs font-semibold border ${
            feedback.type === 'success'
              ? 'bg-white text-emerald-900 border-emerald-300'
              : 'bg-white text-rose-900 border-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {(pushState === 'default' || pushState === 'granted') && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {pushState === 'default' && (
            <button
              type="button"
              onClick={handleEnable}
              disabled={loading}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-75 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <BellRing aria-hidden="true" className="w-3.5 h-3.5" />
              <span>{loading ? 'Đang kích hoạt...' : 'Bật Thông Báo Ngay'}</span>
            </button>
          )}

          {pushState === 'granted' && (
            <button
              type="button"
              onClick={handleTestPush}
              disabled={testing}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-emerald-100/70 text-emerald-900 border border-emerald-300 text-xs font-bold flex items-center space-x-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <Send aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700" />
              <span>{testing ? 'Đang gửi thử...' : 'Gửi thông báo thử'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
