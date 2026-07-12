export default function LoadingSpinner({ text = 'Loading...' }: { text?: string }) {
  return (
    <div className="loading-page">
      <div className="spinner" />
      <span className="text-muted text-sm">{text}</span>
    </div>
  );
}
