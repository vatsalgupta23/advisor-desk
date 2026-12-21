import type { Metadata } from 'next';
import Link from 'next/link';
import { SignInForm } from '@/components/SignInForm';
import { DemoButton } from '@/components/DemoButton';
import { demoEnabled } from '@/lib/auth-config';
import { EXPIRED_PARAM } from '@/lib/session-cookie';

export const metadata: Metadata = { title: 'Sign in · Advisor Desk' };

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [params, showDemo] = await Promise.all([searchParams, demoEnabled()]);
  const expired = params[EXPIRED_PARAM] !== undefined;

  return (
    <div className="auth-card">
      <p className="auth-brand">Advisor Desk</p>
      <h1>Sign in</h1>
      {expired && (
        <p className="notice" role="status">Your session has ended. Sign in again to continue.</p>
      )}
      <SignInForm />
      <p className="auth-switch">
        New to Advisor Desk? <Link href="/sign-up">Create an account</Link>
      </p>
      {showDemo && <DemoButton />}
    </div>
  );
}
