import {
  Badge,
  Button,
  Group,
  Loader,
  NativeSelect,
  Paper,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronUp,
  IconClipboardList,
  IconPlus,
  IconRefresh,
} from '@tabler/icons-react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  myRequestKeys,
  myRequestsQueryOptions,
  PRIORITY_OPTIONS,
  requestDetailQueryOptions,
  STATUS_OPTIONS,
  type DepartmentRequest,
  type PurchaseProgressLine,
} from '@/api/departmentRequests';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import classes from './DepartmentRequests.module.css';

// Legacy department-requests/list.js: the user's own requests as cards.

const STATUS_COLOR: Record<string, string> = {
  draft: 'gray',
  submitted: 'yellow',
  approved: 'green',
  rejected: 'red',
  transferred: 'blue',
  cancelled: 'gray',
};

// A transferred request says where it stands in purchasing (purchase_progress).
const STAGE_COLOR: Record<string, string> = {
  planning: 'gray',
  to_buy: 'blue',
  approval: 'yellow',
  in_pr: 'yellow',
  proforma: 'orange',
  ordered: 'grape',
  partially_received: 'green',
  received: 'green',
  from_stock: 'green',
  closed: 'gray',
  cancelled: 'red',
};

const PRIORITY_COLOR: Record<string, string> = {
  normal: 'gray',
  urgent: 'orange',
  critical: 'red',
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={500}>
        {value}
      </Text>
    </div>
  );
}

function lineQuantity(line: PurchaseProgressLine): string {
  if (line.quantity === null || line.quantity === undefined || line.quantity === '') return '';
  const quantity = formatNumber(line.quantity, { maximumFractionDigits: 3 });
  return [quantity, line.item_unit].filter(Boolean).join(' ');
}

/** The request's lines with where each stands; asked for when the card is opened. */
function RequestLines({ requestId }: { requestId: number }) {
  const detail = useQuery(requestDetailQueryOptions(requestId));
  if (detail.isPending) {
    return (
      <Group gap="xs" mt="sm">
        <Loader size="xs" />
        <Text size="sm" c="dimmed">
          Kalemler yükleniyor...
        </Text>
      </Group>
    );
  }
  const lines = detail.data?.purchase_progress?.lines ?? [];
  if (detail.isError || lines.length === 0) {
    return (
      <Text size="sm" c="dimmed" mt="sm">
        {detail.isError ? 'Kalemler yüklenemedi. Lütfen tekrar deneyin.' : 'Kalem bulunamadı.'}
      </Text>
    );
  }
  return (
    <Stack gap={0} mt="sm" className={classes.lines}>
      {lines.map((line) => {
        const order = [
          line.purchase_request_number ? `Talep ${line.purchase_request_number}` : null,
          line.order_no ? `Sipariş ${line.order_no}` : null,
          line.ordered_at ? `Sipariş tarihi ${formatDate(line.ordered_at)}` : null,
          line.expected_delivery ? `Tahmini teslim ${formatDate(line.expected_delivery)}` : null,
        ].filter(Boolean);
        return (
          <div key={line.id} className={classes.line} data-line-id={line.id}>
            <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
              <Text size="sm" fw={500} className={classes.description}>
                {line.item_description || line.item_name || '-'}
              </Text>
              <Badge
                color={STAGE_COLOR[line.stage] ?? 'blue'}
                variant="light"
                className={classes.stage}
              >
                {line.stage_label}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed">
              {[lineQuantity(line), ...order].filter(Boolean).join(' · ')}
            </Text>
          </div>
        );
      })}
    </Stack>
  );
}

