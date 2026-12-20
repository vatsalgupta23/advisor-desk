import type { Metadata } from 'next';
import Link from 'next/link';
import { SignUpForm } from '@/components/SignUpForm';
import { DemoButton } from '@/components/DemoButton';
import { demoEnabled } from '@/lib/auth-config';

export const metadata: Metadata = { title: 'Create an account · Advisor Desk' };

export default async function SignUpPage() {
  const showDemo = await demoEnabled();

  return (
    <div className="auth-card">
      <p className="auth-brand">Advisor Desk</p>
      <h1>Create your account</h1>
      <p className="muted">Your clients are private to you. No other advisor can see them.</p>
      <SignUpForm />
      <p className="auth-switch">
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
      {showDemo && <DemoButton />}
    </div>
  );
}
