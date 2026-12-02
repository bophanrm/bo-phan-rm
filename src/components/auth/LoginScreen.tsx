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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-8 relative overflow-hidden">
      {/* Subtle architectural background accents */}
      <div className="absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-800 pointer-events-none" />
      <div className="absolute top-12 left-1/2 -translate-x-1/2 w-[520px] h-[220px] bg-blue-500/15 blur-3xl rounded-full pointer-events-none" />

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="bg-white p-2.5 rounded-2xl shadow-lg border border-slate-200/80">
            <img
              src="/logo.png"
              alt="Logo Bộ Phận RM Song Be Golf Resort"
              className="h-12 w-auto object-contain"
            />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
              Bộ Phận RM
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-300">
              Hệ thống Điều Hành &amp; Quản Lý Công Việc
            </p>
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-900/10 border border-slate-200/90 p-6 sm:p-7 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
              Đăng nhập tài khoản
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Nhập Mã nhân viên và mật khẩu riêng để truy cập công việc của bạn
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start space-x-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold animate-fade-in"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-employee-id" className="block text-xs font-bold text-slate-800">
                Mã nhân viên
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-employee-id"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={employeeId}
                  onChange={(e) => {
                    setEmployeeId(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="VD: 2705, 1624, ADMIN..."
                  className="w-full min-h-[46px] pl-10 pr-3.5 py-2.5 text-sm font-semibold font-mono text-slate-900 bg-slate-50 focus:bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all uppercase placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-bold text-slate-800">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Nhập mật khẩu của bạn"
                  className="w-full min-h-[46px] pl-10 pr-11 py-2.5 text-sm font-medium text-slate-900 bg-slate-50 focus:bg-white rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold text-sm rounded-xl shadow-lg shadow-blue-600/25 active:scale-[0.99] transition-all cursor-pointer"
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

          <div className="pt-3 border-t border-slate-200/80 flex items-start space-x-2.5 text-xs text-slate-600 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p>
              Đăng nhập lần đầu dùng <strong className="text-slate-800">Mã nhân viên</strong> và mật khẩu mặc định{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-900 font-mono font-bold border border-slate-200">123456</code>.
              Quên mật khẩu vui lòng liên hệ Quản lý / Quản trị viên để đặt lại.
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 font-semibold">
          Song Be Golf Resort • Bộ Phận RM
        </p>
      </div>
    </div>
  );
}
