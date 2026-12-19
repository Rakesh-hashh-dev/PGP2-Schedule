import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { readStudentAllocation, storeStudentAllocation } from "../lib/studentAllocation.js";

export function useStudentAllocation(userId, termStart, feedVersion, offline, expectedVersion) {
  const [result, setResult] = useState(null);
  const request = useRef(null);
  const cached = useMemo(() => readStudentAllocation(userId, termStart), [userId, termStart]);

  const retry = useCallback(async () => {
    if (!userId || !termStart || offline) return { allocation: readStudentAllocation(userId, termStart)?.allocation, status: offline ? 'offline' : 'unavailable' };
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    let value = null;
    let failure = 'unavailable';
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]);
      const { data, error } = await supabase.functions.invoke("student-allocation", { body: { termStart }, signal });
      if (!controller.signal.aborted && !error) value = storeStudentAllocation(userId, termStart, data);
      if (error?.context?.status === 401 || error?.context?.status === 403) failure = 'unauthenticated';
    } catch {
      // The previous allocation can still be used for the same account and term.
    }
    if (controller.signal.aborted) return { allocation: null, status: 'cancelled' };
    const remembered = value || readStudentAllocation(userId, termStart);
    setResult(previous => ({
      userId, termStart, feedVersion, fresh: Boolean(value),
      value: remembered || (previous?.userId === userId && previous.termStart === termStart ? previous.value : null),
    }));
    return { allocation: remembered?.allocation, status: value ? 'verified' : failure };
  }, [userId, termStart, feedVersion, offline]);

  useEffect(() => {
    const timer = setTimeout(retry, 0);
    return () => { clearTimeout(timer); request.current?.abort(); };
  }, [retry]);
  const ownResult = result && result.userId === userId && result.termStart === termStart ? result : null;
  const finished = Boolean(ownResult && ownResult.feedVersion === feedVersion);
  const value = ownResult?.value || cached;
  const verified = !offline && finished && ownResult.fresh
    && (expectedVersion === undefined || ownResult.value.sourceVersion === expectedVersion);
  return {
    allocation: value?.allocation ?? null,
    clashFlags: value?.clashFlags ?? [],
    status: verified ? "verified" : value ? "saved" : offline ? "offline" : finished ? "unavailable" : "checking",
    retry,
  };
}
