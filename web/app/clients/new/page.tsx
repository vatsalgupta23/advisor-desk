import { NewClientForm } from '@/components/NewClientForm';
import { requireAdvisor } from '@/lib/auth';

export default async function NewClientPage() {
  await requireAdvisor();
  return (
    <>
      <header className="page-head">
        <h1>Add a client</h1>
        <p className="muted">You can add holdings and founder details on the next screen.</p>
      </header>
      <NewClientForm />
    </>
  );
}
