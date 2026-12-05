import { LocalGame } from './local/LocalGame';
import { patchSettings, setup } from './local/store';
import { route } from './router';
import { DevBoard } from './screens/DevBoard';
import { Home } from './screens/Home';
import { HowTo } from './screens/HowTo';
import { Options } from './screens/Options';
import { PassSetup } from './screens/PassSetup';
import { Rules } from './screens/Rules';
import { SeatCharacter } from './screens/SeatCharacter';

/** `/setup/peg/3` = the character of the third seat. */
const PEG = /^\/setup\/peg\/(.+)$/;

function Screen({ path }: { path: string }) {
  const peg = PEG.exec(path);
  if (peg) return <SeatCharacter seat={Number(peg[1]) - 1} />;
  switch (path) {
    case '/setup':
      return <PassSetup />;
    case '/play':
      return <LocalGame />;
    case '/rules':
      return <Rules settings={setup.value.settings} mode="local" onChange={patchSettings} back="/setup" />;
    case '/how':
      return <HowTo />;
    case '/options':
      return <Options />;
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
