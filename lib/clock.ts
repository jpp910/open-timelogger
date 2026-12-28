/**
 * How far the server's clock is ahead of this device's, from a request sent at `asked` and answered
 * at `answered` (this device's clock), whose answer says `server`. The answer was written somewhere
 * in between, so each request gives a range: what was known stays if it fits, and moves to the
 * nearest end if it does not. A slow answer never makes a good measure worse.
 */
export function clockOffset(
  known: number | null,
  { asked, answered, server }: { asked: number; answered: number; server: number },
) {
  const [least, most] = [server - answered, server - asked];
  if (known === null || most < least) return (least + most) / 2;
  return Math.min(most, Math.max(least, known));
}
