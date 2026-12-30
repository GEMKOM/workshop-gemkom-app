import { fireEvent, screen } from '@testing-library/react';
import { renderApp } from '@/test/render';

const API = 'http://127.0.0.1:8001';
const BAD_CREDENTIALS = 'Kullanıcı adı veya şifre hatalı. Lütfen tekrar deneyin.';
const CONNECTION_ERROR = 'Bağlantı hatası. Lütfen tekrar deneyin.';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

async function submitLogin() {
  renderApp('/login/');
  fireEvent.change(await screen.findByLabelText('Kullanıcı Adı'), { target: { value: 'ali' } });
  fireEvent.change(screen.getByLabelText('Şifre'), { target: { value: 'secret' } });
  fireEvent.click(screen.getByRole('button', { name: 'Giriş Yap' }));
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('login page', () => {
  it('blames the username or password when the server refuses them', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json({ detail: 'No active account found' }, 401))),
    );
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(BAD_CREDENTIALS);
  });

  // A phone on mobile data that could not reach the server was told its
  // password was wrong.
  it('says connection error when the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await submitLogin();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(CONNECTION_ERROR);
    expect(alert).not.toHaveTextContent('şifre hatalı');
  });

  it('says connection error for a server fault', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('Service Unavailable', { status: 503 }))),
    );
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(CONNECTION_ERROR);
  });

  it('says connection error when the connection drops right after the sign-in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input) === `${API}/token/`
          ? Promise.resolve(json({ access: 'a1', refresh: 'r1' }))
          : Promise.reject(new TypeError('Failed to fetch')),
      ),
    );
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(CONNECTION_ERROR);
  });

  it('still refuses an account without workshop access by name', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === `${API}/token/`) return Promise.resolve(json({ access: 'a1', refresh: 'r1' }));
        if (url === `${API}/users/me/`) return Promise.resolve(json({ id: 3 }));
        return Promise.resolve(json({ workshop_access: { granted: false } }));
      }),
    );
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bu portala giriş yetkiniz bulunmuyor.',
    );
  });
});
