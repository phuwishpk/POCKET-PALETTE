// Used by deploy/check.sh, inside the game's image: one device talking to the game through the proxy.
//   create                     makes a room; prints "<room> <player> <token>"
//   resume <room> <id> <token> comes back with the token; prints "same-seat" when the seat is the same one
import { PROTOCOL } from '@pocket-palette/core';
import WebSocket from 'ws';

const [what, room, you, token] = process.argv.slice(2);
// The proxy is reached by its name on the compose network, and answers for the site "localhost".
const ws = new WebSocket('wss://caddy/ws', { servername: 'localhost', headers: { host: 'localhost' }, rejectUnauthorized: false });
const give = (code, line) => {
  if (line) console.log(line);
  ws.terminate();
  process.exit(code);
};
setTimeout(() => give(1), 10_000);
ws.on('error', () => give(1));
ws.on('open', () => ws.send(JSON.stringify(what === 'create' ? { t: 'create', v: PROTOCOL, name: 'CHECK' } : { t: 'resume', v: PROTOCOL, room, token })));
ws.on('message', (data) => {
  const m = JSON.parse(String(data));
  if (m.t === 'joined') give(0, what === 'create' ? `${m.room} ${m.you} ${m.token}` : m.room === room && m.you === you ? 'same-seat' : 'another-seat');
  if (m.t === 'error' || m.t === 'closed') give(1);
});
