import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowLeftRight, ArrowUp, GripVertical, X } from 'lucide-react';
import { formatCredits, officialCourseCode, termDisplayLabel, termKey } from '../lib/bidflowPlan.js';

function SortablePlanRow({ id, index, list, total, course, onMove, onMoveToList, onRemove }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 4 : undefined,
  };
  const code = officialCourseCode(course.code);
  const label = (code || course.name) + ' · ' + termDisplayLabel(course.term);
  const otherList = list === 'primary' ? 'backup' : 'primary';
  const otherLabel = list === 'primary' ? 'Backup' : 'Primary';

  return (
    <li ref={setNodeRef} style={style} data-dragging={isDragging || undefined}>
      {total > 1 && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="bf-drag-handle"
          aria-label={'Drag to reorder ' + label}
          title="Drag to reorder"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={15} aria-hidden="true" />
        </button>
      )}
      <span className="bf-rank" aria-hidden="true">{index + 1}</span>
      <div className="bf-plan-item-info">
        <div className="bf-plan-item-head">
          {code && <span className="bf-course-code">{code}</span>}
          <strong>{course.name}</strong>
          <span className="bf-course-credit">{formatCredits(course.credits)} cr</span>
        </div>
        <div className="bf-plan-item-meta">
          <span className="bf-review-term" data-term={termKey(course.term)}>{termDisplayLabel(course.term)}</span>
          {course.area && (
            <span className="bf-course-area" data-area={course.area}>
              Area <strong>{course.area}</strong>
            </span>
          )}
          {course.faculty && <span className="bf-plan-faculty">{course.faculty}</span>}
          {course.facultyType && (
            <span
              className="bf-faculty-type"
              data-faculty-type={course.facultyType}
              data-area={course.facultyType === 'Internal' ? course.area : undefined}
            >
              {course.facultyType}
            </span>
          )}
        </div>
      </div>
      <div className="bf-rank-actions">
        <button
          type="button"
          className="bf-quiet bf-move-list"
          aria-label={'Move ' + label + ' to ' + otherLabel.toLowerCase()}
          title={'Move to ' + otherLabel.toLowerCase()}
          onClick={() => onMoveToList(id, otherList)}
        >
          <ArrowLeftRight size={13} aria-hidden="true" />
          <span>{otherLabel}</span>
        </button>
        {total > 1 && (
          <>
            <button
              type="button"
              className="bf-icon"
              disabled={index === 0}
              aria-label={'Move ' + label + ' up'}
              title="Move up"
              onClick={() => onMove(index, -1)}
            >
              <ArrowUp size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="bf-icon"
              disabled={index === total - 1}
              aria-label={'Move ' + label + ' down'}
              title="Move down"
              onClick={() => onMove(index, 1)}
            >
              <ArrowDown size={15} aria-hidden="true" />
            </button>
          </>
        )}
        <button
          type="button"
          className="bf-icon bf-remove-pick"
          aria-label={'Remove ' + label}
          title="Remove"
          onClick={() => onRemove(id, list)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

export default function BidFlowPlanList({ list, title, ids, courseMap, onMove, onReorder, onMoveToList, onRemove, onBrowse }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const totalCredits = ids.reduce((sum, id) => sum + (Number(courseMap[id]?.credits) || 0), 0);

  function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    onReorder(list, arrayMove(ids, oldIndex, newIndex));
  }

  return (
    <section data-kind={list}>
      <h3>
        {title}
        <span className="bf-plan-head-meta">
          <span className="bf-plan-head-count">{ids.length} {ids.length === 1 ? 'pick' : 'picks'}</span>
          {ids.length > 0 && <span className="bf-plan-head-credits">{formatCredits(totalCredits)} cr</span>}
        </span>
      </h3>
      {ids.length ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol>
              {ids.map((id, index) => (
                <SortablePlanRow
                  key={id}
                  id={id}
                  index={index}
                  list={list}
                  total={ids.length}
                  course={courseMap[id]}
                  onMove={(fromIndex, offset) => onMove(ids, list, fromIndex, offset)}
                  onMoveToList={onMoveToList}
                  onRemove={onRemove}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      ) : (
        <div className="bf-empty">
          <p>No {list} choices yet.</p>
          <button type="button" className="bf-quiet" onClick={onBrowse}>Browse electives</button>
        </div>
      )}
    </section>
  );
}
