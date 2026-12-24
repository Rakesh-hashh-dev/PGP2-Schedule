import { Children, useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/** One place for Today's notices: the first is shown, the rest wait behind a
    "more" button. Each notice decides for itself whether it renders, so the
    count is read from the page rather than from the children passed in. */
export default function MobileV2Notices({ children }) {
  const listRef = useRef(null);
  const listId = useId();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const list = listRef.current;
    const read = () => setCount([...list.children].filter((slot) => slot.childElementCount > 0).length);
    read();
    const observer = new MutationObserver(read);
    observer.observe(list, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const extra = count - 1;
  return (
    <section className={`mobile-v2-notices${open ? " is-open" : ""}${count ? "" : " is-empty"}`} aria-label="Notices">
      <div ref={listRef} id={listId}>
        {Children.map(children, (child) => <div className="mobile-v2-notice">{child}</div>)}
      </div>
      {extra > 0 && (
        <button type="button" className="mobile-v2-notices-more" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((v) => !v)}>
          {open ? "Show less" : `${extra} more notice${extra === 1 ? "" : "s"}`}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
