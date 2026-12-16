import {
  Badge,
  Button,
  Drawer,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  createStockItem,
  destinationsQueryOptions,
  matchesSearch,
  postSlip,
  qty,
  stockItemsQueryOptions,
  stockKeys,
  type DestinationType,
  type SlipBody,
  type SlipKind,
  type StockCardHit,
  type StockItem,
} from '@/api/maintenanceStock';
import { formatDate } from '@/lib/format';
import { errorText, notify } from '@/ui/notify';
import classes from './Maintenance.module.css';
import { StockCodePicker } from './StockCodePicker';

// Bakım Deposu on the phone: find the item, tap it, record one thing (Ver,
// Giriş, İade or Say). The full lists and multi-item entries are on the
// office app's Bakım Deposu page.

const ACTIONS: { kind: SlipKind; label: string; color?: string; variant?: string }[] = [
  { kind: 'out', label: 'Ver' },
  { kind: 'in', label: 'Giriş', variant: 'light' },
  { kind: 'return', label: 'İade', variant: 'light' },
  { kind: 'count', label: 'Say', variant: 'light' },
];

const SAVED: Record<SlipKind, string> = {
  out: 'Verildi olarak kaydedildi',
  in: 'Giriş kaydedildi',
  return: 'İade kaydedildi',
  count: 'Sayım kaydedildi',
};

function QtyBadge({ item }: { item: StockItem }) {
  const n = Number(item.quantity);
  if (n < 0) return <Badge color="red">Eksi</Badge>;
  if (item.is_low) return <Badge color="orange">Az</Badge>;
  return null;
}

