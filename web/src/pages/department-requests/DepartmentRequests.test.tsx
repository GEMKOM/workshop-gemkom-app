import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createRequestBody } from '@/api/departmentRequests';
import { renderApp, signIn } from '@/test/render';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const REQUESTS = [
  {
    id: 1,
    request_number: 'DT-101',
    title: 'Kaynak teli',
    status: 'submitted',
    status_label: 'Onay Bekliyor',
    priority: 'urgent',
    requestor_full_name: 'Ahmet Yılmaz',
    department: 'Kaynak',
    needed_date: '2026-11-30',
    created_at: '2026-11-24T08:00:00Z',
    items: [{}, {}],
  },
  {
    id: 2,
    request_number: 'DT-099',
    title: 'Eldiven',
    status: 'approved',
    status_label: 'Onaylandı',
    priority: 'normal',
  },
];

type Call = { url: URL; init: RequestInit };

function serve(handler: (call: Call) => Response | undefined) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const call = { url: new URL(String(input)), init };
      calls.push(call);
      return Promise.resolve(handler(call) ?? json({}));
    }),
  );
  return calls;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('department request list', () => {
  it('shows all of the user’s requests by default and filters by status on the phone', async () => {
    serve(({ url }) =>
      url.pathname === '/planning/department-requests/my_requests/'
        ? json({ count: 2, next: null, results: REQUESTS })
        : undefined,
    );
    signIn({ permissions: { access_department_requests: true } });
    renderApp('/department-requests/');
    expect(await screen.findByText('Kaynak teli')).toBeInTheDocument();
    expect(screen.getByText('Eldiven')).toBeInTheDocument();
    expect(screen.getByText('2 ürün')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'approved' } });
    expect(screen.queryByText('Kaynak teli')).not.toBeInTheDocument();
    expect(screen.getByText('Eldiven')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Durum'), { target: { value: 'rejected' } });
    expect(screen.getByText('Seçili filtrelerle eşleşen talep bulunamadı.')).toBeInTheDocument();
  });

  it('loads the next page on "Daha fazla"', async () => {
    const calls = serve(({ url }) => {
      if (url.pathname !== '/planning/department-requests/my_requests/') return undefined;
      return url.searchParams.get('page') === '2'
        ? json({ next: null, results: [{ ...REQUESTS[1], id: 3, title: 'Eski talep' }] })
        : json({ next: 'page=2', results: [REQUESTS[0]] });
    });
    signIn({ permissions: { access_department_requests: true } });
    renderApp('/department-requests/');
    fireEvent.click(await screen.findByRole('button', { name: 'Daha fazla' }));
    expect(await screen.findByText('Eski talep')).toBeInTheDocument();
    expect(calls.map((c) => c.url.searchParams.get('page'))).toContain('2');
  });
});

