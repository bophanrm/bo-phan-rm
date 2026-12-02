'use client';

import React, { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { Lock, User as UserIcon, Eye, EyeOff, LogIn, AlertCircle, ShieldCheck } from 'lucide-react';

export function LoginScreen() {
  const { login } = useApp();
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = employeeId.trim();
    if (!trimmedId || !password) {
      setError('Vui lòng nhập đầy đủ Mã nhân viên và Mật khẩu.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const result = await login(trimmedId, password);
    if (!result.success) {
      setError(result.error || 'Mã nhân viên hoặc mật khẩu không chính xác.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-[430px] space-y-4">
        {/* Unified High-Contrast Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/10 border border-slate-200 overflow-hidden">
          {/* Dark Brand Header attached directly to Card (guarantees >13:1 contrast on all screen sizes) */}
          <div className="bg-slate-900 px-6 py-5 border-b border-slate-800 flex items-center space-x-3.5">
            <div className="bg-white p-2 rounded-xl shadow-sm border border-slate-200 shrink-0">
              <img
                src="/logo.png"
                alt="Logo Bộ Phận RM Song Be Golf Resort"
                className="h-10 w-auto object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-tight">
                Bộ Phận RM
              </h1>
              <p className="text-xs font-medium text-slate-200 mt-0.5 leading-snug">
                Hệ thống Điều Hành &amp; Quản Lý Công Việc
              </p>
            </div>
          </div>

          {/* Form Body */}
          <div className="p-6 sm:p-7 space-y-5 bg-white">
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                Đăng nhập tài khoản
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Nhập Mã nhân viên và mật khẩu riêng để truy cập công việc của bạn
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start space-x-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold animate-fade-in"
              >
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-employee-id" className="block text-xs sm:text-sm font-bold text-slate-900">
                  Mã nhân viên
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-employee-id"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="VD: 2705, 1624, ADMIN..."
                    className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 text-sm font-semibold font-mono text-slate-900 bg-white rounded-xl border border-slate-300 hover:border-slate-400 outline-none focus:ring-2 focus:ring-blue-700/25 focus:border-blue-700 transition-all uppercase placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-xs sm:text-sm font-bold text-slate-900">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Nhập mật khẩu của bạn"
                    className="w-full min-h-[48px] pl-10 pr-12 py-2.5 text-sm font-medium text-slate-900 bg-white rounded-xl border border-slate-300 hover:border-slate-400 outline-none focus:ring-2 focus:ring-blue-700/25 focus:border-blue-700 transition-all placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] flex items-center justify-center space-x-2 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-800 disabled:opacity-80 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-700/20 active:scale-[0.99] transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Đang xác thực...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Đăng Nhập</span>
                  </>
                )}
              </button>
            </form>

            {/* First-time login notice */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start space-x-2.5 text-xs text-slate-700 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p>
                Đăng nhập lần đầu dùng <strong className="text-slate-900">Mã nhân viên</strong> và mật khẩu mặc định{' '}
                <code className="px-1.5 py-0.5 rounded bg-white text-slate-900 font-mono font-bold border border-slate-300">123456</code>.
                Quên mật khẩu vui lòng liên hệ Quản lý / Quản trị viên để đặt lại.
              </p>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-slate-700 font-semibold">
          Song Be Golf Resort • Bộ Phận RM
        </p>
      </div>
    </div>
  );
}
