import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="empty">
      <h1>Client not found</h1>
      <p>This client may have been removed, or the link is wrong.</p>
      <p><Link href="/">Back to your book</Link></p>
    </div>
  );
}