describe('purchase progress of a transferred request', () => {
  const TRANSFERRED = {
    id: 5,
    request_number: 'DT-105',
    title: 'Rulman',
    status: 'transferred',
    status_label: 'Satın Almaya Aktarıldı',
    priority: 'normal',
    items_count: 3,
  };
  const MIXED = {
    stage: 'proforma',
    label: 'Proforma Aşamasında',
    total: 3,
    mixed: true,
    counts: [
      { stage: 'proforma', label: 'Proforma Aşamasında', count: 1 },
      { stage: 'ordered', label: 'Sipariş Verildi', count: 1 },
      { stage: 'cancelled', label: 'Vazgeçildi', count: 1 },
    ],
  };
  const LINES = [
    {
      id: 51,
      stage: 'proforma',
      stage_label: 'Proforma Aşamasında',
      item_name: 'FABRİKA BAKIM ONARIM GİDERLERİ',
      item_description: 'Rulman 6204',
      item_unit: 'adet',
      quantity: '4.000',
      purchase_request_number: 'PR-2026-0100',
      order_no: 1502,
      ordered_at: '2026-12-20',
      expected_delivery: '2026-12-27',
    },
    {
      id: 52,
      stage: 'cancelled',
      stage_label: 'Vazgeçildi',
      item_name: 'FABRİKA BAKIM ONARIM GİDERLERİ',
      item_description: '',
      item_unit: 'adet',
      quantity: '1.500',
      purchase_request_number: null,
      order_no: null,
      ordered_at: null,
      expected_delivery: null,
    },
  ];

  function open(rows: unknown[], detail?: unknown) {
    const calls = serve(({ url }) => {
      if (url.pathname === '/planning/department-requests/my_requests/') {
        return json({ count: rows.length, next: null, results: rows });
      }
      if (url.pathname === '/planning/department-requests/5/') {
        return detail === undefined ? json({ detail: 'x' }, 500) : json(detail);
      }
      return undefined;
    });
    signIn({ permissions: { access_department_requests: true } });
    renderApp('/department-requests/');
    return calls;
  }

  it('says where the request stands instead of "Satın Almaya Aktarıldı"', async () => {
    open([
      {
        ...TRANSFERRED,
        purchase_progress: {
          stage: 'ordered',
          label: 'Sipariş Verildi',
          total: 3,
          mixed: false,
          counts: [{ stage: 'ordered', label: 'Sipariş Verildi', count: 3 }],
        },
      },
    ]);
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    expect(within(card).getByText('Sipariş Verildi')).toBeInTheDocument();
    expect(within(card).queryByText('Satın Almaya Aktarıldı')).not.toBeInTheDocument();
    // The lists send the number of rows, not the rows.
    expect(within(card).getByText('3 ürün')).toBeInTheDocument();
  });

  it('names the least advanced stage with its share when the lines differ', async () => {
    open([{ ...TRANSFERRED, purchase_progress: MIXED }]);
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    expect(within(card).getByText('Proforma Aşamasında (1/3)')).toBeInTheDocument();
    expect(within(card).getByText('1 Sipariş Verildi · 1 Vazgeçildi')).toBeInTheDocument();
  });

  it('opens the lines with their own stage, request and order', async () => {
    const calls = open([{ ...TRANSFERRED, purchase_progress: MIXED }], {
      ...TRANSFERRED,
      purchase_progress: { ...MIXED, lines: LINES },
    });
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    // Nothing is asked for until the card is opened.
    expect(calls.some((c) => c.url.pathname === '/planning/department-requests/5/')).toBe(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Kalemleri göster' }));

    const first = (await within(card).findByText('Rulman 6204')).closest(
      '[data-line-id]',
    ) as HTMLElement;
    expect(within(first).getByText('Proforma Aşamasında')).toBeInTheDocument();
    expect(
      within(first).getByText(
        '4 adet · Talep PR-2026-0100 · Sipariş 1502 · Sipariş tarihi 20.12.2026 · Tahmini teslim 27.12.2026',
      ),
    ).toBeInTheDocument();
    // No description: the card's name stands in; nothing ordered, nothing claimed.
    const second = within(card)
      .getByText('FABRİKA BAKIM ONARIM GİDERLERİ')
      .closest('[data-line-id]') as HTMLElement;
    expect(within(second).getByText('Vazgeçildi')).toBeInTheDocument();
    expect(within(second).getByText('1,5 adet')).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: 'Kalemleri gizle' }));
    expect(within(card).queryByText('Rulman 6204')).not.toBeInTheDocument();
  });

  it('"Yenile" reads the opened lines again, so the card and its lines agree', async () => {
    let paid = false;
    const lines = () =>
      paid ? [{ ...LINES[0], stage: 'ordered', stage_label: 'Sipariş Verildi' }] : [LINES[0]];
    serve(({ url }) => {
      if (url.pathname === '/planning/department-requests/my_requests/') {
        return json({ next: null, results: [{ ...TRANSFERRED, purchase_progress: MIXED }] });
      }
      if (url.pathname === '/planning/department-requests/5/') {
        return json({ ...TRANSFERRED, purchase_progress: { ...MIXED, lines: lines() } });
      }
      return undefined;
    });
    signIn({ permissions: { access_department_requests: true } });
    renderApp('/department-requests/');
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Kalemleri göster' }));
    const line = (await within(card).findByText('Rulman 6204')).closest(
      '[data-line-id]',
    ) as HTMLElement;
    expect(within(line).getByText('Proforma Aşamasında')).toBeInTheDocument();

    paid = true;
    fireEvent.click(screen.getByRole('button', { name: 'Yenile' }));
    await waitFor(() => expect(within(line).getByText('Sipariş Verildi')).toBeInTheDocument());
  });

  it('says so when the lines cannot be loaded', async () => {
    open([{ ...TRANSFERRED, purchase_progress: MIXED }]);
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Kalemleri göster' }));
    expect(
      await within(card).findByText('Kalemler yüklenemedi. Lütfen tekrar deneyin.', undefined, {
        timeout: 5000,
      }),
    ).toBeInTheDocument();
  });

  it('keeps the plain status and offers no lines without progress', async () => {
    open([{ ...TRANSFERRED, purchase_progress: null }]);
    const card = (await screen.findByText('Rulman')).closest('[data-request-id]') as HTMLElement;
    expect(within(card).getByText('Satın Almaya Aktarıldı')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Kalemleri göster' })).toBeNull();
  });
});

