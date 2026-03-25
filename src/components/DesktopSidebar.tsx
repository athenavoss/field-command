'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Briefcase, ClipboardList, Clock, FileText, Moon, Receipt } from 'lucide-react';

const links = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/jobs', label: 'Job Setup', icon: Briefcase },
  { href: '/lineup', label: 'Daily Lineup', icon: ClipboardList },
  { href: '/labor', label: 'Labor Tracking', icon: Clock },
  { href: '/crew-sheets', label: 'Crew Sheets', icon: FileText },
  { href: '/eod', label: 'End of Day', icon: Moon },
  { href: '/invoices', label: 'Invoicing', icon: Receipt },
];

export default function DesktopSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden md:flex flex-col w-56 bg-surface border-r border-border min-h-screen p-4 gap-1" role="navigation" aria-label="Desktop navigation">
      <div className="mb-6">
        <h1 className="text-primary font-bold text-xl tracking-tight">FIELD CMD</h1>
        <p className="text-muted text-xs mt-1">Disaster Restoration</p>
      </div>
      {links.map(link => {
        const isActive = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-200 ${
              isActive
                ? 'bg-primary/10 text-primary'
                : 'text-muted hover:text-text hover:bg-surface-alt'
            }`}
          >
            <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-white' : ''}`} strokeWidth={isActive ? 2.5 : 2} />
            {link.label}
          </Link>
        );
      })}
    </aside>
  );
}
