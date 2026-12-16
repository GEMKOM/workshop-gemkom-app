import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, signIn } from '@/test/render';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

type Call = { url: URL; init: RequestInit; body: unknown };

function serve(handler: (call: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const call = {
        url: new URL(String(input)),
        init,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      return Promise.resolve(handler(call) ?? json({ results: [] }));
    }),
  );
  return calls;
}

const BOLT = {
  id: 1,
  name: 'M10x40 cıvata',
  group: 'Cıvata',
  unit: 'adet',
  place: 'Dolap 1',
  min_quantity: '20.000',
  quantity: '12.000',
  is_low: true,
  is_active: true,
  last_counted_at: null,
};
const CABLE = {
  ...BOLT,
  id: 2,
  name: '3x2,5 NYAF kablo',
  group: 'Kablo',
  unit: 'm',
  place: 'Dolap 2',
  min_quantity: null,
  quantity: '40.000',
  is_low: false,
};

function serveStock(wentNegative: unknown[] = []) {
  return serve(({ url, init }) => {
    if (url.pathname === '/maintenance-stock/items/' && (init.method ?? 'GET') === 'GET') {
      return json({ count: 2, results: [BOLT, CABLE] });
    }
    if (url.pathname === '/maintenance-stock/destinations/') {
      return json({
        subcontractors: [{ id: 5, name: 'Taşeron A' }],
        teams: [{ id: 9, name: 'Kaynak 1' }],
        machines: [{ id: 4, name: 'Torna S1', code: 'T1' }],
      });
    }
    if (url.pathname === '/maintenance-stock/slips/' && init.method === 'POST') {
      return json({ id: 11, lines: [], went_negative: wentNegative }, 201);
    }
    if (url.pathname === '/maintenance-stock/stock-cards/') {
      return json([
        {
          id: 501,
          code: '0025 0000 0006 204 001',
          name: 'RULMAN 6204 ZZ C3',
          unit: 'adet',
          group: 'Rulman',
          is_active: true,
          maintenance_item: null,
        },
        {
          id: 502,
          code: '0025 0000 0006 204 002',
          name: 'RULMAN 6204 ZZE',
          unit: 'adet',
          group: 'Rulman',
          is_active: true,
          maintenance_item: { id: 1, name: 'M10x40 cıvata' },
        },
      ]);
    }
    if (url.pathname === '/maintenance-stock/items/' && init.method === 'POST') {
      return json({ ...BOLT, id: 3, name: 'Rulman 6204' }, 201);
    }
    return undefined;
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const TEAM_PERMS = { access_maintenance: true, access_maintenance_list: true };

describe('Bakım Deposu (Depo tab)', () => {
  it('is only for the maintenance team', async () => {
    serveStock();
    signIn({ permissions: { access_maintenance: true } });
    renderApp('/maintenance/');
    expect(await screen.findByText('Yeni Talep')).toBeInTheDocument();
    expect(screen.queryByText('Depo')).not.toBeInTheDocument();
  });

  it('lists the items, filters them and flags the low ones', async () => {
    serveStock();
    signIn({ permissions: TEAM_PERMS });
    renderApp('/maintenance/?tab=stock');
    expect(await screen.findByText('M10x40 cıvata')).toBeInTheDocument();
    // The maintenance team's four tabs, shortened to fit a phone.
    for (const label of ['Yeni', 'Açık', 'Çözülen', 'Depo']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('Az')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Malzeme ara'), { target: { value: 'KABLO' } });
    expect(screen.queryByText('M10x40 cıvata')).not.toBeInTheDocument();
    expect(screen.getByText('3x2,5 NYAF kablo')).toBeInTheDocument();
  });

  it('hands an item out to a team', async () => {
    const calls = serveStock([{ id: 1, name: 'M10x40 cıvata', quantity: '-3', unit: 'adet' }]);
    signIn({ permissions: TEAM_PERMS });
    renderApp('/maintenance/?tab=stock');
    fireEvent.click(await screen.findByRole('button', { name: 'M10x40 cıvata' }));
    const sheet = await screen.findByRole('dialog', { name: 'M10x40 cıvata' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ver' }));
    fireEvent.change(within(sheet).getByLabelText('Miktar'), { target: { value: '15' } });
    expect(within(sheet).getByText(/eksiye düşecek/)).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Kaydet' }));
    expect(await within(sheet).findByText('Ekibi seçin.')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('combobox', { name: 'Ekip' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Kaynak 1', hidden: true }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(calls.find((c) => c.init.method === 'POST')?.body).toEqual({
        kind: 'out',
        lines: [{ item: 1, quantity: '15' }],
        note: '',
        destination_type: 'team',
        team: 9,
        job_no: '',
      }),
    );
    expect(
      await screen.findByText('M10x40 cıvata eksiye düştü; sayımda düzeltin.'),
    ).toBeInTheDocument();
  });

  it('counts one item', async () => {
    const calls = serveStock();
    signIn({ permissions: TEAM_PERMS });
    renderApp('/maintenance/?tab=stock');
    fireEvent.click(await screen.findByRole('button', { name: '3x2,5 NYAF kablo' }));
    const sheet = await screen.findByRole('dialog', { name: '3x2,5 NYAF kablo' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Say' }));
    fireEvent.change(within(sheet).getByLabelText('Sayılan miktar'), { target: { value: '0' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(calls.find((c) => c.init.method === 'POST')?.body).toEqual({
        kind: 'count',
        lines: [{ item: 2, quantity: '0' }],
        note: '',
      }),
    );
  });

  it('adds an item from a stock code', async () => {
    const calls = serveStock();
    signIn({ permissions: TEAM_PERMS });
    renderApp('/maintenance/?tab=stock');
    fireEvent.click(await screen.findByRole('button', { name: 'Yeni Malzeme' }));
    const sheet = await screen.findByRole('dialog', { name: 'Yeni Malzeme' });
    fireEvent.change(within(sheet).getByLabelText(/Stok kodu/), {
      target: { value: 'rulman 6204' },
    });
    // A card another item already uses cannot be picked.
    expect(
      await within(sheet).findByRole('button', { name: '0025 0000 0006 204 002 RULMAN 6204 ZZE' }),
    ).toBeDisabled();
    expect(within(sheet).getByText('Zaten bağlı: M10x40 cıvata')).toBeInTheDocument();
    fireEvent.click(
      within(sheet).getByRole('button', { name: '0025 0000 0006 204 001 RULMAN 6204 ZZ C3' }),
    );
    expect(within(sheet).getByLabelText('Malzeme adı')).toHaveValue('RULMAN 6204 ZZ C3');
    expect(within(sheet).getByLabelText('Grup')).toHaveValue('Rulman');
    expect(within(sheet).getByRole('button', { name: 'Kaldır' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Ekle' }));
    await waitFor(() =>
      expect(
        calls.find(
          (c) => c.init.method === 'POST' && c.url.pathname === '/maintenance-stock/items/',
        )?.body,
      ).toMatchObject({
        name: 'RULMAN 6204 ZZ C3',
        stock_item: 501,
        unit: 'adet',
        group: 'Rulman',
      }),
    );
    expect(
      calls
        .find((c) => c.url.pathname === '/maintenance-stock/stock-cards/')
        ?.url.searchParams.get('search'),
    ).toBe('rulman 6204');
  });
});
