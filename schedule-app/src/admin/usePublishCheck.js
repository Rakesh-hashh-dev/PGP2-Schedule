import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { domainPayload } from '../lib/adminPublication.js';
import { canonicalJson } from '../lib/adminPublicationDomains.js';

const wait = ms => new Promise(done => setTimeout(done, ms));

// After publishing, reads the settings the way the student app does and compares
// them with what was published.
export function usePublishCheck() {
  const [check, setCheck] = useState(null);
  const latest = useRef(0);
  const run = useCallback(async (domain, payload) => {
    // Only the newest check may report.
    const id = ++latest.current;
    setCheck({ state: 'checking', domain, payload });
    const wanted = canonicalJson(domainPayload(domain, payload.flags, payload.announcement));
    for (const delay of [0, 2000, 4000]) {
      await wait(delay);
      const { data, error } = await supabase.from('system_config').select('flags,announcement').eq('id', 'global').maybeSingle();
      if (id !== latest.current) return;
      if (!error && data && canonicalJson(domainPayload(domain, data.flags, data.announcement)) === wanted) {
        setCheck({ state: 'live', domain, payload });
        return;
      }
    }
    setCheck({ state: 'failed', domain, payload });
  }, []);
  useEffect(() => {
    if (check?.state !== 'live') return undefined;
    const timer = setTimeout(() => setCheck(null), 12_000);
    return () => clearTimeout(timer);
  }, [check]);
  return { check, run, again: () => run(check.domain, check.payload), close: () => setCheck(null) };
}