describe('create department request', () => {
  it('builds the legacy payload from the type and items', () => {
    expect(
      createRequestBody({
        title: 'Rulman',
        neededDate: '2026-12-01',
        description: 'Torna için',
        priority: 'critical',
        requestType: '730.06.005',
        items: [{ name: 'SKF 6205', quantity: 4, unit: 'adet', description: 'link' }],
      }),
    ).toEqual({
      title: 'Rulman',
      needed_date: '2026-12-01',
      description: 'Torna için',
      priority: 'critical',
      items: [
        {
          name: 'FABRİKA MAKİNE BAKIM ONARIM GİDERİ',
          item_code: '730.06.005',
          item_description: 'SKF 6205',
          quantity: 4,
          unit: 'adet',
          item_specifications: 'link',
        },
      ],
    });
  });

  it('asks for the request type, then creates and goes back to the list', async () => {
    const calls = serve(({ url, init }) => {
      if (url.pathname === '/planning/department-requests/' && init.method === 'POST') {
        return json({ id: 9, request_number: 'DT-110' }, 201);
      }
      if (url.pathname === '/planning/department-requests/my_requests/') {
        return json({ next: null, results: [] });
      }
      return undefined;
    });
    signIn({
      permissions: { access_department_requests: true, access_department_requests_create: true },
    });
    const { router } = renderApp('/department-requests/create/');
    fireEvent.change(await screen.findByLabelText(/Talep Başlığı/), {
      target: { value: 'Rulman' },
    });
    fireEvent.change(screen.getByLabelText(/Detaylı Açıklama/), { target: { value: 'Torna' } });
    fireEvent.change(screen.getByLabelText(/Ürün Adı/), { target: { value: 'SKF 6205' } });
    // 5 April, never 4 May.
    fireEvent.change(screen.getByLabelText(/İhtiyaç Tarihi/), { target: { value: '05042027' } });
    fireEvent.click(screen.getByRole('button', { name: 'Talep Oluştur' }));
    expect(await screen.findByText('Lütfen talep tipini seçin.')).toBeInTheDocument();

    const types = screen.getByRole('radiogroup', { name: 'Talep Tipi' });
    fireEvent.click(within(types).getByRole('radio', { name: /Makine Kiralama/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Talep Oluştur' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/department-requests/'));
    const post = calls.find((c) => c.init.method === 'POST')!;
    expect(JSON.parse(String(post.init.body))).toMatchObject({
      title: 'Rulman',
      priority: 'normal',
      needed_date: '2027-04-05',
      items: [{ item_code: '730.10.004', item_description: 'SKF 6205', quantity: 1, unit: 'adet' }],
    });
  });

  it('refuses an item without a name', async () => {
    serve(() => undefined);
    signIn({
      permissions: { access_department_requests: true, access_department_requests_create: true },
    });
    renderApp('/department-requests/create/');
    fireEvent.change(await screen.findByLabelText(/Talep Başlığı/), { target: { value: 'X' } });
    fireEvent.change(screen.getByLabelText(/Detaylı Açıklama/), { target: { value: 'Y' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ürün Ekle' }));
    expect(screen.getByText('Ürün 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Talep Oluştur' }));
    expect(
      await screen.findByText('Lütfen tüm ürün bilgilerini eksiksiz doldurun.'),
    ).toBeInTheDocument();
  });
});
