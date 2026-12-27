import { create } from 'zustand';
import { HOSTED } from '../lib/api';
import { readFlows, writeFlows } from '../lib/flowsFile';
import * as hosted from '../lib/hosted';
import type { SetId } from '../lib/hosted';
import { rightNow, useCompareStore } from './compareStore';
import { hasUnsaved, useGraphStore } from './graphStore';

/**
 * Whole sets of flows: download and upload (everywhere), and which set is open (on the website only: the example, a tutorial's
 * copy of it, or a file somebody uploaded to look at). On the website everything a visitor tries is kept by itself.
 */
export type Dialog = 'get' | 'done' | 'done-full' | 'small' | 'replace' | null;

const OPEN = 'cuespec.open';
const SAVE_AFTER_MS = 600;

const stored = (value?: string): string | null => {
  try {
    if (value !== undefined) localStorage.setItem(OPEN, value);
    return localStorage.getItem(OPEN);
  } catch {
    return null; // then the example opens
  }
};

interface Spaces {
  current: SetId;
  /** False = this browser stores nothing: what was tried is gone when the page closes. */
  kept: boolean;
  /** Something was changed since the page opened. */
  edited: boolean;
  /** The example is not as it came. */
  changed: boolean;
  dialog: Dialog;
  /** A file that waits for a yes, because it takes the place of an earlier one. */
  waiting: File | null;

  /** Opens what was open last time. Returns true on the very first visit. */
  begin: () => Promise<boolean>;
  open: (id: SetId) => Promise<void>;
  download: () => Promise<void>;
  upload: (file: File, sure?: boolean) => Promise<void>;
  /** The example as it came. */
  startOver: () => Promise<void>;
  ask: (dialog: Dialog) => void;
}

export const useSpaces = create<Spaces>((set, get) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Everything typed so far is kept before we look at something else. */
  async function settle(): Promise<void> {
    clearTimeout(timer);
    for (let i = 0; useGraphStore.getState().saving && i < 100; i += 1) await new Promise((go) => setTimeout(go, 20));
    if (hasUnsaved(useGraphStore.getState())) await useGraphStore.getState().save(false, true);
  }
  const saveNow = async (): Promise<void> => {
    const s = useGraphStore.getState();
    if (s.saving) return later();
    if (hasUnsaved(s) && !s.conflict) await s.save(false, true);
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
  };
  if (HOSTED) {
    useGraphStore.subscribe((now, before) => {
      if (now.content === before.content || now.content === null || before.content === null || !hasUnsaved(now)) return;
      set({ edited: true, changed: true });
      later();
    });
    // the page goes to the back or closes: don't wait
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void saveNow());
    window.addEventListener('pagehide', () => void saveNow());
  }

  return {
    current: 'example',
    kept: true,
    edited: false,
    changed: false,
    dialog: null,
    waiting: null,

    begin: async () => {
      const last = stored();
      set({ kept: await hosted.isKept() });
      await get().open(last === 'upload' && (await hosted.hasUpload()) ? 'upload' : 'example');
      return last === null;
    },
    open: async (id) => {
      await settle();
      if (useGraphStore.getState().conflict) return; // the person has to choose first
      if (useCompareStore.getState().open) useCompareStore.getState().close();
      hosted.openSet(id);
      if (id !== 'tour') stored(id);
      set({ current: id, dialog: null, edited: false, changed: id === 'example' && (await hosted.isChanged()) });
      useGraphStore.getState().reset();
      await useGraphStore.getState().init();
    },
    download: async () => {
      try {
        const { content, places } = useGraphStore.getState();
        if (!content) return;
        const { graphs } = await rightNow(); // with what is not saved yet, and with the maps that were not opened yet
        const { name, text } = writeFlows({ manifest: content.manifest, graphs, links: content.links, places });
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        Object.assign(document.createElement('a'), { href: url, download: name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (error: unknown) {
        useGraphStore.setState({ error: `Not downloaded. ${error instanceof Error ? error.message : String(error)}` });
      }
    },
    upload: async (file, sure = false) => {
      try {
        const flows = readFlows(await file.text());
        if (useCompareStore.getState().open) useCompareStore.getState().close();
        if (!HOSTED) return await useGraphStore.getState().addFlows(flows, `"${file.name}"`);
        if (!sure && (await hosted.hasUpload())) return set({ waiting: file, dialog: 'replace' });
        await settle();
        await hosted.putUpload(flows);
        set({ waiting: null });
        useGraphStore.getState().reset();
        await get().open('upload');
      } catch (error: unknown) {
        set({ waiting: null, dialog: null });
        useGraphStore.setState({ error: `"${file.name}" can't be opened: ${error instanceof Error ? error.message : String(error)}.` });
      }
    },
    startOver: async () => {
      clearTimeout(timer);
      useGraphStore.getState().reset(); // nothing may be saved any more
      await hosted.removeSet('example');
      await get().open('example');
    },
    ask: (dialog) => set({ dialog, ...(dialog === null ? { waiting: null } : {}) }),
  };
});
