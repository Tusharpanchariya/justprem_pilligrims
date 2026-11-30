import { redirect } from 'next/navigation';

/** The Nepal Retreat is the single public landing page for JustPrem. */
export default function HomePage() {
  redirect('/pilgrimages/nepal');
}
