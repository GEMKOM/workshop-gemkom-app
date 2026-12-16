import { Button, Group, Loader, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { searchStockCards, type StockCardHit } from '@/api/maintenanceStock';
import classes from './Maintenance.module.css';

const SHOWN = 8;

/**
 * Stok kodu (optional) on the phone: type a few letters, tap a card. Picking
 * one links the new item to it for reference and fills its name, unit and
 * group; a card another item already uses cannot be picked.
 */
export function StockCodePicker({
  value,
  onPick,
}: {
  value: StockCardHit | null;
  onPick: (card: StockCardHit | null) => void;
}) {
  const [term, setTerm] = useState('');
  const [debounced] = useDebouncedValue(term.trim(), 300);
  const enabled = debounced.length >= 2;
  const results = useQuery({
    queryKey: ['maintenance-stock', 'stock-card-search', debounced],
    queryFn: ({ signal }) => searchStockCards(debounced, signal),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  if (value) {
    return (
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Stok kodu
        </Text>
        <div className={classes.machineRow}>
          <Group justify="space-between" wrap="nowrap">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text size="sm" fw={600} ff="monospace" truncate>
                {value.code}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {value.name}
              </Text>
            </Stack>
            <Button variant="subtle" color="red" size="compact-sm" onClick={() => onPick(null)}>
              Kaldır
            </Button>
          </Group>
        </div>
      </Stack>
    );
  }

  const cards = enabled ? (results.data ?? []).slice(0, SHOWN) : [];
  return (
    <Stack gap={6}>
      <TextInput
        label="Stok kodu (isteğe bağlı)"
        description="Seçilirse ad, birim ve grup gelir; yalnız referanstır."
        placeholder="Kod veya ad: civata m10x40"
        size="md"
        value={term}
        onChange={(e) => setTerm(e.currentTarget.value)}
        rightSection={results.isFetching ? <Loader size="xs" /> : undefined}
      />
      {enabled && results.isSuccess && cards.length === 0 && !results.isFetching ? (
        <Text size="sm" c="dimmed">
          Stok kodu bulunamadı; adı elle yazabilirsiniz.
        </Text>
      ) : null}
      {cards.map((card) => {
        const taken = card.maintenance_item;
        return (
          <UnstyledButton
            key={card.id}
            className={classes.machineRow}
            disabled={Boolean(taken)}
            aria-label={`${card.code} ${card.name}`}
            onClick={() => {
              onPick(card);
              setTerm('');
            }}
            style={taken ? { opacity: 0.55 } : undefined}
          >
            <Text size="sm" fw={600} ff="monospace" truncate>
              {card.code}
              {card.is_active ? '' : ' (Pasif)'}
            </Text>
            <Text size="xs" truncate>
              {card.name} · {card.unit}
            </Text>
            {taken ? (
              <Text size="xs" c="dimmed" truncate>
                Zaten bağlı: {taken.name}
              </Text>
            ) : null}
          </UnstyledButton>
        );
      })}
    </Stack>
  );
}
