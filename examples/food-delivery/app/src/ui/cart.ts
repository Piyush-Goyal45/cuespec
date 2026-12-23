// The customer's cart lives in this browser tab until checkout (so a declined card leaves it exactly as it was).

interface CartState {
  slug: string | null;
  items: { dishId: string; name: string; qty: number; price: number }[];
  note: string;
}

const KEY = 'forkful-cart';

function read(): CartState {
  const raw = sessionStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as CartState) : { slug: null, items: [], note: '' };
}

function write(c: CartState): void {
  sessionStorage.setItem(KEY, JSON.stringify(c));
}

export const cart = {
  state: read,
  slug: (): string | null => read().slug,
  count: (): number => read().items.reduce((n, i) => n + i.qty, 0),
  add(slug: string, dish: { id: string; name: string; price: number }): void {
    const c = read();
    if (c.slug !== slug) Object.assign(c, { slug, items: [], note: '' }); // one restaurant per cart
    const line = c.items.find((i) => i.dishId === dish.id);
    if (line) line.qty += 1;
    else c.items.push({ dishId: dish.id, name: dish.name, qty: 1, price: dish.price });
    write(c);
  },
  remove(dishId: string): void {
    const c = read();
    const line = c.items.find((i) => i.dishId === dishId);
    if (line) line.qty -= 1;
    c.items = c.items.filter((i) => i.qty > 0);
    write(c);
  },
  setNote(note: string): void {
    write({ ...read(), note });
  },
  clear(): void {
    sessionStorage.removeItem(KEY);
  },
};
