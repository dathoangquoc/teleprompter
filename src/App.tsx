import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import HomePage from './pages/HomePage';

const DisplayPage = lazy(() => import('./pages/DisplayPage'));
const ControllerPage = lazy(() => import('./pages/ControllerPage'));

function PageMetadata() {
  const [path] = useLocation();
  useEffect(() => {
    const onDisplay = /^\/prompter(?:\/|$)/.test(path);
    const onControl = /^\/control(?:\/|$)/.test(path);
    if (!onDisplay && !onControl) return;

    const previousTitle = document.title;
    document.title = `${onDisplay ? 'Display' : 'Remote Control'} | Teleprompter`;
    const existing = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previousRobots = existing?.content;
    const robots = existing ?? document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    if (!existing) document.head.appendChild(robots);
    return () => {
      document.title = previousTitle;
      if (previousRobots !== undefined) robots.content = previousRobots;
      else robots.remove();
    };
  }, [path]);
  return null;
}

export default function App() {
  return <>
    <PageMetadata />
    <Suspense fallback={<main className="shell" aria-busy="true">Opening teleprompter…</main>}>
      <Switch>
        <Route path="/" component={HomePage} />
        <Route path="/prompter/:scriptId">{({ scriptId }) => <DisplayPage key={scriptId} scriptId={scriptId} />}</Route>
        <Route path="/control"><ControllerPage /></Route>
        <Route path="/control/:roomCode">{({ roomCode }) => <ControllerPage key={roomCode} roomCode={roomCode} />}</Route>
        <Route><main className="shell"><h1>Page not found</h1><Link href="/">Back to scripts</Link></main></Route>
      </Switch>
    </Suspense>
  </>;
}
