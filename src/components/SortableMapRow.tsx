import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SortableMapRow({ id, position, disabled, children }: {
  id: string;
  position: number;
  disabled: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return <tr ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "relative z-10 bg-accent shadow-md" : undefined}>
    {children(disabled ? null : <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 touch-none cursor-grab active:cursor-grabbing" title="Arrastar linha" aria-label={`Arrastar linha ${position}`} {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></Button>)}
  </tr>;
}