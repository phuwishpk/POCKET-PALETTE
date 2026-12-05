import { useEffect } from 'preact/hooks';
import { redirect } from '../router';

/** A screen that is only the way to another one. */
export function Redirect({ to }: { to: string }) {
  useEffect(() => redirect(to), [to]);
  return null;
}
