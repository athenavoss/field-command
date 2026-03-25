'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { House, Users, Flame, Menu } from 'lucide-react';
import VoiceButton from './VoiceButton';

const navItems = [
  { href: '/', label: 'Home', icon: House },
  { href: '/lineup', label: 'Crew', icon: Users },
  { href: '/labor', label: 'Burns', icon: Flame },
  { href: '/more', label: 'More', icon: Menu },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 bg-[#0F1419]/80 backdrop-blur-xl border-t border-[#1C2530] md:hidden"
      role="navigation"
      aria-label="Main navigation"
    >
      <div className="flex items-end justify-around px-2 pb-1 pt-1">
        {navItems.slice(0, 2).map(item => {
          const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 py-2 px-3 min-w-[48px] min-h-[48px] justify-center transition-colors duration-200 ${
                isActive ? 'text-white' : 'text-[#64748B]'
              }`}
            >
              {isActive ? (
                <span className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-primary" strokeWidth={2.5} />
                </span>
              ) : (
                <Icon className="w-5 h-5" strokeWidth={1.5} />
              )}
              <span className={`text-[10px] ${isActive ? 'font-medium' : 'font-normal'}`}>{item.label}</span>
            </Link>
          );
        })}

        {/* Center Voice Button */}
        <div className="relative -top-4 flex flex-col items-center gap-1">
          <VoiceButton
            className="w-10 h-10 rounded-full bg-financial flex items-center justify-center shadow-lg shadow-financial/30 ring-2 ring-orange-500/30 active:scale-95 transition-transform voice-pulse"
          />
          <span className="text-[10px] font-medium text-financial">Voice</span>
        </div>

        {navItems.slice(2).map(item => {
          const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 py-2 px-3 min-w-[48px] min-h-[48px] justify-center transition-colors duration-200 ${
                isActive ? 'text-white' : 'text-[#64748B]'
              }`}
            >
              {isActive ? (
                <span className="w-8 h-8 rounded-lg bg-primary/15 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-primary" strokeWidth={2.5} />
                </span>
              ) : (
                <Icon className="w-5 h-5" strokeWidth={1.5} />
              )}
              <span className={`text-[10px] ${isActive ? 'font-medium' : 'font-normal'}`}>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
