import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Users,
  Layers,
  BarChart3,
  ShieldCheck,
  UserCog,
  Settings,
  LogOut,
  ChevronLeft,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandMark } from '../ui/BrandMark';

interface SidebarProps {
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isMobileOpen, setIsMobileOpen }) => {
  const { user, logout, isAdmin, isEmployee } = useAuth();

  const navItems = [
    {
      label: 'اللوحة الرئيسية',
      to: '/dashboard',
      icon: LayoutDashboard,
      show: true,
      tourId: 'dashboard',
    },
    {
      label: 'العقود',
      to: '/contracts',
      icon: FileText,
      show: true,
      tourId: 'contracts',
    },
    {
      label: 'الدفعات والتذكيرات',
      to: '/payments',
      icon: Wallet,
      show: true,
    },
    {
      label: 'العملاء',
      to: '/customers',
      icon: Users,
      show: true,
      tourId: 'customers',
    },
    {
      label: 'قوالب ونماذج العقود',
      to: '/templates',
      icon: Layers,
      show: isAdmin,
      tourId: 'templates',
    },
    {
      label: 'التقارير والإحصائيات',
      to: '/reports',
      icon: BarChart3,
      show: isAdmin || isEmployee,
      tourId: 'reports',
    },
    {
      label: 'إدارة المستخدمين',
      to: '/users',
      icon: UserCog,
      show: isAdmin,
      tourId: 'users-permissions',
    },
    {
      label: 'سجل العمليات (Audit)',
      to: '/audit-logs',
      icon: ShieldCheck,
      show: isAdmin,
    },
    {
      label: 'إعدادات النظام',
      to: '/settings',
      icon: Settings,
      show: isAdmin,
      tourId: 'settings',
    },
  ];

  return (
    <>
      {/* Mobile overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-brand-950/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 right-0 bottom-0 w-72 bg-brand-900 text-white z-50 flex flex-col transition-transform duration-300 ease-in-out border-l border-brand-800 ${
          isMobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-20 flex items-center justify-between px-6 border-b border-brand-800 bg-brand-950/40">
          <div className="flex items-center gap-3">
            <BrandMark className="h-12 text-gold-400 shrink-0" />
            <div>
              <span className="text-xl font-black tracking-tight text-white flex items-center gap-1.5 font-cairo">
                مِيثَاق
                <span className="text-gold-400 text-[10px] font-bold px-1.5 py-0.5 rounded border border-gold-500/40 tracking-wider">MITHAQ</span>
              </span>
              <p className="text-[11px] text-brand-200 font-medium">نظام إصدار وإدارة العقود الذكية</p>
            </div>
          </div>
          <button
            onClick={() => setIsMobileOpen(false)}
            className="lg:hidden text-brand-200 hover:text-white"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-1.5">
          <div className="px-3 pb-2 text-[11px] font-bold tracking-wider text-brand-200 uppercase">
            القائمة الرئيسية
          </div>

          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setIsMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 group ${
                      isActive
                        ? 'bg-brand-700 text-gold-300 shadow-[inset_-3px_0_0] shadow-gold-400 font-bold'
                        : 'text-brand-100 hover:text-white hover:bg-brand-800'
                    }`
                  }
                  {...(item.tourId && { 'data-tour': item.tourId })}
                >
                  <Icon className="w-5 h-5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
        </div>

        {/* User Card & Logout */}
        <div className="p-4 border-t border-brand-800 bg-brand-950/30">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-brand-800/60 border border-brand-700">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-brand-700 text-gold-300 border border-brand-600 flex items-center justify-center font-bold text-sm shrink-0">
                {user?.fullName?.charAt(0) || 'م'}
              </div>
              <div className="overflow-hidden">
                <p className="text-xs font-bold text-white truncate">{user?.fullName}</p>
                <span className="inline-block text-[10px] text-gold-400 font-medium">
                  {user?.roleName || user?.role}
                </span>
              </div>
            </div>
            <button
              onClick={logout}
              title="تسجيل الخروج"
              className="p-2 rounded-lg text-brand-200 hover:text-danger-400 hover:bg-danger-950/40 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
