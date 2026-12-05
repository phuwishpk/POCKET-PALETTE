import { patchSettings, setup } from './local/store';
import { route } from './router';
import { DevBoard } from './screens/DevBoard';
import { Home } from './screens/Home';
import { HowTo } from './screens/HowTo';
import { Options } from './screens/Options';
import { PassSetup } from './screens/PassSetup';
import { Rules } from './screens/Rules';

function Screen({ path }: { path: string }) {
  switch (path) {
    case '/setup':
      return <PassSetup />;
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
