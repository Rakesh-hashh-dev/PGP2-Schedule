import { ClipboardCheck } from "lucide-react";

export default function BulkMarkUndo({ bulk }) {
  if (!bulk.last) return null;
  return (
    <div className="v2-bulk-undo" role="status">
      <ClipboardCheck size={16} aria-hidden="true" />
      <span>{bulk.last.length} classes marked present</span>
      <button type="button" onClick={bulk.undo}>Undo</button>
    </div>
  );
}
