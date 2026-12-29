import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import { logBuildInfo } from '@/lib/buildInfo';
import { loadTree } from '@/db';
import { ensureTreeEvents } from '@/lib/familyEvents';
import { normalizeTree } from '@/lib/treeValidation';
import { STAND } from '@/lib/stand';
import { useTreeStore } from '@/store/treeStore';
import App from './App';
import './index.css';

if (STAND) document.title = `[${STAND}] Ancestra`;

logBuildInfo();

async function bootstrap() {
  const store = useTreeStore.getState();
  try {
    const data = await loadTree();
    if (data) {
      const { tree, removed } = normalizeTree(data);
      store.hydrateTree(ensureTreeEvents(tree));
      if (removed > 0) {
        console.warn(`Removed ${removed} broken records from the saved tree`);
        store.setPersistence(
          'ok',
          `${removed} broken links or records were removed from your saved tree.`
        );
      }
    }
  } catch (err) {
    console.error(err);
    // Saving an empty tree now would overwrite the stored one.
    store.setPersistence(
      'disabled',
      "Couldn't load your saved tree. Changes won't be saved until you reload the page."
    );
  }
  store.setHydrated(true);
}

void bootstrap().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
