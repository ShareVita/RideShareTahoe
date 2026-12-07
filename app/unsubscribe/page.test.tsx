import { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import UnsubscribePage from './page';

const TOKEN = '491dd131-6a37-4242-a99b-c9019fd7d644.abc';

async function renderPage(token?: string) {
  await act(async () => {
    render(
      <Suspense>
        <UnsubscribePage searchParams={Promise.resolve(token ? { token } : {})} />
      </Suspense>
    );
  });
}

beforeEach(() => {
  global.fetch = jest.fn();
});

it('explains where to unsubscribe instead of offering a button when the link has no token', async () => {
  await renderPage();
  expect(screen.getByRole('heading', { name: 'Email preferences' })).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'support@ridesharetahoe.com' })).toHaveAttribute(
    'href',
    'mailto:support@ridesharetahoe.com?subject=Unsubscribe'
  );
});

it('sends the token from the link and confirms', async () => {
  (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200 });
  await renderPage(TOKEN);
  fireEvent.click(screen.getByRole('button', { name: 'Unsubscribe from promotional emails' }));
  expect(await screen.findByText('You’re unsubscribed.')).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledWith(
    `/api/email/unsubscribe?token=${encodeURIComponent(TOKEN)}`,
    { method: 'POST' }
  );
});

it('drops the retry button when the server rejects the link, but keeps it for outages', async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 503 });
  await renderPage(TOKEN);
  const button = screen.getByRole('button', { name: 'Unsubscribe from promotional emails' });
  fireEvent.click(button);
  expect(await screen.findByText(/try again in a few minutes/)).toBeInTheDocument();

  (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 400 });
  fireEvent.click(screen.getByRole('button', { name: 'Unsubscribe from promotional emails' }));
  expect(await screen.findByText(/link isn’t working/)).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
