"use client";
import {
  Children,
  Fragment,
  isValidElement,
  useRef,
  useState,
  type ReactNode,
  type ReactElement,
} from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "./dropdown-menu";

function items(children: ReactNode): ReactElement<{ disabled?: boolean }>[] {
  return Children.toArray(children).flatMap((child) =>
    !isValidElement(child)
      ? []
      : child.type === Fragment
        ? items((child.props as { children: ReactNode }).children)
        : [child as ReactElement<{ disabled?: boolean }>],
  );
}
export function ActionMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon"
          aria-label={label}
          title={label}
        >
          <MoreHorizontal size={19} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56 rounded-lg p-1 shadow-lg"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!document.querySelector('[role="dialog"]'))
            trigger.current?.focus();
        }}
      >
        {items(children).map((child, index) => (
          <DropdownMenuItem
            key={child.key ?? index}
            asChild
            disabled={child.props.disabled}
            onSelect={() => setOpen(false)}
          >
            {child}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
