import type { Metadata, Viewport } from 'next';
import './globals.css';
import { JobProvider } from '@/lib/job-context';
import TopBar from '@/components/TopBar';
import BottomNav from '@/components/BottomNav';
import DesktopSidebar from '@/components/DesktopSidebar';
import StatusBanner from '@/components/StatusBanner';

export const metadata: Metadata = {
  title: 'Field Command',
  description: 'Large loss disaster restoration project management',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ backgroundColor: '#0F1419' }}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-bg text-text min-h-screen" style={{ backgroundColor: '#0F1419', color: '#F1F5F9' }}>
        <JobProvider>
          <div className="flex min-h-screen">
            <DesktopSidebar />
            <div className="flex-1 flex flex-col min-h-screen">
              <div className="md:hidden">
                <TopBar />
              </div>
              <StatusBanner />
              <main className="flex-1 p-4 pb-24 md:pb-4 max-w-5xl w-full mx-auto">
                {children}
              </main>
              <BottomNav />
            </div>
          </div>
        </JobProvider>
      </body>
    </html>
  );
}