function ItemSheet({ item, onClose }: { item: StockItem | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const destinations = useQuery(destinationsQueryOptions());
  const [kind, setKind] = useState<SlipKind | null>(null);
  const [amount, setAmount] = useState<string | number>('');
  const [destType, setDestType] = useState<DestinationType>('team');
  const [target, setTarget] = useState<string | null>(null);
  const [jobNo, setJobNo] = useState('');
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setKind(null);
    setAmount('');
    setTarget(null);
    setJobNo('');
    setSupplier('');
    setNote('');
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const options =
    destType === 'subcontractor'
      ? (destinations.data?.subcontractors ?? []).map((s) => ({
          value: String(s.id),
          label: s.name,
        }))
      : destType === 'team'
        ? (destinations.data?.teams ?? []).map((t) => ({ value: String(t.id), label: t.name }))
        : (destinations.data?.machines ?? []).map((m) => ({
            value: String(m.id),
            label: m.code ? `${m.name} (${m.code})` : m.name,
          }));

  const save = async () => {
    if (!item || !kind) return;
    const n = Number(amount);
    if (amount === '' || !Number.isFinite(n) || n < 0 || (kind !== 'count' && n === 0)) {
      setError(kind === 'count' ? 'Sayılan miktarı girin.' : 'Miktarı girin.');
      return;
    }
    const body: SlipBody = {
      kind,
      lines: [{ item: item.id, quantity: String(amount) }],
      note: note.trim(),
    };
    if (kind === 'in') body.supplier = supplier.trim();
    if (kind === 'out' || kind === 'return') {
      if (kind === 'out' && destType !== 'own_use' && !target) {
        setError(destType === 'team' ? 'Ekibi seçin.' : 'Taşeronu seçin.');
        return;
      }
      if (kind === 'out' || target || destType === 'own_use') {
        body.destination_type = destType;
        if (destType === 'subcontractor') body.subcontractor = Number(target);
        else if (destType === 'team') body.team = Number(target);
        else body.machine = target ? Number(target) : null;
      }
      body.job_no = jobNo.trim();
    }
    setSaving(true);
    setError(null);
    try {
      const result = await postSlip(body);
      notify.success(`${item.name}: ${SAVED[kind]}`);
      if (result.went_negative.length) {
        notify.warning(`${item.name} eksiye düştü; sayımda düzeltin.`);
      }
      void queryClient.invalidateQueries({ queryKey: stockKeys.all });
      close();
    } catch (err) {
      setError(errorText(err, 'Kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  const short = kind === 'out' && item && amount !== '' && Number(amount) > Number(item.quantity);

  return (
    <Drawer
      opened={item !== null}
      onClose={close}
      position="bottom"
      title={item?.name}
      classNames={{ content: classes.sheet }}
    >
      {item ? (
        <Stack gap="sm" pb="md">
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {[item.group, item.place].filter(Boolean).join(' · ') || '—'}
            </Text>
            <Text fw={700} c={Number(item.quantity) < 0 ? 'red' : undefined}>
              {qty(item.quantity)} {item.unit}
            </Text>
          </Group>
          {item.last_counted_at ? (
            <Text size="xs" c="dimmed">
              Son sayım: {formatDate(item.last_counted_at)}
            </Text>
          ) : null}

          {kind === null ? (
            <SimpleGrid cols={2}>
              {ACTIONS.map((a) => (
                <Button
                  key={a.kind}
                  size="lg"
                  variant={a.variant ?? 'filled'}
                  onClick={() => setKind(a.kind)}
                >
                  {a.label}
                </Button>
              ))}
            </SimpleGrid>
          ) : (
            <>
              <NumberInput
                label={kind === 'count' ? 'Sayılan miktar' : 'Miktar'}
                inputMode="decimal"
                min={0}
                decimalScale={3}
                decimalSeparator=","
                rightSection={
                  <Text size="xs" c="dimmed">
                    {item.unit}
                  </Text>
                }
                rightSectionWidth={52}
                size="md"
                data-autofocus
                value={amount}
                onChange={setAmount}
                error={
                  short
                    ? `Kayıtta ${qty(item.quantity)} ${item.unit} var; eksiye düşecek`
                    : undefined
                }
              />
              {kind === 'out' || kind === 'return' ? (
                <>
                  <Stack gap={4}>
                    <Text size="sm" fw={500}>
                      {kind === 'out' ? 'Kime verildi' : 'Kimden geldi'}
                    </Text>
                    <SegmentedControl
                      fullWidth
                      value={destType}
                      onChange={(v) => {
                        setDestType(v as DestinationType);
                        setTarget(null);
                      }}
                      data={[
                        { value: 'team', label: 'Ekip' },
                        { value: 'subcontractor', label: 'Taşeron' },
                        { value: 'own_use', label: 'Bakım' },
                      ]}
                    />
                  </Stack>
                  <Select
                    label={
                      destType === 'team'
                        ? 'Ekip'
                        : destType === 'subcontractor'
                          ? 'Taşeron'
                          : 'Makine (isteğe bağlı)'
                    }
                    searchable
                    clearable={destType === 'own_use'}
                    size="md"
                    data={options}
                    value={target}
                    onChange={setTarget}
                    nothingFoundMessage="Bulunamadı"
                    comboboxProps={{ withinPortal: true }}
                  />
                  <TextInput
                    label="İş Emri no (isteğe bağlı)"
                    size="md"
                    value={jobNo}
                    onChange={(e) => setJobNo(e.currentTarget.value)}
                  />
                </>
              ) : null}
              {kind === 'in' ? (
                <TextInput
                  label="Nereden geldi (isteğe bağlı)"
                  size="md"
                  value={supplier}
                  onChange={(e) => setSupplier(e.currentTarget.value)}
                />
              ) : null}
              <TextInput
                label="Not"
                size="md"
                value={note}
                onChange={(e) => setNote(e.currentTarget.value)}
              />
              {error ? (
                <Text c="red" size="sm">
                  {error}
                </Text>
              ) : null}
              <SimpleGrid cols={2}>
                <Button variant="default" size="lg" onClick={reset} disabled={saving}>
                  Geri
                </Button>
                <Button size="lg" loading={saving} onClick={() => void save()}>
                  Kaydet
                </Button>
              </SimpleGrid>
            </>
          )}
        </Stack>
      ) : null}
    </Drawer>
  );
}

function NewItemSheet({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  const [unit, setUnit] = useState('adet');
  const [place, setPlace] = useState('');
  const [initial, setInitial] = useState<string | number>('');
  const [card, setCard] = useState<StockCardHit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pick = (picked: StockCardHit | null) => {
    setCard(picked);
    if (picked) {
      setName(picked.name);
      setUnit(picked.unit || 'adet');
      if (picked.group) setGroup(picked.group);
    }
  };
  const close = () => {
    setCard(null);
    setName('');
    setGroup('');
    setUnit('adet');
    setPlace('');
    setInitial('');
    setError(null);
    onClose();
  };
  const save = async () => {
    if (!name.trim()) {
      setError('Malzeme adını girin.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const item = await createStockItem({
        name: name.trim(),
        stock_item: card ? card.id : null,
        group: group.trim(),
        unit: unit.trim() || 'adet',
        place: place.trim(),
        initial_quantity: initial === '' ? null : String(initial),
      });
      notify.success(`${item.name} eklendi`);
      void queryClient.invalidateQueries({ queryKey: stockKeys.all });
      close();
    } catch (err) {
      setError(errorText(err, 'Malzeme eklenemedi.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer
      opened={opened}
      onClose={close}
      position="bottom"
      title="Yeni Malzeme"
      classNames={{ content: classes.sheet }}
    >
      <Stack gap="sm" pb="md">
        <StockCodePicker value={card} onPick={pick} />
        <TextInput
          label="Malzeme adı"
          placeholder="Örn. M10x40 cıvata"
          size="md"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <SimpleGrid cols={2}>
          <TextInput
            label="Grup"
            size="md"
            value={group}
            onChange={(e) => setGroup(e.currentTarget.value)}
          />
          <TextInput
            label="Birim"
            size="md"
            value={unit}
            onChange={(e) => setUnit(e.currentTarget.value)}
          />
        </SimpleGrid>
        <TextInput
          label="Yeri"
          size="md"
          value={place}
          onChange={(e) => setPlace(e.currentTarget.value)}
        />
        <NumberInput
          label="Şu an elde olan"
          inputMode="decimal"
          min={0}
          decimalScale={3}
          decimalSeparator=","
          size="md"
          value={initial}
          onChange={setInitial}
        />
        {error ? (
          <Text c="red" size="sm">
            {error}
          </Text>
        ) : null}
        <Button size="lg" loading={saving} onClick={() => void save()}>
          Ekle
        </Button>
      </Stack>
    </Drawer>
  );
}

/** The Bakım page's Depo tab. */
export function StockTab() {
  const items = useQuery(stockItemsQueryOptions());
  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const visible = useMemo(
    () =>
      (items.data ?? [])
        .filter((it) => it.is_active)
        .filter((it) => onlyLow === 'all' || it.is_low || Number(it.quantity) < 0)
        .filter((it) => matchesSearch(it, search))
        .sort((a, b) => a.name.localeCompare(b.name, 'tr')),
    [items.data, search, onlyLow],
  );
  const selected = (items.data ?? []).find((it) => it.id === selectedId) ?? null;

  return (
    <Stack gap="sm">
      <TextInput
        placeholder="Malzeme ara: ad, grup, yer"
        aria-label="Malzeme ara"
        size="md"
        value={search}
        onChange={(e) => setSearch(e.currentTarget.value)}
      />
      <SegmentedControl
        value={onlyLow}
        onChange={setOnlyLow}
        data={[
          { value: 'all', label: 'Tümü' },
          { value: 'low', label: 'Azalanlar' },
        ]}
        aria-label="Malzeme filtresi"
      />
      {items.isError ? (
        <Text c="red" ta="center">
          {errorText(items.error, 'Malzemeler yüklenemedi.')}
        </Text>
      ) : null}
      {items.isSuccess && visible.length === 0 ? (
        <Text c="dimmed" ta="center" py="md">
          {search || onlyLow !== 'all' ? 'Malzeme bulunamadı.' : 'Henüz malzeme yok.'}
        </Text>
      ) : null}
      {visible.map((it) => (
        <UnstyledButton
          key={it.id}
          className={classes.machineRow}
          onClick={() => setSelectedId(it.id)}
          aria-label={it.name}
        >
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text fw={600} truncate>
                {it.name}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {[it.stock_item_code, it.group, it.place].filter(Boolean).join(' · ') || '—'}
              </Text>
            </Stack>
            <Group gap={6} wrap="nowrap">
              <QtyBadge item={it} />
              <Text
                fw={700}
                c={Number(it.quantity) < 0 ? 'red' : undefined}
                style={{ whiteSpace: 'nowrap' }}
              >
                {qty(it.quantity)} {it.unit}
              </Text>
            </Group>
          </Group>
        </UnstyledButton>
      ))}
      <Button variant="light" size="md" onClick={() => setAdding(true)}>
        Yeni Malzeme
      </Button>
      <ItemSheet item={selected} onClose={() => setSelectedId(null)} />
      <NewItemSheet opened={adding} onClose={() => setAdding(false)} />
    </Stack>
  );
}
