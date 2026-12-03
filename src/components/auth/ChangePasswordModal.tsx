'use client';

import React, { useState } from 'react';
import { X, Lock, Eye, EyeOff, CheckCircle2, AlertCircle, ShieldAlert, LogOut } from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  isFirstTimePrompt?: boolean;
  forceChange?: boolean;
}

export function ChangePasswordModal({
  isOpen,
  onClose,
  isFirstTimePrompt = false,
  forceChange = false,
}: ChangePasswordModalProps) {
  const { currentUser, markPasswordChanged, logout } = useApp();
  const [currentPassword, setCurrentPassword] = useState(isFirstTimePrompt ? '123456' : '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Vui lòng nhập đầy đủ các trường mật khẩu.');
      return;
    }

    if (newPassword.length < 4) {
      setError('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }

    if (newPassword === '123456') {
      setError('Vui lòng chọn mật khẩu mới khác mật khẩu mặc định "123456".');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Xác nhận mật khẩu mới chưa khớp.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Không thể đổi mật khẩu.');
        setSubmitting(false);
        return;
      }

      setSuccessMsg('Đổi mật khẩu thành công! Tài khoản của bạn đã được bảo vệ.');
      markPasswordChanged();
      setTimeout(() => {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccessMsg(null);
        setSubmitting(false);
        onClose();
      }, 1200);
    } catch (err: any) {
      setError(err?.message || 'Lỗi kết nối máy chủ.');
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={forceChange ? undefined : onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/75 backdrop-blur-sm p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                {isFirstTimePrompt ? 'Bắt Buộc Đổi Mật Khẩu Lần Đầu' : 'Đổi Mật Khẩu Cá Nhân'}
              </h3>
              <p className="text-xs text-slate-600">
                Tài khoản: <span className="font-mono font-bold text-slate-800">{currentUser.employeeId}</span> • {currentUser.name}
              </p>
            </div>
          </div>
          {!forceChange && (
            <button
              onClick={onClose}
              aria-label="Đóng"
              className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isFirstTimePrompt && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start space-x-2.5 text-xs text-amber-950">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {forceChange
                  ? 'Đây là lần đăng nhập đầu tiên của bạn. Vui lòng đổi sang mật khẩu riêng (khác mật khẩu mặc định) để tiếp tục sử dụng phần mềm.'
                  : 'Bạn đang sử dụng mật khẩu mặc định. Hãy đổi sang mật khẩu riêng để bảo mật thông tin công việc của bạn.'}
              </span>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start space-x-2 text-xs text-rose-800 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start space-x-2 text-xs text-emerald-800 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Nhập mật khẩu hiện tại"
                className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm text-slate-900 bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-blue-700/25 focus:border-blue-700 placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Mật khẩu mới (tối thiểu 4 ký tự)
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới"
                className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm text-slate-900 bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-blue-700/25 focus:border-blue-700 placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Nhập lại mật khẩu mới
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Xác nhận mật khẩu mới"
                className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm text-slate-900 bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-blue-700/25 focus:border-blue-700 placeholder:text-slate-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowPasswords((prev) => !prev)}
              className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPasswords ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}</span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
            {forceChange ? (
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center space-x-1.5 px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {isFirstTimePrompt ? 'Để sau' : 'Hủy'}
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] rounded-xl text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-800 disabled:opacity-80 shadow-md shadow-blue-700/20 active:scale-95 transition-all cursor-pointer"
            >
              {submitting ? 'Đang lưu...' : 'Cập Nhật Mật Khẩu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
