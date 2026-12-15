import { SegmentedControl, Stack } from '@mantine/core';
import { useSearchParams } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { FaultList } from './FaultList';
import { MaintenanceCreate } from './MaintenanceCreate';
import { StockTab } from './StockTab';

// Legacy maintenance/: three tabs in ?tab= (the URL is replaced, not pushed).
// The open-faults tab needs access_maintenance_list, as its URL always did;
// it is hidden from users without it instead of refusing them on reload.
// Depo (Bakım Deposu, the department's own stock) is for the same people.

type Tab = 'create-request' | 'fault-requests' | 'resolved-requests' | 'stock';

export function MaintenancePage() {
  const auth = useAuth();
  const [params, setParams] = useSearchParams();
  const canList = auth.can('access_maintenance_list');
  const requested = params.get('tab');
  const tab: Tab =
    requested === 'resolved-requests' ||
    ((requested === 'fault-requests' || requested === 'stock') && canList)
      ? requested
      : 'create-request';

  // Four tabs do not fit a phone with the long labels: the maintenance team
  // (who also get Depo) see them shortened.
  const tabs = canList
    ? [
        { value: 'create-request', label: 'Yeni' },
        { value: 'fault-requests', label: 'Açık' },
        { value: 'resolved-requests', label: 'Çözülen' },
        { value: 'stock', label: 'Depo' },
      ]
    : [
        { value: 'create-request', label: 'Yeni Talep' },
        { value: 'resolved-requests', label: 'Çözülen' },
      ];

  return (
    <Stack gap="md">
      <SegmentedControl
        data={tabs}
        value={tab}
        onChange={(value) => setParams({ tab: value }, { replace: true })}
        aria-label="Bakım sekmeleri"
      />
      {tab === 'create-request' ? <MaintenanceCreate /> : null}
      {tab === 'fault-requests' ? <FaultList unresolved /> : null}
      {tab === 'resolved-requests' ? <FaultList unresolved={false} /> : null}
      {tab === 'stock' ? <StockTab /> : null}
    </Stack>
  );
}
