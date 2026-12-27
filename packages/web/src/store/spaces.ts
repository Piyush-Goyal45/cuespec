import { create } from 'zustand';
import { HOSTED } from '../lib/api';
import * as hosted from '../lib/hosted';
import type { MySet, NewFlows } from '../lib/hosted';
import { useCompareStore } from './compareStore';
import { hasUnsaved, useGraphStore } from './graphStore';

/**
 * Which flows are open on the hosted canvas: the tutorial, the example, or the visitor's own. Each is kept apart (hosted.ts),
 * and everything saves by itself, so that closing or reloading the page loses nothing.
 */
export type Dialog = 'welcome' | 'small' | 'new' | 'ai' | 'version' | 'rename' | 'delete' | 'fresh' | null;

const OPEN = 'cuespec.open';
const SAVE_AFTER_MS = 600;

const remember = (id: string) => {
  try {
    localStorage.setItem(OPEN, id);
  } catch {
    // then the example opens next time
  }
};
const lastOpen = (): string | null => {
  try {
    return localStorage.getItem(OPEN);
  } catch {
    return null;
  }
};

interface Spaces {
  /** 'tour', 'example' or 'my-…'. */
  current: string;
  mine: MySet[];
  /** False = this browser stores nothing: what is not downloaded is gone when the page closes. */
  kept: boolean;
  /** My flows have changes that were never downloaded. */
  toDownload: boolean;
  /** Something was edited since the page opened. */
  edited: boolean;
  dialog: Dialog;

  /** Opens what was open last time. Returns true on the very first visit. */
  begin: () => Promise<boolean>;
  open: (id: string) => Promise<void>;
  create: (flows: NewFlows, fromFile?: boolean) => Promise<void>;
  openFile: (file: File) => Promise<void>;
  download: () => Promise<void>;
  rename: (name: string) => Promise<void>;
  /** Delete my open flows, or put the example back as it was. */
  remove: () => Promise<void>;
  keepVersion: (name: string) => Promise<void>;
  ask: (dialog: Dialog) => void;
}

export const isMine = (id: string) => id.startsWith('my-');

const say = (error: unknown) => useGraphStore.setState({ error: error instanceof Error ? error.message : String(error) });

export const useSpaces = create<Spaces>((set, get) => {
  /** Everything typed so far is kept before we look at something else. */
  async function settle(): Promise<void> {
    clearTimeout(timer);
    for (let i = 0; useGraphStore.getState().saving && i < 100; i += 1) await new Promise((go) => setTimeout(go, 20));
    if (hasUnsaved(useGraphStore.getState())) await useGraphStore.getState().save(false, true);
  }
  async function news(): Promise<void> {
    const { current } = get();
    const [mine, toDownload] = await Promise.all([hosted.listMine(), hosted.needsDownload(current).catch(() => false)]);
    if (current === get().current) set({ mine, toDownload });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const saveNow = async (): Promise<void> => {
    const s = useGraphStore.getState();
    if (s.saving) return later();
    if (!hasUnsaved(s) || s.conflict) return;
    await s.save(false, true);
    await news().catch(() => undefined);
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void saveNow(), SAVE_AFTER_MS);
  };
  if (HOSTED) {
    useGraphStore.subscribe((now, before) => {
      if ((now.content === before.content && now.places === before.places) || now.content === null || before.content === null) return;
      if (hasUnsaved(now)) {
        set({ edited: true });
        later();
      } else if (now.places !== before.places) setTimeout(() => void news().catch(() => undefined), 300);
    });
    // the page goes to the back or closes: don't wait
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void saveNow());
    window.addEventListener('pagehide', () => void saveNow());
  }

  return {
    current: 'example',
    mine: [],
    kept: true,
    toDownload: false,
    edited: false,
    dialog: null,

    begin: async () => {
      const [kept, mine] = await Promise.all([hosted.isKept(), hosted.listMine().catch(() => [])]);
      const last = lastOpen();
      const first = last === null && mine.length === 0;
      set({ kept, mine });
      await get().open(last && (last === 'example' || mine.some((m) => m.id === last)) ? last : (mine[0]?.id ?? 'example'));
      return first;
    },
    open: async (id) => {
      await settle();
      if (useGraphStore.getState().conflict) return; // the person has to choose first
      if (useCompareStore.getState().open) useCompareStore.getState().close();
      hosted.openSet(id);
      set({ current: id, dialog: null, toDownload: false, edited: false });
      if (id !== 'tour') remember(id);
      useGraphStore.getState().reset();
      await useGraphStore.getState().init();
      await news().catch(say);
    },
    create: async (flows, fromFile = false) => {
      const id = await hosted.createMine(flows, fromFile);
      // ask the browser not to tidy these away by itself
      void navigator.storage?.persist?.().catch(() => undefined);
      await get().open(id);
    },
    openFile: async (file) => {
      try {
        await get().create(hosted.parseFlows(await file.text()), true);
        useGraphStore.setState({ notice: `Opened "${file.name}" as its own set. Your other flows are untouched.` });
      } catch (error: unknown) {
        useGraphStore.setState({ error: `"${file.name}" was not opened. ${error instanceof Error ? error.message : String(error)}` });
      }
    },
    download: async () => {
      try {
        await settle();
        const { name, text } = await hosted.toFile();
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const link = Object.assign(document.createElement('a'), { href: url, download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        await news();
      } catch (error: unknown) {
        say(error);
      }
    },
    rename: async (name) => {
      await settle();
      await hosted.renameSet(get().current, name);
      await get().open(get().current);
    },
    remove: async () => {
      const { current } = get();
      clearTimeout(timer);
      useGraphStore.getState().reset(); // nothing may be saved any more
      await hosted.removeSet(current);
      const mine = await hosted.listMine();
      await get().open(isMine(current) ? (mine[0]?.id ?? 'example') : 'example');
    },
    keepVersion: async (name) => {
      await settle();
      const id = await hosted.keepVersion(name);
      await news();
      if (useCompareStore.getState().open) await useCompareStore.getState().reload(`kept:${id}`);
      else useGraphStore.setState({ notice: `Version "${name}" is kept. Change your flows, then press Compare to see what is different.` });
    },
    ask: (dialog) => set({ dialog }),
  };
});
