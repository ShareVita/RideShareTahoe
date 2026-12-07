/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import path from 'node:path';

// Execute the actual beforeInteractive script rather than a copy of its logic.
const source = readFileSync(path.join(process.cwd(), 'app/layout.tsx'), 'utf8');
const script = source.match(/<Script id="google-analytics"[^>]*>\s*\{`([\s\S]*?)`\}/)![1];

function run(pathname: string) {
  const appendChild = jest.fn();
  const listeners: Record<string, () => void> = {};
  const idleCallbacks: (() => void)[] = [];
  const context = {
    location: {
      origin: 'https://ridesharetahoe.com',
      pathname,
      search: '?token=private',
      hash: '#private',
    },
    document: { readyState: 'loading', createElement: jest.fn(() => ({})), head: { appendChild } },
    dataLayer: [] as unknown[][],
    addEventListener: (type: string, listener: () => void) => {
      listeners[type] = listener;
    },
    requestIdleCallback: (callback: () => void) => idleCallbacks.push(callback),
  };
  // In a browser, `window` is the global object itself.
  runInNewContext(script, Object.assign(context, { window: context }));
  const loadAndIdle = () => {
    listeners.load?.();
    idleCallbacks.splice(0).forEach((callback) => callback());
  };
  return { context, appendChild, loadAndIdle };
}

it.each(['/unsubscribe', '/unsubscribe/'])(
  'never initializes or loads Google analytics on %s',
  (pathname) => {
    const { context, appendChild, loadAndIdle } = run(pathname);
    loadAndIdle();
    expect(context.dataLayer).toEqual([]);
    expect(context.document.createElement).not.toHaveBeenCalled();
    expect(appendChild).not.toHaveBeenCalled();
  }
);

it('preserves marketing analytics but never configures a query-bearing page location', () => {
  const { context, appendChild, loadAndIdle } = run('/rides/find');
  const configs = context.dataLayer.filter((entry) => entry[0] === 'config');
  expect(configs).toHaveLength(2);
  expect(configs[0][1]).toBe('G-15EWNNGDEZ');
  expect(configs[1][1]).toBe('AW-18056537904');
  expect(configs[0][2]).toEqual({ page_location: 'https://ridesharetahoe.com/rides/find' });
  expect(configs[1][2]).toEqual({ page_location: 'https://ridesharetahoe.com/rides/find' });
  // The tag queues its calls immediately but loads gtag.js only after the page loads and idles.
  expect(appendChild).not.toHaveBeenCalled();
  loadAndIdle();
  expect(appendChild).toHaveBeenCalledTimes(1);
  expect(appendChild.mock.calls[0][0].src).toBe(
    'https://www.googletagmanager.com/gtag/js?id=G-15EWNNGDEZ'
  );
});
