import { NewClientForm } from '@/components/NewClientForm';

export default function NewClientPage() {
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
