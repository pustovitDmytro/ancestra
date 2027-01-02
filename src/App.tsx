import { AppShell } from '@/components/layout/AppShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PersistenceBanner } from '@/components/status/PersistenceBanner';
import { Header } from '@/components/layout/Header';
import { Toolbar } from '@/components/toolbar/Toolbar';
import { FamilyTreeCanvas } from '@/components/tree/FamilyTreeCanvas';
import { PeopleCatalog } from '@/components/people/PeopleCatalog';
import { FamilyEventsTimeline } from '@/components/events/FamilyEventsTimeline';
import { TreeMapView } from '@/components/map/TreeMapView';
import { PersonPanel } from '@/components/person/PersonPanel';
import { EmptyState } from '@/components/empty/EmptyState';
import { TreeStats } from '@/components/stats/TreeStats';
import { usePersistence } from '@/hooks/usePersistence';
import { useTheme } from '@/hooks/useTheme';
import { isTreeEmpty } from '@/lib/treeOps';
import { useTreeStore } from '@/store/treeStore';

export default function App() {
  const hydrated = useTreeStore((s) => s.hydrated);
  const tree = useTreeStore((s) => s.tree);
  const view = useTreeStore((s) => s.view);
  const selectedId = useTreeStore((s) => s.selectedId);
  const selectPerson = useTreeStore((s) => s.selectPerson);

  usePersistence();
  const [theme, setTheme] = useTheme();

  const empty = isTreeEmpty(tree);

  return (
    <AppShell>
      <Header theme={theme} setTheme={setTheme} />
      <PersistenceBanner />
      <ErrorBoundary>
        <Toolbar />
        {!hydrated ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">
            Loading your tree…
          </div>
        ) : empty ? (
          <EmptyState />
        ) : view === 'people' ? (
          <PeopleCatalog />
        ) : view === 'events' ? (
          <FamilyEventsTimeline />
        ) : view === 'map' ? (
          <TreeMapView />
        ) : (
          <div className="flex flex-1 flex-col lg:flex-row min-h-0">
            <main className="flex flex-1 flex-col min-h-0 p-4 md:p-6 min-w-0">
              <div className="mb-3 lg:hidden">
                <TreeStats compact />
              </div>
              <div className="flex-1 min-h-[min(70vh,720px)] min-w-0">
                <FamilyTreeCanvas treeTheme={theme} />
              </div>
              <p className="mt-3 text-xs text-ink-muted text-center lg:text-left">
                Gold arrows: parent → child · Dashed: partners · Scroll to zoom · Drag to pan
              </p>
            </main>
            <PersonPanel personId={selectedId} onClose={() => selectPerson(null)} />
          </div>
        )}
      </ErrorBoundary>
    </AppShell>
  );
}
