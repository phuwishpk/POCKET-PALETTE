import { readRoomCode } from '@pocket-palette/core';
import { LocalGame } from './local/LocalGame';
import { patchSettings, setup } from './local/store';
import { RoomScreen } from './net/RoomScreen';
import type { RoomSub } from './net/RoomScreen';
import { route } from './router';
import { Daily } from './screens/Daily';
import { DevBoard } from './screens/DevBoard';
import { Home } from './screens/Home';
import { HowTo } from './screens/HowTo';
import { MyCharacter } from './screens/JoinForm';
import { LinkHome } from './screens/LinkHome';
import { Options } from './screens/Options';
import { PassSetup } from './screens/PassSetup';
import { Rules } from './screens/Rules';
import { SeatCharacter } from './screens/SeatCharacter';
import { Redirect } from './ui/Redirect';

/** `/setup/peg/3` = the character of the third seat. */
const PEG = /^\/setup\/peg\/(.+)$/;

/** `/r/K7Q2` = the room with that code; `/r/K7Q2/rules`, `/r/K7Q2/add`, `/r/K7Q2/tv`, `/r/K7Q2/peg/s2` and the like hang off it. */
const ROOM = /^\/r\/([^/]+)(?:\/(rules|seat|add|add\/peg|peg(?:\/[^/]+)?|tv))?$/;

/** The room code in an address, as someone typed or pasted it. Null when it is none. */
function codeIn(raw: string): string | null {
  try {
    return readRoomCode(decodeURIComponent(raw));
  } catch {
    // Not even a readable address.
    return null;
  }
}

function Screen({ path }: { path: string }) {
  const peg = PEG.exec(path);
  if (peg) return <SeatCharacter seat={Number(peg[1]) - 1} />;
  const room = ROOM.exec(path);
  if (room) {
    const code = codeIn(room[1]!);
    if (code === null) return <Redirect to="/link" />;
    const sub = (room[2] ?? null) as RoomSub;
    // One address per room, however its code was typed.
    if (room[1] !== code) return <Redirect to={`/r/${code}${sub === null ? '' : `/${sub}`}`} />;
    return <RoomScreen key={code} code={code} sub={sub} />;
  }
  switch (path) {
    case '/setup':
      return <PassSetup />;
    case '/play':
      return <LocalGame />;
    case '/rules':
      return <Rules settings={setup.value.settings} mode="local" onChange={patchSettings} back="/setup" />;
    case '/link':
      return <LinkHome />;
    case '/link/peg':
      return <MyCharacter back="/link" />;
    case '/how':
      return <HowTo />;
    case '/options':
      return <Options />;
    case '/daily':
      return <Daily />;
    case '/dev/board':
      return <DevBoard />;
    default:
      return <Home />;
  }
}

export function App() {
  return (
    <div class="shell">
      <Screen path={route.value} />
    </div>
  );
}
