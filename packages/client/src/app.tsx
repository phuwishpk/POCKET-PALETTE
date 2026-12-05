import { route } from './router';
import { DevBoard } from './screens/DevBoard';
import { Home } from './screens/Home';
import { HowTo } from './screens/HowTo';
import { Options } from './screens/Options';

function Screen({ path }: { path: string }) {
  switch (path) {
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
