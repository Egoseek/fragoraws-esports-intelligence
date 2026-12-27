import type { Query, QueryClient } from "@tanstack/react-query";
import { isUnreachable } from "./api";

/** The app looks this often whether the data service is back. */
const EVERY = 3_000;

const MISSING = { type: "active", predicate: (query: Query) => isUnreachable(query.state.error) } as const;

/**
 * While the data service does not answer, `look` asks again and again whether it is back. Then everything that is
 * missing on the page is loaded, without a click on every "Retry", and the sign in the filter strip is right again.
 * Returns a function that ends the watch.
 */
export function watchForReturn(client: QueryClient, look: () => Promise<unknown>, every = EVERY): () => void {
  const cache = client.getQueryCache();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let over = false;

  const plan = () => {
    if (!over && timer === undefined && cache.findAll(MISSING).length) timer = setTimeout(ask, every);
  };
  const ask = async () => {
    const back = await look().then(
      () => true,
      () => false,
    );
    timer = undefined;
    if (over) return;
    if (back) await client.refetchQueries(MISSING);
    plan();
  };
  const leave = cache.subscribe((event) => {
    if (event.type === "updated" && event.action.type === "error") plan();
  });
  plan();
  return () => {
    over = true;
    clearTimeout(timer);
    leave();
  };
}
