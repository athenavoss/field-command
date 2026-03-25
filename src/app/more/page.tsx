'use client';

import Link from 'next/link';
import { Briefcase, FileText, Moon, Receipt, ChevronRight } from 'lucide-react';

const moreLinks = [
  { href: '/jobs', label: 'Job Setup', desc: 'Manage jobs and crew roster', icon: Briefcase },
  { href: '/crew-sheets', label: 'Crew Sheets', desc: 'Generate PDF crew sheets', icon: FileText },
  { href: '/eod', label: 'End of Day', desc: 'Clock out and weekly timesheets', icon: Moon },
  { href: '/invoices', label: 'Invoicing', desc: 'Generate and manage invoices', icon: Receipt },
];

export default function MorePage() {
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">More</h2>
      <nav className="space-y-2" aria-label="More options">
        {moreLinks.map(link => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className="flex items-center gap-3 bg-surface border border-border rounded-xl p-4 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/20 transition-all duration-200 min-h-[48px]"
            >
              <Icon className="w-5 h-5 text-muted shrink-0" />
              <div className="flex-1">
                <span className="font-medium">{link.label}</span>
                <p className="text-muted text-sm mt-0.5">{link.desc}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-muted shrink-0" />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
