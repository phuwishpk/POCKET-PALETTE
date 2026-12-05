import { route } from './router';
import { Home } from './screens/Home';
import { HowTo } from './screens/HowTo';
import { Options } from './screens/Options';

function Screen({ path }: { path: string }) {
  switch (path) {
    case '/how':
      return <HowTo />;
    case '/options':
      return <Options />;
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