function RequestCard({ request }: { request: DepartmentRequest }) {
  const [open, setOpen] = useState(false);
  const priority =
    PRIORITY_OPTIONS.find((p) => p.value === request.priority) ?? PRIORITY_OPTIONS[0]!;
  const statusLabel =
    request.status_label ?? STATUS_OPTIONS.find((s) => s.value === request.status)?.label;
  // The stage is the least advanced line's; "1/3" when the lines differ.
  const progress = request.status === 'transferred' ? request.purchase_progress : null;
  const here = progress?.counts.find((c) => c.stage === progress.stage)?.count ?? 0;
  const others = progress?.mixed ? progress.counts.filter((c) => c.stage !== progress.stage) : [];
  const itemsCount = request.items?.length ?? request.items_count ?? 0;
  return (
    <Paper withBorder p="md" className={classes.card} data-request-id={request.id}>
      <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
        <Text ff="monospace" fw={600} size="sm">
          #{request.request_number}
        </Text>
        {progress ? (
          <Badge
            color={STAGE_COLOR[progress.stage] ?? 'blue'}
            variant="light"
            className={classes.stage}
          >
            {progress.mixed ? `${progress.label} (${here}/${progress.total})` : progress.label}
          </Badge>
        ) : (
          <Badge color={STATUS_COLOR[request.status] ?? 'gray'} variant="light">
            {statusLabel}
          </Badge>
        )}
      </Group>
      {others.length > 0 ? (
        <Text size="xs" c="dimmed" ta="right" mt={2}>
          {others.map((c) => `${c.count} ${c.label}`).join(' · ')}
        </Text>
      ) : null}
      <Text fw={600} fz="lg" mt={4}>
        {request.title || 'Başlıksız Talep'}
      </Text>
      <div className={classes.fields}>
        <Field
          label="Talep Eden"
          value={request.requestor_full_name || request.requestor_username || '-'}
        />
        <Field label="Departman" value={request.department || '-'} />
        <Field label="İhtiyaç Tarihi" value={formatDate(request.needed_date) || '-'} />
        <Field label="Oluşturulma" value={formatDateTime(request.created_at) || '-'} />
        {itemsCount > 0 ? <Field label="Ürün Sayısı" value={`${itemsCount} ürün`} /> : null}
      </div>
      {request.description ? (
        <Text size="sm" c="dimmed" mt="sm" className={classes.description}>
          {request.description}
        </Text>
      ) : null}
      <Group mt="sm" gap="xs" justify="space-between">
        <Badge color={PRIORITY_COLOR[priority.value]} variant="outline">
          {priority.label}
        </Badge>
        {progress ? (
          <Button
            variant="subtle"
            size="compact-sm"
            aria-expanded={open}
            rightSection={open ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Kalemleri gizle' : 'Kalemleri göster'}
          </Button>
        ) : null}
      </Group>
      {progress && open ? <RequestLines requestId={request.id} /> : null}
    </Paper>
  );
}

export function RequestsListPage() {
  const queryClient = useQueryClient();
  const requests = useInfiniteQuery(myRequestsQueryOptions());
  const [status, setStatus] = useState('');
  // Yenile also reads the opened cards' lines again, so a card and its lines agree.
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: myRequestKeys.details });
    void requests.refetch();
  };
  const all = requests.data?.pages.flatMap((page) => page.results) ?? [];
  const shown = status ? all.filter((r) => r.status === status) : all;

  return (
    <Stack gap="md">
      <Group gap="sm" wrap="nowrap">
        <Button
          component={Link}
          to="/department-requests/create/"
          leftSection={<IconPlus size={20} />}
          flex={1}
        >
          Yeni Talep
        </Button>
        <Button
          variant="default"
          px="md"
          aria-label="Yenile"
          onClick={refresh}
          loading={requests.isRefetching}
        >
          <IconRefresh size={22} />
        </Button>
      </Group>

      <NativeSelect
        label="Durum"
        data={STATUS_OPTIONS}
        value={status}
        onChange={(event) => setStatus(event.currentTarget.value)}
      />

      {requests.isPending ? (
        <Stack align="center" py="xl" gap="xs">
          <Loader />
          <Text c="dimmed">Talepler yükleniyor...</Text>
        </Stack>
      ) : requests.isError ? (
        <Paper withBorder p="lg">
          <Stack align="center" ta="center" gap="xs">
            <IconAlertTriangle size={40} color="var(--gk-danger)" />
            <Text fw={600}>Hata Oluştu</Text>
            <Text size="sm" c="dimmed">
              Talepler yüklenirken bir hata oluştu. Lütfen tekrar deneyin.
            </Text>
            <Button variant="light" onClick={() => void requests.refetch()}>
              Yenile
            </Button>
          </Stack>
        </Paper>
      ) : shown.length === 0 ? (
        <Paper withBorder p="lg">
          <Stack align="center" ta="center" gap="xs">
            <ThemeIcon size={56} radius="xl" variant="light">
              <IconClipboardList size={30} />
            </ThemeIcon>
            <Text fw={600}>Talep Bulunamadı</Text>
            <Text size="sm" c="dimmed">
              {all.length === 0
                ? 'Henüz hiç departman talebi oluşturulmamış.'
                : 'Seçili filtrelerle eşleşen talep bulunamadı.'}
            </Text>
          </Stack>
        </Paper>
      ) : (
        shown.map((request) => <RequestCard key={request.id} request={request} />)
      )}

      {requests.hasNextPage ? (
        <Button
          variant="light"
          onClick={() => void requests.fetchNextPage()}
          loading={requests.isFetchingNextPage}
        >
          Daha fazla
        </Button>
      ) : null}
    </Stack>
  );
}
