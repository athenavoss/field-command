export default function EditorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 100,
      backgroundColor: '#0F1419',
      overflow: 'auto',
    }}>
      {children}
    </div>
  );
}
